<?php
/**
 * Read-only White Label report REST API (Bearer / X-API-Key).
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Organic_Dashboard_White_Label_Read_Api {

	/**
	 * @param string $subpath Path after organic-dashboard/white-label/
	 */
	public static function dispatch_http( string $subpath, string $method ): void {
		$subpath = trim( $subpath, '/' );
		$method  = strtoupper( $method );

		$auth = self::require_read_api_key();
		if ( $auth !== null ) {
			Neo_Pulse_App_Api_Dispatcher::send_json( $auth['body'], $auth['statusCode'] );
			return;
		}

		if ( $subpath === 'v1/health' && $method === 'GET' ) {
			$result = self::health();
			Neo_Pulse_App_Api_Dispatcher::send_json( $result['body'], $result['statusCode'] );
			return;
		}

		if ( $subpath === 'v1/schema' && $method === 'GET' ) {
			$result = self::schema();
			Neo_Pulse_App_Api_Dispatcher::send_json( $result['body'], $result['statusCode'] );
			return;
		}

		if ( $subpath === 'v1/accounts' && $method === 'GET' ) {
			$result = self::accounts();
			Neo_Pulse_App_Api_Dispatcher::send_json( $result['body'], $result['statusCode'] );
			return;
		}

		if ( $subpath === 'v1/client' && $method === 'GET' ) {
			$result = self::client();
			Neo_Pulse_App_Api_Dispatcher::send_json( $result['body'], $result['statusCode'] );
			return;
		}

		Neo_Pulse_App_Api_Dispatcher::send_json(
			array(
				'ok'    => false,
				'error' => 'Not found',
				'path'  => 'organic-dashboard/white-label/' . $subpath,
			),
			404
		);
	}

	/**
	 * @return array{statusCode:int,body:array<string,mixed>}|null Null when authorized.
	 */
	public static function require_read_api_key(): ?array {
		$expected = class_exists( 'Neo_Pulse_App_Secrets' )
			? Neo_Pulse_App_Secrets::white_label_read_api_key()
			: '';
		if ( $expected === '' ) {
			return array(
				'statusCode' => 503,
				'body'       => array(
					'ok'    => false,
					'error' => 'White Label Read API key is not configured on this server.',
				),
			);
		}

		$provided = self::extract_api_key();
		if ( $provided === '' || ! hash_equals( $expected, $provided ) ) {
			return array(
				'statusCode' => 401,
				'body'       => array(
					'ok'    => false,
					'error' => 'Invalid or missing White Label Read API key.',
				),
			);
		}

		return null;
	}

	private static function extract_api_key(): string {
		$header = '';
		if ( isset( $_SERVER['HTTP_AUTHORIZATION'] ) ) {
			$header = trim( (string) wp_unslash( $_SERVER['HTTP_AUTHORIZATION'] ) );
		} elseif ( isset( $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ) ) {
			$header = trim( (string) wp_unslash( $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ) );
		}
		if ( $header !== '' && preg_match( '/^Bearer\s+(\S+)/i', $header, $m ) ) {
			return trim( (string) $m[1] );
		}
		if ( isset( $_SERVER['HTTP_X_API_KEY'] ) ) {
			return trim( (string) wp_unslash( $_SERVER['HTTP_X_API_KEY'] ) );
		}
		return '';
	}

	/**
	 * @return array{statusCode:int,body:array<string,mixed>}
	 */
	private static function health(): array {
		$dates = Neo_Pulse_App_Organic_Dashboard_White_Label::resolve_dates( null, null );
		$dir   = Neo_Pulse_App_Organic_Dashboard_White_Label::resolve_accounts_payload( $dates, false, false );
		$count = is_array( $dir['summary'] ?? null ) ? (int) ( $dir['summary']['accountCount'] ?? 0 ) : 0;

		return array(
			'statusCode' => 200,
			'body'       => array(
				'ok'                 => true,
				'service'            => 'white-label-read-api',
				'utcDate'            => gmdate( 'Y-m-d' ),
				'maxCompleteEndDate' => $dates['endDate'],
				'portfolioCount'     => $count,
				'fetchedAt'          => gmdate( 'c' ),
			),
		);
	}

	/**
	 * @return array{statusCode:int,body:array<string,mixed>}
	 */
	private static function schema(): array {
		$doc = Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::full_schema_document();
		return array(
			'statusCode' => 200,
			'body'       => array(
				'ok'      => true,
				'$schema' => $doc['$schema'],
				'title'   => $doc['title'],
				'version' => $doc['version'],
				'schemas' => $doc['schemas'],
			),
		);
	}

	/**
	 * @return array{statusCode:int,body:array<string,mixed>}
	 */
	private static function accounts(): array {
		$calendar = self::calendar_from_query();
		if ( empty( $calendar['ok'] ) ) {
			return array(
				'statusCode' => 400,
				'body'       => $calendar,
			);
		}

		$include_raw = isset( $_GET['includeMetrics'] ) ? trim( (string) wp_unslash( $_GET['includeMetrics'] ) ) : '1';
		$include     = ! in_array( strtolower( $include_raw ), array( '0', 'false', 'no' ), true );

		$dates = array(
			'startDate' => $calendar['startDate'],
			'endDate'   => $calendar['endDate'],
		);
		$meta  = array(
			'preset'        => $calendar['preset'],
			'comparePeriod' => $calendar['comparePeriod'],
		);

		$body = Neo_Pulse_App_Organic_Dashboard_White_Label::resolve_accounts_payload( $dates, $include, false, $meta );

		return array(
			'statusCode' => 200,
			'body'       => $body,
		);
	}

	/**
	 * @return array{statusCode:int,body:array<string,mixed>}
	 */
	private static function client(): array {
		$slug    = isset( $_GET['clientSlug'] ) ? trim( (string) wp_unslash( $_GET['clientSlug'] ) ) : '';
		$site_id = isset( $_GET['siteId'] ) ? trim( (string) wp_unslash( $_GET['siteId'] ) ) : '';
		$domain  = isset( $_GET['domain'] ) ? trim( (string) wp_unslash( $_GET['domain'] ) ) : '';

		$site = Neo_Pulse_App_Organic_Dashboard_White_Label::find_site_for_read_api( $slug, $site_id, $domain );
		if ( ! is_array( $site ) ) {
			return array(
				'statusCode' => 404,
				'body'       => array(
					'ok'    => false,
					'error' => 'Client not found.',
				),
			);
		}

		$calendar = self::calendar_from_query();
		if ( empty( $calendar['ok'] ) ) {
			return array(
				'statusCode' => 400,
				'body'       => $calendar,
			);
		}

		$tab_raw = isset( $_GET['tab'] ) ? trim( (string) wp_unslash( $_GET['tab'] ) ) : '';
		$tab_res = Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::resolve_tab( $tab_raw !== '' ? $tab_raw : null );
		if ( empty( $tab_res['ok'] ) ) {
			return array(
				'statusCode' => 400,
				'body'       => $tab_res,
			);
		}

		$sections_raw = isset( $_GET['sections'] ) ? trim( (string) wp_unslash( $_GET['sections'] ) ) : '';
		$sections     = self::parse_sections( $sections_raw );
		if ( $sections_raw !== '' && empty( $sections ) ) {
			return array(
				'statusCode' => 400,
				'body'       => array(
					'ok'    => false,
					'error' => 'Invalid sections. Use comma-separated: promptwatch,ndusLeads,ga4,gsc,spend.',
				),
			);
		}

		if ( $tab_raw !== '' ) {
			$sections = $tab_res['sections'];
		} elseif ( empty( $sections ) ) {
			$sections = array( 'promptwatch', 'ndusLeads', 'ga4', 'gsc' );
		}

		$dates = array(
			'startDate' => $calendar['startDate'],
			'endDate'   => $calendar['endDate'],
		);
		$meta  = array(
			'preset'        => $calendar['preset'],
			'comparePeriod' => $calendar['comparePeriod'],
		);

		$body = Neo_Pulse_App_Organic_Dashboard_White_Label::resolve_client_payload(
			$site,
			$dates,
			$sections,
			false,
			$tab_res['tab'],
			$meta
		);

		return array(
			'statusCode' => 200,
			'body'       => $body,
		);
	}

	/**
	 * @return array<string,mixed>
	 */
	private static function calendar_from_query(): array {
		$preset = isset( $_GET['preset'] ) ? trim( (string) wp_unslash( $_GET['preset'] ) ) : '';
		$start  = isset( $_GET['startDate'] ) ? trim( (string) wp_unslash( $_GET['startDate'] ) ) : '';
		$end    = isset( $_GET['endDate'] ) ? trim( (string) wp_unslash( $_GET['endDate'] ) ) : '';
		return Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::resolve_calendar(
			$preset !== '' ? $preset : null,
			$start !== '' ? $start : null,
			$end !== '' ? $end : null
		);
	}

	/**
	 * @return list<string>
	 */
	public static function parse_sections( string $raw ): array {
		if ( $raw === '' ) {
			return array();
		}
		$parts   = array_map( 'trim', explode( ',', $raw ) );
		$allowed = Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::SECTIONS;
		$out     = array();
		foreach ( $parts as $part ) {
			if ( in_array( $part, $allowed, true ) ) {
				$out[] = $part;
			}
		}
		return array_values( array_unique( $out ) );
	}
}
