<?php
/**
 * Neo MCP page edit: read one existing page on a client site, ask OpenRouter for a
 * strict JSON edit, apply it through Neo MCP PHP, then re-read and verify the saved values.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Neo_Mcp_Page_Edit {

	const CONTENT_CHARS = 12000;
	const SCHEMA_CHARS  = 2000;
	const EDIT_FIELDS   = array( 'postTitle', 'rankMathTitle', 'rankMathDescription', 'appendHtml' );

	/**
	 * @param array<string,mixed> $body siteId, url, optionalPrompt.
	 * @return array{0:int,1:array<string,mixed>}
	 */
	public static function run( array $body ): array {
		$site_id = isset( $body['siteId'] ) ? trim( (string) $body['siteId'] ) : '';
		$url     = isset( $body['url'] ) ? trim( (string) $body['url'] ) : '';
		$task    = isset( $body['optionalPrompt'] ) ? trim( (string) $body['optionalPrompt'] ) : '';

		if ( $site_id === '' || $url === '' || $task === '' ) {
			return array( 400, array( 'ok' => false, 'error' => 'Missing required fields: siteId, url, optionalPrompt' ) );
		}

		$auth = Neo_Pulse_App_Task_Execution_Site_Resolver::wordpress_auth( $site_id );
		if ( ! is_array( $auth ) ) {
			return array( 400, array( 'ok' => false, 'error' => 'Site credentials not found on server for siteId: ' . $site_id ) );
		}

		$mcp    = new Neo_Pulse_App_Neo_Mcp_Client(
			Neo_Pulse_App_Wp_Url_Normalize::normalize_url( (string) $auth['siteUrl'] ),
			(string) $auth['username'],
			(string) $auth['appPassword']
		);
		$before = self::read_page( $mcp, $url );
		if ( empty( $before['ok'] ) ) {
			return self::failed( $url, $before['error'] );
		}

		try {
			$edit = self::propose_edit( $before['page'], $task );
		} catch ( Exception $e ) {
			return self::failed( $url, 'Edit proposal failed: ' . $e->getMessage() );
		}

		$applied = self::apply_edit( $mcp, (int) $before['page']['postId'], $edit );
		if ( empty( $applied['ok'] ) ) {
			return self::failed( $url, $applied['error'] );
		}

		$after = self::read_page( $mcp, $url );
		if ( empty( $after['ok'] ) ) {
			return self::failed( $url, 'Edit applied but the page could not be re-read: ' . $after['error'] );
		}

		$errors = self::verify( $before['page'], $after['page'], $edit );
		$resolved_url = ! empty( $before['page']['canonicalUrl'] ) ? (string) $before['page']['canonicalUrl'] : $url;
		return array(
			200,
			array(
				'ok'           => $errors === array(),
				'url'          => $resolved_url,
				'postId'       => (int) $before['page']['postId'],
				'summary'      => $edit['summary'],
				'updated'      => $applied['updated'],
				'verifyErrors' => $errors,
				'error'        => $errors === array() ? null : implode( ' ', $errors ),
				'before'       => self::snapshot( $before['page'] ),
				'after'        => self::snapshot( $after['page'] ),
			),
		);
	}

	/**
	 * @return array{ok:bool,page?:array<string,mixed>,error?:string}
	 */
	private static function read_page( Neo_Pulse_App_Neo_Mcp_Client $mcp, string $url ): array {
		$code = 'return (function(){ $u = ' . self::php_string( $url ) . '; $id = url_to_postid($u); if (!$id) { $path = trim((string) parse_url($u, PHP_URL_PATH), "/"); $slug = $path !== "" ? basename($path) : ""; if ($slug !== "") { $pts = array_values(get_post_types(array("public"=>true))); $hits = get_posts(array("name"=>$slug,"post_type"=>$pts,"post_status"=>"publish","posts_per_page"=>5,"fields"=>"ids")); if (count($hits) === 1) { $id = (int) $hits[0]; } elseif (count($hits) > 1) { $best = 0; $bestScore = -1; $parts = explode("/", strtolower($path)); foreach ($hits as $hid) { $hp = trim((string) parse_url((string) get_permalink($hid), PHP_URL_PATH), "/"); $score = count(array_intersect($parts, explode("/", strtolower($hp)))); if ($score > $bestScore) { $bestScore = $score; $best = (int) $hid; } } $id = $best; } } } if (!$id) { return array("ok"=>false,"error"=>"No WordPress post matches this URL."); } $p = get_post($id); $canon = (string) get_permalink($id); $schemas = array(); $detected = array(); $collect = function($node) use (&$collect, &$detected) { if (!is_array($node)) return; if (isset($node["@type"])) { $t = $node["@type"]; if (is_string($t) && $t !== "") { $detected[$t] = true; } elseif (is_array($t)) { foreach ($t as $ti) { if (is_string($ti) && $ti !== "") $detected[$ti] = true; } } } foreach ($node as $v) { if (is_array($v)) $collect($v); } }; $scan_html = function($html) use ($collect) { if (!is_string($html) || stripos($html, "ld+json") === false) return; if (preg_match_all("#<script[^>]*application/ld\\\\+json[^>]*>(.*?)</script>#is", $html, $m)) { foreach ($m[1] as $raw) { $j = json_decode(trim($raw), true); if (is_array($j)) $collect($j); } } }; foreach (get_post_meta($id) as $key => $values) { if (strpos($key, "rank_math_schema_") === 0) { $val = maybe_unserialize($values[0]); $schemas[substr($key, 17)] = mb_substr((string) wp_json_encode($val), 0, ' . self::SCHEMA_CHARS . '); $detected[substr($key, 17)] = true; if (is_array($val)) $collect($val); } elseif (is_string($values[0]) && (stripos($values[0], "schema.org") !== false || stripos($values[0], "\"@type\"") !== false)) { $val = maybe_unserialize($values[0]); if (is_string($val)) { $j = json_decode($val, true); if (is_array($j)) $collect($j); } elseif (is_array($val)) { $collect($val); } } } $is_el = get_post_meta($id, "_elementor_edit_mode", true) === "builder"; $el_raw = $is_el ? (string) get_post_meta($id, "_elementor_data", true) : ""; $scan_html((string) $p->post_content); $scan_html($el_raw); if ($canon !== "") { $resp = wp_remote_get($canon, array("timeout"=>8,"sslverify"=>false)); if (!is_wp_error($resp) && (int) wp_remote_retrieve_response_code($resp) < 400) { $scan_html((string) wp_remote_retrieve_body($resp)); } } $el_h1 = ""; if ($is_el && $el_raw !== "") { $el = json_decode($el_raw, true); if (is_array($el)) { $find_h1 = function($nodes) use (&$find_h1) { foreach ($nodes as $n) { if (!is_array($n)) continue; if (($n["widgetType"] ?? "") === "heading" && (($n["settings"]["header_size"] ?? "h2") === "h1") && !empty($n["settings"]["title"])) { return (string) $n["settings"]["title"]; } if (!empty($n["elements"]) && is_array($n["elements"])) { $r = $find_h1($n["elements"]); if ($r !== "") return $r; } } return ""; }; $el_h1 = $find_h1($el); } } return array("ok"=>true,"page"=>array("postId"=>(int) $id,"canonicalUrl"=>$canon,"postType"=>$p->post_type,"title"=>$p->post_title,"isElementor"=>$is_el,"elementorH1"=>$el_h1,"elementorDataLength"=>strlen($el_raw),"content"=>mb_substr((string) $p->post_content, 0, ' . self::CONTENT_CHARS . '),"contentLength"=>strlen((string) $p->post_content),"rankMathTitle"=>(string) get_post_meta($id, "rank_math_title", true),"rankMathDescription"=>(string) get_post_meta($id, "rank_math_description", true),"schemaMeta"=>$schemas,"detectedSchemaTypes"=>array_values(array_keys($detected)))); })();';

		$res = $mcp->call_tool( 'neo-mcp_php', 'run', array( 'code' => $code ) );
		if ( empty( $res['ok'] ) ) {
			return array( 'ok' => false, 'error' => isset( $res['error'] ) ? (string) $res['error'] : 'Neo MCP PHP failed' );
		}
		$data = isset( $res['data'] ) && is_array( $res['data'] ) ? $res['data'] : null;
		if ( $data === null ) {
			return array( 'ok' => false, 'error' => 'Neo MCP returned no page data' );
		}
		if ( empty( $data['ok'] ) ) {
			return array( 'ok' => false, 'error' => isset( $data['error'] ) ? (string) $data['error'] : 'Page read failed' );
		}
		return array( 'ok' => true, 'page' => $data['page'] );
	}

	/**
	 * @param array<string,mixed> $page
	 * @return array<string,mixed>
	 * @throws Exception When the model reply is not a valid edit.
	 */
	private static function propose_edit( array $page, string $task ): array {
		$messages = array(
			array( 'role' => 'system', 'content' => self::system_prompt() ),
			array( 'role' => 'user', 'content' => (string) wp_json_encode( array( 'task' => $task, 'page' => $page ) ) ),
		);
		return self::validate_edit( Neo_Pulse_App_Chat_Openrouter::json_completion( $messages ) );
	}

	/**
	 * @param array<string,mixed> $json
	 * @return array<string,mixed>
	 * @throws Exception When the reply does not match the edit contract.
	 */
	private static function validate_edit( array $json ): array {
		$summary = isset( $json['summary'] ) && is_string( $json['summary'] ) ? trim( $json['summary'] ) : '';
		if ( $summary === '' ) {
			throw new Exception( 'Model reply has no summary.' );
		}

		$edit = array( 'summary' => $summary );
		foreach ( self::EDIT_FIELDS as $field ) {
			$value = $json[ $field ] ?? null;
			if ( $value !== null && ! is_string( $value ) ) {
				throw new Exception( $field . ' must be a string or null.' );
			}
			$edit[ $field ] = $value !== null && trim( $value ) !== '' ? trim( $value ) : null;
		}

		$schema = $json['schemaJsonLd'] ?? null;
		if ( $schema !== null && ( ! is_array( $schema ) || ! isset( $schema['@type'] ) || ! is_string( $schema['@type'] ) || $schema['@type'] === '' ) ) {
			throw new Exception( 'schemaJsonLd must be an object with a string @type, or null.' );
		}
		$edit['schemaJsonLd'] = $schema;

		$changes = array_filter(
			array( $edit['postTitle'], $edit['rankMathTitle'], $edit['rankMathDescription'], $edit['appendHtml'], $edit['schemaJsonLd'] ),
			function ( $value ) {
				return $value !== null;
			}
		);
		if ( array() === $changes ) {
			throw new Exception( 'Model proposed no change.' );
		}
		return $edit;
	}

	/**
	 * @param array<string,mixed> $edit
	 * @return array{ok:bool,updated?:array<int,string>,error?:string}
	 */
	private static function apply_edit( Neo_Pulse_App_Neo_Mcp_Client $mcp, int $post_id, array $edit ): array {
		$code = 'return (function(){ $id = ' . $post_id . '; $e = json_decode(' . self::php_string( (string) wp_json_encode( $edit ) ) . ', true); $updated = array(); $update = array("ID" => $id); if (!empty($e["postTitle"])) { $update["post_title"] = $e["postTitle"]; $updated[] = "postTitle"; } if (!empty($e["appendHtml"])) { $update["post_content"] = get_post_field("post_content", $id) . "\n\n" . $e["appendHtml"]; $updated[] = "appendHtml"; } if (count($update) > 1) { $r = wp_update_post(wp_slash($update), true); if (is_wp_error($r)) { return array("ok"=>false,"error"=>$r->get_error_message()); } } if (get_post_meta($id, "_elementor_edit_mode", true) === "builder") { $el_raw = (string) get_post_meta($id, "_elementor_data", true); $el = json_decode($el_raw, true); if (is_array($el)) { $el_changed = false; if (!empty($e["postTitle"])) { $set_h1 = function(&$nodes) use (&$set_h1, $e) { foreach ($nodes as &$n) { if (!is_array($n)) continue; if (($n["widgetType"] ?? "") === "heading" && (($n["settings"]["header_size"] ?? "h2") === "h1")) { $n["settings"]["title"] = $e["postTitle"]; return true; } if (!empty($n["elements"]) && is_array($n["elements"]) && $set_h1($n["elements"])) { return true; } } return false; }; if ($set_h1($el)) { $el_changed = true; $updated[] = "elementorH1"; } } if (!empty($e["appendHtml"])) { $el[] = array("id" => substr(md5(uniqid("s", true)), 0, 7), "elType" => "section", "settings" => array(), "elements" => array(array("id" => substr(md5(uniqid("c", true)), 0, 7), "elType" => "column", "settings" => array("_column_size" => 100), "elements" => array(array("id" => substr(md5(uniqid("w", true)), 0, 7), "elType" => "widget", "widgetType" => "text-editor", "settings" => array("editor" => $e["appendHtml"]), "elements" => array()))))); $el_changed = true; $updated[] = "elementorAppendHtml"; } if ($el_changed) { update_post_meta($id, "_elementor_data", wp_slash(wp_json_encode($el))); if (class_exists("\\Elementor\\Plugin") && isset(\\Elementor\\Plugin::$instance->files_manager)) { \\Elementor\\Plugin::$instance->files_manager->clear_cache(); } } } } if (!empty($e["rankMathTitle"])) { update_post_meta($id, "rank_math_title", wp_slash($e["rankMathTitle"])); $updated[] = "rankMathTitle"; } if (!empty($e["rankMathDescription"])) { update_post_meta($id, "rank_math_description", wp_slash($e["rankMathDescription"])); $updated[] = "rankMathDescription"; } if (!empty($e["schemaJsonLd"])) { $s = $e["schemaJsonLd"]; $type = (string) $s["@type"]; $s["metadata"] = array("title" => $type, "type" => "template", "isPrimary" => false); update_post_meta($id, "rank_math_schema_" . $type, wp_slash($s)); $updated[] = "schema:" . $type; } return array("ok"=>true,"updated"=>$updated); })();';

		$res = $mcp->call_tool( 'neo-mcp_php', 'run', array( 'code' => $code ) );
		if ( empty( $res['ok'] ) ) {
			return array( 'ok' => false, 'error' => isset( $res['error'] ) ? (string) $res['error'] : 'Neo MCP PHP write failed' );
		}
		$data = isset( $res['data'] ) && is_array( $res['data'] ) ? $res['data'] : null;
		if ( $data === null ) {
			return array( 'ok' => false, 'error' => 'Neo MCP returned no write result' );
		}
		if ( empty( $data['ok'] ) ) {
			return array( 'ok' => false, 'error' => isset( $data['error'] ) ? (string) $data['error'] : 'Page write failed' );
		}
		return array( 'ok' => true, 'updated' => isset( $data['updated'] ) ? $data['updated'] : array() );
	}

	/**
	 * @param array<string,mixed> $before
	 * @param array<string,mixed> $after
	 * @param array<string,mixed> $edit
	 * @return array<int,string>
	 */
	private static function verify( array $before, array $after, array $edit ): array {
		$errors = array();
		if ( $edit['postTitle'] !== null && ! self::same( $after['title'], $edit['postTitle'] ) ) {
			$errors[] = 'Post title did not save.';
		}
		if ( ! empty( $before['isElementor'] ) && $edit['postTitle'] !== null && ! empty( $before['elementorH1'] ) && ! self::same( $after['elementorH1'] ?? '', $edit['postTitle'] ) ) {
			$errors[] = 'Elementor H1 heading did not update.';
		}
		if ( $edit['rankMathTitle'] !== null && ! self::same( $after['rankMathTitle'], $edit['rankMathTitle'] ) ) {
			$errors[] = 'Rank Math title did not save.';
		}
		if ( $edit['rankMathDescription'] !== null && ! self::same( $after['rankMathDescription'], $edit['rankMathDescription'] ) ) {
			$errors[] = 'Rank Math description did not save.';
		}
		if ( $edit['appendHtml'] !== null && $after['contentLength'] <= $before['contentLength'] ) {
			$errors[] = 'Appended HTML is not in the saved content.';
		}
		if ( ! empty( $before['isElementor'] ) && $edit['appendHtml'] !== null && (int) ( $after['elementorDataLength'] ?? 0 ) <= (int) ( $before['elementorDataLength'] ?? 0 ) ) {
			$errors[] = 'Appended HTML did not save to Elementor layout.';
		}
		if ( $edit['schemaJsonLd'] !== null && ! array_key_exists( $edit['schemaJsonLd']['@type'], $after['schemaMeta'] ) ) {
			$errors[] = 'Schema did not save.';
		}
		return $errors;
	}

	/**
	 * @param array<string,mixed> $page
	 * @return array<string,mixed>
	 */
	private static function snapshot( array $page ): array {
		$types = array_values(
			array_unique(
				array_merge(
					is_array( $page['detectedSchemaTypes'] ?? null ) ? $page['detectedSchemaTypes'] : array(),
					is_array( $page['schemaMeta'] ?? null ) ? array_keys( $page['schemaMeta'] ) : array()
				)
			)
		);
		return array(
			'title'               => $page['title'],
			'rankMathTitle'       => $page['rankMathTitle'],
			'rankMathDescription' => $page['rankMathDescription'],
			'contentLength'       => $page['contentLength'],
			'schemaTypes'         => $types,
		);
	}

	private static function same( $a, $b ): bool {
		return html_entity_decode( (string) $a, ENT_QUOTES, 'UTF-8' ) === html_entity_decode( (string) $b, ENT_QUOTES, 'UTF-8' );
	}

	/** Base64 keeps user text out of PHP string escaping on the remote site. */
	private static function php_string( string $value ): string {
		return "base64_decode('" . base64_encode( $value ) . "')";
	}

	private static function failed( string $url, string $error ): array {
		return array( 200, array( 'ok' => false, 'url' => $url, 'error' => $error ) );
	}

	private static function system_prompt(): string {
		return implode(
			"\n",
			array(
				'You edit one existing WordPress page for SEO and AI search visibility.',
				'Reply with ONLY a JSON object with exactly these keys:',
				'{"summary": string, "postTitle": string|null, "rankMathTitle": string|null, "rankMathDescription": string|null, "schemaJsonLd": object|null, "appendHtml": string|null}',
				'summary is one plain sentence describing the change.',
				'Set a key to null when the task does not require changing it. Only change what the task asks for.',
				'rankMathTitle must be at most 60 characters. rankMathDescription must be at most 160 characters.',
				'postTitle is the on-page name. rankMathTitle is the search result title only. They must be different. Never copy rankMathTitle into postTitle.',
				'Do not put the business name in postTitle. The business name belongs in the page body when it is already there, not in headings.',
				'On a location or service-area page, postTitle is the place name only, for example Edmonton or St. Albert, AB. The theme builds the visible headings from that name. A keyword phrase or a pipe-separated title becomes the H1.',
				'schemaJsonLd is a complete schema.org object with a string "@type", or null. page.detectedSchemaTypes lists every live JSON-LD @type already rendered on this page (sitewide and page-level). NEVER add a schema type already in detectedSchemaTypes (especially LocalBusiness, Organization, Service, WebPage, or FAQPage) unless the task explicitly asks to fix a broken property.',
				'appendHtml is an HTML block added to the end of the page body. Never rewrite or remove existing content.',
				'Use only facts that appear in the task or the page. Never invent addresses, phone numbers, licence numbers, prices, reviews, or ratings.',
			)
		);
	}
}
