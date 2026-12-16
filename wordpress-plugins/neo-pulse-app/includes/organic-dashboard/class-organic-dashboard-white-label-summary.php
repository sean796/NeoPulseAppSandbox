<?php
/**
 * Weekly Summary email metrics: every client, 7-day window + last full calendar month
 * compared month-over-month to the previous full calendar month (e.g. Nov vs Oct),
 * plus onboarding warming-phase status (added within the last 3 months).
 * Organic only (GA4, GSC, GBP, PromptWatch, NDUS leads). Google Ads stays out.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Organic_Dashboard_White_Label_Summary {

	private const WEEKLY_DAYS         = 7;
	private const MIN_MONTHLY_DAYS    = 20;
	private const LEGACY_BULK_SEED_MS = 1791924906059;
	private const RESPONSE_CACHE_TTL  = 300;

	/**
	 * @return array{statusCode:int,body:array<string,mixed>}
	 */
	public static function fetch(): array {
		$end_raw = isset( $_GET['endDate'] ) ? trim( (string) wp_unslash( $_GET['endDate'] ) ) : '';
		$end     = Neo_Pulse_App_Organic_Dashboard_White_Label::resolve_dates( null, $end_raw !== '' ? $end_raw : null )['endDate'];
		$sites   = Neo_Pulse_App_Organic_Dashboard_White_Label::all_sites();

		$site_ids = array();
		foreach ( $sites as $site ) {
			$id = trim( (string) ( $site['id'] ?? '' ) );
			if ( $id !== '' ) {
				$site_ids[] = $id;
			}
		}
		sort( $site_ids );
		$cache_key = 'npsd_wl_wsum_ga_' . md5( 'trend-v2:' . $end . ':' . implode( ',', $site_ids ) );
		$cached    = get_transient( $cache_key );
		if ( is_array( $cached ) && ! empty( $cached['ok'] ) && isset( $cached['clients'] ) && is_array( $cached['clients'] ) ) {
			return array(
				'statusCode' => 200,
				'body'       => $cached,
			);
		}

		$week           = self::rolling_bounds( $end, self::WEEKLY_DAYS );
		$month          = self::full_month_bounds( $end );
		$warming_cutoff = self::warming_cutoff_ymd( $end );
		$next_month_ym  = gmdate( 'Y-m', strtotime( 'first day of next month' ) );

		self::prefetch_summary_files( $sites, $week, $month );

		$clients = array();
		foreach ( $sites as $site ) {
			$site_id    = trim( (string) ( $site['id'] ?? '' ) );
			$release    = array();
			$ga4_days   = self::ga4_organic_days( $site, $site_id, $release );
			$gsc_days   = self::merged_gsc_days( $site, $site_id, $release );
			$gbp_days   = self::gbp_days( $site, $release );
			$client     = null;
			try {
				$client = Neo_Pulse_App_Github_Seo_Data::client_by_site_id( $site_id );
			} catch ( Throwable $e ) {
				$client = null;
			}
			$pw_days    = self::promptwatch_days( $client, $release );
			$added_date = self::resolve_added_date( $site, $site_id );
			$warming    = $added_date !== null && $added_date >= $warming_cutoff;
			$meta       = Neo_Pulse_App_Organic_Dashboard_White_Label::public_site_meta( $site );
			$meta['addedDate'] = $added_date;

			$next_editorial = Neo_Pulse_App_Organic_Dashboard_White_Label::monthly_editorial_for_site( $site, $next_month_ym );

			$clients[] = array(
				'site'               => $meta,
				'addedDate'          => $added_date,
				'warmingPhase'       => $warming,
				'weekly'             => self::weekly_window( $site_id, $ga4_days, $gsc_days, $gbp_days, $pw_days, $client, $week, $end ),
				'monthly'            => self::monthly_window( $site_id, $ga4_days, $gsc_days, $gbp_days, $pw_days, $client, $month ),
				'trendWindows'       => Neo_Pulse_App_White_Label_Summary_Trend_Windows::build(
					$site_id,
					$ga4_days,
					$gsc_days,
					$gbp_days,
					$pw_days,
					$client,
					$end
				),
				'nextMonthEditorial' => $next_editorial,
			);

			Neo_Pulse_App_Github_Seo_Data::release_mem( $release );
		}

		$body = array(
			'ok'        => true,
			'endDate'   => $end,
			'clients'   => $clients,
			'fetchedAt' => gmdate( 'c' ),
		);
		set_transient( $cache_key, $body, self::RESPONSE_CACHE_TTL );

		return array(
			'statusCode' => 200,
			'body'       => $body,
		);
	}

	/**
	 * Prefetch catalog, sites index, per-site daily files, and period-matched snapshots.
	 * Skips multi-MB promptwatchSnapshot and unread monthly/summary files.
	 *
	 * @param list<array<string,mixed>>                                    $sites
	 * @param array{start:string,end:string,priorStart:string,priorEnd:string} $week
	 * @param array{start:string,end:string,priorStart:string,priorEnd:string} $month
	 */
	private static function prefetch_summary_files( array $sites, array $week, array $month ): void {
		Neo_Pulse_App_Github_Seo_Data::prefetch_texts( array( 'catalog.json', 'sites.json' ) );
		$paths  = array();
		$windows = array(
			array( $week['start'], $week['end'] ),
			array( $week['priorStart'], $week['priorEnd'] ),
			array( $month['start'], $month['end'] ),
			array( $month['priorStart'], $month['priorEnd'] ),
		);
		foreach ( $sites as $site ) {
			$site_id = trim( (string) ( $site['id'] ?? '' ) );
			try {
				$resolved = Neo_Pulse_App_Github_Google_Data::resolve_folders_for_site( $site );
				if ( ! empty( $resolved['gscFolder'] ) ) {
					$paths[] = $resolved['gscFolder'] . '/gsc-daily.csv';
				}
				if ( ! empty( $resolved['gaFolder'] ) ) {
					$paths[] = $resolved['gaFolder'] . '/ga-daily.csv';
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
			foreach ( $windows as $bounds ) {
				$snap_path = Neo_Pulse_App_Github_Seo_Data::snapshot_path_for_period( $client, $bounds[0], $bounds[1] );
				if ( $snap_path !== '' ) {
					$paths[] = $snap_path;
				}
			}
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
	 * Last full calendar month vs previous full calendar month.
	 * Example on 2026-12-06: current 2026-11-01..2026-11-30, prior 2026-10-01..2026-10-31.
	 *
	 * @return array{start:string,end:string,priorStart:string,priorEnd:string}
	 */
	private static function full_month_bounds( string $end ): array {
		$ts          = strtotime( $end . ' 00:00:00 UTC' );
		$cur_end     = ( gmdate( 'Y-m-t', $ts ) === $end )
			? $end
			: gmdate( 'Y-m-d', strtotime( gmdate( 'Y-m-01', $ts ) . ' 00:00:00 UTC' ) - DAY_IN_SECONDS );
		$cur_start   = substr( $cur_end, 0, 7 ) . '-01';
		$prior_end   = gmdate( 'Y-m-d', strtotime( $cur_start . ' 00:00:00 UTC' ) - DAY_IN_SECONDS );
		$prior_start = substr( $prior_end, 0, 7 ) . '-01';

		return array(
			'start'      => $cur_start,
			'end'        => $cur_end,
			'priorStart' => $prior_start,
			'priorEnd'   => $prior_end,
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
	 * Merge daily GSC rows across domain gsc-daily.csv and clients/<slug>/timeseries/gsc-daily.jsonl.
	 *
	 * @param array<string,mixed> $site
	 * @param list<string>        $release
	 * @return array<string,array{clicks:int,impressions:int,avgPosition:float}>
	 */
	private static function merged_gsc_days( array $site, string $site_id, array &$release ): array {
		$days = array();

		try {
			$client = Neo_Pulse_App_Github_Seo_Data::client_by_site_id( $site_id );
			$jpath  = is_array( $client ) ? (string) ( $client['paths']['timeseries']['gsc'] ?? '' ) : '';
			if ( $jpath !== '' ) {
				$release[] = $jpath;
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
				$csv_path  = $folder . '/gsc-daily.csv';
				$release[] = $csv_path;
				$raw       = Neo_Pulse_App_Github_Seo_Data::get_text( $csv_path );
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
	 * @param array<string,array{clicks:int,impressions:int,avgPosition:float}> $days
	 */
	private static function gsc_day_count( array $days, string $start, string $end ): int {
		$count = 0;
		foreach ( $days as $date => $_row ) {
			if ( $date < $start || $date > $end ) {
				continue;
			}
			$count++;
		}
		return $count;
	}

	/**
	 * Organic GA4 days from the catalog JSONL. When that series is missing, use domain ga-daily.csv.
	 *
	 * @param array<string,mixed> $site
	 * @param list<string>        $release
	 * @return array<string,array{sessions:int,keyEvents:int}>
	 */
	private static function ga4_organic_days( array $site, string $site_id, array &$release ): array {
		$days = array();

		try {
			$client = Neo_Pulse_App_Github_Seo_Data::client_by_site_id( $site_id );
			$jpath  = is_array( $client ) ? (string) ( $client['paths']['timeseries']['ga4'] ?? '' ) : '';
			if ( $jpath !== '' ) {
				$release[] = $jpath;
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
			}
		} catch ( Throwable $e ) {
			// Continue with domain CSV if present.
		}

		if ( $days !== array() ) {
			return $days;
		}

		try {
			$resolved = Neo_Pulse_App_Github_Google_Data::resolve_folders_for_site( $site );
			$folder   = $resolved['gaFolder'] ?? null;
			if ( is_string( $folder ) && $folder !== '' ) {
				$csv_path  = $folder . '/ga-daily.csv';
				$release[] = $csv_path;
				$raw       = Neo_Pulse_App_Github_Seo_Data::get_text( $csv_path );
				if ( is_string( $raw ) && trim( $raw ) !== '' ) {
					$days = self::parse_ga_csv( $raw );
				}
			}
		} catch ( Throwable $e ) {
			return array();
		}

		return $days;
	}

	/**
	 * @return array<string,array{sessions:int,keyEvents:int}>
	 */
	private static function parse_ga_csv( string $raw ): array {
		$lines = preg_split( "/\r\n|\n|\r/", $raw );
		if ( ! is_array( $lines ) || count( $lines ) < 2 ) {
			return array();
		}
		$headers = array_map( 'trim', str_getcsv( (string) array_shift( $lines ) ) );
		$di      = array_search( 'date', $headers, true );
		$si      = array_search( 'sessions', $headers, true );
		$ki      = array_search( 'keyEvents', $headers, true );
		if ( $di === false || $si === false ) {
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
			$out[ $date ] = array(
				'sessions'  => (int) ( $cells[ $si ] ?? 0 ),
				'keyEvents' => $ki !== false ? (int) ( $cells[ $ki ] ?? 0 ) : 0,
			);
		}
		return $out;
	}

	/**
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
	 * Parse gbp-daily.csv once into a date-keyed map for all windows.
	 *
	 * @param array<string,mixed> $site
	 * @param list<string>        $release
	 * @return array<string,array{impressions:int,calls:int,websiteClicks:int,directions:int}>
	 */
	private static function gbp_days( array $site, array &$release ): array {
		$days = array();
		try {
			$resolved   = Neo_Pulse_App_Github_Google_Data::resolve_folders_for_site( $site );
			$gbp_folder = $resolved['gbpFolder'] ?? $resolved['gaFolder'];
			if ( ! is_string( $gbp_folder ) || $gbp_folder === '' ) {
				return $days;
			}
			$path      = $gbp_folder . '/gbp-daily.csv';
			$release[] = $path;
			$raw       = Neo_Pulse_App_Github_Seo_Data::get_text( $path );
			if ( $raw === null || trim( $raw ) === '' ) {
				return $days;
			}
			$lines = preg_split( "/\r\n|\n|\r/", $raw );
			if ( ! is_array( $lines ) || count( $lines ) < 2 ) {
				return $days;
			}
			$headers = array_map( 'trim', str_getcsv( (string) array_shift( $lines ) ) );
			$idx     = array_flip( $headers );
			$di      = $idx['date'] ?? false;
			if ( $di === false ) {
				return $days;
			}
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
				$search = (int) ( $cells[ $idx['BUSINESS_IMPRESSIONS_MOBILE_SEARCH'] ?? -1 ] ?? 0 )
					+ (int) ( $cells[ $idx['BUSINESS_IMPRESSIONS_DESKTOP_SEARCH'] ?? -1 ] ?? 0 );
				$maps = (int) ( $cells[ $idx['BUSINESS_IMPRESSIONS_MOBILE_MAPS'] ?? -1 ] ?? 0 )
					+ (int) ( $cells[ $idx['BUSINESS_IMPRESSIONS_DESKTOP_MAPS'] ?? -1 ] ?? 0 );
				$row = array(
					'impressions'   => $search + $maps,
					'calls'         => (int) ( $cells[ $idx['CALL_CLICKS'] ?? -1 ] ?? 0 ),
					'websiteClicks' => (int) ( $cells[ $idx['WEBSITE_CLICKS'] ?? -1 ] ?? 0 ),
					'directions'    => (int) ( $cells[ $idx['BUSINESS_DIRECTION_REQUESTS'] ?? -1 ] ?? 0 ),
				);
				if ( ! isset( $days[ $date ] ) ) {
					$days[ $date ] = $row;
				} else {
					$days[ $date ]['impressions']   += $row['impressions'];
					$days[ $date ]['calls']         += $row['calls'];
					$days[ $date ]['websiteClicks'] += $row['websiteClicks'];
					$days[ $date ]['directions']    += $row['directions'];
				}
			}
		} catch ( Throwable $e ) {
			return array();
		}
		return $days;
	}

	/**
	 * @param array<string,array{impressions:int,calls:int,websiteClicks:int,directions:int}> $days
	 * @return array{impressions:int,calls:int,websiteClicks:int,directions:int}|null
	 */
	private static function gbp_from_days( array $days, string $start, string $end ): ?array {
		$count = 0;
		$sum   = array(
			'impressions'   => 0,
			'calls'         => 0,
			'websiteClicks' => 0,
			'directions'    => 0,
		);
		foreach ( $days as $date => $row ) {
			if ( $date < $start || $date > $end ) {
				continue;
			}
			$count++;
			$sum['impressions']   += $row['impressions'];
			$sum['calls']         += $row['calls'];
			$sum['websiteClicks'] += $row['websiteClicks'];
			$sum['directions']    += $row['directions'];
		}
		return $count === 0 ? null : $sum;
	}

	/**
	 * Parse PromptWatch daily JSONL once (no multi-MB promptwatchSnapshot).
	 *
	 * @param array<string,mixed>|null $client
	 * @param list<string>             $release
	 * @return array<string,array{visibilityPct:?float,shareOfVoicePct:?float,sentimentScore:?float}>
	 */
	private static function promptwatch_days( ?array $client, array &$release ): array {
		$days = array();
		if ( ! is_array( $client ) ) {
			return $days;
		}
		$jpath = (string) ( $client['paths']['timeseries']['promptwatch'] ?? '' );
		if ( $jpath === '' ) {
			return $days;
		}
		$release[] = $jpath;
		try {
			foreach ( Neo_Pulse_App_Github_Seo_Data::get_jsonl( $jpath ) as $r ) {
				$date = trim( (string) ( $r['date'] ?? '' ) );
				if ( ! preg_match( '/^\d{4}-\d{2}-\d{2}$/', $date ) ) {
					continue;
				}
				$sov = null;
				if ( isset( $r['brands'] ) && is_array( $r['brands'] ) ) {
					foreach ( $r['brands'] as $brand ) {
						if ( ! is_array( $brand ) ) {
							continue;
						}
						if ( ! empty( $brand['isSelf'] ) && isset( $brand['shareOfVoice'] ) && is_numeric( $brand['shareOfVoice'] ) ) {
							$sov = (float) $brand['shareOfVoice'];
							break;
						}
					}
				}
				$days[ $date ] = array(
					'visibilityPct'   => isset( $r['visibilityPct'] ) && is_numeric( $r['visibilityPct'] ) ? (float) $r['visibilityPct'] : null,
					'shareOfVoicePct' => $sov,
					'sentimentScore'  => isset( $r['sentimentScore'] ) && is_numeric( $r['sentimentScore'] ) ? (float) $r['sentimentScore'] : null,
				);
			}
		} catch ( Throwable $e ) {
			return array();
		}
		return $days;
	}

	/**
	 * @param array<string,array{visibilityPct:?float,shareOfVoicePct:?float,sentimentScore:?float}> $pw_days
	 */
	private static function sentiment_avg( array $pw_days, string $start, string $end ): ?float {
		$vals = array();
		foreach ( $pw_days as $date => $row ) {
			if ( $date < $start || $date > $end || $row['sentimentScore'] === null ) {
				continue;
			}
			$vals[] = $row['sentimentScore'];
		}
		return empty( $vals ) ? null : round( array_sum( $vals ) / count( $vals ), 1 );
	}

	/**
	 * Public alias for trend-window builders.
	 *
	 * @param array<string,mixed>|null $client
	 * @param array<string,array{visibilityPct:?float,shareOfVoicePct:?float,sentimentScore:?float}> $pw_days
	 * @return array{visibilityPct:float,visibilityDelta:?float,shareOfVoicePct:?float,sentimentScore:?float}|null
	 */
	public static function ai_from_days_public( ?array $client, array $pw_days, string $start, string $end ): ?array {
		return self::ai_from_days( $client, $pw_days, $start, $end );
	}

	/**
	 * Public alias for trend-window builders.
	 *
	 * @return array{total:int,organic:int,gbp:int}|null
	 */
	public static function leads_public( string $site_id, string $start, string $end ): ?array {
		return self::leads( $site_id, $start, $end );
	}

	/**
	 * Lightweight AI metrics: prefer period-matched snapshot, else average daily rows.
	 *
	 * @param array<string,mixed>|null $client
	 * @param array<string,array{visibilityPct:?float,shareOfVoicePct:?float,sentimentScore:?float}> $pw_days
	 * @return array{visibilityPct:float,visibilityDelta:?float,shareOfVoicePct:?float,sentimentScore:?float}|null
	 */
	private static function ai_from_days( ?array $client, array $pw_days, string $start, string $end ): ?array {
		$sentiment = self::sentiment_avg( $pw_days, $start, $end );
		if ( is_array( $client ) ) {
			try {
				$snap = Neo_Pulse_App_Github_Seo_Data::snapshot_for_period( $client, $start, $end );
				$pw   = is_array( $snap['promptwatch'] ?? null ) ? $snap['promptwatch'] : null;
				if ( is_array( $pw ) && isset( $pw['visibilityPct'] ) && is_numeric( $pw['visibilityPct'] ) ) {
					$snap_sentiment = is_numeric( $pw['sentimentScore'] ?? null ) ? round( (float) $pw['sentimentScore'], 1 ) : null;
					return array(
						'visibilityPct'   => round( (float) $pw['visibilityPct'], 1 ),
						'visibilityDelta' => is_numeric( $pw['visibilityDelta'] ?? null ) ? round( (float) $pw['visibilityDelta'], 1 ) : null,
						'shareOfVoicePct' => is_numeric( $pw['shareOfVoicePct'] ?? null ) ? round( (float) $pw['shareOfVoicePct'], 1 ) : null,
						'sentimentScore'  => $snap_sentiment ?? $sentiment,
					);
				}
			} catch ( Throwable $e ) {
				// Fall through to daily average.
			}
		}

		$vis_vals = array();
		$sov_vals = array();
		foreach ( $pw_days as $date => $row ) {
			if ( $date < $start || $date > $end ) {
				continue;
			}
			if ( $row['visibilityPct'] !== null ) {
				$vis_vals[] = $row['visibilityPct'];
			}
			if ( $row['shareOfVoicePct'] !== null ) {
				$sov_vals[] = $row['shareOfVoicePct'];
			}
		}
		if ( empty( $vis_vals ) ) {
			return null;
		}
		$vis_pct = array_sum( $vis_vals ) / count( $vis_vals );

		$from      = strtotime( $start . ' 00:00:00 UTC' );
		$to        = strtotime( $end . ' 00:00:00 UTC' );
		$days      = ( $from !== false && $to !== false && $to >= $from ) ? ( (int) round( ( $to - $from ) / 86400 ) + 1 ) : 0;
		$prior_end = self::shift( $start, -1 );
		$prior_start = $days > 0 ? self::shift( $prior_end, -( $days - 1 ) ) : $prior_end;
		$prior_vals  = array();
		foreach ( $pw_days as $date => $row ) {
			if ( $date < $prior_start || $date > $prior_end ) {
				continue;
			}
			if ( $row['visibilityPct'] !== null ) {
				$prior_vals[] = $row['visibilityPct'];
			}
		}
		$prior_vis = ! empty( $prior_vals ) ? ( array_sum( $prior_vals ) / count( $prior_vals ) ) : null;

		return array(
			'visibilityPct'   => round( $vis_pct, 1 ),
			'visibilityDelta' => $prior_vis !== null ? round( $vis_pct - $prior_vis, 1 ) : null,
			'shareOfVoicePct' => ! empty( $sov_vals ) ? round( array_sum( $sov_vals ) / count( $sov_vals ), 1 ) : null,
			'sentimentScore'  => $sentiment,
		);
	}

	/**
	 * @param array<string,array{sessions:int,keyEvents:int}>                   $ga4_days
	 * @param array<string,array{clicks:int,impressions:int,avgPosition:float}> $gsc_days
	 * @param array<string,array{impressions:int,calls:int,websiteClicks:int,directions:int}> $gbp_days
	 * @param array<string,array{visibilityPct:?float,shareOfVoicePct:?float,sentimentScore:?float}> $pw_days
	 * @param array<string,mixed>|null                                         $client
	 * @param array{start:string,end:string,priorStart:string,priorEnd:string} $week
	 * @return array<string,mixed>
	 */
	private static function weekly_window( string $site_id, array $ga4_days, array $gsc_days, array $gbp_days, array $pw_days, ?array $client, array $week, string $end ): array {
		$ga4_cur   = self::ga4_from_days( $ga4_days, $week['start'], $week['end'], false );
		$ga4_prior = self::ga4_from_days( $ga4_days, $week['priorStart'], $week['priorEnd'], false );
		// GBP and GSC lag behind yesterday. Compare matched complete days so a 3-day
		// current window never looks like a 50% crash against a full prior week.
		$gsc_pair = Neo_Pulse_App_White_Label_Summary_Trend_Windows::weekly_channel_pair(
			$gsc_days,
			$end,
			array( 'clicks', 'impressions' )
		);
		if ( is_array( $gsc_pair ) ) {
			$gsc_as_of = Neo_Pulse_App_White_Label_Summary_Trend_Windows::latest_as_of( $gsc_days, $end );
			if ( is_string( $gsc_as_of ) ) {
				$gsc_cur_start = gmdate( 'Y-m-d', strtotime( $gsc_as_of . ' 00:00:00 UTC' ) - ( 6 * DAY_IN_SECONDS ) );
				$gsc_pair['current']['avgPosition'] = self::gsc_avg_position_for_range( $gsc_days, $gsc_cur_start, $gsc_as_of );
				if ( is_array( $gsc_pair['prior'] ?? null ) ) {
					$gsc_prior_end   = gmdate( 'Y-m-d', strtotime( $gsc_cur_start . ' 00:00:00 UTC' ) - DAY_IN_SECONDS );
					$gsc_prior_start = gmdate( 'Y-m-d', strtotime( $gsc_prior_end . ' 00:00:00 UTC' ) - ( 6 * DAY_IN_SECONDS ) );
					$gsc_pair['prior']['avgPosition'] = self::gsc_avg_position_for_range( $gsc_days, $gsc_prior_start, $gsc_prior_end );
				}
			}
		} else {
			$gsc_cur   = self::gsc_from_days( $gsc_days, $week['start'], $week['end'], 5 );
			$gsc_prior = self::gsc_from_days( $gsc_days, $week['priorStart'], $week['priorEnd'], 5 );
			$gsc_pair  = self::pair( $gsc_cur, $gsc_prior );
		}
		$gbp_pair = Neo_Pulse_App_White_Label_Summary_Trend_Windows::weekly_channel_pair(
			$gbp_days,
			$end,
			array( 'impressions', 'calls', 'websiteClicks', 'directions' )
		);
		if ( $gbp_pair === null ) {
			$gbp_pair = null;
		}
		return array(
			'startDate'      => $week['start'],
			'endDate'        => $week['end'],
			'priorStartDate' => $week['priorStart'],
			'priorEndDate'   => $week['priorEnd'],
			'gsc'            => $gsc_pair,
			'ga4'            => self::pair( $ga4_cur, $ga4_prior ),
			'gbp'            => $gbp_pair,
			'ai'             => self::ai_from_days( $client, $pw_days, $week['start'], $week['end'] ),
			'leads'          => self::pair( self::leads( $site_id, $week['start'], $week['end'] ), self::leads( $site_id, $week['priorStart'], $week['priorEnd'] ) ),
		);
	}

	/**
	 * @param array<string,array{clicks:int,impressions:int,avgPosition:float}> $days
	 */
	private static function gsc_avg_position_for_range( array $days, string $start, string $end ): float {
		$impr = 0;
		$pos  = 0.0;
		foreach ( $days as $date => $row ) {
			if ( $date < $start || $date > $end ) {
				continue;
			}
			$i     = (int) ( $row['impressions'] ?? 0 );
			$impr += $i;
			$pos  += (float) ( $row['avgPosition'] ?? 0 ) * $i;
		}
		return $impr > 0 ? round( $pos / $impr, 1 ) : 0.0;
	}

	/**
	 * @param array<string,array{sessions:int,keyEvents:int}>                   $ga4_days
	 * @param array<string,array{clicks:int,impressions:int,avgPosition:float}> $gsc_days
	 * @param array<string,array{impressions:int,calls:int,websiteClicks:int,directions:int}> $gbp_days
	 * @param array<string,array{visibilityPct:?float,shareOfVoicePct:?float,sentimentScore:?float}> $pw_days
	 * @param array<string,mixed>|null                                         $client
	 * @param array{start:string,end:string,priorStart:string,priorEnd:string} $month
	 * @return array<string,mixed>
	 */
	private static function monthly_window( string $site_id, array $ga4_days, array $gsc_days, array $gbp_days, array $pw_days, ?array $client, array $month ): array {
		$ga4_cur   = self::ga4_from_days( $ga4_days, $month['start'], $month['end'], true );
		$ga4_prior = self::ga4_from_days( $ga4_days, $month['priorStart'], $month['priorEnd'], true );
		// A short first month still has Search Console totals. Only compare it to a prior month when this month itself has 20 days, so a partial month is not shown as a collapse against a full one.
		$gsc_cur   = self::gsc_from_days( $gsc_days, $month['start'], $month['end'], 1 );
		$gsc_prior = self::gsc_day_count( $gsc_days, $month['start'], $month['end'] ) >= self::MIN_MONTHLY_DAYS
			? self::gsc_from_days( $gsc_days, $month['priorStart'], $month['priorEnd'], self::MIN_MONTHLY_DAYS )
			: null;

		return array(
			'startDate'      => $month['start'],
			'endDate'        => $month['end'],
			'priorStartDate' => $month['priorStart'],
			'priorEndDate'   => $month['priorEnd'],
			'comparison'     => 'mom',
			'gsc'            => self::pair( $gsc_cur, $gsc_prior ),
			'ga4'            => self::pair( $ga4_cur, $ga4_prior ),
			'gbp'            => self::pair( self::gbp_from_days( $gbp_days, $month['start'], $month['end'] ), self::gbp_from_days( $gbp_days, $month['priorStart'], $month['priorEnd'] ) ),
			'ai'             => self::ai_from_days( $client, $pw_days, $month['start'], $month['end'] ),
			'leads'          => self::pair( self::leads( $site_id, $month['start'], $month['end'] ), self::leads( $site_id, $month['priorStart'], $month['priorEnd'] ) ),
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
