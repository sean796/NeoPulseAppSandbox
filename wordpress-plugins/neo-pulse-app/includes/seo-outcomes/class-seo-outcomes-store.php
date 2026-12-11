<?php
/**
 * Closed-loop SEO Outcome Attribution Ledger stored in neo-pulse-seo-data.
 *
 * Records executed Priority Fix baselines per site (`outcomes/{siteId}.json`),
 * scores 14d/30d/60d metric deltas, and retrieves top proven portfolio playbooks.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Seo_Outcomes_Store {

	const INDEX_PATH = 'outcomes/index.json';

	/**
	 * Sanitize siteId into a safe filename slug.
	 */
	private static function safe_site_key( string $site_id ): string {
		$clean = preg_replace( '/[^a-zA-Z0-9_-]/', '', $site_id );
		return is_string( $clean ) && $clean !== '' ? $clean : 'unknown';
	}

	/**
	 * Per-site outcome ledger path inside neo-pulse-seo-data.
	 */
	public static function site_path( string $site_id ): string {
		return 'outcomes/' . self::safe_site_key( $site_id ) . '.json';
	}

	/**
	 * Record a new Priority Fix baseline when sent to Task Manager / executed.
	 *
	 * @param array<string,mixed> $payload
	 * @return array<string,mixed>
	 */
	public static function record_outcome( array $payload ): array {
		$site_id = trim( (string) ( $payload['siteId'] ?? '' ) );
		$title   = trim( (string) ( $payload['title'] ?? '' ) );
		if ( $site_id === '' || $title === '' ) {
			return array( 'ok' => false, 'error' => 'siteId and title are required' );
		}

		$now   = gmdate( 'c' );
		$entry = array(
			'id'           => 'out_' . substr( md5( $site_id . '|' . $title . '|' . $now ), 0, 12 ),
			'siteId'       => $site_id,
			'siteName'     => trim( (string) ( $payload['siteName'] ?? $site_id ) ),
			'vertical'     => trim( (string) ( $payload['vertical'] ?? 'general' ) ),
			'fixType'      => trim( (string) ( $payload['fixType'] ?? 'on_page' ) ),
			'route'        => trim( (string) ( $payload['route'] ?? 'neo_mcp' ) ),
			'title'        => $title,
			'targetPages'   => is_array( $payload['targetPages'] ?? null ) ? array_values( $payload['targetPages'] ) : array(),
			'taskId'        => isset( $payload['taskId'] ) && is_numeric( $payload['taskId'] ) ? (int) $payload['taskId'] : null,
			'receiptDocUrl' => trim( (string) ( $payload['receiptDocUrl'] ?? '' ) ),
			'reasoning'     => is_array( $payload['reasoning'] ?? null ) ? array(
				'observations'  => is_array( $payload['reasoning']['observations'] ?? null ) ? array_values( $payload['reasoning']['observations'] ) : array(),
				'hypothesis'    => trim( (string) ( $payload['reasoning']['hypothesis'] ?? '' ) ),
				'successMetric' => trim( (string) ( $payload['reasoning']['successMetric'] ?? '' ) ),
			) : null,
			'recordedAt'    => $now,
			'baseline'     => is_array( $payload['baseline'] ?? null ) ? $payload['baseline'] : array(),
			'checkpoints'  => array(),
			'status'       => 'pending',
			'bestDeltaPct' => null,
		);

		$path     = self::site_path( $site_id );
		$existing = Neo_Pulse_App_Github_Seo_Data::get_json( $path );
		$entries  = is_array( $existing['entries'] ?? null ) ? $existing['entries'] : array();
		$entries[] = $entry;
		if ( count( $entries ) > 100 ) {
			$entries = array_slice( $entries, -100 );
		}

		$put = Neo_Pulse_App_Github_Seo_Data::put_json(
			$path,
			array(
				'siteId'    => $site_id,
				'siteName'  => $entry['siteName'],
				'updatedAt' => $now,
				'entries'   => $entries,
			),
			'Record SEO outcome baseline for ' . $entry['siteName']
		);
		if ( empty( $put['ok'] ) ) {
			return array( 'ok' => false, 'error' => (string) ( $put['error'] ?? 'Failed to write outcome ledger' ) );
		}

		self::ensure_indexed( $site_id );
		return array( 'ok' => true, 'entry' => $entry );
	}

	/**
	 * List recorded Priority Fix outcomes/goals for a site (newest first).
	 *
	 * @param array<string,mixed> $payload
	 * @return array<string,mixed>
	 */
	public static function list_outcomes_for_site( array $payload ): array {
		$site_id = trim( (string) ( $payload['siteId'] ?? '' ) );
		if ( $site_id === '' ) {
			return array( 'ok' => false, 'error' => 'siteId is required', 'entries' => array() );
		}

		$data    = Neo_Pulse_App_Github_Seo_Data::get_json( self::site_path( $site_id ) );
		$entries = is_array( $data['entries'] ?? null ) ? array_reverse( $data['entries'] ) : array();
		return array(
			'ok'      => true,
			'siteId'  => $site_id,
			'entries' => $entries,
		);
	}

	/**
	 * Read GSC top pages and top queries for a site directly from neo-pulse-seo-data
	 * (no live Google Search Console API calls).
	 *
	 * @param array<string,mixed> $payload
	 * @return array<string,mixed>
	 */
	public static function get_site_evidence( array $payload ): array {
		$site_id = trim( (string) ( $payload['siteId'] ?? '' ) );
		if ( $site_id === '' ) {
			return array( 'ok' => false, 'error' => 'siteId is required', 'pages' => array(), 'queries' => array() );
		}
		$published_paths = self::published_paths_for_site( $site_id );
		if ( ! class_exists( 'Neo_Pulse_App_White_Label_Store' ) ) {
			return array(
				'ok'              => false,
				'error'           => 'White Label Store unavailable',
				'pages'           => array(),
				'queries'         => array(),
				'publishedPaths'  => $published_paths,
			);
		}

		$end   = gmdate( 'Y-m-d', strtotime( '-2 days' ) );
		$start = gmdate( 'Y-m-d', strtotime( '-30 days' ) );
		$res   = Neo_Pulse_App_White_Label_Store::gsc_payload( $site_id, $start, $end );
		if ( ( $res['status'] ?? '' ) !== 'ok' || ! is_array( $res['payload'] ?? null ) ) {
			return array(
				'ok'             => true,
				'siteId'         => $site_id,
				'source'         => 'neo-pulse-seo-data',
				'pages'          => array(),
				'queries'        => array(),
				'publishedPaths' => $published_paths,
				'note'           => 'No GSC snapshot in neo-pulse-seo-data for this site.',
			);
		}

		$gsc       = $res['payload'];
		$raw_pages = is_array( $gsc['topPages'] ?? null ) ? $gsc['topPages'] : array();
		$pages     = array();
		foreach ( array_slice( $raw_pages, 0, 12 ) as $row ) {
			if ( ! is_array( $row ) ) {
				continue;
			}
			$pages[] = array(
				'url'         => (string) ( $row['page'] ?? $row['url'] ?? '' ),
				'clicks'      => (int) ( $row['clicks'] ?? 0 ),
				'impressions' => (int) ( $row['impressions'] ?? 0 ),
				'ctr'         => (float) ( $row['ctr'] ?? 0 ),
				'position'    => (float) ( $row['position'] ?? 0 ),
			);
		}

		$raw_queries = array();
		if ( is_array( $gsc['stats']['topKeywords'] ?? null ) ) {
			$raw_queries = $gsc['stats']['topKeywords'];
		} elseif ( is_array( $gsc['queries'] ?? null ) ) {
			$raw_queries = $gsc['queries'];
		}
		$queries = array();
		foreach ( array_slice( $raw_queries, 0, 20 ) as $row ) {
			if ( ! is_array( $row ) ) {
				continue;
			}
			$impr   = (int) ( $row['impressions'] ?? $row['currentImpressions'] ?? 0 );
			$clicks = (int) ( $row['clicks'] ?? $row['currentClicks'] ?? 0 );
			$ctr    = isset( $row['ctr'] )
				? (float) $row['ctr']
				: ( $impr > 0 ? $clicks / $impr : 0.0 );
			$queries[] = array(
				'query'       => (string) ( $row['query'] ?? '' ),
				'clicks'      => $clicks,
				'impressions' => $impr,
				'ctr'         => $ctr,
				'position'    => (float) ( $row['position'] ?? $row['currentRanking'] ?? 0 ),
			);
		}

		$all_urls = array();
		foreach ( array_slice( $raw_pages, 0, 250 ) as $row ) {
			if ( is_array( $row ) ) {
				$u = trim( (string) ( $row['page'] ?? $row['url'] ?? '' ) );
				if ( $u !== '' ) {
					$all_urls[] = $u;
				}
			}
		}

		return array(
			'ok'             => true,
			'siteId'         => $site_id,
			'source'         => 'neo-pulse-seo-data',
			'pages'          => $pages,
			'allUrls'        => array_values( array_unique( $all_urls ) ),
			'queries'        => $queries,
			'publishedPaths' => $published_paths,
		);
	}

	/**
	 * @return string[]
	 */
	private static function published_paths_for_site( string $site_id ): array {
		if ( $site_id === '' || ! class_exists( 'Neo_Pulse_App_OpenRouter_Attribution' ) || ! class_exists( 'Neo_Pulse_App_Vertical_Benchmark_Sitemap_Urls' ) ) {
			return array();
		}
		$site = Neo_Pulse_App_OpenRouter_Attribution::find_site_by_id( $site_id );
		if ( ! is_array( $site ) ) {
			return array();
		}
		return Neo_Pulse_App_Vertical_Benchmark_Sitemap_Urls::published_paths( $site );
	}

	/**
	 * Score pending outcome entries for a site against current metrics.
	 *
	 * @param array<string,mixed> $payload
	 * @return array<string,mixed>
	 */
	public static function score_outcomes( array $payload ): array {
		$site_id = trim( (string) ( $payload['siteId'] ?? '' ) );
		$current = is_array( $payload['current'] ?? null ) ? $payload['current'] : array();
		if ( $site_id === '' || empty( $current ) ) {
			return array( 'ok' => false, 'error' => 'siteId and current metrics are required' );
		}

		$path     = self::site_path( $site_id );
		$existing = Neo_Pulse_App_Github_Seo_Data::get_json( $path );
		if ( ! is_array( $existing ) || ! is_array( $existing['entries'] ?? null ) ) {
			return array( 'ok' => true, 'scored' => 0 );
		}

		$now_ts  = time();
		$now_iso = gmdate( 'c', $now_ts );
		$scored  = 0;
		$entries = $existing['entries'];

		foreach ( $entries as $idx => $entry ) {
			$rec_ts = strtotime( (string) ( $entry['recordedAt'] ?? '' ) );
			if ( ! $rec_ts ) {
				continue;
			}
			$days = (int) floor( ( $now_ts - $rec_ts ) / 86400 );
			$checkpoints = is_array( $entry['checkpoints'] ?? null ) ? $entry['checkpoints'] : array();
			$base_sessions = isset( $entry['baseline']['sessionsMonthly'] ) && is_numeric( $entry['baseline']['sessionsMonthly'] )
				? (float) $entry['baseline']['sessionsMonthly']
				: null;
			$curr_sessions = isset( $current['sessionsMonthly'] ) && is_numeric( $current['sessionsMonthly'] )
				? (float) $current['sessionsMonthly']
				: null;

			$delta_pct = null;
			if ( $base_sessions !== null && $base_sessions > 0 && $curr_sessions !== null ) {
				$delta_pct = round( ( ( $curr_sessions - $base_sessions ) / $base_sessions ) * 100, 1 );
			}

			foreach ( array( 14, 30, 60 ) as $window ) {
				$key = $window . 'd';
				if ( $days >= $window && ! isset( $checkpoints[ $key ] ) ) {
					$checkpoints[ $key ] = array(
						'scoredAt'          => $now_iso,
						'current'           => $current,
						'sessionsDeltaPct'  => $delta_pct,
					);
					$scored++;
				}
			}

			if ( $delta_pct !== null && ! empty( $checkpoints ) ) {
				$entry['bestDeltaPct'] = $delta_pct;
				if ( $delta_pct >= 5.0 ) {
					$entry['status'] = 'win';
				} elseif ( $delta_pct <= -10.0 ) {
					$entry['status'] = 'regression';
				} else {
					$entry['status'] = 'neutral';
				}
			}
			$entry['checkpoints'] = $checkpoints;
			$entries[ $idx ]      = $entry;
		}

		if ( $scored > 0 ) {
			$existing['updatedAt'] = $now_iso;
			$existing['entries']   = $entries;
			Neo_Pulse_App_Github_Seo_Data::put_json( $path, $existing, 'Score SEO outcomes for ' . $site_id );
		}

		return array( 'ok' => true, 'scored' => $scored );
	}

	/**
	 * Retrieve top proven positive outcomes across the portfolio for in-context planning.
	 *
	 * @param array<string,mixed> $payload
	 * @return array<string,mixed>
	 */
	public static function get_top_playbooks( array $payload ): array {
		$vertical = strtolower( trim( (string) ( $payload['vertical'] ?? '' ) ) );
		$fix_type = strtolower( trim( (string) ( $payload['fixType'] ?? '' ) ) );
		$limit    = isset( $payload['limit'] ) ? max( 1, min( 10, (int) $payload['limit'] ) ) : 5;

		$index    = Neo_Pulse_App_Github_Seo_Data::get_json( self::INDEX_PATH );
		$site_ids = is_array( $index['siteIds'] ?? null ) ? $index['siteIds'] : array();
		if ( empty( $site_ids ) ) {
			return array( 'ok' => true, 'playbooks' => array() );
		}

		$wins = array();
		foreach ( $site_ids as $sid ) {
			$doc = Neo_Pulse_App_Github_Seo_Data::get_json( self::site_path( (string) $sid ) );
			if ( ! is_array( $doc ) || ! is_array( $doc['entries'] ?? null ) ) {
				continue;
			}
			foreach ( $doc['entries'] as $entry ) {
				if ( ( $entry['status'] ?? '' ) !== 'win' ) {
					continue;
				}
				$score = is_numeric( $entry['bestDeltaPct'] ?? null ) ? (float) $entry['bestDeltaPct'] : 0.0;
				if ( $vertical !== '' && strtolower( (string) ( $entry['vertical'] ?? '' ) ) === $vertical ) {
					$score += 20.0;
				}
				if ( $fix_type !== '' && strtolower( (string) ( $entry['fixType'] ?? '' ) ) === $fix_type ) {
					$score += 15.0;
				}
				$wins[] = array(
					'_rank'        => $score,
					'siteName'     => (string) ( $entry['siteName'] ?? '' ),
					'vertical'     => (string) ( $entry['vertical'] ?? 'general' ),
					'fixType'      => (string) ( $entry['fixType'] ?? 'on_page' ),
					'title'        => (string) ( $entry['title'] ?? '' ),
					'bestDeltaPct' => $entry['bestDeltaPct'],
					'recordedAt'   => (string) ( $entry['recordedAt'] ?? '' ),
				);
			}
		}

		usort(
			$wins,
			static function ( array $a, array $b ): int {
				return $b['_rank'] <=> $a['_rank'];
			}
		);

		$top = array_map(
			static function ( array $w ): array {
				unset( $w['_rank'] );
				return $w;
			},
			array_slice( $wins, 0, $limit )
		);

		return array( 'ok' => true, 'playbooks' => $top );
	}

	/**
	 * Phase 2: Compute historical win rates per fixType and route across scored outcomes.
	 *
	 * @return array<string,mixed>
	 */
	public static function get_win_rates(): array {
		$index    = Neo_Pulse_App_Github_Seo_Data::get_json( self::INDEX_PATH );
		$site_ids = is_array( $index['siteIds'] ?? null ) ? $index['siteIds'] : array();
		$buckets  = array();

		foreach ( $site_ids as $sid ) {
			$doc = Neo_Pulse_App_Github_Seo_Data::get_json( self::site_path( (string) $sid ) );
			if ( ! is_array( $doc ) || ! is_array( $doc['entries'] ?? null ) ) {
				continue;
			}
			foreach ( $doc['entries'] as $entry ) {
				$status = (string) ( $entry['status'] ?? 'pending' );
				if ( $status === 'pending' ) {
					continue;
				}
				$key = strtolower( (string) ( $entry['fixType'] ?? 'on_page' ) ) . ':' . strtolower( (string) ( $entry['route'] ?? 'neo_mcp' ) );
				if ( ! isset( $buckets[ $key ] ) ) {
					$buckets[ $key ] = array(
						'fixType'   => (string) ( $entry['fixType'] ?? 'on_page' ),
						'route'     => (string) ( $entry['route'] ?? 'neo_mcp' ),
						'wins'      => 0,
						'total'     => 0,
						'deltaSum'  => 0.0,
					);
				}
				$buckets[ $key ]['total']++;
				if ( $status === 'win' ) {
					$buckets[ $key ]['wins']++;
				}
				if ( is_numeric( $entry['bestDeltaPct'] ?? null ) ) {
					$buckets[ $key ]['deltaSum'] += (float) $entry['bestDeltaPct'];
				}
			}
		}

		$rates = array();
		foreach ( $buckets as $b ) {
			$rates[] = array(
				'fixType'     => $b['fixType'],
				'route'       => $b['route'],
				'wins'        => $b['wins'],
				'total'       => $b['total'],
				'winRatePct'  => $b['total'] > 0 ? round( ( $b['wins'] / $b['total'] ) * 100, 1 ) : 0.0,
				'avgDeltaPct' => $b['total'] > 0 ? round( $b['deltaSum'] / $b['total'], 1 ) : 0.0,
			);
		}
		usort(
			$rates,
			static function ( array $a, array $b ): int {
				return $b['winRatePct'] <=> $a['winRatePct'];
			}
		);

		return array( 'ok' => true, 'winRates' => $rates );
	}

	/**
	 * Phase 2 + 3: Return regression entries flagged for rollback review.
	 *
	 * @return array<string,mixed>
	 */
	public static function get_rollback_candidates(): array {
		$index    = Neo_Pulse_App_Github_Seo_Data::get_json( self::INDEX_PATH );
		$site_ids = is_array( $index['siteIds'] ?? null ) ? $index['siteIds'] : array();
		$items    = array();

		foreach ( $site_ids as $sid ) {
			$doc = Neo_Pulse_App_Github_Seo_Data::get_json( self::site_path( (string) $sid ) );
			if ( ! is_array( $doc ) || ! is_array( $doc['entries'] ?? null ) ) {
				continue;
			}
			foreach ( $doc['entries'] as $entry ) {
				if ( ( $entry['status'] ?? '' ) !== 'regression' ) {
					continue;
				}
				$items[] = array(
					'id'           => (string) ( $entry['id'] ?? '' ),
					'siteId'       => (string) ( $entry['siteId'] ?? $sid ),
					'siteName'     => (string) ( $entry['siteName'] ?? $sid ),
					'title'        => (string) ( $entry['title'] ?? '' ),
					'route'        => (string) ( $entry['route'] ?? 'neo_mcp' ),
					'targetPages'  => is_array( $entry['targetPages'] ?? null ) ? $entry['targetPages'] : array(),
					'bestDeltaPct' => $entry['bestDeltaPct'],
					'recordedAt'   => (string) ( $entry['recordedAt'] ?? '' ),
				);
			}
		}

		return array( 'ok' => true, 'rollbacks' => $items );
	}

	/**
	 * Phase 3: Read or save lightweight competitor & AI-citation snapshots per site.
	 *
	 * @param array<string,mixed> $payload
	 * @return array<string,mixed>
	 */
	public static function handle_competitors( array $payload ): array {
		$site_id = trim( (string) ( $payload['siteId'] ?? '' ) );
		if ( $site_id === '' ) {
			return array( 'ok' => false, 'error' => 'siteId is required' );
		}
		$path = 'competitors/' . self::safe_site_key( $site_id ) . '.json';

		if ( is_array( $payload['snapshots'] ?? null ) ) {
			$put = Neo_Pulse_App_Github_Seo_Data::put_json(
				$path,
				array(
					'siteId'    => $site_id,
					'updatedAt' => gmdate( 'c' ),
					'snapshots' => array_slice( array_values( $payload['snapshots'] ), 0, 15 ),
				),
				'Update competitor snapshots for ' . $site_id
			);
			return array( 'ok' => ! empty( $put['ok'] ), 'error' => $put['error'] ?? null );
		}

		$doc = Neo_Pulse_App_Github_Seo_Data::get_json( $path );
		return array(
			'ok'        => true,
			'snapshots' => is_array( $doc['snapshots'] ?? null ) ? $doc['snapshots'] : array(),
		);
	}

	/**
	 * Track siteIds that have at least one outcome file in outcomes/index.json.
	 */
	private static function ensure_indexed( string $site_id ): void {
		$index    = Neo_Pulse_App_Github_Seo_Data::get_json( self::INDEX_PATH );
		$site_ids = is_array( $index['siteIds'] ?? null ) ? $index['siteIds'] : array();
		if ( in_array( $site_id, $site_ids, true ) ) {
			return;
		}
		$site_ids[] = $site_id;
		Neo_Pulse_App_Github_Seo_Data::put_json(
			self::INDEX_PATH,
			array(
				'updatedAt' => gmdate( 'c' ),
				'siteIds'   => array_values( $site_ids ),
			),
			'Update SEO outcomes index'
		);
	}
}
