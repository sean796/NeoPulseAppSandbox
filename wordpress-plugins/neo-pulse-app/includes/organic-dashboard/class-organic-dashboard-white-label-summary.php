<?php
/**
 * Weekly Summary email metrics: every client, 7-day window + last full calendar month
 * (compared YoY to the same month last year when available, otherwise MoM to the prior full month),
 * plus onboarding warming-phase status (added within the last 3 months).
 * Organic only (GSC, GA4, GBP, PromptWatch, NDUS leads). Google Ads stays out.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Organic_Dashboard_White_Label_Summary {

	private const WEEKLY_DAYS         = 7;
	private const MIN_MONTHLY_DAYS    = 20;
	private const LEGACY_BULK_SEED_MS = 1791924906059;

	/**
	 * @return array{statusCode:int,body:array<string,mixed>}
	 */
	public static function fetch(): array {
		$end_raw = isset( $_GET['endDate'] ) ? trim( (string) wp_unslash( $_GET['endDate'] ) ) : '';
		$end     = Neo_Pulse_App_Organic_Dashboard_White_Label::resolve_dates( null, $end_raw !== '' ? $end_raw : null )['endDate'];
		$sites   = Neo_Pulse_App_Organic_Dashboard_White_Label::all_sites();

		$week           = self::rolling_bounds( $end, self::WEEKLY_DAYS );
		$month          = self::full_month_bounds( $end );
		$warming_cutoff = self::warming_cutoff_ymd( $end );

		self::prefetch_summary_files( $sites );

		$clients = array();
		foreach ( $sites as $site ) {
			$site_id    = trim( (string) ( $site['id'] ?? '' ) );
			$ga4_days   = self::ga4_organic_days( $site_id );
			$gsc_days   = self::merged_gsc_days( $site, $site_id );
			$added_date = self::resolve_added_date( $site, $site_id );
			$warming    = $added_date !== null && $added_date >= $warming_cutoff;
			$meta       = Neo_Pulse_App_Organic_Dashboard_White_Label::public_site_meta( $site );
			$meta['addedDate'] = $added_date;

			$clients[] = array(
				'site'         => $meta,
				'addedDate'    => $added_date,
				'warmingPhase' => $warming,
				'weekly'       => self::weekly_window( $site_id, $ga4_days, $gsc_days, $week ),
				'monthly'      => self::monthly_window( $site_id, $ga4_days, $gsc_days, $month ),
			);
		}

		return array(
			'statusCode' => 200,
			'body'       => array(
				'ok'        => true,
				'endDate'   => $end,
				'clients'   => $clients,
				'fetchedAt' => gmdate( 'c' ),
			),
		);
	}

	/**
	 * Fetch catalog, sites index, and per-site daily timeseries in two parallel batches.
	 *
	 * @param list<array<string,mixed>> $sites
	 */
	private static function prefetch_summary_files( array $sites ): void {
		Neo_Pulse_App_Github_Seo_Data::prefetch_texts( array( 'catalog.json', 'sites.json' ) );
		$paths = array();
		foreach ( $sites as $site ) {
			$site_id = trim( (string) ( $site['id'] ?? '' ) );
			try {
				$resolved = Neo_Pulse_App_Github_Google_Data::resolve_folders_for_site( $site );
				if ( ! empty( $resolved['gscFolder'] ) ) {
					$paths[] = $resolved['gscFolder'] . '/gsc-daily.csv';
				}
				$gbp_folder = $resolved['gbpFolder'] ?? $resolved['gaFolder'];
				if ( ! empty( $gbp_folder ) ) {
					$paths[] = $gbp_folder . '/gbp-daily.csv';
				}
				$client = Neo_Pulse_App_Github_Seo_Data::client_by_site_id( $site_id );
			} catch ( Throwable $e ) {
				continue;
			}
			if ( ! is_array( $client ) ) {
				continue;
			}
			$p       = (array) ( $client['paths'] ?? array() );
			$paths[] = (string) ( $p['timeseries']['gsc'] ?? '' );
			$paths[] = (string) ( $p['timeseries']['ga4'] ?? '' );
			$paths[] = (string) ( $p['timeseries']['promptwatch'] ?? '' );
			$paths[] = (string) ( $p['promptwatchSnapshot'] ?? '' );
			$paths[] = (string) ( $p['monthly']['summary'] ?? '' );
		}
		Neo_Pulse_App_Github_Seo_Data::prefetch_texts( $paths );
	}

	/**
	 * @return array{start:string,end:string,priorStart:string,priorEnd:string}
	 */
	private static function rolling_bounds( string $end, int $days ): array {
		$start       = self::shift( $end, -( $days - 1 ) );
		$prior_end   = self::shift( $start, -1 );
		$prior_start = self::shift( $prior_end, -( $days - 1 ) );
		return array(
			'start'      => $start,
			'end'        => $end,
			'priorStart' => $prior_start,
			'priorEnd'   => $prior_end,
		);
	}

	/**
	 * Last full calendar month, plus both its YoY (same month last year) and MoM (prior full month) bounds.
	 * Example on 2026-12-06: current 2026-11-01..2026-11-30, yoy 2025-11-01..2025-11-30, mom 2026-10-01..2026-10-31.
	 *
	 * @return array{start:string,end:string,yoyStart:string,yoyEnd:string,momStart:string,momEnd:string}
	 */
	private static function full_month_bounds( string $end ): array {
		$ts        = strtotime( $end . ' 00:00:00 UTC' );
		$cur_end   = ( gmdate( 'Y-m-t', $ts ) === $end )
			? $end
			: gmdate( 'Y-m-d', strtotime( gmdate( 'Y-m-01', $ts ) . ' 00:00:00 UTC' ) - DAY_IN_SECONDS );
		$cur_start = substr( $cur_end, 0, 7 ) . '-01';

		$yoy_year  = (int) substr( $cur_start, 0, 4 ) - 1;
		$yoy_start = sprintf( '%04d-%s-01', $yoy_year, substr( $cur_start, 5, 2 ) );
		$yoy_end   = gmdate( 'Y-m-t', strtotime( $yoy_start . ' 00:00:00 UTC' ) );

		$mom_end   = gmdate( 'Y-m-d', strtotime( $cur_start . ' 00:00:00 UTC' ) - DAY_IN_SECONDS );
		$mom_start = substr( $mom_end, 0, 7 ) . '-01';

		return array(
			'start'    => $cur_start,
			'end'      => $cur_end,
			'yoyStart' => $yoy_start,
			'yoyEnd'   => $yoy_end,
			'momStart' => $mom_start,
			'momEnd'   => $mom_end,
		);
	}

	/** 3 calendar months prior to $end (UTC). Clients added on or after this date are in Warming phase. */
	private static function warming_cutoff_ymd( string $end ): string {
		$dt = new DateTimeImmutable( $end . ' 00:00:00', new DateTimeZone( 'UTC' ) );
		return $dt->modify( '-3 months' )->format( 'Y-m-d' );
	}

	/**
	 * Resolve when a client was added:
	 * 1) Explicit addedAt / clientSince / onboardedAt field on the site.
	 * 2) Integrations connectedAt when newer than the one-time legacy bulk seed (2026-10-13).
	 * 3) Earliest tracked history date in neo-pulse-seo-data (catalog calendarBounds or sites.json bounds).
	 *
	 * @param array<string,mixed> $site
	 */
	private static function resolve_added_date( array $site, string $site_id ): ?string {
		foreach ( array( 'addedAt', 'clientSince', 'onboardedAt' ) as $key ) {
			if ( isset( $site[ $key ] ) ) {
				$parsed = self::parse_date_value( $site[ $key ] );
				if ( $parsed !== null ) {
					return $parsed;
				}
			}
		}

		if ( isset( $site['connectedAt'] ) && is_numeric( $site['connectedAt'] ) ) {
			$ms = (int) $site['connectedAt'];
			if ( $ms > self::LEGACY_BULK_SEED_MS ) {
				return gmdate( 'Y-m-d', (int) floor( $ms / 1000 ) );
			}
		}

		$earliest = null;
		try {
			$client = Neo_Pulse_App_Github_Seo_Data::client_by_site_id( $site_id );
			$min    = is_array( $client ) ? ( $client['calendarBounds']['minDate'] ?? null ) : null;
			if ( is_string( $min ) && preg_match( '/^\d{4}-\d{2}-\d{2}$/', $min ) ) {
				$earliest = $min;
			}
		} catch ( Throwable $e ) {
			// Fall through to sites.json bounds.
		}

		try {
			$resolved = Neo_Pulse_App_Github_Google_Data::resolve_folders_for_site( $site );
			foreach ( (array) ( $resolved['bounds'] ?? array() ) as $b ) {
				$m = is_array( $b ) ? ( $b['minDate'] ?? null ) : null;
				if ( is_string( $m ) && preg_match( '/^\d{4}-\d{2}-\d{2}$/', $m ) ) {
					if ( $earliest === null || $m < $earliest ) {
						$earliest = $m;
					}
				}
			}
		} catch ( Throwable $e ) {
			// Keep whatever catalog gave us.
		}

		return $earliest;
	}

	/** @param mixed $raw */
	private static function parse_date_value( $raw ): ?string {
		if ( is_string( $raw ) ) {
			$s = trim( $raw );
			if ( preg_match( '/^\d{4}-\d{2}-\d{2}/', $s ) ) {
				return substr( $s, 0, 10 );
			}
		}
		if ( is_numeric( $raw ) ) {
			$n = (float) $raw;
			if ( $n > 100000000000 ) {
				return gmdate( 'Y-m-d', (int) floor( $n / 1000 ) );
			}
			if ( $n > 1000000000 ) {
				return gmdate( 'Y-m-d', (int) floor( $n ) );
			}
		}
		return null;
	}

	/**
	 * Merge daily GSC rows across domain gsc-daily.csv and clients/<slug>/timeseries/gsc-daily.jsonl,
	 * keyed by YYYY-MM-DD so partial domain CSVs (e.g. 7 recent days) never hide a full month in JSONL.
	 *
	 * @param array<string,mixed> $site
	 * @return array<string,array{clicks:int,impressions:int,avgPosition:float}>
	 */
	private static function merged_gsc_days( array $site, string $site_id ): array {
		$days = array();

		try {
			$client = Neo_Pulse_App_Github_Seo_Data::client_by_site_id( $site_id );
			$jpath  = is_array( $client ) ? (string) ( $client['paths']['timeseries']['gsc'] ?? '' ) : '';
			if ( $jpath !== '' ) {
				foreach ( Neo_Pulse_App_Github_Seo_Data::get_jsonl( $jpath ) as $r ) {
					$date = trim( (string) ( $r['date'] ?? '' ) );
					if ( ! preg_match( '/^\d{4}-\d{2}-\d{2}$/', $date ) ) {
						continue;
					}
					$days[ $date ] = array(
						'clicks'      => (int) ( $r['clicks'] ?? 0 ),
						'impressions' => (int) ( $r['impressions'] ?? 0 ),
						'avgPosition' => (float) ( $r['avgPosition'] ?? 0 ),
					);
				}
			}
		} catch ( Throwable $e ) {
			// Continue with domain CSV if present.
		}

		try {
			$resolved = Neo_Pulse_App_Github_Google_Data::resolve_folders_for_site( $site );
			$folder   = $resolved['gscFolder'] ?? null;
			if ( is_string( $folder ) && $folder !== '' ) {
				$raw = Neo_Pulse_App_Github_Seo_Data::get_text( $folder . '/gsc-daily.csv' );
				if ( is_string( $raw ) && trim( $raw ) !== '' ) {
					$csv_rows = self::parse_gsc_csv( $raw );
					foreach ( $csv_rows as $date => $row ) {
						$days[ $date ] = $row;
					}
				}
			}
		} catch ( Throwable $e ) {
			// Keep JSONL rows.
		}

		return $days;
	}

	/**
	 * @return array<string,array{clicks:int,impressions:int,avgPosition:float}>
	 */
	private static function parse_gsc_csv( string $raw ): array {
		$lines = preg_split( "/\r\n|\n|\r/", $raw );
		if ( ! is_array( $lines ) || count( $lines ) < 2 ) {
			return array();
		}
		$headers = array_map( 'trim', str_getcsv( (string) array_shift( $lines ) ) );
		$di      = array_search( 'date', $headers, true );
		$ci      = array_search( 'clicks', $headers, true );
		$ii      = array_search( 'impressions', $headers, true );
		$pi      = array_search( 'position', $headers, true );
		if ( $di === false || $ci === false ) {
			return array();
		}
		$out = array();
		foreach ( $lines as $line ) {
			$line = trim( (string) $line );
			if ( $line === '' ) {
				continue;
			}
			$cells = str_getcsv( $line );
			$date  = isset( $cells[ $di ] ) ? trim( (string) $cells[ $di ] ) : '';
			if ( ! preg_match( '/^\d{4}-\d{2}-\d{2}$/', $date ) ) {
				continue;
			}
			// Keep first property row per date so multi-property staging CSVs are never double-counted.
			if ( isset( $out[ $date ] ) ) {
				continue;
			}
			$out[ $date ] = array(
				'clicks'      => (int) ( $cells[ $ci ] ?? 0 ),
				'impressions' => $ii !== false ? (int) ( $cells[ $ii ] ?? 0 ) : 0,
				'avgPosition' => $pi !== false ? (float) ( $cells[ $pi ] ?? 0 ) : 0.0,
			);
		}
		return $out;
	}

	/**
	 * Aggregate merged daily GSC rows over [$start, $end]. Returns null if covered days < $min_days.
	 *
	 * @param array<string,array{clicks:int,impressions:int,avgPosition:float}> $days
	 * @return array{clicks:int,impressions:int,avgPosition:float}|null
	 */
	private static function gsc_from_days( array $days, string $start, string $end, int $min_days ): ?array {
		$count  = 0;
		$clicks = 0;
		$impr   = 0;
		$pos    = 0.0;
		foreach ( $days as $date => $row ) {
			if ( $date < $start || $date > $end ) {
				continue;
			}
			$count++;
			$clicks += $row['clicks'];
			$impr   += $row['impressions'];
			$pos    += $row['avgPosition'] * $row['impressions'];
		}
		if ( $count < $min_days ) {
			return null;
		}
		return array(
			'clicks'      => $clicks,
			'impressions' => $impr,
			'avgPosition' => $impr > 0 ? round( $pos / $impr, 1 ) : 0.0,
		);
	}

	/**
	 * Read daily GA4 Organic Search rows from GitHub clients/<slug>/timeseries/ga4-daily.jsonl.
	 * Uses only the organic timeseries JSONL (never domain ga-daily.csv, which includes paid/all traffic).
	 *
	 * @return array<string,array{sessions:int,keyEvents:int}>
	 */
	private static function ga4_organic_days( string $site_id ): array {
		$days = array();
		try {
			$client = Neo_Pulse_App_Github_Seo_Data::client_by_site_id( $site_id );
			$jpath  = is_array( $client ) ? (string) ( $client['paths']['timeseries']['ga4'] ?? '' ) : '';
			if ( $jpath === '' ) {
				return $days;
			}
			foreach ( Neo_Pulse_App_Github_Seo_Data::get_jsonl( $jpath ) as $r ) {
				$date = trim( (string) ( $r['date'] ?? '' ) );
				if ( ! preg_match( '/^\d{4}-\d{2}-\d{2}$/', $date ) ) {
					continue;
				}
				$days[ $date ] = array(
					'sessions'  => (int) ( $r['sessions'] ?? 0 ),
					'keyEvents' => (int) ( $r['keyEvents'] ?? 0 ),
				);
			}
		} catch ( Throwable $e ) {
			return array();
		}
		return $days;
	}

	/**
	 * Aggregate GA4 organic daily rows over [$start, $end].
	 * When $require_full_month is true, requires the site's earliest GA4 date <= $start so partial-month
	 * onboardings never masquerade as full months while low-traffic full months (zero-session days omitted
	 * by GA4) still qualify.
	 *
	 * @param array<string,array{sessions:int,keyEvents:int}> $days
	 * @return array{sessions:int,keyEvents:int}|null
	 */
	private static function ga4_from_days( array $days, string $start, string $end, bool $require_full_month ): ?array {
		if ( empty( $days ) ) {
			return null;
		}
		if ( $require_full_month ) {
			$earliest = min( array_keys( $days ) );
			if ( ! is_string( $earliest ) || $earliest > $start ) {
				return null;
			}
		}
		$count     = 0;
		$sessions  = 0;
		$keyEvents = 0;
		foreach ( $days as $date => $row ) {
			if ( $date < $start || $date > $end ) {
				continue;
			}
			$count++;
			$sessions  += $row['sessions'];
			$keyEvents += $row['keyEvents'];
		}
		if ( $count === 0 ) {
			return null;
		}
		return array(
			'sessions'  => $sessions,
			'keyEvents' => $keyEvents,
		);
	}

	/**
	 * @param array<string,array{sessions:int,keyEvents:int}>                   $ga4_days
	 * @param array<string,array{clicks:int,impressions:int,avgPosition:float}> $gsc_days
	 * @param array{start:string,end:string,priorStart:string,priorEnd:string}  $week
	 * @return array<string,mixed>
	 */
	private static function weekly_window( string $site_id, array $ga4_days, array $gsc_days, array $week ): array {
		$ga4_cur   = self::ga4_from_days( $ga4_days, $week['start'], $week['end'], false );
		$ga4_prior = self::ga4_from_days( $ga4_days, $week['priorStart'], $week['priorEnd'], false );
		$gsc_cur   = self::gsc_from_days( $gsc_days, $week['start'], $week['end'], 1 );
		$gsc_prior = self::gsc_from_days( $gsc_days, $week['priorStart'], $week['priorEnd'], 1 );
		return array(
			'startDate'      => $week['start'],
			'endDate'        => $week['end'],
			'priorStartDate' => $week['priorStart'],
			'priorEndDate'   => $week['priorEnd'],
			'gsc'            => self::pair( $gsc_cur, $gsc_prior ),
			'ga4'            => self::pair( $ga4_cur, $ga4_prior ),
			'gbp'            => self::pair( self::gbp( $site_id, $week['start'], $week['end'] ), self::gbp( $site_id, $week['priorStart'], $week['priorEnd'] ) ),
			'ai'             => self::ai( $site_id, $week['start'], $week['end'] ),
			'leads'          => self::pair( self::leads( $site_id, $week['start'], $week['end'] ), self::leads( $site_id, $week['priorStart'], $week['priorEnd'] ) ),
		);
	}

	/**
	 * Last full calendar month compared YoY (same month last year) when GA4 full-month data exists
	 * for both periods, otherwise MoM (prior full calendar month).
	 *
	 * @param array<string,array{sessions:int,keyEvents:int}>                                                $ga4_days
	 * @param array<string,array{clicks:int,impressions:int,avgPosition:float}>                              $gsc_days
	 * @param array{start:string,end:string,yoyStart:string,yoyEnd:string,momStart:string,momEnd:string}     $month
	 * @return array<string,mixed>
	 */
	private static function monthly_window( string $site_id, array $ga4_days, array $gsc_days, array $month ): array {
		$ga4_cur = self::ga4_from_days( $ga4_days, $month['start'], $month['end'], true );
		$ga4_yoy = self::ga4_from_days( $ga4_days, $month['yoyStart'], $month['yoyEnd'], true );
		$ga4_mom = self::ga4_from_days( $ga4_days, $month['momStart'], $month['momEnd'], true );

		$use_yoy     = ( $ga4_cur !== null && $ga4_yoy !== null );
		$prior_start = $use_yoy ? $month['yoyStart'] : $month['momStart'];
		$prior_end   = $use_yoy ? $month['yoyEnd'] : $month['momEnd'];
		$ga4_prior   = $use_yoy ? $ga4_yoy : $ga4_mom;

		$gsc_cur   = self::gsc_from_days( $gsc_days, $month['start'], $month['end'], self::MIN_MONTHLY_DAYS );
		$gsc_prior = self::gsc_from_days( $gsc_days, $prior_start, $prior_end, self::MIN_MONTHLY_DAYS );

		return array(
			'startDate'      => $month['start'],
			'endDate'        => $month['end'],
			'priorStartDate' => $prior_start,
			'priorEndDate'   => $prior_end,
			'comparison'     => $use_yoy ? 'yoy' : 'mom',
			'gsc'            => self::pair( $gsc_cur, $gsc_prior ),
			'ga4'            => self::pair( $ga4_cur, $ga4_prior ),
			'gbp'            => self::pair( self::gbp( $site_id, $month['start'], $month['end'] ), self::gbp( $site_id, $prior_start, $prior_end ) ),
			'ai'             => self::ai( $site_id, $month['start'], $month['end'] ),
			'leads'          => self::pair( self::leads( $site_id, $month['start'], $month['end'] ), self::leads( $site_id, $prior_start, $prior_end ) ),
		);
	}

	/**
	 * Null when the current window has no data, so missing data never reads as a drop to zero.
	 *
	 * @param array<string,mixed>|null $current
	 * @param array<string,mixed>|null $prior
	 * @return array{current:array<string,mixed>,prior:?array<string,mixed>}|null
	 */
	private static function pair( ?array $current, ?array $prior ): ?array {
		return $current === null ? null : array(
			'current' => $current,
			'prior'   => $prior,
		);
	}

	/** @return array<string,mixed>|null */
	private static function gbp( string $site_id, string $start, string $end ): ?array {
		$p = Neo_Pulse_App_White_Label_Store::gbp_payload( $site_id, $start, $end )['payload'];
		$t = is_array( $p['totals'] ?? null ) ? $p['totals'] : null;
		if ( empty( $p['success'] ) || $t === null ) {
			return null;
		}
		return array(
			'impressions'   => (int) ( $t['searchImpressions'] ?? 0 ) + (int) ( $t['mapsImpressions'] ?? 0 ),
			'calls'         => (int) ( $t['callClicks'] ?? 0 ),
			'websiteClicks' => (int) ( $t['websiteClicks'] ?? 0 ),
			'directions'    => (int) ( $t['directionRequests'] ?? 0 ),
		);
	}

	/** PromptWatch already compares against the window before. @return array<string,mixed>|null */
	private static function ai( string $site_id, string $start, string $end ): ?array {
		$p = Neo_Pulse_App_White_Label_Store::promptwatch_payload( $site_id, $start, $end )['payload'];
		if ( empty( $p['success'] ) || ! isset( $p['visibilityPct'] ) || ! is_numeric( $p['visibilityPct'] ) ) {
			return null;
		}
		return array(
			'visibilityPct'   => round( (float) $p['visibilityPct'], 1 ),
			'visibilityDelta' => is_numeric( $p['visibilityDelta'] ?? null ) ? round( (float) $p['visibilityDelta'], 1 ) : null,
			'shareOfVoicePct' => is_numeric( $p['shareOfVoicePct'] ?? null ) ? round( (float) $p['shareOfVoicePct'], 1 ) : null,
		);
	}

	/**
	 * Leads only from a snapshot whose period matches exactly.
	 *
	 * @return array<string,mixed>|null
	 */
	private static function leads( string $site_id, string $start, string $end ): ?array {
		try {
			$client = Neo_Pulse_App_Github_Seo_Data::client_by_site_id( $site_id );
			$snap   = is_array( $client ) ? Neo_Pulse_App_Github_Seo_Data::snapshot_for_period( $client, $start, $end ) : null;
		} catch ( Throwable $e ) {
			return null;
		}
		$ndus = is_array( $snap['ndusLeads'] ?? null ) ? $snap['ndusLeads'] : null;
		if ( $ndus === null || empty( $ndus['success'] ) ) {
			return null;
		}
		$by = is_array( $ndus['primary']['by_source'] ?? null ) ? $ndus['primary']['by_source'] : array();
		return array(
			'total'   => (int) ( $ndus['primary']['leads'] ?? 0 ),
			'organic' => (int) ( $by['google_organic'] ?? 0 ),
			'gbp'     => (int) ( $by['google_business'] ?? 0 ),
		);
	}

	private static function shift( string $ymd, int $days ): string {
		return gmdate( 'Y-m-d', strtotime( $ymd . ' 00:00:00 UTC' ) + $days * DAY_IN_SECONDS );
	}
}
