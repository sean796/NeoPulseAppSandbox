<?php
/**
 * HTML Proof: mechanical HTML fixes, section dedupe, optional non-web OpenRouter call.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Html_Proof_Worker {

	const BATCH_SIZE = 1;
	/** Non-web chat model for grounded gap fills and later-section rewrites. */
	const CHAT_MODEL = 'openai/gpt-4o-mini';

	/** Technical / non-visitor REST types skipped on whole-site scan. */
	private const SKIP_TYPES = array(
		'attachment',
		'revision',
		'nav_menu_item',
		'custom_css',
		'customize_changeset',
		'oembed_cache',
		'user_request',
		'wp_block',
		'wp_template',
		'wp_template_part',
		'wp_global_styles',
		'wp_navigation',
		'wp_font_family',
		'wp_font_face',
		'elementor_library',
		'e-floating-buttons',
		'e-landing-page',
	);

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
			'finish'      => (string) ( $event['finish'] ?? '' ),
			'seconds'     => isset( $event['seconds'] ) ? (float) $event['seconds'] : null,
			'status'      => isset( $event['status'] ) ? (int) $event['status'] : null,
			'url'         => (string) ( $event['url'] ?? '' ),
			'label'       => (string) ( $event['label'] ?? '' ),
			'error'       => (string) ( $event['error'] ?? '' ),
			'rows'        => isset( $event['rows'] ) ? (int) $event['rows'] : null,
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
		return $url !== '' ? $url : 'HTML Proof';
	}

	/**
	 * @param array<string,mixed> $site
	 * @return array<int,array<string,mixed>>|WP_Error
	 */
	public static function fetch_published_content( array $site ) {
		$mcp = self::mcp_client( $site );
		if ( is_wp_error( $mcp ) ) {
			return $mcp;
		}
		$skip = wp_json_encode( array_values( self::SKIP_TYPES ) );
		$code = 'return (function(){ $skip=' . $skip . '; $q=new WP_Query(array("post_type"=>"any","post_status"=>"publish","posts_per_page"=>-1,"fields"=>"ids","no_found_rows"=>true)); $out=array(); foreach((array)$q->posts as $id){ $p=get_post((int)$id); if(!$p){continue;} $type=(string)$p->post_type; if(in_array($type,$skip,true)){continue;} $url=(string)get_permalink($p); $path=(string)wp_parse_url($url, PHP_URL_PATH); if(preg_match("#/(videos?)(/|$)#i", $path)){continue;} $out[]=array("id"=>(int)$p->ID,"url"=>$url,"title"=>(string)get_the_title($p),"content"=>(string)$p->post_content,"status"=>(string)$p->post_status,"type"=>$type,"restBase"=>$type); } return array("ok"=>true,"pages"=>$out); })();';
		$res  = $mcp->call_tool( 'neo-mcp_php', 'run', array( 'code' => $code ) );
		if ( empty( $res['ok'] ) ) {
			return new WP_Error( 'neo-pulse_html_proof_fetch', (string) ( $res['error'] ?? 'Neo MCP page pull failed' ) );
		}
		$data = isset( $res['data'] ) && is_array( $res['data'] ) ? $res['data'] : null;
		if ( ! is_array( $data ) && isset( $res['text'] ) ) {
			$decoded = json_decode( (string) $res['text'], true );
			$data    = is_array( $decoded ) ? $decoded : null;
		}
		if ( ! is_array( $data ) || empty( $data['ok'] ) || ! isset( $data['pages'] ) || ! is_array( $data['pages'] ) ) {
			return new WP_Error( 'neo-pulse_html_proof_fetch', 'Neo MCP did not return the page list' );
		}
		$pages = array();
		foreach ( $data['pages'] as $page ) {
			if ( ! is_array( $page ) ) {
				continue;
			}
			$path = (string) wp_parse_url( (string) ( $page['url'] ?? '' ), PHP_URL_PATH );
			if ( preg_match( '#/(videos?)(/|$)#i', $path ) ) {
				continue;
			}
			$pages[] = $page;
		}
		return $pages;
	}

	/**
	 * Mechanical HTML fixes only (no model).
	 *
	 * @return array{html:string,rows:array<int,array<string,mixed>>}
	 */
	public static function apply_mechanical( string $html ): array {
		$rows = array();
		$next = self::fix_faq_missing_answer_cells( $html, $rows );
		$next = self::fix_short_table_rows( $next, $rows );
		$next = self::fix_empty_description_cells( $next, $rows );
		$next = self::strip_empty_list_items( $next, $rows );
		$next = self::fix_image_tags( $next, $rows );
		$next = self::ensure_flo_faq_wrapper( $next, $rows );
		$next = self::strip_orphan_closers( $next, $rows );
		$next = self::drop_identical_tables( $next, $rows );
		$next = self::collapse_thrice_repeated_sentences( $next, $rows );
		return array(
			'html' => $next,
			'rows' => $rows,
		);
	}

	/**
	 * Wrap bare #faq + <details> blocks in <div class="flo-faq"> so accordion CSS applies.
	 *
	 * @param array<int,array<string,mixed>> $rows
	 */
	private static function ensure_flo_faq_wrapper( string $html, array &$rows ): string {
		if (
			! preg_match( '/<h2\b[^>]*\bid=["\']faq["\'][^>]*>/i', $html )
			|| ! preg_match( '/<details\b/i', $html )
			|| preg_match( '/class=["\'][^"\']*\bflo-faq\b/i', $html )
		) {
			return $html;
		}
		$wrapped = preg_replace(
			'/(<h2\b[^>]*\bid=["\']faq["\'][^>]*>)/i',
			'<div class="flo-faq">$1',
			$html,
			1
		);
		if ( ! is_string( $wrapped ) || $wrapped === $html ) {
			return $html;
		}
		$open  = preg_match_all( '/<div\b/i', $wrapped );
		$close = preg_match_all( '/<\/div\b/i', $wrapped );
		if ( $open > $close ) {
			$wrapped = rtrim( $wrapped ) . "\n</div>";
		}
		$rows[] = array(
			'issue'  => 'html',
			'action' => 'fixed',
			'before' => 'Missing flo-faq wrapper around #faq details',
			'after'  => 'Wrapped #faq details in <div class="flo-faq">',
		);
		return $wrapped;
	}

	/**
	 * Full page scan. Every HTML defect and missing-content hole is an issue.
	 *
	 * @return array<int,array{type:string,before:string,quote:string}>
	 */
	public static function scan_page( string $html ): array {
		$issues = array();
		if ( trim( wp_strip_all_tags( $html ) ) === '' ) {
			$issues[] = array(
				'type'   => 'html',
				'before' => 'Page HTML is empty',
				'quote'  => '',
			);
			return $issues;
		}
		foreach ( self::find_empty_tables( $html ) as $table ) {
			$issues[] = array(
				'type'   => 'html',
				'before' => 'Empty table',
				'quote'  => $table,
			);
		}
		foreach ( self::find_empty_description_cells( $html ) as $cell ) {
			$issues[] = array(
				'type'   => 'html',
				'before' => 'Empty description cell: ' . (string) ( $cell['label'] ?? '' ),
				'quote'  => (string) ( $cell['row'] ?? '' ),
			);
		}
		foreach ( self::find_empty_list_items( $html ) as $item ) {
			$issues[] = array(
				'type'   => 'html',
				'before' => 'Empty list item',
				'quote'  => $item,
			);
		}
		foreach ( self::find_faq_gaps( $html ) as $gap ) {
			$issues[] = array(
				'type'   => 'gap',
				'before' => (string) ( $gap['hint'] ?? '' ),
				'quote'  => (string) ( $gap['quote'] ?? '' ),
			);
		}
		foreach ( self::find_image_issues( $html ) as $img ) {
			$issues[] = array(
				'type'   => 'html',
				'before' => (string) ( $img['before'] ?? 'Broken image tag' ),
				'quote'  => (string) ( $img['quote'] ?? '' ),
			);
		}
		foreach ( self::find_empty_links( $html ) as $link ) {
			$issues[] = array(
				'type'   => 'html',
				'before' => 'Empty link',
				'quote'  => $link,
			);
		}
		foreach ( self::find_duplicate_pairs( self::body_h2_sections( $html ) ) as $pair ) {
			$issues[] = array(
				'type'   => 'duplicate section',
				'before' => (string) ( $pair['later']['heading'] ?? '' ) . ' repeats ' . (string) ( $pair['earlier']['heading'] ?? '' ),
				'quote'  => (string) ( $pair['later']['html'] ?? '' ),
			);
		}
		$orphan = self::find_orphan_closers( $html );
		if ( $orphan !== '' ) {
			$issues[] = array(
				'type'   => 'html',
				'before' => 'Orphan closers at end of page',
				'quote'  => $orphan,
			);
		}
		if ( preg_match_all( '/<(p|li|td)\b[^>]*>([\s\S]*?)<\/\1>/i', $html, $bmatches, PREG_SET_ORDER ) ) {
			foreach ( $bmatches as $bm ) {
				$plain = trim( preg_replace( '/\s+/u', ' ', html_entity_decode( wp_strip_all_tags( (string) ( $bm[2] ?? '' ) ), ENT_QUOTES | ENT_HTML5, 'UTF-8' ) ) ?? '' );
				if ( $plain === '' ) {
					continue;
				}
				if (
					preg_match( '/\b(?:and|or|but|so|with|before|after|because|when|while|that|which|who)\s*,\s*(?:so|and|or|but|the|a|an|corroded|recommending)\b/iu', $plain )
					|| preg_match( '/,\s*\./u', $plain )
					|| preg_match( '/\b(?:and|or|but|so|with|before)\s+(?:before|after|so|to)\b/iu', $plain )
				) {
					$issues[] = array(
						'type'   => 'truncated_sentence',
						'before' => 'Truncated sentence or punctuation collision',
						'quote'  => (string) ( $bm[0] ?? '' ),
					);
				}
			}
		}
		if ( preg_match_all( '/<h2\b[^>]*>([\s\S]*?)<\/h2>([\s\S]*?)(?=<h2\b|$)/iu', $html, $smatches, PREG_SET_ORDER ) ) {
			$pricing_sections = array();
			foreach ( $smatches as $sm ) {
				$section_plain = trim( wp_strip_all_tags( (string) ( $sm[2] ?? '' ) ) );
				if ( preg_match( '/\bpricing\s+for\b[\s\S]{0,80}\$\s?\d|\btypically\s+ranges\s+from\s+\$\s?\d/iu', $section_plain ) ) {
					$pricing_sections[] = (string) ( $sm[0] ?? '' );
				}
			}
			if ( count( $pricing_sections ) >= 2 ) {
				foreach ( array_slice( $pricing_sections, 1 ) as $dup_pricing ) {
					$issues[] = array(
						'type'   => 'repeated_pricing_boilerplate',
						'before' => 'Repeated pricing boilerplate injected across multiple sections',
						'quote'  => substr( $dup_pricing, 0, 500 ),
					);
				}
			}
		}
		return $issues;
	}

	/**
	 * @return array<int,array{index:int,heading:string,id:string,html:string,start:int,length:int}>
	 */
	public static function body_h2_sections( string $html ): array {
		if ( ! preg_match_all( '/<h2\b([^>]*)>([\s\S]*?)<\/h2>/i', $html, $matches, PREG_OFFSET_CAPTURE ) ) {
			return array();
		}
		$sections = array();
		$count    = count( $matches[0] );
		for ( $i = 0; $i < $count; $i++ ) {
			$full    = $matches[0][ $i ][0];
			$start   = (int) $matches[0][ $i ][1];
			$attrs   = $matches[1][ $i ][0];
			$heading = trim( wp_strip_all_tags( $matches[2][ $i ][0] ) );
			$id      = '';
			if ( preg_match( '/\bid=["\']([^"\']+)["\']/i', $attrs, $id_m ) ) {
				$id = (string) $id_m[1];
			}
			$end = strlen( $html );
			if ( $i + 1 < $count ) {
				$end = (int) $matches[0][ $i + 1 ][1];
			}
			$section_html = substr( $html, $start, $end - $start );
			if ( self::is_answer_or_overview_heading( $heading ) ) {
				continue;
			}
			$sections[] = array(
				'index'   => count( $sections ),
				'heading' => $heading,
				'id'      => $id,
				'html'    => $section_html,
				'start'   => $start,
				'length'  => strlen( $section_html ),
			);
		}
		return $sections;
	}

	/**
	 * @param array<int,array{index:int,heading:string,id:string,html:string,start:int,length:int}> $sections
	 * @return array<int,array{earlier:array<string,mixed>,later:array<string,mixed>}>
	 */
	public static function find_duplicate_pairs( array $sections ): array {
		$pairs = array();
		$n     = count( $sections );
		for ( $j = 1; $j < $n; $j++ ) {
			$later = $sections[ $j ];
			for ( $i = 0; $i < $j; $i++ ) {
				$earlier = $sections[ $i ];
				if ( self::sections_are_duplicates( (string) $earlier['html'], (string) $later['html'] ) ) {
					$pairs[] = array(
						'earlier' => $earlier,
						'later'   => $later,
					);
					break;
				}
			}
		}
		return $pairs;
	}

	public static function sections_are_duplicates( string $earlier_html, string $later_html ): bool {
		$a = self::normalize_markup( $earlier_html );
		$b = self::normalize_markup( $later_html );
		if ( $a !== '' && $a === $b ) {
			return true;
		}
		$earlier_body = (string) preg_replace( '/<h2\b[^>]*>[\s\S]*?<\/h2>/i', '', $earlier_html, 1 );
		$later_body   = (string) preg_replace( '/<h2\b[^>]*>[\s\S]*?<\/h2>/i', '', $later_html, 1 );
		if ( self::normalize_markup( $earlier_body ) !== '' && self::normalize_markup( $earlier_body ) === self::normalize_markup( $later_body ) ) {
			return true;
		}
		$earlier_sents = self::sentences( wp_strip_all_tags( $earlier_body ) );
		$later_sents   = self::sentences( wp_strip_all_tags( $later_body ) );
		if ( count( $later_sents ) < 2 ) {
			return false;
		}
		$hits = 0;
		foreach ( $later_sents as $sent ) {
			foreach ( $earlier_sents as $prior ) {
				if ( $sent === $prior || ( strlen( $sent ) > 40 && str_contains( $prior, $sent ) ) ) {
					++$hits;
					break;
				}
			}
		}
		return ( $hits / count( $later_sents ) ) >= 0.75;
	}

	/**
	 * Detect empty or link-only FAQ answer cells that still need a grounded fill.
	 *
	 * @return array<int,array{quote:string,hint:string}>
	 */
	public static function find_faq_gaps( string $html ): array {
		$gaps = array();
		if ( ! preg_match_all( '/<tr\b[^>]*>([\s\S]*?)<\/tr>/i', $html, $rows ) ) {
			return $gaps;
		}
		foreach ( $rows[1] as $inner ) {
			if ( ! preg_match_all( '/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/i', $inner, $cells ) ) {
				continue;
			}
			if ( count( $cells[1] ) < 2 ) {
				continue;
			}
			$q = trim( wp_strip_all_tags( $cells[1][0] ) );
			$a = trim( wp_strip_all_tags( $cells[1][1] ) );
			if ( $q === '' || stripos( $q, 'question' ) === 0 ) {
				continue;
			}
			$answer_html = $cells[1][1];
			$link_only   = $a === '' && preg_match( '/<a\b/i', $answer_html );
			$text_empty  = $a === '';
			$only_link   = preg_match( '/^\s*<a\b[^>]*>[\s\S]*?<\/a>\s*$/i', trim( $answer_html ) );
			if ( $a !== '' ) {
				continue;
			}
			if ( ! $text_empty && ! $only_link && ! $link_only ) {
				continue;
			}
			$gaps[] = array(
				'quote' => $cells[0][1],
				'hint'  => $q,
			);
		}
		return $gaps;
	}

	/**
	 * Proof one page. Optional model call when duplicates or gaps remain after mechanical fixes.
	 *
	 * @param array<string,mixed> $page
	 * @return array{html:string,rows:array<int,array<string,mixed>>,changed:bool,needsModel:bool}|WP_Error
	 */
	public static function proof_page( array $page, bool $allow_model = true, array $site = array(), bool $always_audit = false ) {
		$raw   = (string) ( $page['content'] ?? '' );
		$title = (string) ( $page['title'] ?? '' );
		$url   = (string) ( $page['url'] ?? '' );
		if ( trim( wp_strip_all_tags( $raw ) ) === '' ) {
			return array(
				'html'    => $raw,
				'rows'    => array(
					array(
						'title'  => $title,
						'url'    => $url,
						'issue'  => 'html',
						'action' => 'error',
						'before' => 'Page HTML is empty',
						'after'  => '',
					),
				),
				'changed' => false,
				'open'    => 1,
			);
		}

		$html          = $raw;
		$fix_befores = array();
		$fix_afters  = array();
		// One proof pass + one retry (no third polish loop).
		for ( $round = 0; $round < 2; $round++ ) {
			$mechanical = self::apply_mechanical( $html );
			$html       = $mechanical['html'];
			foreach ( $mechanical['rows'] as $row ) {
				if ( (string) ( $row['before'] ?? '' ) !== '' ) {
					$fix_befores[] = (string) $row['before'];
				}
				if ( (string) ( $row['after'] ?? '' ) !== '' ) {
					$fix_afters[] = (string) $row['after'];
				}
			}
			$nap  = self::apply_nap_links( $html, $site );
			$html = $nap['html'];
			foreach ( $nap['rows'] as $row ) {
				if ( (string) ( $row['before'] ?? '' ) !== '' ) {
					$fix_befores[] = (string) $row['before'];
				}
				if ( (string) ( $row['after'] ?? '' ) !== '' ) {
					$fix_afters[] = (string) $row['after'];
				}
			}
			$issues = self::scan_page( $html );
			if ( count( $issues ) === 0 && $always_audit && $round === 0 ) {
				$issues[] = array(
					'type'   => 'aiseo_audit',
					'before' => 'Full Senior AISEO & HTML post-publish audit',
					'quote'  => '',
				);
			}
			if ( count( $issues ) === 0 ) {
				break;
			}
			if ( ! $allow_model ) {
				break;
			}
			$modelled = self::apply_model_edits_from_scan( $page, $html, $issues );
			if ( is_wp_error( $modelled ) ) {
				return $modelled;
			}
			$html = $modelled['html'];
			foreach ( $modelled['rows'] as $row ) {
				if ( (string) ( $row['before'] ?? '' ) !== '' ) {
					$fix_befores[] = (string) $row['before'];
				}
				if ( (string) ( $row['after'] ?? '' ) !== '' ) {
					$fix_afters[] = (string) $row['after'];
				}
			}
			if ( count( self::scan_page( $html ) ) === 0 ) {
				break;
			}
		}

		$open_issues = self::scan_page( $html );
		$befores     = array_values( array_unique( array_filter( $fix_befores ) ) );
		$afters      = array_values( array_unique( array_filter( $fix_afters ) ) );
		foreach ( $open_issues as $issue ) {
			$befores[] = (string) ( $issue['before'] ?? '' );
		}
		$befores = array_values( array_unique( array_filter( $befores ) ) );
		$rows    = array();
		if ( count( $open_issues ) === 0 && $html === $raw ) {
			$rows[] = array(
				'title'  => $title,
				'url'    => $url,
				'issue'  => 'html',
				'action' => 'clean',
				'before' => '',
				'after'  => 'No errors',
			);
		} elseif ( count( $open_issues ) === 0 ) {
			$rows[] = array(
				'title'  => $title,
				'url'    => $url,
				'issue'  => 'html',
				'action' => 'fixed',
				'before' => implode( "\n", $befores ),
				'after'  => implode( "\n", $afters ),
			);
		} else {
			$rows[] = array(
				'title'  => $title,
				'url'    => $url,
				'issue'  => 'html',
				'action' => 'error',
				'before' => implode( "\n", $befores ),
				'after'  => implode( "\n", $afters ),
			);
		}
		return array(
			'html'    => $html,
			'rows'    => $rows,
			'changed' => $html !== $raw,
			'open'    => count( $open_issues ),
		);
	}

	/**
	 * Read, Senior AISEO proof, and write back a single published post via Neo MCP.
	 *
	 * @param array<string,mixed> $site
	 * @param array<string,mixed> $post
	 * @return array<string,mixed>|WP_Error
	 */
	public static function proof_one_post( array $site, array $post ) {
		$post_id = (int) ( $post['id'] ?? 0 );
		if ( $post_id <= 0 ) {
			return new WP_Error( 'neo-pulse_html_proof_post', 'postId is required' );
		}
		$content = self::read_post_content( $site, $post );
		if ( is_wp_error( $content ) ) {
			return $content;
		}
		$page = array(
			'id'      => $post_id,
			'title'   => (string) ( $post['title'] ?? '' ),
			'url'     => (string) ( $post['url'] ?? '' ),
			'content' => (string) $content,
		);
		$proof = self::proof_page( $page, true, $site, false );
		if ( is_wp_error( $proof ) ) {
			return $proof;
		}
		$edited = ! empty( $proof['changed'] );
		$final_html = $edited ? (string) ( $proof['html'] ?? '' ) : (string) $content;
		if ( $edited ) {
			$write = self::update_post_content( $site, $post, $final_html );
			if ( is_wp_error( $write ) ) {
				return $write;
			}
		}
		if ( preg_match( '/class=["\'][^"\']*\bflo-faq\b/i', $final_html ) || preg_match( '/<details\b/i', $final_html ) ) {
			self::ensure_site_flo_faq_css( $site );
		}
		return array(
			'ok'     => true,
			'postId' => $post_id,
			'edited' => $edited,
			'open'   => (int) ( $proof['open'] ?? 0 ),
			'rows'   => isset( $proof['rows'] ) && is_array( $proof['rows'] ) ? $proof['rows'] : array(),
		);
	}

	/**
	 * Ensure .flo-faq summary/h3 inline alignment CSS is active on the client site via Neo MCP
	 * when the site neither has it in Additional CSS nor runs neo-pulse-wp's auto-enqueued FAQ CSS.
	 *
	 * @param array<string,mixed> $site
	 */
	public static function ensure_site_flo_faq_css( array $site ): bool {
		$mcp = self::mcp_client( $site );
		if ( is_wp_error( $mcp ) ) {
			return false;
		}
		$css = "/* Semantic flo-faq details/summary inline alignment */\n"
			. ".flo-faq summary {\n"
			. "  display: flex;\n"
			. "  align-items: baseline;\n"
			. "  gap: 0.6rem;\n"
			. "  cursor: pointer;\n"
			. "  list-style: none;\n"
			. "}\n\n"
			. ".flo-faq summary::-webkit-details-marker {\n"
			. "  display: none;\n"
			. "}\n\n"
			. ".flo-faq summary::before {\n"
			. "  content: \"\\25B8\";\n"
			. "  font-size: 0.9em;\n"
			. "  transition: transform 0.2s ease;\n"
			. "  flex-shrink: 0;\n"
			. "}\n\n"
			. ".flo-faq details[open] summary::before {\n"
			. "  transform: rotate(90deg);\n"
			. "}\n\n"
			. ".flo-faq summary h3 {\n"
			. "  margin: 0;\n"
			. "  display: inline;\n"
			. "}";
		$css_lit = var_export( $css, true );
		$code    = 'return (function(){'
			. ' $existing = function_exists("wp_get_custom_css") ? (string) wp_get_custom_css() : "";'
			. ' if (stripos($existing, ".flo-faq summary") !== false) { return array("ok"=>true,"changed"=>false); }'
			. ' if (defined("NEO_PULSE_WP_PLUGIN_DIR")) {'
			. '   $faq_php = NEO_PULSE_WP_PLUGIN_DIR . "includes/faq/class-neo-pulse-wp-faq.php";'
			. '   if (is_readable($faq_php) && stripos((string) file_get_contents($faq_php), "maybe_enqueue_flo_faq_styles") !== false) {'
			. '     return array("ok"=>true,"changed"=>false);'
			. '   }'
			. ' }'
			. ' if (!function_exists("wp_update_custom_css_post")) { return array("ok"=>false,"changed"=>false); }'
			. ' $next = trim($existing) !== "" ? (rtrim($existing) . "\n\n" . ' . $css_lit . ') : ' . $css_lit . ';'
			. ' $r = wp_update_custom_css_post($next);'
			. ' return array("ok"=>!is_wp_error($r),"changed"=>!is_wp_error($r));'
			. '})();';
		$res = $mcp->call_tool( 'neo-mcp_php', 'run', array( 'code' => $code ) );
		return ! empty( $res['ok'] );
	}

	/**
	 * @param array<string,mixed> $site
	 * @param array<string,mixed> $post
	 * @return true|WP_Error
	 */
	public static function update_post_content( array $site, array $post, string $content ) {
		$post_id = (int) ( $post['id'] ?? 0 );
		if ( $post_id <= 0 ) {
			return new WP_Error( 'neo-pulse_html_proof_update', 'Missing post id' );
		}
		$mcp = self::mcp_client( $site );
		if ( is_wp_error( $mcp ) ) {
			return $mcp;
		}
		$html = var_export( $content, true );
		$code = 'return (function(){ $r=wp_update_post(array("ID"=>' . $post_id . ',"post_content"=>' . $html . '), true); if(is_wp_error($r)){ return array("ok"=>false,"error"=>$r->get_error_message()); } clean_post_cache(' . $post_id . '); return array("ok"=>true); })();';
		$res  = $mcp->call_tool( 'neo-mcp_php', 'run', array( 'code' => $code ) );
		if ( empty( $res['ok'] ) ) {
			return new WP_Error( 'neo-pulse_html_proof_update', (string) ( $res['error'] ?? 'Neo MCP fix failed' ) );
		}
		$data = isset( $res['data'] ) && is_array( $res['data'] ) ? $res['data'] : null;
		if ( is_array( $data ) && empty( $data['ok'] ) ) {
			return new WP_Error( 'neo-pulse_html_proof_update', (string) ( $data['error'] ?? 'Neo MCP fix failed' ) );
		}
		return true;
	}

	/**
	 * Re-read post_content after a Neo MCP save so the sheet can mark fixed only when the re-scan is clean.
	 *
	 * @param array<string,mixed> $site
	 * @param array<string,mixed> $post
	 * @return string|WP_Error
	 */
	public static function read_post_content( array $site, array $post ) {
		$post_id = (int) ( $post['id'] ?? 0 );
		if ( $post_id <= 0 ) {
			return new WP_Error( 'neo-pulse_html_proof_read', 'Missing post id' );
		}
		$mcp = self::mcp_client( $site );
		if ( is_wp_error( $mcp ) ) {
			return $mcp;
		}
		$code = 'return (function(){ $p=get_post(' . $post_id . '); if(!$p){ return array("ok"=>false,"error"=>"Post not found"); } return array("ok"=>true,"content"=>(string)$p->post_content); })();';
		$res  = $mcp->call_tool( 'neo-mcp_php', 'run', array( 'code' => $code ) );
		if ( empty( $res['ok'] ) ) {
			return new WP_Error( 'neo-pulse_html_proof_read', (string) ( $res['error'] ?? 'Neo MCP read failed' ) );
		}
		$data = isset( $res['data'] ) && is_array( $res['data'] ) ? $res['data'] : null;
		if ( ! is_array( $data ) || empty( $data['ok'] ) ) {
			return new WP_Error( 'neo-pulse_html_proof_read', (string) ( is_array( $data ) ? ( $data['error'] ?? 'Neo MCP read failed' ) : 'Neo MCP read failed' ) );
		}
		return (string) ( $data['content'] ?? '' );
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
			return new WP_Error( 'neo-pulse_html_proof_site', 'Site URL, username, and application password are required' );
		}
		if ( ! class_exists( 'Neo_Pulse_App_Neo_Mcp_Client' ) ) {
			return new WP_Error( 'neo-pulse_html_proof_site', 'Neo MCP client is not loaded' );
		}
		$normalized = class_exists( 'Neo_Pulse_App_Wp_Url_Normalize' )
			? Neo_Pulse_App_Wp_Url_Normalize::normalize_url( $site_url )
			: untrailingslashit( $site_url );
		return new Neo_Pulse_App_Neo_Mcp_Client( $normalized, $username, $app_password );
	}

	/**
	 * @param array<int,array<string,mixed>> $rows
	 * @param array<string,mixed>            $inventory
	 * @return array<string,mixed>
	 */
	public static function rollup( array $rows, array $inventory ): array {
		$pages   = (int) ( $inventory['pageCount'] ?? 0 );
		$fixed   = 0;
		$gaps    = 0;
		$dupes   = 0;
		$changed = array();
		foreach ( $rows as $row ) {
			if ( ! is_array( $row ) ) {
				continue;
			}
			$action = (string) ( $row['action'] ?? '' );
			$issue  = (string) ( $row['issue'] ?? '' );
			$url    = (string) ( $row['url'] ?? '' );
			if ( $action === 'fixed' ) {
				++$fixed;
				if ( $url !== '' ) {
					$changed[ $url ] = true;
				}
			}
			if ( $action === 'not filled' ) {
				++$gaps;
			}
			if ( $issue === 'duplicate section' && $action === 'fixed' ) {
				++$dupes;
			}
		}
		$pages_changed = count( $changed );
		$summary       = 'Proofed ' . $pages . ' pages. Changed ' . $pages_changed
			. '. Applied ' . $fixed . ' fixes (' . $dupes . ' section rewrites). '
			. $gaps . ' gaps left open.';
		return array(
			'counts'  => array(
				'pagesAudited'     => $pages,
				'pagesChanged'     => $pages_changed,
				'fixesApplied'     => $fixed,
				'sectionsRewritten'=> $dupes,
				'gapsOpen'         => $gaps,
			),
			'summary' => $summary,
		);
	}

	/**
	 * One model reply returns a replacement for every open scan issue.
	 *
	 * @param array<string,mixed> $page
	 * @param array<int,array{type:string,before:string,quote:string}> $issues
	 * @return array{html:string,rows:array<int,array<string,mixed>>}|WP_Error
	 */
	private static function apply_model_edits_from_scan( array $page, string $html, array $issues ) {
		$rows = array();
		if ( count( $issues ) === 0 ) {
			return array( 'html' => $html, 'rows' => $rows );
		}

		$system = self::system_prompt();
		$user   = self::user_prompt_from_scan( $page, $html, $issues );
		$raw    = self::openrouter_json( self::CHAT_MODEL, $system, $user );
		if ( is_wp_error( $raw ) ) {
			return $raw;
		}

		$working = $html;
		$edits   = isset( $raw['edits'] ) && is_array( $raw['edits'] ) ? $raw['edits'] : array();

		// Back-compat shapes from older prompts.
		$gap_edits = isset( $raw['gapEdits'] ) && is_array( $raw['gapEdits'] ) ? $raw['gapEdits'] : array();
		foreach ( $gap_edits as $edit ) {
			if ( ! is_array( $edit ) ) {
				continue;
			}
			$edits[] = array(
				'quote'       => (string) ( $edit['quote'] ?? '' ),
				'replacement' => (string) ( $edit['replacement'] ?? '' ),
				'before'      => 'FAQ gap',
			);
		}
		$fills = isset( $raw['tableFills'] ) && is_array( $raw['tableFills'] ) ? $raw['tableFills'] : array();
		foreach ( $fills as $fill ) {
			if ( ! is_array( $fill ) ) {
				continue;
			}
			$edits[] = array(
				'quote'       => (string) ( $fill['quote'] ?? '' ),
				'replacement' => (string) ( $fill['replacement'] ?? '' ),
				'before'      => 'Empty table',
			);
		}
		$rewrites = isset( $raw['sectionRewrites'] ) && is_array( $raw['sectionRewrites'] ) ? $raw['sectionRewrites'] : array();
		foreach ( $rewrites as $rw ) {
			if ( ! is_array( $rw ) ) {
				continue;
			}
			$later_heading = trim( (string) ( $rw['laterHeading'] ?? '' ) );
			$replacement   = (string) ( $rw['replacementHtml'] ?? '' );
			$quote         = '';
			foreach ( $issues as $issue ) {
				if ( (string) ( $issue['type'] ?? '' ) !== 'duplicate section' ) {
					continue;
				}
				if ( $later_heading !== '' && stripos( (string) ( $issue['before'] ?? '' ), $later_heading ) === 0 ) {
					$quote = (string) ( $issue['quote'] ?? '' );
					break;
				}
			}
			if ( $quote === '' || $replacement === '' ) {
				continue;
			}
			$edits[] = array(
				'quote'       => $quote,
				'replacement' => $replacement,
				'before'      => $later_heading,
			);
		}

		foreach ( $edits as $edit ) {
			if ( ! is_array( $edit ) ) {
				continue;
			}
			$quote = (string) ( $edit['quote'] ?? '' );
			$repl  = (string) ( $edit['replacement'] ?? '' );
			$note  = trim( (string) ( $edit['before'] ?? $edit['note'] ?? 'Issue' ) );
			if ( $quote === '' || $repl === '' || substr_count( $working, $quote ) !== 1 ) {
				continue;
			}
			if ( preg_match( '/^<t[dh]\b/i', $quote ) && ! preg_match( '/^<t[dh]\b/i', $repl ) && stripos( $quote, '<table' ) === false ) {
				$cell = preg_replace( '/^(<t[dh]\b[^>]*>)[\s\S]*(<\/t[dh]>)$/i', '$1' . $repl . '$2', $quote, 1 );
				if ( is_string( $cell ) && $cell !== '' ) {
					$repl = $cell;
				} else {
					$repl = '<td>' . $repl . '</td>';
				}
			}
			if ( stripos( $note, 'Empty description cell' ) === 0 && ! self::description_fill_is_on_page( $html, $quote, $repl, $note ) ) {
				continue;
			}
			$candidate = str_replace( $quote, $repl, $working );
			if ( $candidate === $working ) {
				continue;
			}
			$working = $candidate;
			$after   = self::after_text_for_edit( $note, $repl );
			self::log_error_and_fix( $rows, 'html', $note !== '' ? $note : 'Issue', $after );

			if ( preg_match( '/<h2\b/i', $quote ) && preg_match( '/<h2\b/i', $repl ) ) {
				$old_heading = '';
				$old_id      = '';
				$new_heading = '';
				$new_id      = '';
				if ( preg_match( '/<h2\b([^>]*)>([\s\S]*?)<\/h2>/i', $quote, $hm ) ) {
					$old_heading = trim( wp_strip_all_tags( $hm[2] ) );
					if ( preg_match( '/\bid=["\']([^"\']+)["\']/i', $hm[1], $idm ) ) {
						$old_id = (string) $idm[1];
					}
				}
				if ( preg_match( '/<h2\b([^>]*)>([\s\S]*?)<\/h2>/i', $repl, $hm2 ) ) {
					$new_heading = trim( wp_strip_all_tags( $hm2[2] ) );
					if ( preg_match( '/\bid=["\']([^"\']+)["\']/i', $hm2[1], $idm2 ) ) {
						$new_id = (string) $idm2[1];
					}
				}
				if ( $old_heading !== '' && $new_heading !== '' && ( $new_heading !== $old_heading || $new_id !== $old_id ) ) {
					$patched = self::patch_overview_bullet( $working, $old_heading, $old_id, $new_heading, $new_id );
					if ( $patched['changed'] ) {
						$working = $patched['html'];
						self::log_error_and_fix(
							$rows,
							'overview',
							$old_heading . ( $old_id !== '' ? ( ' #' . $old_id ) : '' ),
							$new_heading . ( $new_id !== '' ? ( ' #' . $new_id ) : '' )
						);
					}
				}
			}
		}
		return array( 'html' => $working, 'rows' => $rows );
	}

	/**
	 * @return array{html:string,changed:bool}
	 */
	public static function patch_overview_bullet( string $html, string $old_heading, string $old_id, string $new_heading, string $new_id ): array {
		if ( $old_heading === '' && $old_id === '' ) {
			return array( 'html' => $html, 'changed' => false );
		}
		$changed = false;
		$out     = $html;
		if ( $old_id !== '' && $new_id !== '' && $old_id !== $new_id ) {
			$next = str_replace( 'href="#' . $old_id . '"', 'href="#' . $new_id . '"', $out );
			$next = str_replace( "href='#" . $old_id . "'", "href='#" . $new_id . "'", $next );
			if ( $next !== $out ) {
				$out     = $next;
				$changed = true;
			}
		}
		if ( $old_heading !== '' && $new_heading !== '' && $old_heading !== $new_heading ) {
			$pattern = '/(<a\b[^>]*href=["\']#[^"\']*["\'][^>]*>)(' . preg_quote( $old_heading, '/' ) . ')(<\/a>)/i';
			$next    = preg_replace( $pattern, '$1' . $new_heading . '$3', $out, 1, $count );
			if ( is_string( $next ) && $count > 0 ) {
				$out     = $next;
				$changed = true;
			} else {
				$pattern2 = '/(<strong>)(' . preg_quote( $old_heading, '/' ) . ')(<\/strong>)/i';
				$next2    = preg_replace( $pattern2, '$1' . $new_heading . '$3', $out, 1, $count2 );
				if ( is_string( $next2 ) && $count2 > 0 ) {
					$out     = $next2;
					$changed = true;
				}
			}
		}
		return array( 'html' => $out, 'changed' => $changed );
	}

	/**
	 * @param array<string,mixed> $site
	 * @return array{html:string,rows:array<int,array<string,mixed>>}
	 */
	public static function apply_nap_links( string $html, array $site ): array {
		$rows = array();
		if ( $html === '' || $site === array() || ! class_exists( 'Neo_Pulse_App_Nap_Contact_Link_Check_Pipeline' ) ) {
			return array( 'html' => $html, 'rows' => $rows );
		}
		$profile = Neo_Pulse_App_Nap_Contact_Link_Check_Pipeline::build_profile( $site );
		$fixed   = Neo_Pulse_App_Nap_Contact_Link_Check_Pipeline::fix_content( $html, $profile );
		foreach ( (array) ( $fixed['issues'] ?? array() ) as $issue ) {
			if ( ! is_array( $issue ) ) {
				continue;
			}
			self::log_error_and_fix(
				$rows,
				'nap',
				(string) ( $issue['found'] ?? '' ),
				(string) ( $issue['want'] ?? '' )
			);
		}
		return array(
			'html' => (string) ( $fixed['html'] ?? $html ),
			'rows' => $rows,
		);
	}

	/**
	 * @param array<int,array<string,mixed>> $rows
	 */
	private static function log_error_and_fix( array &$rows, string $issue, string $before, string $after ): void {
		$rows[] = array(
			'issue'  => $issue,
			'action' => 'fixed',
			'before' => $before,
			'after'  => $after,
		);
	}

	/**
	 * Labels from Empty description cell issues (scan or sheet before text).
	 *
	 * @param array<int,array<string,mixed>> $issues
	 * @return array<int,string>
	 */
	public static function empty_description_labels_from_issues( array $issues ): array {
		$labels = array();
		foreach ( $issues as $issue ) {
			if ( ! is_array( $issue ) ) {
				continue;
			}
			$before = (string) ( $issue['before'] ?? '' );
			foreach ( preg_split( '/\r\n|\n|\r/', $before ) as $line ) {
				$label = self::label_from_empty_description_note( (string) $line );
				if ( $label !== '' ) {
					$labels[] = $label;
				}
			}
		}
		return array_values( array_unique( $labels ) );
	}

	/**
	 * Headless clip of each empty-cell row. Fixed only when the second cell shows a real answer
	 * and a PNG was written to disk.
	 *
	 * @param array<int,string> $labels
	 * @return array{ok:bool,failures:array<int,string>,verified:array<int,string>,snaps:array<int,array{label:string,path:string,ok:bool,cellText:string}>}
	 */
	public static function verify_empty_cells_on_live_page( string $page_url, array $labels ): array {
		$failures = array();
		$verified = array();
		$snaps    = array();
		$page_url = trim( $page_url );
		$labels   = array_values( array_unique( array_filter( array_map( 'strval', $labels ) ) ) );
		if ( $page_url === '' || $labels === array() ) {
			return array(
				'ok'       => true,
				'failures' => array(),
				'verified' => array(),
				'snaps'    => array(),
			);
		}
		$script = self::snap_issue_script_path();
		if ( $script === '' || ! is_readable( $script ) ) {
			return array(
				'ok'       => false,
				'failures' => array( 'Headless snap script is missing' ),
				'verified' => array(),
				'snaps'    => array(),
			);
		}
		if ( ! self::proc_open_allowed() ) {
			return array(
				'ok'       => false,
				'failures' => array( 'proc_open is unavailable for headless snaps' ),
				'verified' => array(),
				'snaps'    => array(),
			);
		}
		$out_dir = self::snap_issue_out_dir();
		if ( $out_dir === '' ) {
			return array(
				'ok'       => false,
				'failures' => array( 'Could not create snap output directory' ),
				'verified' => array(),
				'snaps'    => array(),
			);
		}
		$node = self::node_command();
		$cwd  = dirname( $script, 3 );
		foreach ( $labels as $label ) {
			$slug = preg_replace( '/[^a-z0-9]+/i', '-', strtolower( $label ) );
			$slug = is_string( $slug ) ? trim( $slug, '-' ) : 'cell';
			if ( $slug === '' ) {
				$slug = 'cell';
			}
			$out = $out_dir . '/' . substr( $slug, 0, 80 ) . '-' . substr( md5( $page_url . '|' . $label ), 0, 8 ) . '.png';
			if ( is_file( $out ) ) {
				@unlink( $out );
			}
			$cmd = escapeshellarg( $node )
				. ' ' . escapeshellarg( $script )
				. ' --url ' . escapeshellarg( $page_url )
				. ' --label ' . escapeshellarg( $label )
				. ' --out ' . escapeshellarg( $out );
			$descriptors = array(
				0 => array( 'pipe', 'r' ),
				1 => array( 'pipe', 'w' ),
				2 => array( 'pipe', 'w' ),
			);
			$proc = @proc_open( $cmd, $descriptors, $pipes, $cwd );
			if ( ! is_resource( $proc ) ) {
				$failures[] = $label . ': failed to start headless snap';
				$snaps[]    = array(
					'label'    => $label,
					'path'     => '',
					'ok'       => false,
					'cellText' => '',
				);
				continue;
			}
			fclose( $pipes[0] );
			$stdout = stream_get_contents( $pipes[1] );
			$stderr = stream_get_contents( $pipes[2] );
			fclose( $pipes[1] );
			fclose( $pipes[2] );
			$exit = proc_close( $proc );
			$json = self::parse_json_object( is_string( $stdout ) ? $stdout : '' );
			$cell = is_array( $json ) ? trim( (string) ( $json['cellText'] ?? '' ) ) : '';
			$png_ok = is_file( $out ) && filesize( $out ) > 0;
			$ok     = $exit === 0
				&& is_array( $json )
				&& ! empty( $json['ok'] )
				&& $cell !== ''
				&& ! self::is_label_only_fill( $label, $cell )
				&& $png_ok;
			$snaps[] = array(
				'label'    => $label,
				'path'     => $png_ok ? $out : '',
				'ok'       => $ok,
				'cellText' => $cell,
			);
			if ( $ok ) {
				$verified[] = $cell;
				continue;
			}
			$err = is_array( $json ) ? trim( (string) ( $json['error'] ?? '' ) ) : '';
			if ( $err === '' && is_string( $stderr ) ) {
				$err = trim( $stderr );
			}
			if ( ! $png_ok ) {
				$failures[] = 'Snap image was not saved for: ' . $label . ( $err !== '' ? ( ' (' . $err . ')' ) : '' );
			} elseif ( $cell === '' ) {
				$failures[] = 'Empty description cell still blank on live page: ' . $label;
			} elseif ( self::is_label_only_fill( $label, $cell ) ) {
				$failures[] = 'Empty description cell still shows the label: ' . $label;
			} else {
				$failures[] = 'Empty description cell snap failed: ' . $label . ( $err !== '' ? ( ' (' . $err . ')' ) : '' );
			}
		}
		return array(
			'ok'       => $failures === array(),
			'failures' => $failures,
			'verified' => $verified,
			'snaps'    => $snaps,
		);
	}

	private static function snap_issue_script_path(): string {
		$candidates = array(
			dirname( NEO_PULSE_APP_PLUGIN_DIR, 2 ) . '/skills/html-proof/scripts/snap-issue.mjs',
			NEO_PULSE_APP_PLUGIN_DIR . '../../skills/html-proof/scripts/snap-issue.mjs',
		);
		foreach ( $candidates as $path ) {
			$real = realpath( $path );
			if ( is_string( $real ) && is_readable( $real ) ) {
				return $real;
			}
		}
		return '';
	}

	private static function snap_issue_out_dir(): string {
		$base = class_exists( 'Neo_Pulse_App_Data_Paths' )
			? Neo_Pulse_App_Data_Paths::html_proof_work_path( 0 )
			: '';
		$dir = is_string( $base ) && $base !== ''
			? dirname( $base ) . '/snaps'
			: sys_get_temp_dir() . '/neo-pulse-html-proof-snaps';
		if ( ! is_dir( $dir ) ) {
			$made = function_exists( 'wp_mkdir_p' ) ? wp_mkdir_p( $dir ) : mkdir( $dir, 0777, true );
			if ( ! $made && ! is_dir( $dir ) ) {
				return '';
			}
		}
		return $dir;
	}

	private static function node_command(): string {
		if ( defined( 'NEO_PULSE_APP_NODE' ) && NEO_PULSE_APP_NODE !== '' ) {
			return (string) NEO_PULSE_APP_NODE;
		}
		$env = getenv( 'NEO_PULSE_NODE' );
		if ( is_string( $env ) && $env !== '' ) {
			return $env;
		}
		return 'node';
	}

	private static function proc_open_allowed(): bool {
		if ( ! function_exists( 'proc_open' ) ) {
			return false;
		}
		$disabled = array_map( 'trim', explode( ',', (string) ini_get( 'disable_functions' ) ) );
		return ! in_array( 'proc_open', $disabled, true );
	}

	/**
	 * @return array<string,mixed>|null
	 */
	private static function parse_json_object( string $stdout ) {
		$clean = trim( $stdout );
		if ( $clean === '' ) {
			return null;
		}
		$data = json_decode( $clean, true );
		if ( is_array( $data ) ) {
			return $data;
		}
		if ( preg_match( '/\{[\s\S]*\}/', $clean, $m ) ) {
			$data = json_decode( $m[0], true );
			return is_array( $data ) ? $data : null;
		}
		return null;
	}

	private static function system_prompt(): string {
		$path = NEO_PULSE_APP_PLUGIN_DIR . '../../skills/html-proof/references/html-proof-rules.md';
		$alt  = dirname( NEO_PULSE_APP_PLUGIN_DIR, 2 ) . '/skills/html-proof/references/html-proof-rules.md';
		$text = '';
		if ( is_readable( $path ) ) {
			$text = (string) file_get_contents( $path );
		} elseif ( is_readable( $alt ) ) {
			$text = (string) file_get_contents( $alt );
		}
		$rules = $text !== '' ? $text : 'Fix every HTML and missing-content issue listed. Use only text already on the page.';
		return "You are HTML Proof for Neo Pulse. Return one JSON object only.\n"
			. "Schema: {\"pageId\":number,\"edits\":[{\"quote\":string,\"replacement\":string,\"before\":string}]}\n"
			. "Every issue in the user JSON must get one edits entry. quote is the exact HTML snippet from that issue. replacement is the fixed HTML in the same place. before is a short label of what was wrong.\n"
			. "Repair where the issue sits. Never append closing tags at the end of the document.\n"
			. "Empty tables: fill cells from surrounding page copy. Keep column count. Never delete the table.\n"
			. "Empty description cells: the second cell must end up with a sentence. Move that sentence out of a stuffed label, or copy one sentence already on the page that names the label. A short label or a link with a blank neighbor is still empty. Never leave the description cell blank. Never invent a sentence that is not already on the page.\n"
			. "Empty list items: remove blank <li> bullets that have no text.\n"
			. "Images: add missing alt from the file name or caption; close unclosed img tags; do not invent a missing src URL.\n"
			. "Duplicate later sections: rewrite only the later section. Never change the earlier section.\n"
			. "FAQ and other gaps: fill only with text already on that page. Never put the question back into the answer cell.\n"
			. "Senior AISEO/GEO audit: repair every truncated mid-sentence clause and punctuation collision (e.g. 'and cause, so', 'here,.', 'with, corroded'); NEVER invent dollar ranges or inject pricing boilerplate into sections, and REMOVE repeated pricing sentences when the same price range appears in multiple sections; unwrap ONLY true self-links (href matching the current page URL) and broken/placeholder hrefs — never strip valid same-site internal links; strip date-token filler openers ('In December 2026, many shoppers…', 'As of [Month Year], homeowners…'); smooth meta-link scaffolding ('explained on our site', 'detailed on our page', 'in our guide') and stiff exact-match keyword wrappers into concise natural 2-4 word anchors; smooth repetitive exact-match keyword stuffing and unlinked link-phrase leftovers; rewrite synthetic prompt-question blockquotes into concrete local scenarios; keep consistent first-person voice; polish thin pulse-editorial-note / References E-E-A-T lines without inventing fake certifications, prices, or URLs. References may list only third-party external URLs. Never list this client's own pages, blogs, or service URLs as References. Return {\"pageId\":number,\"edits\":[]} if zero defects remain.\n"
			. $rules;
	}

	/**
	 * @param array<string,mixed> $page
	 * @param array<int,array{type:string,before:string,quote:string}> $issues
	 */
	private static function user_prompt_from_scan( array $page, string $html, array $issues ): string {
		$list = array();
		foreach ( $issues as $issue ) {
			$list[] = array(
				'type'   => (string) ( $issue['type'] ?? 'html' ),
				'before' => (string) ( $issue['before'] ?? '' ),
				'quote'  => (string) ( $issue['quote'] ?? '' ),
			);
		}
		return wp_json_encode(
			array(
				'pageId' => (int) ( $page['id'] ?? 0 ),
				'title'  => (string) ( $page['title'] ?? '' ),
				'url'    => (string) ( $page['url'] ?? '' ),
				'issues' => $list,
				'html'   => $html,
			)
		);
	}

	/**
	 * @return array<string,mixed>|WP_Error
	 */
	private static function openrouter_json( string $model, string $system, string $user ) {
		$api_key = class_exists( 'Neo_Pulse_App_Secrets' ) ? Neo_Pulse_App_Secrets::openrouter_api_key() : '';
		if ( $api_key === '' ) {
			return new WP_Error( 'neo-pulse_openrouter', 'OpenRouter API key is not configured on the server' );
		}
		$headers = class_exists( 'Neo_Pulse_App_Openrouter_Attribution' )
			? Neo_Pulse_App_Openrouter_Attribution::request_headers( $api_key )
			: array(
				'Authorization' => 'Bearer ' . $api_key,
				'Content-Type'  => 'application/json',
			);
		$payload = array(
			'model'           => $model,
			'temperature'     => 0,
			'max_tokens'      => 200000,
			'response_format' => array( 'type' => 'json_object' ),
			'messages'        => array(
				array(
					'role'    => 'system',
					'content' => $system,
				),
				array(
					'role'    => 'user',
					'content' => $user,
				),
			),
		);
		self::note_api(
			array(
				'kind'        => 'llm_call',
				'model'       => $model,
				'promptChars' => strlen( $system ) + strlen( $user ),
				'maxTokens'   => 4096,
			)
		);
		$started = microtime( true );
		$res     = wp_remote_post(
			'https://openrouter.ai/api/v1/chat/completions',
			array(
				'timeout' => 120,
				'headers' => $headers,
				'body'    => wp_json_encode( $payload ),
			)
		);
		$seconds = round( ( microtime( true ) - $started ), 1 );
		if ( is_wp_error( $res ) ) {
			self::note_api(
				array(
					'kind'    => 'llm_fail',
					'model'   => $model,
					'seconds' => $seconds,
					'error'   => $res->get_error_message(),
				)
			);
			return $res;
		}
		$code = (int) wp_remote_retrieve_response_code( $res );
		$body = (string) wp_remote_retrieve_body( $res );
		if ( $code < 200 || $code >= 300 ) {
			$snippet = substr( trim( wp_strip_all_tags( $body ) ), 0, 240 );
			self::note_api(
				array(
					'kind'    => 'llm_fail',
					'model'   => $model,
					'seconds' => $seconds,
					'status'  => $code,
					'error'   => $snippet,
				)
			);
			return new WP_Error( 'neo-pulse_openrouter_http', 'OpenRouter HTTP ' . $code );
		}
		$decoded = json_decode( $body, true );
		$message = is_array( $decoded ) && isset( $decoded['choices'][0]['message']['content'] )
			? (string) $decoded['choices'][0]['message']['content']
			: '';
		$parsed  = json_decode( $message, true );
		if ( ! is_array( $parsed ) ) {
			$start = strpos( $message, '{' );
			$end   = strrpos( $message, '}' );
			if ( $start !== false && $end !== false && $end > $start ) {
				$parsed = json_decode( substr( $message, $start, $end - $start + 1 ), true );
			}
		}
		if ( ! is_array( $parsed ) ) {
			return new WP_Error( 'neo-pulse_html_proof_json', 'OpenRouter reply was not JSON' );
		}
		self::note_api(
			array(
				'kind'       => 'llm_ok',
				'model'      => $model,
				'seconds'    => $seconds,
				'replyChars' => strlen( $message ),
			)
		);
		return $parsed;
	}

	/**
	 * @param array<int,array<string,mixed>> $rows
	 */
	private static function fix_faq_missing_answer_cells( string $html, array &$rows ): string {
		return (string) preg_replace_callback(
			'/<tr\b([^>]*)>([\s\S]*?)<\/tr>/i',
			static function ( $m ) use ( &$rows ) {
				$attrs = $m[1];
				$inner = $m[2];
				if ( ! preg_match_all( '/<(td|th)\b([^>]*)>([\s\S]*?)<\/\1>/i', $inner, $cells, PREG_SET_ORDER ) ) {
					return $m[0];
				}
				if ( count( $cells ) !== 1 ) {
					return $m[0];
				}
				$cell_inner = $cells[0][3];
				$text       = trim( wp_strip_all_tags( $cell_inner ) );
				if ( $text === '' || stripos( $text, 'question' ) === 0 || stripos( $text, 'answer' ) === 0 ) {
					return $m[0];
				}
				// Heuristic: long cell that starts with a short question then prose → split at first sentence end after ?.
				if ( ! preg_match( '/^([\s\S]{10,180}?\?)\s+([\s\S]{20,})$/u', $text, $parts ) ) {
					// Or answer prose was pasted into the question cell with no second td.
					if ( strlen( $text ) < 80 || ! preg_match( '/\.\s+[A-Z]/', $text ) ) {
						return $m[0];
					}
					$q = $text;
					$a = '';
					if ( preg_match( '/^(.+?\?)\s+(.+)$/us', $text, $qm ) ) {
						$q = trim( $qm[1] );
						$a = trim( $qm[2] );
					}
					if ( $a === '' ) {
						return $m[0];
					}
				} else {
					$q = trim( $parts[1] );
					$a = trim( $parts[2] );
				}
				self::log_error_and_fix( $rows, 'html', 'single FAQ cell: ' . $q, $q . ' | ' . $a );
				return '<tr' . $attrs . '><td>' . esc_html( $q ) . '</td><td>' . esc_html( $a ) . '</td></tr>';
			},
			$html
		);
	}

	/**
	 * @return array<int,string>
	 */
	public static function find_empty_tables( string $html ): array {
		if ( ! preg_match_all( '/<table\b[^>]*>[\s\S]*?<\/table>/i', $html, $matches ) ) {
			return array();
		}
		$out = array();
		foreach ( $matches[0] as $table ) {
			if ( trim( wp_strip_all_tags( $table ) ) === '' ) {
				$out[] = $table;
			}
		}
		return $out;
	}

	/**
	 * Empty <li> bullets (no visible text).
	 *
	 * @return array<int,string>
	 */
	public static function find_empty_list_items( string $html ): array {
		$out = array();
		if ( ! preg_match_all( '/<li\b[^>]*>[\s\S]*?<\/li>/i', $html, $matches ) ) {
			return $out;
		}
		foreach ( $matches[0] as $item ) {
			if ( self::plain_cell_text( $item ) === '' ) {
				$out[] = $item;
			}
		}
		return $out;
	}

	/**
	 * @param array<int,array<string,mixed>> $rows
	 */
	private static function strip_empty_list_items( string $html, array &$rows ): string {
		$items = self::find_empty_list_items( $html );
		if ( $items === array() ) {
			return $html;
		}
		$out = $html;
		foreach ( $items as $item ) {
			$next = str_replace( $item, '', $out );
			if ( $next !== $out ) {
				$out = $next;
				self::log_error_and_fix( $rows, 'html', 'Empty list item', 'Removed empty bullet' );
			}
		}
		return $out;
	}

	/**
	 * Blank second cell in a body row. Short labels and links count.
	 *
	 * @return array<int,array{label:string,row:string}>
	 */
	public static function find_empty_description_cells( string $html ): array {
		$out = array();
		if ( ! preg_match_all( '/<tr\b[^>]*>([\s\S]*?)<\/tr>/i', $html, $rows ) ) {
			return $out;
		}
		foreach ( $rows[0] as $idx => $row_html ) {
			$inner = $rows[1][ $idx ];
			if ( stripos( $inner, '<th' ) !== false ) {
				continue;
			}
			if ( ! preg_match_all( '/<td\b([^>]*)>([\s\S]*?)<\/td>/i', $inner, $cells, PREG_SET_ORDER ) ) {
				continue;
			}
			if ( count( $cells ) < 2 ) {
				continue;
			}
			$label = self::plain_cell_text( $cells[0][2] );
			$desc  = self::plain_cell_text( $cells[1][2] );
			if ( $desc !== '' || $label === '' || self::is_table_header_label( $label ) ) {
				continue;
			}
			$out[] = array(
				'label' => $label,
				'row'   => $row_html,
			);
		}
		return $out;
	}

	public static function plain_cell_text( string $html ): string {
		$text = str_ireplace( array( '&nbsp;', '&#160;', '&#xa0;' ), ' ', $html );
		$text = wp_strip_all_tags( $text );
		$text = html_entity_decode( $text, ENT_QUOTES, 'UTF-8' );
		$text = str_replace( "\xc2\xa0", ' ', $text );
		$text = preg_replace( '/\s+/u', ' ', (string) $text );
		return trim( (string) $text );
	}

	private static function is_table_header_label( string $label ): bool {
		return (bool) preg_match( '/^(pros?|cons?|questions?|answers?|features?|benefits?)$/i', $label );
	}

	/**
	 * A model fill counts only when the description cell gains a sentence already on the page.
	 */
	private static function description_fill_is_on_page( string $page_html, string $quote, string $replacement, string $note = '' ): bool {
		$wrapped = '<table>' . $replacement . '</table>';
		if ( self::find_empty_description_cells( $wrapped ) !== array() ) {
			return false;
		}
		$label = self::label_from_empty_description_note( $note );
		if ( $label === '' && preg_match_all( '/<td\b[^>]*>([\s\S]*?)<\/td>/i', $quote, $qcells ) && isset( $qcells[1][0] ) ) {
			$label = self::plain_cell_text( (string) $qcells[1][0] );
		}
		$desc = self::second_cell_plain_text( $replacement );
		if ( $desc === '' || self::is_label_only_fill( $label, $desc ) ) {
			return false;
		}
		$page = self::plain_cell_text( str_replace( $quote, ' ', $page_html ) );
		return stripos( $page, $desc ) !== false;
	}

	public static function label_from_empty_description_note( string $note ): string {
		if ( preg_match( '/^Empty description cell:\s*(.+)$/u', trim( $note ), $m ) ) {
			return trim( (string) $m[1] );
		}
		return '';
	}

	public static function second_cell_plain_text( string $html ): string {
		if ( preg_match_all( '/<td\b[^>]*>([\s\S]*?)<\/td>/i', $html, $cells ) && count( $cells[1] ) >= 2 ) {
			return self::plain_cell_text( (string) $cells[1][1] );
		}
		if ( preg_match( '/^<td\b[^>]*>([\s\S]*?)<\/td>$/i', trim( $html ), $one ) ) {
			return self::plain_cell_text( (string) $one[1] );
		}
		return self::plain_cell_text( $html );
	}

	public static function is_label_only_fill( string $label, string $fill ): bool {
		$label = self::plain_cell_text( $label );
		$fill  = self::plain_cell_text( $fill );
		if ( $fill === '' ) {
			return true;
		}
		if ( $label === '' ) {
			return false;
		}
		return strcasecmp( $label, $fill ) === 0;
	}

	private static function after_text_for_edit( string $note, string $replacement ): string {
		if ( stripos( $note, 'Empty description cell' ) === 0 ) {
			$desc = self::second_cell_plain_text( $replacement );
			if ( $desc !== '' ) {
				return strlen( $desc ) > 240 ? ( substr( $desc, 0, 237 ) . '...' ) : $desc;
			}
		}
		$after = trim( wp_strip_all_tags( $replacement ) );
		if ( $after === '' ) {
			return 'Applied HTML fix';
		}
		return strlen( $after ) > 240 ? ( substr( $after, 0, 237 ) . '...' ) : $after;
	}

	/**
	 * Sentence outside this row that already names the label.
	 */
	private static function description_sentence_for_label( string $page_html, string $label, string $row_html ): string {
		$label = self::plain_cell_text( $label );
		if ( $label === '' ) {
			return '';
		}
		$corpus = preg_replace( '/<table\b[^>]*>[\s\S]*?<\/table>/i', ' ', $page_html );
		$corpus = is_string( $corpus ) ? $corpus : $page_html;
		$corpus = str_replace( $row_html, ' ', $corpus );
		$plain  = self::plain_cell_text( $corpus );
		if ( $plain === '' ) {
			return '';
		}
		$parts = preg_split( '/(?<=[.!?])\s+/u', $plain );
		if ( ! is_array( $parts ) ) {
			return '';
		}
		$words = self::label_match_words( $label );
		$best  = '';
		$best_score = 0;
		foreach ( $parts as $sentence ) {
			$sentence = trim( (string) $sentence );
			if ( $sentence === '' || self::is_label_only_fill( $label, $sentence ) || strlen( $sentence ) < 20 ) {
				continue;
			}
			$score = 0;
			if ( stripos( $sentence, $label ) !== false && strlen( $sentence ) >= strlen( $label ) + 15 ) {
				$score = 100;
			}
			$hits = 0;
			foreach ( $words as $word ) {
				if ( preg_match( '/\b' . preg_quote( $word, '/' ) . '\b/i', $sentence ) ) {
					++$hits;
				}
			}
			if ( $hits >= 2 ) {
				$score = max( $score, $hits );
			}
			if ( $score > $best_score || ( $score === $best_score && $score > 0 && ( $best === '' || strlen( $sentence ) < strlen( $best ) ) ) ) {
				$best       = $sentence;
				$best_score = $score;
			}
		}
		return $best_score > 0 ? $best : '';
	}

	/**
	 * @return array<int,string>
	 */
	private static function label_match_words( string $label ): array {
		$stop = array(
			'with' => true, 'from' => true, 'that' => true, 'this' => true, 'your' => true,
			'they' => true, 'when' => true, 'into' => true, 'near' => true, 'home' => true,
			'homes' => true, 'area' => true, 'best' => true, 'also' => true, 'than' => true,
			'some' => true, 'more' => true, 'very' => true, 'other' => true, 'these' => true,
			'those' => true, 'have' => true, 'been' => true, 'will' => true, 'each' => true,
		);
		$out = array();
		foreach ( preg_split( '/[^a-z0-9]+/i', strtolower( $label ) ) as $word ) {
			$word = (string) $word;
			if ( strlen( $word ) < 4 || isset( $stop[ $word ] ) ) {
				continue;
			}
			$out[] = $word;
		}
		return array_values( array_unique( $out ) );
	}

	/**
	 * @param array<int,array<string,mixed>> $rows
	 */
	private static function fix_empty_description_cells( string $html, array &$rows ): string {
		return (string) preg_replace_callback(
			'/<tr\b([^>]*)>([\s\S]*?)<\/tr>/i',
			static function ( $m ) use ( &$rows, $html ) {
				$attrs = $m[1];
				$inner = $m[2];
				if ( stripos( $inner, '<th' ) !== false ) {
					return $m[0];
				}
				if ( ! preg_match_all( '/<td\b([^>]*)>([\s\S]*?)<\/td>/i', $inner, $cells, PREG_SET_ORDER ) ) {
					return $m[0];
				}
				if ( count( $cells ) < 2 ) {
					return $m[0];
				}
				$label_html = $cells[0][2];
				$desc_text  = self::plain_cell_text( $cells[1][2] );
				$label_text = self::plain_cell_text( $label_html );
				if ( $desc_text !== '' || $label_text === '' || self::is_table_header_label( $label_text ) ) {
					return $m[0];
				}
				$product = '';
				$rest    = '';
				if ( preg_match( '/^(.+?(?:Blinds|Shades|Shutters|Drapery|Curtains)[^.]{0,40})\.\s+(.+)$/us', $label_text, $parts ) ) {
					$product = trim( $parts[1] );
					$rest    = trim( $parts[2] );
				} elseif ( preg_match( '/^([A-Z][A-Za-z0-9®™\-\s]{2,60})\.\s+(.+)$/us', $label_text, $parts ) ) {
					$product = trim( $parts[1] );
					$rest    = trim( $parts[2] );
				} elseif ( preg_match( '/^(.{8,80}?)\s{2,}(.+)$/us', $label_text, $parts ) ) {
					$product = trim( $parts[1] );
					$rest    = trim( $parts[2] );
				}
				if ( $product !== '' && $rest !== '' && strlen( $rest ) >= 20 && ! self::is_label_only_fill( $product, $rest ) ) {
					$cells[0][2] = esc_html( $product );
					$cells[1][2] = esc_html( $rest );
					$filled      = $rest;
					$shown       = $product;
				} else {
					$filled = self::description_sentence_for_label( $html, $label_text, $m[0] );
					if ( $filled === '' || self::is_label_only_fill( $label_text, $filled ) ) {
						return $m[0];
					}
					$cells[1][2] = esc_html( $filled );
					$shown       = $label_text;
				}
				$rebuilt = '';
				foreach ( $cells as $cell ) {
					$rebuilt .= '<td' . $cell[1] . '>' . $cell[2] . '</td>';
				}
				self::log_error_and_fix( $rows, 'html', 'Empty description cell: ' . $shown, $filled );
				return '<tr' . $attrs . '>' . $rebuilt . '</tr>';
			},
			$html
		);
	}

	/**
	 * @return array<int,array{before:string,quote:string}>
	 */
	public static function find_image_issues( string $html ): array {
		$out = array();
		if ( preg_match_all( '/<img\b[^>]*>/i', $html, $tags ) ) {
			foreach ( $tags[0] as $tag ) {
				$has_alt = preg_match( '/\balt\s*=/i', $tag );
				$src     = '';
				if ( preg_match( '/\bsrc\s*=\s*(["\'])(.*?)\1/i', $tag, $sm ) ) {
					$src = trim( (string) $sm[2] );
				} elseif ( preg_match( '/\bsrc\s*=\s*([^\s>]+)/i', $tag, $sm ) ) {
					$src = trim( (string) $sm[1] );
				}
				if ( $src === '' ) {
					$out[] = array(
						'before' => 'Image missing src',
						'quote'  => $tag,
					);
				}
				if ( ! $has_alt ) {
					$out[] = array(
						'before' => 'Image missing alt',
						'quote'  => $tag,
					);
				}
			}
		}
		if ( preg_match_all( '/<img\b(?![^>]*\/?\s*>)[^<]*/i', $html, $broken ) ) {
			foreach ( $broken[0] as $chunk ) {
				if ( preg_match( '/^<img\b[^>]*>/i', $chunk ) ) {
					continue;
				}
				$out[] = array(
					'before' => 'Unclosed image tag',
					'quote'  => $chunk,
				);
			}
		}
		return $out;
	}

	/**
	 * @param array<int,array<string,mixed>> $rows
	 */
	private static function fix_image_tags( string $html, array &$rows ): string {
		$out = (string) preg_replace_callback(
			'/<img\b([^>]*?)(\/?)>/i',
			static function ( $m ) use ( &$rows ) {
				$attrs = $m[1];
				$slash = $m[2];
				$tag   = $m[0];
				$changed = false;
				$src     = '';
				if ( preg_match( '/\bsrc\s*=\s*(["\'])(.*?)\1/i', $attrs, $sm ) ) {
					$src = trim( (string) $sm[2] );
				}
				if ( ! preg_match( '/\balt\s*=/i', $attrs ) ) {
					$alt = '';
					if ( $src !== '' ) {
						$path = (string) parse_url( $src, PHP_URL_PATH );
						$base = $path !== '' ? basename( $path ) : basename( $src );
						$alt  = preg_replace( '/\.[a-z0-9]+$/i', '', $base );
						$alt  = preg_replace( '/[-_]+/', ' ', (string) $alt );
						$alt  = trim( (string) $alt );
					}
					if ( $alt === '' ) {
						$alt = 'Image';
					}
					$attrs  .= ' alt="' . esc_attr( $alt ) . '"';
					$changed = true;
					self::log_error_and_fix( $rows, 'html', 'Image missing alt', 'alt="' . $alt . '"' );
				}
				if ( $src === '' && ! preg_match( '/\bsrc\s*=/i', $attrs ) ) {
					self::log_error_and_fix( $rows, 'html', 'Image missing src', 'left for model fill' );
					return $tag;
				}
				if ( ! $changed ) {
					return $tag;
				}
				return '<img' . $attrs . ( $slash !== '' ? ' /' : '' ) . '>';
			},
			$html
		);
		$out = (string) preg_replace_callback(
			'/<img\b([^>]*?)(?=\s*<|\s*$)/i',
			static function ( $m ) use ( &$rows ) {
				$chunk = $m[0];
				if ( preg_match( '/^<img\b[^>]*\/?\s*>$/i', $chunk ) ) {
					return $chunk;
				}
				if ( str_contains( $chunk, '>' ) ) {
					return $chunk;
				}
				self::log_error_and_fix( $rows, 'html', 'Unclosed image tag', 'Closed the image tag' );
				return $chunk . ' />';
			},
			$out
		);
		return $out;
	}

	/**
	 * @return array<int,string>
	 */
	public static function find_empty_links( string $html ): array {
		$out = array();
		if ( ! preg_match_all( '/<a\b[^>]*>[\s\S]*?<\/a>/i', $html, $links ) ) {
			return $out;
		}
		foreach ( $links[0] as $link ) {
			$text = trim( wp_strip_all_tags( $link ) );
			$has_img = (bool) preg_match( '/<img\b/i', $link );
			if ( $text === '' && ! $has_img ) {
				$out[] = $link;
			}
		}
		return $out;
	}

	/**
	 * Trailing orphan closers left by bad earlier passes.
	 */
	public static function find_orphan_closers( string $html ): string {
		if ( ! preg_match( '/(?:<\/(?:a|strong|em|b|i|span|p|div)>\s*)+$/i', $html, $m ) ) {
			return '';
		}
		$tail = $m[0];
		$tags = array( 'a', 'strong', 'em', 'b', 'i', 'span', 'p', 'div' );
		$excess = false;
		foreach ( $tags as $tag ) {
			$open  = preg_match_all( '/<' . $tag . '\b[^>]*>/i', $html );
			$close = preg_match_all( '/<\/' . $tag . '>/i', $html );
			$open  = is_int( $open ) ? $open : 0;
			$close = is_int( $close ) ? $close : 0;
			if ( $close > $open ) {
				$excess = true;
				break;
			}
		}
		return $excess ? $tail : '';
	}

	/**
	 * Strip trailing excess closers when close count exceeds open count.
	 *
	 * @param array<int,array<string,mixed>> $rows
	 */
	private static function strip_orphan_closers( string $html, array &$rows ): string {
		$orphan = self::find_orphan_closers( $html );
		if ( $orphan === '' ) {
			return $html;
		}
		$trimmed = preg_replace( '/' . preg_quote( $orphan, '/' ) . '$/', '', $html );
		if ( ! is_string( $trimmed ) || $trimmed === $html ) {
			return $html;
		}
		self::log_error_and_fix( $rows, 'html', 'Orphan closers at end of page', 'Removed trailing closers' );
		return $trimmed;
	}

	/**
	 * A header with 2 columns and a body row with 1 cell: put the product name in column 1 and the existing text in column 2.
	 *
	 * @param array<int,array<string,mixed>> $rows
	 */
	private static function fix_short_table_rows( string $html, array &$rows ): string {
		return (string) preg_replace_callback(
			'/<table\b[^>]*>[\s\S]*?<\/table>/i',
			static function ( $table_match ) use ( &$rows ) {
				$table = $table_match[0];
				$cols  = 0;
				if ( preg_match( '/<thead\b[^>]*>[\s\S]*?<\/thead>/i', $table, $head ) ) {
					preg_match_all( '/<t[dh]\b[^>]*>[\s\S]*?<\/t[dh]>/i', $head[0], $hcells );
					$cols = count( $hcells[0] );
				}
				if ( $cols < 2 ) {
					return $table;
				}
				$fixed = (string) preg_replace_callback(
					'/<tr\b([^>]*)>([\s\S]*?)<\/tr>/i',
					static function ( $row_match ) use ( &$rows, $cols ) {
						$inner = $row_match[2];
						if ( stripos( $inner, '<th' ) !== false ) {
							return $row_match[0];
						}
						if ( ! preg_match_all( '/<td\b[^>]*>[\s\S]*?<\/td>/i', $inner, $tds ) ) {
							return $row_match[0];
						}
						if ( count( $tds[0] ) !== 1 || $cols !== 2 ) {
							return $row_match[0];
						}
						$cell = $tds[0][0];
						$text = trim( wp_strip_all_tags( $cell ) );
						if ( $text === '' || strlen( $text ) < 40 ) {
							return $row_match[0];
						}
						$product = '';
						if ( preg_match( '/([A-Z][A-Za-z0-9®™\-]*®[^<.]{0,40}Blinds)/u', $text, $name ) ) {
							$product = trim( $name[1] );
						}
						if ( $product === '' ) {
							return $row_match[0];
						}
						$inner_html = preg_replace( '/^<td\b[^>]*>|<\/td>$/i', '', $cell );
						self::log_error_and_fix( $rows, 'html', 'Missing description cell: ' . $product, $product . ' | ' . $text );
						return '<tr' . $row_match[1] . '><td>' . esc_html( $product ) . '</td><td>' . $inner_html . '</td></tr>';
					},
					$table
				);
				return is_string( $fixed ) ? $fixed : $table;
			},
			$html
		);
	}

	/**
	 * @param array<int,array<string,mixed>> $rows
	 */
	private static function drop_identical_tables( string $html, array &$rows ): string {
		if ( ! preg_match_all( '/<table\b[\s\S]*?<\/table>/i', $html, $matches, PREG_OFFSET_CAPTURE ) ) {
			return $html;
		}
		$seen   = array();
		$remove = array();
		foreach ( $matches[0] as $hit ) {
			$markup = $hit[0];
			$pos    = (int) $hit[1];
			$key    = self::normalize_markup( $markup );
			if ( isset( $seen[ $key ] ) ) {
				$remove[] = array( 'start' => $pos, 'length' => strlen( $markup ) );
				self::log_error_and_fix( $rows, 'html', 'duplicate table', 'removed later identical table' );
			} else {
				$seen[ $key ] = true;
			}
		}
		if ( $remove === array() ) {
			return $html;
		}
		usort(
			$remove,
			static function ( $a, $b ) {
				return $b['start'] <=> $a['start'];
			}
		);
		$out = $html;
		foreach ( $remove as $cut ) {
			$out = substr( $out, 0, $cut['start'] ) . substr( $out, $cut['start'] + $cut['length'] );
		}
		return $out;
	}

	/**
	 * @param array<int,array<string,mixed>> $rows
	 */
	private static function collapse_thrice_repeated_sentences( string $html, array &$rows ): string {
		$parts = preg_split( '/(<(?:p|li|td|div)\b[^>]*>)([\s\S]*?)(<\/(?:p|li|td|div)>)/i', $html, -1, PREG_SPLIT_DELIM_CAPTURE );
		if ( ! is_array( $parts ) ) {
			return $html;
		}
		$out = '';
		$i   = 0;
		$n   = count( $parts );
		while ( $i < $n ) {
			if ( $i + 2 < $n && preg_match( '/^<(?:p|li|td|div)\b/i', $parts[ $i ] ) ) {
				$open  = $parts[ $i ];
				$inner = $parts[ $i + 1 ];
				$close = $parts[ $i + 2 ];
				$fixed = self::collapse_sentence_runs( $inner, $did );
				if ( $did ) {
					self::log_error_and_fix( $rows, 'html', 'sentence repeated 3+ times', 'kept first copy' );
				}
				$out .= $open . $fixed . $close;
				$i   += 3;
				continue;
			}
			$out .= $parts[ $i ];
			++$i;
		}
		return $out;
	}

	/**
	 * @param-out bool $did
	 */
	private static function collapse_sentence_runs( string $inner, &$did ): string {
		$did   = false;
		$text  = wp_strip_all_tags( $inner );
		$sents = self::sentences( $text );
		if ( count( $sents ) < 3 ) {
			return $inner;
		}
		$out_sents = array();
		$i         = 0;
		$n         = count( $sents );
		while ( $i < $n ) {
			$j = $i + 1;
			while ( $j < $n && $sents[ $j ] === $sents[ $i ] ) {
				++$j;
			}
			$run_len = $j - $i;
			if ( $run_len >= 3 ) {
				$out_sents[] = $sents[ $i ];
				$did         = true;
			} else {
				for ( $k = $i; $k < $j; $k++ ) {
					$out_sents[] = $sents[ $k ];
				}
			}
			$i = $j;
		}
		if ( ! $did ) {
			return $inner;
		}
		if ( $inner === $text || trim( wp_strip_all_tags( $inner ) ) === trim( $text ) ) {
			return esc_html( implode( ' ', $out_sents ) );
		}
		return $inner;
	}

	/**
	 * @return array<int,string>
	 */
	private static function sentences( string $text ): array {
		$text = trim( preg_replace( '/\s+/u', ' ', $text ) ?? $text );
		if ( $text === '' ) {
			return array();
		}
		$parts = preg_split( '/(?<=[.!?])\s+/u', $text ) ?: array();
		$out   = array();
		foreach ( $parts as $part ) {
			$part = trim( $part );
			if ( $part !== '' ) {
				$out[] = $part;
			}
		}
		return $out;
	}

	private static function normalize_markup( string $html ): string {
		$html = strtolower( preg_replace( '/\s+/', ' ', $html ) ?? $html );
		return trim( $html );
	}

	private static function is_answer_or_overview_heading( string $heading ): bool {
		$h = strtolower( trim( $heading ) );
		return $h === 'answer' || $h === 'overview' || str_starts_with( $h, 'answer:' ) || str_starts_with( $h, 'overview:' );
	}

	/**
	 * @return array<int,array{name:string,restBase:string}>|WP_Error
	 */
	private static function list_content_types( string $normalized, string $username, string $app_password ) {
		$res = Neo_Pulse_App_Wp_Rest_Client::request(
			'GET',
			$normalized . '/wp-json/wp/v2/types',
			$username,
			$app_password,
			array( 'timeout' => 30 )
		);
		if ( ! empty( $res['is_wp_error'] ) ) {
			return new WP_Error( 'neo-pulse_html_proof_fetch', (string) ( $res['error'] ?? 'WordPress types request failed' ) );
		}
		$status = (int) ( $res['status'] ?? 0 );
		if ( $status < 200 || $status >= 300 || ! is_array( $res['body'] ) ) {
			return array(
				array(
					'name'     => 'post',
					'restBase' => 'posts',
				),
				array(
					'name'     => 'page',
					'restBase' => 'pages',
				),
			);
		}
		$out = array();
		foreach ( $res['body'] as $name => $info ) {
			$name = (string) $name;
			if ( $name === '' || in_array( $name, self::SKIP_TYPES, true ) ) {
				continue;
			}
			$rest_base = is_array( $info ) && ! empty( $info['rest_base'] ) ? (string) $info['rest_base'] : $name;
			if ( $rest_base === '' || strpos( $rest_base, '(' ) !== false || strpos( $rest_base, '?P<' ) !== false ) {
				continue;
			}
			$out[] = array(
				'name'     => $name,
				'restBase' => $rest_base,
			);
		}
		if ( $out === array() ) {
			return array(
				array(
					'name'     => 'post',
					'restBase' => 'posts',
				),
				array(
					'name'     => 'page',
					'restBase' => 'pages',
				),
			);
		}
		return $out;
	}

	/**
	 * @return array<int,array{id:int,url:string,title:string,content:string,status:string,type:string,restBase:string}>|WP_Error
	 */
	private static function fetch_collection( string $normalized, string $username, string $app_password, string $type_name, string $rest_base ) {
		$page = 1;
		$out  = array();
		while ( $page <= 50 ) {
			$url = $normalized . '/wp-json/wp/v2/' . rawurlencode( $rest_base ) . '?status=publish&per_page=50&page=' . $page . '&context=edit&_fields=id,link,title,content,status,type';
			$res = Neo_Pulse_App_Wp_Rest_Client::request( 'GET', $url, $username, $app_password, array( 'timeout' => 60 ) );
			if ( ! empty( $res['is_wp_error'] ) ) {
				return new WP_Error( 'neo-pulse_html_proof_fetch', (string) ( $res['error'] ?? 'WordPress request failed' ) );
			}
			$status = (int) ( $res['status'] ?? 0 );
			if ( $status === 400 || $status === 401 || $status === 403 || $status === 404 ) {
				break;
			}
			if ( $status < 200 || $status >= 300 ) {
				return new WP_Error( 'neo-pulse_html_proof_fetch', 'WordPress ' . $rest_base . ' request failed (HTTP ' . $status . ')' );
			}
			$body = $res['body'];
			if ( ! is_array( $body ) || $body === array() ) {
				break;
			}
			foreach ( $body as $row ) {
				if ( ! is_array( $row ) ) {
					continue;
				}
				$id = (int) ( $row['id'] ?? 0 );
				if ( $id <= 0 ) {
					continue;
				}
				$title = '';
				if ( isset( $row['title'] ) && is_array( $row['title'] ) ) {
					$title = (string) ( $row['title']['rendered'] ?? '' );
				} elseif ( isset( $row['title'] ) ) {
					$title = (string) $row['title'];
				}
				$content = '';
				if ( isset( $row['content'] ) && is_array( $row['content'] ) ) {
					$content = (string) ( $row['content']['raw'] ?? $row['content']['rendered'] ?? '' );
				} elseif ( isset( $row['content'] ) ) {
					$content = (string) $row['content'];
				}
				$out[] = array(
					'id'       => $id,
					'url'      => (string) ( $row['link'] ?? '' ),
					'title'    => wp_strip_all_tags( $title ),
					'content'  => $content,
					'status'   => (string) ( $row['status'] ?? 'publish' ),
					'type'     => (string) ( $row['type'] ?? $type_name ),
					'restBase' => $rest_base,
				);
			}
			if ( count( $body ) < 50 ) {
				break;
			}
			++$page;
		}
		return $out;
	}
}
