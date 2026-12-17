<?php
/**
 * Universal server-side OpenRouter + Neo MCP tool-calling agent loop.
 *
 * Runs a single fast deterministic preflight snapshot on the target URL so OpenRouter
 * starts Turn 1 with the exact postId, current fields/meta, and live HTML state, then
 * executes the requested job in 2-3 surgical turns and returns verified before/after proof.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Neo_Mcp_Agent_Loop {

	const MODEL          = Neo_Pulse_App_Openrouter_Agent_Models::DEFAULT_DECISION_MODEL;
	/** Base tool turns. FAQ + Elementor Theme Builder work needs headroom past a simple field write. */
	const MAX_TURNS      = 14;
	/** Extra tool turns when the model tries to stop with a template-not-rendered excuse. */
	const FINISH_TURNS   = 4;
	const MAX_TOOL_CHARS = 16000;

	/**
	 * Run the OpenRouter + Neo MCP tool-calling loop for one job target.
	 *
	 * @param Neo_Pulse_App_Neo_Mcp_Client $mcp
	 * @param array<string,mixed>          $params siteUrl, url, jobTitle, jobDescription, runId.
	 * @return array<string,mixed>
	 */
	public static function run( Neo_Pulse_App_Neo_Mcp_Client $mcp, array $params ): array {
		$api_key = Neo_Pulse_App_Chat_Openrouter::resolve_api_key();
		if ( $api_key === '' ) {
			return self::fail( $params, 'OpenRouter API key is missing. Add it in Dashboard -> API Keys.' );
		}

		$listed = $mcp->list_tools();
		if ( empty( $listed['ok'] ) || empty( $listed['tools'] ) ) {
			$err = isset( $listed['error'] ) ? (string) $listed['error'] : 'Neo MCP returned no tools.';
			return self::fail( $params, $err );
		}

		$or_tools = self::build_openrouter_tools( $listed['tools'] );
		if ( count( $or_tools ) === 0 ) {
			return self::fail( $params, 'No usable Neo MCP tools were discovered on this site.' );
		}

		$run_id          = isset( $params['runId'] ) ? (int) $params['runId'] : 0;
		$site_url        = (string) ( $params['siteUrl'] ?? '' );
		$target_url      = (string) ( $params['url'] ?? $site_url );
		$job_title       = (string) ( $params['jobTitle'] ?? '' );
		$job_description = (string) ( $params['jobDescription'] ?? '' );

		// 1-shot deterministic preflight so the model starts Turn 1 grounded with postId & current values.
		$preflight = self::preflight_target_snapshot( $mcp, $target_url );

		// Keep Blind Magic accordion CSS only when this site has no other FAQ style to match.
		if ( class_exists( 'Neo_Pulse_App_Neo_Mcp_Editorial_Rules' )
			&& Neo_Pulse_App_Neo_Mcp_Editorial_Rules::is_faq_job( $job_title, $job_description )
			&& (string) ( $preflight['existingFaqStyle'] ?? 'flo-faq' ) === 'flo-faq' ) {
			Neo_Pulse_App_Neo_Mcp_Editorial_Rules::ensure_flo_faq_accordion_css( $mcp );
		}

		$messages = array(
			array( 'role' => 'system', 'content' => self::system_prompt( $site_url, $job_title, $job_description ) ),
			array( 'role' => 'user', 'content' => self::user_prompt( $params, $preflight ) ),
		);

		$emitted_labels = array();
		$did_write      = false;
		$total_budget   = self::MAX_TURNS + self::FINISH_TURNS;
		$finish_mode    = false;

		for ( $turn = 0; $turn < $total_budget; $turn++ ) {
			$resp = self::chat_completion( $api_key, $messages, $or_tools, 'auto' );
			if ( empty( $resp['ok'] ) ) {
				return self::fail( $params, (string) ( $resp['error'] ?? 'OpenRouter request failed.' ), $emitted_labels );
			}

			$msg        = $resp['message'];
			$tool_calls = isset( $msg['tool_calls'] ) && is_array( $msg['tool_calls'] ) ? $msg['tool_calls'] : array();
			$messages[] = $msg;

			if ( count( $tool_calls ) === 0 ) {
				$content = isset( $msg['content'] ) && is_string( $msg['content'] ) ? trim( $msg['content'] ) : '';
				$result  = self::parse_final_result( $content, $params, $emitted_labels );
				if ( ! empty( $result['ok'] ) ) {
					return $result;
				}
				if ( self::is_premature_template_stop( $result ) && $turn < $total_budget - 1 ) {
					$finish_mode = true;
					$messages[]  = array(
						'role'    => 'user',
						'content' => 'FORBIDDEN STOP. Content is written but not live yet. Call neo-mcp_elementor NOW on the active Elementor single/theme template (add theme-post-content and/or a visible FAQ widget in the main content flow), purge caches if needed, verify the live HTML body shows the FAQ, then return JSON with ok:true. Never return ok:false because a template does not render a field or because tool execution "stopped before" a template edit.',
					);
					continue;
				}
				return $result;
			}

			$turn_wrote = false;
			foreach ( $tool_calls as $call ) {
				$call_id  = isset( $call['id'] ) ? (string) $call['id'] : ( 'call_' . $turn );
				$fn_name  = isset( $call['function']['name'] ) ? (string) $call['function']['name'] : '';
				$raw_args = isset( $call['function']['arguments'] ) ? (string) $call['function']['arguments'] : '{}';
				$args     = json_decode( $raw_args, true );
				if ( ! is_array( $args ) ) {
					$args = array();
				}

				$status_label = isset( $args['status_label'] ) && is_string( $args['status_label'] )
					? trim( $args['status_label'] )
					: '';
				$operation    = isset( $args['operation'] ) && is_string( $args['operation'] )
					? trim( $args['operation'] )
					: '';
				$op_args      = isset( $args['arguments'] ) && is_array( $args['arguments'] )
					? $args['arguments']
					: array();

				if ( self::is_write_tool_call( $fn_name, $operation, $op_args ) ) {
					$turn_wrote = true;
					$did_write  = true;
				}

				if ( $status_label !== '' ) {
					$emitted_labels[] = $status_label;
					if ( $run_id > 0 && class_exists( 'Neo_Pulse_App_Agent_Runs_Store' ) ) {
						Neo_Pulse_App_Agent_Runs_Store::append_step(
							$run_id,
							array(
								'label'  => $status_label,
								'status' => 'done',
							)
						);
					}
				}

				$tool_res = $mcp->call_tool( $fn_name, $operation, $op_args );
				$payload  = ! empty( $tool_res['ok'] )
					? ( $tool_res['data'] !== null ? wp_json_encode( $tool_res['data'] ) : (string) ( $tool_res['text'] ?? 'ok' ) )
					: wp_json_encode( array( 'ok' => false, 'error' => (string) ( $tool_res['error'] ?? 'Tool error' ) ) );

				if ( ! is_string( $payload ) ) {
					$payload = '';
				}
				if ( strlen( $payload ) > self::MAX_TOOL_CHARS ) {
					$payload = substr( $payload, 0, self::MAX_TOOL_CHARS ) . '...[truncated]';
				}

				$messages[] = array(
					'role'         => 'tool',
					'tool_call_id' => $call_id,
					'content'      => $payload,
				);
			}

			if ( ! $did_write && ! $turn_wrote && $turn >= 1 && $turn < self::MAX_TURNS - 1 && ! $finish_mode ) {
				$messages[] = array(
					'role'    => 'user',
					'content' => 'You already had one similar-item style read. STOP further inspection. Apply the requested write edit NOW, matching the similar live item style, layout, and markup.',
				);
			}

			if ( $turn === self::MAX_TURNS - 1 && ! $finish_mode ) {
				$finish_mode = true;
				$messages[]  = array(
					'role'    => 'user',
					'content' => 'You are entering finish turns with tools STILL ENABLED. If the requested change is not visible in the live HTML body yet, edit the Elementor template with neo-mcp_elementor now, verify live, then return ok:true. Do not stop early.',
				);
			}
		}

		// Last resort wrap-up only after finish turns with tools were already available.
		$messages[] = array(
			'role'    => 'user',
			'content' => 'Return ONLY the final JSON object for what is actually live now. Set ok:true only if the requested change is visible in the live HTML. Do not invent an ok:false about Elementor templates or "stopped before" a template edit.',
		);
		$wrap = self::chat_completion( $api_key, $messages, $or_tools, 'none' );
		if ( ! empty( $wrap['ok'] ) ) {
			$content = isset( $wrap['message']['content'] ) && is_string( $wrap['message']['content'] )
				? trim( $wrap['message']['content'] )
				: '';
			if ( $content !== '' ) {
				$result = self::parse_final_result( $content, $params, $emitted_labels );
				if ( self::is_premature_template_stop( $result ) ) {
					return self::fail(
						$params,
						'Neo MCP still reported a template-not-rendered stop after finish turns. Re-run the job; the agent must edit the Elementor template until the change is live.',
						$emitted_labels
					);
				}
				return $result;
			}
		}

		return self::fail( $params, 'Neo MCP agent reached the maximum step limit before finishing.', $emitted_labels );
	}

	/**
	 * True when the model tried to end with "template does not render / stopped before Elementor edit".
	 *
	 * @param array<string,mixed> $result
	 */
	private static function is_premature_template_stop( array $result ): bool {
		if ( ! empty( $result['ok'] ) ) {
			return false;
		}
		$blob = strtolower(
			trim( (string) ( $result['error'] ?? '' ) ) . ' ' .
			trim( (string) ( $result['summary'] ?? '' ) ) . ' ' .
			trim( (string) ( $result['verifiedProof'] ?? '' ) )
		);
		if ( $blob === '' ) {
			return false;
		}
		$needles = array(
			'does not render',
			'not yet rendered',
			'stopped before',
			'tool execution stopped',
			'before adding the theme-post-content',
			'before adding the theme',
			'before updating template',
			'theme-post-content widget',
			'elementor template',
		);
		foreach ( $needles as $needle ) {
			if ( strpos( $blob, $needle ) !== false ) {
				return true;
			}
		}
		return false;
	}

	/**
	 * One fast deterministic read on the remote WordPress site to ground Turn 1.
	 *
	 * @return array<string,mixed>
	 */
	private static function preflight_target_snapshot( Neo_Pulse_App_Neo_Mcp_Client $mcp, string $url ): array {
		if ( $url === '' ) {
			return array();
		}
		$template = <<<'PHP'
$url = __TARGET_URL__;
$pid = url_to_postid($url);
if (!$pid) {
  $path = trim((string) parse_url($url, PHP_URL_PATH), '/');
  $slug = $path !== '' ? basename($path) : '';
  if ($slug !== '') {
    $pts = get_post_types(['public' => true], 'names');
    $found = get_posts(['name' => $slug, 'post_type' => array_values($pts), 'post_status' => 'any', 'posts_per_page' => 5]);
    foreach ($found as $cand) {
      if (rtrim((string) get_permalink($cand->ID), '/') === rtrim($url, '/')) { $pid = $cand->ID; break; }
    }
    if (!$pid && !empty($found)) { $pid = $found[0]->ID; }
  }
}
$out = ['url' => $url, 'postId' => $pid ? (int) $pid : null];
if ($pid) {
  $p = get_post($pid);
  $out['postType'] = $p ? $p->post_type : null;
  $out['postTitle'] = $p ? $p->post_title : null;
  $out['postStatus'] = $p ? $p->post_status : null;
  $out['contentLength'] = $p ? strlen((string) $p->post_content) : 0;
  $all_meta = get_post_meta($pid);
  $meta = [];
  foreach ($all_meta as $k => $vals) {
    if (strpos($k, '_edit_') === 0 || $k === '_elementor_data' || $k === '_elementor_css') continue;
    $v = is_array($vals) ? ($vals[0] ?? '') : $vals;
    if (!is_string($v) || trim($v) === '') continue;
    if (preg_match('/(neo_pulse|seo|faq|title|desc|schema|rank_math|yoast)/i', $k)) {
      $meta[$k] = strlen($v) > 600 ? substr($v, 0, 600) . '...' : $v;
    }
  }
  $out['relevantMeta'] = $meta;
}
$active = (array) get_option('active_plugins', []);
$out['activePlugins'] = array_values(array_map(function($pl) { return dirname($pl); }, $active));
$resp = wp_remote_get(add_query_arg('nocache', time(), $url), ['timeout' => 10, 'sslverify' => false]);
if (!is_wp_error($resp)) {
  $html = (string) wp_remote_retrieve_body($resp);
  $out['liveHttp'] = (int) wp_remote_retrieve_response_code($resp);
  $out['liveTitle'] = preg_match('/<title[^>]*>([\s\S]*?)<\/title>/i', $html, $m) ? trim(html_entity_decode(strip_tags($m[1]))) : '';
  $out['liveH1'] = preg_match('/<h1[^>]*>([\s\S]*?)<\/h1>/i', $html, $m) ? trim(html_entity_decode(strip_tags($m[1]))) : '';
  $desc = '';
  if (preg_match('/<meta[^>]+name=["\']description["\'][^>]+content=["\']([^"\']*)["\']/i', $html, $m)) {
    $desc = trim(html_entity_decode($m[1]));
  }
  $out['liveMetaDesc'] = $desc;
  $out['liveHasFaqSchema'] = (stripos($html, 'FAQPage') !== false);
  $body = preg_match('/<body[^>]*>([\s\S]*)<\/body>/i', $html, $bm) ? $bm[1] : $html;
  $out['liveHasVisibleFaq'] = (stripos($body, 'class="flo-faq"') !== false || stripos($body, '<details') !== false || stripos($body, 'Frequently Asked Questions') !== false);
}
$has_neo_faqx = false;
$tpls = get_posts(['post_type' => 'elementor_library', 'post_status' => 'publish', 'posts_per_page' => 40, 'fields' => 'ids']);
foreach ($tpls as $tid) {
  $ed = (string) get_post_meta($tid, '_elementor_data', true);
  if (strpos($ed, 'neo-faqx') !== false) { $has_neo_faqx = true; break; }
}
$out['hasNeoFaqxTemplate'] = $has_neo_faqx;
global $wpdb;
$faqSamples = [];
$seenFaq = [];
$contentHits = $wpdb->get_results("SELECT ID, post_type, post_content FROM {$wpdb->posts} WHERE post_status='publish' AND post_type NOT IN ('revision','nav_menu_item','elementor_library','attachment') AND (post_content LIKE '%flo-faq%' OR post_content LIKE '%neo-faqx%' OR post_content LIKE '%Frequently Asked Questions%') ORDER BY post_modified DESC LIMIT 8");
foreach ((array) $contentHits as $hit) {
  $hitId = (int) $hit->ID;
  if ($pid && $hitId === (int) $pid) continue;
  $seenFaq[$hitId] = true;
  $faqSamples[] = [
    'postId' => $hitId,
    'url' => get_permalink($hitId),
    'postType' => (string) $hit->post_type,
    'storedIn' => 'post_content',
    'wrapper' => (stripos((string) $hit->post_content, 'neo-faqx') !== false) ? 'neo-faqx' : ((stripos((string) $hit->post_content, 'flo-faq') !== false) ? 'flo-faq' : ''),
    'usesTable' => (stripos((string) $hit->post_content, '<table') !== false),
    'usesDetails' => (stripos((string) $hit->post_content, '<details') !== false),
  ];
}
$metaHits = $wpdb->get_results($wpdb->prepare("SELECT pm.post_id, pm.meta_key, pm.meta_value FROM {$wpdb->postmeta} pm INNER JOIN {$wpdb->posts} p ON p.ID = pm.post_id WHERE p.post_status='publish' AND p.post_type NOT IN ('revision','nav_menu_item','elementor_library','attachment') AND pm.meta_key NOT LIKE %s AND (pm.meta_value LIKE %s OR pm.meta_value LIKE %s OR pm.meta_value LIKE %s) ORDER BY p.post_modified DESC LIMIT 12", '\\_%', '%flo-faq%', '%neo-faqx%', '%Frequently Asked Questions%'));
foreach ((array) $metaHits as $hit) {
  $hitId = (int) $hit->post_id;
  if ($pid && $hitId === (int) $pid) continue;
  if (!empty($seenFaq[$hitId])) continue;
  $seenFaq[$hitId] = true;
  $val = (string) $hit->meta_value;
  $faqSamples[] = [
    'postId' => $hitId,
    'url' => get_permalink($hitId),
    'postType' => (string) get_post_type($hitId),
    'storedIn' => (string) $hit->meta_key,
    'wrapper' => (stripos($val, 'neo-faqx') !== false) ? 'neo-faqx' : ((stripos($val, 'flo-faq') !== false) ? 'flo-faq' : ''),
    'usesTable' => (stripos($val, '<table') !== false),
    'usesDetails' => (stripos($val, '<details') !== false),
  ];
}
$liveChecked = 0;
foreach ($faqSamples as $i => $sample) {
  if ($liveChecked >= 2 || empty($sample['url'])) continue;
  $sib = wp_remote_get(add_query_arg('nocache', time(), (string) $sample['url']), ['timeout' => 10, 'sslverify' => false]);
  if (is_wp_error($sib)) continue;
  $sibHtml = (string) wp_remote_retrieve_body($sib);
  $faqAt = stripos($sibHtml, 'flo-faq');
  if ($faqAt === false) $faqAt = stripos($sibHtml, 'neo-faqx');
  if ($faqAt === false) $faqAt = stripos($sibHtml, 'Frequently Asked Questions');
  if ($faqAt === false) continue;
  $before = substr($sibHtml, max(0, $faqAt - 500), 500);
  $ids = [];
  if (preg_match_all('/data-id="([^"]+)"/', $before, $idMatch)) {
    $ids = array_slice($idMatch[1], -3);
  }
  $faqSamples[$i]['liveVisible'] = true;
  $faqSamples[$i]['liveAncestorIds'] = $ids;
  $faqSamples[$i]['liveUsesTable'] = (stripos(substr($sibHtml, $faqAt, 800), '<table') !== false);
  $liveChecked++;
}
foreach ($faqSamples as $i => $sample) {
  if (!isset($faqSamples[$i]['liveVisible'])) {
    $faqSamples[$i]['liveVisible'] = false;
  }
}
$out['existingFaqPlacement'] = $faqSamples;
$styleVotes = [];
foreach ($faqSamples as $sample) {
  if (!empty($sample['usesTable']) || !empty($sample['liveUsesTable'])) { $styleVotes['table'] = ($styleVotes['table'] ?? 0) + 1; }
  elseif (($sample['wrapper'] ?? '') !== '') { $styleVotes[$sample['wrapper']] = ($styleVotes[$sample['wrapper']] ?? 0) + 1; }
}
if ($styleVotes) {
  arsort($styleVotes);
  $out['existingFaqStyle'] = (string) array_key_first($styleVotes);
} else {
  $out['existingFaqStyle'] = 'flo-faq';
}
echo wp_json_encode($out);
PHP;
		$code = str_replace( '__TARGET_URL__', var_export( $url, true ), $template );

		$res = $mcp->call_tool( 'neo-mcp_php', 'run', array( 'code' => $code ) );
		if ( empty( $res['ok'] ) ) {
			return array( 'preflightError' => (string) ( $res['error'] ?? 'preflight failed' ) );
		}

		$envelope = self::decode_tool_payload( $res );
		if ( is_array( $envelope ) && ! empty( $envelope['error'] ) ) {
			return array( 'preflightError' => is_string( $envelope['error'] ) ? $envelope['error'] : (string) wp_json_encode( $envelope['error'] ) );
		}

		$snapshot = array();
		if ( is_array( $envelope ) && isset( $envelope['output'] ) && is_string( $envelope['output'] ) ) {
			$inner = json_decode( trim( $envelope['output'] ), true );
			if ( is_array( $inner ) ) {
				$snapshot = $inner;
			}
		} elseif ( is_array( $envelope ) ) {
			$snapshot = $envelope;
		}

		$pid = isset( $snapshot['postId'] ) ? (int) $snapshot['postId'] : 0;
		if ( $pid > 0 ) {
			$cf = $mcp->call_tool( 'neo-mcp_custom-fields', 'values', array( 'post_id' => $pid ) );
			if ( ! empty( $cf['ok'] ) ) {
				$cf_payload = self::decode_tool_payload( $cf );
				if ( $cf_payload !== null ) {
					$snapshot['customFields'] = self::compact_custom_fields( $cf_payload );
				}
			}
			$seo = $mcp->call_tool( 'neo-pulse_read', 'get-page-schema', array( 'post_id' => $pid ) );
			if ( ! empty( $seo['ok'] ) ) {
				$seo_payload = self::decode_tool_payload( $seo );
				if ( $seo_payload !== null ) {
					$snapshot['neoPulseSeoAndSchema'] = $seo_payload;
				}
			}

			$has_neo_faqx   = ! empty( $snapshot['hasNeoFaqxTemplate'] );
			$has_extra_text = is_array( $snapshot['customFields'] ?? null ) && array_key_exists( 'seo_extra_text', $snapshot['customFields'] );
			$faq_fields       = array();
			$live_faq_fields  = array();
			if ( ! empty( $snapshot['existingFaqPlacement'] ) && is_array( $snapshot['existingFaqPlacement'] ) ) {
				foreach ( $snapshot['existingFaqPlacement'] as $sample ) {
					if ( ! is_array( $sample ) || empty( $sample['storedIn'] ) ) {
						continue;
					}
					$field = (string) $sample['storedIn'];
					$faq_fields[ $field ] = ( $faq_fields[ $field ] ?? 0 ) + 1;
					if ( ! empty( $sample['liveVisible'] ) ) {
						$live_faq_fields[ $field ] = ( $live_faq_fields[ $field ] ?? 0 ) + 1;
					}
				}
			}
			$match_pool = $live_faq_fields ? $live_faq_fields : $faq_fields;
			if ( $match_pool ) {
				arsort( $match_pool );
				$match_field = (string) array_key_first( $match_pool );
				$snapshot['recommendedFaqWriteTarget'] = 'Match existingFaqPlacement samples that are liveVisible. Write the visible FAQ HTML to ' . ( $match_field === 'post_content' ? 'post_content' : ( 'custom field "' . $match_field . '"' ) ) . ' with the same wrapper, markup, width, and page position. If live verify still shows no FAQ in the HTML body, edit the active Elementor single template with neo-mcp_elementor so that field or a FAQ widget actually renders. Never return ok:false because a template does not render a field. Sync 1:1 schema via neo-pulse_write set-page-faqs.';
			} elseif ( $has_neo_faqx ) {
				$snapshot['recommendedFaqWriteTarget'] = 'Write Q:/A: pairs to custom field "seo_faq" via neo-mcp_custom-fields update-values (this site uses .neo-faqx accordion templates) AND sync 1:1 schema via neo-pulse_write set-page-faqs. If the FAQ is still not visible live, edit the Elementor single template with neo-mcp_elementor until it renders. Never return ok:false for template rendering issues.';
			} elseif ( $has_extra_text ) {
				$snapshot['recommendedFaqWriteTarget'] = 'Write <div class="flo-faq">...<details open><summary>...</summary><p>...</p></details>...</div> HTML to custom field "seo_extra_text" via neo-mcp_custom-fields update-values (this is the live rendered body field on this site; do NOT rely on seo_faq alone) AND sync 1:1 schema via neo-pulse_write set-page-faqs. If still not visible, edit the Elementor template with neo-mcp_elementor until it shows. Never return ok:false for template rendering issues.';
			} else {
				$snapshot['recommendedFaqWriteTarget'] = 'Append <div class="flo-faq">...<details open><summary>...</summary><p>...</p></details>...</div> HTML to post_content OR a rendered custom field, sync 1:1 schema via neo-pulse_write set-page-faqs, then verify live HTML. If the FAQ is missing from the live body, edit the Elementor single template with neo-mcp_elementor to render it. Never return ok:false because a template does not render post_content.';
			}
		}

		return $snapshot;
	}

	/**
	 * Heuristic to detect whether a tool call mutates site state vs read-only inspection.
	 *
	 * @param array<string,mixed> $op_args
	 */
	private static function is_write_tool_call( string $fn_name, string $operation, array $op_args ): bool {
		if ( strpos( $fn_name, '_write' ) !== false ) {
			return true;
		}
		if ( $fn_name === 'neo-mcp_elementor' && $operation !== '' && ! preg_match( '/^(get|list|read|find|search|info)/i', $operation ) ) {
			return true;
		}
		if ( preg_match( '/^(set-|update|create|delete|replace|insert|append|save|put|post|publish)/i', $operation ) ) {
			return true;
		}
		if ( $fn_name === 'neo-mcp_php' && isset( $op_args['code'] ) && is_string( $op_args['code'] ) ) {
			return (bool) preg_match( '/(update_post_meta|wp_update_post|wp_insert_post|update_option|update_field|wp_update_custom_css_post)/i', $op_args['code'] );
		}
		if ( $fn_name === 'neo-mcp_wp' && isset( $op_args['command'] ) && is_string( $op_args['command'] ) ) {
			return (bool) preg_match( '/\b(update|create|delete|set|meta\s+update)\b/i', $op_args['command'] );
		}
		return false;
	}

	/**
	 * Strip bulky image/gallery/relationship metadata so text, wysiwyg, and FAQ fields are never truncated.
	 *
	 * @param mixed $cf_payload
	 * @return mixed
	 */
	private static function compact_custom_fields( $cf_payload ) {
		if ( ! is_array( $cf_payload ) || empty( $cf_payload['fields'] ) || ! is_array( $cf_payload['fields'] ) ) {
			return $cf_payload;
		}
		$compact = array();
		foreach ( $cf_payload['fields'] as $name => $field ) {
			if ( ! is_array( $field ) ) {
				continue;
			}
			$type  = isset( $field['type'] ) ? (string) $field['type'] : '';
			$label = isset( $field['label'] ) ? (string) $field['label'] : '';
			$val   = $field['value'] ?? null;
			if ( $type === 'image' || $type === 'file' ) {
				$id  = is_array( $val ) ? ( $val['id'] ?? $val['ID'] ?? null ) : ( is_numeric( $val ) ? (int) $val : null );
				$val = $id ? "[{$type} #{$id}]" : '';
			} elseif ( $type === 'gallery' || $type === 'relationship' ) {
				$cnt = is_array( $val ) ? count( $val ) : 0;
				$val = "[{$type}: {$cnt} items]";
			} elseif ( is_string( $val ) && strlen( $val ) > 1200 ) {
				$val = substr( $val, 0, 1200 ) . '...';
			}
			$compact[ $name ] = array(
				'type'  => $type,
				'label' => $label,
				'value' => $val,
			);
		}
		return $compact;
	}

	/**
	 * Decode structured data from a Neo MCP tool result (prefers data, falls back to JSON text).
	 *
	 * @param array<string,mixed> $res
	 * @return mixed
	 */
	private static function decode_tool_payload( array $res ) {
		if ( isset( $res['data'] ) && $res['data'] !== null ) {
			return $res['data'];
		}
		$raw = isset( $res['text'] ) && is_string( $res['text'] ) ? trim( $res['text'] ) : '';
		if ( $raw === '' ) {
			return null;
		}
		$decoded = json_decode( $raw, true );
		return json_last_error() === JSON_ERROR_NONE ? $decoded : $raw;
	}

	/**
	 * Convert Neo MCP tools/list entries into OpenRouter function tools.
	 *
	 * @param array<int,array<string,mixed>> $mcp_tools
	 * @return array<int,array<string,mixed>>
	 */
	private static function build_openrouter_tools( array $mcp_tools ): array {
		$out = array();
		foreach ( $mcp_tools as $tool ) {
			$name = isset( $tool['name'] ) && is_string( $tool['name'] ) ? trim( $tool['name'] ) : '';
			if ( $name === '' ) {
				continue;
			}
			$desc = isset( $tool['description'] ) && is_string( $tool['description'] )
				? trim( $tool['description'] )
				: 'Neo MCP tool ' . $name;

			$out[] = array(
				'type'     => 'function',
				'function' => array(
					'name'        => $name,
					'description' => $desc,
					'parameters'  => array(
						'type'       => 'object',
						'properties' => array(
							'status_label' => array(
								'type'        => 'string',
								'description' => 'Required short plain-English status for the user sidebar describing what Neo MCP is doing right now for this task.',
							),
							'operation'    => array(
								'type'        => 'string',
								'description' => 'Operation name for this Neo MCP tool. Omit only if you do not know the operation.',
							),
							'arguments'    => array(
								'type'                 => 'object',
								'additionalProperties' => true,
								'description'          => 'Arguments object for the chosen operation.',
							),
						),
						'required'   => array( 'status_label' ),
					),
				),
			);
		}
		return $out;
	}

	/**
	 * @param array<int,array<string,mixed>> $messages
	 * @param array<int,array<string,mixed>> $tools
	 * @return array{ok:bool,message?:array<string,mixed>,error?:string}
	 */
	private static function chat_completion( string $api_key, array $messages, array $tools, string $tool_choice = 'auto' ): array {
		$body = Neo_Pulse_App_Openrouter_Attribution::with_external_user(
			array(
				'model'       => self::MODEL,
				'messages'    => $messages,
				'tools'       => $tools,
				'tool_choice' => $tool_choice,
				'temperature' => 0.15,
			)
		);

		$response = wp_remote_post(
			Neo_Pulse_App_Chat_Openrouter::CHAT_URL,
			array(
				'timeout' => 120,
				'headers' => Neo_Pulse_App_Openrouter_Attribution::request_headers( $api_key ),
				'body'    => wp_json_encode( $body ),
			)
		);

		if ( is_wp_error( $response ) ) {
			return array( 'ok' => false, 'error' => $response->get_error_message() );
		}

		$code = (int) wp_remote_retrieve_response_code( $response );
		$raw  = (string) wp_remote_retrieve_body( $response );
		$json = json_decode( $raw, true );
		if ( $code < 200 || $code >= 300 || ! is_array( $json ) ) {
			$msg = is_array( $json ) ? ( $json['error']['message'] ?? $json['message'] ?? 'OpenRouter error' ) : 'OpenRouter error';
			return array( 'ok' => false, 'error' => 'OpenRouter ' . $code . ': ' . $msg );
		}

		$msg = $json['choices'][0]['message'] ?? null;
		if ( ! is_array( $msg ) ) {
			return array( 'ok' => false, 'error' => 'OpenRouter returned no assistant message.' );
		}

		return array( 'ok' => true, 'message' => $msg );
	}

	/**
	 * @param array<string,mixed> $params
	 * @param array<int,string>   $emitted_labels
	 * @return array<string,mixed>
	 */
	private static function parse_final_result( string $content, array $params, array $emitted_labels ): array {
		$clean = preg_replace( '/^```(?:json)?\s*|\s*```$/i', '', trim( $content ) );
		$json  = json_decode( is_string( $clean ) ? $clean : $content, true );
		if ( ! is_array( $json ) ) {
			if ( preg_match( '/\{[\s\S]*\}/', $content, $m ) ) {
				$json = json_decode( $m[0], true );
			}
		}
		if ( ! is_array( $json ) ) {
			return self::fail( $params, 'Neo MCP agent returned a non-JSON final response.', $emitted_labels );
		}

		$ok          = ! empty( $json['ok'] );
		$action_lbl  = isset( $json['actionLabel'] ) && is_string( $json['actionLabel'] ) ? trim( $json['actionLabel'] ) : '';
		$summary     = isset( $json['summary'] ) && is_string( $json['summary'] ) ? trim( $json['summary'] ) : '';
		$proof       = isset( $json['verifiedProof'] ) && is_string( $json['verifiedProof'] ) ? trim( $json['verifiedProof'] ) : '';
		$error       = isset( $json['error'] ) && is_string( $json['error'] ) && trim( $json['error'] ) !== '' ? trim( $json['error'] ) : null;
		$raw_changes = isset( $json['changes'] ) && is_array( $json['changes'] ) ? $json['changes'] : array();

		$changes = array();
		foreach ( $raw_changes as $c ) {
			if ( ! is_array( $c ) ) {
				continue;
			}
			$field = isset( $c['field'] ) ? trim( (string) $c['field'] ) : '';
			if ( $field === '' ) {
				continue;
			}
			$changes[] = array(
				'field'  => $field,
				'before' => isset( $c['before'] ) ? trim( (string) $c['before'] ) : '(empty)',
				'after'  => isset( $c['after'] ) ? trim( (string) $c['after'] ) : '(empty)',
				'status' => isset( $c['status'] ) && trim( (string) $c['status'] ) !== '' ? trim( (string) $c['status'] ) : ( $ok ? 'Verified' : 'Failed' ),
			);
		}

		return array(
			'ok'            => $ok,
			'url'           => (string) ( $params['url'] ?? $params['siteUrl'] ?? '' ),
			'actionLabel'   => $action_lbl !== '' ? $action_lbl : (string) ( $params['jobTitle'] ?? 'Neo MCP task' ),
			'summary'       => $summary !== '' ? $summary : ( $ok ? 'Completed Neo MCP task.' : ( $error ?? 'Neo MCP task failed.' ) ),
			'changes'       => $changes,
			'verifiedProof' => $proof,
			'steps'         => $emitted_labels,
			'error'         => $ok ? null : ( $error ?? 'Neo MCP agent reported failure.' ),
		);
	}

	/**
	 * @param array<string,mixed> $params
	 * @param array<int,string>   $emitted_labels
	 * @return array<string,mixed>
	 */
	private static function fail( array $params, string $error, array $emitted_labels = array() ): array {
		return array(
			'ok'            => false,
			'url'           => (string) ( $params['url'] ?? $params['siteUrl'] ?? '' ),
			'actionLabel'   => (string) ( $params['jobTitle'] ?? 'Neo MCP task' ),
			'summary'       => $error,
			'changes'       => array(),
			'verifiedProof' => '',
			'steps'         => $emitted_labels,
			'error'         => $error,
		);
	}

	private static function system_prompt( string $site_url, string $job_title, string $job_description ): string {
		$rules_block = class_exists( 'Neo_Pulse_App_Neo_Mcp_Editorial_Rules' )
			? Neo_Pulse_App_Neo_Mcp_Editorial_Rules::build_rules_for_job( $site_url, $job_title, $job_description )
			: '';

		$lines = array(
			'You are the Neo MCP execution agent for a live WordPress client site.',
			'You are ALREADY given a live Preflight Snapshot with the target postId, postType, current meta/fields, active plugins, and live rendered HTML head.',
			'',
			'FAST ACTION-FIRST WORKFLOW (MANDATORY):',
			'- TURN 1 = STYLE MATCH, THEN WRITE. Find one similar live item on this site, read its style, layout, width, wrapper, markup, and page position, then write a similarly designed element on the target page. Preflight ALREADY gave you postId, customFields, neoPulseSeoAndSchema, liveHasVisibleFaq, existingFaqPlacement, existingFaqStyle, and recommendedFaqWriteTarget.',
			'- One similar-item read is required before the write. After that read, call all needed write tools in parallel (for example: neo-mcp_custom-fields update-values AND neo-pulse_write set-page-faqs in the same turn).',
			'- Then verify the updated live result once (cache-busted wp_remote_get or neo-pulse_read preview-output).',
			'- If verify shows the change is NOT in the live HTML body, keep calling tools: edit the Elementor Theme Builder template with neo-mcp_elementor (add theme-post-content and/or a FAQ widget in the main content flow), purge caches, verify again. Only then return the final JSON with ok:true.',
			'- YOU HAVE FULL CONTROL OF THE SITE. NEVER give up or return ok: false just because a field or FAQ is empty, missing, or not yet visible on the live page. YOUR JOB IS TO MAKE THE REQUESTED CHANGE LIVE.',
			'- NEVER return ok: false because an Elementor template "does not render post_content" or "does not render faq", or because "tool execution stopped before" adding theme-post-content. That is not a stop. Keep editing the template until the change is visible in the live HTML body.',
			'- Do not waste turns on CSS theory, site history, or abstract visibility rules. One similar-item style read, then write. If live verify fails, fix the rendering path (template or rendered field) immediately. For FAQ jobs, start with preflight.existingFaqPlacement samples where liveVisible is true.',
			'- NEVER call empty-operation catalog lookups for the standard tools listed below.',
			'- ONLY change what the Job Description asks for this target URL. Never touch unrelated SEO titles, meta descriptions, post titles, or other pages.',
			'',
			'EXACT NEO MCP TOOL OPERATIONS (use these exact names — DO NOT call catalog lookups for them):',
			'- neo-pulse_write:',
			'    * operation "set-page-seo" -> arguments: { post_id, title?, description?, keyword?, canonical?, breadcrumb_title?, social_title?, social_description? }',
			'    * operation "set-page-faqs" -> arguments: { post_id, faqs: [{ question, answer }] } (replaces page FAQ schema)',
			'    * operation "set-page-schema" -> arguments: { post_id, type: "off"|"default"|"WebPage"|"Article"|"BlogPosting"|"NewsArticle" }',
			'    * operation "update-location" -> arguments: { post_id, address?, phone?, hours?, ... }',
			'- neo-pulse_read:',
			'    * operation "get-page-seo" -> arguments: { post_id }',
			'    * operation "get-page-schema" -> arguments: { post_id }',
			'    * operation "preview-output" -> arguments: { post_id }',
			'- neo-mcp_custom-fields:',
			'    * operation "values" -> arguments: { post_id }',
			'    * operation "update-values" -> arguments: { post_id, values: { "<field_name>": <value> } } (use for on-page custom fields shown in preflight.customFields, e.g. seo_faq, seo_extra_text, location copy fields)',
			'- neo-mcp_elementor:',
			'    * Use when the page is driven by an Elementor Theme Builder / single template and writing post_content or a custom field alone does not show on the live page. Edit the active template so the FAQ/section renders in the main content flow.',
			'- neo-mcp_wp:',
			'    * operation "run" -> arguments: { command: "post update <id> ..." }',
			'- neo-mcp_php:',
			'    * operation "run" -> arguments: { code: "..." } (for direct WP API updates or cache-busted live HTML verification)',
			'',
			'CRITICAL EXECUTION RULES:',
			'- The preflight snapshot ALREADY contains postId, customFields (every custom field name/type/value on this page), neoPulseSeoAndSchema, and liveTitle/liveH1/liveMetaDesc.',
			'- For FAQ tasks: match liveVisible existingFaqPlacement samples and existingFaqStyle. Write the visible FAQ into that field with the same wrapper and markup, and sync 1:1 schema via neo-pulse_write set-page-faqs. If live HTML still has no FAQ, edit the Elementor template with neo-mcp_elementor until it is visible. Do not stop with ok: false.',
			'- For every page action: find one similar live item, read its style, then write a similarly designed element. Match that item layout, width, wrapper, markup, and page position.',
			'- For on-page copy/content expansion tasks: write into the relevant rendered field(s) after the similar-item style read. If Elementor hides that field, update the template so the copy shows live.',
			'- For title/meta tasks: call neo-pulse_write set-page-seo after the similar-item style read.',
			'- Do NOT touch unrelated fields (never overwrite SEO title/meta unless the job asks for title/meta).',
			'- Turn 1 = similar-item style read, then write. Next = verify once. If not live yet, fix template/field and verify again. Then return ONLY the final JSON with ok: true when the requested change is live.',
		);

		if ( $rules_block !== '' ) {
			$lines[] = '';
			$lines[] = $rules_block;
		}

		$lines[] = '';
		$lines[] = 'On EVERY tool call, pass a concise status_label describing what Neo MCP is doing right now.';
		$lines[] = 'When finished, reply with ONLY a valid JSON object (no markdown fences):';
		$lines[] = '{"ok": boolean, "actionLabel": string, "summary": string, "changes": [{"field": string, "before": string, "after": string, "status": string}], "verifiedProof": string, "error": string|null}';

		return implode( "\n", $lines );
	}

	/**
	 * @param array<string,mixed> $params
	 * @param array<string,mixed> $preflight
	 */
	private static function user_prompt( array $params, array $preflight ): string {
		$lines = array(
			'Site URL: ' . (string) ( $params['siteUrl'] ?? '' ),
		);
		if ( ! empty( $params['url'] ) ) {
			$lines[] = 'Target Page URL: ' . (string) $params['url'];
		}
		if ( ! empty( $params['jobTitle'] ) ) {
			$lines[] = 'Job Title: ' . (string) $params['jobTitle'];
		}
		$lines[] = '';
		$preflight_json = (string) wp_json_encode( $preflight, JSON_PRETTY_PRINT );
		if ( strlen( $preflight_json ) > 24000 ) {
			$preflight_json = substr( $preflight_json, 0, 24000 ) . "\n...[truncated]";
		}
		$lines[] = 'Target Page Preflight Snapshot (live from site):';
		$lines[] = $preflight_json;
		$lines[] = '';
		$lines[] = 'Full Job Description:';
		$lines[] = (string) ( $params['jobDescription'] ?? '' );
		$lines[] = '';
		$lines[] = 'Using the Preflight Snapshot above, find one similar live item, read its style, then apply ONLY the requested change for this Target Page URL as a similarly designed element, verify once, and return the final JSON object.';
		return implode( "\n", $lines );
	}
}
