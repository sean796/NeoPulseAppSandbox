<?php
/**
 * JSON-RPC client for a remote site's Neo MCP endpoint.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Neo_Mcp_Client {

	/** @var string */
	private $mcp_url;

	/** @var string */
	private $username;

	/** @var string */
	private $app_password;

	/** @var int */
	private $rpc_id = 0;

	/** @var bool */
	private $initialized = false;

	/**
	 * @param string $site_url Site origin (normalized, no trailing slash preferred).
	 * @param string $username WP username / email.
	 * @param string $app_password Application password.
	 */
	public function __construct( $site_url, $username, $app_password ) {
		$root           = untrailingslashit( (string) $site_url );
		$this->mcp_url  = $root . '/wp-json/neo-mcp/v1/mcp';
		$this->username = (string) $username;
		$this->app_password = (string) $app_password;
	}

	/**
	 * Discover all MCP tools exposed by the remote site's Neo MCP server.
	 *
	 * @return array{ok:bool,tools?:array<int,array<string,mixed>>,error?:string}
	 */
	public function list_tools() {
		$init = $this->ensure_initialized();
		if ( empty( $init['ok'] ) ) {
			return $init;
		}
		$rpc = $this->rpc( 'tools/list', new stdClass() );
		if ( empty( $rpc['ok'] ) ) {
			return $rpc;
		}
		$result = isset( $rpc['result'] ) && is_array( $rpc['result'] ) ? $rpc['result'] : array();
		$tools  = isset( $result['tools'] ) && is_array( $result['tools'] ) ? $result['tools'] : array();
		return array(
			'ok'    => true,
			'tools' => array_values( array_filter( $tools, 'is_array' ) ),
		);
	}

	/**
	 * @param string               $tool_name Tool name (e.g. neo-mcp_wp).
	 * @param string               $operation Operation name.
	 * @param array<string,mixed>  $arguments Operation arguments.
	 * @return array{ok:bool,text?:string,error?:string,data?:mixed}
	 */
	public function call_tool( $tool_name, $operation, $arguments = array() ) {
		$init = $this->ensure_initialized();
		if ( empty( $init['ok'] ) ) {
			return $init;
		}

		$payload = array();
		if ( (string) $operation !== '' ) {
			$payload['operation'] = (string) $operation;
			$payload['arguments'] = is_array( $arguments ) ? $arguments : array();
		}
		$rpc     = $this->rpc(
			'tools/call',
			array(
				'name'      => (string) $tool_name,
				'arguments' => $payload,
			)
		);
		if ( empty( $rpc['ok'] ) ) {
			return $rpc;
		}

		$result = isset( $rpc['result'] ) && is_array( $rpc['result'] ) ? $rpc['result'] : array();
		$text   = '';
		if ( isset( $result['content'] ) && is_array( $result['content'] ) ) {
			foreach ( $result['content'] as $block ) {
				if ( is_array( $block ) && isset( $block['type'] ) && $block['type'] === 'text' && isset( $block['text'] ) ) {
					$text .= (string) $block['text'];
				}
			}
		}
		if ( $text === '' && isset( $result['structuredContent'] ) ) {
			$text = wp_json_encode( $result['structuredContent'] );
		}

		$data = null;
		$trim = trim( $text );
		if ( $trim !== '' && ( $trim[0] === '{' || $trim[0] === '[' ) ) {
			$decoded = json_decode( $trim, true );
			if ( json_last_error() === JSON_ERROR_NONE ) {
				$data = $decoded;
			}
		}

		// neo-mcp_php wraps the return value: { output, return, error }.
		if ( is_array( $data ) && array_key_exists( 'return', $data ) ) {
			$data = $data['return'];
		}

		if ( ! empty( $result['isError'] ) ) {
			return array(
				'ok'    => false,
				'error' => $text !== '' ? $text : 'Neo MCP tool error',
				'text'  => $text,
				'data'  => $data,
			);
		}

		return array(
			'ok'   => true,
			'text' => $text,
			'data' => $data,
		);
	}

	/**
	 * Fetch a URL from inside the remote WordPress (same-origin sitemap scrape).
	 *
	 * @param string $url Absolute URL on the remote site.
	 * @return array{ok:bool,body?:string,error?:string}
	 */
	public function fetch_url_body( $url ) {
		$url_js = wp_json_encode( (string) $url );
		$code   = 'return (function(){ $r = wp_remote_get(' . $url_js . ', array("timeout"=>45,"redirection"=>3,"sslverify"=>true)); if (is_wp_error($r)) { return array("ok"=>false,"error"=>$r->get_error_message()); } $code = (int) wp_remote_retrieve_response_code($r); $body = (string) wp_remote_retrieve_body($r); if ($code < 200 || $code >= 300) { return array("ok"=>false,"error"=>"HTTP ".$code); } return array("ok"=>true,"body"=>$body); })();';
		$res    = $this->call_tool( 'neo-mcp_php', 'run', array( 'code' => $code ) );
		if ( empty( $res['ok'] ) ) {
			return array( 'ok' => false, 'error' => isset( $res['error'] ) ? (string) $res['error'] : 'Neo MCP PHP failed' );
		}
		$data = isset( $res['data'] ) && is_array( $res['data'] ) ? $res['data'] : null;
		if ( ! $data && isset( $res['text'] ) ) {
			$decoded = json_decode( (string) $res['text'], true );
			if ( is_array( $decoded ) ) {
				$data = $decoded;
			}
		}
		if ( ! is_array( $data ) ) {
			return array( 'ok' => false, 'error' => 'Neo MCP returned no sitemap body' );
		}
		if ( empty( $data['ok'] ) ) {
			return array( 'ok' => false, 'error' => isset( $data['error'] ) ? (string) $data['error'] : 'Sitemap fetch failed' );
		}
		return array( 'ok' => true, 'body' => isset( $data['body'] ) ? (string) $data['body'] : '' );
	}

	/**
	 * List WordPress post_date calendar days (the date shown in wp-admin) via Neo MCP PHP.
	 *
	 * @param string $post_type Post type slug.
	 * @param string $status Post status.
	 * @return array{ok:bool,dates?:array<int,string>,error?:string}
	 */
	public function list_post_dates_wp_cli( $post_type, $status ) {
		$pt    = preg_replace( '/[^a-z0-9_-]/i', '', (string) $post_type );
		$st    = preg_replace( '/[^a-z0-9_-]/i', '', (string) $status );
		$pt_js = wp_json_encode( $pt ? $pt : 'post' );
		$st_js = wp_json_encode( $st ? $st : 'future' );
		$code  = 'return (function(){ global $wpdb; return $wpdb->get_results($wpdb->prepare("SELECT ID, post_date FROM {$wpdb->posts} WHERE post_type = %s AND post_status = %s", ' . $pt_js . ', ' . $st_js . '), ARRAY_A); })();';
		$list  = $this->post_rows_php( $code );
		if ( empty( $list['ok'] ) ) {
			return $list;
		}
		$dates = array();
		foreach ( $list['rows'] as $row ) {
			$raw = isset( $row['post_date'] ) ? (string) $row['post_date'] : '';
			if ( preg_match( '/^(\d{4}-\d{2}-\d{2})/', $raw, $m ) ) {
				$dates[] = $m[1];
			}
		}
		return array( 'ok' => true, 'dates' => $dates );
	}

	/**
	 * One in-process Neo MCP PHP call: publish + future dates for posts and service-area pages.
	 *
	 * @param string $entity_pt SAP post type slug.
	 * @return array{ok:bool,dates?:array{post:array{publish:array<int,string>,future:array<int,string>},entity:array{publish:array<int,string>,future:array<int,string>}},error?:string}
	 */
	public function list_editorial_posts_wp_cli( $entity_pt ) {
		$ept    = preg_replace( '/[^a-z0-9_-]/i', '', (string) $entity_pt );
		$ept_js = wp_json_encode( $ept ? $ept : 'service-area' );
		$code   = 'return (function(){ global $wpdb; return $wpdb->get_results($wpdb->prepare("SELECT ID, post_type, post_status, post_date FROM {$wpdb->posts} WHERE post_type IN (%s, %s) AND post_status IN (%s, %s)", "post", ' . $ept_js . ', "publish", "future"), ARRAY_A); })();';
		$list   = $this->post_rows_php( $code );
		if ( empty( $list['ok'] ) ) {
			return $list;
		}
		$dates = array(
			'post'   => array( 'publish' => array(), 'future' => array() ),
			'entity' => array( 'publish' => array(), 'future' => array() ),
		);
		foreach ( $list['rows'] as $row ) {
			$type   = isset( $row['post_type'] ) ? (string) $row['post_type'] : '';
			$status = isset( $row['post_status'] ) ? (string) $row['post_status'] : '';
			$raw    = isset( $row['post_date'] ) ? (string) $row['post_date'] : '';
			if ( ! isset( $dates['post'][ $status ] ) || ! preg_match( '/^(\d{4}-\d{2}-\d{2})/', $raw, $m ) || $m[1] === '0000-00-00' ) {
				continue;
			}
			$bucket = $type === 'post' ? 'post' : 'entity';
			$dates[ $bucket ][ $status ][] = $m[1];
		}
		return array( 'ok' => true, 'dates' => $dates );
	}

	/**
	 * One in-process Neo MCP PHP call: blog posts and SAP (service-area) pages for one calendar month (YYYY-MM) with permalinks.
	 *
	 * @param string $entity_pt SAP post type slug.
	 * @param string $month_ym  Calendar month prefix YYYY-MM.
	 * @return array{ok:bool,posts?:list<array<string,mixed>>,sap?:list<array<string,mixed>>,error?:string}
	 */
	public function list_monthly_editorial_items( $entity_pt, $month_ym ) {
		if ( ! preg_match( '/^\d{4}-\d{2}$/', (string) $month_ym ) ) {
			return array( 'ok' => false, 'error' => 'Invalid month format' );
		}
		$ept      = preg_replace( '/[^a-z0-9_-]/i', '', (string) $entity_pt );
		$ept_js   = wp_json_encode( $ept ? $ept : 'service-area' );
		$like_js  = wp_json_encode( $month_ym . '%' );
		$code     = 'return (function(){ global $wpdb; $rows = $wpdb->get_results($wpdb->prepare("SELECT ID, post_type, post_status, post_date, post_title FROM {$wpdb->posts} WHERE post_type IN (%s, %s) AND post_status IN (%s, %s) AND post_date LIKE %s ORDER BY post_date DESC", "post", ' . $ept_js . ', "publish", "future", ' . $like_js . '), ARRAY_A); $out = array(); foreach ((array)$rows as $r) { $id = (int)$r["ID"]; $out[] = array("id" => $id, "type" => (string)$r["post_type"], "status" => (string)$r["post_status"], "date" => substr((string)$r["post_date"], 0, 10), "title" => html_entity_decode(wp_strip_all_tags((string)$r["post_title"]), ENT_QUOTES, "UTF-8"), "url" => (string)get_permalink($id)); } return $out; })();';
		$list     = $this->post_rows_php( $code );
		if ( empty( $list['ok'] ) ) {
			return $list;
		}
		$posts = array();
		$sap   = array();
		foreach ( $list['rows'] as $row ) {
			$item = array(
				'id'     => (int) ( $row['id'] ?? 0 ),
				'title'  => trim( (string) ( $row['title'] ?? '' ) ),
				'url'    => trim( (string) ( $row['url'] ?? '' ) ),
				'date'   => trim( (string) ( $row['date'] ?? '' ) ),
				'status' => trim( (string) ( $row['status'] ?? 'publish' ) ),
			);
			if ( $item['url'] === '' ) {
				continue;
			}
			if ( ( $row['type'] ?? '' ) === 'post' ) {
				$posts[] = $item;
			} else {
				$sap[] = $item;
			}
		}
		return array(
			'ok'    => true,
			'posts' => $posts,
			'sap'   => $sap,
		);
	}

	/**
	 * Run an in-process Neo MCP PHP query returning wp_posts rows.
	 *
	 * @param string $code PHP code returning array of row arrays.
	 * @return array{ok:bool,rows?:array<int,array<string,mixed>>,error?:string}
	 */
	private function post_rows_php( $code ) {
		$res = $this->call_tool( 'neo-mcp_php', 'run', array( 'code' => $code ) );
		if ( empty( $res['ok'] ) ) {
			return array( 'ok' => false, 'error' => isset( $res['error'] ) ? (string) $res['error'] : 'Neo MCP PHP query failed' );
		}

		$rows = null;
		if ( isset( $res['data'] ) && is_array( $res['data'] ) ) {
			$rows = $res['data'];
		} elseif ( ! empty( $res['text'] ) ) {
			$decoded = json_decode( trim( (string) $res['text'] ), true );
			if ( is_array( $decoded ) && array_key_exists( 'return', $decoded ) && is_array( $decoded['return'] ) ) {
				$rows = $decoded['return'];
			} elseif ( is_array( $decoded ) ) {
				$rows = $decoded;
			}
		}

		if ( ! is_array( $rows ) ) {
			return array( 'ok' => false, 'error' => 'Could not parse Neo MCP post list' );
		}
		return array( 'ok' => true, 'rows' => array_values( array_filter( $rows, 'is_array' ) ) );
	}

	/**
	 * Count posts via WP-CLI on the remote site (scheduled / future).
	 *
	 * @param string $post_type Post type slug.
	 * @param string $status Post status.
	 * @param string $after_iso Inclusive start ISO8601.
	 * @param string $before_iso Exclusive end ISO8601.
	 * @return array{ok:bool,count?:int,error?:string}
	 */
	public function count_posts_wp_cli( $post_type, $status, $after_iso, $before_iso ) {
		unset( $before_iso );
		$list = $this->list_post_dates_wp_cli( $post_type, $status );
		if ( empty( $list['ok'] ) ) {
			return $list;
		}
		$month = Neo_Pulse_App_Wp_Editorial_Counts::month_key_from_after( $after_iso );
		if ( $month === '' ) {
			return array( 'ok' => false, 'error' => 'Invalid after/before for scheduled count' );
		}
		return array(
			'ok'    => true,
			'count' => Neo_Pulse_App_Wp_Editorial_Counts::count_dates_in_month( $list['dates'], $month ),
		);
	}

	/**
	 * @return array{ok:bool,error?:string}
	 */
	private function ensure_initialized() {
		if ( $this->initialized ) {
			return array( 'ok' => true );
		}
		$init = $this->rpc(
			'initialize',
			array(
				'protocolVersion' => '2025-03-26',
				'capabilities'    => new stdClass(),
				'clientInfo'      => array(
					'name'    => 'neo-pulse-app-editorial-counts',
					'version' => '1.0.0',
				),
			)
		);
		if ( empty( $init['ok'] ) ) {
			return $init;
		}
		$this->notify( 'notifications/initialized', new stdClass() );
		$this->initialized = true;
		return array( 'ok' => true );
	}

	/**
	 * @param string $method RPC method.
	 * @param mixed  $params Params.
	 * @return array{ok:bool,result?:mixed,error?:string}
	 */
	private function rpc( $method, $params ) {
		++$this->rpc_id;
		$body = array(
			'jsonrpc' => '2.0',
			'id'      => $this->rpc_id,
			'method'  => (string) $method,
			'params'  => $params,
		);
		$res  = $this->http_post( $body );
		if ( empty( $res['ok'] ) ) {
			return $res;
		}
		$parsed = $this->parse_rpc_response( $res['raw'] );
		if ( isset( $parsed['error'] ) ) {
			$err = $parsed['error'];
			$msg = is_array( $err ) && isset( $err['message'] ) ? (string) $err['message'] : 'Neo MCP RPC error';
			return array( 'ok' => false, 'error' => $msg );
		}
		return array(
			'ok'     => true,
			'result' => isset( $parsed['result'] ) ? $parsed['result'] : null,
		);
	}

	/**
	 * @param string $method Notification method.
	 * @param mixed  $params Params.
	 * @return void
	 */
	private function notify( $method, $params ) {
		$body = array(
			'jsonrpc' => '2.0',
			'method'  => (string) $method,
			'params'  => $params,
		);
		$this->http_post( $body );
	}

	/**
	 * @param array<string,mixed> $body JSON body.
	 * @return array{ok:bool,raw?:string,error?:string}
	 */
	private function http_post( $body ) {
		$auth = base64_encode( $this->username . ':' . $this->app_password );
		$args = array(
			'timeout' => 60,
			'headers' => array(
				'Authorization' => 'Basic ' . $auth,
				'Content-Type'  => 'application/json',
				'Accept'        => 'application/json, text/event-stream',
			),
			'body'    => wp_json_encode( $body ),
		);
		$resp = wp_remote_post( $this->mcp_url, $args );
		if ( is_wp_error( $resp ) ) {
			return array( 'ok' => false, 'error' => $resp->get_error_message() );
		}
		$code = (int) wp_remote_retrieve_response_code( $resp );
		$raw  = (string) wp_remote_retrieve_body( $resp );
		if ( $code === 401 || $code === 403 ) {
			return array( 'ok' => false, 'error' => 'Neo MCP authentication failed. Check username and application password.' );
		}
		if ( $code < 200 || $code >= 300 ) {
			return array( 'ok' => false, 'error' => 'Neo MCP HTTP ' . $code );
		}
		return array( 'ok' => true, 'raw' => $raw );
	}

	/**
	 * @param string $raw Response body (JSON or SSE).
	 * @return array<string,mixed>
	 */
	private function parse_rpc_response( $raw ) {
		$trim = trim( (string) $raw );
		if ( $trim === '' ) {
			return array( 'error' => array( 'message' => 'Empty Neo MCP response' ) );
		}
		if ( strpos( $trim, 'data:' ) !== false ) {
			$lines = preg_split( '/\r\n|\n|\r/', $trim );
			foreach ( $lines as $line ) {
				$line = trim( (string) $line );
				if ( strpos( $line, 'data:' ) !== 0 ) {
					continue;
				}
				$json = trim( substr( $line, 5 ) );
				$decoded = json_decode( $json, true );
				if ( is_array( $decoded ) && ( isset( $decoded['result'] ) || isset( $decoded['error'] ) ) ) {
					return $decoded;
				}
			}
		}
		$decoded = json_decode( $trim, true );
		return is_array( $decoded ) ? $decoded : array( 'error' => array( 'message' => 'Invalid Neo MCP JSON' ) );
	}
}
