<?php
/**
 * Pull WP posts/pages/CPTs + Pulse SEO meta + native revisions via Neo MCP (zero ACF).
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Site_Archive_Pull {

	/**
	 * @param array<string,mixed> $opts siteId, postTypes?, includeRevisions?, postId?
	 * @return array{ok:bool,site?:array<string,mixed>,items?:list<array<string,mixed>>,revisions?:list<array<string,mixed>>,error?:string}
	 */
	public static function pull( array $opts ): array {
		$site_id = trim( (string) ( $opts['siteId'] ?? '' ) );
		if ( $site_id === '' ) {
			return array( 'ok' => false, 'error' => 'siteId is required.' );
		}
		$auth = Neo_Pulse_App_Task_Execution_Site_Resolver::wordpress_auth( $site_id );
		if ( ! is_array( $auth ) ) {
			return array( 'ok' => false, 'error' => 'Could not resolve WordPress credentials for siteId ' . $site_id );
		}
		$site_row = Neo_Pulse_App_Task_Execution_Site_Resolver::resolve_by_id( $site_id );
		$slug     = '';
		if ( is_array( $site_row ) ) {
			$slug = (string) ( $site_row['slug'] ?? '' );
		}
		if ( $slug === '' ) {
			$client = Neo_Pulse_App_Github_Seo_Data::client_by_site_id( $site_id );
			$slug   = is_array( $client ) ? (string) ( $client['slug'] ?? '' ) : '';
		}
		if ( $slug === '' ) {
			$slug = sanitize_title( (string) ( $auth['name'] ?? $site_id ) );
		}

		$post_id = isset( $opts['postId'] ) ? (int) $opts['postId'] : 0;
		$include_revisions = ! isset( $opts['includeRevisions'] ) || ! empty( $opts['includeRevisions'] );
		$post_types = array();
		if ( ! empty( $opts['postTypes'] ) && is_array( $opts['postTypes'] ) ) {
			foreach ( $opts['postTypes'] as $pt ) {
				$pt = sanitize_key( (string) $pt );
				if ( $pt !== '' && $pt !== 'revision' && $pt !== 'attachment' ) {
					$post_types[] = $pt;
				}
			}
		}

		$keys_js = wp_json_encode( Neo_Pulse_App_Site_Archive_Diff::PULSE_SEO_KEYS );
		$types_js = $post_types ? wp_json_encode( array_values( array_unique( $post_types ) ) ) : 'null';
		$pid_js   = $post_id > 0 ? (string) $post_id : '0';
		$rev_js   = $include_revisions ? 'true' : 'false';

		$code = 'return (function(){ global $wpdb; $keys = ' . $keys_js . '; $only_types = ' . $types_js . '; $only_id = (int)' . $pid_js . '; $want_revs = ' . $rev_js . '; '
			. 'if ($only_types === null) { $pts = get_post_types(array("public"=>true),"names"); $only_types = array_values(array_diff($pts, array("attachment"))); } '
			. '$q_args = array("post_type"=>$only_types,"post_status"=>array("publish","future","draft","pending","private"),"posts_per_page"=>-1,"orderby"=>"ID","order"=>"ASC","no_found_rows"=>true,"update_post_meta_cache"=>true,"update_post_term_cache"=>true); '
			. 'if ($only_id > 0) { $q_args["post__in"] = array($only_id); $q_args["post_status"] = "any"; } '
			. '$q = new WP_Query($q_args); $ids = wp_list_pluck($q->posts,"ID"); '
			. '$rev_rows = array(); if ($want_revs && !empty($ids)) { $in = implode(",", array_map("intval",$ids)); '
			. '$revs = $wpdb->get_results("SELECT ID, post_parent, post_name, post_title, post_content, post_excerpt, post_status, post_author, post_date_gmt, post_modified_gmt FROM {$wpdb->posts} WHERE post_type=\'revision\' AND post_status=\'inherit\' AND post_name NOT LIKE \'%-autosave%\' AND post_parent IN ({$in}) ORDER BY post_date_gmt ASC", ARRAY_A); '
			. 'if (is_array($revs)) { foreach ($revs as $r) { $rev_rows[] = array("wpRevisionId"=>(int)$r["ID"],"parentId"=>(int)$r["post_parent"],"slug"=>(string)$r["post_name"],"title"=>(string)$r["post_title"],"content"=>(string)$r["post_content"],"excerpt"=>(string)$r["post_excerpt"],"status"=>(string)$r["post_status"],"authorId"=>(int)$r["post_author"],"dateGmt"=>(string)$r["post_date_gmt"],"modifiedGmt"=>(string)$r["post_modified_gmt"]); } } } '
			. '$items = array(); foreach ($q->posts as $p) { $url = get_permalink($p); if (!$url) { continue; } $pulse = array(); foreach ($keys as $mk) { $val = get_post_meta($p->ID, $mk, true); if (is_string($val) && trim($val) !== "") { $pulse[$mk] = $val; } elseif (is_numeric($val) && (string)$val !== "") { $pulse[$mk] = (string)$val; } } '
			. '$cats = array(); foreach (wp_get_post_categories($p->ID, array("fields"=>"names")) as $n) { $cats[] = (string)$n; } '
			. '$tags = array(); foreach (wp_get_post_tags($p->ID, array("fields"=>"names")) as $n) { $tags[] = (string)$n; } '
			. '$thumb = (int)get_post_thumbnail_id($p); $thumb_url = $thumb ? (string)wp_get_attachment_url($thumb) : ""; '
			. '$author = get_userdata((int)$p->post_author); '
			. '$items[] = array("id"=>(int)$p->ID,"postType"=>(string)$p->post_type,"status"=>(string)$p->post_status,"slug"=>(string)$p->post_name,"url"=>(string)$url,"title"=>(string)$p->post_title,"excerpt"=>(string)$p->post_excerpt,"content"=>(string)$p->post_content,"authorId"=>(int)$p->post_author,"authorName"=>$author ? (string)$author->display_name : "","dateGmt"=>(string)$p->post_date_gmt,"modifiedGmt"=>(string)$p->post_modified_gmt,"parentId"=>(int)$p->post_parent,"menuOrder"=>(int)$p->menu_order,"featuredMediaId"=>$thumb,"featuredMediaUrl"=>$thumb_url,"categories"=>$cats,"tags"=>$tags,"pulseSeo"=>$pulse); } '
			. 'return array("items"=>$items,"revisions"=>$rev_rows,"postTypes"=>$only_types); })();';

		$mcp = new Neo_Pulse_App_Neo_Mcp_Client( $auth['siteUrl'], $auth['username'], $auth['appPassword'] );
		$res = $mcp->call_tool( 'neo-mcp_php', 'run', array( 'code' => $code ) );
		if ( empty( $res['ok'] ) ) {
			return array(
				'ok'    => false,
				'error' => isset( $res['error'] ) ? (string) $res['error'] : 'Neo MCP site archive pull failed',
				'site'  => array(
					'siteId'  => $site_id,
					'slug'    => $slug,
					'siteUrl' => (string) $auth['siteUrl'],
					'name'    => (string) ( $auth['name'] ?? '' ),
				),
			);
		}

		$data = is_array( $res['data'] ?? null ) ? $res['data'] : array();
		$raw_items = is_array( $data['items'] ?? null ) ? $data['items'] : array();
		$raw_revs  = is_array( $data['revisions'] ?? null ) ? $data['revisions'] : array();

		$items = array();
		foreach ( $raw_items as $row ) {
			if ( ! is_array( $row ) ) {
				continue;
			}
			$items[] = Neo_Pulse_App_Site_Archive_Diff::normalize_item( $row );
		}

		$revisions = array();
		foreach ( $raw_revs as $row ) {
			if ( ! is_array( $row ) ) {
				continue;
			}
			$parent = (int) ( $row['parentId'] ?? 0 );
			$parent_type = 'post';
			foreach ( $items as $it ) {
				if ( (int) $it['id'] === $parent ) {
					$parent_type = (string) $it['postType'];
					break;
				}
			}
			$norm = Neo_Pulse_App_Site_Archive_Diff::normalize_item(
				array_merge(
					$row,
					array(
						'id'       => $parent,
						'postType' => $parent_type,
						'url'      => '',
						'pulseSeo' => array(),
					)
				)
			);
			$revisions[] = array(
				'wpRevisionId' => (int) ( $row['wpRevisionId'] ?? 0 ),
				'parentId'     => $parent,
				'postType'     => $parent_type,
				'dateGmt'      => (string) ( $row['dateGmt'] ?? '' ),
				'modifiedGmt'  => (string) ( $row['modifiedGmt'] ?? '' ),
				'authorId'     => (int) ( $row['authorId'] ?? 0 ),
				'blobSha256'   => (string) ( $norm['blobSha256'] ?? '' ),
				'item'         => $norm,
			);
		}

		return array(
			'ok'        => true,
			'site'      => array(
				'siteId'  => $site_id,
				'slug'    => $slug,
				'siteUrl' => (string) $auth['siteUrl'],
				'name'    => (string) ( $auth['name'] ?? '' ),
				'domain'  => preg_replace( '#^www\.#', '', (string) parse_url( (string) $auth['siteUrl'], PHP_URL_HOST ) ),
			),
			'items'     => $items,
			'revisions' => $revisions,
			'postTypes' => is_array( $data['postTypes'] ?? null ) ? $data['postTypes'] : $post_types,
			'pulledAt'  => gmdate( 'c' ),
		);
	}
}
