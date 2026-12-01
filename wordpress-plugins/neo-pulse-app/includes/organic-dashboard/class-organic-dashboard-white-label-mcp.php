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
	private const SERVER_VERSION   = '1.1.0';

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
		return array(
			array(
				'name'         => 'list_accounts',
				'description'  => 'List all White Label portfolio accounts with optional overview metrics.',
				'inputSchema'  => Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::tool_input_schema( 'list_accounts' ),
				'outputSchema' => Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::tool_output_schema( 'list_accounts' ),
			),
			array(
				'name'         => 'get_client_report',
				'description'  => 'Full White Label client report (PromptWatch, NDUS leads, GA4 organic, GSC, OpenRouter spend). Use tab=ai|seo|spend|all to mirror the portal tabs.',
				'inputSchema'  => Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::tool_input_schema( 'get_client_report' ),
				'outputSchema' => Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::tool_output_schema( 'get_client_report' ),
			),
			array(
				'name'         => 'get_client_ai_tab',
				'description'  => 'AI tab: PromptWatch visibility, share of voice, sentiment, cited URLs, and tracked prompts.',
				'inputSchema'  => Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::tool_input_schema( 'get_client_ai_tab' ),
				'outputSchema' => Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::tool_output_schema( 'get_client_ai_tab' ),
			),
			array(
				'name'         => 'get_client_seo_tab',
				'description'  => 'SEO tab: organic/GBP leads, GA4 organic traffic (with monthly rollups), and Search Console.',
				'inputSchema'  => Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::tool_input_schema( 'get_client_seo_tab' ),
				'outputSchema' => Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::tool_output_schema( 'get_client_seo_tab' ),
			),
			array(
				'name'         => 'get_client_spend_tab',
				'description'  => 'Spend tab: OpenRouter credit usage for this client site key (UTC day, week, month, lifetime).',
				'inputSchema'  => Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::tool_input_schema( 'get_client_spend_tab' ),
				'outputSchema' => Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::tool_output_schema( 'get_client_spend_tab' ),
			),
			array(
				'name'         => 'get_client_ai_visibility',
				'description'  => 'PromptWatch AI visibility block for one client (alias of AI tab section).',
				'inputSchema'  => Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::tool_input_schema( 'get_client_ai_visibility' ),
				'outputSchema' => Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::tool_output_schema( 'get_client_ai_visibility' ),
			),
			array(
				'name'         => 'get_client_leads',
				'description'  => 'Organic and GBP leads (NDUS) for one client.',
				'inputSchema'  => Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::tool_input_schema( 'get_client_leads' ),
				'outputSchema' => Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::tool_output_schema( 'get_client_leads' ),
			),
			array(
				'name'         => 'get_client_ga4_organic',
				'description'  => 'GA4 Organic Search traffic acquisition for one client.',
				'inputSchema'  => Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::tool_input_schema( 'get_client_ga4_organic' ),
				'outputSchema' => Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::tool_output_schema( 'get_client_ga4_organic' ),
			),
			array(
				'name'         => 'get_client_gsc',
				'description'  => 'Google Search Console performance for one client.',
				'inputSchema'  => Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::tool_input_schema( 'get_client_gsc' ),
				'outputSchema' => Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::tool_output_schema( 'get_client_gsc' ),
			),
			array(
				'name'         => 'get_report_schema',
				'description'  => 'JSON Schema (Draft 2020-12) for calendar inputs and AI/SEO/full report outputs.',
				'inputSchema'  => Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::tool_input_schema( 'get_report_schema' ),
				'outputSchema' => Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::tool_output_schema( 'get_report_schema' ),
			),
		);
	}

	/**
	 * @param array<string,mixed> $params
	 * @return array{content:list<array{type:string,text:string}>,structuredContent?:array<string,mixed>,isError?:bool}
	 */
	private static function call_tool( array $params ): array {
		$name      = isset( $params['name'] ) ? trim( (string) $params['name'] ) : '';
		$arguments = is_array( $params['arguments'] ?? null ) ? $params['arguments'] : array();

		switch ( $name ) {
			case 'list_accounts':
				$data = self::tool_list_accounts( $arguments );
				break;
			case 'get_client_report':
				$data = self::tool_client_sections( $arguments, array( 'promptwatch', 'ndusLeads', 'ga4', 'gsc' ), null );
				break;
			case 'get_client_ai_tab':
				$data = self::tool_client_sections( $arguments, array( 'promptwatch' ), 'ai' );
				break;
			case 'get_client_seo_tab':
				$data = self::tool_client_sections( $arguments, array( 'ndusLeads', 'ga4', 'gsc' ), 'seo' );
				break;
			case 'get_client_spend_tab':
				$data = self::tool_client_sections( $arguments, array( 'spend' ), 'spend' );
				break;
			case 'get_client_ai_visibility':
				$data = self::tool_client_sections( $arguments, array( 'promptwatch' ), 'ai' );
				break;
			case 'get_client_leads':
				$data = self::tool_client_sections( $arguments, array( 'ndusLeads' ), 'seo' );
				break;
			case 'get_client_ga4_organic':
				$data = self::tool_client_sections( $arguments, array( 'ga4' ), 'seo' );
				break;
			case 'get_client_gsc':
				$data = self::tool_client_sections( $arguments, array( 'gsc' ), 'seo' );
				break;
			case 'get_report_schema':
				$data = array(
					'ok'      => true,
					'schemas' => Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::full_schema_document()['schemas'],
				);
				break;
			default:
				$data = array(
					'ok'    => false,
					'error' => 'Unknown tool: ' . $name,
				);
		}

		$is_error = empty( $data['ok'] );
		return array(
			'content'           => array(
				array(
					'type' => 'text',
					'text' => wp_json_encode( $data, JSON_UNESCAPED_SLASHES ),
				),
			),
			'structuredContent' => $data,
			'isError'           => $is_error,
		);
	}

	/**
	 * @param array<string,mixed> $args
	 * @return array<string,mixed>
	 */
	private static function tool_list_accounts( array $args ): array {
		$calendar = self::parse_calendar_args( $args );
		if ( empty( $calendar['ok'] ) ) {
			return $calendar;
		}

		$include = true;
		if ( array_key_exists( 'includeMetrics', $args ) ) {
			$raw = $args['includeMetrics'];
			if ( is_bool( $raw ) ) {
				$include = $raw;
			} else {
				$include = ! in_array( strtolower( trim( (string) $raw ) ), array( '0', 'false', 'no' ), true );
			}
		}

		$dates = array(
			'startDate' => $calendar['startDate'],
			'endDate'   => $calendar['endDate'],
		);
		$meta  = array(
			'preset'        => $calendar['preset'],
			'comparePeriod' => $calendar['comparePeriod'],
		);

		return Neo_Pulse_App_Organic_Dashboard_White_Label::resolve_accounts_payload( $dates, $include, false, $meta );
	}

	/**
	 * @param array<string,mixed> $args
	 * @param list<string>        $default_sections
	 * @param string|null         $forced_tab
	 * @return array<string,mixed>
	 */
	private static function tool_client_sections( array $args, array $default_sections, ?string $forced_tab ): array {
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

		$calendar = self::parse_calendar_args( $args );
		if ( empty( $calendar['ok'] ) ) {
			return $calendar;
		}

		$tab = $forced_tab;
		if ( $tab === null ) {
			$tab_arg = isset( $args['tab'] ) ? trim( (string) $args['tab'] ) : '';
			$tab_res = Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::resolve_tab( $tab_arg !== '' ? $tab_arg : null );
			if ( empty( $tab_res['ok'] ) ) {
				return $tab_res;
			}
			$tab      = $tab_res['tab'];
			$sections = $tab_arg !== '' ? $tab_res['sections'] : $default_sections;
		} else {
			$sections = $default_sections;
		}

		if ( $forced_tab === null && isset( $args['sections'] ) && is_array( $args['sections'] ) && ( ! isset( $args['tab'] ) || trim( (string) $args['tab'] ) === '' ) ) {
			$parsed = array();
			foreach ( $args['sections'] as $section ) {
				$key = trim( (string) $section );
				if ( in_array( $key, Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::SECTIONS, true ) ) {
					$parsed[] = $key;
				}
			}
			if ( ! empty( $parsed ) ) {
				$sections = array_values( array_unique( $parsed ) );
			} elseif ( isset( $args['sections'] ) && is_array( $args['sections'] ) && count( $args['sections'] ) > 0 ) {
				return array(
					'ok'    => false,
					'error' => 'Invalid sections. Use promptwatch, ndusLeads, ga4, gsc.',
				);
			}
		}

		$dates = array(
			'startDate' => $calendar['startDate'],
			'endDate'   => $calendar['endDate'],
		);
		$meta  = array(
			'preset'        => $calendar['preset'],
			'comparePeriod' => $calendar['comparePeriod'],
		);

		return Neo_Pulse_App_Organic_Dashboard_White_Label::resolve_client_payload( $site, $dates, $sections, false, (string) $tab, $meta );
	}

	/**
	 * @param array<string,mixed> $args
	 * @return array<string,mixed>
	 */
	private static function parse_calendar_args( array $args ): array {
		$preset = isset( $args['preset'] ) ? trim( (string) $args['preset'] ) : '';
		$start  = isset( $args['startDate'] ) ? trim( (string) $args['startDate'] ) : '';
		$end    = isset( $args['endDate'] ) ? trim( (string) $args['endDate'] ) : '';
		return Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::resolve_calendar(
			$preset !== '' ? $preset : null,
			$start !== '' ? $start : null,
			$end !== '' ? $end : null
		);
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
