<?php
/**
 * Live White Label AISEO report: signed share tokens + token-gated live fetches.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Organic_Dashboard_White_Label {

	private const AGENCY_SUBJECT         = 'agency-overview';
	private const OVERVIEW_SHARE_SUBJECT = 'reporting-overview';
	private const OVERVIEW_BRIEF_OPTION  = 'neo_pulse_reporting_overview_brief_snapshot';

	/**
	 * Issue a public share link for the Reporting Overview report and persist the latest brief snapshot.
	 *
	 * @param array<string,mixed> $body
	 * @return array{statusCode:int,body:array<string,mixed>}
	 */
	public static function issue_overview_share( array $body ): array {
		$user = class_exists( 'Neo_Pulse_App_Auth_Session' ) ? Neo_Pulse_App_Auth_Session::require_user() : null;
		if ( ! is_array( $user ) || empty( $user['id'] ) ) {
			return array(
				'statusCode' => 401,
				'body'       => array(
					'ok'    => false,
					'error' => 'Sign in to create a Reporting Overview share link.',
				),
			);
		}

		self::save_overview_brief_snapshot( $body );

		$token     = self::sign_token( self::OVERVIEW_SHARE_SUBJECT );
		$origin    = self::share_public_origin();
		$share_url = $origin . '/reporting-overview?wlk=' . rawurlencode( $token );

		return array(
			'statusCode' => 200,
			'body'       => array(
				'ok'       => true,
				'shareUrl' => $share_url,
				'token'    => $token,
			),
		);
	}

	/**
	 * Persist the Reporting Overview brief snapshot without issuing a share link.
	 *
	 * @param array<string,mixed> $body
	 * @return array{statusCode:int,body:array<string,mixed>}
	 */
	public static function persist_overview_brief( array $body ): array {
		$user = class_exists( 'Neo_Pulse_App_Auth_Session' ) ? Neo_Pulse_App_Auth_Session::require_user() : null;
		if ( ! is_array( $user ) || empty( $user['id'] ) ) {
			return array(
				'statusCode' => 401,
				'body'       => array(
					'ok'    => false,
					'error' => 'Sign in to save the Reporting Overview brief.',
				),
			);
		}
		if ( empty( $body['brief'] ) || ! is_array( $body['brief'] ) ) {
			return array(
				'statusCode' => 400,
				'body'       => array(
					'ok'    => false,
					'error' => 'brief is required.',
				),
			);
		}
		self::save_overview_brief_snapshot( $body );
		return array(
			'statusCode' => 200,
			'body'       => array( 'ok' => true ),
		);
	}

	/**
	 * @return array<string,mixed>|null
	 */
	public static function read_overview_brief_snapshot(): ?array {
		$snapshot = get_option( self::OVERVIEW_BRIEF_OPTION, null );
		if ( ! is_array( $snapshot ) || ! isset( $snapshot['brief'] ) || ! is_array( $snapshot['brief'] ) ) {
			return null;
		}
		return $snapshot;
	}

	/**
	 * @param array<string,mixed> $body
	 */
	private static function save_overview_brief_snapshot( array $body ): void {
		if ( empty( $body['brief'] ) || ! is_array( $body['brief'] ) ) {
			return;
		}
		$snapshot = array(
			'brief'       => $body['brief'],
			'generatedAt' => isset( $body['generatedAt'] ) ? sanitize_text_field( (string) $body['generatedAt'] ) : gmdate( 'c' ),
			'fingerprint' => isset( $body['fingerprint'] ) ? sanitize_text_field( (string) $body['fingerprint'] ) : '',
		);
		if ( isset( $body['plansByKey'] ) && is_array( $body['plansByKey'] ) ) {
			$snapshot['plansByKey'] = $body['plansByKey'];
		}
		if ( isset( $body['taskStatusByTitle'] ) && is_array( $body['taskStatusByTitle'] ) ) {
			$snapshot['taskStatusByTitle'] = $body['taskStatusByTitle'];
		}
		update_option( self::OVERVIEW_BRIEF_OPTION, $snapshot, false );
	}

	/**
	 * Fetch the full Reporting Overview share bundle (metrics + brief + Google News + Pulse Changelog).
	 * Accessible with a signed overview share token OR an authenticated Pulse session.
	 *
	 * @return array{statusCode:int,body:array<string,mixed>}
	 */
	public static function verify_overview_share_access( string $token ): bool {
		if ( $token !== '' && self::verify_token( $token, self::OVERVIEW_SHARE_SUBJECT ) ) {
			return true;
		}
		return class_exists( 'Neo_Pulse_App_Auth_Session' ) && Neo_Pulse_App_Auth_Session::require_user() !== null;
	}

	/**
	 * Public tasks list for one client site (local DB + tasks repo).
	 *
	 * @param string $site_id Site ID.
	 * @return array<int,array<string,mixed>>
	 */
	public static function tasks_for_site_public( string $site_id ): array {
		return self::public_tasks_for_site( $site_id, array(), null );
	}

	public static function fetch_overview_share(): array {
		$token      = self::request_token();
		$token_ok   = self::verify_token( $token, self::OVERVIEW_SHARE_SUBJECT );
		$session_ok = ! $token_ok && class_exists( 'Neo_Pulse_App_Auth_Session' ) && Neo_Pulse_App_Auth_Session::require_user() !== null;

		if ( ! $token_ok && ! $session_ok ) {
			return array(
				'statusCode' => 401,
				'body'       => array(
					'ok'    => false,
					'error' => 'Invalid or missing Reporting Overview share link.',
				),
			);
		}

		$metrics_res = Neo_Pulse_App_Organic_Dashboard_White_Label_Summary::fetch();
		$metrics     = ( $metrics_res['statusCode'] ?? 500 ) === 200 ? $metrics_res['body'] : null;

		$brief_snapshot = get_option( self::OVERVIEW_BRIEF_OPTION, null );
		if ( ! is_array( $brief_snapshot ) || ! isset( $brief_snapshot['brief'] ) || ! is_array( $brief_snapshot['brief'] ) ) {
			$brief_snapshot = null;
		}

		$google_seo = null;
		if ( class_exists( 'Neo_Pulse_App_Google_Seo_Updates_Runner' ) ) {
			$raw_state  = Neo_Pulse_App_Google_Seo_Updates_Runner::load_state();
			$google_seo = Neo_Pulse_App_Google_Seo_Updates_Runner::public_state( $raw_state );
		}

		$changelog_entries = array();
		if ( class_exists( 'Neo_Pulse_App_Changelog_Route_Handlers' ) ) {
			$cl = Neo_Pulse_App_Changelog_Route_Handlers::payload();
			if ( isset( $cl['entries'] ) && is_array( $cl['entries'] ) ) {
				$changelog_entries = $cl['entries'];
			}
		}

		$site_share_urls           = array();
		$monthly_editorial_by_site = array();
		$month_ym                  = is_array( $metrics ) && ! empty( $metrics['endDate'] )
			? substr( (string) $metrics['endDate'], 0, 7 )
			: gmdate( 'Y-m' );
		if ( is_array( $metrics ) && isset( $metrics['clients'] ) && is_array( $metrics['clients'] ) ) {
			$origin   = self::share_public_origin();
			$ads_base = self::ads_base_url();
			foreach ( $metrics['clients'] as $client_row ) {
				if ( ! is_array( $client_row ) || ! isset( $client_row['site'] ) || ! is_array( $client_row['site'] ) ) {
					continue;
				}
				$sid  = trim( (string) ( $client_row['site']['id'] ?? '' ) );
				$site = $sid !== '' ? self::find_site_by_id( $sid ) : null;
				if ( ! is_array( $site ) ) {
					continue;
				}
				$slug      = self::client_slug_from_site( $site );
				$site_tok  = self::sign_token( $sid );
				$share_url = $origin . '/client/' . rawurlencode( $slug ) . '?wlk=' . rawurlencode( $site_tok );
				if ( $ads_base !== '' ) {
					$share_url .= '&adsUrl=' . rawurlencode( rtrim( $ads_base, '/' ) . '/' . rawurlencode( $slug ) );
				}
				$site_share_urls[ $sid ] = $share_url;
				$ed                      = self::monthly_editorial_for_site( $site, $month_ym );
				if ( $ed !== null ) {
					$monthly_editorial_by_site[ $sid ] = $ed;
				}
			}
		}

		$task_status_by_title  = array();
		$task_doc_url_by_title = array();
		global $wpdb;
		if ( isset( $wpdb ) && $wpdb instanceof wpdb ) {
			$tasks_table = $wpdb->prefix . 'neo_pulse_team_tasks';
			$task_rows   = $wpdb->get_results(
				"SELECT status, payload_json FROM {$tasks_table} WHERE parent_task_id = 0",
				ARRAY_A
			);
			if ( is_array( $task_rows ) ) {
				foreach ( $task_rows as $task_row ) {
					$payload = json_decode( (string) ( $task_row['payload_json'] ?? '' ), true );
					if ( ! is_array( $payload ) ) {
						continue;
					}
					$title = trim( (string) ( $payload['title'] ?? '' ) );
					if ( $title === '' ) {
						continue;
					}
					$status = (string) ( $task_row['status'] ?? '' );
					if ( ! isset( $task_status_by_title[ $title ] ) || $status === 'done' ) {
						$task_status_by_title[ $title ] = $status;
					}
					if ( ! isset( $task_doc_url_by_title[ $title ] ) && isset( $payload['links'] ) && is_array( $payload['links'] ) ) {
						foreach ( $payload['links'] as $link ) {
							$url = is_array( $link ) ? trim( (string) ( $link['url'] ?? '' ) ) : '';
							if ( $url !== '' && stripos( $url, 'docs.google.com' ) !== false ) {
								$task_doc_url_by_title[ $title ] = $url;
								break;
							}
						}
					}
				}
			}
		}

		return array(
			'statusCode' => 200,
			'body'       => array(
				'ok'                     => true,
				'metrics'                => $metrics,
				'briefSnapshot'          => $brief_snapshot,
				'googleSeoArchive'       => $google_seo,
				'changelogEntries'       => $changelog_entries,
				'siteShareUrls'          => $site_share_urls,
				'monthlyEditorialBySite' => $monthly_editorial_by_site,
				'taskStatusByTitle'      => $task_status_by_title,
				'taskDocUrlByTitle'      => $task_doc_url_by_title,
			),
		);
	}

	/**
	 * Monthly blog posts + SAP (service-area) pages for one site via Neo MCP, cached 1 hour.
	 *
	 * @param array<string,mixed> $site
	 * @return array<string,mixed>|null
	 */
	public static function monthly_editorial_for_site( array $site, string $month_ym ): ?array {
		$site_id      = trim( (string) ( $site['id'] ?? '' ) );
		$site_url     = trim( (string) ( $site['siteUrl'] ?? '' ) );
		$username     = trim( (string) ( $site['username'] ?? '' ) );
		$app_password = trim( (string) ( $site['appPassword'] ?? '' ) );
		if ( $site_id === '' || $site_url === '' || $username === '' || $app_password === '' ) {
			return null;
		}
		if ( ! class_exists( 'Neo_Pulse_App_Neo_Mcp_Client' ) ) {
			return null;
		}
		$cache_key = 'neo_pulse_wl_ed_' . md5( $site_id . '|' . $month_ym );
		$cached    = get_transient( $cache_key );
		if ( is_array( $cached ) && isset( $cached['month'] ) ) {
			return $cached;
		}
		$normalized = class_exists( 'Neo_Pulse_App_Wp_Url_Normalize' )
			? Neo_Pulse_App_Wp_Url_Normalize::normalize_url( $site_url )
			: $site_url;
		$mcp        = new Neo_Pulse_App_Neo_Mcp_Client( $normalized, $username, $app_password );
		$res        = $mcp->list_monthly_editorial_items( 'service-area', $month_ym );
		if ( empty( $res['ok'] ) ) {
			return null;
		}
		$payload = array(
			'month' => $month_ym,
			'posts' => $res['posts'] ?? array(),
			'sap'   => $res['sap'] ?? array(),
		);
		set_transient( $cache_key, $payload, HOUR_IN_SECONDS );
		return $payload;
	}

	/**
	 * Issue a live white-label share URL for one Integrations site (requires session).
	 *
	 * @param array<string,mixed> $body
	 * @return array{statusCode:int,body:array<string,mixed>}
	 */
	public static function issue_link( array $body ): array {
		$user = class_exists( 'Neo_Pulse_App_Auth_Session' ) ? Neo_Pulse_App_Auth_Session::require_user() : null;
		if ( ! is_array( $user ) || empty( $user['id'] ) ) {
			return array(
				'statusCode' => 401,
				'body'       => array(
					'ok'    => false,
					'error' => 'Sign in to create a client share link.',
				),
			);
		}

		$site_id = isset( $body['siteId'] ) ? trim( (string) $body['siteId'] ) : '';
		$site    = $site_id !== '' ? self::find_site_by_id( $site_id ) : null;
		if ( ! is_array( $site ) ) {
			return array(
				'statusCode' => 404,
				'body'       => array(
					'ok'    => false,
					'error' => 'Property not found in Integrations.',
				),
			);
		}

		$slug         = self::client_slug_from_site( $site );
		Neo_Pulse_App_Design_Surface_Store::set_share_design_user( $slug, (int) $user['id'] );
		$token        = self::sign_token( $site_id );
		$overview_tok = self::sign_token( self::OVERVIEW_SHARE_SUBJECT );
		$origin       = self::share_public_origin();
		$path         = '/client/' . rawurlencode( $slug );
		$share_url    = $origin . $path . '?wlk=' . rawurlencode( $token );
		$accounts     = $origin . '/reporting-overview?wlk=' . rawurlencode( $overview_tok );

		$ads_base = self::ads_base_url();
		$ads_url  = $ads_base !== '' ? rtrim( $ads_base, '/' ) . '/' . rawurlencode( $slug ) : '';
		if ( $ads_url !== '' ) {
			$share_url .= '&adsUrl=' . rawurlencode( $ads_url );
		}

		$start = isset( $body['startDate'] ) ? trim( (string) $body['startDate'] ) : '';
		$end   = isset( $body['endDate'] ) ? trim( (string) $body['endDate'] ) : '';
		if ( $start !== '' && $end !== '' ) {
			$share_url .= '&startDate=' . rawurlencode( $start ) . '&endDate=' . rawurlencode( $end );
		}

		return array(
			'statusCode' => 200,
			'body'       => array(
				'ok'            => true,
				'shareUrl'      => $share_url,
				'accountsUrl'   => $accounts,
				'clientSlug'    => $slug,
				'siteId'        => $site_id,
				'siteName'      => trim( (string) ( $site['name'] ?? $slug ) ),
				'siteUrl'       => trim( (string) ( $site['siteUrl'] ?? '' ) ),
				'token'         => $token,
				'agencyToken'   => $overview_tok,
				'adsUrl'        => $ads_url !== '' ? $ads_url : null,
			),
		);
	}

	/**
	 * Live single-client white-label report (share token OR authenticated Pulse session).
	 *
	 * @return array{statusCode:int,body:array<string,mixed>}
	 */
	public static function fetch_client(): array {
		$token = self::request_token();
		$slug  = isset( $_GET['clientSlug'] ) ? trim( (string) wp_unslash( $_GET['clientSlug'] ) ) : '';
		$site_id_hint = isset( $_GET['siteId'] ) ? trim( (string) wp_unslash( $_GET['siteId'] ) ) : '';
		$session_ok = false;

		$site = null;
		if ( $site_id_hint !== '' ) {
			$site = self::find_site_by_id( $site_id_hint );
		}
		if ( ! is_array( $site ) && $slug !== '' ) {
			$site = self::find_site_by_slug( $slug );
		}
		if ( ! is_array( $site ) ) {
			return array(
				'statusCode' => 404,
				'body'       => array(
					'ok'    => false,
					'error' => 'Client not found.',
				),
			);
		}

		$site_id = trim( (string) ( $site['id'] ?? '' ) );
		if ( $token !== '' ) {
			if ( $site_id === '' || ! self::verify_token( $token, $site_id ) ) {
				return self::unauthorized( 'Invalid share token for this client.' );
			}
		} else {
			$user = class_exists( 'Neo_Pulse_App_Auth_Session' ) ? Neo_Pulse_App_Auth_Session::require_user() : null;
			if ( ! is_array( $user ) || empty( $user['id'] ) ) {
				return self::unauthorized( 'Missing share token.' );
			}
			$session_ok = true;
		}

		$dates   = self::resolve_dates_from_request();
		$tab_raw = isset( $_GET['tab'] ) ? trim( (string) wp_unslash( $_GET['tab'] ) ) : '';
		$tab_res = Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::resolve_tab( $tab_raw !== '' ? $tab_raw : null );
		if ( empty( $tab_res['ok'] ) ) {
			return array(
				'statusCode' => 400,
				'body'       => $tab_res,
			);
		}
		$sections = $tab_raw !== ''
			? $tab_res['sections']
			: array( 'promptwatch', 'ndusLeads', 'ga4', 'gsc', 'gbp' );
		if ( ! $session_ok ) {
			$sections = array_values( array_diff( $sections, array( 'spend' ) ) );
			if ( $tab_res['tab'] === 'spend' ) {
				return self::unauthorized( 'Spend is not available on share links.' );
			}
		}
		$body     = self::resolve_client_payload( $site, $dates, $sections, ! $session_ok, $tab_res['tab'] );

		return array(
			'statusCode' => 200,
			'body'       => $body,
		);
	}

	/**
	 * All-accounts overview grid (agency token OR authenticated Pulse session).
	 *
	 * @return array{statusCode:int,body:array<string,mixed>}
	 */
	public static function fetch_accounts(): array {
		$token = self::request_token();
		$session_ok = false;
		if ( $token !== '' ) {
			if ( ! self::verify_token( $token, self::AGENCY_SUBJECT ) ) {
				return self::unauthorized( 'Invalid agency share token.' );
			}
		} else {
			$user = class_exists( 'Neo_Pulse_App_Auth_Session' ) ? Neo_Pulse_App_Auth_Session::require_user() : null;
			if ( ! is_array( $user ) || empty( $user['id'] ) ) {
				return self::unauthorized( 'Invalid agency share token.' );
			}
			$session_ok = true;
		}

		$dates = self::resolve_dates_from_request();
		$body  = self::resolve_accounts_payload( $dates, true, ! $session_ok );

		return array(
			'statusCode' => 200,
			'body'       => $body,
		);
	}

	/**
	 * Clamp incomplete current-day metrics out: endDate never includes today (UTC).
	 *
	 * @param string|null $start_date Y-m-d or empty
	 * @param string|null $end_date   Y-m-d or empty
	 * @return array{startDate:string,endDate:string}
	 */
	public static function resolve_dates( ?string $start_date = null, ?string $end_date = null ): array {
		$today     = gmdate( 'Y-m-d' );
		$yesterday = gmdate( 'Y-m-d', strtotime( $today . ' UTC' ) - DAY_IN_SECONDS );
		$end       = is_string( $end_date ) ? trim( $end_date ) : '';
		$start     = is_string( $start_date ) ? trim( $start_date ) : '';
		if ( $end === '' || ! preg_match( '/^\d{4}-\d{2}-\d{2}$/', $end ) ) {
			$end = $yesterday;
		}
		if ( $end >= $today ) {
			$end = $yesterday;
		}
		if ( $start === '' || ! preg_match( '/^\d{4}-\d{2}-\d{2}$/', $start ) ) {
			$start = gmdate( 'Y-m-d', strtotime( $end . ' UTC' ) - ( 6 * DAY_IN_SECONDS ) );
		}
		if ( $start > $end ) {
			$tmp   = $start;
			$start = $end;
			$end   = $tmp;
		}
		return array(
			'startDate' => $start,
			'endDate'   => $end,
		);
	}

	/**
	 * Find an Integrations site by slug, siteId, or domain host.
	 *
	 * @return array<string,mixed>|null
	 */
	public static function find_site_for_read_api( ?string $client_slug = null, ?string $site_id = null, ?string $domain = null ): ?array {
		$site_id = is_string( $site_id ) ? trim( $site_id ) : '';
		if ( $site_id !== '' ) {
			$by_id = self::find_site_by_id( $site_id );
			if ( is_array( $by_id ) ) {
				return $by_id;
			}
		}
		$slug = is_string( $client_slug ) ? strtolower( trim( $client_slug ) ) : '';
		if ( $slug !== '' ) {
			$by_slug = self::find_site_by_slug( $slug );
			if ( is_array( $by_slug ) ) {
				return $by_slug;
			}
		}
		$host = is_string( $domain ) ? strtolower( trim( $domain ) ) : '';
		$host = preg_replace( '#^https?://#', '', $host );
		$host = is_string( $host ) ? explode( '/', $host )[0] : '';
		$host = preg_replace( '/^www\./', '', $host );
		if ( ! is_string( $host ) || $host === '' ) {
			return null;
		}
		foreach ( self::all_sites() as $site ) {
			if ( ! is_array( $site ) ) {
				continue;
			}
			$site_url = strtolower( trim( (string) ( $site['siteUrl'] ?? '' ) ) );
			$site_host = preg_replace( '#^https?://#', '', $site_url );
			$site_host = is_string( $site_host ) ? explode( '/', $site_host )[0] : '';
			$site_host = preg_replace( '/^www\./', '', is_string( $site_host ) ? $site_host : '' );
			if ( is_string( $site_host ) && $site_host === $host ) {
				return $site;
			}
		}
		return null;
	}

	/**
	 * Full client report payload shared by portal, Read API, and MCP.
	 *
	 * @param array<string,mixed> $site
	 * @param array{startDate:string,endDate:string} $dates
	 * @param list<string> $sections promptwatch|ndusLeads|ga4|gsc|gbp|spend|ppc|ranked
	 * @param bool $include_agency_url Include portal agency share URL (portal only).
	 * @param string $tab ai|seo|spend|all
	 * @param array<string,mixed>|null $calendar_meta Optional calendar block (preset, comparePeriod, bounds).
	 * @return array<string,mixed>
	 */
	public static function resolve_client_payload( array $site, array $dates, array $sections, bool $include_agency_url = false, string $tab = 'all', ?array $calendar_meta = null ): array {
		$site_id = trim( (string) ( $site['id'] ?? '' ) );
		$section_list = array_values( array_unique( array_map( 'trim', array_map( 'strval', $sections ) ) ) );
		$want_spend   = in_array( 'spend', $section_list, true );
		$want_ppc     = in_array( 'ppc', $section_list, true );
		$want_ranked  = in_array( 'ranked', $section_list, true );
		$want_grid    = in_array( 'localGrid', $section_list, true );
		$readers      = array(
			'promptwatch' => 'promptwatch_payload',
			'ndusLeads'   => 'ndus_payload',
			'ga4'         => 'ga4_payload',
			'gsc'         => 'gsc_payload',
			'gbp'         => 'gbp_payload',
		);
		$want = array_values( array_intersect( array_keys( $readers ), $section_list ) );
		if ( empty( $want ) && ! $want_spend && ! $want_ppc && ! $want_ranked && ! $want_grid ) {
			$want = array_keys( $readers );
		}

		$sources = array();
		$body    = array(
			'ok'     => true,
			'site'   => self::public_site_meta( $site ),
			'period' => $dates,
			'tab'    => $tab !== '' ? $tab : 'all',
		);
		// Sync-key warehouse export only (X-Neo-Pulse-Warehouse-Read). Portal/MCP/Read API stay on GitHub.
		$warehouse = self::warehouse_read_requested();
		$store     = $warehouse
			? 'Neo_Pulse_App_White_Label_Warehouse_Store'
			: 'Neo_Pulse_App_White_Label_Store';
		if ( ! $warehouse ) {
			$repo_sections = $want;
			if ( $want_ranked ) {
				$repo_sections[] = 'ranked';
			}
			if ( $want_grid ) {
				$repo_sections[] = 'localGrid';
			}
			if ( $want_spend ) {
				$repo_sections[] = 'spend';
			}
			self::prefetch_repo_files( array( $site ), $dates, $repo_sections );
		}
		foreach ( $want as $key ) {
			$res             = call_user_func( array( $store, $readers[ $key ] ), $site_id, $dates['startDate'], $dates['endDate'] );
			$body[ $key ]    = $res['payload'];
			$sources[ $key ] = $res['status'];
		}

		if ( $want_spend ) {
			$spend            = Neo_Pulse_App_White_Label_Store::spend_payload( $site_id, $dates['startDate'], $dates['endDate'] );
			$body['spend']    = $spend;
			$sources['spend'] = empty( $spend['error'] ) ? 'ok' : 'error';
		}

		if ( $want_ppc ) {
			$ppc              = self::ppc_payload( $site, $dates );
			$body['ppc']      = $ppc;
			$sources['ppc']   = self::live_section_status( $ppc );
		}

		if ( $want_ranked ) {
			$res               = Neo_Pulse_App_White_Label_Store::ranked_payload( $site_id, $dates['startDate'], $dates['endDate'] );
			$body['ranked']    = $res['payload'];
			$sources['ranked'] = $res['status'];
		}

		if ( $want_grid ) {
			$res                  = Neo_Pulse_App_White_Label_Store::local_grid_payload( $site_id );
			$body['localGrid']    = $res['payload'];
			$sources['localGrid'] = $res['status'];
		}

		$body['sources']   = $sources;
		$body['calendar']  = self::build_calendar_block( $site_id, $dates, $calendar_meta );
		$body['tasks']     = self::public_tasks_for_site( $site_id, $body, $site );
		$body['fetchedAt'] = gmdate( 'c' );
		if ( $include_agency_url ) {
			$body['agencyUrl'] = self::public_origin() . '/reporting-overview?wlk=' . rawurlencode( self::sign_token( self::OVERVIEW_SHARE_SUBJECT ) );
		}

		return $body;
	}

	/**
	 * Public task list for one client site (from neo_pulse_team_tasks, parent tasks only).
	 *
	 * @param array<string,mixed>      $body resolve_client_payload output for the selected period.
	 * @param array<string,mixed>|null $site Optional site record so short report windows can resolve 28-day task stats.
	 * @return list<array<string,mixed>>
	 */
	private static function public_tasks_for_site( string $site_id, array $body, ?array $site = null ): array {
		$site_id = trim( $site_id );
		if ( $site_id === '' ) {
			return array();
		}
		$merged = array();
		global $wpdb;
		if ( isset( $wpdb ) && ( $wpdb instanceof wpdb ) ) {
			$tasks_table = $wpdb->prefix . 'neo_pulse_team_tasks';
			$rows        = $wpdb->get_results(
				"SELECT id, status, updated_at, payload_json FROM {$tasks_table} WHERE (parent_task_id = 0 OR parent_task_id IS NULL) AND archived_at IS NULL ORDER BY updated_at DESC LIMIT 250",
				ARRAY_A
			);
			if ( is_array( $rows ) ) {
				foreach ( $rows as $row ) {
					$payload = json_decode( (string) ( $row['payload_json'] ?? '' ), true );
					if ( ! is_array( $payload ) ) {
						continue;
					}
					$matched = false;
					if ( isset( $payload['wordpressSiteIds'] ) && is_array( $payload['wordpressSiteIds'] ) ) {
						foreach ( $payload['wordpressSiteIds'] as $raw_id ) {
							if ( trim( (string) $raw_id ) === $site_id ) {
								$matched = true;
								break;
							}
						}
					}
					if ( ! $matched && trim( (string) ( $payload['wordpressSiteId'] ?? '' ) ) === $site_id ) {
						$matched = true;
					}
					if ( ! $matched ) {
						continue;
					}
					$entry = class_exists( 'Neo_Pulse_App_Tasks_Repo_Sync' )
						? Neo_Pulse_App_Tasks_Repo_Sync::build_entry( $row, $payload )
						: null;
					if ( is_array( $entry ) ) {
						$merged[ (int) $entry['id'] ] = $entry;
					}
				}
			}
		}

		$archived_ids = array();
		if ( isset( $wpdb ) && ( $wpdb instanceof wpdb ) ) {
			$archived_rows = $wpdb->get_col(
				"SELECT id FROM {$wpdb->prefix}neo_pulse_team_tasks WHERE archived_at IS NOT NULL"
			);
			foreach ( is_array( $archived_rows ) ? $archived_rows : array() as $archived_id ) {
				$archived_ids[ (int) $archived_id ] = true;
			}
		}

		if ( class_exists( 'Neo_Pulse_App_Tasks_Repo_Sync' ) ) {
			foreach ( Neo_Pulse_App_Tasks_Repo_Sync::read_for_site( $site_id ) as $repo_entry ) {
				$rid = (int) ( $repo_entry['id'] ?? 0 );
				if ( $rid > 0 && ! isset( $merged[ $rid ] ) && empty( $archived_ids[ $rid ] ) ) {
					$merged[ $rid ] = $repo_entry;
				}
			}
		}

		$open = array();
		$done = array();
		foreach ( $merged as $entry ) {
			$status = (string) ( $entry['status'] ?? 'todo' );
			$item   = array(
				'id'        => (int) ( $entry['id'] ?? 0 ),
				'title'     => (string) ( $entry['title'] ?? '' ),
				'status'    => $status,
				'dueDate'   => (string) ( $entry['dueDate'] ?? '' ),
				'updatedAt' => (string) ( $entry['updatedAt'] ?? '' ),
				'docUrl'    => ! empty( $entry['docUrl'] ) ? (string) $entry['docUrl'] : null,
				'links'     => is_array( $entry['links'] ?? null ) ? $entry['links'] : array(),
			);
			if ( is_array( $entry['trackedStat'] ?? null ) ) {
				if ( ! isset( $stat_body ) ) {
					$period_days = is_array( $body['period'] ?? null )
						? Neo_Pulse_App_Task_Stat_Correlator::window_days( $body['period'] )
						: 0;
					if ( $period_days < Neo_Pulse_App_Task_Stat_Correlator::BASELINE_DAYS && is_array( $site ) ) {
						$stat_dates = Neo_Pulse_App_Task_Stat_Correlator::baseline_window();
						$stat_body  = self::resolve_client_payload( $site, $stat_dates, array( 'promptwatch', 'ndusLeads', 'ga4', 'gsc' ), false, 'seo' );
					} else {
						$stat_body = $body;
					}
				}
				$item['stat'] = Neo_Pulse_App_Task_Stat_Resolver::resolve( $entry['trackedStat'], $stat_body );
				if ( class_exists( 'Neo_Pulse_App_Strategy_Reward_Store' ) ) {
					Neo_Pulse_App_Strategy_Reward_Store::maybe_record( $site_id, $item, $item['stat'] );
				}
			}
			if ( $status === 'done' ) {
				$done[] = $item;
			} else {
				$open[] = $item;
			}
		}
		return array_slice( array_merge( $open, $done ), 0, 50 );
	}

	/**
	 * Fetch every repo file the requested sections will read, in two parallel batches
	 * (catalog + sites index, then per-site files), so the readers hit memory or transients.
	 *
	 * @param list<array<string,mixed>>              $sites
	 * @param array{startDate:string,endDate:string} $dates
	 * @param list<string>                           $sections promptwatch|ndusLeads|ga4|gsc|gbp|ranked|localGrid
	 */
	public static function prefetch_repo_files( array $sites, array $dates, array $sections ): void {
		Neo_Pulse_App_Github_Seo_Data::prefetch_texts( array( 'catalog.json', 'sites.json' ) );
		$start  = $dates['startDate'];
		$end    = $dates['endDate'];
		$google = array_values( array_intersect( array( 'gsc', 'ga4', 'gbp' ), $sections ) );
		$want   = array_flip( $sections );
		$paths  = array();
		foreach ( $sites as $site ) {
			try {
				$client = Neo_Pulse_App_Github_Seo_Data::client_by_site_id( (string) ( $site['id'] ?? '' ) );
				if ( ! empty( $google ) ) {
					$paths = array_merge( $paths, Neo_Pulse_App_Github_Google_Data::repo_paths_for_site( $site, $start, $end, $google ) );
				}
			} catch ( Throwable $e ) {
				// catalog.json / sites.json failed: each reader reports that error on its own section.
				continue;
			}
			if ( ! is_array( $client ) ) {
				continue;
			}
			$p       = (array) ( $client['paths'] ?? array() );
			if ( isset( $want['promptwatch'] ) || isset( $want['ndusLeads'] ) ) {
				$paths[] = Neo_Pulse_App_Github_Seo_Data::snapshot_path_for_period( $client, $start, $end );
			}
			$paths[] = is_array( $client['calendarBounds'] ?? null ) ? '' : (string) ( $p['profile'] ?? '' );
			if ( isset( $want['promptwatch'] ) ) {
				$paths[] = (string) ( $p['timeseries']['promptwatch'] ?? '' );
				$paths[] = (string) ( $p['promptwatchSnapshot'] ?? '' );
			}
			if ( isset( $want['ndusLeads'] ) ) {
				$paths[] = (string) ( $p['monthly']['summary'] ?? '' );
			}
			if ( isset( $want['ranked'] ) ) {
				$paths[] = (string) ( $p['semrush']['ranked'] ?? '' );
			}
			if ( isset( $want['localGrid'] ) ) {
				$paths[] = (string) ( $p['localGridIndex'] ?? '' );
			}
			if ( isset( $want['spend'] ) ) {
				$paths[] = Neo_Pulse_App_Openrouter_Spend_Archive::path_for_slug( (string) ( $client['slug'] ?? '' ) );
			}
		}
		Neo_Pulse_App_Github_Seo_Data::prefetch_texts( $paths );
	}

	/**
	 * All-accounts overview payload shared by portal, Read API, and MCP.
	 *
	 * @param array{startDate:string,endDate:string} $dates
	 * @param bool $include_metrics When false, return directory cards only (no PromptWatch/NDUS fetches).
	 * @param bool $include_share_tokens Include portal clientToken/clientUrl (portal only).
	 * @param array<string,mixed>|null $calendar_meta Optional calendar block (preset, comparePeriod).
	 * @return array<string,mixed>
	 */
	public static function resolve_accounts_payload( array $dates, bool $include_metrics = true, bool $include_share_tokens = false, ?array $calendar_meta = null ): array {
		$sites = self::all_sites();
		$cards = array();

		$calendar = self::build_calendar_block( '', $dates, $calendar_meta );

		if ( ! $include_metrics ) {
			foreach ( $sites as $site ) {
				if ( ! is_array( $site ) ) {
					continue;
				}
				$site_id = trim( (string) ( $site['id'] ?? '' ) );
				if ( $site_id === '' ) {
					continue;
				}
				$card = array(
					'site'            => self::public_site_meta( $site ),
					'visibilityPct'   => null,
					'visibilityDelta' => null,
					'shareOfVoicePct' => null,
					'sentimentScore'  => null,
					'organicLeads'    => null,
					'gbpLeads'        => null,
					'sparkline'       => array(),
				);
				if ( $include_share_tokens ) {
					$card['clientToken'] = self::sign_token( $site_id );
					$card['clientUrl']   = self::public_origin() . '/client/' . rawurlencode( self::client_slug_from_site( $site ) ) . '?wlk=' . rawurlencode( self::sign_token( $site_id ) );
				}
				$cards[] = $card;
			}

			return array(
				'ok'        => true,
				'period'    => $dates,
				'calendar'  => $calendar,
				'summary'   => array(
					'accountCount'      => count( $cards ),
					'avgVisibilityPct'  => null,
					'totalOrganicLeads' => null,
				),
				'accounts'  => $cards,
				'fetchedAt' => gmdate( 'c' ),
			);
		}

		if ( ! self::warehouse_read_requested() ) {
			self::prefetch_repo_files( array_filter( $sites, 'is_array' ), $dates, array( 'promptwatch', 'ndusLeads' ) );
		}
		foreach ( $sites as $site ) {
			if ( ! is_array( $site ) ) {
				continue;
			}
			$site_id = trim( (string) ( $site['id'] ?? '' ) );
			if ( $site_id === '' ) {
				continue;
			}
			$store = self::warehouse_read_requested()
				? 'Neo_Pulse_App_White_Label_Warehouse_Store'
				: 'Neo_Pulse_App_White_Label_Store';
			$card  = array_merge(
				array( 'site' => self::public_site_meta( $site ) ),
				call_user_func( array( $store, 'account_summary' ), $site_id, $dates['startDate'], $dates['endDate'] )
			);
			if ( $include_share_tokens ) {
				$card['clientToken'] = self::sign_token( $site_id );
				$card['clientUrl']   = self::public_origin() . '/client/' . rawurlencode( self::client_slug_from_site( $site ) ) . '?wlk=' . rawurlencode( self::sign_token( $site_id ) );
			}
			$cards[] = $card;
		}

		$vis_sum  = 0.0;
		$vis_n    = 0;
		$lead_sum = 0;
		foreach ( $cards as $card ) {
			if ( isset( $card['visibilityPct'] ) && is_numeric( $card['visibilityPct'] ) ) {
				$vis_sum += (float) $card['visibilityPct'];
				$vis_n++;
			}
			$lead_sum += (int) ( $card['organicLeads'] ?? 0 ) + (int) ( $card['gbpLeads'] ?? 0 );
		}

		return array(
			'ok'        => true,
			'period'    => $dates,
			'calendar'  => $calendar,
			'summary'   => array(
				'accountCount'      => count( $cards ),
				'avgVisibilityPct'  => $vis_n > 0 ? round( $vis_sum / $vis_n, 1 ) : null,
				'totalOrganicLeads' => $lead_sum,
			),
			'accounts'  => $cards,
			'fetchedAt' => gmdate( 'c' ),
		);
	}

	/**
	 * @param array{startDate:string,endDate:string} $dates
	 * @param array<string,mixed>|null $calendar_meta
	 * @return array<string,mixed>
	 */
	/**
	 * True when the exporter asks for MariaDB scratch reads (not portal traffic).
	 * Requires X-Neo-Pulse-Warehouse-Read: 1 and a valid sync key in Authorization
	 * or X-Neo-Pulse-Warehouse-Sync (Read API keeps using the read key).
	 */
	public static function warehouse_read_requested(): bool {
		$header = '';
		if ( isset( $_SERVER['HTTP_X_NEO_PULSE_WAREHOUSE_READ'] ) ) {
			$header = strtolower( trim( (string) wp_unslash( $_SERVER['HTTP_X_NEO_PULSE_WAREHOUSE_READ'] ) ) );
		}
		if ( $header !== '1' && $header !== 'true' ) {
			return false;
		}
		$expected = class_exists( 'Neo_Pulse_App_Secrets' ) ? Neo_Pulse_App_Secrets::white_label_sync_key() : '';
		if ( $expected === '' ) {
			return false;
		}
		$provided = '';
		if ( isset( $_SERVER['HTTP_X_NEO_PULSE_WAREHOUSE_SYNC'] ) ) {
			$provided = trim( (string) wp_unslash( $_SERVER['HTTP_X_NEO_PULSE_WAREHOUSE_SYNC'] ) );
		}
		if ( $provided === '' && isset( $_SERVER['HTTP_AUTHORIZATION'] ) ) {
			$auth = trim( (string) wp_unslash( $_SERVER['HTTP_AUTHORIZATION'] ) );
			if ( stripos( $auth, 'Bearer ' ) === 0 ) {
				$provided = trim( substr( $auth, 7 ) );
			}
		}
		return $provided !== '' && hash_equals( $expected, $provided );
	}

	private static function build_calendar_block( string $site_id, array $dates, ?array $calendar_meta ): array {
		$preset  = is_array( $calendar_meta ) && isset( $calendar_meta['preset'] )
			? (string) $calendar_meta['preset']
			: 'custom';
		$compare = is_array( $calendar_meta ) && isset( $calendar_meta['comparePeriod'] ) && is_array( $calendar_meta['comparePeriod'] )
			? $calendar_meta['comparePeriod']
			: Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::previous_period( $dates['startDate'], $dates['endDate'] );
		$bounds = array(
			'minDate'  => null,
			'maxDate'  => Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::yesterday_utc(),
			'bySource' => array(),
		);
		if ( $site_id !== '' ) {
			$store  = self::warehouse_read_requested()
				? 'Neo_Pulse_App_White_Label_Warehouse_Store'
				: 'Neo_Pulse_App_White_Label_Store';
			$bounds = call_user_func( array( $store, 'calendar_bounds' ), $site_id );
		}
		return Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::calendar_metadata( $dates, $bounds, $preset, $compare );
	}

	private static function request_token(): string {
		if ( isset( $_GET['wlk'] ) ) {
			return trim( (string) wp_unslash( $_GET['wlk'] ) );
		}
		// Legacy short param still accepted for older copied links.
		if ( isset( $_GET['k'] ) ) {
			return trim( (string) wp_unslash( $_GET['k'] ) );
		}
		if ( isset( $_GET['token'] ) ) {
			return trim( (string) wp_unslash( $_GET['token'] ) );
		}
		$header = isset( $_SERVER['HTTP_X_WHITE_LABEL_TOKEN'] ) ? trim( (string) wp_unslash( $_SERVER['HTTP_X_WHITE_LABEL_TOKEN'] ) ) : '';
		return $header;
	}

	/**
	 * @return array{startDate:string,endDate:string}
	 */
	private static function resolve_dates_from_request(): array {
		$end   = isset( $_GET['endDate'] ) ? trim( (string) wp_unslash( $_GET['endDate'] ) ) : '';
		$start = isset( $_GET['startDate'] ) ? trim( (string) wp_unslash( $_GET['startDate'] ) ) : '';
		return self::resolve_dates( $start, $end );
	}

	/**
	 * @param array<string,mixed> $site
	 * @param array{startDate:string,endDate:string} $dates
	 * @return array<string,mixed>
	 */
	private static function build_site_context( array $site, array $dates ): array {
		$site_url = trim( (string) ( $site['siteUrl'] ?? '' ) );
		$body     = array(
			'siteUrl'           => $site_url,
			'promptWatchApiKey' => isset( $site['promptWatchApiKey'] ) ? trim( (string) $site['promptWatchApiKey'] ) : '',
			'startDate'         => $dates['startDate'],
			'endDate'           => $dates['endDate'],
		);
		return array(
			'body'            => $body,
			'site_url'        => $site_url,
			'ga4_property_id' => trim( (string) ( $site['ga4PropertyId'] ?? '' ) ),
			'primary'         => $dates,
			'compare'         => array(
				'startDate' => '',
				'endDate'   => '',
			),
			'include_compare' => false,
			'period_progress' => true,
		);
	}

	/**
	 * Portfolio sites for the warehouse sync and status endpoints.
	 *
	 * @return array<int,array<string,mixed>>
	 */
	public static function list_portfolio_sites(): array {
		return self::all_sites();
	}

	/**
	 * @param array<string,mixed> $site
	 * @return array{id:string,name:string,siteUrl:string,slug:string,clientLogoUrl:?string}
	 */
	public static function site_public_meta( array $site ): array {
		return self::public_site_meta( $site );
	}

	/** @param array<string,mixed> $site */
	public static function site_client_slug( array $site ): string {
		return self::client_slug_from_site( $site );
	}

	public static function make_share_token( string $subject ): string {
		return self::sign_token( $subject );
	}

	public static function agency_token_subject(): string {
		return self::AGENCY_SUBJECT;
	}

	public static function portal_public_origin(): string {
		return self::public_origin();
	}

	/**
	 * @param array<string,mixed> $site
	 * @param array{startDate:string,endDate:string} $dates
	 * @return array<string,mixed>
	 */
	public static function build_context_for_site( array $site, array $dates ): array {
		return self::build_site_context( $site, $dates );
	}

	/**
	 * Return all portfolio sites in the Integrations mirror (regardless of active-site `enabled` toggle).
	 *
	 * @return array<int,array<string,mixed>>
	 */
	public static function all_sites(): array {
		$mirror = Neo_Pulse_App_Sites_Sync::load_public_mirror();
		$sites  = is_array( $mirror ) && isset( $mirror['sites'] ) && is_array( $mirror['sites'] ) ? $mirror['sites'] : array();
		$out    = array();
		foreach ( $sites as $site ) {
			if ( ! is_array( $site ) ) {
				continue;
			}
			if ( trim( (string) ( $site['id'] ?? '' ) ) === '' ) {
				continue;
			}
			$out[] = $site;
		}
		usort(
			$out,
			static function ( array $a, array $b ): int {
				return strcasecmp( (string) ( $a['name'] ?? '' ), (string) ( $b['name'] ?? '' ) );
			}
		);
		return $out;
	}

	/**
	 * @return array<string,mixed>|null
	 */
	private static function find_site_by_id( string $site_id ): ?array {
		foreach ( self::all_sites() as $site ) {
			if ( trim( (string) ( $site['id'] ?? '' ) ) === $site_id ) {
				return $site;
			}
		}
		$full = Neo_Pulse_App_Sites_Sync::load_mirror();
		$rows = is_array( $full ) && isset( $full['sites'] ) && is_array( $full['sites'] ) ? $full['sites'] : array();
		foreach ( $rows as $site ) {
			if ( is_array( $site ) && trim( (string) ( $site['id'] ?? '' ) ) === $site_id ) {
				return $site;
			}
		}
		return null;
	}

	/**
	 * @return array<string,mixed>|null
	 */
	private static function find_site_by_slug( string $slug ): ?array {
		$want = strtolower( trim( $slug ) );
		foreach ( self::all_sites() as $site ) {
			if ( self::client_slug_from_site( $site ) === $want ) {
				return $site;
			}
		}
		return null;
	}

	/**
	 * @param array<string,mixed> $site
	 */
	private static function client_slug_from_site( array $site ): string {
		$name = trim( (string) ( $site['name'] ?? '' ) );
		$base = strtolower( $name );
		$base = preg_replace( '/[^a-z0-9]+/', '-', $base );
		$base = is_string( $base ) ? trim( $base, '-' ) : '';
		return $base !== '' ? $base : 'client';
	}

	/**
	 * @param array<string,mixed> $site
	 * @return array{id:string,name:string,siteUrl:string,slug:string,clientLogoUrl:?string}
	 */
	/**
	 * @param array<string,mixed> $site
	 * @param array{startDate:string,endDate:string} $dates
	 * @return array<string,mixed>
	 */
	private static function ppc_payload( array $site, array $dates ): array {
		$customer_id = Neo_Pulse_App_Google_Ads_Credentials::normalize_customer_id( (string) ( $site['googleAdsCustomerId'] ?? '' ) );
		if ( strlen( $customer_id ) !== 10 ) {
			return array(
				'skipped' => true,
				'reason'  => 'no_google_ads_customer_id',
			);
		}

		$compare = Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::previous_period( $dates['startDate'], $dates['endDate'] );
		$body    = array(
			'googleAdsCustomerId' => $customer_id,
			'startDate'           => $dates['startDate'],
			'endDate'             => $dates['endDate'],
			'compareStartDate'    => $compare['startDate'],
			'compareEndDate'      => $compare['endDate'],
			'reportStructure'     => 'compare',
		);

		if ( ! class_exists( 'Neo_Pulse_App_Google_Ads_Reporting_Bundle' ) ) {
			return array(
				'error' => 'Google Ads reporting is not loaded.',
			);
		}

		return Neo_Pulse_App_Google_Ads_Reporting_Bundle::fetch_white_label_ppc_dashboard( $body );
	}

	/**
	 * @param array<string,mixed> $section
	 */
	private static function live_section_status( array $section ): string {
		if ( ! empty( $section['skipped'] ) ) {
			return 'skipped';
		}
		if ( ! empty( $section['error'] ) ) {
			return 'error';
		}
		if ( ! empty( $section['success'] ) ) {
			return 'live';
		}
		return 'error';
	}

	public static function public_site_meta( array $site ): array {
		$icon   = isset( $site['clientIconUrl'] ) ? trim( (string) $site['clientIconUrl'] ) : '';
		$source = isset( $site['clientLogoSource'] ) ? trim( (string) $site['clientLogoSource'] ) : '';
		return array(
			'id'               => trim( (string) ( $site['id'] ?? '' ) ),
			'name'             => trim( (string) ( $site['name'] ?? '' ) ),
			'siteUrl'          => trim( (string) ( $site['siteUrl'] ?? '' ) ),
			'slug'             => self::client_slug_from_site( $site ),
			'clientLogoUrl'    => isset( $site['clientLogoUrl'] ) ? trim( (string) $site['clientLogoUrl'] ) : null,
			'clientIconUrl'    => $icon !== '' ? $icon : null,
			'clientLogoSource' => $source !== '' ? $source : null,
		);
	}

	private static function sign_token( string $subject ): string {
		$secret = self::signing_secret();
		$raw    = hash_hmac( 'sha256', 'white-label:' . $subject, $secret );
		return substr( $raw, 0, 32 );
	}

	private static function verify_token( string $token, string $subject ): bool {
		$expected = self::sign_token( $subject );
		return $token !== '' && hash_equals( $expected, $token );
	}

	private static function signing_secret(): string {
		if ( defined( 'NEO_PULSE_APP_SESSION_SECRET' ) && NEO_PULSE_APP_SESSION_SECRET !== '' ) {
			return (string) NEO_PULSE_APP_SESSION_SECRET;
		}
		if ( function_exists( 'wp_salt' ) ) {
			return wp_salt( 'neo-pulse_app_session' );
		}
		if ( defined( 'AUTH_KEY' ) && AUTH_KEY !== '' ) {
			return (string) AUTH_KEY;
		}
		return 'neo-pulse-white-label-dev';
	}

	/**
	 * Origin for newly issued share links: configured env, else the Pulse UI Origin that called issue-link
	 * (so local Vite gets localhost links instead of undeployed Render).
	 */
	private static function share_public_origin(): string {
		$configured = self::configured_public_origin();
		if ( $configured !== '' ) {
			return $configured;
		}
		$request_origin = self::request_ui_origin();
		if ( $request_origin !== '' ) {
			return $request_origin;
		}
		return self::public_origin();
	}

	private static function configured_public_origin(): string {
		if ( defined( 'NEO_PULSE_WHITE_LABEL_PUBLIC_ORIGIN' ) && NEO_PULSE_WHITE_LABEL_PUBLIC_ORIGIN !== '' ) {
			return rtrim( (string) NEO_PULSE_WHITE_LABEL_PUBLIC_ORIGIN, '/' );
		}
		$env = getenv( 'NEO_PULSE_WHITE_LABEL_PUBLIC_ORIGIN' );
		if ( is_string( $env ) && trim( $env ) !== '' ) {
			return rtrim( trim( $env ), '/' );
		}
		$vite = getenv( 'VITE_WHITE_LABEL_PUBLIC_ORIGIN' );
		if ( is_string( $vite ) && trim( $vite ) !== '' ) {
			return rtrim( trim( $vite ), '/' );
		}
		return '';
	}

	private static function request_ui_origin(): string {
		$candidates = array();
		if ( isset( $_SERVER['HTTP_ORIGIN'] ) ) {
			$candidates[] = trim( (string) wp_unslash( $_SERVER['HTTP_ORIGIN'] ) );
		}
		if ( isset( $_SERVER['HTTP_REFERER'] ) ) {
			$ref = trim( (string) wp_unslash( $_SERVER['HTTP_REFERER'] ) );
			$parts = wp_parse_url( $ref );
			if ( is_array( $parts ) && ! empty( $parts['scheme'] ) && ! empty( $parts['host'] ) ) {
				$port = isset( $parts['port'] ) ? ':' . (int) $parts['port'] : '';
				$candidates[] = $parts['scheme'] . '://' . $parts['host'] . $port;
			}
		}
		foreach ( $candidates as $raw ) {
			if ( $raw === '' || ! preg_match( '#^https?://#i', $raw ) ) {
				continue;
			}
			$parts = wp_parse_url( $raw );
			if ( ! is_array( $parts ) || empty( $parts['scheme'] ) || empty( $parts['host'] ) ) {
				continue;
			}
			$host = strtolower( (string) $parts['host'] );
			// Allow local Vite and known Pulse hosts only (no open redirect).
			$allowed_local = in_array( $host, array( 'localhost', '127.0.0.1', 'neopulse.local' ), true );
			$allowed_pulse = str_ends_with( $host, '.onrender.com' )
				|| str_ends_with( $host, '.neodigital.ca' )
				|| $host === 'neodigital.ca';
			if ( ! $allowed_local && ! $allowed_pulse ) {
				continue;
			}
			$port = isset( $parts['port'] ) ? ':' . (int) $parts['port'] : '';
			return strtolower( (string) $parts['scheme'] ) . '://' . $host . $port;
		}
		return '';
	}

	private static function public_origin(): string {
		$configured = self::configured_public_origin();
		if ( $configured !== '' ) {
			return $configured;
		}
		return 'https://neo-pulse-static.onrender.com';
	}

	private static function ads_base_url(): string {
		if ( defined( 'NEO_PULSE_WHITE_LABEL_ADS_BASE_URL' ) && NEO_PULSE_WHITE_LABEL_ADS_BASE_URL !== '' ) {
			return rtrim( (string) NEO_PULSE_WHITE_LABEL_ADS_BASE_URL, '/' );
		}
		$env = getenv( 'NEO_PULSE_WHITE_LABEL_ADS_BASE_URL' );
		return is_string( $env ) ? rtrim( trim( $env ), '/' ) : '';
	}

	/**
	 * @return array{statusCode:int,body:array<string,mixed>}
	 */
	private static function unauthorized( string $message ): array {
		return array(
			'statusCode' => 401,
			'body'       => array(
				'ok'    => false,
				'error' => $message,
			),
		);
	}
}
