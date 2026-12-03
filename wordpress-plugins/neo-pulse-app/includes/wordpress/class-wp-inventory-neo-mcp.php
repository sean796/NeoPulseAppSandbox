<?php
/**
 * Live site inventory via Neo MCP (WP-CLI / in-WP PHP). No REST fallback.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Wp_Inventory_Neo_Mcp {

	/** @var string[] */
	const SEO_META_KEYS = array(
		'seo_research',
		'date_modifier',
		'seo_date_modifier',
		'keyword_focus',
		'focus_keyword',
		'neo_pulse_seo_focus_keyword',
		'_neo_pulse_focus_keyword',
		'rank_math_focus_keyword',
		'faq',
		'seo_faq',
		'meta_description',
		'seo_meta_description',
		'neo_pulse_seo_description',
		'rank_math_description',
		'seo_title',
		'neo_pulse_seo_title',
		'rank_math_title',
		'prompt_modifier',
		'seo_prompt_modifier',
		'origin',
	);

	/**
	 * Read SEO/ACF post meta for specific post IDs in one Neo MCP PHP call.
	 *
	 * @param string $normalized Site origin.
	 * @param string $username WP user.
	 * @param string $app_password App password.
	 * @param int[]  $post_ids Post IDs.
	 * @return array<int,array<string,string>> Map of post_id => meta key/value pairs.
	 */
	public static function read_posts_acf_fields( $normalized, $username, $app_password, $post_ids ) {
		$ids = array();
		foreach ( (array) $post_ids as $id ) {
			$n = (int) $id;
			if ( $n > 0 ) {
				$ids[] = $n;
			}
		}
		$ids = array_values( array_unique( $ids ) );
		if ( ! $ids ) {
			return array();
		}
		$ids_js  = wp_json_encode( $ids );
		$keys_js = wp_json_encode( self::SEO_META_KEYS );
		$code    = 'return (function(){ $ids = ' . $ids_js . '; $keys = ' . $keys_js . '; update_meta_cache("post", $ids); $out = array(); foreach ($ids as $pid) { $acf = array(); foreach ($keys as $mk) { $val = get_post_meta($pid, $mk, true); if (is_string($val) && trim($val) !== "") { $acf[$mk] = $val; } elseif (is_numeric($val) && (string)$val !== "") { $acf[$mk] = (string)$val; } } if (!empty($acf)) { $out[(string)$pid] = $acf; } } return $out; })();';
		$mcp     = new Neo_Pulse_App_Neo_Mcp_Client( $normalized, $username, $app_password );
		$res     = $mcp->call_tool( 'neo-mcp_php', 'run', array( 'code' => $code ) );
		if ( empty( $res['ok'] ) || ! isset( $res['data'] ) || ! is_array( $res['data'] ) ) {
			return array();
		}
		$mapped = array();
		foreach ( $res['data'] as $pid => $fields ) {
			$id_int = (int) $pid;
			if ( $id_int > 0 && is_array( $fields ) && ! empty( $fields ) ) {
				$mapped[ $id_int ] = $fields;
			}
		}
		return $mapped;
	}

	/**
	 * @param string $normalized Site origin.
	 * @param string $username WP user.
	 * @param string $app_password App password.
	 * @param string $rest_collection REST collection slug (posts|pages|cpt).
	 * @param bool   $include_content Include post_content.
	 * @param bool   $include_page_heading Extract H1 when content present.
	 * @param string $wp_status Post status.
	 * @return array{ok:bool,rows?:array<int,array<string,mixed>>,error?:string,wpTotal?:int,truncated?:bool}
	 */
	public static function collect(
		$normalized,
		$username,
		$app_password,
		$rest_collection,
		$include_content,
		$include_page_heading,
		$wp_status
	) {
		$rest = sanitize_key( (string) $rest_collection );
		if ( $rest === '' ) {
			return array( 'ok' => false, 'error' => 'Missing collection for Neo MCP inventory.' );
		}
		$post_type = ( $rest === 'posts' ) ? 'post' : ( ( $rest === 'pages' ) ? 'page' : $rest );
		$status    = sanitize_key( (string) $wp_status );
		if ( $status === '' ) {
			$status = 'publish';
		}
		$want_body = $include_content || $include_page_heading;

		$pt_js     = wp_json_encode( $post_type );
		$st_js     = wp_json_encode( $status );
		$want_js   = $want_body ? 'true' : 'false';
		$keys_js   = wp_json_encode( self::SEO_META_KEYS );
		$code      = 'return (function(){ global $wpdb; $q = new WP_Query(array("post_type"=>' . $pt_js . ',"post_status"=>' . $st_js . ',"posts_per_page"=>-1,"orderby"=>"date","order"=>"DESC","no_found_rows"=>true,"update_post_meta_cache"=>true,"update_post_term_cache"=>false)); $ids = wp_list_pluck($q->posts, "ID"); $rev_map = array(); if (!empty($ids)) { $in = implode(",", array_map("intval", $ids)); $revs = $wpdb->get_results("SELECT post_parent, COUNT(*) AS cnt, MAX(post_date_gmt) AS last_rev_gmt FROM {$wpdb->posts} WHERE post_type=\'revision\' AND post_status=\'inherit\' AND post_name NOT LIKE \'%-autosave%\' AND post_parent IN ({$in}) GROUP BY post_parent", ARRAY_A); if (is_array($revs)) { foreach ($revs as $r) { $rev_map[(int)$r["post_parent"]] = $r; } } } $meta_keys = ' . $keys_js . '; $out = array(); foreach ($q->posts as $p) { $url = get_permalink($p); if (!$url) { continue; } $acf = array(); foreach ($meta_keys as $mk) { $val = get_post_meta($p->ID, $mk, true); if (is_string($val) && trim($val) !== "") { $acf[$mk] = $val; } elseif (is_numeric($val) && (string)$val !== "") { $acf[$mk] = (string)$val; } } $rm = isset($rev_map[(int)$p->ID]) ? $rev_map[(int)$p->ID] : null; $row = array("id"=>(int)$p->ID,"slug"=>(string)$p->post_name,"date_gmt"=>(string)$p->post_date_gmt,"modified_gmt"=>(string)$p->post_modified_gmt,"last_revision_gmt"=>$rm ? (string)$rm["last_rev_gmt"] : "","revision_count"=>$rm ? (int)$rm["cnt"] : 0,"url"=>(string)$url,"status"=>(string)$p->post_status,"title"=>(string)$p->post_title,"excerpt"=>(string)$p->post_excerpt,"featured_media"=>(int)get_post_thumbnail_id($p)); if (!empty($acf)) { $row["acf"] = $acf; } if (' . $want_js . ') { $row["content"] = (string)$p->post_content; } $out[] = $row; } return $out; })();';

		$mcp = new Neo_Pulse_App_Neo_Mcp_Client( $normalized, $username, $app_password );
		$res = $mcp->call_tool( 'neo-mcp_php', 'run', array( 'code' => $code ) );
		if ( empty( $res['ok'] ) ) {
			return array(
				'ok'    => false,
				'error' => isset( $res['error'] ) ? (string) $res['error'] : 'Neo MCP inventory failed',
			);
		}

		$raw_rows = array();
		if ( isset( $res['data'] ) && is_array( $res['data'] ) ) {
			$raw_rows = $res['data'];
		} elseif ( ! empty( $res['text'] ) ) {
			$decoded = json_decode( (string) $res['text'], true );
			if ( is_array( $decoded ) ) {
				$raw_rows = $decoded;
			}
		}
		if ( ! is_array( $raw_rows ) ) {
			return array( 'ok' => false, 'error' => 'Neo MCP inventory returned invalid rows' );
		}

		$inventory = array();
		foreach ( $raw_rows as $raw ) {
			if ( ! is_array( $raw ) ) {
				continue;
			}
			$row = self::map_row( $raw, $include_content, $include_page_heading, $rest );
			if ( $row ) {
				$inventory[] = $row;
			}
		}

		return array(
			'ok'        => true,
			'rows'      => $inventory,
			'wpTotal'   => count( $inventory ),
			'truncated' => false,
		);
	}

	/**
	 * @param array<string,mixed> $raw Neo MCP row.
	 * @param bool                $include_content Include content field.
	 * @param bool                $include_page_heading Extract H1.
	 * @param string              $rest_collection Collection slug.
	 * @return array<string,mixed>|null
	 */
	private static function map_row( $raw, $include_content, $include_page_heading, $rest_collection ) {
		$url = isset( $raw['url'] ) ? trim( (string) $raw['url'] ) : '';
		if ( $url === '' ) {
			return null;
		}
		$acf    = isset( $raw['acf'] ) && is_array( $raw['acf'] ) ? $raw['acf'] : array();
		$title  = trim( wp_strip_all_tags( (string) ( $raw['title'] ?? '' ) ) );
		$meta   = '';
		foreach ( array( 'meta_description', 'seo_meta_description', 'neo_pulse_seo_description', 'rank_math_description' ) as $mk ) {
			if ( ! empty( $acf[ $mk ] ) && is_string( $acf[ $mk ] ) ) {
				$meta = trim( $acf[ $mk ] );
				if ( $meta !== '' ) {
					break;
				}
			}
		}
		$keyword = '';
		foreach ( array( 'keyword_focus', 'neo_pulse_seo_focus_keyword', 'focus_keyword', '_neo_pulse_focus_keyword', 'rank_math_focus_keyword' ) as $kk ) {
			if ( ! empty( $acf[ $kk ] ) && is_string( $acf[ $kk ] ) ) {
				$text  = trim( $acf[ $kk ] );
				$comma = strpos( $text, ',' );
				if ( $comma !== false ) {
					$text = trim( substr( $text, 0, $comma ) );
				}
				if ( $text !== '' ) {
					$keyword = $text;
					break;
				}
			}
		}
		$fields = array(
			'title'   => $title,
			'meta'    => $meta,
			'keyword' => $keyword,
		);
		$excerpt = trim( wp_strip_all_tags( (string) ( $raw['excerpt'] ?? '' ) ) );
		if ( $excerpt !== '' ) {
			$fields['excerpt'] = $excerpt;
		}
		$content_body = ( $include_content || $include_page_heading )
			? (string) ( $raw['content'] ?? '' )
			: '';
		if ( $include_page_heading && $content_body !== '' && preg_match( '/<h1[^>]*>([\s\S]*?)<\/h1>/i', $content_body, $m ) ) {
			$h1 = trim( wp_strip_all_tags( $m[1] ) );
			if ( $h1 !== '' ) {
				$fields['pageHeading'] = $h1;
			}
		}
		if ( $include_content && $content_body !== '' ) {
			$fields['content'] = $content_body;
		}
		$row = array(
			'id'                => (int) ( $raw['id'] ?? 0 ),
			'slug'              => (string) ( $raw['slug'] ?? '' ),
			'date_gmt'          => (string) ( $raw['date_gmt'] ?? '' ),
			'modified_gmt'      => (string) ( $raw['modified_gmt'] ?? '' ),
			'last_revision_gmt' => (string) ( $raw['last_revision_gmt'] ?? '' ),
			'revision_count'    => isset( $raw['revision_count'] ) ? (int) $raw['revision_count'] : 0,
			'url'               => $url,
			'status'            => sanitize_key( (string) ( $raw['status'] ?? 'publish' ) ),
			'fields'            => $fields,
		);
		$fm = (int) ( $raw['featured_media'] ?? 0 );
		if ( $fm > 0 ) {
			$row['featuredMediaId'] = $fm;
		}
		if ( ! empty( $acf ) ) {
			$row['acf'] = $acf;
		}
		unset( $rest_collection );
		return $row;
	}
}
