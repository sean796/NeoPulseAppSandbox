<?php
/**
 * White Label MariaDB warehouse: daily GA4 / GSC / NDUS / PromptWatch metrics and read builders.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_White_Label_Store {

	use Neo_Pulse_App_White_Label_Store_Reads;

	public const SCHEMA_OPTION = 'neo_pulse_wl_warehouse_schema_v2';

	private const PW_SENTIMENT_TYPES = array(
		'sentiment_organic' => array( 'ORGANIC', 'Organic' ),
		'sentiment_comp'    => array( 'COMPETITOR_COMPARISON', 'Competitor Comparison' ),
		'sentiment_brand'   => array( 'BRAND_SPECIFIC', 'Brand Specific' ),
	);

	public static function table( string $name ): string {
		global $wpdb;
		return $wpdb->prefix . 'neo_pulse_wl_' . $name;
	}

	public static function install_tables(): void {
		global $wpdb;
		require_once ABSPATH . 'wp-admin/includes/upgrade.php';
		$c = $wpdb->get_charset_collate();

		dbDelta(
			"CREATE TABLE " . self::table( 'ga4_daily' ) . " (
				id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
				site_id varchar(64) NOT NULL,
				report_date date NOT NULL,
				property_id varchar(64) NOT NULL DEFAULT '',
				sessions int(11) NOT NULL DEFAULT 0,
				engaged_sessions int(11) NOT NULL DEFAULT 0,
				engagement_rate double NOT NULL DEFAULT 0,
				avg_session_duration_sec double NOT NULL DEFAULT 0,
				events_per_session double NOT NULL DEFAULT 0,
				event_count int(11) NOT NULL DEFAULT 0,
				key_events int(11) NOT NULL DEFAULT 0,
				PRIMARY KEY  (id),
				UNIQUE KEY site_date (site_id, report_date)
			) {$c};"
		);
		dbDelta(
			"CREATE TABLE " . self::table( 'gsc_daily' ) . " (
				id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
				site_id varchar(64) NOT NULL,
				report_date date NOT NULL,
				property varchar(255) NOT NULL DEFAULT '',
				clicks int(11) NOT NULL DEFAULT 0,
				impressions int(11) NOT NULL DEFAULT 0,
				position_sum double NOT NULL DEFAULT 0,
				PRIMARY KEY  (id),
				UNIQUE KEY site_date (site_id, report_date)
			) {$c};"
		);
		dbDelta(
			"CREATE TABLE " . self::table( 'gsc_queries_daily' ) . " (
				id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
				site_id varchar(64) NOT NULL,
				report_date date NOT NULL,
				query_hash char(32) NOT NULL,
				query varchar(512) NOT NULL DEFAULT '',
				clicks int(11) NOT NULL DEFAULT 0,
				impressions int(11) NOT NULL DEFAULT 0,
				position_sum double NOT NULL DEFAULT 0,
				PRIMARY KEY  (id),
				UNIQUE KEY site_date_query (site_id, report_date, query_hash),
				KEY site_date (site_id, report_date)
			) {$c};"
		);
		dbDelta(
			"CREATE TABLE " . self::table( 'ndus_daily' ) . " (
				id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
				site_id varchar(64) NOT NULL,
				report_date date NOT NULL,
				organic_leads int(11) NOT NULL DEFAULT 0,
				gbp_leads int(11) NOT NULL DEFAULT 0,
				spam int(11) NOT NULL DEFAULT 0,
				by_form_json longtext NULL,
				labels_json longtext NULL,
				PRIMARY KEY  (id),
				UNIQUE KEY site_date (site_id, report_date)
			) {$c};"
		);
		dbDelta(
			"CREATE TABLE " . self::table( 'pw_daily' ) . " (
				id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
				site_id varchar(64) NOT NULL,
				report_date date NOT NULL,
				project_id varchar(64) NOT NULL DEFAULT '',
				project_name varchar(255) NOT NULL DEFAULT '',
				visibility_pct double NULL,
				sentiment_score double NULL,
				sentiment_organic double NULL,
				sentiment_comp double NULL,
				sentiment_brand double NULL,
				brand_metrics_json longtext NULL,
				PRIMARY KEY  (id),
				UNIQUE KEY site_date (site_id, report_date)
			) {$c};"
		);
		dbDelta(
			"CREATE TABLE " . self::table( 'pw_snapshots' ) . " (
				id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
				site_id varchar(64) NOT NULL,
				project_id varchar(64) NOT NULL DEFAULT '',
				project_name varchar(255) NOT NULL DEFAULT '',
				cited_urls_json longtext NULL,
				tracked_prompts_json longtext NULL,
				brand_meta_json longtext NULL,
				updated_at datetime NOT NULL,
				PRIMARY KEY  (id),
				UNIQUE KEY site_id (site_id)
			) {$c};"
		);
		dbDelta(
			"CREATE TABLE " . self::table( 'sync_log' ) . " (
				id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
				site_id varchar(64) NOT NULL,
				source varchar(32) NOT NULL,
				last_synced_date date NULL,
				earliest_date date NULL,
				latest_date date NULL,
				status varchar(16) NOT NULL DEFAULT '',
				message text NULL,
				updated_at datetime NOT NULL,
				PRIMARY KEY  (id),
				UNIQUE KEY site_source (site_id, source)
			) {$c};"
		);
		update_option( self::SCHEMA_OPTION, '1', false );
	}

	/** Run install once per schema version (cheap option check). */
	public static function maybe_install_tables(): void {
		if ( get_option( self::SCHEMA_OPTION ) !== '1' ) {
			self::install_tables();
		}
	}

	/* ---------------------------------------------------------------- upserts */

	/**
	 * @param array<int,array<string,mixed>> $days {date,sessions,engagedSessions,engagementRate,averageSessionDurationSec,eventsPerSession,eventCount,keyEvents}
	 */
	public static function upsert_ga4_days( string $site_id, string $property_id, array $days ): int {
		$rows = array();
		foreach ( $days as $d ) {
			$rows[] = array(
				'site_id'                  => $site_id,
				'report_date'              => (string) $d['date'],
				'property_id'              => $property_id,
				'sessions'                 => (int) ( $d['sessions'] ?? 0 ),
				'engaged_sessions'         => (int) ( $d['engagedSessions'] ?? 0 ),
				'engagement_rate'          => (float) ( $d['engagementRate'] ?? 0 ),
				'avg_session_duration_sec' => (float) ( $d['averageSessionDurationSec'] ?? 0 ),
				'events_per_session'       => (float) ( $d['eventsPerSession'] ?? 0 ),
				'event_count'              => (int) ( $d['eventCount'] ?? 0 ),
				'key_events'               => (int) ( $d['keyEvents'] ?? 0 ),
			);
		}
		return self::upsert(
			'ga4_daily',
			array( 'site_id' => '%s', 'report_date' => '%s', 'property_id' => '%s', 'sessions' => '%d', 'engaged_sessions' => '%d', 'engagement_rate' => '%f', 'avg_session_duration_sec' => '%f', 'events_per_session' => '%f', 'event_count' => '%d', 'key_events' => '%d' ),
			$rows
		);
	}

	/**
	 * @param array<int,array{date:string,clicks:int,impressions:int,avgPosition:float}> $days
	 */
	public static function upsert_gsc_days( string $site_id, string $property, array $days ): int {
		$rows = array();
		foreach ( $days as $d ) {
			$impr   = (int) ( $d['impressions'] ?? 0 );
			$rows[] = array(
				'site_id'      => $site_id,
				'report_date'  => (string) $d['date'],
				'property'     => $property,
				'clicks'       => (int) ( $d['clicks'] ?? 0 ),
				'impressions'  => $impr,
				'position_sum' => (float) ( $d['avgPosition'] ?? 0 ) * $impr,
			);
		}
		return self::upsert(
			'gsc_daily',
			array( 'site_id' => '%s', 'report_date' => '%s', 'property' => '%s', 'clicks' => '%d', 'impressions' => '%d', 'position_sum' => '%f' ),
			$rows
		);
	}

	/** Max query rows retained per site/day (enough for top-25 range aggregates). */
	public const GSC_QUERIES_PER_DAY = 50;

	/**
	 * @param array<int,array{date:string,query:string,clicks:int,impressions:int,position:float}> $queries
	 */
	public static function upsert_gsc_query_days( string $site_id, array $queries ): int {
		$by_date = array();
		foreach ( $queries as $q ) {
			$text = mb_substr( trim( (string) ( $q['query'] ?? '' ) ), 0, 512 );
			if ( $text === '' ) {
				continue;
			}
			$date = (string) $q['date'];
			$impr = (int) ( $q['impressions'] ?? 0 );
			$by_date[ $date ][] = array(
				'site_id'      => $site_id,
				'report_date'  => $date,
				'query_hash'   => md5( $text ),
				'query'        => $text,
				'clicks'       => (int) ( $q['clicks'] ?? 0 ),
				'impressions'  => $impr,
				'position_sum' => (float) ( $q['position'] ?? 0 ) * $impr,
			);
		}
		$rows = array();
		foreach ( $by_date as $list ) {
			usort(
				$list,
				static function ( $a, $b ) {
					$c = ( (int) $b['clicks'] ) <=> ( (int) $a['clicks'] );
					return 0 !== $c ? $c : ( ( (int) $b['impressions'] ) <=> ( (int) $a['impressions'] ) );
				}
			);
			foreach ( array_slice( $list, 0, self::GSC_QUERIES_PER_DAY ) as $row ) {
				$rows[] = $row;
			}
		}
		return self::upsert(
			'gsc_queries_daily',
			array( 'site_id' => '%s', 'report_date' => '%s', 'query_hash' => '%s', 'query' => '%s', 'clicks' => '%d', 'impressions' => '%d', 'position_sum' => '%f' ),
			$rows
		);
	}

	/**
	 * Drop excess per-day query rows so long-range GROUP BY stays fast.
	 *
	 * @return array{deleted:int,days:int}
	 */
	public static function prune_gsc_queries_for_site( string $site_id, int $keep = self::GSC_QUERIES_PER_DAY ): array {
		global $wpdb;
		$t     = self::table( 'gsc_queries_daily' );
		$keep  = max( 1, $keep );
		$dates = $wpdb->get_col(
			$wpdb->prepare( "SELECT DISTINCT report_date FROM {$t} WHERE site_id = %s ORDER BY report_date ASC", $site_id )
		);
		$deleted = 0;
		foreach ( (array) $dates as $date ) {
			$ids = $wpdb->get_col(
				$wpdb->prepare(
					"SELECT id FROM {$t} WHERE site_id = %s AND report_date = %s ORDER BY clicks DESC, impressions DESC, id ASC LIMIT 100000 OFFSET %d",
					$site_id,
					$date,
					$keep
				)
			);
			if ( empty( $ids ) ) {
				continue;
			}
			foreach ( array_chunk( array_map( 'intval', $ids ), 500 ) as $chunk ) {
				$in       = implode( ',', $chunk );
				$deleted += (int) $wpdb->query( "DELETE FROM {$t} WHERE id IN ({$in})" ); // phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared
			}
		}
		return array(
			'deleted' => $deleted,
			'days'    => count( (array) $dates ),
		);
	}

	/**
	 * @param array<int,array{date:string,organicLeads:int,gbpLeads:int,spam:int,by_form:array<string,int>}> $days
	 * @param array<string,string>                                                                         $labels
	 */
	public static function upsert_ndus_days( string $site_id, array $days, array $labels ): int {
		$rows        = array();
		$labels_json = wp_json_encode( $labels );
		foreach ( $days as $d ) {
			$rows[] = array(
				'site_id'       => $site_id,
				'report_date'   => (string) $d['date'],
				'organic_leads' => (int) ( $d['organicLeads'] ?? 0 ),
				'gbp_leads'     => (int) ( $d['gbpLeads'] ?? 0 ),
				'spam'          => (int) ( $d['spam'] ?? 0 ),
				'by_form_json'  => wp_json_encode( is_array( $d['by_form'] ?? null ) ? $d['by_form'] : array() ),
				'labels_json'   => $labels_json,
			);
		}
		return self::upsert(
			'ndus_daily',
			array( 'site_id' => '%s', 'report_date' => '%s', 'organic_leads' => '%d', 'gbp_leads' => '%d', 'spam' => '%d', 'by_form_json' => '%s', 'labels_json' => '%s' ),
			$rows
		);
	}

	/**
	 * @param array<int,array<string,mixed>> $days {date,visibility,sentiment,sentiment_organic,sentiment_comp,sentiment_brand,brands}
	 */
	public static function upsert_pw_days( string $site_id, string $project_id, string $project_name, array $days ): int {
		$rows = array();
		foreach ( $days as $d ) {
			$rows[] = array(
				'site_id'            => $site_id,
				'report_date'        => (string) $d['date'],
				'project_id'         => $project_id,
				'project_name'       => $project_name,
				'visibility_pct'     => $d['visibility'] ?? null,
				'sentiment_score'    => $d['sentiment'] ?? null,
				'sentiment_organic'  => $d['sentiment_organic'] ?? null,
				'sentiment_comp'     => $d['sentiment_comp'] ?? null,
				'sentiment_brand'    => $d['sentiment_brand'] ?? null,
				'brand_metrics_json' => wp_json_encode( is_array( $d['brands'] ?? null ) ? $d['brands'] : array() ),
			);
		}
		return self::upsert(
			'pw_daily',
			array( 'site_id' => '%s', 'report_date' => '%s', 'project_id' => '%s', 'project_name' => '%s', 'visibility_pct' => '%f', 'sentiment_score' => '%f', 'sentiment_organic' => '%f', 'sentiment_comp' => '%f', 'sentiment_brand' => '%f', 'brand_metrics_json' => '%s' ),
			$rows
		);
	}

	/**
	 * @param array<int,array<string,mixed>>        $cited_urls
	 * @param array<int,array<string,mixed>>        $prompts
	 * @param array<string,array<string,mixed>>     $brand_meta name => {domain,color,relation,isSelf}
	 */
	public static function upsert_pw_snapshot( string $site_id, string $project_id, string $project_name, array $cited_urls, array $prompts, array $brand_meta ): int {
		return self::upsert(
			'pw_snapshots',
			array( 'site_id' => '%s', 'project_id' => '%s', 'project_name' => '%s', 'cited_urls_json' => '%s', 'tracked_prompts_json' => '%s', 'brand_meta_json' => '%s', 'updated_at' => '%s' ),
			array(
				array(
					'site_id'              => $site_id,
					'project_id'           => $project_id,
					'project_name'         => $project_name,
					'cited_urls_json'      => wp_json_encode( $cited_urls ),
					'tracked_prompts_json' => wp_json_encode( $prompts ),
					'brand_meta_json'      => wp_json_encode( $brand_meta ),
					'updated_at'           => gmdate( 'Y-m-d H:i:s' ),
				),
			)
		);
	}

	/**
	 * Record a sync attempt. Date bounds widen by the written window; they never shrink.
	 */
	public static function set_sync_log( string $site_id, string $source, string $status, string $message, ?string $synced_through = null, ?string $min_date = null, ?string $max_date = null ): void {
		$prev     = self::get_sync_log( $site_id, $source );
		$earliest = $min_date;
		$latest   = $max_date;
		if ( is_array( $prev ) ) {
			$earliest = self::pick_date( $prev['earliest_date'] ?? null, $min_date, false );
			$latest   = self::pick_date( $prev['latest_date'] ?? null, $max_date, true );
			if ( $synced_through === null ) {
				$synced_through = $prev['last_synced_date'] ?? null;
			}
		}
		self::upsert(
			'sync_log',
			array( 'site_id' => '%s', 'source' => '%s', 'last_synced_date' => '%s', 'earliest_date' => '%s', 'latest_date' => '%s', 'status' => '%s', 'message' => '%s', 'updated_at' => '%s' ),
			array(
				array(
					'site_id'          => $site_id,
					'source'           => $source,
					'last_synced_date' => $synced_through,
					'earliest_date'    => $earliest,
					'latest_date'      => $latest,
					'status'           => $status,
					'message'          => mb_substr( $message, 0, 1000 ),
					'updated_at'       => gmdate( 'Y-m-d H:i:s' ),
				),
			)
		);
	}

	/** @return array<string,mixed>|null */
	public static function get_sync_log( string $site_id, string $source ): ?array {
		global $wpdb;
		$row = $wpdb->get_row(
			$wpdb->prepare( 'SELECT * FROM ' . self::table( 'sync_log' ) . ' WHERE site_id = %s AND source = %s', $site_id, $source ),
			ARRAY_A
		);
		return is_array( $row ) ? $row : null;
	}

	/** @return array<string,array<string,array<string,mixed>>> site_id => source => row */
	public static function get_all_sync_status(): array {
		global $wpdb;
		$rows = $wpdb->get_results( 'SELECT * FROM ' . self::table( 'sync_log' ), ARRAY_A );
		$out  = array();
		foreach ( is_array( $rows ) ? $rows : array() as $row ) {
			$out[ (string) $row['site_id'] ][ (string) $row['source'] ] = $row;
		}
		return $out;
	}


	private static function pick_date( ?string $old, ?string $new, bool $newest ): ?string {
		if ( $old === null || $old === '' ) {
			return $new;
		}
		if ( $new === null ) {
			return $old;
		}
		return $newest ? max( $old, $new ) : min( $old, $new );
	}

	/**
	 * Multi-row INSERT ... ON DUPLICATE KEY UPDATE. Every value goes through $wpdb->prepare.
	 *
	 * @param array<string,string>           $cols column => format
	 * @param array<int,array<string,mixed>> $rows
	 */
	private static function upsert( string $table, array $cols, array $rows ): int {
		global $wpdb;
		if ( empty( $rows ) ) {
			return 0;
		}
		$full   = self::table( $table );
		$names  = '`' . implode( '`,`', array_keys( $cols ) ) . '`';
		$update = array();
		foreach ( array_keys( $cols ) as $col ) {
			if ( ! in_array( $col, array( 'site_id', 'report_date', 'query_hash', 'source' ), true ) ) {
				$update[] = "`{$col}`=VALUES(`{$col}`)";
			}
		}
		$total = 0;
		foreach ( array_chunk( $rows, 400 ) as $chunk ) {
			$tuples = array();
			foreach ( $chunk as $row ) {
				$vals = array();
				foreach ( $cols as $col => $fmt ) {
					$v      = $row[ $col ] ?? null;
					$vals[] = $v === null ? 'NULL' : ( '%d' === $fmt ? (string) (int) $v : $wpdb->prepare( $fmt, $v ) );
				}
				$tuples[] = '(' . implode( ',', $vals ) . ')';
			}
			$res = $wpdb->query( "INSERT INTO {$full} ({$names}) VALUES " . implode( ',', $tuples ) . ' ON DUPLICATE KEY UPDATE ' . implode( ',', $update ) );
			if ( false === $res ) {
				throw new RuntimeException( 'White Label warehouse write failed (' . $table . '): ' . $wpdb->last_error );
			}
			$total += count( $chunk );
		}
		return $total;
	}
}
