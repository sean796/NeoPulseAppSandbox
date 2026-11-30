<?php
/**
 * Streamable HTTP MCP server for White Label report read tools.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Organic_Dashboard_White_Label_Mcp {

	private const PROTOCOL_VERSION = '2024-11-05';
	private const SERVER_NAME      = 'neo-pulse-white-label';
	private const SERVER_VERSION   = '1.0.0';

	public static function dispatch_http( string $method, array $body ): void {
		$auth = Neo_Pulse_App_Organic_Dashboard_White_Label_Read_Api::require_read_api_key();
		if ( $auth !== null ) {
			Neo_Pulse_App_Api_Dispatcher::send_json( $auth['body'], $auth['statusCode'] );
			return;
		}

		$method = strtoupper( $method );
		if ( $method !== 'POST' ) {
			header( 'Allow: POST' );
			Neo_Pulse_App_Api_Dispatcher::send_json(
				array(
					'ok'    => false,
					'error' => 'Method not allowed. Use POST for MCP JSON-RPC.',
				),
				405
			);
			return;
		}

		// JSON-RPC notifications have no id and expect no response body.
		if ( isset( $body['method'] ) && is_string( $body['method'] ) && str_starts_with( $body['method'], 'notifications/' ) ) {
			status_header( 202 );
			header( 'Content-Type: application/json; charset=utf-8' );
			echo '{}';
			return;
		}

		$response = self::handle_rpc( $body );
		Neo_Pulse_App_Api_Dispatcher::send_json( $response, 200 );
	}

	/**
	 * @param array<string,mixed> $rpc
	 * @return array<string,mixed>
	 */
	private static function handle_rpc( array $rpc ): array {
		$id     = array_key_exists( 'id', $rpc ) ? $rpc['id'] : null;
		$method = isset( $rpc['method'] ) ? trim( (string) $rpc['method'] ) : '';
		$params = is_array( $rpc['params'] ?? null ) ? $rpc['params'] : array();

		if ( $method === '' ) {
			return self::error_result( $id, -32600, 'Invalid Request: missing method.' );
		}

		try {
			switch ( $method ) {
				case 'initialize':
					return self::ok_result(
						$id,
						array(
							'protocolVersion' => self::PROTOCOL_VERSION,
							'capabilities'    => array(
								'tools' => new stdClass(),
							),
							'serverInfo'      => array(
								'name'    => self::SERVER_NAME,
								'version' => self::SERVER_VERSION,
							),
						)
					);
				case 'ping':
					return self::ok_result( $id, new stdClass() );
				case 'tools/list':
					return self::ok_result( $id, array( 'tools' => self::tool_definitions() ) );
				case 'tools/call':
					return self::ok_result( $id, self::call_tool( $params ) );
				default:
					return self::error_result( $id, -32601, 'Method not found: ' . $method );
			}
		} catch ( Throwable $e ) {
			return self::error_result( $id, -32000, $e->getMessage() );
		}
	}

	/**
	 * @return list<array<string,mixed>>
	 */
	private static function tool_definitions(): array {
		$client_props = array(
			'clientSlug' => array(
				'type'        => 'string',
				'description' => 'Client slug (e.g. blind-magic, blinds-west).',
			),
			'siteId'     => array(
				'type'        => 'string',
				'description' => 'Integrations site UUID (optional alternative to clientSlug).',
			),
			'domain'     => array(
				'type'        => 'string',
				'description' => 'Site domain host (optional alternative to clientSlug).',
			),
			'startDate'  => array(
				'type'        => 'string',
				'description' => 'Inclusive start date YYYY-MM-DD (UTC). Defaults to endDate minus 6 days.',
			),
			'endDate'    => array(
				'type'        => 'string',
				'description' => 'Inclusive end date YYYY-MM-DD (UTC). Clamped to yesterday UTC.',
			),
		);

		return array(
			array(
				'name'        => 'list_accounts',
				'description' => 'List all White Label portfolio accounts with optional overview metrics.',
				'inputSchema' => array(
					'type'       => 'object',
					'properties' => array(
						'startDate'      => $client_props['startDate'],
						'endDate'        => $client_props['endDate'],
						'includeMetrics' => array(
							'type'        => 'boolean',
							'description' => 'When false, return directory only (fast). Default true.',
						),
					),
				),
			),
			array(
				'name'        => 'get_client_report',
				'description' => 'Full White Label client report (PromptWatch, NDUS leads, GA4 organic, GSC).',
				'inputSchema' => array(
					'type'       => 'object',
					'properties' => array_merge(
						$client_props,
						array(
							'sections' => array(
								'type'        => 'array',
								'items'       => array( 'type' => 'string' ),
								'description' => 'Optional subset: promptwatch, ndusLeads, ga4, gsc.',
							),
						)
					),
				),
			),
			array(
				'name'        => 'get_client_ai_visibility',
				'description' => 'PromptWatch AI visibility block for one client.',
				'inputSchema' => array(
					'type'       => 'object',
					'properties' => $client_props,
				),
			),
			array(
				'name'        => 'get_client_leads',
				'description' => 'Organic and GBP leads (NDUS) for one client.',
				'inputSchema' => array(
					'type'       => 'object',
					'properties' => $client_props,
				),
			),
			array(
				'name'        => 'get_client_ga4_organic',
				'description' => 'GA4 Organic Search traffic acquisition for one client.',
				'inputSchema' => array(
					'type'       => 'object',
					'properties' => $client_props,
				),
			),
			array(
				'name'        => 'get_client_gsc',
				'description' => 'Google Search Console performance for one client.',
				'inputSchema' => array(
					'type'       => 'object',
					'properties' => $client_props,
				),
			),
		);
	}

	/**
	 * @param array<string,mixed> $params
	 * @return array{content:list<array{type:string,text:string}>,isError?:bool}
	 */
	private static function call_tool( array $params ): array {
		$name      = isset( $params['name'] ) ? trim( (string) $params['name'] ) : '';
		$arguments = is_array( $params['arguments'] ?? null ) ? $params['arguments'] : array();

		switch ( $name ) {
			case 'list_accounts':
				$data = self::tool_list_accounts( $arguments );
				break;
			case 'get_client_report':
				$data = self::tool_client_sections( $arguments, array( 'promptwatch', 'ndusLeads', 'ga4', 'gsc' ) );
				break;
			case 'get_client_ai_visibility':
				$data = self::tool_client_sections( $arguments, array( 'promptwatch' ) );
				break;
			case 'get_client_leads':
				$data = self::tool_client_sections( $arguments, array( 'ndusLeads' ) );
				break;
			case 'get_client_ga4_organic':
				$data = self::tool_client_sections( $arguments, array( 'ga4' ) );
				break;
			case 'get_client_gsc':
				$data = self::tool_client_sections( $arguments, array( 'gsc' ) );
				break;
			default:
				return array(
					'content' => array(
						array(
							'type' => 'text',
							'text' => wp_json_encode(
								array(
									'ok'    => false,
									'error' => 'Unknown tool: ' . $name,
								),
								JSON_UNESCAPED_SLASHES
							),
						),
					),
					'isError' => true,
				);
		}

		$is_error = empty( $data['ok'] );
		return array(
			'content' => array(
				array(
					'type' => 'text',
					'text' => wp_json_encode( $data, JSON_UNESCAPED_SLASHES ),
				),
			),
			'isError' => $is_error,
		);
	}

	/**
	 * @param array<string,mixed> $args
	 * @return array<string,mixed>
	 */
	private static function tool_list_accounts( array $args ): array {
		$start = isset( $args['startDate'] ) ? trim( (string) $args['startDate'] ) : '';
		$end   = isset( $args['endDate'] ) ? trim( (string) $args['endDate'] ) : '';
		$dates = Neo_Pulse_App_Organic_Dashboard_White_Label::resolve_dates( $start, $end );

		$include = true;
		if ( array_key_exists( 'includeMetrics', $args ) ) {
			$raw = $args['includeMetrics'];
			if ( is_bool( $raw ) ) {
				$include = $raw;
			} else {
				$include = ! in_array( strtolower( trim( (string) $raw ) ), array( '0', 'false', 'no' ), true );
			}
		}

		return Neo_Pulse_App_Organic_Dashboard_White_Label::resolve_accounts_payload( $dates, $include, false );
	}

	/**
	 * @param array<string,mixed> $args
	 * @param list<string>        $default_sections
	 * @return array<string,mixed>
	 */
	private static function tool_client_sections( array $args, array $default_sections ): array {
		$slug    = isset( $args['clientSlug'] ) ? trim( (string) $args['clientSlug'] ) : '';
		$site_id = isset( $args['siteId'] ) ? trim( (string) $args['siteId'] ) : '';
		$domain  = isset( $args['domain'] ) ? trim( (string) $args['domain'] ) : '';

		$site = Neo_Pulse_App_Organic_Dashboard_White_Label::find_site_for_read_api( $slug, $site_id, $domain );
		if ( ! is_array( $site ) ) {
			return array(
				'ok'    => false,
				'error' => 'Client not found.',
			);
		}

		$start = isset( $args['startDate'] ) ? trim( (string) $args['startDate'] ) : '';
		$end   = isset( $args['endDate'] ) ? trim( (string) $args['endDate'] ) : '';
		$dates = Neo_Pulse_App_Organic_Dashboard_White_Label::resolve_dates( $start, $end );

		$sections = $default_sections;
		if ( isset( $args['sections'] ) && is_array( $args['sections'] ) ) {
			$parsed = array();
			foreach ( $args['sections'] as $section ) {
				$key = trim( (string) $section );
				if ( in_array( $key, array( 'promptwatch', 'ndusLeads', 'ga4', 'gsc' ), true ) ) {
					$parsed[] = $key;
				}
			}
			if ( ! empty( $parsed ) ) {
				$sections = array_values( array_unique( $parsed ) );
			}
		}

		return Neo_Pulse_App_Organic_Dashboard_White_Label::resolve_client_payload( $site, $dates, $sections, false );
	}

	/**
	 * @param mixed                $id
	 * @param array<string,mixed>|object $result
	 * @return array<string,mixed>
	 */
	private static function ok_result( $id, $result ): array {
		return array(
			'jsonrpc' => '2.0',
			'id'      => $id,
			'result'  => $result,
		);
	}

	/**
	 * @param mixed $id
	 * @return array<string,mixed>
	 */
	private static function error_result( $id, int $code, string $message ): array {
		return array(
			'jsonrpc' => '2.0',
			'id'      => $id,
			'error'   => array(
				'code'    => $code,
				'message' => $message,
			),
		);
	}
}
