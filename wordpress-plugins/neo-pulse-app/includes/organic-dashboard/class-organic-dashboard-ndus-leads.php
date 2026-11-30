<?php
/**
 * NDUS SEO leads for the Organic Performance Report (organic/non-paid sources only).
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Organic_Dashboard_Ndus_Leads {

	/** @var list<string> Google search + Google Business Profile (split into separate tables on client). */
	public const ORGANIC_SEO_SOURCES = array(
		'google_organic',
		'google_business',
	);

	/**
	 * @param array<string,mixed> $context Bundle fetch context.
	 * @return array{status:string,payload:array<string,mixed>}
	 */
	public static function resolve( array $context ): array {
		$site_url        = (string) ( $context['site_url'] ?? '' );
		$primary         = is_array( $context['primary'] ?? null ) ? $context['primary'] : array();
		$compare         = is_array( $context['compare'] ?? null ) ? $context['compare'] : array();
		$include_compare = ! empty( $context['include_compare'] );

		if ( $site_url === '' ) {
			return array(
				'status'  => 'skipped',
				'payload' => array(
					'skipped' => true,
					'reason'  => 'missing_site_url',
					'error'   => 'Site URL is required for SEO leads.',
				),
			);
		}

		$from = (string) ( $primary['startDate'] ?? '' );
		$to   = (string) ( $primary['endDate'] ?? '' );
		if ( $from === '' || $to === '' ) {
			return array(
				'status'  => 'skipped',
				'payload' => array(
					'skipped' => true,
					'reason'  => 'missing_dates',
					'error'   => 'Primary date range is required for SEO leads.',
				),
			);
		}

		$request = array(
			'siteUrl' => $site_url,
			'from'    => $from,
			'to'      => $to,
		);
		if ( $include_compare ) {
			$request['compareFrom'] = (string) ( $compare['startDate'] ?? '' );
			$request['compareTo']   = (string) ( $compare['endDate'] ?? '' );
		}
		if ( ! empty( $context['include_daily'] ) ) {
			$request['includeDaily'] = true;
		}

		if ( self::can_resolve_in_process() ) {
			return self::resolve_in_process( $request );
		}

		$body = is_array( $context['body'] ?? null ) ? $context['body'] : array();
		return self::resolve_remote( $request, $body );
	}

	/**
	 * Resolve NDUS SEO leads for multiple sites in parallel via curl_multi.
	 *
	 * @param array<string,array<string,mixed>> $contexts Keyed by site_id.
	 * @return array<string,array{status:string,payload:array<string,mixed>}>
	 */
	public static function resolve_batch( array $contexts ): array {
		$results = array();
		if ( empty( $contexts ) ) {
			return $results;
		}
		if ( self::can_resolve_in_process() || ! function_exists( 'curl_multi_init' ) || ! function_exists( 'curl_init' ) ) {
			foreach ( $contexts as $key => $ctx ) {
				$results[ $key ] = self::resolve( $ctx );
			}
			return $results;
		}

		$url  = Neo_Pulse_App_Secrets::ndus_leads_report_url();
		$user = Neo_Pulse_App_Secrets::ndus_leads_user();
		$pass = Neo_Pulse_App_Secrets::ndus_leads_app_password();
		if ( $url === '' || $user === '' || $pass === '' ) {
			foreach ( $contexts as $key => $ctx ) {
				$results[ $key ] = self::resolve( $ctx );
			}
			return $results;
		}

		$auth_header = 'Basic ' . base64_encode( $user . ':' . $pass );
		$chunks      = array_chunk( $contexts, 3, true );

		foreach ( $chunks as $chunk ) {
			$mh      = curl_multi_init();
			$handles = array();

			foreach ( $chunk as $key => $ctx ) {
				$site_url = (string) ( $ctx['site_url'] ?? '' );
				$primary  = is_array( $ctx['primary'] ?? null ) ? $ctx['primary'] : array();
				$from     = (string) ( $primary['startDate'] ?? '' );
				$to       = (string) ( $primary['endDate'] ?? '' );
				if ( $site_url === '' || $from === '' || $to === '' ) {
					$results[ $key ] = self::resolve( $ctx );
					continue;
				}
				$ch = curl_init( $url );
				curl_setopt_array(
					$ch,
					array(
						CURLOPT_POST           => true,
						CURLOPT_POSTFIELDS     => wp_json_encode(
							array(
								'siteUrl' => $site_url,
								'from'    => $from,
								'to'      => $to,
							)
						),
						CURLOPT_RETURNTRANSFER => true,
						CURLOPT_TIMEOUT        => 20,
						CURLOPT_HTTPHEADER     => array(
							'Content-Type: application/json',
							'Authorization: ' . $auth_header,
						),
					)
				);
				curl_multi_add_handle( $mh, $ch );
				$handles[ $key ] = $ch;
			}

			$running = null;
			do {
				$status = curl_multi_exec( $mh, $running );
				if ( $running && CURLM_OK === $status ) {
					curl_multi_select( $mh, 0.2 );
				}
			} while ( $running > 0 && CURLM_OK === $status );

			foreach ( $handles as $key => $ch ) {
				$raw  = curl_multi_getcontent( $ch );
				$code = (int) curl_getinfo( $ch, CURLINFO_HTTP_CODE );
				curl_multi_remove_handle( $mh, $ch );
				curl_close( $ch );
				$data = is_string( $raw ) ? json_decode( $raw, true ) : null;
				if ( $code >= 200 && $code < 300 && is_array( $data ) && ! empty( $data['success'] ) && empty( $data['skipped'] ) ) {
					$results[ $key ] = array(
						'status'  => 'ok',
						'payload' => self::filter_organic_payload( $data ),
					);
				} else {
					$results[ $key ] = array(
						'status'  => 'skipped',
						'payload' => array(
							'skipped' => true,
							'reason'  => is_array( $data ) && ! empty( $data['reason'] ) ? (string) $data['reason'] : 'ndus_unavailable',
							'error'   => is_array( $data ) && ! empty( $data['error'] ) ? (string) $data['error'] : 'SEO leads unavailable.',
						),
					);
				}
			}
			curl_multi_close( $mh );
		}

		return $results;
	}

	private static function can_resolve_in_process(): bool {
		return function_exists( 'ndus_leads_rows' )
			&& function_exists( 'ndus_sites' )
			&& function_exists( 'ndus_leads_report' );
	}

	/**
	 * @param array<string,mixed> $request Report body.
	 * @return array{status:string,payload:array<string,mixed>}
	 */
	private static function resolve_in_process( array $request ): array {
		$site_url = (string) ( $request['siteUrl'] ?? '' );
		$from     = (string) $request['from'];
		$to       = (string) $request['to'];
		$id       = self::find_site_id_by_url( $site_url, $from, $to );
		if ( $id === '' ) {
			return array(
				'status'  => 'skipped',
				'payload' => array(
					'skipped' => true,
					'reason'  => 'ndus_site_not_found',
					'error'   => 'No NDUS site matches this URL.',
				),
			);
		}

		$report = ndus_leads_report( $id );
		if ( ! $report ) {
			return array(
				'status'  => 'skipped',
				'payload' => array(
					'skipped' => true,
					'reason'  => 'ndus_empty',
					'error'   => 'This site is not sending lead counts to Neo Digital.',
				),
			);
		}

		$sites = ndus_sites();
		$site  = isset( $sites[ $id ] ) && is_array( $sites[ $id ] ) ? $sites[ $id ] : array();
		$name  = function_exists( 'ndus_site_name' ) ? ndus_site_name( $site ) : (string) ( $site['site'] ?? $id );

		$primary_rows = ndus_leads_rows( $from, $to, $id );
		$primary      = self::aggregate_leads( $primary_rows );

		$payload = array(
			'success'     => true,
			'siteId'      => $id,
			'siteName'    => html_entity_decode( (string) $name, ENT_QUOTES | ENT_HTML5, 'UTF-8' ),
			'siteUrl'     => (string) ( $site['site'] ?? $site_url ),
			'organicOnly' => true,
			'primary'     => $primary,
			'labels'      => function_exists( 'ndus_lead_sources' ) ? ndus_lead_sources() : array(),
			'from'        => $from,
			'to'          => $to,
		);

		$c_from = (string) ( $request['compareFrom'] ?? '' );
		$c_to   = (string) ( $request['compareTo'] ?? '' );
		if ( $c_from !== '' && $c_to !== '' && $c_from <= $c_to ) {
			$payload['compare']     = self::aggregate_leads( ndus_leads_rows( $c_from, $c_to, $id ) );
			$payload['compareFrom'] = $c_from;
			$payload['compareTo']   = $c_to;
		}
		if ( ! empty( $request['includeDaily'] ) ) {
			$payload['daily'] = self::daily_rows( $primary_rows );
		}

		return array(
			'status'  => 'ok',
			'payload' => $payload,
		);
	}

	/**
	 * Daily organic/GBP rows, same shape as the MU plugin `includeDaily` response.
	 *
	 * @param array<int,array<string,mixed>> $rows NDUS day rows.
	 * @return list<array{date:string,organicLeads:int,gbpLeads:int,spam:int,by_form:array<string,int>}>
	 */
	private static function daily_rows( array $rows ): array {
		$out = array();
		foreach ( $rows as $row ) {
			if ( ! is_array( $row ) ) {
				continue;
			}
			$date = substr( trim( (string) ( $row['date'] ?? $row['day'] ?? '' ) ), 0, 10 );
			if ( ! preg_match( '/^\d{4}-\d{2}-\d{2}$/', $date ) ) {
				continue;
			}
			$by_source = is_array( $row['by_source'] ?? null ) ? $row['by_source'] : array();
			$organic   = (int) ( $by_source['google_organic'] ?? 0 );
			$gbp       = (int) ( $by_source['google_business'] ?? 0 );
			$by_form   = array();
			if ( ( $organic + $gbp ) > 0 && is_array( $row['by_form'] ?? null ) ) {
				foreach ( $row['by_form'] as $form => $n ) {
					if ( (int) $n > 0 ) {
						$by_form[ (string) $form ] = (int) $n;
					}
				}
			}
			$out[] = array(
				'date'         => $date,
				'organicLeads' => $organic,
				'gbpLeads'     => $gbp,
				'spam'         => (int) ( $row['spam'] ?? 0 ),
				'by_form'      => $by_form,
			);
		}
		return $out;
	}

	/**
	 * @param array<string,mixed> $request Report body.
	 * @param array<string,mixed> $body    Original fetch-part body (optional fallback credentials).
	 * @return array{status:string,payload:array<string,mixed>}
	 */
	private static function resolve_remote( array $request, array $body = array() ): array {
		$url  = Neo_Pulse_App_Secrets::ndus_leads_report_url();
		$user = Neo_Pulse_App_Secrets::ndus_leads_user();
		$pass = Neo_Pulse_App_Secrets::ndus_leads_app_password();
		if ( $user === '' && ! empty( $body['ndusLeadsUser'] ) ) {
			$user = trim( (string) $body['ndusLeadsUser'] );
		}
		if ( $pass === '' && ! empty( $body['ndusLeadsAppPassword'] ) ) {
			$pass = trim( (string) $body['ndusLeadsAppPassword'] );
		}

		if ( $url === '' || $user === '' || $pass === '' ) {
			return array(
				'status'  => 'skipped',
				'payload' => array(
					'skipped' => true,
					'reason'  => 'ndus_unavailable',
					'error'   => 'NDUS leads hub is not configured (set NEO_PULSE_APP_NDUS_LEADS_* secrets).',
				),
			);
		}

		$response = wp_remote_post(
			$url,
			array(
				'timeout' => 30,
				'headers' => array(
					'Content-Type'  => 'application/json',
					'Authorization' => 'Basic ' . base64_encode( $user . ':' . $pass ),
				),
				'body'    => wp_json_encode( $request ),
			)
		);

		if ( is_wp_error( $response ) ) {
			return array(
				'status'  => 'error',
				'payload' => array(
					'skipped' => true,
					'reason'  => 'ndus_unavailable',
					'error'   => $response->get_error_message(),
				),
			);
		}

		$code = (int) wp_remote_retrieve_response_code( $response );
		$data = json_decode( (string) wp_remote_retrieve_body( $response ), true );
		if ( ! is_array( $data ) ) {
			return array(
				'status'  => 'error',
				'payload' => array(
					'skipped' => true,
					'reason'  => 'ndus_unavailable',
					'error'   => 'NDUS leads report returned invalid JSON.',
				),
			);
		}

		if ( 401 === $code || 403 === $code ) {
			return array(
				'status'  => 'error',
				'payload' => array(
					'skipped' => true,
					'reason'  => 'ndus_auth_failed',
					'error'   => (string) ( $data['error'] ?? $data['message'] ?? 'NDUS leads auth failed.' ),
				),
			);
		}

		if ( ! empty( $data['skipped'] ) || empty( $data['success'] ) ) {
			$reason = (string) ( $data['reason'] ?? 'ndus_empty' );
			return array(
				'status'  => 'skipped',
				'payload' => array(
					'skipped' => true,
					'reason'  => $reason,
					'error'   => (string) ( $data['error'] ?? $data['message'] ?? 'SEO leads unavailable.' ),
				),
			);
		}

		if ( $code < 200 || $code >= 300 ) {
			return array(
				'status'  => 'error',
				'payload' => array(
					'skipped' => true,
					'reason'  => 'ndus_unavailable',
					'error'   => (string) ( $data['error'] ?? $data['message'] ?? ( 'NDUS HTTP ' . $code ) ),
				),
			);
		}

		return array(
			'status'  => 'ok',
			'payload' => self::filter_organic_payload( $data ),
		);
	}

	/**
	 * Keep only allowed organic SEO + GBP sources (`google_organic`, `google_business`) so
	 * totals and breakdowns match exactly with zero direct/referral/paid bleed.
	 *
	 * @param array<string,mixed> $data
	 * @return array<string,mixed>
	 */
	private static function filter_organic_payload( array $data ): array {
		foreach ( array( 'primary', 'compare' ) as $slot ) {
			if ( ! isset( $data[ $slot ] ) || ! is_array( $data[ $slot ] ) ) {
				continue;
			}
			$period    = $data[ $slot ];
			$by_source = is_array( $period['by_source'] ?? null ) ? $period['by_source'] : array();
			$kept      = array();
			$total     = 0;
			foreach ( self::ORGANIC_SEO_SOURCES as $allowed_key ) {
				$n = isset( $by_source[ $allowed_key ] ) ? (int) $by_source[ $allowed_key ] : 0;
				if ( $n > 0 ) {
					$kept[ $allowed_key ] = $n;
					$total               += $n;
				}
			}
			$had_other = false;
			foreach ( $by_source as $k => $v ) {
				if ( (int) $v > 0 && ! in_array( (string) $k, self::ORGANIC_SEO_SOURCES, true ) ) {
					$had_other = true;
					break;
				}
			}
			$period['leads']     = $total;
			$period['by_source'] = $kept;
			if ( $had_other ) {
				// Remote by_form aggregates across non-organic sources too; omit when mixed so totals never diverge.
				$period['by_form'] = array();
			}
			$data[ $slot ] = $period;
		}
		return $data;
	}

	/**
	 * @param string $site_url Property URL.
	 * @param string $from     YYYY-MM-DD.
	 * @param string $to       YYYY-MM-DD.
	 */
	private static function find_site_id_by_url( string $site_url, string $from = '', string $to = '' ): string {
		if ( function_exists( 'ndus_mu_find_site_id_by_url' ) ) {
			return (string) ndus_mu_find_site_id_by_url( $site_url, $from, $to );
		}
		$want = self::host_key( $site_url );
		if ( $want === '' || ! function_exists( 'ndus_sites' ) ) {
			return '';
		}
		foreach ( ndus_sites() as $id => $site ) {
			if ( ! is_array( $site ) || ! empty( $site['revoked'] ) ) {
				continue;
			}
			$url = (string) ( $site['site'] ?? '' );
			if ( $url !== '' && self::host_key( $url ) === $want ) {
				return (string) $id;
			}
		}
		return '';
	}

	private static function host_key( string $url ): string {
		$host = strtolower( (string) wp_parse_url( $url, PHP_URL_HOST ) );
		if ( $host === '' ) {
			$host = strtolower( (string) preg_replace( '#^https?://#i', '', trim( $url ) ) );
			$host = (string) preg_replace( '#/.*$#', '', $host );
		}
		if ( 0 === strpos( $host, 'www.' ) ) {
			$host = substr( $host, 4 );
		}
		return $host;
	}

	/**
	 * @param array<int,array<string,mixed>> $rows Day rows.
	 * @return array{leads:int,spam:int,by_source:array<string,int>,by_form:array<string,int>}
	 */
	public static function aggregate_leads( array $rows ): array {
		if ( function_exists( 'ndus_mu_aggregate_leads' ) ) {
			$agg = ndus_mu_aggregate_leads( $rows );
			return array(
				'leads'     => (int) ( $agg['leads'] ?? 0 ),
				'spam'      => (int) ( $agg['spam'] ?? 0 ),
				'by_source' => is_array( $agg['by_source'] ?? null ) ? $agg['by_source'] : array(),
				'by_form'   => is_array( $agg['by_form'] ?? null ) ? $agg['by_form'] : array(),
			);
		}

		$allow = array_fill_keys( self::ORGANIC_SEO_SOURCES, true );
		$out   = array(
			'leads'     => 0,
			'spam'      => 0,
			'by_source' => array(),
			'by_form'   => array(),
		);
		foreach ( $rows as $row ) {
			$out['spam'] += (int) ( $row['spam'] ?? 0 );
			$by_source   = is_array( $row['by_source'] ?? null ) ? $row['by_source'] : array();
			$by_form     = is_array( $row['by_form'] ?? null ) ? $row['by_form'] : array();
			$day_organic = 0;
			$all_allowed = true;
			foreach ( $by_source as $key => $n ) {
				$n = (int) $n;
				if ( $n <= 0 ) {
					continue;
				}
				if ( empty( $allow[ $key ] ) ) {
					$all_allowed = false;
					continue;
				}
				$day_organic                       += $n;
				$out['by_source'][ (string) $key ] = ( $out['by_source'][ (string) $key ] ?? 0 ) + $n;
			}
			$out['leads'] += $day_organic;
			if ( $all_allowed && $day_organic > 0 ) {
				foreach ( $by_form as $key => $n ) {
					$out['by_form'][ (string) $key ] = ( $out['by_form'][ (string) $key ] ?? 0 ) + (int) $n;
				}
			}
		}
		arsort( $out['by_source'] );
		arsort( $out['by_form'] );
		return $out;
	}
}
