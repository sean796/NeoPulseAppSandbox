<?php
/**
 * AISEO Blog Audit: Neo MCP read/write + OpenRouter A1-G2 grade/fix.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Aiseo_Audit_Worker {

	const BATCH_SIZE           = 1;
	const BEFORE_HTML_MAX_BYTES = 400000;

	/** @var array<int,array<string,mixed>> */
	private static $api_notes = array();

	/**
	 * @param array<string,mixed> $event
	 */
	public static function note_api( array $event ): void {
		$kind = sanitize_key( (string) ( $event['kind'] ?? '' ) );
		if ( $kind === '' ) {
			return;
		}
		self::$api_notes[] = array(
			'kind'        => $kind,
			'model'       => (string) ( $event['model'] ?? '' ),
			'promptChars' => isset( $event['promptChars'] ) ? (int) $event['promptChars'] : null,
			'maxTokens'   => isset( $event['maxTokens'] ) ? (int) $event['maxTokens'] : null,
			'replyChars'  => isset( $event['replyChars'] ) ? (int) $event['replyChars'] : null,
			'seconds'     => isset( $event['seconds'] ) ? (float) $event['seconds'] : null,
			'status'      => isset( $event['status'] ) ? (int) $event['status'] : null,
			'error'       => (string) ( $event['error'] ?? '' ),
			'label'       => (string) ( $event['label'] ?? '' ),
		);
	}

	/**
	 * @return array<int,array<string,mixed>>
	 */
	public static function drain_api_notes(): array {
		$notes           = self::$api_notes;
		self::$api_notes = array();
		return $notes;
	}

	/**
	 * @param array<string,mixed> $site
	 */
	public static function public_name( array $site ): string {
		$name = trim( (string) ( $site['name'] ?? '' ) );
		if ( $name !== '' ) {
			return $name;
		}
		$url = trim( (string) ( $site['siteUrl'] ?? '' ) );
		return $url !== '' ? $url : 'AISEO Blog Audit';
	}

	public static function cap_before_html( string $html ): string {
		if ( strlen( $html ) <= self::BEFORE_HTML_MAX_BYTES ) {
			return $html;
		}
		return substr( $html, 0, self::BEFORE_HTML_MAX_BYTES );
	}

	public static function letter_for_score( float $score ): string {
		if ( $score >= 90 ) {
			return 'A';
		}
		if ( $score >= 80 ) {
			return 'B';
		}
		if ( $score >= 70 ) {
			return 'C';
		}
		if ( $score >= 60 ) {
			return 'D';
		}
		return 'F';
	}

	/**
	 * @param array<string,mixed> $site
	 * @return array<int,array<string,mixed>>|WP_Error
	 */
	public static function fetch_blog_posts( array $site ) {
		$mcp = self::mcp_client( $site );
		if ( is_wp_error( $mcp ) ) {
			return $mcp;
		}
		$code = 'return (function(){ $q=new WP_Query(array("post_type"=>"post","post_status"=>"publish","posts_per_page"=>-1,"fields"=>"ids","no_found_rows"=>true)); $out=array(); foreach((array)$q->posts as $id){ $p=get_post((int)$id); if(!$p){continue;} $fs=get_post_meta($p->ID,"rank_math_schema_FAQPage",true); $fs_str=is_array($fs)?(empty($fs)?"":(string)wp_json_encode($fs)):(string)$fs; $out[]=array("id"=>(int)$p->ID,"url"=>(string)get_permalink($p),"title"=>(string)get_the_title($p),"content"=>(string)$p->post_content,"status"=>(string)$p->post_status,"type"=>(string)$p->post_type,"faqMeta"=>(string)get_post_meta($p->ID,"faq",true),"seoFaqMeta"=>(string)get_post_meta($p->ID,"seo_faq",true),"faqSchemaMeta"=>$fs_str,"seoTitle"=>(string)(get_post_meta($p->ID,"rank_math_title",true)?:get_post_meta($p->ID,"_yoast_wpseo_title",true)),"seoDescription"=>(string)(get_post_meta($p->ID,"rank_math_description",true)?:get_post_meta($p->ID,"_yoast_wpseo_metadesc",true))); } return array("ok"=>true,"pages"=>$out); })();';
		$res  = $mcp->call_tool( 'neo-mcp_php', 'run', array( 'code' => $code ) );
		if ( empty( $res['ok'] ) ) {
			return new WP_Error( 'neo-pulse_aiseo_audit_fetch', (string) ( $res['error'] ?? 'Neo MCP blog pull failed' ) );
		}
		$data = isset( $res['data'] ) && is_array( $res['data'] ) ? $res['data'] : null;
		if ( ! is_array( $data ) && isset( $res['text'] ) ) {
			$decoded = json_decode( (string) $res['text'], true );
			$data    = is_array( $decoded ) ? $decoded : null;
		}
		if ( ! is_array( $data ) || empty( $data['ok'] ) || ! isset( $data['pages'] ) || ! is_array( $data['pages'] ) ) {
			return new WP_Error( 'neo-pulse_aiseo_audit_fetch', 'Neo MCP did not return the blog list' );
		}
		$pages = array();
		foreach ( $data['pages'] as $page ) {
			if ( is_array( $page ) ) {
				$pages[] = $page;
			}
		}
		return $pages;
	}

	/**
	 * @param array<string,mixed> $site
	 * @return array<string,mixed>|WP_Error
	 */
	public static function read_post_bundle( array $site, int $post_id ) {
		if ( $post_id <= 0 ) {
			return new WP_Error( 'neo-pulse_aiseo_audit_read', 'Missing post id' );
		}
		$mcp = self::mcp_client( $site );
		if ( is_wp_error( $mcp ) ) {
			return $mcp;
		}
		$code = 'return (function(){ $p=get_post(' . $post_id . '); if(!$p){ return array("ok"=>false,"error"=>"Post not found"); } $fs=get_post_meta($p->ID,"rank_math_schema_FAQPage",true); $fs_str=is_array($fs)?(empty($fs)?"":(string)wp_json_encode($fs)):(string)$fs; return array("ok"=>true,"id"=>(int)$p->ID,"url"=>(string)get_permalink($p),"title"=>(string)get_the_title($p),"content"=>(string)$p->post_content,"status"=>(string)$p->post_status,"type"=>(string)$p->post_type,"faqMeta"=>(string)get_post_meta($p->ID,"faq",true),"seoFaqMeta"=>(string)get_post_meta($p->ID,"seo_faq",true),"faqSchemaMeta"=>$fs_str,"seoTitle"=>(string)(get_post_meta($p->ID,"rank_math_title",true)?:get_post_meta($p->ID,"_yoast_wpseo_title",true)),"seoDescription"=>(string)(get_post_meta($p->ID,"rank_math_description",true)?:get_post_meta($p->ID,"_yoast_wpseo_metadesc",true))); })();';
		$res  = $mcp->call_tool( 'neo-mcp_php', 'run', array( 'code' => $code ) );
		if ( empty( $res['ok'] ) ) {
			return new WP_Error( 'neo-pulse_aiseo_audit_read', (string) ( $res['error'] ?? 'Neo MCP read failed' ) );
		}
		$data = isset( $res['data'] ) && is_array( $res['data'] ) ? $res['data'] : null;
		if ( ! is_array( $data ) || empty( $data['ok'] ) ) {
			return new WP_Error( 'neo-pulse_aiseo_audit_read', (string) ( is_array( $data ) ? ( $data['error'] ?? 'Neo MCP read failed' ) : 'Neo MCP read failed' ) );
		}
		return $data;
	}

	/**
	 * @param array<string,mixed> $site
	 * @return int|WP_Error
	 */
	public static function resolve_post_id( array $site, string $url ) {
		$mcp = self::mcp_client( $site );
		if ( is_wp_error( $mcp ) ) {
			return $mcp;
		}
		$code = 'return (function(){ return array("ok"=>true,"id"=>(int)url_to_postid(' . var_export( $url, true ) . ')); })();';
		$res  = $mcp->call_tool( 'neo-mcp_php', 'run', array( 'code' => $code ) );
		$id   = (int) ( $res['data']['id'] ?? 0 );
		if ( empty( $res['ok'] ) || $id <= 0 ) {
			return new WP_Error( 'neo-pulse_aiseo_audit_resolve', 'No WordPress post found for ' . $url );
		}
		return $id;
	}

	/**
	 * @param array<string,mixed> $site
	 * @return true|WP_Error
	 */
	public static function update_post_content( array $site, int $post_id, string $content ) {
		if ( $post_id <= 0 ) {
			return new WP_Error( 'neo-pulse_aiseo_audit_update', 'Missing post id' );
		}
		$mcp = self::mcp_client( $site );
		if ( is_wp_error( $mcp ) ) {
			return $mcp;
		}
		$html = var_export( $content, true );
		$code = 'return (function(){ $r=wp_update_post(array("ID"=>' . $post_id . ',"post_content"=>' . $html . '), true); if(is_wp_error($r)){ return array("ok"=>false,"error"=>$r->get_error_message()); } clean_post_cache(' . $post_id . '); return array("ok"=>true); })();';
		$res  = $mcp->call_tool( 'neo-mcp_php', 'run', array( 'code' => $code ) );
		if ( empty( $res['ok'] ) ) {
			return new WP_Error( 'neo-pulse_aiseo_audit_update', (string) ( $res['error'] ?? 'Neo MCP update failed' ) );
		}
		$data = isset( $res['data'] ) && is_array( $res['data'] ) ? $res['data'] : null;
		if ( is_array( $data ) && empty( $data['ok'] ) ) {
			return new WP_Error( 'neo-pulse_aiseo_audit_update', (string) ( $data['error'] ?? 'Neo MCP update failed' ) );
		}
		return true;
	}

	/**
	 * Update Rank Math / Yoast SEO title and description via Neo MCP when F5 fails.
	 *
	 * @param array<string,mixed> $site
	 * @return true|WP_Error
	 */
	public static function update_seo_meta( array $site, int $post_id, string $seo_title, string $seo_description ) {
		if ( $post_id <= 0 ) {
			return new WP_Error( 'neo-pulse_aiseo_audit_meta', 'Missing post id' );
		}
		$seo_title       = trim( $seo_title );
		$seo_description = trim( $seo_description );
		if ( $seo_title === '' && $seo_description === '' ) {
			return true;
		}
		$mcp = self::mcp_client( $site );
		if ( is_wp_error( $mcp ) ) {
			return $mcp;
		}
		$title_lit = var_export( $seo_title, true );
		$desc_lit  = var_export( $seo_description, true );
		$code      = 'return (function(){ $id=' . $post_id . '; $t=' . $title_lit . '; $d=' . $desc_lit . '; $has_yoast=(get_post_meta($id,"_yoast_wpseo_title",true)!==""||get_post_meta($id,"_yoast_wpseo_metadesc",true)!==""); if($t!==""){ update_post_meta($id,"rank_math_title",$t); if($has_yoast){ update_post_meta($id,"_yoast_wpseo_title",$t); } } if($d!==""){ update_post_meta($id,"rank_math_description",$d); if($has_yoast){ update_post_meta($id,"_yoast_wpseo_metadesc",$d); } } clean_post_cache($id); return array("ok"=>true); })();';
		$res       = $mcp->call_tool( 'neo-mcp_php', 'run', array( 'code' => $code ) );
		if ( empty( $res['ok'] ) ) {
			return new WP_Error( 'neo-pulse_aiseo_audit_meta', (string) ( $res['error'] ?? 'SEO meta update failed' ) );
		}
		return true;
	}

	/**
	 * Deterministic FAQPage sync from <details>/<summary> pairs.
	 *
	 * @param array<string,mixed> $site
	 * @return int|WP_Error Number of synced FAQ pairs (0 when none found).
	 */
	public static function sync_faq_schema( array $site, int $post_id, string $html ) {
		$faqs = self::extract_details_faqs( $html );
		if ( array() === $faqs ) {
			return 0;
		}
		$schema = array(
			'@context'   => 'https://schema.org',
			'@type'      => 'FAQPage',
			'metadata'   => array(
				'title'     => 'FAQ',
				'type'      => 'template',
				'isPrimary' => false,
			),
			'mainEntity' => array_map(
				static function ( array $faq ) {
					return array(
						'@type'          => 'Question',
						'name'           => $faq['question'],
						'acceptedAnswer' => array(
							'@type' => 'Answer',
							'text'  => $faq['answer'],
						),
					);
				},
				$faqs
			),
		);
		$json = wp_json_encode( $schema );
		if ( ! is_string( $json ) ) {
			return new WP_Error( 'neo-pulse_aiseo_audit_faq', 'Could not encode FAQ schema' );
		}
		$mcp = self::mcp_client( $site );
		if ( is_wp_error( $mcp ) ) {
			return $mcp;
		}
		// Store a PHP array with metadata so Neo_Pulse_Wp_Seo_Schema::stored_snippets() can render it.
		$code = 'return (function(){ $schema=json_decode(' . wp_json_encode( $json ) . ', true); if(!is_array($schema)||empty($schema["@type"])||empty($schema["mainEntity"])||!is_array($schema["mainEntity"])){ return array("ok"=>false,"error"=>"Empty or invalid FAQPage schema"); } if(empty($schema["metadata"])||!is_array($schema["metadata"])){ $schema["metadata"]=array("title"=>"FAQ","type"=>"template","isPrimary"=>false); } update_post_meta(' . $post_id . ',"rank_math_schema_FAQPage",wp_slash($schema)); return array("ok"=>true,"count"=>' . count( $faqs ) . '); })();';
		$res  = $mcp->call_tool( 'neo-mcp_php', 'run', array( 'code' => $code ) );
		if ( empty( $res['ok'] ) ) {
			return new WP_Error( 'neo-pulse_aiseo_audit_faq', (string) ( $res['error'] ?? 'FAQ schema sync failed' ) );
		}
		return count( $faqs );
	}

	/**
	 * @param array<string,mixed> $site
	 * @return true|WP_Error
	 */
	public static function purge_cache( array $site, string $url ) {
		$mcp = self::mcp_client( $site );
		if ( is_wp_error( $mcp ) ) {
			return $mcp;
		}
		$url_lit = var_export( $url, true );
		$code    = 'return (function(){ $url=' . $url_lit . '; if(function_exists("nitropack_sdk_purge")){ @nitropack_sdk_purge(null,null,$url); } if(function_exists("rocket_clean_post") && function_exists("url_to_postid")){ $id=(int)url_to_postid($url); if($id>0){ @rocket_clean_post($id); } } if(function_exists("wp_cache_flush")){ @wp_cache_flush(); } return array("ok"=>true); })();';
		$res     = $mcp->call_tool( 'neo-mcp_php', 'run', array( 'code' => $code ) );
		if ( empty( $res['ok'] ) ) {
			return new WP_Error( 'neo-pulse_aiseo_audit_purge', (string) ( $res['error'] ?? 'Cache purge failed' ) );
		}
		return true;
	}

	/**
	 * @param array<string,mixed> $site
	 * @param array<string,mixed> $page
	 * @return array<string,mixed>|WP_Error
	 */
	public static function grade_html( array $site, array $page, string $html, string $phase ) {
		$model  = class_exists( 'Neo_Pulse_App_Openrouter_Agent_Models' )
			? Neo_Pulse_App_Openrouter_Agent_Models::resolve( 'blog' )
			: 'google/gemini-2.5-flash';
		$system = self::system_prompt();
		if ( is_wp_error( $system ) ) {
			return $system;
		}
		$user = self::grade_user_prompt( $site, $page, $html, $phase );
		$raw  = self::openrouter_json( $model, $system, $user );
		if ( is_wp_error( $raw ) ) {
			return $raw;
		}
		$grade = isset( $raw['grade'] ) && is_array( $raw['grade'] ) ? $raw['grade'] : null;
		$rows  = isset( $raw['rows'] ) && is_array( $raw['rows'] ) ? $raw['rows'] : null;
		if ( $grade === null || $rows === null ) {
			return new WP_Error( 'neo-pulse_aiseo_audit_json', 'OpenRouter grade reply missing grade or rows' );
		}
		$score  = isset( $grade['score'] ) ? (float) $grade['score'] : 0.0;
		$letter = trim( (string) ( $grade['letter'] ?? '' ) );
		if ( $letter === '' ) {
			$letter = self::letter_for_score( $score );
		}
		$normalized = array();
		foreach ( $rows as $row ) {
			if ( ! is_array( $row ) ) {
				continue;
			}
			$id = strtoupper( trim( (string) ( $row['id'] ?? '' ) ) );
			if ( $id === '' ) {
				continue;
			}
			$status = strtolower( trim( (string) ( $row['status'] ?? '' ) ) );
			if ( ! in_array( $status, array( 'pass', 'fail', 'na' ), true ) ) {
				continue;
			}
			$normalized[] = array(
				'id'       => $id,
				'status'   => $status,
				'evidence' => trim( (string) ( $row['evidence'] ?? '' ) ),
				'fix'     => trim( (string) ( $row['fix'] ?? '' ) ),
			);
		}
		return array(
			'score'  => $score,
			'letter' => $letter,
			'rows'   => $normalized,
		);
	}

	/**
	 * @param array<string,mixed>            $site
	 * @param array<string,mixed>            $page
	 * @param array<int,array<string,mixed>> $fail_rows
	 * @return array{edits:array<int,array{rowId:string,summary:string,search:string,replace:string}>,seoTitle:string,seoDescription:string}|WP_Error
	 */
	public static function plan_fixes( array $site, array $page, string $html, array $fail_rows ) {
		$model  = class_exists( 'Neo_Pulse_App_Openrouter_Agent_Models' )
			? Neo_Pulse_App_Openrouter_Agent_Models::resolve( 'blog' )
			: 'google/gemini-2.5-flash';
		$system = self::system_prompt();
		if ( is_wp_error( $system ) ) {
			return $system;
		}
		$contract = "\n\nFIX MODE: Return JSON only: "
			. '{"edits":[{"rowId":"B2","summary":"Short plain-English description of what was fixed","search":"exact live HTML substring","replace":"replacement HTML"}],"seoTitle":"","seoDescription":""}. '
			. 'Produce concrete surgical edits for EVERY fixable failing row (cohesion, missing Research section before References/FAQ, unescaped & entities, repeated boilerplate, broken links/tags, FAQ extractability, etc.). References may list only third-party external URLs. Never add this client\'s own pages, blogs, or service URLs to References. '
			. 'Copy search verbatim from PAGE HTML so it matches cleanly. Populate seoTitle or seoDescription only when F5 fails. Preserve tables, TOC, FAQ accordion, and passing sections.';
		$user     = self::grade_user_prompt( $site, $page, $html, 'fix' )
			. "\n\nFAILING ROWS JSON:\n" . wp_json_encode( array_values( $fail_rows ) )
			. "\n\nReturn JSON edits only.";
		$raw = self::openrouter_json( $model, $system . $contract, $user );
		if ( is_wp_error( $raw ) ) {
			return $raw;
		}
		$edits = isset( $raw['edits'] ) && is_array( $raw['edits'] ) ? $raw['edits'] : null;
		if ( $edits === null ) {
			return new WP_Error( 'neo-pulse_aiseo_audit_json', 'OpenRouter fix reply missing edits array' );
		}
		$out = array();
		foreach ( $edits as $edit ) {
			if ( ! is_array( $edit ) ) {
				continue;
			}
			$search = (string) ( $edit['search'] ?? '' );
			if ( $search === '' ) {
				continue;
			}
			$out[] = array(
				'rowId'   => strtoupper( trim( (string) ( $edit['rowId'] ?? $edit['id'] ?? '' ) ) ),
				'summary' => trim( (string) ( $edit['summary'] ?? $edit['reason'] ?? '' ) ),
				'search'  => $search,
				'replace' => (string) ( $edit['replace'] ?? '' ),
			);
		}
		return array(
			'edits'          => $out,
			'seoTitle'       => trim( (string) ( $raw['seoTitle'] ?? '' ) ),
			'seoDescription' => trim( (string) ( $raw['seoDescription'] ?? '' ) ),
		);
	}

	/**
	 * Apply edits and return the updated HTML.
	 *
	 * @param array<int,array<string,string>> $edits
	 */
	public static function apply_edits( string $html, array $edits ): string {
		$res = self::apply_edits_detailed( $html, $edits );
		return $res['html'];
	}

	/**
	 * Apply edits with resilient CRLF/whitespace/entity fallback matching and full change tracking.
	 *
	 * @param array<int,array<string,string>> $edits
	 * @return array{html:string,applied:array<int,array{rowId:string,summary:string,before:string,after:string}>,skipped:int}
	 */
	public static function apply_edits_detailed( string $html, array $edits ): array {
		$applied = array();
		$skipped = 0;
		foreach ( $edits as $edit ) {
			$search  = (string) ( $edit['search'] ?? '' );
			$replace = (string) ( $edit['replace'] ?? '' );
			if ( $search === '' || $search === $replace ) {
				continue;
			}
			$matched = '';
			$pos     = strpos( $html, $search );
			if ( $pos !== false ) {
				$matched = $search;
				$html    = substr( $html, 0, $pos ) . $replace . substr( $html, $pos + strlen( $search ) );
			} else {
				// Retry once with flexible whitespace + &amp;/& matching so minor formatting diffs never drop a real fix.
				$parts   = preg_split( '/\s+/u', trim( $search ) );
				$escaped = array();
				foreach ( (array) $parts as $part ) {
					$quoted    = preg_quote( (string) $part, '/' );
					$quoted    = str_replace( array( '&amp;', '&' ), '(?:&amp;|&)', $quoted );
					$escaped[] = $quoted;
				}
				if ( $escaped !== array() ) {
					$pattern = '/' . implode( '\s+', $escaped ) . '/u';
					if ( @preg_match( $pattern, $html, $m, PREG_OFFSET_CAPTURE ) === 1 && isset( $m[0][0], $m[0][1] ) ) {
						$matched = (string) $m[0][0];
						$offset  = (int) $m[0][1];
						$html    = substr( $html, 0, $offset ) . $replace . substr( $html, $offset + strlen( $matched ) );
					}
				}
			}
			if ( $matched === '' ) {
				++$skipped;
				continue;
			}
			$summary = trim( (string) ( $edit['summary'] ?? '' ) );
			if ( $summary === '' ) {
				$summary = 'Updated live HTML passage';
			}
			$applied[] = array(
				'rowId'   => strtoupper( trim( (string) ( $edit['rowId'] ?? '' ) ) ),
				'summary' => $summary,
				'before'  => self::plain_excerpt( $matched, 160 ),
				'after'   => self::plain_excerpt( $replace, 160 ),
			);
		}
		return array(
			'html'    => $html,
			'applied' => $applied,
			'skipped' => $skipped,
		);
	}

	private static function plain_excerpt( string $html, int $limit = 160 ): string {
		$plain = trim( preg_replace( '/\s+/u', ' ', strip_tags( html_entity_decode( $html, ENT_QUOTES, 'UTF-8' ) ) ) ?? '' );
		if ( strlen( $plain ) <= $limit ) {
			return $plain;
		}
		return rtrim( substr( $plain, 0, $limit - 3 ) ) . '...';
	}

	/**
	 * @param array<string,mixed> $site
	 * @param array<string,mixed> $item postId, url, title, beforeHtml
	 * @return array<string,mixed>
	 */
	public static function audit_post( array $site, array $item ): array {
		$post_id = (int) ( $item['postId'] ?? $item['id'] ?? 0 );
		$url     = trim( (string) ( $item['url'] ?? '' ) );
		$title   = trim( (string) ( $item['title'] ?? '' ) );
		$before  = self::cap_before_html( (string) ( $item['beforeHtml'] ?? '' ) );
		$report  = array(
			'postId'       => $post_id,
			'url'          => $url,
			'title'        => $title,
			'beforeScore'  => null,
			'beforeLetter' => '',
			'afterScore'   => null,
			'afterLetter'  => '',
			'fixedIds'     => array(),
			'changes'      => array(),
			'remaining'    => array(),
			'rows'         => array(),
			'error'        => '',
		);
		try {
			if ( $post_id <= 0 && $url !== '' ) {
				$resolved = self::resolve_post_id( $site, $url );
				if ( is_wp_error( $resolved ) ) {
					$report['error'] = $resolved->get_error_message();
					return $report;
				}
				$post_id          = $resolved;
				$report['postId'] = $post_id;
			}
			$live = self::read_post_bundle( $site, $post_id );
			if ( is_wp_error( $live ) ) {
				$report['error'] = $live->get_error_message();
				return $report;
			}
			$report['url']   = $url !== '' ? $url : (string) ( $live['url'] ?? '' );
			$report['title'] = $title !== '' ? $title : (string) ( $live['title'] ?? '' );
			$live_html       = (string) ( $live['content'] ?? '' );
			$pre_html        = $before !== '' ? $before : $live_html;

			$pre = self::grade_html( $site, $live, $pre_html, 'before' );
			if ( is_wp_error( $pre ) ) {
				$report['error'] = $pre->get_error_message();
				return $report;
			}
			$report['beforeScore']  = (float) $pre['score'];
			$report['beforeLetter'] = (string) $pre['letter'];

			if ( $before !== '' && $before !== $live_html ) {
				$post = self::grade_html( $site, $live, $live_html, 'after' );
				if ( is_wp_error( $post ) ) {
					$report['error'] = $post->get_error_message();
					return $report;
				}
			} else {
				$post = $pre;
			}

			$all_fail_ids    = array();
			$applied_changes = array();
			$current_bundle  = $live;
			$current_html    = $live_html;
			$max_fix_passes  = 2;

			for ( $pass = 1; $pass <= $max_fix_passes; $pass++ ) {
				$fail_rows = array();
				foreach ( (array) $post['rows'] as $row ) {
					if ( is_array( $row ) && (string) ( $row['status'] ?? '' ) === 'fail' ) {
						$fail_rows[] = $row;
						$rid         = strtoupper( trim( (string) ( $row['id'] ?? '' ) ) );
						if ( $rid !== '' ) {
							$all_fail_ids[] = $rid;
						}
					}
				}

				$did_write = false;

				// Sync missing FAQPage schema via Neo MCP even when no HTML edit is needed.
				$has_faq_schema = trim( (string) ( $current_bundle['faqSchemaMeta'] ?? '' ) ) !== '';
				if ( ! $has_faq_schema && self::extract_details_faqs( $current_html ) !== array() ) {
					$faq_count = self::sync_faq_schema( $site, $post_id, $current_html );
					if ( is_wp_error( $faq_count ) ) {
						$report['error'] = $faq_count->get_error_message();
					} elseif ( $faq_count > 0 ) {
						$did_write         = true;
						$has_faq_schema    = true;
						$applied_changes[] = array(
							'rowId'   => 'A5',
							'summary' => 'Synced FAQPage JSON-LD schema via Neo MCP (' . $faq_count . ' Q&As)',
							'before'  => 'Missing neo_pulse_seo_schema_FAQPage meta',
							'after'   => 'Stored FAQPage schema (' . $faq_count . ' questions)',
						);
					}
				}

				if ( $fail_rows === array() ) {
					if ( $did_write ) {
						self::purge_cache( $site, (string) $report['url'] );
						$reread = self::read_post_bundle( $site, $post_id );
						if ( ! is_wp_error( $reread ) ) {
							$current_bundle = $reread;
							$current_html   = (string) ( $reread['content'] ?? '' );
							$regraded       = self::grade_html( $site, $reread, $current_html, 'verified' );
							if ( ! is_wp_error( $regraded ) ) {
								$post = $regraded;
							}
						}
					}
					break;
				}

				$planned = self::plan_fixes( $site, $current_bundle, $current_html, $fail_rows );
				if ( is_wp_error( $planned ) ) {
					$report['error'] = $planned->get_error_message();
					break;
				}

				$applied_res  = self::apply_edits_detailed( $current_html, (array) $planned['edits'] );
				$working_html = $applied_res['html'];
				$html_changed = ( $working_html !== $current_html );

				if ( $html_changed ) {
					$written = self::update_post_content( $site, $post_id, $working_html );
					if ( is_wp_error( $written ) ) {
						$report['error'] = $written->get_error_message();
						break;
					}
					$did_write = true;
					foreach ( $applied_res['applied'] as $chg ) {
						$applied_changes[] = $chg;
					}
					$faq_count = self::sync_faq_schema( $site, $post_id, $working_html );
					if ( is_wp_error( $faq_count ) ) {
						$report['error'] = $faq_count->get_error_message();
					} elseif ( $faq_count > 0 && ! $has_faq_schema ) {
						$applied_changes[] = array(
							'rowId'   => 'A5',
							'summary' => 'Synced FAQPage JSON-LD schema via Neo MCP (' . $faq_count . ' Q&As)',
							'before'  => 'Missing or stale FAQPage schema',
							'after'   => 'Stored FAQPage schema (' . $faq_count . ' questions)',
						);
					}
				}

				$new_seo_title = trim( (string) ( $planned['seoTitle'] ?? '' ) );
				$new_seo_desc  = trim( (string) ( $planned['seoDescription'] ?? '' ) );
				$old_seo_title = trim( (string) ( $current_bundle['seoTitle'] ?? '' ) );
				$old_seo_desc  = trim( (string) ( $current_bundle['seoDescription'] ?? '' ) );
				$meta_changed  = ( $new_seo_title !== '' && $new_seo_title !== $old_seo_title )
					|| ( $new_seo_desc !== '' && $new_seo_desc !== $old_seo_desc );
				if ( $meta_changed ) {
					$meta_res = self::update_seo_meta(
						$site,
						$post_id,
						$new_seo_title !== $old_seo_title ? $new_seo_title : '',
						$new_seo_desc !== $old_seo_desc ? $new_seo_desc : ''
					);
					if ( is_wp_error( $meta_res ) ) {
						$report['error'] = $meta_res->get_error_message();
					} else {
						$did_write         = true;
						$applied_changes[] = array(
							'rowId'   => 'F5',
							'summary' => 'Updated SEO title/meta description via Neo MCP',
							'before'  => trim( $old_seo_title . ( $old_seo_desc !== '' ? ' | ' . $old_seo_desc : '' ) ),
							'after'   => trim( ( $new_seo_title !== '' ? $new_seo_title : $old_seo_title ) . ( $new_seo_desc !== '' ? ' | ' . $new_seo_desc : '' ) ),
						);
					}
				}

				if ( ! $did_write ) {
					break;
				}

				$purge = self::purge_cache( $site, (string) $report['url'] );
				if ( is_wp_error( $purge ) && $report['error'] === '' ) {
					$report['error'] = $purge->get_error_message();
				}
				$reread = self::read_post_bundle( $site, $post_id );
				if ( is_wp_error( $reread ) ) {
					$report['error'] = $reread->get_error_message();
					break;
				}
				$current_bundle = $reread;
				$current_html   = (string) ( $reread['content'] ?? '' );
				$regraded       = self::grade_html( $site, $reread, $current_html, 'verified' );
				if ( is_wp_error( $regraded ) ) {
					$report['error'] = $regraded->get_error_message();
					break;
				}
				$post = $regraded;
			}

			$fixed     = array();
			$remaining = array();
			foreach ( (array) $post['rows'] as $row ) {
				if ( ! is_array( $row ) ) {
					continue;
				}
				$rid    = strtoupper( trim( (string) ( $row['id'] ?? '' ) ) );
				$status = (string) ( $row['status'] ?? '' );
				if ( $status === 'pass' && in_array( $rid, $all_fail_ids, true ) ) {
					$fixed[] = $rid;
				} elseif ( $status === 'fail' ) {
					$remaining[] = array(
						'id'       => $rid,
						'evidence' => trim( (string) ( $row['evidence'] ?? '' ) ),
						'fix'      => trim( (string) ( $row['fix'] ?? '' ) ),
					);
				}
			}
			foreach ( $applied_changes as $chg ) {
				if ( ! empty( $chg['rowId'] ) && ! in_array( $chg['rowId'], $fixed, true ) ) {
					$still_failing = false;
					foreach ( $remaining as $rem ) {
						if ( ( $rem['id'] ?? '' ) === $chg['rowId'] ) {
							$still_failing = true;
							break;
						}
					}
					if ( ! $still_failing ) {
						$fixed[] = (string) $chg['rowId'];
					}
				}
			}

			$report['fixedIds']    = array_values( array_unique( $fixed ) );
			$report['changes']     = $applied_changes;
			$report['remaining']   = $remaining;
			$report['afterScore']  = (float) $post['score'];
			$report['afterLetter'] = (string) $post['letter'];
			$report['rows']        = (array) $post['rows'];
			return $report;
		} catch ( Throwable $e ) {
			$report['error'] = $e->getMessage();
			return $report;
		}
	}

	/**
	 * @param array<int,array<string,mixed>> $reports
	 * @param array<string,mixed>            $inventory
	 * @return array<string,mixed>
	 */
	public static function rollup( array $reports, array $inventory ): array {
		$posts  = (int) ( $inventory['pageCount'] ?? count( $reports ) );
		$fixed  = 0;
		$errors = 0;
		foreach ( $reports as $report ) {
			if ( ! is_array( $report ) ) {
				continue;
			}
			if ( trim( (string) ( $report['error'] ?? '' ) ) !== '' ) {
				++$errors;
			}
			$ids = isset( $report['fixedIds'] ) && is_array( $report['fixedIds'] ) ? $report['fixedIds'] : array();
			$fixed += count( $ids );
		}
		return array(
			'counts'  => array(
				'postsAudited' => $posts,
				'fixesApplied' => $fixed,
				'errors'       => $errors,
			),
			'summary' => 'Audited ' . $posts . ' posts. Fixed ' . $fixed . ' checklist rows.'
				. ( $errors > 0 ? ( ' ' . $errors . ' post error(s).' ) : '' ),
		);
	}

	/**
	 * @return array<int,array{question:string,answer:string}>
	 */
	public static function extract_details_faqs( string $html ): array {
		$out = array();
		if ( $html === '' || ! class_exists( 'DOMDocument' ) ) {
			return $out;
		}
		$prev = libxml_use_internal_errors( true );
		$dom  = new DOMDocument();
		$ok   = $dom->loadHTML( '<?xml encoding="utf-8" ?>' . $html, LIBXML_HTML_NOIMPLIED | LIBXML_HTML_NODEFDTD );
		libxml_clear_errors();
		libxml_use_internal_errors( $prev );
		if ( ! $ok ) {
			return $out;
		}
		foreach ( $dom->getElementsByTagName( 'details' ) as $details ) {
			$summary = '';
			$answer  = '';
			foreach ( $details->childNodes as $child ) {
				if ( ! ( $child instanceof DOMElement ) ) {
					continue;
				}
				if ( strtolower( $child->tagName ) === 'summary' ) {
					$summary = trim( preg_replace( '/\s+/u', ' ', $child->textContent ?? '' ) ?? '' );
				}
			}
			$clone = $details->cloneNode( true );
			if ( $clone instanceof DOMElement ) {
				foreach ( $clone->getElementsByTagName( 'summary' ) as $sum ) {
					if ( $sum->parentNode ) {
						$sum->parentNode->removeChild( $sum );
					}
				}
				$answer = trim( preg_replace( '/\s+/u', ' ', $clone->textContent ?? '' ) ?? '' );
			}
			if ( $summary !== '' && $answer !== '' ) {
				$out[] = array(
					'question' => $summary,
					'answer'   => $answer,
				);
			}
		}
		return $out;
	}

	/**
	 * @return string|WP_Error
	 */
	private static function system_prompt() {
		$skill = Neo_Pulse_App_Skill_Markdown::read( 'aiseo-blog-audit', 'SKILL.md', 'neo-pulse_aiseo_skill' );
		if ( is_wp_error( $skill ) ) {
			return $skill;
		}
		$rules = Neo_Pulse_App_Skill_Markdown::read( 'aiseo-blog-audit', 'references/checklist-rules.md', 'neo-pulse_aiseo_rules' );
		if ( is_wp_error( $rules ) ) {
			return $rules;
		}
		$contract = 'Senior AISEO / GEO editor. Score every checklist row A1-G2 with evidence quoting live passages. '
			. 'Return one JSON object: {"url":"","postId":0,"grade":{"score":0,"letter":"A"},"rows":[{"id":"A1","status":"pass","evidence":"","fix":""}]}. '
			. 'Statuses: pass|fail|na. Surgical fixes only for fail rows. Never invent prices or rewrite passing sections.';
		return $skill . "\n\n--- CHECKLIST RULES ---\n" . $rules . "\n--- END CHECKLIST RULES ---\n\n" . $contract;
	}

	/**
	 * @param array<string,mixed> $site
	 * @param array<string,mixed> $page
	 */
	private static function grade_user_prompt( array $site, array $page, string $html, string $phase ): string {
		$brand = self::public_name( $site );
		$locs  = isset( $site['locations'] ) && is_array( $site['locations'] ) ? $site['locations'] : array();
		$cities = array();
		foreach ( $locs as $loc ) {
			if ( is_array( $loc ) ) {
				$city = trim( (string) ( $loc['city'] ?? $loc['name'] ?? '' ) );
				if ( $city !== '' ) {
					$cities[] = $city;
				}
			}
		}
		return "Phase: {$phase}\nBrand: {$brand}\nCities: " . implode( ', ', $cities )
			. "\nPAGE JSON:\n" . wp_json_encode(
				array(
					'id'             => (int) ( $page['id'] ?? $page['postId'] ?? 0 ),
					'url'            => (string) ( $page['url'] ?? '' ),
					'title'          => (string) ( $page['title'] ?? '' ),
					'faqMeta'        => (string) ( $page['faqMeta'] ?? '' ) !== '',
					'seoFaqMeta'     => (string) ( $page['seoFaqMeta'] ?? '' ) !== '',
					'faqSchemaMeta'  => (string) ( $page['faqSchemaMeta'] ?? '' ) !== '',
					'seoTitle'       => (string) ( $page['seoTitle'] ?? '' ),
					'seoDescription' => (string) ( $page['seoDescription'] ?? '' ),
				)
			)
			. "\n\nPAGE HTML:\n" . $html . "\n\nReturn JSON only.";
	}

	/**
	 * @param array<string,mixed> $site
	 * @return Neo_Pulse_App_Neo_Mcp_Client|WP_Error
	 */
	private static function mcp_client( array $site ) {
		$site_url     = trim( (string) ( $site['siteUrl'] ?? '' ) );
		$username     = trim( (string) ( $site['username'] ?? '' ) );
		$app_password = (string) ( $site['appPassword'] ?? '' );
		if ( $site_url === '' || $username === '' || $app_password === '' ) {
			return new WP_Error( 'neo-pulse_aiseo_audit_site', 'Site URL, username, and application password are required' );
		}
		if ( ! class_exists( 'Neo_Pulse_App_Neo_Mcp_Client' ) ) {
			return new WP_Error( 'neo-pulse_aiseo_audit_site', 'Neo MCP client is not loaded' );
		}
		$normalized = class_exists( 'Neo_Pulse_App_Wp_Url_Normalize' )
			? Neo_Pulse_App_Wp_Url_Normalize::normalize_url( $site_url )
			: untrailingslashit( $site_url );
		return new Neo_Pulse_App_Neo_Mcp_Client( $normalized, $username, $app_password );
	}

	/**
	 * Parse OpenRouter "can only afford N" so we retry at the key's full allowance.
	 */
	private static function openrouter_affordable_max_tokens( string $body ): int {
		if ( ! preg_match( '/can only afford\s+(\d+)/i', $body, $m ) ) {
			return 0;
		}
		$n = (int) $m[1];
		return $n > 0 ? $n : 0;
	}

	/**
	 * @return array<string,mixed>|WP_Error
	 */
	private static function openrouter_json( string $model, string $system, string $user ) {
		if ( ! class_exists( 'Neo_Pulse_App_Secrets' ) ) {
			return new WP_Error( 'neo-pulse_openrouter', 'OpenRouter API key is not configured on the server' );
		}
		$primary   = trim( (string) Neo_Pulse_App_Secrets::openrouter_api_key() );
		$workspace = trim( (string) Neo_Pulse_App_Secrets::workspace_openrouter_api_key() );
		$api_keys  = array();
		foreach ( array( $primary, $workspace ) as $candidate ) {
			if ( $candidate !== '' && ! in_array( $candidate, $api_keys, true ) ) {
				$api_keys[] = $candidate;
			}
		}
		if ( $api_keys === array() ) {
			return new WP_Error( 'neo-pulse_openrouter', 'OpenRouter API key is not configured on the server' );
		}

		$prompt_chars = strlen( $system ) + strlen( $user );
		$last_error   = new WP_Error( 'neo-pulse_openrouter', 'OpenRouter HTTP request failed' );

		foreach ( $api_keys as $key_index => $api_key ) {
			$headers = class_exists( 'Neo_Pulse_App_Openrouter_Attribution' )
				? Neo_Pulse_App_Openrouter_Attribution::request_headers( $api_key )
				: array(
					'Authorization' => 'Bearer ' . $api_key,
					'Content-Type'  => 'application/json',
				);
			$max_tokens = 200000;
			$attempted  = array();

			for ( $attempt = 0; $attempt < 2; $attempt++ ) {
				$attempted[] = $max_tokens;
				$payload     = array(
					'model'           => $model,
					'max_tokens'      => $max_tokens,
					'response_format' => array( 'type' => 'json_object' ),
					'messages'        => array(
						array( 'role' => 'system', 'content' => $system ),
						array( 'role' => 'user', 'content' => $user ),
					),
				);
				self::note_api(
					array(
						'kind'        => 'llm_call',
						'model'       => $model,
						'promptChars' => $prompt_chars,
						'maxTokens'   => $max_tokens,
						'attempt'     => $attempt + 1,
						'keyIndex'    => $key_index + 1,
					)
				);
				$started = microtime( true );
				$res     = wp_remote_post(
					'https://openrouter.ai/api/v1/chat/completions',
					array(
						'timeout' => 180,
						'headers' => $headers,
						'body'    => wp_json_encode( $payload ),
					)
				);
				$seconds = round( ( microtime( true ) - $started ), 1 );
				if ( is_wp_error( $res ) ) {
					self::note_api( array( 'kind' => 'llm_fail', 'seconds' => $seconds, 'error' => $res->get_error_message() ) );
					$last_error = $res;
					break;
				}
				$code = (int) wp_remote_retrieve_response_code( $res );
				$body = (string) wp_remote_retrieve_body( $res );
				self::note_api(
					array(
						'kind'       => $code >= 200 && $code < 300 ? 'llm_ok' : 'llm_fail',
						'status'     => $code,
						'seconds'    => $seconds,
						'replyChars' => strlen( $body ),
						'maxTokens'  => $max_tokens,
					)
				);
				if ( $code >= 200 && $code < 300 ) {
					$decoded = json_decode( $body, true );
					$content = '';
					if ( is_array( $decoded ) && isset( $decoded['choices'][0]['message']['content'] ) ) {
						$content = (string) $decoded['choices'][0]['message']['content'];
					}
					$json = json_decode( $content, true );
					if ( ! is_array( $json ) ) {
						return new WP_Error( 'neo-pulse_aiseo_audit_json', 'OpenRouter reply was not valid JSON' );
					}
					return $json;
				}

				$afford = self::openrouter_affordable_max_tokens( $body );
				if ( $afford > 0 && $afford < $max_tokens && ! in_array( $afford, $attempted, true ) ) {
					// Keep the full window; only shrink to the key's stated allowance.
					$max_tokens = $afford;
					continue;
				}

				$snippet = trim( wp_strip_all_tags( $body ) );
				if ( strlen( $snippet ) > 280 ) {
					$snippet = substr( $snippet, 0, 280 );
				}
				$msg = 'OpenRouter HTTP ' . $code;
				if ( $snippet !== '' ) {
					$msg .= ': ' . $snippet;
				}
				$last_error = new WP_Error( 'neo-pulse_openrouter', $msg );

				// Site key 401/402/403 → try the workspace key next (same full max_tokens).
				if ( in_array( $code, array( 401, 402, 403 ), true ) && $key_index < count( $api_keys ) - 1 ) {
					break;
				}
				return $last_error;
			}
		}

		return $last_error;
	}
}
