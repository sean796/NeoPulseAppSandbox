<?php
/**
 * Live White Label AISEO report: signed share tokens + token-gated live fetches.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Organic_Dashboard_White_Label {

	private const AGENCY_SUBJECT = 'agency-overview';
	private const CACHE_TTL      = 600;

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
					'error' => 'Sign in to create a White Label Share link.',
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

		$slug       = self::client_slug_from_site( $site );
		$token      = self::sign_token( $site_id );
		$agency_tok = self::sign_token( self::AGENCY_SUBJECT );
		$origin     = self::share_public_origin();
		$path       = '/white-label/' . rawurlencode( $slug );
		$share_url  = $origin . $path . '?wlk=' . rawurlencode( $token );
		$accounts   = $origin . '/white-label?wlk=' . rawurlencode( $agency_tok );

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
				'token'         => $token,
				'agencyToken'   => $agency_tok,
				'adsUrl'        => $ads_url !== '' ? $ads_url : null,
			),
		);
	}

	/**
	 * Live single-client white-label report (token-gated, no Pulse login).
	 *
	 * @return array{statusCode:int,body:array<string,mixed>}
	 */
	public static function fetch_client(): array {
		$token = self::request_token();
		$slug  = isset( $_GET['clientSlug'] ) ? trim( (string) wp_unslash( $_GET['clientSlug'] ) ) : '';
		$site_id_hint = isset( $_GET['siteId'] ) ? trim( (string) wp_unslash( $_GET['siteId'] ) ) : '';

		if ( $token === '' ) {
			return self::unauthorized( 'Missing share token.' );
		}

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
		if ( $site_id === '' || ! self::verify_token( $token, $site_id ) ) {
			return self::unauthorized( 'Invalid share token for this client.' );
		}

		$dates = self::resolve_dates_from_request();
		$body  = self::resolve_client_payload( $site, $dates, array( 'promptwatch', 'ndusLeads', 'ga4', 'gsc' ), true );

		return array(
			'statusCode' => 200,
			'body'       => $body,
		);
	}

	/**
	 * All-accounts overview grid (agency token).
	 *
	 * @return array{statusCode:int,body:array<string,mixed>}
	 */
	public static function fetch_accounts(): array {
		$token = self::request_token();
		if ( $token === '' || ! self::verify_token( $token, self::AGENCY_SUBJECT ) ) {
			return self::unauthorized( 'Invalid agency share token.' );
		}

		$dates = self::resolve_dates_from_request();
		$body  = self::resolve_accounts_payload( $dates, true, true );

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
	 * @param list<string> $sections promptwatch|ndusLeads|ga4|gsc
	 * @param bool $include_agency_url Include portal agency share URL (portal only).
	 * @return array<string,mixed>
	 */
	public static function resolve_client_payload( array $site, array $dates, array $sections, bool $include_agency_url = false ): array {
		$site_id   = trim( (string) ( $site['id'] ?? '' ) );
		$want      = array();
		foreach ( $sections as $section ) {
			$key = trim( (string) $section );
			if ( in_array( $key, array( 'promptwatch', 'ndusLeads', 'ga4', 'gsc' ), true ) ) {
				$want[ $key ] = true;
			}
		}
		if ( empty( $want ) ) {
			$want = array(
				'promptwatch' => true,
				'ndusLeads'   => true,
				'ga4'         => true,
				'gsc'         => true,
			);
		}

		$section_key = implode( ',', array_keys( $want ) );
		$cache_key   = 'neo_pulse_wl_client_v12_' . substr( md5( $site_id . '|' . $dates['startDate'] . '|' . $dates['endDate'] . '|' . $section_key . '|' . ( $include_agency_url ? '1' : '0' ) ), 0, 16 );
		if ( function_exists( 'get_transient' ) ) {
			$cached = get_transient( $cache_key );
			if ( is_array( $cached ) && ! empty( $cached['ok'] ) ) {
				return $cached;
			}
		}

		$context = self::build_site_context( $site, $dates );
		$sources = array();
		$body    = array(
			'ok'     => true,
			'site'   => self::public_site_meta( $site ),
			'period' => $dates,
		);

		if ( ! empty( $want['promptwatch'] ) ) {
			$pw                     = Neo_Pulse_App_Organic_Dashboard_Promptwatch_Weekly::resolve( $context );
			$body['promptwatch']    = $pw['payload'];
			$sources['promptwatch'] = $pw['status'];
		}
		if ( ! empty( $want['ndusLeads'] ) ) {
			$ndus                  = Neo_Pulse_App_Organic_Dashboard_Ndus_Leads::resolve( $context );
			$body['ndusLeads']     = $ndus['payload'];
			$sources['ndusLeads']  = $ndus['status'];
		}
		if ( ! empty( $want['ga4'] ) ) {
			$ga4              = self::resolve_ga4( $context );
			$body['ga4']      = $ga4['payload'];
			$sources['ga4']   = $ga4['status'];
		}
		if ( ! empty( $want['gsc'] ) ) {
			$gsc            = self::resolve_gsc( $context );
			$body['gsc']    = $gsc['payload'];
			$sources['gsc'] = $gsc['status'];
		}

		$body['sources']   = $sources;
		$body['fetchedAt'] = gmdate( 'c' );
		if ( $include_agency_url ) {
			$body['agencyUrl'] = self::public_origin() . '/white-label?wlk=' . rawurlencode( self::sign_token( self::AGENCY_SUBJECT ) );
		}

		$pw_cacheable   = empty( $want['promptwatch'] ) || ( $sources['promptwatch'] ?? '' ) === 'skipped' || ( ( $sources['promptwatch'] ?? '' ) === 'ok' && ( $body['promptwatch']['visibilityPct'] ?? null ) !== null && ( $body['promptwatch']['sentimentScore'] ?? null ) !== null );
		$ndus_cacheable = empty( $want['ndusLeads'] ) || ( $sources['ndusLeads'] ?? '' ) === 'ok';
		if ( $pw_cacheable && $ndus_cacheable && function_exists( 'set_transient' ) ) {
			set_transient( $cache_key, $body, self::CACHE_TTL );
		}

		return $body;
	}

	/**
	 * All-accounts overview payload shared by portal, Read API, and MCP.
	 *
	 * @param array{startDate:string,endDate:string} $dates
	 * @param bool $include_metrics When false, return directory cards only (no PromptWatch/NDUS fetches).
	 * @param bool $include_share_tokens Include portal clientToken/clientUrl (portal only).
	 * @return array<string,mixed>
	 */
	public static function resolve_accounts_payload( array $dates, bool $include_metrics = true, bool $include_share_tokens = false ): array {
		$sites = self::all_sites();
		$cards = array();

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
					$card['clientUrl']   = self::public_origin() . '/white-label/' . rawurlencode( self::client_slug_from_site( $site ) ) . '?wlk=' . rawurlencode( self::sign_token( $site_id ) );
				}
				$cards[] = $card;
			}

			return array(
				'ok'        => true,
				'period'    => $dates,
				'summary'   => array(
					'accountCount'      => count( $cards ),
					'avgVisibilityPct'  => null,
					'totalOrganicLeads' => null,
				),
				'accounts'  => $cards,
				'fetchedAt' => gmdate( 'c' ),
			);
		}

		$uncached_contexts = array();
		$cached_cards      = array();
		foreach ( $sites as $site ) {
			if ( ! is_array( $site ) ) {
				continue;
			}
			$site_id = trim( (string) ( $site['id'] ?? '' ) );
			if ( $site_id === '' ) {
				continue;
			}
			$summary_cache = 'neo_pulse_wl_card_v8_' . substr( md5( $site_id . '|' . $dates['startDate'] . '|' . $dates['endDate'] ), 0, 16 );
			$cached        = function_exists( 'get_transient' ) ? get_transient( $summary_cache ) : false;
			if ( is_array( $cached ) ) {
				$cached_cards[ $site_id ] = $cached;
			} else {
				$uncached_contexts[ $site_id ] = self::build_site_context( $site, $dates );
			}
		}

		$ndus_batch = ! empty( $uncached_contexts )
			? Neo_Pulse_App_Organic_Dashboard_Ndus_Leads::resolve_batch( $uncached_contexts )
			: array();
		$pw_batch   = ! empty( $uncached_contexts )
			? Neo_Pulse_App_Organic_Dashboard_Promptwatch_Weekly::resolve_summaries_batch( $uncached_contexts )
			: array();

		foreach ( $sites as $site ) {
			if ( ! is_array( $site ) ) {
				continue;
			}
			$site_id = trim( (string) ( $site['id'] ?? '' ) );
			if ( $site_id === '' ) {
				continue;
			}
			if ( isset( $cached_cards[ $site_id ] ) ) {
				$card = $cached_cards[ $site_id ];
				if ( ! $include_share_tokens ) {
					unset( $card['clientToken'], $card['clientUrl'] );
				}
				$cards[] = $card;
				continue;
			}
			$summary_cache = 'neo_pulse_wl_card_v8_' . substr( md5( $site_id . '|' . $dates['startDate'] . '|' . $dates['endDate'] ), 0, 16 );
			$pw_summary    = $pw_batch[ $site_id ] ?? array( 'status' => 'skipped', 'payload' => array( 'skipped' => true ) );
			$ndus          = $ndus_batch[ $site_id ] ?? array( 'status' => 'skipped', 'payload' => array( 'skipped' => true ) );
			$leads         = 0;
			$gbp_leads     = 0;
			if ( ! empty( $ndus['payload']['success'] ) && is_array( $ndus['payload']['primary'] ?? null ) ) {
				$by        = is_array( $ndus['payload']['primary']['by_source'] ?? null ) ? $ndus['payload']['primary']['by_source'] : array();
				$leads     = (int) ( $by['google_organic'] ?? 0 );
				$gbp_leads = (int) ( $by['google_business'] ?? 0 );
			}
			$pw   = is_array( $pw_summary['payload'] ?? null ) ? $pw_summary['payload'] : array();
			$card = array(
				'site'            => self::public_site_meta( $site ),
				'visibilityPct'   => $pw['visibilityPct'] ?? null,
				'visibilityDelta' => $pw['visibilityDelta'] ?? null,
				'shareOfVoicePct' => $pw['shareOfVoicePct'] ?? null,
				'sentimentScore'  => $pw['sentimentScore'] ?? null,
				'organicLeads'    => $leads,
				'gbpLeads'        => $gbp_leads,
				'sparkline'       => is_array( $pw['visibilitySeries'] ?? null ) ? $pw['visibilitySeries'] : array(),
			);
			if ( $include_share_tokens ) {
				$card['clientToken'] = self::sign_token( $site_id );
				$card['clientUrl']   = self::public_origin() . '/white-label/' . rawurlencode( self::client_slug_from_site( $site ) ) . '?wlk=' . rawurlencode( self::sign_token( $site_id ) );
			}
			$pw_card_ok = ( $pw_summary['status'] ?? '' ) === 'skipped' || ( ( $pw_summary['status'] ?? '' ) === 'ok' && ( $pw['visibilityPct'] ?? null ) !== null && ( $pw['sentimentScore'] ?? null ) !== null );
			if ( function_exists( 'set_transient' ) && ( $ndus['status'] ?? '' ) === 'ok' && $pw_card_ok ) {
				// Cache full portal card shape so portal and Read API share one transient.
				$cache_card = $card;
				$cache_card['clientToken'] = self::sign_token( $site_id );
				$cache_card['clientUrl']   = self::public_origin() . '/white-label/' . rawurlencode( self::client_slug_from_site( $site ) ) . '?wlk=' . rawurlencode( self::sign_token( $site_id ) );
				set_transient( $summary_cache, $cache_card, self::CACHE_TTL );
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
			'summary'   => array(
				'accountCount'      => count( $cards ),
				'avgVisibilityPct'  => $vis_n > 0 ? round( $vis_sum / $vis_n, 1 ) : null,
				'totalOrganicLeads' => $lead_sum,
			),
			'accounts'  => $cards,
			'fetchedAt' => gmdate( 'c' ),
		);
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
	 * GA4 Traffic Acquisition: Organic Search channel only.
	 *
	 * @param array<string,mixed> $context
	 * @return array{status:string,payload:array<string,mixed>}
	 */
	private static function resolve_ga4( array $context ): array {
		$property_id = trim( (string) ( $context['ga4_property_id'] ?? '' ) );
		$primary     = is_array( $context['primary'] ?? null ) ? $context['primary'] : array();
		if ( $property_id === '' ) {
			return array(
				'status'  => 'skipped',
				'payload' => array(
					'skipped' => true,
					'reason'  => 'missing_ga4_property_id',
					'error'   => 'GA4 property ID is required for organic traffic acquisition.',
				),
			);
		}
		$result = Neo_Pulse_App_Ga_Api::report_data(
			array(
				'propertyId'                              => $property_id,
				'startDate'                               => (string) ( $primary['startDate'] ?? '' ),
				'endDate'                                 => (string) ( $primary['endDate'] ?? '' ),
				'includeCompare'                          => false,
				'organicDashboardFastPath'                => true,
				'includeOrganicTrafficAcquisitionDaily'   => true,
				'includeOrganicTrafficAcquisitionMonthly' => false,
			)
		);
		$status = (int) ( $result['statusCode'] ?? 500 );
		$body_r = is_array( $result['body'] ?? null ) ? $result['body'] : array();
		if ( 200 === $status && ! empty( $body_r['success'] ) ) {
			$acq     = is_array( $body_r['organicTrafficAcquisition']['current'] ?? null )
				? $body_r['organicTrafficAcquisition']['current']
				: array();
			$daily   = is_array( $body_r['organicTrafficAcquisitionDaily'] ?? null )
				? $body_r['organicTrafficAcquisitionDaily']
				: array();
			return array(
				'status'  => 'ok',
				'payload' => array(
					'success'    => true,
					'propertyId' => (string) ( $body_r['propertyId'] ?? $property_id ),
					'channel'    => 'Organic Search',
					'totals'     => array(
						'sessions'                  => (int) ( $acq['sessions'] ?? 0 ),
						'engagedSessions'           => (int) ( $acq['engagedSessions'] ?? 0 ),
						'engagementRate'            => (float) ( $acq['engagementRate'] ?? 0 ),
						'averageSessionDurationSec' => (int) ( $acq['averageSessionDurationSec'] ?? 0 ),
						'eventsPerSession'          => (float) ( $acq['eventsPerSession'] ?? 0 ),
						'eventCount'                => (int) ( $acq['eventCount'] ?? 0 ),
						'keyEvents'                 => (int) ( $acq['keyEvents'] ?? 0 ),
					),
					'daily'      => $daily,
				),
			);
		}
		return array(
			'status'  => 'error',
			'payload' => array(
				'skipped' => true,
				'reason'  => 'ga4_error',
				'error'   => (string) ( $body_r['error'] ?? 'GA4 organic traffic acquisition fetch failed' ),
			),
		);
	}

	/**
	 * @param array<string,mixed> $context
	 * @return array{status:string,payload:array<string,mixed>}
	 */
	private static function resolve_gsc( array $context ): array {
		$site_url = (string) ( $context['site_url'] ?? '' );
		$primary  = is_array( $context['primary'] ?? null ) ? $context['primary'] : array();
		if ( $site_url === '' ) {
			return array(
				'status'  => 'skipped',
				'payload' => array(
					'skipped' => true,
					'reason'  => 'missing_site_url',
					'error'   => 'Site URL is required for Search Console.',
				),
			);
		}
		$gsc_body = array(
			'siteUrl'           => $site_url,
			'startDate'         => $primary['startDate'] ?? '',
			'endDate'           => $primary['endDate'] ?? '',
			'compareStartDate'  => '',
			'compareEndDate'    => '',
			'includeCompare'    => false,
			'includePagesCount' => false,
			'includeTimeseries' => true,
		);
		$result = Neo_Pulse_App_Gsc_Performance::fetch_performance_stats( $gsc_body );
		$status = (int) ( $result['statusCode'] ?? 500 );
		$body_r = is_array( $result['body'] ?? null ) ? $result['body'] : array();
		if ( 200 === $status && ! empty( $body_r['success'] ) ) {
			return array(
				'status'  => 'ok',
				'payload' => $body_r,
			);
		}
		return array(
			'status'  => 'error',
			'payload' => array(
				'skipped' => true,
				'reason'  => ! empty( $body_r['errorType'] ) ? (string) $body_r['errorType'] : 'gsc_error',
				'error'   => (string) ( $body_r['error'] ?? 'GSC performance fetch failed' ),
			),
		);
	}

	/**
	 * Return all portfolio sites in the Integrations mirror (regardless of active-site `enabled` toggle).
	 *
	 * @return array<int,array<string,mixed>>
	 */
	private static function all_sites(): array {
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
	private static function public_site_meta( array $site ): array {
		return array(
			'id'            => trim( (string) ( $site['id'] ?? '' ) ),
			'name'          => trim( (string) ( $site['name'] ?? '' ) ),
			'siteUrl'       => trim( (string) ( $site['siteUrl'] ?? '' ) ),
			'slug'          => self::client_slug_from_site( $site ),
			'clientLogoUrl' => isset( $site['clientLogoUrl'] ) ? trim( (string) $site['clientLogoUrl'] ) : null,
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
