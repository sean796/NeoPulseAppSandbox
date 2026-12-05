<?php
/**
 * Domain-rooted Google datasets in neo-pulse-seo-data (sites.json + daily CSV + monthly JSON).
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Github_Google_Data {

	private const MAX_MONTHLY_FILES = 12;

	/** @var array<string,mixed>|null */
	private static $sites_mem = null;

	/**
	 * @return array{sites:list<array<string,mixed>>}
	 */
	public static function sites_index(): array {
		if ( is_array( self::$sites_mem ) ) {
			return self::$sites_mem;
		}
		$doc = Neo_Pulse_App_Github_Seo_Data::get_json( 'sites.json' );
		if ( ! is_array( $doc ) || ! is_array( $doc['sites'] ?? null ) ) {
			self::$sites_mem = array( 'sites' => array() );
			return self::$sites_mem;
		}
		self::$sites_mem = $doc;
		return self::$sites_mem;
	}

	/**
	 * Resolve domain folders for an Integrations site (may be multiple when GA/GBP live under a staging folder).
	 *
	 * @param array<string,mixed> $site Integrations site row (id, siteUrl, ga4PropertyId, …).
	 * @return array{folders:list<string>,gscFolder:?string,gaFolder:?string,gbpFolder:?string,gscProperty:?string,gaProperty:?string,bounds:array<string,array{minDate:?string,maxDate:?string}>}
	 */
	public static function resolve_folders_for_site( array $site ): array {
		$host = self::host_from_url( (string) ( $site['siteUrl'] ?? '' ) );
		$ga4  = self::normalize_ga_property( (string) ( $site['ga4PropertyId'] ?? $site['ga4_property_id'] ?? '' ) );
		$out  = array(
			'folders'     => array(),
			'gscFolder'   => null,
			'gaFolder'    => null,
			'gbpFolder'   => null,
			'gscProperty' => null,
			'gaProperty'  => null,
			'bounds'      => array(),
		);
		if ( $host === '' && $ga4 === '' ) {
			return $out;
		}

		$folders = array();
		foreach ( (array) ( self::sites_index()['sites'] ?? array() ) as $row ) {
			if ( ! is_array( $row ) ) {
				continue;
			}
			$folder = trim( (string) ( $row['folder'] ?? '' ) );
			if ( $folder === '' ) {
				continue;
			}
			$folder_host = self::host_from_url( 'https://' . $folder );
			$site_host   = self::host_from_url( (string) ( $row['site'] ?? '' ) );
			$items       = is_array( $row['items'] ?? null ) ? $row['items'] : array();
			$match_host  = ( $host !== '' && ( $folder_host === $host || $site_host === $host ) );
			$match_gsc   = false;
			$match_ga    = false;
			$has_gbp     = false;
			$gsc_prop    = null;
			$ga_prop     = null;
			foreach ( $items as $item ) {
				if ( ! is_array( $item ) ) {
					continue;
				}
				$source = strtolower( trim( (string) ( $item['source'] ?? '' ) ) );
				$raw    = trim( (string) ( $item['item'] ?? '' ) );
				$earliest = isset( $item['earliest'] ) && is_string( $item['earliest'] ) ? $item['earliest'] : null;
				$latest   = isset( $item['latest'] ) && is_string( $item['latest'] ) ? $item['latest'] : null;
				if ( $source === 'gsc' ) {
					$gsc_host = self::host_from_gsc_property( $raw );
					if ( $host !== '' && ( $gsc_host === $host || $match_host ) ) {
						$match_gsc = true;
						$gsc_prop  = $raw !== '' ? $raw : $gsc_prop;
						self::widen_bound( $out['bounds'], 'gsc', $earliest, $latest );
					}
				} elseif ( $source === 'ga' ) {
					$norm = self::normalize_ga_property( $raw );
					if ( ( $ga4 !== '' && $norm === $ga4 ) || ( $match_host && $norm !== '' ) ) {
						$match_ga = true;
						$ga_prop  = $norm !== '' ? $norm : $ga_prop;
						self::widen_bound( $out['bounds'], 'ga4', $earliest, $latest );
					}
				} elseif ( $source === 'gbp' ) {
					// Mark for a second pass after gsc/ga flags settle on this folder.
					$has_gbp = true;
					self::widen_bound( $out['bounds'], 'gbp', $earliest, $latest );
				}
			}
			// Only keep GBP when this folder also matches the client (host, GSC domain, or GA property).
			if ( $has_gbp && ! $match_host && ! $match_gsc && ! $match_ga ) {
				$has_gbp = false;
			}
			if ( ! $match_host && ! $match_gsc && ! $match_ga && ! $has_gbp ) {
				continue;
			}
			$folders[ $folder ] = true;
			if ( $match_gsc || ( $match_host && $out['gscFolder'] === null ) ) {
				if ( $out['gscFolder'] === null || $folder_host === $host ) {
					$out['gscFolder'] = $folder;
					if ( $gsc_prop ) {
						$out['gscProperty'] = $gsc_prop;
					}
				}
			}
			if ( $match_ga ) {
				$out['gaFolder'] = $folder;
				if ( $ga_prop ) {
					$out['gaProperty'] = $ga_prop;
				}
			}
			if ( $has_gbp || ( $match_ga && $out['gbpFolder'] === null ) ) {
				foreach ( $items as $item ) {
					if ( is_array( $item ) && strtolower( (string) ( $item['source'] ?? '' ) ) === 'gbp' ) {
						$out['gbpFolder'] = $folder;
						break;
					}
				}
			}
		}

		// Second pass: if GA/GBP still missing, pick any folder that carries the GA property or GSC domain.
		if ( ( $out['gaFolder'] === null || $out['gbpFolder'] === null ) && ( $ga4 !== '' || $host !== '' ) ) {
			foreach ( (array) ( self::sites_index()['sites'] ?? array() ) as $row ) {
				if ( ! is_array( $row ) ) {
					continue;
				}
				$folder = trim( (string) ( $row['folder'] ?? '' ) );
				foreach ( (array) ( $row['items'] ?? array() ) as $item ) {
					if ( ! is_array( $item ) ) {
						continue;
					}
					$source = strtolower( trim( (string) ( $item['source'] ?? '' ) ) );
					$raw    = trim( (string) ( $item['item'] ?? '' ) );
					if ( $out['gaFolder'] === null && $source === 'ga' && $ga4 !== '' && self::normalize_ga_property( $raw ) === $ga4 ) {
						$out['gaFolder']   = $folder;
						$out['gaProperty'] = $ga4;
						$folders[ $folder ] = true;
						self::widen_bound( $out['bounds'], 'ga4', $item['earliest'] ?? null, $item['latest'] ?? null );
					}
					if ( $out['gbpFolder'] === null && $source === 'gbp' && $out['gaFolder'] === $folder ) {
						$out['gbpFolder'] = $folder;
						$folders[ $folder ] = true;
						self::widen_bound( $out['bounds'], 'gbp', $item['earliest'] ?? null, $item['latest'] ?? null );
					}
					if ( $out['gscFolder'] === null && $source === 'gsc' && $host !== '' && self::host_from_gsc_property( $raw ) === $host ) {
						$out['gscFolder']   = $folder;
						$out['gscProperty'] = $raw;
						$folders[ $folder ] = true;
						self::widen_bound( $out['bounds'], 'gsc', $item['earliest'] ?? null, $item['latest'] ?? null );
					}
				}
			}
		}

		$out['folders'] = array_keys( $folders );
		return $out;
	}

	/**
	 * @return array{status:string,payload:array<string,mixed>}
	 */
	public static function gsc_payload_for_site( array $site, string $start, string $end ): array {
		$resolved = self::resolve_folders_for_site( $site );
		$folder   = $resolved['gscFolder'];
		if ( $folder === null ) {
			return self::skipped( 'google_data_missing', 'No GSC domain folder in neo-pulse-seo-data sites.json.' );
		}
		$rows = self::read_gsc_daily( $folder, $start, $end );
		if ( empty( $rows ) ) {
			return self::skipped( 'google_data_empty', 'No GSC daily rows in neo-pulse-seo-data for this period.' );
		}
		$clicks = 0;
		$impr   = 0;
		$pos    = 0.0;
		$series = array();
		foreach ( $rows as $r ) {
			$clicks += $r['clicks'];
			$impr   += $r['impressions'];
			$pos    += $r['avgPosition'] * $r['impressions'];
			$series[] = $r;
		}
		$monthly = self::read_monthly_bundle( $folder, $start, $end );
		$keywords = self::top_queries_from_monthly( $monthly );
		$pages    = self::top_gsc_pages_from_monthly( $monthly );
		return array(
			'status'  => 'ok',
			'payload' => array(
				'success'    => true,
				'property'   => $resolved['gscProperty'] ?? ( 'sc-domain:' . self::host_from_url( (string) ( $site['siteUrl'] ?? '' ) ) ),
				'stats'      => array(
					'currentPeriod' => array(
						'startDate'        => $start,
						'endDate'          => $end,
						'clicks'           => $clicks,
						'impressions'      => $impr,
						'ctr'              => $impr > 0 ? $clicks / $impr : 0.0,
						'avgPosition'      => $impr > 0 ? $pos / $impr : 0.0,
						'pagesCount'       => count( $pages ),
						'searchTermsCount' => count( $keywords ),
					),
					'topKeywords'   => $keywords,
				),
				'timeseries' => $series,
				'topPages'   => $pages,
				'monthly'    => Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::gsc_monthly_rows( $start, $end, $series ),
			),
		);
	}

	/**
	 * @return array{status:string,payload:array<string,mixed>}
	 */
	public static function ga4_payload_for_site( array $site, string $start, string $end ): array {
		$resolved = self::resolve_folders_for_site( $site );
		$folder   = $resolved['gaFolder'];
		if ( $folder === null ) {
			return self::skipped( 'google_data_missing', 'No GA4 domain folder in neo-pulse-seo-data sites.json.' );
		}
		$daily = self::read_ga_daily( $folder, $start, $end );
		if ( empty( $daily ) ) {
			return self::skipped( 'google_data_empty', 'No GA4 daily rows in neo-pulse-seo-data for this period.' );
		}
		$t = array( 'sessions' => 0, 'engaged' => 0, 'events' => 0, 'keys' => 0, 'rate' => 0.0, 'dur' => 0.0, 'views' => 0, 'users' => 0, 'newUsers' => 0 );
		foreach ( $daily as $r ) {
			$s              = $r['sessions'];
			$t['sessions'] += $s;
			$t['engaged']  += $r['engagedSessions'];
			$t['keys']     += $r['keyEvents'];
			$t['rate']     += $r['engagementRate'] * $s;
			$t['dur']      += $r['averageSessionDurationSec'] * $s;
			$t['views']    += $r['screenPageViews'];
			$t['users']    += $r['activeUsers'];
			$t['newUsers'] += $r['newUsers'];
		}
		$den     = max( 1, $t['sessions'] );
		$monthly = self::read_monthly_bundle( $folder, $start, $end );
		$pages   = self::top_ga_pages_from_monthly( $monthly );
		return array(
			'status'  => 'ok',
			'payload' => array(
				'success'    => true,
				'propertyId' => $resolved['gaProperty'] ?? self::normalize_ga_property( (string) ( $site['ga4PropertyId'] ?? '' ) ),
				'channel'    => 'Organic Search',
				'totals'     => array(
					'sessions'                  => $t['sessions'],
					'engagedSessions'           => $t['engaged'],
					'engagementRate'            => $t['sessions'] > 0 ? $t['rate'] / $den : 0.0,
					'averageSessionDurationSec' => (int) round( $t['dur'] / $den ),
					'eventCount'                => $t['events'],
					'keyEvents'                 => $t['keys'],
					'activeUsers'               => $t['users'],
					'newUsers'                  => $t['newUsers'],
					'screenPageViews'           => $t['views'],
				),
				'daily'      => $daily,
				'topPages'   => $pages,
				'monthly'    => Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::ga4_monthly_rows( $start, $end, $daily ),
			),
		);
	}

	/**
	 * @return array{status:string,payload:array<string,mixed>}
	 */
	public static function gbp_payload_for_site( array $site, string $start, string $end ): array {
		$resolved = self::resolve_folders_for_site( $site );
		$folder   = $resolved['gbpFolder'] ?? $resolved['gaFolder'];
		if ( $folder === null ) {
			return self::skipped( 'google_data_missing', 'No GBP domain folder in neo-pulse-seo-data sites.json.' );
		}
		$parsed = self::read_gbp_daily( $folder, $start, $end );
		if ( empty( $parsed['daily'] ) ) {
			return self::skipped( 'google_data_empty', 'No GBP daily rows in neo-pulse-seo-data for this period.' );
		}
		return array(
			'status'  => 'ok',
			'payload' => array(
				'success'   => true,
				'totals'    => $parsed['totals'],
				'daily'     => $parsed['daily'],
				'locations' => $parsed['locations'],
			),
		);
	}

	/**
	 * Calendar bounds from sites.json items for this Integrations site.
	 *
	 * @param array<string,mixed> $site
	 * @return array{minDate:?string,maxDate:?string,bySource:array<string,array{minDate:?string,maxDate:?string}>}
	 */
	public static function calendar_bounds_for_site( array $site ): array {
		$resolved  = self::resolve_folders_for_site( $site );
		$yesterday = Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::yesterday_utc();
		$by        = $resolved['bounds'];
		$min       = null;
		$max       = null;
		foreach ( $by as $b ) {
			if ( ! empty( $b['minDate'] ) && ( $min === null || $b['minDate'] < $min ) ) {
				$min = $b['minDate'];
			}
			if ( ! empty( $b['maxDate'] ) && ( $max === null || $b['maxDate'] > $max ) ) {
				$max = $b['maxDate'];
			}
		}
		if ( $max !== null && $max > $yesterday ) {
			$max = $yesterday;
		}
		return array(
			'minDate'  => $min,
			'maxDate'  => $max ?? $yesterday,
			'bySource' => $by,
		);
	}

	/**
	 * Repo files the gsc / ga4 / gbp payloads will read for this site and window (for one parallel prefetch).
	 *
	 * @param array<string,mixed> $site
	 * @param list<string>        $sections Any of gsc, ga4, gbp.
	 * @return list<string>
	 */
	public static function repo_paths_for_site( array $site, string $start, string $end, array $sections ): array {
		$resolved = self::resolve_folders_for_site( $site );
		$months   = array_slice( self::months_in_range( $start, $end ), -self::MAX_MONTHLY_FILES );
		$paths    = array();
		$folders  = array(
			'gsc' => array( $resolved['gscFolder'], 'gsc-daily.csv', true ),
			'ga4' => array( $resolved['gaFolder'], 'ga-daily.csv', true ),
			'gbp' => array( $resolved['gbpFolder'] ?? $resolved['gaFolder'], 'gbp-daily.csv', false ),
		);
		foreach ( $folders as $section => list( $folder, $file, $monthly ) ) {
			if ( $folder === null || ! in_array( $section, $sections, true ) ) {
				continue;
			}
			$paths[] = $folder . '/' . $file;
			if ( $monthly ) {
				foreach ( $months as $ym ) {
					$paths[] = $folder . '/monthly/' . $ym . '.json';
				}
			}
		}
		return $paths;
	}

	/* ---------------------------------------------------------------- readers */

	/**
	 * @return list<array{date:string,clicks:int,impressions:int,avgPosition:float}>
	 */
	private static function read_gsc_daily( string $folder, string $start, string $end ): array {
		$path = $folder . '/gsc-daily.csv';
		$raw  = Neo_Pulse_App_Github_Seo_Data::get_text( $path );
		if ( $raw === null || trim( $raw ) === '' ) {
			return array();
		}
		$out = array();
		foreach ( self::parse_csv( $raw ) as $row ) {
			$date = (string) ( $row['date'] ?? '' );
			if ( $date < $start || $date > $end ) {
				continue;
			}
			$out[] = array(
				'date'        => $date,
				'clicks'      => (int) ( $row['clicks'] ?? 0 ),
				'impressions' => (int) ( $row['impressions'] ?? 0 ),
				'avgPosition' => (float) ( $row['position'] ?? 0 ),
			);
		}
		return $out;
	}

	/**
	 * @return list<array<string,mixed>>
	 */
	private static function read_ga_daily( string $folder, string $start, string $end ): array {
		$path = $folder . '/ga-daily.csv';
		$raw  = Neo_Pulse_App_Github_Seo_Data::get_text( $path );
		if ( $raw === null || trim( $raw ) === '' ) {
			return array();
		}
		$out = array();
		foreach ( self::parse_csv( $raw ) as $row ) {
			$date = (string) ( $row['date'] ?? '' );
			if ( $date < $start || $date > $end ) {
				continue;
			}
			$sessions = (int) ( $row['sessions'] ?? 0 );
			$rate     = (float) ( $row['engagementRate'] ?? 0 );
			// CSV engagementRate is 0..1; engagedSessions is not present so derive.
			$engaged  = (int) round( $sessions * max( 0.0, min( 1.0, $rate ) ) );
			$out[]    = array(
				'date'                      => $date,
				'sessions'                  => $sessions,
				'engagedSessions'           => $engaged,
				'engagementRate'            => $rate,
				'averageSessionDurationSec' => (int) round( (float) ( $row['averageSessionDuration'] ?? 0 ) ),
				'eventsPerSession'          => 0.0,
				'eventCount'                => 0,
				'keyEvents'                 => (int) ( $row['keyEvents'] ?? 0 ),
				'activeUsers'               => (int) ( $row['activeUsers'] ?? 0 ),
				'newUsers'                  => (int) ( $row['newUsers'] ?? 0 ),
				'screenPageViews'           => (int) ( $row['screenPageViews'] ?? 0 ),
			);
		}
		return $out;
	}

	/**
	 * @return array{totals:array<string,int>,daily:list<array<string,mixed>>,locations:list<array<string,mixed>>}
	 */
	private static function read_gbp_daily( string $folder, string $start, string $end ): array {
		$path = $folder . '/gbp-daily.csv';
		$raw  = Neo_Pulse_App_Github_Seo_Data::get_text( $path );
		$empty = array(
			'totals' => array(
				'searchImpressions' => 0,
				'mapsImpressions'   => 0,
				'callClicks'        => 0,
				'websiteClicks'     => 0,
				'directionRequests' => 0,
				'conversations'     => 0,
				'bookings'          => 0,
			),
			'daily'     => array(),
			'locations' => array(),
		);
		if ( $raw === null || trim( $raw ) === '' ) {
			return $empty;
		}
		$by_date = array();
		$by_loc  = array();
		foreach ( self::parse_csv( $raw ) as $row ) {
			$date = (string) ( $row['date'] ?? '' );
			if ( $date < $start || $date > $end ) {
				continue;
			}
			$metrics = array(
				'searchImpressions' => (int) ( $row['BUSINESS_IMPRESSIONS_MOBILE_SEARCH'] ?? 0 ) + (int) ( $row['BUSINESS_IMPRESSIONS_DESKTOP_SEARCH'] ?? 0 ),
				'mapsImpressions'   => (int) ( $row['BUSINESS_IMPRESSIONS_MOBILE_MAPS'] ?? 0 ) + (int) ( $row['BUSINESS_IMPRESSIONS_DESKTOP_MAPS'] ?? 0 ),
				'callClicks'        => (int) ( $row['CALL_CLICKS'] ?? 0 ),
				'websiteClicks'     => (int) ( $row['WEBSITE_CLICKS'] ?? 0 ),
				'directionRequests' => (int) ( $row['BUSINESS_DIRECTION_REQUESTS'] ?? 0 ),
				'conversations'     => (int) ( $row['BUSINESS_CONVERSATIONS'] ?? 0 ),
				'bookings'          => (int) ( $row['BUSINESS_BOOKINGS'] ?? 0 ),
			);
			if ( ! isset( $by_date[ $date ] ) ) {
				$by_date[ $date ] = array_merge( array( 'date' => $date ), array_fill_keys( array_keys( $metrics ), 0 ) );
			}
			foreach ( $metrics as $k => $v ) {
				$by_date[ $date ][ $k ] += $v;
			}
			$loc_id = (string) ( $row['location'] ?? '' );
			$title  = (string) ( $row['location_title'] ?? $loc_id );
			$key    = $loc_id !== '' ? $loc_id : $title;
			if ( ! isset( $by_loc[ $key ] ) ) {
				$by_loc[ $key ] = array_merge(
					array(
						'locationId'    => $loc_id,
						'locationTitle' => $title,
					),
					array_fill_keys( array_keys( $metrics ), 0 )
				);
			}
			foreach ( $metrics as $k => $v ) {
				$by_loc[ $key ][ $k ] += $v;
			}
		}
		ksort( $by_date );
		$daily  = array_values( $by_date );
		$totals = $empty['totals'];
		foreach ( $daily as $d ) {
			foreach ( $totals as $k => $_ ) {
				$totals[ $k ] += (int) ( $d[ $k ] ?? 0 );
			}
		}
		$locations = array_values( $by_loc );
		usort(
			$locations,
			static function ( array $a, array $b ): int {
				return ( $b['searchImpressions'] + $b['mapsImpressions'] ) <=> ( $a['searchImpressions'] + $a['mapsImpressions'] );
			}
		);
		return array(
			'totals'    => $totals,
			'daily'     => $daily,
			'locations' => $locations,
		);
	}

	/**
	 * Load up to MAX_MONTHLY_FILES most-recent months overlapping the range.
	 *
	 * @return list<array<string,mixed>>
	 */
	private static function read_monthly_bundle( string $folder, string $start, string $end ): array {
		$months = self::months_in_range( $start, $end );
		if ( count( $months ) > self::MAX_MONTHLY_FILES ) {
			$months = array_slice( $months, -self::MAX_MONTHLY_FILES );
		}
		$out = array();
		foreach ( $months as $ym ) {
			$doc = Neo_Pulse_App_Github_Seo_Data::get_json( $folder . '/monthly/' . $ym . '.json' );
			if ( is_array( $doc ) ) {
				$out[] = $doc;
			}
		}
		return $out;
	}

	/**
	 * @param list<array<string,mixed>> $monthly
	 * @return list<array<string,mixed>>
	 */
	private static function top_queries_from_monthly( array $monthly ): array {
		$acc = array();
		foreach ( $monthly as $doc ) {
			foreach ( (array) ( $doc['gsc'] ?? array() ) as $block ) {
				if ( ! is_array( $block ) ) {
					continue;
				}
				foreach ( (array) ( $block['queries'] ?? array() ) as $q ) {
					if ( ! is_array( $q ) ) {
						continue;
					}
					$query = trim( (string) ( $q['query'] ?? '' ) );
					if ( $query === '' ) {
						continue;
					}
					if ( ! isset( $acc[ $query ] ) ) {
						$acc[ $query ] = array(
							'query'              => $query,
							'currentClicks'      => 0,
							'currentImpressions' => 0,
							'posSum'             => 0.0,
							'posWeight'          => 0,
						);
					}
					$clicks = (int) ( $q['clicks'] ?? 0 );
					$impr   = (int) ( $q['impressions'] ?? 0 );
					$acc[ $query ]['currentClicks']      += $clicks;
					$acc[ $query ]['currentImpressions'] += $impr;
					$acc[ $query ]['posSum']             += (float) ( $q['position'] ?? 0 ) * max( 1, $impr );
					$acc[ $query ]['posWeight']          += max( 1, $impr );
				}
			}
		}
		$out = array();
		foreach ( $acc as $row ) {
			$out[] = array(
				'query'               => $row['query'],
				'currentRanking'      => $row['posWeight'] > 0 ? $row['posSum'] / $row['posWeight'] : 0.0,
				'previousRanking'     => 0.0,
				'rankingChange'       => 0.0,
				'currentClicks'       => $row['currentClicks'],
				'previousClicks'      => 0,
				'clicksChange'        => 0,
				'currentImpressions'  => $row['currentImpressions'],
				'previousImpressions' => 0,
				'impressionsChange'   => 0,
			);
		}
		usort(
			$out,
			static function ( array $a, array $b ): int {
				return $b['currentClicks'] <=> $a['currentClicks'];
			}
		);
		return array_slice( $out, 0, 100 );
	}

	/**
	 * @param list<array<string,mixed>> $monthly
	 * @return list<array{page:string,clicks:int,impressions:int,ctr:float,position:float}>
	 */
	private static function top_gsc_pages_from_monthly( array $monthly ): array {
		$acc = array();
		foreach ( $monthly as $doc ) {
			foreach ( (array) ( $doc['gsc'] ?? array() ) as $block ) {
				if ( ! is_array( $block ) ) {
					continue;
				}
				foreach ( (array) ( $block['pages'] ?? array() ) as $p ) {
					if ( ! is_array( $p ) ) {
						continue;
					}
					$page = trim( (string) ( $p['page'] ?? '' ) );
					if ( $page === '' ) {
						continue;
					}
					if ( ! isset( $acc[ $page ] ) ) {
						$acc[ $page ] = array(
							'page'        => $page,
							'clicks'      => 0,
							'impressions' => 0,
							'posSum'      => 0.0,
							'posWeight'   => 0,
						);
					}
					$clicks = (int) ( $p['clicks'] ?? 0 );
					$impr   = (int) ( $p['impressions'] ?? 0 );
					$acc[ $page ]['clicks']      += $clicks;
					$acc[ $page ]['impressions'] += $impr;
					$acc[ $page ]['posSum']      += (float) ( $p['position'] ?? 0 ) * max( 1, $impr );
					$acc[ $page ]['posWeight']   += max( 1, $impr );
				}
			}
		}
		$out = array();
		foreach ( $acc as $row ) {
			$impr = $row['impressions'];
			$out[] = array(
				'page'        => $row['page'],
				'clicks'      => $row['clicks'],
				'impressions' => $impr,
				'ctr'         => $impr > 0 ? $row['clicks'] / $impr : 0.0,
				'position'    => $row['posWeight'] > 0 ? $row['posSum'] / $row['posWeight'] : 0.0,
			);
		}
		usort(
			$out,
			static function ( array $a, array $b ): int {
				return $b['clicks'] <=> $a['clicks'];
			}
		);
		return array_slice( $out, 0, 100 );
	}

	/**
	 * @param list<array<string,mixed>> $monthly
	 * @return list<array{page:string,views:int,users:int}>
	 */
	private static function top_ga_pages_from_monthly( array $monthly ): array {
		$acc = array();
		foreach ( $monthly as $doc ) {
			foreach ( (array) ( $doc['ga'] ?? array() ) as $block ) {
				if ( ! is_array( $block ) ) {
					continue;
				}
				foreach ( (array) ( $block['pages'] ?? array() ) as $p ) {
					if ( ! is_array( $p ) ) {
						continue;
					}
					$page = trim( (string) ( $p['page'] ?? '' ) );
					if ( $page === '' ) {
						continue;
					}
					if ( ! isset( $acc[ $page ] ) ) {
						$acc[ $page ] = array( 'page' => $page, 'views' => 0, 'users' => 0 );
					}
					$acc[ $page ]['views'] += (int) ( $p['views'] ?? 0 );
					$acc[ $page ]['users'] += (int) ( $p['users'] ?? 0 );
				}
			}
		}
		$out = array_values( $acc );
		usort(
			$out,
			static function ( array $a, array $b ): int {
				return $b['views'] <=> $a['views'];
			}
		);
		return array_slice( $out, 0, 100 );
	}

	/* ---------------------------------------------------------------- helpers */

	/**
	 * @return list<array<string,string>>
	 */
	private static function parse_csv( string $raw ): array {
		$lines = preg_split( "/\r\n|\n|\r/", $raw );
		if ( ! is_array( $lines ) || count( $lines ) < 2 ) {
			return array();
		}
		$header_line = array_shift( $lines );
		$headers     = str_getcsv( (string) $header_line );
		if ( ! is_array( $headers ) || empty( $headers ) ) {
			return array();
		}
		$headers = array_map( 'trim', $headers );
		$out     = array();
		foreach ( $lines as $line ) {
			$line = trim( (string) $line );
			if ( $line === '' ) {
				continue;
			}
			$cells = str_getcsv( $line );
			if ( ! is_array( $cells ) ) {
				continue;
			}
			$row = array();
			foreach ( $headers as $i => $key ) {
				$row[ $key ] = isset( $cells[ $i ] ) ? trim( (string) $cells[ $i ] ) : '';
			}
			$out[] = $row;
		}
		return $out;
	}

	/** @return list<string> YYYY-MM */
	private static function months_in_range( string $start, string $end ): array {
		$out   = array();
		$cursor = substr( $start, 0, 7 ) . '-01';
		$end_m  = substr( $end, 0, 7 ) . '-01';
		while ( $cursor <= $end_m ) {
			$out[]  = substr( $cursor, 0, 7 );
			$cursor = gmdate( 'Y-m-d', strtotime( $cursor . ' UTC +1 month' ) );
		}
		return $out;
	}

	private static function host_from_url( string $url ): string {
		$url = strtolower( trim( $url ) );
		if ( $url === '' ) {
			return '';
		}
		if ( ! preg_match( '#^https?://#', $url ) ) {
			$url = 'https://' . $url;
		}
		$host = wp_parse_url( $url, PHP_URL_HOST );
		$host = is_string( $host ) ? strtolower( $host ) : '';
		return preg_replace( '/^www\./', '', $host ) ?: '';
	}

	private static function host_from_gsc_property( string $property ): string {
		$property = strtolower( trim( $property ) );
		if ( str_starts_with( $property, 'sc-domain:' ) ) {
			return self::host_from_url( 'https://' . substr( $property, strlen( 'sc-domain:' ) ) );
		}
		return self::host_from_url( $property );
	}

	private static function normalize_ga_property( string $raw ): string {
		$raw = trim( $raw );
		if ( $raw === '' ) {
			return '';
		}
		if ( preg_match( '/^\d+$/', $raw ) ) {
			return 'properties/' . $raw;
		}
		if ( str_starts_with( $raw, 'properties/' ) ) {
			return $raw;
		}
		return $raw;
	}

	/**
	 * @param array<string,array{minDate:?string,maxDate:?string}> $bounds
	 */
	private static function widen_bound( array &$bounds, string $key, $earliest, $latest ): void {
		$earliest = is_string( $earliest ) ? $earliest : null;
		$latest   = is_string( $latest ) ? $latest : null;
		if ( ! isset( $bounds[ $key ] ) ) {
			$bounds[ $key ] = array( 'minDate' => $earliest, 'maxDate' => $latest );
			return;
		}
		if ( $earliest !== null && ( $bounds[ $key ]['minDate'] === null || $earliest < $bounds[ $key ]['minDate'] ) ) {
			$bounds[ $key ]['minDate'] = $earliest;
		}
		if ( $latest !== null && ( $bounds[ $key ]['maxDate'] === null || $latest > $bounds[ $key ]['maxDate'] ) ) {
			$bounds[ $key ]['maxDate'] = $latest;
		}
	}

	/** @return array{status:string,payload:array<string,mixed>} */
	private static function skipped( string $reason, string $error ): array {
		return array(
			'status'  => 'skipped',
			'payload' => array( 'skipped' => true, 'reason' => $reason, 'error' => $error ),
		);
	}
}
