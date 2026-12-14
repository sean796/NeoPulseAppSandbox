<?php
/**
 * White Label report reads from neo-pulse-seo-data (GitHub). No MariaDB fallback.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

trait Neo_Pulse_App_White_Label_Store_Reads {

	/** @return array{status:string,payload:array<string,mixed>} */
	public static function ga4_payload( string $site_id, string $start, string $end ): array {
		try {
			$site   = Neo_Pulse_App_Organic_Dashboard_White_Label::find_site_for_read_api( null, $site_id, null );
			$google = null;
			if ( is_array( $site ) ) {
				$google = Neo_Pulse_App_Github_Google_Data::ga4_payload_for_site( $site, $start, $end );
				if ( ( $google['status'] ?? '' ) === 'ok' ) {
					return $google;
				}
			}
			$client = Neo_Pulse_App_Github_Seo_Data::client_by_site_id( $site_id );
			if ( ! is_array( $client ) ) {
				return is_array( $google )
					? $google
					: self::skipped( 'seo_data_missing', 'Site not found in Integrations or neo-pulse-seo-data catalog.' );
			}
			$snap    = Neo_Pulse_App_Github_Seo_Data::snapshot_for_period( $client, $start, $end );
			$section = self::usable_snapshot_section( $snap, 'ga4' );
			if ( is_array( $section ) ) {
				$status = (string) ( $snap['sources']['ga4'] ?? 'ok' );
				return array( 'status' => $status, 'payload' => $section );
			}
			$path  = (string) ( $client['paths']['timeseries']['ga4'] ?? '' );
			$rows  = $path !== '' ? Neo_Pulse_App_Github_Seo_Data::get_jsonl( $path ) : array();
			$daily = array();
			foreach ( $rows as $r ) {
				$date = (string) ( $r['date'] ?? '' );
				if ( $date < $start || $date > $end ) {
					continue;
				}
				$daily[] = array(
					'date'                      => $date,
					'sessions'                  => (int) ( $r['sessions'] ?? 0 ),
					'engagedSessions'           => (int) ( $r['engagedSessions'] ?? 0 ),
					'engagementRate'            => (float) ( $r['engagementRate'] ?? 0 ),
					'averageSessionDurationSec' => (int) round( (float) ( $r['averageSessionDurationSec'] ?? 0 ) ),
					'eventsPerSession'          => (float) ( $r['eventsPerSession'] ?? 0 ),
					'eventCount'                => (int) ( $r['eventCount'] ?? 0 ),
					'keyEvents'                 => (int) ( $r['keyEvents'] ?? 0 ),
				);
			}
			if ( empty( $daily ) ) {
				return self::skipped( 'seo_data_empty', 'No GA4 rows in neo-pulse-seo-data for this period.' );
			}
			$t = array( 'sessions' => 0, 'engaged' => 0, 'events' => 0, 'keys' => 0, 'rate' => 0.0, 'dur' => 0.0, 'eps' => 0.0 );
			foreach ( $daily as $r ) {
				$s              = $r['sessions'];
				$t['sessions'] += $s;
				$t['engaged']  += $r['engagedSessions'];
				$t['events']   += $r['eventCount'];
				$t['keys']     += $r['keyEvents'];
				$t['rate']     += $r['engagementRate'] * $s;
				$t['dur']      += $r['averageSessionDurationSec'] * $s;
				$t['eps']      += $r['eventsPerSession'] * $s;
			}
			$den     = max( 1, $t['sessions'] );
			$profile = Neo_Pulse_App_Github_Seo_Data::get_json( (string) ( $client['paths']['profile'] ?? '' ) );
			return array(
				'status'  => 'ok',
				'payload' => array(
					'success'    => true,
					'propertyId' => (string) ( is_array( $profile ) ? ( $profile['ga4PropertyId'] ?? '' ) : '' ),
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
		} catch ( Throwable $e ) {
			return self::skipped( 'seo_data_error', $e->getMessage() );
		}
	}

	/** @return array{status:string,payload:array<string,mixed>} */
	public static function gsc_payload( string $site_id, string $start, string $end ): array {
		try {
			$site   = Neo_Pulse_App_Organic_Dashboard_White_Label::find_site_for_read_api( null, $site_id, null );
			$google = null;
			if ( is_array( $site ) ) {
				$google = Neo_Pulse_App_Github_Google_Data::gsc_payload_for_site( $site, $start, $end );
				if ( ( $google['status'] ?? '' ) === 'ok' ) {
					return $google;
				}
			}
			$client = Neo_Pulse_App_Github_Seo_Data::client_by_site_id( $site_id );
			if ( ! is_array( $client ) ) {
				return is_array( $google )
					? $google
					: self::skipped( 'seo_data_missing', 'Site not found in Integrations or neo-pulse-seo-data catalog.' );
			}
			$snap    = Neo_Pulse_App_Github_Seo_Data::snapshot_for_period( $client, $start, $end );
			$section = self::usable_snapshot_section( $snap, 'gsc' );
			if ( is_array( $section ) ) {
				$status = (string) ( $snap['sources']['gsc'] ?? 'ok' );
				return array( 'status' => $status, 'payload' => $section );
			}
			$path   = (string) ( $client['paths']['timeseries']['gsc'] ?? '' );
			$rows   = $path !== '' ? Neo_Pulse_App_Github_Seo_Data::get_jsonl( $path ) : array();
			$series = array();
			$clicks = 0;
			$impr   = 0;
			$pos    = 0.0;
			foreach ( $rows as $r ) {
				$date = (string) ( $r['date'] ?? '' );
				if ( $date < $start || $date > $end ) {
					continue;
				}
				$c         = (int) ( $r['clicks'] ?? 0 );
				$i         = (int) ( $r['impressions'] ?? 0 );
				$avg       = (float) ( $r['avgPosition'] ?? 0 );
				$clicks   += $c;
				$impr     += $i;
				$pos      += $avg * $i;
				$series[]  = array(
					'date'        => $date,
					'clicks'      => $c,
					'impressions' => $i,
					'avgPosition' => $avg,
				);
			}
			if ( empty( $series ) ) {
				return self::skipped( 'seo_data_empty', 'No Search Console rows in neo-pulse-seo-data for this period.' );
			}
			$keywords = self::keywords_from_monthly( $client, $start, $end );
			$profile  = Neo_Pulse_App_Github_Seo_Data::get_json( (string) ( $client['paths']['profile'] ?? '' ) );
			$property = '';
			if ( is_array( $profile ) ) {
				$property = (string) ( $profile['gscProperty'] ?? $profile['domain'] ?? '' );
			}
			return array(
				'status'  => 'ok',
				'payload' => array(
					'success'    => true,
					'property'   => $property,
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
		} catch ( Throwable $e ) {
			return self::skipped( 'seo_data_error', $e->getMessage() );
		}
	}

	/** @return array{status:string,payload:array<string,mixed>} */
	public static function gbp_payload( string $site_id, string $start, string $end ): array {
		try {
			$site = Neo_Pulse_App_Organic_Dashboard_White_Label::find_site_for_read_api( null, $site_id, null );
			if ( ! is_array( $site ) ) {
				return self::skipped( 'seo_data_missing', 'Site not found in Integrations.' );
			}
			return Neo_Pulse_App_Github_Google_Data::gbp_payload_for_site( $site, $start, $end );
		} catch ( Throwable $e ) {
			return self::skipped( 'seo_data_error', $e->getMessage() );
		}
	}

	/**
	 * @return array{minDate:?string,maxDate:?string,bySource:array<string,array{minDate:?string,maxDate:?string}>}
	 */
	public static function calendar_bounds( string $site_id ): array {
		$yesterday = Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::yesterday_utc();
		try {
			$site   = Neo_Pulse_App_Organic_Dashboard_White_Label::find_site_for_read_api( null, $site_id, null );
			$google = is_array( $site ) ? Neo_Pulse_App_Github_Google_Data::calendar_bounds_for_site( $site ) : null;
			$client = Neo_Pulse_App_Github_Seo_Data::client_by_site_id( $site_id );
			$bounds = is_array( $client ) ? ( $client['calendarBounds'] ?? null ) : null;
			if ( ! is_array( $bounds ) && is_array( $client ) ) {
				$profile = Neo_Pulse_App_Github_Seo_Data::get_json( (string) ( $client['paths']['profile'] ?? '' ) );
				$bounds  = is_array( $profile ) ? ( $profile['calendarBounds'] ?? null ) : null;
			}
			$min = null;
			$max = null;
			$by  = array();
			foreach ( array( $bounds, $google ) as $src ) {
				if ( ! is_array( $src ) ) {
					continue;
				}
				if ( ! empty( $src['minDate'] ) && is_string( $src['minDate'] ) && ( $min === null || $src['minDate'] < $min ) ) {
					$min = $src['minDate'];
				}
				if ( ! empty( $src['maxDate'] ) && is_string( $src['maxDate'] ) && ( $max === null || $src['maxDate'] > $max ) ) {
					$max = $src['maxDate'];
				}
				foreach ( (array) ( $src['bySource'] ?? array() ) as $key => $pair ) {
					if ( ! is_array( $pair ) ) {
						continue;
					}
					$by[ (string) $key ] = $pair;
				}
			}
			if ( $max === null ) {
				$max = $yesterday;
			}
			if ( $max > $yesterday ) {
				$max = $yesterday;
			}
			return array(
				'minDate'  => $min,
				'maxDate'  => $max,
				'bySource' => $by,
			);
		} catch ( Throwable $e ) {
			return array( 'minDate' => null, 'maxDate' => $yesterday, 'bySource' => array() );
		}
	}

	/** @return array{status:string,payload:array<string,mixed>} */
	public static function ndus_payload( string $site_id, string $start, string $end ): array {
		try {
			$client = Neo_Pulse_App_Github_Seo_Data::client_by_site_id( $site_id );
			if ( ! is_array( $client ) ) {
				return self::skipped( 'seo_data_missing', 'Site not found in neo-pulse-seo-data catalog.' );
			}
			$snap    = Neo_Pulse_App_Github_Seo_Data::snapshot_for_period( $client, $start, $end );
			$section = self::usable_snapshot_section( $snap, 'ndusLeads' );
			if ( is_array( $section ) ) {
				$status = (string) ( $snap['sources']['ndusLeads'] ?? 'ok' );
				return array( 'status' => $status, 'payload' => $section );
			}
			$path = (string) ( $client['paths']['monthly']['summary'] ?? '' );
			$rows = $path !== '' ? Neo_Pulse_App_Github_Seo_Data::get_jsonl( $path ) : array();
			$organic = 0;
			$gbp     = 0;
			$spam    = 0;
			$by_form = array();
			$hit     = false;
			foreach ( $rows as $r ) {
				$month = (string) ( $r['month'] ?? '' );
				if ( $month === '' ) {
					continue;
				}
				$m_start = $month . '-01';
				$m_end   = gmdate( 'Y-m-t', strtotime( $m_start . ' UTC' ) );
				if ( $m_end < $start || $m_start > $end ) {
					continue;
				}
				$ndus = is_array( $r['ndus'] ?? null ) ? $r['ndus'] : array();
				if ( ! empty( $ndus['skipped'] ) ) {
					continue;
				}
				$hit      = true;
				$organic += (int) ( $ndus['organicLeads'] ?? 0 );
				$gbp     += (int) ( $ndus['gbpLeads'] ?? 0 );
				$spam    += (int) ( $ndus['spam'] ?? 0 );
				foreach ( (array) ( $ndus['byForm'] ?? array() ) as $form => $n ) {
					$by_form[ (string) $form ] = ( $by_form[ (string) $form ] ?? 0 ) + (int) $n;
				}
			}
			if ( ! $hit ) {
				return self::skipped( 'seo_data_empty', 'No SEO lead rows in neo-pulse-seo-data for this period.' );
			}
			$by_source = array_filter(
				array(
					'google_organic'  => $organic,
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
					'labels'      => array(),
					'from'        => $start,
					'to'          => $end,
				),
			);
		} catch ( Throwable $e ) {
			return self::skipped( 'seo_data_error', $e->getMessage() );
		}
	}

	/**
	 * Ranked tab: Semrush overview, history, and top positions harvested into clients/{slug}/semrush/ranked.json.
	 *
	 * @return array{status:string,payload:array<string,mixed>}
	 */
	public static function ranked_payload( string $site_id, string $start, string $end ): array {
		try {
			$client = Neo_Pulse_App_Github_Seo_Data::client_by_site_id( $site_id );
			if ( ! is_array( $client ) ) {
				return self::skipped( 'seo_data_missing', 'Site not found in neo-pulse-seo-data catalog.' );
			}
			$doc = Neo_Pulse_App_Github_Seo_Data::get_json( (string) ( $client['paths']['semrush']['ranked'] ?? '' ) );
			if ( ! is_array( $doc ) || ! is_array( $doc['metrics'] ?? null ) ) {
				return self::skipped( 'seo_data_empty', 'No Semrush Ranked data in neo-pulse-seo-data for this client yet.' );
			}
			$history = is_array( $doc['history'] ?? null ) ? $doc['history'] : array();
			$compare = null;
			foreach ( $history as $snap ) {
				if ( (string) ( $snap['date'] ?? '' ) <= $start ) {
					$compare = $snap;
				}
			}
			$positions = is_array( $doc['positions'] ?? null ) ? $doc['positions'] : array();
			return array(
				'status'  => 'ok',
				'payload' => array(
					'success'        => true,
					'domain'         => (string) ( $doc['domain'] ?? '' ),
					'database'       => (string) ( $doc['database'] ?? '' ),
					'metrics'        => $doc['metrics'],
					'compareMetrics' => $compare === null ? null : array(
						'organicKeywords' => (float) ( $compare['organicKeywords'] ?? 0 ),
						'organicTraffic'  => (float) ( $compare['organicTraffic'] ?? 0 ),
						'trafficCost'     => (float) ( $compare['trafficCost'] ?? 0 ),
					),
					'compareDate'    => $compare['date'] ?? null,
					'trafficSeries'  => array_map(
						static function ( $snap ) {
							return array(
								'date'    => (string) ( $snap['date'] ?? '' ),
								'traffic' => (float) ( $snap['organicTraffic'] ?? 0 ),
							);
						},
						$history
					),
					'historyError'   => null,
					'positions'      => $positions,
					'displayLimit'   => count( $positions ),
					'fetchedAt'      => (string) ( $doc['fetchedAt'] ?? '' ),
				),
			);
		} catch ( Throwable $e ) {
			return self::skipped( 'seo_data_error', $e->getMessage() );
		}
	}

	/**
	 * Spend tab: dedicated client OpenRouter key snapshots in clients/{slug}/openrouter/spend.jsonl.
	 * Period spend = lifetime at the last snapshot on/before end minus lifetime before start
	 * (or the first in-range snapshot's lifetime minus its own UTC-day spend).
	 *
	 * @return array<string,mixed>
	 */
	public static function spend_payload( string $site_id, string $start, string $end ): array {
		$out = array(
			'configured'        => false,
			'keyHint'           => '',
			'usageDailyUsd'     => null,
			'usageWeeklyUsd'    => null,
			'usageMonthlyUsd'   => null,
			'usageLifetimeUsd'  => null,
			'limitUsd'          => null,
			'limitRemainingUsd' => null,
			'limitReset'        => null,
			'periodUsd'         => null,
			'periodCoverageStart' => null,
			'fetchedAt'         => '',
		);
		try {
			$client = Neo_Pulse_App_Github_Seo_Data::client_by_site_id( $site_id );
			if ( ! is_array( $client ) ) {
				return $out + array( 'error' => 'Site not found in neo-pulse-seo-data catalog.' );
			}
			$rows = Neo_Pulse_App_Github_Seo_Data::get_jsonl( Neo_Pulse_App_Openrouter_Spend_Archive::path_for_slug( (string) $client['slug'] ) );
			usort( $rows, static fn( $a, $b ) => strcmp( (string) $a['date'], (string) $b['date'] ) );
			if ( count( $rows ) === 0 ) {
				return $out + array( 'error' => 'No OpenRouter spend snapshots in neo-pulse-seo-data for this client yet.' );
			}
			$latest   = $rows[ count( $rows ) - 1 ];
			$before   = null;
			$first_in = null;
			$end_row  = null;
			foreach ( $rows as $row ) {
				$d = (string) $row['date'];
				if ( $d < $start ) {
					$before = $row;
				} elseif ( $d <= $end ) {
					$first_in = $first_in ?? $row;
					$end_row  = $row;
				}
			}
			$period   = null;
			$coverage = null;
			if ( $end_row !== null ) {
				$base     = $before !== null
					? (float) $before['usageLifetimeUsd']
					: (float) $first_in['usageLifetimeUsd'] - (float) $first_in['usageDailyUsd'];
				$period   = round( (float) $end_row['usageLifetimeUsd'] - $base, 4 );
				$coverage = $before !== null ? $start : (string) $first_in['date'];
			}
			return array_merge(
				$out,
				array(
					'configured'          => true,
					'keyHint'             => (string) ( $latest['keyHint'] ?? '' ),
					'usageDailyUsd'       => $latest['usageDailyUsd'] ?? null,
					'usageWeeklyUsd'      => $latest['usageWeeklyUsd'] ?? null,
					'usageMonthlyUsd'     => $latest['usageMonthlyUsd'] ?? null,
					'usageLifetimeUsd'    => $latest['usageLifetimeUsd'] ?? null,
					'limitUsd'            => $latest['limitUsd'] ?? null,
					'limitRemainingUsd'   => $latest['limitRemainingUsd'] ?? null,
					'periodUsd'           => $period,
					'periodCoverageStart' => $coverage,
					'fetchedAt'           => (string) ( $latest['fetchedAt'] ?? '' ),
				)
			);
		} catch ( Throwable $e ) {
			return $out + array( 'error' => $e->getMessage() );
		}
	}

	/**
	 * Local Grid tab: every workspace map location (panel active scan), then remaining index scans.
	 *
	 * @return array{status:string,payload:array<string,mixed>}
	 */
	public static function local_grid_payload( string $site_id ): array {
		try {
			$client = Neo_Pulse_App_Github_Seo_Data::client_by_site_id( $site_id );
			if ( ! is_array( $client ) ) {
				return self::skipped( 'seo_data_missing', 'Site not found in neo-pulse-seo-data catalog.' );
			}
			$slug  = (string) ( $client['slug'] ?? '' );
			$index = Neo_Pulse_App_Github_Seo_Data::get_json( (string) ( $client['paths']['localGridIndex'] ?? ( 'clients/' . $slug . '/local-grid/index.json' ) ) );
			$scans = is_array( $index ) && is_array( $index['scans'] ?? null ) ? $index['scans'] : array();
			$dir   = (string) ( $client['paths']['localGridScansDir'] ?? ( 'clients/' . $slug . '/local-grid/scans' ) );
			$share = self::collect_local_grid_share_scans( $site_id, $dir, $scans );
			$docs  = $share['scans'];
			if ( $docs === array() ) {
				return self::skipped( 'seo_data_empty', 'No Local Grid scans saved for this client yet.' );
			}
			return array(
				'status'  => 'ok',
				'payload' => array(
					'success'   => true,
					'scan'      => $docs[0],
					'scans'     => $docs,
					'locations' => $share['locations'],
				),
			);
		} catch ( Throwable $e ) {
			return self::skipped( 'seo_data_error', $e->getMessage() );
		}
	}

	/**
	 * @param list<array<string,mixed>> $index_scans
	 * @return array{scans:list<array<string,mixed>>,locations:list<array{id:string,address:string,scanId:string}>}
	 */
	private static function collect_local_grid_share_scans( string $site_id, string $dir, array $index_scans ): array {
		$panels = array();
		if ( class_exists( 'Neo_Pulse_App_Organic_Dashboard_Local_Grid' ) ) {
			$ws = Neo_Pulse_App_Organic_Dashboard_Local_Grid::load_workspace( $site_id );
			$body = is_array( $ws['body'] ?? null ) ? $ws['body'] : array();
			$workspace = is_array( $body['workspace'] ?? null ) ? $body['workspace'] : null;
			if ( is_array( $workspace ) && is_array( $workspace['panels'] ?? null ) ) {
				$panels = $workspace['panels'];
			}
		}

		$prefetch = array();
		foreach ( $index_scans as $entry ) {
			if ( ! is_array( $entry ) ) {
				continue;
			}
			$scan_id = (string) ( $entry['scanId'] ?? '' );
			if ( $scan_id === '' ) {
				continue;
			}
			$prefetch[] = rtrim( $dir, '/' ) . '/' . sanitize_file_name( $scan_id ) . '.json';
		}
		foreach ( $panels as $panel ) {
			if ( ! is_array( $panel ) ) {
				continue;
			}
			$snapshot = is_array( $panel['layoutSnapshot'] ?? null ) ? $panel['layoutSnapshot'] : null;
			$scan_id  = $snapshot ? trim( (string) ( $snapshot['activeScanId'] ?? '' ) ) : '';
			if ( $scan_id === '' ) {
				continue;
			}
			$prefetch[] = rtrim( $dir, '/' ) . '/' . sanitize_file_name( $scan_id ) . '.json';
		}
		if ( class_exists( 'Neo_Pulse_App_Organic_Dashboard_Local_Grid' ) ) {
			foreach ( Neo_Pulse_App_Organic_Dashboard_Local_Grid::list_local_stored_scan_ids( $site_id ) as $local_id ) {
				$prefetch[] = rtrim( $dir, '/' ) . '/' . sanitize_file_name( $local_id ) . '.json';
			}
		}
		if ( $prefetch !== array() ) {
			Neo_Pulse_App_Github_Seo_Data::prefetch_texts( array_values( array_unique( $prefetch ) ) );
		}

		$docs          = array();
		$locations     = array();
		$seen_scan_ids = array();
		$used_scan_ids = array();

		foreach ( $panels as $panel ) {
			if ( ! is_array( $panel ) ) {
				continue;
			}
			$panel_site = trim( (string) ( $panel['siteId'] ?? '' ) );
			if ( $panel_site !== '' && $panel_site !== $site_id ) {
				continue;
			}
			$snapshot = is_array( $panel['layoutSnapshot'] ?? null ) ? $panel['layoutSnapshot'] : null;
			$scan_id  = $snapshot ? trim( (string) ( $snapshot['activeScanId'] ?? '' ) ) : '';
			$doc      = $scan_id !== '' ? self::read_local_grid_scan_doc( $site_id, $dir, $scan_id ) : null;
			if ( ! is_array( $doc ) ) {
				$doc = self::match_local_grid_scan_for_panel( $site_id, $dir, $index_scans, $snapshot, $used_scan_ids );
			}
			$address  = '';
			if ( is_array( $snapshot ) && is_array( $snapshot['activeBusiness'] ?? null ) ) {
				$address = trim( (string) ( $snapshot['activeBusiness']['address'] ?? '' ) );
			}
			if ( ! is_array( $doc ) ) {
				$doc = self::match_local_grid_scan_by_address( $site_id, $dir, $index_scans, $address, $used_scan_ids );
			}
			self::append_local_grid_share_scan( $docs, $seen_scan_ids, $doc, $used_scan_ids );
			$panel_id = trim( (string) ( $panel['id'] ?? '' ) );
			$resolved_scan_id = is_array( $doc ) ? trim( (string) ( $doc['scanId'] ?? '' ) ) : '';
			$locations[]      = array(
				'id'      => $panel_id !== '' ? $panel_id : ( $resolved_scan_id !== '' ? $resolved_scan_id : 'panel-' . count( $locations ) ),
				'address' => $address,
				'scanId'  => $resolved_scan_id,
			);
		}

		foreach ( $index_scans as $entry ) {
			if ( ! is_array( $entry ) ) {
				continue;
			}
			$scan_id = (string) ( $entry['scanId'] ?? '' );
			if ( $scan_id === '' || isset( $seen_scan_ids[ $scan_id ] ) ) {
				continue;
			}
			self::append_local_grid_share_scan(
				$docs,
				$seen_scan_ids,
				self::read_local_grid_scan_doc( $site_id, $dir, $scan_id ),
				$used_scan_ids
			);
		}

		if ( class_exists( 'Neo_Pulse_App_Organic_Dashboard_Local_Grid' ) ) {
			foreach ( Neo_Pulse_App_Organic_Dashboard_Local_Grid::list_local_stored_scan_ids( $site_id ) as $local_id ) {
				if ( isset( $seen_scan_ids[ $local_id ] ) ) {
					continue;
				}
				self::append_local_grid_share_scan(
					$docs,
					$seen_scan_ids,
					self::read_local_grid_scan_doc( $site_id, $dir, $local_id ),
					$used_scan_ids
				);
			}
		}

		if ( count( $locations ) < 2 ) {
			$locations = array();
			foreach ( $docs as $doc ) {
				if ( ! is_array( $doc ) ) {
					continue;
				}
				$scan_id = trim( (string) ( $doc['scanId'] ?? '' ) );
				if ( $scan_id === '' ) {
					continue;
				}
				$address = '';
				if ( is_array( $doc['targetBusiness'] ?? null ) ) {
					$address = trim( (string) ( $doc['targetBusiness']['address'] ?? '' ) );
				}
				$locations[] = array(
					'id'      => $scan_id,
					'address' => $address,
					'scanId'  => $scan_id,
				);
			}
		}

		$locations = self::dedupe_local_grid_locations( $locations );
		$client    = Neo_Pulse_App_Github_Seo_Data::client_by_site_id( $site_id );
		if ( is_array( $client ) ) {
			foreach ( $locations as $i => $loc ) {
				$locations[ $i ]['label'] = self::local_grid_human_label( $client, (string) ( $loc['address'] ?? '' ) );
			}
		}

		return array(
			'scans'     => $docs,
			'locations' => $locations,
		);
	}

	/**
	 * One share tab per street. Duplicate workspace panels must not multiply tabs.
	 *
	 * @param list<array{id:string,address:string,scanId:string}> $locations
	 * @return list<array{id:string,address:string,scanId:string,label?:string}>
	 */
	private static function dedupe_local_grid_locations( array $locations ): array {
		$out  = array();
		$seen = array();
		foreach ( $locations as $loc ) {
			if ( ! is_array( $loc ) ) {
				continue;
			}
			$address = trim( (string) ( $loc['address'] ?? '' ) );
			$scan_id = trim( (string) ( $loc['scanId'] ?? '' ) );
			$id      = trim( (string) ( $loc['id'] ?? '' ) );
			$key     = self::local_grid_tab_key( $address );
			if ( $key === '' ) {
				$key = strtolower( $scan_id !== '' ? $scan_id : $id );
			}
			if ( $key === '' || isset( $seen[ $key ] ) ) {
				continue;
			}
			$seen[ $key ] = true;
			$out[]        = array(
				'id'      => $id !== '' ? $id : ( $scan_id !== '' ? $scan_id : 'loc-' . count( $out ) ),
				'address' => $address,
				'scanId'  => $scan_id,
			);
		}
		return $out;
	}

	/** City token for Local Grid tab dedupe (not province/state/postal). */
	private static function local_grid_place_key( string $address ): string {
		$address = trim( $address );
		if ( $address === '' ) {
			return '';
		}
		$parts = array_values(
			array_filter(
				array_map( 'trim', explode( ',', $address ) ),
				static function ( string $p ): bool {
					return $p !== '';
				}
			)
		);
		$regionish = static function ( string $p ) use ( &$regionish ): bool {
			$t = trim( $p );
			if ( $t === '' ) {
				return true;
			}
			if ( preg_match( '/^(canada|united states|usa|u\.s\.a\.?|u\.s\.?)$/i', $t ) ) {
				return true;
			}
			if ( preg_match( '/^[A-Z]\d[A-Z]\s?\d[A-Z]\d$/i', $t ) || preg_match( '/^\d{5}(-\d{4})?$/', $t ) ) {
				return true;
			}
			if ( preg_match( '/^(.+?)\s+([A-Z]\d[A-Z]\s?\d[A-Z]\d|\d{5}(?:-\d{4})?)$/i', $t, $m ) ) {
				return $regionish( trim( (string) $m[1] ) );
			}
			$regions = array(
				'alberta', 'british columbia', 'manitoba', 'new brunswick', 'newfoundland and labrador',
				'northwest territories', 'nova scotia', 'nunavut', 'ontario', 'prince edward island',
				'quebec', 'saskatchewan', 'yukon',
				'alabama', 'alaska', 'arizona', 'arkansas', 'california', 'colorado', 'connecticut',
				'delaware', 'florida', 'georgia', 'hawaii', 'idaho', 'illinois', 'indiana', 'iowa',
				'kansas', 'kentucky', 'louisiana', 'maine', 'maryland', 'massachusetts', 'michigan',
				'minnesota', 'mississippi', 'missouri', 'montana', 'nebraska', 'nevada', 'new hampshire',
				'new jersey', 'new mexico', 'new york', 'north carolina', 'north dakota', 'ohio', 'oklahoma',
				'oregon', 'pennsylvania', 'rhode island', 'south carolina', 'south dakota', 'tennessee',
				'texas', 'utah', 'vermont', 'virginia', 'washington', 'west virginia', 'wisconsin', 'wyoming',
				'ab', 'bc', 'mb', 'nb', 'nl', 'nt', 'ns', 'nu', 'on', 'pe', 'qc', 'sk', 'yt',
				'al', 'ak', 'az', 'ar', 'ca', 'co', 'ct', 'de', 'fl', 'ga', 'hi', 'id', 'il', 'in', 'ia',
				'ks', 'ky', 'la', 'me', 'md', 'ma', 'mi', 'mn', 'ms', 'mo', 'mt', 'ne', 'nv', 'nh', 'nj',
				'nm', 'ny', 'nc', 'nd', 'oh', 'ok', 'or', 'pa', 'ri', 'sc', 'sd', 'tn', 'tx', 'ut', 'vt',
				'va', 'wa', 'wv', 'wi', 'wy',
			);
			return in_array( strtolower( $t ), $regions, true );
		};
		while ( count( $parts ) > 1 && $regionish( (string) $parts[ count( $parts ) - 1 ] ) ) {
			array_pop( $parts );
		}
		$city = trim( (string) ( $parts[ count( $parts ) - 1 ] ?? '' ) );
		if ( $city === '' || $regionish( $city ) ) {
			$city = trim( (string) ( $parts[0] ?? '' ) );
		}
		if ( $city === '' || $regionish( $city ) ) {
			return '';
		}
		return strtolower( preg_replace( '/\s+/', ' ', $city ) );
	}

	/** Street token when the address starts with a street, not a city-only line. */
	private static function local_grid_street_key( string $address ): string {
		$address = trim( $address );
		if ( $address === '' ) {
			return '';
		}
		$first = trim( (string) explode( ',', $address )[0] );
		$city  = self::local_grid_place_key( $address );
		if ( $first === '' || strtolower( $first ) === $city ) {
			return '';
		}
		return strtolower( preg_replace( '/\s+/', ' ', $first ) );
	}

	/** Same street stays one tab. Two stores in one city keep separate tabs. */
	private static function local_grid_tab_key( string $address ): string {
		$city   = self::local_grid_place_key( $address );
		$street = self::local_grid_street_key( $address );
		if ( $city === '' ) {
			return $street;
		}
		return $street !== '' ? $city . '|' . $street : $city;
	}

	/**
	 * Human tab label: location name when it is a place, otherwise the city.
	 *
	 * @param array<string,mixed> $client
	 */
	private static function local_grid_human_label( array $client, string $address ): string {
		$city = self::local_grid_city_display( $address );
		$path = (string) ( $client['paths']['profile'] ?? '' );
		$profile = $path !== '' ? Neo_Pulse_App_Github_Seo_Data::get_json( $path ) : null;
		$business = trim( (string) ( $client['name'] ?? '' ) );
		$locations = is_array( $profile ) && is_array( $profile['locations'] ?? null ) ? $profile['locations'] : array();
		$zip = '';
		if ( preg_match( '/([A-Z]\d[A-Z]\s?\d[A-Z]\d|\d{5}(?:-\d{4})?)/i', $address, $m ) ) {
			$zip = strtoupper( preg_replace( '/\s+/', '', (string) $m[1] ) );
		}
		$street = self::local_grid_street_key( $address );
		foreach ( $locations as $loc ) {
			if ( ! is_array( $loc ) ) {
				continue;
			}
			$loc_zip = strtoupper( preg_replace( '/\s+/', '', (string) ( $loc['zip'] ?? '' ) ) );
			$loc_street = strtolower( preg_replace( '/\s+/', ' ', trim( (string) ( $loc['address'] ?? '' ) ) ) );
			$loc_city = strtolower( trim( (string) ( $loc['city'] ?? '' ) ) );
			$matched = ( $zip !== '' && $loc_zip !== '' && $zip === $loc_zip )
				|| ( $street !== '' && $loc_street !== '' && $street === $loc_street )
				|| ( $street === '' && $city !== '' && $loc_city === strtolower( $city ) );
			if ( ! $matched ) {
				continue;
			}
			$name = trim( (string) ( $loc['name'] ?? '' ) );
			if ( $name !== '' && strcasecmp( $name, $business ) !== 0 ) {
				return $name;
			}
			break;
		}
		return $city;
	}

	/** City token with the address casing, not province, state, or postal code. */
	private static function local_grid_city_display( string $address ): string {
		$address = trim( $address );
		if ( $address === '' ) {
			return '';
		}
		$parts = array_values(
			array_filter(
				array_map( 'trim', explode( ',', $address ) ),
				static function ( string $p ): bool {
					return $p !== '';
				}
			)
		);
		$key = self::local_grid_place_key( $address );
		foreach ( $parts as $part ) {
			if ( strtolower( preg_replace( '/\s+/', ' ', $part ) ) === $key ) {
				return $part;
			}
		}
		return $parts[0] ?? '';
	}

	/**
	 * @param list<array<string,mixed>> $docs
	 * @param array<string, true>     $seen_scan_ids
	 * @param list<string>             $used_scan_ids
	 * @param array<string,mixed>|null $doc
	 */
	private static function append_local_grid_share_scan( array &$docs, array &$seen_scan_ids, ?array $doc, array &$used_scan_ids ): void {
		if ( ! is_array( $doc ) ) {
			return;
		}
		$id = (string) ( $doc['scanId'] ?? '' );
		if ( $id === '' || isset( $seen_scan_ids[ $id ] ) ) {
			return;
		}
		$seen_scan_ids[ $id ] = true;
		$used_scan_ids[]      = $id;
		$docs[]               = $doc;
	}

	/** @return array<string,mixed>|null */
	private static function read_local_grid_scan_doc( string $site_id, string $dir, string $scan_id ): ?array {
		$scan_id = trim( $scan_id );
		if ( $scan_id === '' ) {
			return null;
		}
		$rel = rtrim( $dir, '/' ) . '/' . sanitize_file_name( $scan_id ) . '.json';
		if ( class_exists( 'Neo_Pulse_App_Organic_Dashboard_Local_Grid' ) ) {
			return Neo_Pulse_App_Organic_Dashboard_Local_Grid::read_scan_document( $site_id, $rel, $scan_id );
		}
		$doc = Neo_Pulse_App_Github_Seo_Data::get_json( $rel );
		if ( ! is_array( $doc ) || ! is_array( $doc['points'] ?? null ) || ( $doc['points'] ?? array() ) === array() ) {
			return null;
		}
		return $doc;
	}

	/**
	 * @param list<array<string,mixed>> $index_scans Newest first.
	 * @param array<string,mixed>|null  $snapshot    Panel layout snapshot.
	 * @param list<string>              $exclude_scan_ids
	 * @return array<string,mixed>|null
	 */
	private static function match_local_grid_scan_for_panel( string $site_id, string $dir, array $index_scans, ?array $snapshot, array $exclude_scan_ids = array() ): ?array {
		if ( ! is_array( $snapshot ) ) {
			return null;
		}
		if ( ! isset( $snapshot['centerLat'] ) || ! isset( $snapshot['centerLng'] ) ) {
			return null;
		}
		$plat = (float) $snapshot['centerLat'];
		$plng = (float) $snapshot['centerLng'];
		$pkw  = strtolower( trim( (string) ( $snapshot['keyword'] ?? '' ) ) );
		$exclude = array_fill_keys( $exclude_scan_ids, true );

		$candidate_ids = array();
		foreach ( $index_scans as $entry ) {
			if ( ! is_array( $entry ) ) {
				continue;
			}
			$scan_id = (string) ( $entry['scanId'] ?? '' );
			if ( $scan_id !== '' ) {
				$candidate_ids[] = $scan_id;
			}
		}
		if ( class_exists( 'Neo_Pulse_App_Organic_Dashboard_Local_Grid' ) ) {
			foreach ( Neo_Pulse_App_Organic_Dashboard_Local_Grid::list_local_stored_scan_ids( $site_id ) as $local_id ) {
				$candidate_ids[] = $local_id;
			}
		}
		foreach ( array_values( array_unique( $candidate_ids ) ) as $scan_id ) {
			if ( isset( $exclude[ $scan_id ] ) ) {
				continue;
			}
			$doc = self::read_local_grid_scan_doc( $site_id, $dir, $scan_id );
			if ( ! is_array( $doc ) ) {
				continue;
			}
			$dlat = abs( (float) ( $doc['centerLat'] ?? 0 ) - $plat );
			$dlng = abs( (float) ( $doc['centerLng'] ?? 0 ) - $plng );
			if ( $dlat > 0.02 || $dlng > 0.02 ) {
				continue;
			}
			$dkw = strtolower( trim( (string) ( $doc['keyword'] ?? '' ) ) );
			if ( $pkw !== '' && $dkw !== '' && $dkw !== $pkw ) {
				continue;
			}
			return $doc;
		}
		return null;
	}

	/**
	 * Attach a saved scan by place when the panel center no longer matches the scan center.
	 *
	 * @param list<array<string,mixed>> $index_scans
	 * @param list<string>              $exclude_scan_ids
	 * @return array<string,mixed>|null
	 */
	private static function match_local_grid_scan_by_address( string $site_id, string $dir, array $index_scans, string $address, array $exclude_scan_ids = array() ): ?array {
		$want = self::local_grid_tab_key( $address );
		if ( $want === '' ) {
			return null;
		}
		$exclude = array_fill_keys( $exclude_scan_ids, true );
		$candidate_ids = array();
		foreach ( $index_scans as $entry ) {
			if ( ! is_array( $entry ) ) {
				continue;
			}
			$scan_id = (string) ( $entry['scanId'] ?? '' );
			if ( $scan_id !== '' ) {
				$candidate_ids[] = $scan_id;
			}
		}
		if ( class_exists( 'Neo_Pulse_App_Organic_Dashboard_Local_Grid' ) ) {
			foreach ( Neo_Pulse_App_Organic_Dashboard_Local_Grid::list_local_stored_scan_ids( $site_id ) as $local_id ) {
				$candidate_ids[] = $local_id;
			}
		}
		foreach ( array_values( array_unique( $candidate_ids ) ) as $scan_id ) {
			if ( isset( $exclude[ $scan_id ] ) ) {
				continue;
			}
			$doc = self::read_local_grid_scan_doc( $site_id, $dir, $scan_id );
			if ( ! is_array( $doc ) ) {
				continue;
			}
			$scan_address = '';
			if ( is_array( $doc['targetBusiness'] ?? null ) ) {
				$scan_address = trim( (string) ( $doc['targetBusiness']['address'] ?? '' ) );
			}
			if ( self::local_grid_tab_key( $scan_address ) === $want ) {
				return $doc;
			}
		}
		return null;
	}

	/** @return array{status:string,payload:array<string,mixed>} */
	public static function promptwatch_payload( string $site_id, string $start, string $end ): array {
		try {
			$client = Neo_Pulse_App_Github_Seo_Data::client_by_site_id( $site_id );
			if ( ! is_array( $client ) ) {
				return self::skipped( 'seo_data_missing', 'Site not found in neo-pulse-seo-data catalog.' );
			}
			$snap    = Neo_Pulse_App_Github_Seo_Data::snapshot_for_period( $client, $start, $end );
			$section = self::usable_snapshot_section( $snap, 'promptwatch' );
			if ( is_array( $section ) ) {
				$by_type = is_array( $section['sentimentByPromptType'] ?? null ) ? $section['sentimentByPromptType'] : array();
				if ( $by_type === array() ) {
					foreach ( self::PW_SENTIMENT_TYPES as $def ) {
						$by_type[] = array( 'type' => $def[0], 'label' => $def[1], 'score' => null );
					}
				}
				$by_type = self::fill_sentiment_by_type_from_snapshots( $client, $start, $end, $by_type );
				$section['sentimentByPromptType'] = self::fill_sentiment_by_type_from_promptwatch( $client, $start, $end, $by_type );
				$status  = (string) ( $snap['sources']['promptwatch'] ?? 'ok' );
				$payload = Neo_Pulse_App_White_Label_Store_Warehouse_Reads::filter_my_brands_payload( $section );
				return array( 'status' => $status, 'payload' => $payload );
			}
			$path = (string) ( $client['paths']['timeseries']['promptwatch'] ?? '' );
			$rows = $path !== '' ? Neo_Pulse_App_Github_Seo_Data::get_jsonl( $path ) : array();
			$days = array();
			foreach ( $rows as $r ) {
				$date = (string) ( $r['date'] ?? '' );
				if ( $date < $start || $date > $end ) {
					continue;
				}
				$days[] = array(
					'report_date'         => $date,
					'visibility_pct'      => $r['visibilityPct'] ?? null,
					'sentiment_score'     => $r['sentimentScore'] ?? null,
					'sentiment_organic'   => $r['sentimentOrganic'] ?? $r['sentiment_organic'] ?? null,
					'sentiment_comp'      => $r['sentimentComp'] ?? $r['sentiment_comp'] ?? null,
					'sentiment_brand'     => $r['sentimentBrand'] ?? $r['sentiment_brand'] ?? null,
					'brand_metrics_json'  => isset( $r['brands'] ) ? wp_json_encode( $r['brands'] ) : '',
					'project_id'          => '',
					'project_name'        => '',
				);
			}
			if ( empty( $days ) ) {
				return self::skipped( 'seo_data_empty', 'No PromptWatch rows in neo-pulse-seo-data for this period.' );
			}
			[ $p_start, $p_end ] = self::prior_window( $start, $end );
			$prior_rows          = array();
			foreach ( $rows as $r ) {
				$date = (string) ( $r['date'] ?? '' );
				if ( $date < $p_start || $date > $p_end ) {
					continue;
				}
				$prior_rows[] = array(
					'report_date'        => $date,
					'visibility_pct'     => $r['visibilityPct'] ?? null,
					'sentiment_score'    => $r['sentimentScore'] ?? null,
					'brand_metrics_json' => isset( $r['brands'] ) ? wp_json_encode( $r['brands'] ) : '',
				);
			}
			$pw_snap = Neo_Pulse_App_Github_Seo_Data::get_json( (string) ( $client['paths']['promptwatchSnapshot'] ?? '' ) );
			$pw_snap = is_array( $pw_snap ) ? $pw_snap : array();
			$meta    = is_array( $pw_snap['brandMeta'] ?? null ) ? $pw_snap['brandMeta'] : array();
			if ( is_array( $pw_snap['topBrands'] ?? null ) ) {
				foreach ( $pw_snap['topBrands'] as $tb ) {
					if ( ! is_array( $tb ) ) {
						continue;
					}
					$tb_name = trim( (string) ( $tb['name'] ?? '' ) );
					if ( $tb_name === '' || isset( $meta[ $tb_name ] ) ) {
						continue;
					}
					$meta[ $tb_name ] = array(
						'domain'   => (string) ( $tb['domain'] ?? '' ),
						'color'    => (string) ( $tb['color'] ?? '' ),
						'relation' => (string) ( $tb['relation'] ?? '' ),
						'isSelf'   => ! empty( $tb['isSelf'] ),
					);
				}
			}

			$vis_series  = self::series( $days, 'visibility_pct' );
			$sent_series = self::series( $days, 'sentiment_score' );
			$vis_pct     = self::avg( $vis_series );
			$prior_vis   = self::avg( self::series( $prior_rows, 'visibility_pct' ) );
			$vis_delta   = ( $vis_pct !== null && $prior_vis !== null ) ? round( $vis_pct - $prior_vis, 1 ) : null;
			$count       = count( $vis_series );
			$latest      = $count > 0 ? $vis_series[ $count - 1 ]['value'] : $vis_pct;
			$day_before  = $count > 1 ? $vis_series[ $count - 2 ]['value'] : null;

			$current  = self::aggregate_brands( $days );
			$previous = self::aggregate_brands( $prior_rows );
			$top      = array();
			foreach ( $current as $name => $b ) {
				$m   = is_array( $meta[ $name ] ?? null ) ? $meta[ $name ] : array();
				$p   = $previous[ $name ] ?? null;
				$vis = round( $b['visibility'], 1 );
				$sov = round( $b['shareOfVoice'], 1 );
				$pos = $b['position'] !== null ? round( $b['position'], 1 ) : null;
				$vd  = $p ? round( $vis - round( $p['visibility'], 1 ), 1 ) : null;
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
			foreach ( $days as $d ) {
				$brands = self::decode( $d['brand_metrics_json'] );
				if ( ! empty( $brands ) ) {
					$brand_series[] = array( 'date' => (string) $d['report_date'], 'brands' => $brands );
				}
			}
			$by_type = array();
			foreach ( self::PW_SENTIMENT_TYPES as $col => $def ) {
				$by_type[] = array( 'type' => $def[0], 'label' => $def[1], 'score' => self::avg( self::series( $days, $col ) ) );
			}
			// Timeseries JSONL often lacks typed daily columns; period snapshots hold the averages.
			$by_type = self::fill_sentiment_by_type_from_snapshots( $client, $start, $end, $by_type );
			$by_type = self::fill_sentiment_by_type_from_promptwatch( $client, $start, $end, $by_type );
			$payload = Neo_Pulse_App_White_Label_Store_Warehouse_Reads::filter_my_brands_payload(
				array(
					'success'               => true,
					'projectId'             => (string) ( $pw_snap['projectId'] ?? '' ),
					'projectName'           => (string) ( $pw_snap['projectName'] ?? '' ),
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
					'citedUrls'             => is_array( $pw_snap['citedUrls'] ?? null ) ? $pw_snap['citedUrls'] : array(),
					'trackedPrompts'        => is_array( $pw_snap['trackedPrompts'] ?? null ) ? $pw_snap['trackedPrompts'] : array(),
				)
			);
			return array(
				'status'  => 'ok',
				'payload' => $payload,
			);
		} catch ( Throwable $e ) {
			return self::skipped( 'seo_data_error', $e->getMessage() );
		}
	}

	/**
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

	/**
	 * @param array<string,mixed> $client
	 * @return list<array<string,mixed>>
	 */
	private static function keywords_from_monthly( array $client, string $start, string $end ): array {
		$path = (string) ( $client['paths']['monthly']['gscTopKeywords'] ?? '' );
		if ( $path === '' ) {
			return array();
		}
		$best = null;
		foreach ( Neo_Pulse_App_Github_Seo_Data::get_jsonl( $path ) as $row ) {
			$m_start = (string) ( $row['startDate'] ?? ( ( $row['month'] ?? '' ) . '-01' ) );
			$m_end   = (string) ( $row['endDate'] ?? '' );
			if ( $m_end === '' && isset( $row['month'] ) ) {
				$m_end = gmdate( 'Y-m-t', strtotime( $m_start . ' UTC' ) );
			}
			if ( $m_end < $start || $m_start > $end ) {
				continue;
			}
			if ( ! empty( $row['skipped'] ) ) {
				continue;
			}
			if ( $best === null || $m_end > (string) ( $best['endDate'] ?? '' ) ) {
				$best = $row;
			}
		}
		$keywords = is_array( $best['topKeywords'] ?? null ) ? $best['topKeywords'] : array();
		$out      = array();
		foreach ( $keywords as $q ) {
			if ( ! is_array( $q ) ) {
				continue;
			}
			$out[] = array(
				'query'               => (string) ( $q['query'] ?? '' ),
				'currentRanking'      => (float) ( $q['currentRanking'] ?? $q['position'] ?? 0 ),
				'previousRanking'     => (float) ( $q['previousRanking'] ?? 0 ),
				'rankingChange'       => (float) ( $q['rankingChange'] ?? 0 ),
				'currentClicks'       => (int) ( $q['currentClicks'] ?? $q['clicks'] ?? 0 ),
				'previousClicks'      => (int) ( $q['previousClicks'] ?? 0 ),
				'clicksChange'        => (int) ( $q['clicksChange'] ?? 0 ),
				'currentImpressions'  => (int) ( $q['currentImpressions'] ?? $q['impressions'] ?? 0 ),
				'previousImpressions' => (int) ( $q['previousImpressions'] ?? 0 ),
				'impressionsChange'   => (int) ( $q['impressionsChange'] ?? 0 ),
			);
		}
		return array_slice( $out, 0, 25 );
	}

	/**
	 * A warehouse-empty preset snapshot must not hide JSONL history.
	 *
	 * @param array<string,mixed>|null $snap
	 * @return array<string,mixed>|null
	 */
	private static function usable_snapshot_section( ?array $snap, string $key ): ?array {
		if ( ! is_array( $snap ) || ! isset( $snap[ $key ] ) || ! is_array( $snap[ $key ] ) ) {
			return null;
		}
		$section = $snap[ $key ];
		if ( ! empty( $section['skipped'] ) || empty( $section['success'] ) ) {
			return null;
		}
		return $section;
	}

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

	/**
	 * When timeseries JSONL lacks typed daily sentiment, use an exact-period snapshot's averages.
	 *
	 * @param array<string,mixed>              $client
	 * @param list<array{type:string,label:string,score:?float}> $by_type
	 * @return list<array{type:string,label:string,score:?float}>
	 */
	private static function fill_sentiment_by_type_from_snapshots( array $client, string $start, string $end, array $by_type ): array {
		$missing = false;
		foreach ( $by_type as $row ) {
			if ( ! isset( $row['score'] ) || $row['score'] === null ) {
				$missing = true;
				break;
			}
		}
		if ( ! $missing ) {
			return $by_type;
		}
		$snap = Neo_Pulse_App_Github_Seo_Data::snapshot_for_period( $client, $start, $end );
		$from = is_array( $snap['promptwatch']['sentimentByPromptType'] ?? null )
			? $snap['promptwatch']['sentimentByPromptType']
			: null;
		if ( ! is_array( $from ) || empty( $from ) ) {
			return $by_type;
		}
		$by_key = array();
		foreach ( $from as $row ) {
			if ( ! is_array( $row ) ) {
				continue;
			}
			$type = (string) ( $row['type'] ?? '' );
			if ( $type === '' || ! isset( $row['score'] ) || $row['score'] === null ) {
				continue;
			}
			$by_key[ $type ] = is_numeric( $row['score'] ) ? round( (float) $row['score'], 1 ) : null;
		}
		if ( empty( $by_key ) ) {
			return $by_type;
		}
		$out = array();
		foreach ( $by_type as $row ) {
			$type = (string) ( $row['type'] ?? '' );
			$out[] = array(
				'type'  => $type,
				'label' => (string) ( $row['label'] ?? $type ),
				'score' => array_key_exists( $type, $by_key ) ? $by_key[ $type ] : ( $row['score'] ?? null ),
			);
		}
		return $out;
	}

	/**
	 * Stored daily files have the overall sentiment score and not the three prompt types.
	 * Ask PromptWatch for those averages when they are missing. Leave the rows unchanged when the call has nothing.
	 *
	 * @param array<string,mixed> $client
	 * @param list<array{type:string,label:string,score:?float}> $by_type
	 * @return list<array{type:string,label:string,score:?float}>
	 */
	private static function fill_sentiment_by_type_from_promptwatch( array $client, string $start, string $end, array $by_type ): array {
		$missing = false;
		foreach ( $by_type as $row ) {
			if ( ! isset( $row['score'] ) || $row['score'] === null ) {
				$missing = true;
				break;
			}
		}
		if ( ! $missing ) {
			return $by_type;
		}
		$domain = trim( (string) ( $client['domain'] ?? '' ) );
		$domain = (string) preg_replace( '#^https?://#', '', $domain );
		$domain = (string) preg_replace( '/^www\./', '', $domain );
		if ( $domain === '' ) {
			return $by_type;
		}
		$site_url = 'https://' . $domain;
		$fresh    = Neo_Pulse_App_Organic_Dashboard_Promptwatch_Weekly::sentiment_by_prompt_type(
			array(
				'site_url' => $site_url,
				'body'     => array( 'siteUrl' => $site_url ),
				'primary'  => array( 'startDate' => $start, 'endDate' => $end ),
			)
		);
		$by_key = array();
		foreach ( $fresh as $row ) {
			if ( ! is_array( $row ) ) {
				continue;
			}
			$type = (string) ( $row['type'] ?? '' );
			if ( $type === '' || ! isset( $row['score'] ) || $row['score'] === null ) {
				continue;
			}
			$by_key[ $type ] = is_numeric( $row['score'] ) ? round( (float) $row['score'], 1 ) : null;
		}
		if ( $by_key === array() ) {
			return $by_type;
		}
		$out = array();
		foreach ( $by_type as $row ) {
			$type  = (string) ( $row['type'] ?? '' );
			$out[] = array(
				'type'  => $type,
				'label' => (string) ( $row['label'] ?? $type ),
				'score' => array_key_exists( $type, $by_key ) ? $by_key[ $type ] : ( $row['score'] ?? null ),
			);
		}
		return $out;
	}

	/**
	 * @param array<int,array<string,mixed>> $days
	 * @return array<string,array{visibility:float,shareOfVoice:float,position:?float,mentions:int}>
	 */
	private static function aggregate_brands( array $days ): array {
		$acc = array();
		foreach ( $days as $d ) {
			foreach ( self::decode( $d['brand_metrics_json'] ?? '' ) as $name => $m ) {
				if ( ! is_array( $m ) ) {
					continue;
				}
				$a       = $acc[ $name ] ?? array( 'v' => 0.0, 's' => 0.0, 'n' => 0, 'p' => 0.0, 'pn' => 0, 'm' => 0 );
				$a['v'] += (float) ( $m['visibility'] ?? 0 );
				$a['s'] += (float) ( $m['shareOfVoice'] ?? 0 );
				$a['n']++;
				$a['m'] += (int) ( $m['mentions'] ?? 0 );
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
			if ( ( $r[ $col ] ?? null ) !== null ) {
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
