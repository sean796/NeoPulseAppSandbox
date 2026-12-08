<?php
/**
 * White Label MariaDB warehouse reads (sync/export scratch only; portal uses GitHub).
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

trait Neo_Pulse_App_White_Label_Store_Warehouse_Reads {

	/* ---------------------------------------------------------------- readers */

	/** @return array{status:string,payload:array<string,mixed>} */
	public static function ga4_payload( string $site_id, string $start, string $end ): array {
		$rows = self::day_rows( 'ga4_daily', $site_id, $start, $end );
		if ( empty( $rows ) ) {
			return self::skipped( 'warehouse_empty', 'No GA4 rows in the warehouse for this period.' );
		}
		$t     = array( 'sessions' => 0, 'engaged' => 0, 'events' => 0, 'keys' => 0, 'rate' => 0.0, 'dur' => 0.0, 'eps' => 0.0 );
		$daily = array();
		foreach ( $rows as $r ) {
			$s           = (int) $r['sessions'];
			$t['sessions'] += $s;
			$t['engaged']  += (int) $r['engaged_sessions'];
			$t['events']   += (int) $r['event_count'];
			$t['keys']     += (int) $r['key_events'];
			$t['rate']     += (float) $r['engagement_rate'] * $s;
			$t['dur']      += (float) $r['avg_session_duration_sec'] * $s;
			$t['eps']      += (float) $r['events_per_session'] * $s;
			$daily[]        = array(
				'date'                      => (string) $r['report_date'],
				'sessions'                  => $s,
				'engagedSessions'           => (int) $r['engaged_sessions'],
				'engagementRate'            => (float) $r['engagement_rate'],
				'averageSessionDurationSec' => (int) round( (float) $r['avg_session_duration_sec'] ),
				'eventsPerSession'          => (float) $r['events_per_session'],
				'eventCount'                => (int) $r['event_count'],
				'keyEvents'                 => (int) $r['key_events'],
			);
		}
		$den = max( 1, $t['sessions'] );
		return array(
			'status'  => 'ok',
			'payload' => array(
				'success'    => true,
				'propertyId' => (string) end( $rows )['property_id'],
				'channel'    => 'Organic Search',
				'totals'     => array(
					'sessions'                  => $t['sessions'],
					'engagedSessions'           => $t['engaged'],
					'engagementRate'            => $t['sessions'] > 0 ? $t['rate'] / $den : 0.0,
					'averageSessionDurationSec' => (int) round( $t['dur'] / $den ),
					'eventsPerSession'          => $t['sessions'] > 0 ? $t['eps'] / $den : 0.0,
					'eventCount'                => $t['events'],
					'keyEvents'                 => $t['keys'],
				),
				'daily'      => $daily,
				'monthly'    => Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::ga4_monthly_rows( $start, $end, $daily ),
			),
		);
	}

	/** @return array{status:string,payload:array<string,mixed>} */
	public static function gsc_payload( string $site_id, string $start, string $end ): array {
		$rows = self::day_rows( 'gsc_daily', $site_id, $start, $end );
		if ( empty( $rows ) ) {
			return self::skipped( 'warehouse_empty', 'No Search Console rows in the warehouse for this period.' );
		}
		$clicks = 0;
		$impr   = 0;
		$pos    = 0.0;
		$series = array();
		foreach ( $rows as $r ) {
			$clicks  += (int) $r['clicks'];
			$impr    += (int) $r['impressions'];
			$pos     += (float) $r['position_sum'];
			$series[] = array(
				'date'        => (string) $r['report_date'],
				'clicks'      => (int) $r['clicks'],
				'impressions' => (int) $r['impressions'],
				'avgPosition' => (int) $r['impressions'] > 0 ? (float) $r['position_sum'] / (int) $r['impressions'] : 0.0,
			);
		}

		$top  = self::query_aggregate( $site_id, $start, $end, 25, array() );
		$prev = array();
		if ( ! empty( $top ) ) {
			[ $p_start, $p_end ] = self::prior_window( $start, $end );
			$prev                = self::query_aggregate( $site_id, $p_start, $p_end, 0, array_keys( $top ) );
		}
		$keywords = array();
		foreach ( $top as $hash => $q ) {
			$p          = $prev[ $hash ] ?? null;
			$keywords[] = array(
				'query'               => $q['query'],
				'currentRanking'      => $q['position'],
				'previousRanking'     => $p ? $p['position'] : 0,
				'rankingChange'       => $p ? $p['position'] - $q['position'] : 0,
				'currentClicks'       => $q['clicks'],
				'previousClicks'      => $p ? $p['clicks'] : 0,
				'clicksChange'        => $q['clicks'] - ( $p ? $p['clicks'] : 0 ),
				'currentImpressions'  => $q['impressions'],
				'previousImpressions' => $p ? $p['impressions'] : 0,
				'impressionsChange'   => $q['impressions'] - ( $p ? $p['impressions'] : 0 ),
			);
		}

		return array(
			'status'  => 'ok',
			'payload' => array(
				'success'    => true,
				'property'   => (string) end( $rows )['property'],
				'stats'      => array(
					'currentPeriod' => array(
						'startDate'        => $start,
						'endDate'          => $end,
						'clicks'           => $clicks,
						'impressions'      => $impr,
						'ctr'              => $impr > 0 ? $clicks / $impr : 0.0,
						'avgPosition'      => $impr > 0 ? $pos / $impr : 0.0,
						'pagesCount'       => 0,
						'searchTermsCount' => count( $keywords ),
					),
					'topKeywords'   => $keywords,
				),
				'timeseries' => $series,
				'monthly'    => Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::gsc_monthly_rows( $start, $end, $series ),
			),
		);
	}

	/** @return array{status:string,payload:array<string,mixed>} */
	public static function gbp_payload( string $site_id, string $start, string $end ): array {
		$site = Neo_Pulse_App_Organic_Dashboard_White_Label::find_site_for_read_api( null, $site_id, null );
		if ( ! is_array( $site ) ) {
			return self::skipped( 'warehouse_empty', 'Site not found in Integrations for GBP.' );
		}
		return Neo_Pulse_App_Github_Google_Data::gbp_payload_for_site( $site, $start, $end );
	}

	/**
	 * Warehouse calendar bounds from sync_log earliest/latest dates.
	 *
	 * @return array{minDate:?string,maxDate:?string,bySource:array<string,array{minDate:?string,maxDate:?string}>}
	 */
	public static function calendar_bounds( string $site_id ): array {
		global $wpdb;
		$yesterday = Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::yesterday_utc();
		$rows      = $wpdb->get_results(
			$wpdb->prepare(
				'SELECT source, earliest_date, latest_date FROM ' . self::table( 'sync_log' ) . ' WHERE site_id = %s',
				$site_id
			),
			ARRAY_A
		);
		$by_source = array();
		$min       = null;
		$max       = null;
		foreach ( is_array( $rows ) ? $rows : array() as $row ) {
			$source = (string) ( $row['source'] ?? '' );
			$earliest = isset( $row['earliest_date'] ) && is_string( $row['earliest_date'] ) && $row['earliest_date'] !== ''
				? $row['earliest_date']
				: null;
			$latest = isset( $row['latest_date'] ) && is_string( $row['latest_date'] ) && $row['latest_date'] !== ''
				? $row['latest_date']
				: null;
			if ( $source === '' ) {
				continue;
			}
			$by_source[ $source ] = array(
				'minDate' => $earliest,
				'maxDate' => $latest,
			);
			if ( $earliest !== null && ( $min === null || $earliest < $min ) ) {
				$min = $earliest;
			}
			if ( $latest !== null && ( $max === null || $latest > $max ) ) {
				$max = $latest;
			}
		}
		if ( $max !== null && $max > $yesterday ) {
			$max = $yesterday;
		}
		return array(
			'minDate'  => $min,
			'maxDate'  => $max !== null ? $max : $yesterday,
			'bySource' => $by_source,
		);
	}

	/** @return array{status:string,payload:array<string,mixed>} */
	public static function ndus_payload( string $site_id, string $start, string $end ): array {
		$rows = self::day_rows( 'ndus_daily', $site_id, $start, $end );
		if ( empty( $rows ) ) {
			return self::skipped( 'warehouse_empty', 'No SEO lead rows in the warehouse for this period.' );
		}
		$organic = 0;
		$gbp     = 0;
		$spam    = 0;
		$by_form = array();
		$labels  = array();
		foreach ( $rows as $r ) {
			$organic += (int) $r['organic_leads'];
			$gbp     += (int) $r['gbp_leads'];
			$spam    += (int) $r['spam'];
			foreach ( self::decode( $r['by_form_json'] ) as $form => $n ) {
				$by_form[ (string) $form ] = ( $by_form[ (string) $form ] ?? 0 ) + (int) $n;
			}
			$day_labels = self::decode( $r['labels_json'] );
			if ( ! empty( $day_labels ) ) {
				$labels = $day_labels;
			}
		}
		$by_source = array_filter(
			array(
				'google_organic' => $organic,
				'google_business' => $gbp,
			)
		);
		arsort( $by_source );
		arsort( $by_form );
		return array(
			'status'  => 'ok',
			'payload' => array(
				'success'     => true,
				'siteId'      => $site_id,
				'organicOnly' => true,
				'primary'     => array(
					'leads'     => $organic + $gbp,
					'spam'      => $spam,
					'by_source' => $by_source,
					'by_form'   => $by_form,
				),
				'labels'      => $labels,
				'from'        => $start,
				'to'          => $end,
			),
		);
	}

	/** @return array{status:string,payload:array<string,mixed>} */
	public static function promptwatch_payload( string $site_id, string $start, string $end ): array {
		global $wpdb;
		$days = self::day_rows( 'pw_daily', $site_id, $start, $end );
		if ( empty( $days ) ) {
			return self::skipped( 'warehouse_empty', 'No PromptWatch rows in the warehouse for this period.' );
		}
		[ $p_start, $p_end ] = self::prior_window( $start, $end );
		$prior               = self::day_rows( 'pw_daily', $site_id, $p_start, $p_end );
		$snap                = $wpdb->get_row(
			$wpdb->prepare( 'SELECT * FROM ' . self::table( 'pw_snapshots' ) . ' WHERE site_id = %s', $site_id ),
			ARRAY_A
		);
		$snap                = is_array( $snap ) ? $snap : array();
		$meta                = self::decode( $snap['brand_meta_json'] ?? '' );

		$vis_series  = self::series( $days, 'visibility_pct' );
		$sent_series = self::series( $days, 'sentiment_score' );
		$vis_pct     = self::avg( $vis_series );
		$prior_vis   = self::avg( self::series( $prior, 'visibility_pct' ) );
		$vis_delta   = ( $vis_pct !== null && $prior_vis !== null ) ? round( $vis_pct - $prior_vis, 1 ) : null;
		$count       = count( $vis_series );
		$latest      = $count > 0 ? $vis_series[ $count - 1 ]['value'] : $vis_pct;
		$day_before  = $count > 1 ? $vis_series[ $count - 2 ]['value'] : null;

		$current   = self::aggregate_brands( $days );
		$previous  = self::aggregate_brands( $prior );
		$top       = array();
		foreach ( $current as $name => $b ) {
			$m    = is_array( $meta[ $name ] ?? null ) ? $meta[ $name ] : array();
			$p    = $previous[ $name ] ?? null;
			$vis  = round( $b['visibility'], 1 );
			$sov  = round( $b['shareOfVoice'], 1 );
			$pos  = $b['position'] !== null ? round( $b['position'], 1 ) : null;
			$vd   = $p ? round( $vis - round( $p['visibility'], 1 ), 1 ) : null;
			$top[] = array(
				'name'              => (string) $name,
				'domain'            => (string) ( $m['domain'] ?? '' ),
				'color'             => (string) ( $m['color'] ?? '' ),
				'relation'          => (string) ( $m['relation'] ?? '' ),
				'visibilityPct'     => $vis,
				'shareOfVoice'      => $sov,
				'avgPosition'       => $pos,
				'mentions'          => $b['mentions'],
				'isSelf'            => ! empty( $m['isSelf'] ),
				'delta'             => $vd,
				'visibilityDelta'   => $vd,
				'shareOfVoiceDelta' => $p ? round( $sov - round( $p['shareOfVoice'], 1 ), 1 ) : null,
				'positionDelta'     => ( $p && $pos !== null && $p['position'] !== null ) ? round( round( $p['position'], 1 ) - $pos, 1 ) : null,
			);
		}
		$brand_series = array();
		$by_type      = array();
		foreach ( $days as $d ) {
			$brands = self::decode( $d['brand_metrics_json'] );
			if ( ! empty( $brands ) ) {
				$brand_series[] = array( 'date' => (string) $d['report_date'], 'brands' => $brands );
			}
		}
		foreach ( self::PW_SENTIMENT_TYPES as $col => $def ) {
			$by_type[] = array( 'type' => $def[0], 'label' => $def[1], 'score' => self::avg( self::series( $days, $col ) ) );
		}
		$last = end( $days );

		$payload = self::filter_my_brands_payload(
			array(
				'success'               => true,
				'projectId'             => (string) ( $snap['project_id'] ?? $last['project_id'] ),
				'projectName'           => (string) ( $snap['project_name'] ?? $last['project_name'] ),
				'latestVisibilityPct'   => $latest,
				'latestVisibilityDelta' => ( $latest !== null && $day_before !== null ) ? round( $latest - $day_before, 1 ) : $vis_delta,
				'visibilityPct'         => $vis_pct,
				'visibilityDelta'       => $vis_delta,
				'shareOfVoicePct'       => null,
				'shareOfVoiceDelta'     => null,
				'avgPosition'           => null,
				'avgPositionDelta'      => null,
				'totalMentions'         => 0,
				'visibilitySeries'      => $vis_series,
				'topBrands'             => $top,
				'brandSeries'           => $brand_series,
				'sentimentScore'        => self::avg( $sent_series ),
				'sentimentByPromptType' => $by_type,
				'sentimentSeries'       => $sent_series,
				'citedUrls'             => self::decode( $snap['cited_urls_json'] ?? '' ),
				'trackedPrompts'        => self::decode( $snap['tracked_prompts_json'] ?? '' ),
			)
		);

		return array(
			'status'  => 'ok',
			'payload' => $payload,
		);
	}

	/**
	 * PromptWatch My brands = SELF + DIRECT_COMPETITOR only.
	 * When any tracked relation is present, drop unlabeled extras (Hunter Douglas, Google, Apple, …).
	 *
	 * @param array<string,mixed> $payload
	 * @return array<string,mixed>
	 */
	public static function filter_my_brands_payload( array $payload ): array {
		$top = is_array( $payload['topBrands'] ?? null ) ? $payload['topBrands'] : array();
		$has_my = false;
		foreach ( $top as $row ) {
			if ( ! is_array( $row ) ) {
				continue;
			}
			$rel = strtoupper( (string) ( $row['relation'] ?? '' ) );
			if ( ! empty( $row['isSelf'] ) || 'SELF' === $rel || 'DIRECT_COMPETITOR' === $rel ) {
				$has_my = true;
				break;
			}
		}
		if ( $has_my ) {
			$top = array_values(
				array_filter(
					$top,
					static function ( $row ): bool {
						if ( ! is_array( $row ) ) {
							return false;
						}
						$rel = strtoupper( (string) ( $row['relation'] ?? '' ) );
						return ! empty( $row['isSelf'] ) || 'DIRECT_COMPETITOR' === $rel || 'SELF' === $rel;
					}
				)
			);
		} else {
			$top = array_values(
				array_filter(
					$top,
					static function ( $row ): bool {
						if ( ! is_array( $row ) ) {
							return false;
						}
						$rel = strtoupper( (string) ( $row['relation'] ?? '' ) );
						return 'OTHER' !== $rel && 'IGNORED' !== $rel;
					}
				)
			);
		}
		$mention_sum = 0;
		foreach ( $top as $row ) {
			$mention_sum += (int) ( $row['mentions'] ?? 0 );
		}
		if ( $has_my && $mention_sum > 0 ) {
			foreach ( $top as $i => $row ) {
				$top[ $i ]['shareOfVoice'] = round( ( (int) ( $row['mentions'] ?? 0 ) / $mention_sum ) * 100, 1 );
			}
		}
		usort(
			$top,
			static function ( array $a, array $b ): int {
				$by = ( (int) ( $b['mentions'] ?? 0 ) ) <=> ( (int) ( $a['mentions'] ?? 0 ) );
				return 0 !== $by ? $by : ( (float) ( $b['visibilityPct'] ?? 0 ) <=> (float) ( $a['visibilityPct'] ?? 0 ) );
			}
		);
		$top  = array_slice( $top, 0, 20 );
		$self = $top[0] ?? null;
		foreach ( $top as $row ) {
			if ( ! empty( $row['isSelf'] ) || 'SELF' === strtoupper( (string) ( $row['relation'] ?? '' ) ) ) {
				$self = $row;
				break;
			}
		}

		$allowed = array();
		foreach ( $top as $row ) {
			$allowed[ (string) ( $row['name'] ?? '' ) ] = true;
		}
		$series = is_array( $payload['brandSeries'] ?? null ) ? $payload['brandSeries'] : array();
		if ( $has_my && ! empty( $allowed ) ) {
			foreach ( $series as $i => $day ) {
				if ( ! is_array( $day ) || ! is_array( $day['brands'] ?? null ) ) {
					continue;
				}
				$kept = array();
				foreach ( $day['brands'] as $name => $metrics ) {
					if ( isset( $allowed[ (string) $name ] ) ) {
						$kept[ $name ] = $metrics;
					}
				}
				$series[ $i ]['brands'] = $kept;
			}
		}

		$payload['topBrands']         = $top;
		$payload['brandSeries']       = $series;
		$payload['totalMentions']     = $mention_sum;
		$payload['shareOfVoicePct']   = $self['shareOfVoice'] ?? null;
		$payload['shareOfVoiceDelta'] = $self['shareOfVoiceDelta'] ?? null;
		$payload['avgPosition']       = $self['avgPosition'] ?? null;
		$payload['avgPositionDelta']  = $self['positionDelta'] ?? null;
		return $payload;
	}

	/**
	 * Card metrics for the all-accounts grid.
	 *
	 * @return array{visibilityPct:?float,visibilityDelta:?float,shareOfVoicePct:?float,sentimentScore:?float,organicLeads:int,gbpLeads:int,sparkline:array<int,array{date:string,value:float}>}
	 */
	public static function account_summary( string $site_id, string $start, string $end ): array {
		$pw   = self::promptwatch_payload( $site_id, $start, $end )['payload'];
		$ndus = self::ndus_payload( $site_id, $start, $end )['payload'];
		$by   = is_array( $ndus['primary']['by_source'] ?? null ) ? $ndus['primary']['by_source'] : array();
		return array(
			'visibilityPct'   => $pw['visibilityPct'] ?? null,
			'visibilityDelta' => $pw['visibilityDelta'] ?? null,
			'shareOfVoicePct' => $pw['shareOfVoicePct'] ?? null,
			'sentimentScore'  => $pw['sentimentScore'] ?? null,
			'organicLeads'    => (int) ( $by['google_organic'] ?? 0 ),
			'gbpLeads'        => (int) ( $by['google_business'] ?? 0 ),
			'sparkline'       => array_slice( is_array( $pw['visibilitySeries'] ?? null ) ? $pw['visibilitySeries'] : array(), -14 ),
		);
	}

	/* ---------------------------------------------------------------- helpers */

	/** @return array{status:string,payload:array<string,mixed>} */
	private static function skipped( string $reason, string $error ): array {
		return array(
			'status'  => 'skipped',
			'payload' => array( 'skipped' => true, 'reason' => $reason, 'error' => $error ),
		);
	}

	/** @return array{0:string,1:string} */
	private static function prior_window( string $start, string $end ): array {
		$s    = strtotime( $start . ' UTC' );
		$days = (int) floor( ( strtotime( $end . ' UTC' ) - $s ) / DAY_IN_SECONDS ) + 1;
		return array( gmdate( 'Y-m-d', $s - ( $days * DAY_IN_SECONDS ) ), gmdate( 'Y-m-d', $s - DAY_IN_SECONDS ) );
	}

	/** @return array<int,array<string,mixed>> */
	private static function day_rows( string $table, string $site_id, string $start, string $end ): array {
		global $wpdb;
		$rows = $wpdb->get_results(
			$wpdb->prepare( 'SELECT * FROM ' . self::table( $table ) . ' WHERE site_id = %s AND report_date BETWEEN %s AND %s ORDER BY report_date ASC', $site_id, $start, $end ),
			ARRAY_A
		);
		return is_array( $rows ) ? $rows : array();
	}

	/**
	 * Query totals keyed by hash, ordered by clicks then impressions.
	 *
	 * @param list<string> $hashes Restrict to these hashes when non-empty.
	 * @return array<string,array{query:string,clicks:int,impressions:int,position:float}>
	 */
	private static function query_aggregate( string $site_id, string $start, string $end, int $limit, array $hashes ): array {
		global $wpdb;
		$qt   = self::table( 'gsc_queries_daily' );
		$args = array( $site_id, $start, $end );
		$sql  = "SELECT query_hash, MAX(query) AS query, SUM(clicks) AS clicks, SUM(impressions) AS impressions, SUM(position_sum) AS position_sum FROM {$qt} WHERE site_id = %s AND report_date BETWEEN %s AND %s AND clicks > 0";
		if ( ! empty( $hashes ) ) {
			$sql .= ' AND query_hash IN (' . implode( ',', array_fill( 0, count( $hashes ), '%s' ) ) . ')';
			$args = array_merge( $args, $hashes );
		}
		$sql .= ' GROUP BY query_hash ORDER BY clicks DESC, impressions DESC';
		if ( $limit > 0 ) {
			$sql   .= ' LIMIT %d';
			$args[] = $limit;
		}
		$out = array();
		foreach ( (array) $wpdb->get_results( $wpdb->prepare( $sql, $args ), ARRAY_A ) as $r ) {
			$impr                    = (int) $r['impressions'];
			$out[ (string) $r['query_hash'] ] = array(
				'query'       => (string) $r['query'],
				'clicks'      => (int) $r['clicks'],
				'impressions' => $impr,
				'position'    => $impr > 0 ? (float) $r['position_sum'] / $impr : 0.0,
			);
		}
		return $out;
	}

	/**
	 * Average per-brand metrics across daily rows (mentions are summed).
	 *
	 * @param array<int,array<string,mixed>> $days
	 * @return array<string,array{visibility:float,shareOfVoice:float,position:?float,mentions:int}>
	 */
	private static function aggregate_brands( array $days ): array {
		$acc = array();
		foreach ( $days as $d ) {
			foreach ( self::decode( $d['brand_metrics_json'] ) as $name => $m ) {
				if ( ! is_array( $m ) ) {
					continue;
				}
				$a                 = $acc[ $name ] ?? array( 'v' => 0.0, 's' => 0.0, 'n' => 0, 'p' => 0.0, 'pn' => 0, 'm' => 0 );
				$a['v']           += (float) ( $m['visibility'] ?? 0 );
				$a['s']           += (float) ( $m['shareOfVoice'] ?? 0 );
				$a['n']++;
				$a['m']           += (int) ( $m['mentions'] ?? 0 );
				if ( isset( $m['position'] ) && is_numeric( $m['position'] ) ) {
					$a['p'] += (float) $m['position'];
					$a['pn']++;
				}
				$acc[ $name ] = $a;
			}
		}
		$out = array();
		foreach ( $acc as $name => $a ) {
			$out[ (string) $name ] = array(
				'visibility'   => $a['v'] / $a['n'],
				'shareOfVoice' => $a['s'] / $a['n'],
				'position'     => $a['pn'] > 0 ? $a['p'] / $a['pn'] : null,
				'mentions'     => $a['m'],
			);
		}
		return $out;
	}

	/**
	 * @param array<int,array<string,mixed>> $rows
	 * @return array<int,array{date:string,value:float}>
	 */
	private static function series( array $rows, string $col ): array {
		$out = array();
		foreach ( $rows as $r ) {
			if ( $r[ $col ] !== null ) {
				$out[] = array( 'date' => (string) $r['report_date'], 'value' => round( (float) $r[ $col ], 1 ) );
			}
		}
		return $out;
	}

	/** @param array<int,array{date:string,value:float}> $series */
	private static function avg( array $series ): ?float {
		return empty( $series ) ? null : round( array_sum( array_column( $series, 'value' ) ) / count( $series ), 1 );
	}

	/** @return array<string|int,mixed> */
	private static function decode( $json ): array {
		$data = is_string( $json ) && $json !== '' ? json_decode( $json, true ) : null;
		return is_array( $data ) ? $data : array();
	}
}

