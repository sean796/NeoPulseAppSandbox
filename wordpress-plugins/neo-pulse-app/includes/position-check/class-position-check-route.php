<?php
/**
 * Position Check API: SERP run + per-user per-site parameter prefs.
 *
 * POST /api/position-check/serp
 * GET|POST /api/position-check/settings
 *
 * Uses Dataforseo_Client directly (not MCP router) so device/os stay customizable.
 * Resolves city GPS / location_code for "near me" (location_name alone is national junk).
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Position_Check_Route {

	private const PREFS_OPTION_PREFIX = 'neo_pulse_position_check_prefs_';

	/**
	 * @param string              $subpath Route after position-check/.
	 * @param string              $method  HTTP method.
	 * @param array<string,mixed> $body    JSON body.
	 */
	public static function dispatch_http( string $subpath, string $method, array $body ): void {
		$user = Neo_Pulse_App_Auth_Session::require_user();
		if ( ! $user ) {
			Neo_Pulse_App_Api_Dispatcher::send_json( array( 'error' => 'Unauthorized' ), 401 );
			return;
		}

		$subpath = trim( $subpath, '/' );
		$method  = strtoupper( $method );

		if ( $subpath === 'serp' && $method === 'POST' ) {
			$result = self::run_serp( $body );
			Neo_Pulse_App_Api_Dispatcher::send_json( $result['data'], $result['status'] );
			return;
		}

		if ( $subpath === 'settings' && $method === 'GET' ) {
			$site_id = isset( $_GET['siteId'] ) ? sanitize_text_field( wp_unslash( (string) $_GET['siteId'] ) ) : '';
			$result  = self::get_settings( (int) $user['id'], $site_id );
			Neo_Pulse_App_Api_Dispatcher::send_json( $result['data'], $result['status'] );
			return;
		}

		if ( $subpath === 'settings' && $method === 'POST' ) {
			$result = self::save_settings( (int) $user['id'], $body );
			Neo_Pulse_App_Api_Dispatcher::send_json( $result['data'], $result['status'] );
			return;
		}

		Neo_Pulse_App_Api_Dispatcher::send_json( array( 'error' => 'Not found' ), 404 );
	}

	/**
	 * @return array{status:int,data:array<string,mixed>}
	 */
	private static function get_settings( int $user_id, string $site_id ): array {
		$site_id = trim( $site_id );
		if ( $site_id === '' || $user_id <= 0 ) {
			return array(
				'status' => 400,
				'data'   => array( 'error' => 'siteId is required.' ),
			);
		}
		$all  = self::read_prefs( $user_id );
		$form = isset( $all[ $site_id ] ) && is_array( $all[ $site_id ] ) ? $all[ $site_id ] : null;
		return array(
			'status' => 200,
			'data'   => array(
				'siteId' => $site_id,
				'form'   => $form,
			),
		);
	}

	/**
	 * @param array<string,mixed> $body
	 * @return array{status:int,data:array<string,mixed>}
	 */
	private static function save_settings( int $user_id, array $body ): array {
		$site_id = isset( $body['siteId'] ) ? sanitize_text_field( (string) $body['siteId'] ) : '';
		$form    = isset( $body['form'] ) && is_array( $body['form'] ) ? $body['form'] : null;
		if ( $site_id === '' || $user_id <= 0 || $form === null ) {
			return array(
				'status' => 400,
				'data'   => array( 'error' => 'siteId and form are required.' ),
			);
		}
		$sanitized = self::sanitize_form( $form );
		$ok        = self::write_prefs(
			$user_id,
			static function ( array $all ) use ( $site_id, $sanitized ) {
				$all[ $site_id ] = $sanitized;
				return $all;
			}
		);
		if ( ! $ok ) {
			return array(
				'status' => 500,
				'data'   => array( 'error' => 'Failed to save position check settings.' ),
			);
		}
		return array(
			'status' => 200,
			'data'   => array(
				'siteId' => $site_id,
				'form'   => $sanitized,
			),
		);
	}

	private static function prefs_path( int $user_id ): string {
		$dir = Neo_Pulse_App_Data_Paths::subdir( 'position-check' );
		return $dir . '/prefs-' . $user_id . '.json';
	}

	/**
	 * @return array<string,array<string,mixed>>
	 */
	private static function read_prefs( int $user_id ): array {
		$path = self::prefs_path( $user_id );
		$raw  = Neo_Pulse_App_Json_File_Store::read( $path );
		if ( ! is_array( $raw ) ) {
			// One-time migrate from legacy WP option if present.
			$legacy = get_option( self::PREFS_OPTION_PREFIX . $user_id, null );
			if ( ! is_array( $legacy ) ) {
				return array();
			}
			$raw = $legacy;
		}
		$out = array();
		foreach ( $raw as $site_id => $form ) {
			if ( ! is_string( $site_id ) || $site_id === '' || ! is_array( $form ) ) {
				continue;
			}
			$out[ $site_id ] = self::sanitize_form( $form );
		}
		return $out;
	}

	/**
	 * @param callable(array<string,array<string,mixed>>):array<string,array<string,mixed>> $mutator
	 */
	private static function write_prefs( int $user_id, callable $mutator ): bool {
		$current = self::read_prefs( $user_id );
		$next    = $mutator( $current );
		if ( ! is_array( $next ) ) {
			return false;
		}
		$path = self::prefs_path( $user_id );
		$ok   = Neo_Pulse_App_Json_File_Store::write( $path, $next );
		if ( $ok ) {
			delete_option( self::PREFS_OPTION_PREFIX . $user_id );
		}
		return $ok;
	}

	/**
	 * @param array<string,mixed> $form
	 * @return array<string,mixed>
	 */
	private static function sanitize_form( array $form ): array {
		$device = isset( $form['device'] ) ? sanitize_key( (string) $form['device'] ) : 'desktop';
		$os     = isset( $form['os'] ) ? sanitize_key( (string) $form['os'] ) : 'windows';
		if ( ! in_array( $device, array( 'desktop', 'mobile' ), true ) ) {
			$device = 'desktop';
		}
		if ( ! in_array( $os, array( 'windows', 'macos', 'android', 'ios' ), true ) ) {
			$os = 'windows';
		}
		// DFS depth counts every SERP slot; floor 50 so unique organics still fill page 1.
		$depth = isset( $form['depth'] ) ? (int) $form['depth'] : 50;
		if ( $depth < 50 ) {
			$depth = 50;
		}
		if ( $depth > 100 ) {
			$depth = 100;
		}
		$paa = isset( $form['peopleAlsoAskClickDepth'] ) ? (int) $form['peopleAlsoAskClickDepth'] : 4;
		if ( $paa < 0 ) {
			$paa = 0;
		}
		if ( $paa > 4 ) {
			$paa = 4;
		}
		return array(
			'keyword'                  => sanitize_text_field( (string) ( $form['keyword'] ?? '' ) ),
			'locationCity'             => sanitize_text_field( (string) ( $form['locationCity'] ?? '' ) ),
			'locationRegion'           => sanitize_text_field( (string) ( $form['locationRegion'] ?? '' ) ),
			'locationCountry'          => sanitize_text_field( (string) ( $form['locationCountry'] ?? '' ) ),
			'locationCode'             => sanitize_text_field( (string) ( $form['locationCode'] ?? '' ) ),
			'locationCoordinate'       => sanitize_text_field( (string) ( $form['locationCoordinate'] ?? '' ) ),
			'languageCode'             => sanitize_text_field( (string) ( $form['languageCode'] ?? 'en' ) ),
			'device'                   => $device,
			'os'                       => $os,
			'depth'                    => $depth,
			'seDomain'                 => sanitize_text_field( (string) ( $form['seDomain'] ?? '' ) ),
			'searchParam'              => sanitize_text_field( (string) ( $form['searchParam'] ?? '' ) ),
			'highlightDomain'          => sanitize_text_field( (string) ( $form['highlightDomain'] ?? '' ) ),
			'loadAsyncAiOverview'      => ! empty( $form['loadAsyncAiOverview'] ),
			'peopleAlsoAskClickDepth'  => $paa,
			'includeMaps'              => ! empty( $form['includeMaps'] ),
			'groupOrganicResults'      => ! empty( $form['groupOrganicResults'] ),
		);
	}

	/**
	 * @param array<string,mixed> $body
	 * @return array{status:int,data:array<string,mixed>}
	 */
	private static function run_serp( array $body ): array {
		if ( ! class_exists( 'Neo_Pulse_App_Dataforseo_Client' ) ) {
			return array(
				'status' => 500,
				'data'   => array( 'error' => 'DataForSEO client is not loaded.' ),
			);
		}
		if ( ! Neo_Pulse_App_Dataforseo_Client::has_credentials() ) {
			return array(
				'status' => 503,
				'data'   => array( 'error' => 'DataForSEO credentials are not configured.' ),
			);
		}

		$keyword_raw = trim( (string) ( $body['keyword'] ?? '' ) );
		if ( $keyword_raw === '' ) {
			return array(
				'status' => 400,
				'data'   => array( 'error' => 'keyword is required.' ),
			);
		}

		// DFS rejects "City, Region, Country" (spaces after commas) with 40501 / empty items.
		$location_name = preg_replace( '/\s*,\s*/', ',', trim( (string) ( $body['location_name'] ?? '' ) ) ) ?? '';
		$location_name = trim( $location_name );
		$location_code = isset( $body['location_code'] ) && is_numeric( $body['location_code'] )
			? (int) $body['location_code']
			: 0;
		$location_coordinate = trim( (string) ( $body['location_coordinate'] ?? '' ) );

		// "near me" needs GPS + city pin. location_name alone returns national junk.
		if ( $location_coordinate === '' && $location_name !== '' ) {
			$location_coordinate = self::coordinate_from_location_name( $location_name );
		}
		$keyword = self::keyword_for_near_me( $keyword_raw, $location_name );
		if ( $location_code <= 0 && $location_name !== '' ) {
			$location_code = self::location_code_from_location_name( $location_name );
		}
		if ( $location_code <= 0 && $location_name !== '' && class_exists( 'Neo_Pulse_App_Dataforseo_Client' ) ) {
			$resolved_code = (int) Neo_Pulse_App_Dataforseo_Client::location_code_from_name( $location_name );
			// Prefer city codes over bare country (2124 Canada / 2840 US).
			if ( $resolved_code > 10000 ) {
				$location_code = $resolved_code;
			}
		}

		$language_code = Neo_Pulse_App_Dataforseo_Client::ensure_language_code( $body['language_code'] ?? 'en' );
		$device        = self::allow_device( (string) ( $body['device'] ?? 'desktop' ) );
		$os            = self::allow_os( (string) ( $body['os'] ?? 'windows' ), $device );
		$depth         = isset( $body['depth'] ) ? max( 50, min( 100, (int) $body['depth'] ) ) : 50;
		$se_domain     = trim( (string) ( $body['se_domain'] ?? '' ) );
		if ( $se_domain === '' && stripos( $location_name, 'Canada' ) !== false ) {
			$se_domain = 'google.ca';
		}
		$search_param  = trim( (string) ( $body['search_param'] ?? '' ) );

		// Position Check is a Google SERP replica: default AI Overview + Maps on when not explicitly false.
		$load_async_ai_overview = array_key_exists( 'load_async_ai_overview', $body )
			? ! empty( $body['load_async_ai_overview'] )
			: true;
		$people_also_ask_click_depth = isset( $body['people_also_ask_click_depth'] )
			? max( 0, min( 4, (int) $body['people_also_ask_click_depth'] ) )
			: 2;
		$group_organic_results = ! empty( $body['group_organic_results'] );
		$include_maps          = array_key_exists( 'include_maps', $body )
			? ! empty( $body['include_maps'] )
			: true;

		$task = array(
			'keyword'       => $keyword,
			'language_code' => $language_code,
			'device'        => $device,
			'os'            => $os,
			'depth'         => $depth,
		);

		// Organic: city location_name is stable with near-{City} keyword.
		// GPS + se_domain often returns 40101 Internal SE Server Error; location_code is also flaky.
		if ( $location_name !== '' ) {
			$task['location_name'] = $location_name;
		} elseif ( $location_coordinate !== '' ) {
			$task['location_coordinate'] = $location_coordinate;
		} elseif ( $location_code > 0 ) {
			$task['location_code'] = $location_code;
		} else {
			$task['location_name'] = 'United States';
		}

		if ( $se_domain !== '' ) {
			$task['se_domain'] = $se_domain;
		}
		if ( $search_param !== '' ) {
			$task['search_param'] = $search_param;
		}
		if ( $load_async_ai_overview ) {
			$task['load_async_ai_overview'] = true;
		}
		if ( $people_also_ask_click_depth > 0 ) {
			$task['people_also_ask_click_depth'] = $people_also_ask_click_depth;
		}
		if ( $group_organic_results ) {
			$task['group_organic_results'] = true;
		}

		$organic = Neo_Pulse_App_Dataforseo_Client::post(
			'serp/google/organic/live/advanced',
			array( $task ),
			array( 'timeout' => 120000 )
		);
		if ( is_wp_error( $organic ) ) {
			return array(
				'status' => 502,
				'data'   => array( 'error' => $organic->get_error_message() ),
			);
		}

		$organic_task   = is_array( $organic['tasks'][0] ?? null ) ? $organic['tasks'][0] : array();
		$task_status    = isset( $organic_task['status_code'] ) ? (int) $organic_task['status_code'] : 0;
		$organic_result = is_array( $organic_task['result'][0] ?? null ) ? $organic_task['result'][0] : array();
		$items          = isset( $organic_result['items'] ) && is_array( $organic_result['items'] )
			? $organic_result['items']
			: array();
		// 20000 Ok; 40106 partial pages still usable when items exist.
		$task_ok = ( $task_status === 20000 || $task_status === 40106 ) && count( $items ) > 0;
		if ( ! $task_ok ) {
			$message = isset( $organic_task['status_message'] ) && is_string( $organic_task['status_message'] )
				? trim( $organic_task['status_message'] )
				: '';
			if ( $message === '' ) {
				$message = count( $items ) === 0
					? 'DataForSEO returned no SERP items.'
					: 'DataForSEO organic task failed.';
			}
			return array(
				'status' => 502,
				'data'   => array( 'error' => $message ),
			);
		}

		$maps = null;
		if ( $include_maps ) {
			// DFS Maps accepts location_name, location_code, or location_coordinate (one required).
			if ( $location_coordinate === '' && $location_code <= 0 && $location_name === '' ) {
				return array(
					'status' => 400,
					'data'   => array( 'error' => 'location_name, location_code, or location_coordinate is required when include_maps is true.' ),
				);
			}
			$maps_task = array(
				'keyword'       => $keyword,
				'language_code' => $language_code,
				'device'        => $device,
				'os'            => $os,
				// Deeper than the 3-pack so photos can enrich pack titles that rank lower on Maps.
				'depth'         => max( 20, min( 40, $depth ) ),
			);
			// Same geo as organic: city name first. GPS Maps returns a different nearby set
			// (often missing pack businesses), so thumbs never merge and cards show grey numbers.
			if ( $location_name !== '' ) {
				$maps_task['location_name'] = $location_name;
			} elseif ( $location_coordinate !== '' ) {
				$maps_task['location_coordinate'] = self::organic_coordinate_to_maps( $location_coordinate );
			} elseif ( $location_code > 0 ) {
				$maps_task['location_code'] = $location_code;
			}
			$maps = Neo_Pulse_App_Dataforseo_Client::post(
				'serp/google/maps/live/advanced',
				array( $maps_task ),
				array( 'timeout' => 90000 )
			);
			// Maps failure must not wipe a good organic SERP (Places tab stays empty).
			if ( is_wp_error( $maps ) ) {
				$maps = null;
			}
		}

		return array(
			'status' => 200,
			'data'   => array(
				'ok'          => true,
				'keyword'     => $keyword_raw,
				'checkedAt'   => gmdate( 'c' ),
				'request'     => array(
					'keyword'             => $keyword,
					'location_name'       => $location_name,
					'location_code'       => $location_code > 0 ? $location_code : null,
					'location_coordinate' => $location_coordinate !== '' ? $location_coordinate : null,
					'language_code'       => $language_code,
					'device'              => $device,
					'os'                  => $os,
					'depth'               => $depth,
					'se_domain'           => $se_domain !== '' ? $se_domain : null,
					'search_param'        => $search_param !== '' ? $search_param : null,
					'include_maps'        => $include_maps,
				),
				'check_url'   => isset( $organic_result['check_url'] ) ? (string) $organic_result['check_url'] : '',
				'se_results_count' => isset( $organic_result['se_results_count'] ) ? (int) $organic_result['se_results_count'] : 0,
				'items'       => $items,
				'organicRaw'  => $organic,
				'mapsRaw'     => $maps,
			),
		);
	}

	/**
	 * Pin "near me" to the Parameters city so DFS does not return hollow national junk.
	 * Example: blinds near me + Edmonton → blinds near Edmonton.
	 */
	private static function keyword_for_near_me( string $keyword, string $location_name ): string {
		$kw = trim( preg_replace( '/\s+/', ' ', $keyword ) ?? $keyword );
		if ( $kw === '' || ! preg_match( '/\bnear\s+me\b/i', $kw ) ) {
			return $kw;
		}
		$parts = array_values( array_filter( array_map( 'trim', explode( ',', $location_name ) ) ) );
		$city  = (string) ( $parts[0] ?? '' );
		if ( $city === '' ) {
			return $kw;
		}
		if ( preg_match( '/\b' . preg_quote( $city, '/' ) . '\b/i', $kw ) ) {
			return $kw;
		}
		return (string) preg_replace( '/\bnear\s+me\b/i', 'near ' . $city, $kw, 1 );
	}

	/**
	 * Organic GPS is lat,lng,radius_m. Maps wants lat,lng,zoom (e.g. 14z).
	 */
	private static function organic_coordinate_to_maps( string $coordinate ): string {
		$parts = array_map( 'trim', explode( ',', $coordinate ) );
		if ( count( $parts ) < 2 ) {
			return $coordinate;
		}
		$lat = $parts[0];
		$lng = $parts[1];
		$third = $parts[2] ?? '';
		if ( $third !== '' && preg_match( '/z$/i', $third ) ) {
			return $lat . ',' . $lng . ',' . $third;
		}
		return $lat . ',' . $lng . ',14z';
	}

	/**
	 * DFS city location_code. Keep in sync with TS location-geo.ts.
	 */
	private static function location_code_from_location_name( string $location_name ): int {
		$parts = array_values( array_filter( array_map( 'trim', explode( ',', $location_name ) ) ) );
		$city  = strtolower( (string) ( $parts[0] ?? '' ) );
		$map   = array(
			'calgary'       => 1001801,
			'edmonton'      => 1001808,
			'toronto'       => 1002451,
			'vancouver'     => 1001970,
			'montreal'      => 1002604,
			'ottawa'        => 1002376,
			'winnipeg'      => 1002045,
			'red deer'      => 1001837,
			'sherwood park' => 1001841,
			'winkler'       => 1002044,
		);
		return isset( $map[ $city ] ) ? (int) $map[ $city ] : 0;
	}

	/**
	 * City downtown GPS for "near me" (lat,lng,radius_m). Keep in sync with TS location-geo.ts.
	 *
	 * @return string Empty when unknown.
	 */
	private static function coordinate_from_location_name( string $location_name ): string {
		$parts = array_values( array_filter( array_map( 'trim', explode( ',', $location_name ) ) ) );
		$city  = strtolower( (string) ( $parts[0] ?? '' ) );
		$map   = array(
			'calgary'       => '51.0447,-114.0719,5000',
			'edmonton'      => '53.5461,-113.4938,5000',
			'toronto'       => '43.6532,-79.3832,5000',
			'vancouver'     => '49.2827,-123.1207,5000',
			'montreal'      => '45.5017,-73.5673,5000',
			'ottawa'        => '45.4215,-75.6972,5000',
			'winnipeg'      => '49.8951,-97.1384,5000',
			'red deer'      => '52.2681,-113.8112,5000',
			'sherwood park' => '53.5412,-113.2958,5000',
			'winkler'       => '49.1817,-97.9410,5000',
		);
		return isset( $map[ $city ] ) ? $map[ $city ] : '';
	}

	private static function allow_device( string $device ): string {
		$d = strtolower( trim( $device ) );
		return in_array( $d, array( 'desktop', 'mobile' ), true ) ? $d : 'desktop';
	}

	private static function allow_os( string $os, string $device ): string {
		$o = strtolower( trim( $os ) );
		$desktop = array( 'windows', 'macos' );
		$mobile  = array( 'android', 'ios' );
		if ( $device === 'mobile' ) {
			return in_array( $o, $mobile, true ) ? $o : 'android';
		}
		return in_array( $o, $desktop, true ) ? $o : 'windows';
	}
}
