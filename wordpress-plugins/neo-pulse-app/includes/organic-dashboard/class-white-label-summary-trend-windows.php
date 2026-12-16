<?php
/**
 * Lag-aligned multi-horizon trend windows for weekly-summary clients.
 * Builds d7 / d14 / d28 and four consecutive 7-day buckets from in-memory
 * daily series so GBP/GSC lag never compares a partial current week to a full prior week.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_White_Label_Summary_Trend_Windows {

	private const MAX_LAG_DAYS = 10;
	private const MIN_D7       = 5;
	private const MIN_D14      = 10;
	private const MIN_D28      = 20;

	/**
	 * Latest available date on or before $end (within MAX_LAG_DAYS).
	 *
	 * @param array<string,mixed> $days
	 */
	public static function latest_as_of( array $days, string $end ): ?string {
		$latest = null;
		foreach ( array_keys( $days ) as $date ) {
			if ( ! is_string( $date ) || ! preg_match( '/^\d{4}-\d{2}-\d{2}$/', $date ) ) {
				continue;
			}
			if ( $date > $end ) {
				continue;
			}
			if ( $latest === null || $date > $latest ) {
				$latest = $date;
			}
		}
		if ( $latest === null ) {
			return null;
		}
		$lag = (int) round( ( strtotime( $end . ' 00:00:00 UTC' ) - strtotime( $latest . ' 00:00:00 UTC' ) ) / DAY_IN_SECONDS );
		if ( $lag > self::MAX_LAG_DAYS ) {
			return null;
		}
		return $latest;
	}

	/**
	 * Sum numeric keys over [start..end]. Returns null when day count is below $min_days.
	 * Also returns dayCount and dailyAverages so unequal window lengths never fake a drop.
	 *
	 * @param array<string,array<string,mixed>> $days
	 * @param list<string>                      $keys
	 * @return array{totals:array<string,float|int>,dayCount:int,dailyAvg:array<string,float>}|null
	 */
	public static function sum_range( array $days, string $start, string $end, array $keys, int $min_days ): ?array {
		$count  = 0;
		$totals = array();
		foreach ( $keys as $key ) {
			$totals[ $key ] = 0;
		}
		foreach ( $days as $date => $row ) {
			if ( ! is_string( $date ) || $date < $start || $date > $end || ! is_array( $row ) ) {
				continue;
			}
			$count++;
			foreach ( $keys as $key ) {
				$totals[ $key ] += (float) ( $row[ $key ] ?? 0 );
			}
		}
		if ( $count < $min_days ) {
			return null;
		}
		$daily_avg = array();
		foreach ( $keys as $key ) {
			$daily_avg[ $key ] = $totals[ $key ] / $count;
		}
		return array(
			'totals'   => $totals,
			'dayCount' => $count,
			'dailyAvg' => $daily_avg,
		);
	}

	/**
	 * Lag-aligned current vs prior window of $days_span days ending on source as-of.
	 *
	 * @param array<string,array<string,mixed>> $days
	 * @param list<string>                      $keys
	 * @return array{current:array<string,float|int>,prior:?array<string,float|int>,asOf:string,dayCount:int,priorDayCount:int}|null
	 */
	public static function lag_aligned_pair( array $days, string $end, int $days_span, array $keys, int $min_days ): ?array {
		$as_of = self::latest_as_of( $days, $end );
		if ( $as_of === null ) {
			return null;
		}
		$cur_end   = $as_of;
		$cur_start = self::shift( $cur_end, -( $days_span - 1 ) );
		$cur       = self::sum_range( $days, $cur_start, $cur_end, $keys, $min_days );
		if ( $cur === null ) {
			return null;
		}
		$prior_end   = self::shift( $cur_start, -1 );
		$prior_start = self::shift( $prior_end, -( $days_span - 1 ) );
		$prior       = self::sum_range( $days, $prior_start, $prior_end, $keys, $min_days );

		$current_totals = array();
		foreach ( $keys as $key ) {
			// Prefer day-normalized comparison when prior day counts differ.
			if ( $prior !== null && $prior['dayCount'] !== $cur['dayCount'] ) {
				$current_totals[ $key ] = (int) round( $cur['dailyAvg'][ $key ] * $days_span );
			} else {
				$current_totals[ $key ] = is_float( $cur['totals'][ $key ] )
					? (int) round( $cur['totals'][ $key ] )
					: (int) $cur['totals'][ $key ];
			}
		}
		$prior_totals = null;
		if ( $prior !== null ) {
			$prior_totals = array();
			foreach ( $keys as $key ) {
				if ( $prior['dayCount'] !== $cur['dayCount'] ) {
					$prior_totals[ $key ] = (int) round( $prior['dailyAvg'][ $key ] * $days_span );
				} else {
					$prior_totals[ $key ] = is_float( $prior['totals'][ $key ] )
						? (int) round( $prior['totals'][ $key ] )
						: (int) $prior['totals'][ $key ];
				}
			}
		}

		return array(
			'current'       => $current_totals,
			'prior'         => $prior_totals,
			'asOf'          => $as_of,
			'dayCount'      => $cur['dayCount'],
			'priorDayCount' => $prior !== null ? $prior['dayCount'] : 0,
		);
	}

	/**
	 * Four consecutive 7-day totals ending on source as-of (oldest → newest).
	 *
	 * @param array<string,array<string,mixed>> $days
	 * @param list<string>                      $keys
	 * @return list<array<string,float|int>>|null
	 */
	public static function four_week_buckets( array $days, string $end, array $keys ): ?array {
		$as_of = self::latest_as_of( $days, $end );
		if ( $as_of === null ) {
			return null;
		}
		$buckets = array();
		$bucket_end = $as_of;
		for ( $i = 0; $i < 4; $i++ ) {
			$bucket_start = self::shift( $bucket_end, -6 );
			$sum          = self::sum_range( $days, $bucket_start, $bucket_end, $keys, self::MIN_D7 );
			if ( $sum === null ) {
				return null;
			}
			$row = array();
			foreach ( $keys as $key ) {
				$row[ $key ] = (int) round( $sum['totals'][ $key ] );
			}
			array_unshift( $buckets, $row );
			$bucket_end = self::shift( $bucket_start, -1 );
		}
		return $buckets;
	}

	/**
	 * Build trendWindows payload for one client from in-memory daily maps.
	 *
	 * @param array<string,array{sessions:int,keyEvents:int}>                   $ga4_days
	 * @param array<string,array{clicks:int,impressions:int,avgPosition:float}> $gsc_days
	 * @param array<string,array{impressions:int,calls:int,websiteClicks:int,directions:int}> $gbp_days
	 * @param array<string,array{visibilityPct:?float,shareOfVoicePct:?float,sentimentScore:?float}> $pw_days
	 * @param array<string,mixed>|null $client
	 * @return array<string,mixed>
	 */
	public static function build(
		string $site_id,
		array $ga4_days,
		array $gsc_days,
		array $gbp_days,
		array $pw_days,
		?array $client,
		string $end
	): array {
		$ga4_keys = array( 'sessions', 'keyEvents' );
		$gsc_keys = array( 'clicks', 'impressions' );
		$gbp_keys = array( 'impressions', 'calls', 'websiteClicks', 'directions' );

		$d7 = array(
			'ga4'   => self::to_pair( self::lag_aligned_pair( $ga4_days, $end, 7, $ga4_keys, self::MIN_D7 ) ),
			'gsc'   => self::to_gsc_pair( self::lag_aligned_pair( $gsc_days, $end, 7, $gsc_keys, self::MIN_D7 ), $gsc_days, 7 ),
			'gbp'   => self::to_pair( self::lag_aligned_pair( $gbp_days, $end, 7, $gbp_keys, self::MIN_D7 ) ),
			'ai'    => self::ai_window( $client, $pw_days, $end, 7 ),
			'leads' => self::leads_window( $site_id, $end, 7 ),
			'asOf'  => self::composite_as_of( $ga4_days, $gsc_days, $gbp_days, $end ),
		);
		$d14 = array(
			'ga4'   => self::to_pair( self::lag_aligned_pair( $ga4_days, $end, 14, $ga4_keys, self::MIN_D14 ) ),
			'gsc'   => self::to_gsc_pair( self::lag_aligned_pair( $gsc_days, $end, 14, $gsc_keys, self::MIN_D14 ), $gsc_days, 14 ),
			'gbp'   => self::to_pair( self::lag_aligned_pair( $gbp_days, $end, 14, $gbp_keys, self::MIN_D14 ) ),
			'ai'    => self::ai_window( $client, $pw_days, $end, 14 ),
			'leads' => self::leads_window( $site_id, $end, 14 ),
			'asOf'  => self::composite_as_of( $ga4_days, $gsc_days, $gbp_days, $end ),
		);
		$d28 = array(
			'ga4'   => self::to_pair( self::lag_aligned_pair( $ga4_days, $end, 28, $ga4_keys, self::MIN_D28 ) ),
			'gsc'   => self::to_gsc_pair( self::lag_aligned_pair( $gsc_days, $end, 28, $gsc_keys, self::MIN_D28 ), $gsc_days, 28 ),
			'gbp'   => self::to_pair( self::lag_aligned_pair( $gbp_days, $end, 28, $gbp_keys, self::MIN_D28 ) ),
			'ai'    => self::ai_window( $client, $pw_days, $end, 28 ),
			'leads' => self::leads_window( $site_id, $end, 28 ),
			'asOf'  => self::composite_as_of( $ga4_days, $gsc_days, $gbp_days, $end ),
		);

		return array(
			'd7'             => $d7,
			'd14'            => $d14,
			'd28'            => $d28,
			'weeklyBuckets'  => array(
				'ga4' => self::four_week_buckets( $ga4_days, $end, $ga4_keys ),
				'gsc' => self::four_week_buckets( $gsc_days, $end, $gsc_keys ),
				'gbp' => self::four_week_buckets( $gbp_days, $end, $gbp_keys ),
			),
			'sourceAsOf'     => array(
				'ga4' => self::latest_as_of( $ga4_days, $end ),
				'gsc' => self::latest_as_of( $gsc_days, $end ),
				'gbp' => self::latest_as_of( $gbp_days, $end ),
			),
		);
	}

	/**
	 * Lag-aligned GBP/GSC pair for the classic weekly_window (matched day counts).
	 *
	 * @param array<string,array<string,mixed>> $days
	 * @param list<string>                      $keys
	 * @return array{current:array<string,mixed>,prior:?array<string,mixed>}|null
	 */
	public static function weekly_channel_pair( array $days, string $end, array $keys ): ?array {
		$aligned = self::lag_aligned_pair( $days, $end, 7, $keys, self::MIN_D7 );
		return self::to_pair( $aligned );
	}

	/**
	 * @param array{current:array<string,float|int>,prior:?array<string,float|int>,asOf:string,dayCount:int,priorDayCount:int}|null $aligned
	 * @return array{current:array<string,mixed>,prior:?array<string,mixed>}|null
	 */
	private static function to_pair( ?array $aligned ): ?array {
		if ( $aligned === null ) {
			return null;
		}
		return array(
			'current' => $aligned['current'],
			'prior'   => $aligned['prior'],
		);
	}

	/**
	 * Attach avgPosition for GSC pairs using impression-weighted position over the same lag window.
	 *
	 * @param array{current:array<string,float|int>,prior:?array<string,float|int>,asOf:string,dayCount:int,priorDayCount:int}|null $aligned
	 * @param array<string,array{clicks:int,impressions:int,avgPosition:float}> $gsc_days
	 * @return array{current:array<string,mixed>,prior:?array<string,mixed>}|null
	 */
	private static function to_gsc_pair( ?array $aligned, array $gsc_days, int $days_span ): ?array {
		if ( $aligned === null ) {
			return null;
		}
		$as_of     = $aligned['asOf'];
		$cur_end   = $as_of;
		$cur_start = self::shift( $cur_end, -( $days_span - 1 ) );
		$current   = $aligned['current'];
		$current['avgPosition'] = self::gsc_avg_position( $gsc_days, $cur_start, $cur_end );

		$prior = $aligned['prior'];
		if ( is_array( $prior ) ) {
			$prior_end   = self::shift( $cur_start, -1 );
			$prior_start = self::shift( $prior_end, -( $days_span - 1 ) );
			$prior['avgPosition'] = self::gsc_avg_position( $gsc_days, $prior_start, $prior_end );
		}
		return array(
			'current' => $current,
			'prior'   => $prior,
		);
	}

	/**
	 * @param array<string,array{clicks:int,impressions:int,avgPosition:float}> $days
	 */
	private static function gsc_avg_position( array $days, string $start, string $end ): float {
		$impr = 0;
		$pos  = 0.0;
		foreach ( $days as $date => $row ) {
			if ( $date < $start || $date > $end ) {
				continue;
			}
			$i = (int) ( $row['impressions'] ?? 0 );
			$impr += $i;
			$pos  += (float) ( $row['avgPosition'] ?? 0 ) * $i;
		}
		return $impr > 0 ? round( $pos / $impr, 1 ) : 0.0;
	}

	/**
	 * @param array<string,mixed>|null $client
	 * @param array<string,array{visibilityPct:?float,shareOfVoicePct:?float,sentimentScore:?float}> $pw_days
	 * @return array{visibilityPct:float,visibilityDelta:?float,shareOfVoicePct:?float,sentimentScore:?float}|null
	 */
	private static function ai_window( ?array $client, array $pw_days, string $end, int $days_span ): ?array {
		$as_of = self::latest_as_of( $pw_days, $end );
		if ( $as_of === null && ! is_array( $client ) ) {
			return null;
		}
		$cur_end   = $as_of ?? $end;
		$cur_start = self::shift( $cur_end, -( $days_span - 1 ) );
		return Neo_Pulse_App_Organic_Dashboard_White_Label_Summary::ai_from_days_public(
			$client,
			$pw_days,
			$cur_start,
			$cur_end
		);
	}

	/**
	 * @return array{current:array{total:int,organic:int,gbp:int},prior:?array{total:int,organic:int,gbp:int}}|null
	 */
	private static function leads_window( string $site_id, string $end, int $days_span ): ?array {
		$cur_end   = $end;
		$cur_start = self::shift( $cur_end, -( $days_span - 1 ) );
		$prior_end = self::shift( $cur_start, -1 );
		$prior_start = self::shift( $prior_end, -( $days_span - 1 ) );
		$current = Neo_Pulse_App_Organic_Dashboard_White_Label_Summary::leads_public( $site_id, $cur_start, $cur_end );
		if ( $current === null ) {
			return null;
		}
		$prior = Neo_Pulse_App_Organic_Dashboard_White_Label_Summary::leads_public( $site_id, $prior_start, $prior_end );
		return array(
			'current' => $current,
			'prior'   => $prior,
		);
	}

	/**
	 * @param array<string,mixed> $ga4_days
	 * @param array<string,mixed> $gsc_days
	 * @param array<string,mixed> $gbp_days
	 */
	private static function composite_as_of( array $ga4_days, array $gsc_days, array $gbp_days, string $end ): ?string {
		$candidates = array_filter(
			array(
				self::latest_as_of( $ga4_days, $end ),
				self::latest_as_of( $gsc_days, $end ),
				self::latest_as_of( $gbp_days, $end ),
			)
		);
		if ( empty( $candidates ) ) {
			return null;
		}
		return max( $candidates );
	}

	private static function shift( string $ymd, int $days ): string {
		return gmdate( 'Y-m-d', strtotime( $ymd . ' 00:00:00 UTC' ) + $days * DAY_IN_SECONDS );
	}
}
