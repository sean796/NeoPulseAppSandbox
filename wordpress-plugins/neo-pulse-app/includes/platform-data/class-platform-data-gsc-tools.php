<?php
/**
 * GSC read-only data tools backed by neo-pulse-seo-data (no live Google API calls).
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Platform_Data_Gsc_Tools {

	const MAX_GSC_ROWS         = 30;
	const BLOG_FETCH_LIMIT     = 100;
	const INVENTORY_JOIN_LIMIT = 100;

	/** @param array<string,mixed> $body @param array<string,mixed> $params @return array{ok:bool,note?:string,lines?:array<int,string>,rows?:array<int,array<string,mixed>>} */
	public static function tool_gsc_status( array $body, array $params, string $message ): array {
		$resolved = Neo_Pulse_App_Platform_Data_Seo_Repo_Tools::resolve_site( $body, $params, $message );
		if ( empty( $resolved['ok'] ) ) {
			return array( 'ok' => false, 'note' => (string) ( $resolved['note'] ?? 'Site resolve failed.' ) );
		}
		$dates  = Neo_Pulse_App_Platform_Data_Seo_Repo_Tools::resolve_dates( $params );
		$result = Neo_Pulse_App_White_Label_Store::gsc_payload( (string) $resolved['siteId'], $dates['startDate'], $dates['endDate'] );
		$ok     = ( $result['status'] ?? '' ) === 'ok';
		$property = is_array( $result['payload'] ?? null ) ? (string) ( $result['payload']['property'] ?? '' ) : '';
		$lines  = array(
			'Connected: ' . ( $ok ? 'yes (neo-pulse-seo-data)' : 'no' ),
			'Property: ' . ( $property !== '' ? $property : 'n/a' ),
			'Site URL: ' . (string) ( $resolved['siteUrl'] ?? '' ),
			'Site ID: ' . (string) ( $resolved['siteId'] ?? '' ),
		);
		if ( ! $ok ) {
			$lines[] = 'Note: ' . self::payload_error( $result, 'No GSC rows in neo-pulse-seo-data for this site.' );
		}
		return array(
			'ok'    => true,
			'lines' => $lines,
		);
	}

	/** @param array<string,mixed> $body @param array<string,mixed> $params @return array{ok:bool,note?:string,lines?:array<int,string>,rows?:array<int,array<string,mixed>>} */
	public static function tool_gsc_top_queries( array $body, array $params, string $message ): array {
		$resolved = Neo_Pulse_App_Platform_Data_Seo_Repo_Tools::resolve_site( $body, $params, $message );
		if ( empty( $resolved['ok'] ) ) {
			return array( 'ok' => false, 'note' => (string) ( $resolved['note'] ?? 'No site for GSC queries.' ) );
		}
		$dates     = Neo_Pulse_App_Platform_Data_Seo_Repo_Tools::resolve_dates( $params );
		$row_limit = isset( $params['rowLimit'] ) ? max( 1, min( self::MAX_GSC_ROWS, (int) $params['rowLimit'] ) ) : self::MAX_GSC_ROWS;
		$result    = Neo_Pulse_App_White_Label_Store::gsc_payload( (string) $resolved['siteId'], $dates['startDate'], $dates['endDate'] );
		if ( ( $result['status'] ?? '' ) !== 'ok' ) {
			return array( 'ok' => false, 'note' => self::payload_error( $result, 'GSC queries unavailable in neo-pulse-seo-data.' ) );
		}
		$keywords = self::keywords_from_payload( is_array( $result['payload'] ?? null ) ? $result['payload'] : array() );
		$keywords = array_slice( $keywords, 0, $row_limit );
		$lines    = array(
			'Period: ' . $dates['startDate'] . ' to ' . $dates['endDate'],
			'Source: neo-pulse-seo-data',
		);
		$rows = array();
		foreach ( $keywords as $row ) {
			$q       = (string) ( $row['query'] ?? '' );
			$lines[] = '- ' . $q
				. ' | clicks ' . (int) ( $row['clicks'] ?? $row['currentClicks'] ?? 0 )
				. ' | impressions ' . (int) ( $row['impressions'] ?? $row['currentImpressions'] ?? 0 )
				. ' | pos ' . round( (float) ( $row['position'] ?? $row['currentRanking'] ?? 0 ), 1 );
			$rows[] = array(
				'query'       => $q,
				'clicks'      => (int) ( $row['clicks'] ?? $row['currentClicks'] ?? 0 ),
				'impressions' => (int) ( $row['impressions'] ?? $row['currentImpressions'] ?? 0 ),
				'position'    => (float) ( $row['position'] ?? $row['currentRanking'] ?? 0 ),
			);
		}
		if ( count( $keywords ) === 0 ) {
			$lines[] = 'No queries in this period.';
		}
		return array(
			'ok'    => true,
			'lines' => $lines,
			'rows'  => $rows,
		);
	}

	/** @param array<string,mixed> $body @param array<string,mixed> $params @return array{ok:bool,note?:string,lines?:array<int,string>,rows?:array<int,array<string,mixed>>} */
	public static function tool_gsc_top_pages( array $body, array $params, string $message ): array {
		$resolved = Neo_Pulse_App_Platform_Data_Seo_Repo_Tools::resolve_site( $body, $params, $message );
		if ( empty( $resolved['ok'] ) ) {
			return array( 'ok' => false, 'note' => (string) ( $resolved['note'] ?? 'No site for GSC top pages.' ) );
		}
		$dates  = Neo_Pulse_App_Platform_Data_Seo_Repo_Tools::resolve_dates( $params );
		$limit  = isset( $params['limit'] ) ? max( 1, min( self::BLOG_FETCH_LIMIT, (int) $params['limit'] ) ) : self::MAX_GSC_ROWS;
		$result = Neo_Pulse_App_White_Label_Store::gsc_payload( (string) $resolved['siteId'], $dates['startDate'], $dates['endDate'] );
		if ( ( $result['status'] ?? '' ) !== 'ok' ) {
			return array( 'ok' => false, 'note' => self::payload_error( $result, 'GSC top pages unavailable in neo-pulse-seo-data.' ) );
		}
		$pages = self::pages_from_payload( is_array( $result['payload'] ?? null ) ? $result['payload'] : array() );
		$pages = array_slice( $pages, 0, $limit );
		$pages = self::enrich_pages_with_inventory( $body, $pages );
		$lines = array(
			'Period: ' . $dates['startDate'] . ' to ' . $dates['endDate'],
			'Source: neo-pulse-seo-data',
		);
		$rows = array();
		foreach ( $pages as $page ) {
			if ( ! is_array( $page ) ) {
				continue;
			}
			$url     = (string) ( $page['url'] ?? '' );
			$title   = (string) ( $page['title'] ?? '' );
			$lines[] = '- ' . self::page_link_label( $title, $url )
				. ' | clicks ' . (int) ( $page['clicks'] ?? 0 )
				. ' | impressions ' . (int) ( $page['impressions'] ?? 0 );
			$rows[] = $page;
		}
		if ( count( $pages ) === 0 ) {
			$lines[] = 'No pages in this period.';
		}
		return array(
			'ok'    => true,
			'lines' => $lines,
			'rows'  => $rows,
		);
	}

	/** @param array<string,mixed> $body @param array<string,mixed> $params @return array{ok:bool,note?:string,lines?:array<int,string>,rows?:array<int,array<string,mixed>>} */
	public static function tool_gsc_blog_performers( array $body, array $params, string $message ): array {
		$resolved = Neo_Pulse_App_Platform_Data_Seo_Repo_Tools::resolve_site( $body, $params, $message );
		if ( empty( $resolved['ok'] ) ) {
			return array( 'ok' => false, 'note' => (string) ( $resolved['note'] ?? 'No site for GSC blog performers.' ) );
		}
		$dates      = Neo_Pulse_App_Platform_Data_Seo_Repo_Tools::resolve_dates( $params );
		$limit      = isset( $params['limit'] ) ? max( 1, min( 20, (int) $params['limit'] ) ) : 5;
		$min_clicks = isset( $params['minClicks'] ) ? max( 0, (int) $params['minClicks'] ) : 1;
		$result     = Neo_Pulse_App_White_Label_Store::gsc_payload( (string) $resolved['siteId'], $dates['startDate'], $dates['endDate'] );
		if ( ( $result['status'] ?? '' ) !== 'ok' ) {
			return array( 'ok' => false, 'note' => self::payload_error( $result, 'GSC blog performers unavailable in neo-pulse-seo-data.' ) );
		}
		$pages     = self::pages_from_payload( is_array( $result['payload'] ?? null ) ? $result['payload'] : array() );
		$url_map   = self::inventory_url_map( $body );
		$blog_rows = array();
		foreach ( $pages as $page ) {
			if ( ! is_array( $page ) ) {
				continue;
			}
			$url = (string) ( $page['url'] ?? '' );
			if ( $url === '' || ! self::is_blog_url( $url ) ) {
				continue;
			}
			$clicks = (int) ( $page['clicks'] ?? 0 );
			if ( $clicks < $min_clicks ) {
				continue;
			}
			$norm    = self::normalize_page_url( $url );
			$inv     = isset( $url_map[ $norm ] ) ? $url_map[ $norm ] : null;
			$title   = is_array( $inv ) && ! empty( $inv['title'] ) ? (string) $inv['title'] : (string) ( $page['title'] ?? '' );
			$matched = is_array( $inv ) ? 'inventory' : 'gsc_page';
			$ctr     = self::page_ctr( $page );
			$blog_rows[] = array(
				'url'           => $url,
				'title'         => $title,
				'contentKind'   => 'blog',
				'clicks'        => $clicks,
				'impressions'   => (int) ( $page['impressions'] ?? 0 ),
				'position'      => round( (float) ( $page['position'] ?? 0 ), 1 ),
				'ctr'           => $ctr,
				'ctrPercent'    => self::ctr_percent_label( $ctr ),
				'focus_keyword' => is_array( $inv ) ? (string) ( $inv['focus_keyword'] ?? '' ) : '',
				'post_type'     => is_array( $inv ) ? (string) ( $inv['post_type'] ?? 'post' ) : 'post',
				'matchedFrom'   => $matched,
			);
		}
		usort(
			$blog_rows,
			static function ( $a, $b ) {
				return (int) ( $b['clicks'] ?? 0 ) <=> (int) ( $a['clicks'] ?? 0 );
			}
		);
		$blog_rows = array_slice( $blog_rows, 0, $limit );
		$lines     = array(
			'Period: ' . $dates['startDate'] . ' to ' . $dates['endDate'],
			'Source: neo-pulse-seo-data',
		);
		if ( count( $blog_rows ) === 0 ) {
			$lines[] = 'No blog URLs with ' . $min_clicks . '+ clicks in this period.';
		}
		foreach ( $blog_rows as $row ) {
			$lines[] = '- ' . self::page_link_label( (string) ( $row['title'] ?? '' ), (string) ( $row['url'] ?? '' ) )
				. ' | clicks ' . (int) ( $row['clicks'] ?? 0 )
				. ' | impressions ' . (int) ( $row['impressions'] ?? 0 )
				. ' | pos ' . (float) ( $row['position'] ?? 0 )
				. ' | CTR ' . (string) ( $row['ctrPercent'] ?? self::ctr_percent_label( self::page_ctr( $row ) ) );
		}
		return array(
			'ok'    => true,
			'lines' => $lines,
			'rows'  => $blog_rows,
		);
	}

	/** @param array<string,mixed> $body @param array<string,mixed> $params @return array{ok:bool,note?:string,lines?:array<int,string>,rows?:array<int,array<string,mixed>>} */
	public static function tool_gsc_page_queries( array $body, array $params, string $message ): array {
		$resolved = Neo_Pulse_App_Platform_Data_Seo_Repo_Tools::resolve_site( $body, $params, $message );
		$page_url = isset( $params['pageUrl'] ) ? esc_url_raw( trim( (string) $params['pageUrl'] ) ) : '';
		if ( $page_url === '' ) {
			$pulse = isset( $body['pulse_context'] ) && is_array( $body['pulse_context'] ) ? $body['pulse_context'] : array();
			if ( ! empty( $pulse['expandedPageUrl'] ) ) {
				$page_url = esc_url_raw( trim( (string) $pulse['expandedPageUrl'] ) );
			}
		}
		if ( empty( $resolved['ok'] ) || $page_url === '' ) {
			return array( 'ok' => false, 'note' => 'gsc_page_queries requires a synced site and pageUrl.' );
		}
		$dates  = Neo_Pulse_App_Platform_Data_Seo_Repo_Tools::resolve_dates( $params );
		$result = Neo_Pulse_App_White_Label_Store::gsc_payload( (string) $resolved['siteId'], $dates['startDate'], $dates['endDate'] );
		if ( ( $result['status'] ?? '' ) !== 'ok' ) {
			return array( 'ok' => false, 'note' => self::payload_error( $result, 'GSC page metrics unavailable in neo-pulse-seo-data.' ) );
		}
		$pages  = self::pages_from_payload( is_array( $result['payload'] ?? null ) ? $result['payload'] : array() );
		$target = self::normalize_page_url( $page_url );
		$match  = null;
		foreach ( $pages as $page ) {
			if ( ! is_array( $page ) ) {
				continue;
			}
			if ( self::normalize_page_url( (string) ( $page['url'] ?? '' ) ) === $target ) {
				$match = $page;
				break;
			}
		}
		$lines = array(
			'Page: ' . $page_url,
			'Period: ' . $dates['startDate'] . ' to ' . $dates['endDate'],
			'Source: neo-pulse-seo-data',
			'Note: neo-pulse-seo-data stores site-wide queries and page totals, not per-page query breakdowns.',
		);
		$rows = array();
		if ( is_array( $match ) ) {
			$lines[] = 'Page clicks: ' . (int) ( $match['clicks'] ?? 0 );
			$lines[] = 'Page impressions: ' . (int) ( $match['impressions'] ?? 0 );
			$lines[] = 'Page position: ' . round( (float) ( $match['position'] ?? 0 ), 1 );
			$lines[] = 'Page CTR: ' . self::ctr_percent_label( self::page_ctr( $match ) );
			$rows[]  = $match;
		} else {
			$lines[] = 'No matching page row in neo-pulse-seo-data top pages for this URL.';
		}
		return array(
			'ok'    => true,
			'lines' => $lines,
			'rows'  => $rows,
		);
	}

	/** @param array<string,mixed> $body @param array<string,mixed> $params @return array{ok:bool,note?:string,lines?:array<int,string>,rows?:array<int,array<string,mixed>>} */
	public static function tool_gsc_performance_summary( array $body, array $params, string $message ): array {
		$resolved = Neo_Pulse_App_Platform_Data_Seo_Repo_Tools::resolve_site( $body, $params, $message );
		if ( empty( $resolved['ok'] ) ) {
			return array( 'ok' => false, 'note' => (string) ( $resolved['note'] ?? 'No site for GSC performance summary.' ) );
		}
		$current = Neo_Pulse_App_Platform_Data_Seo_Repo_Tools::resolve_dates( $params );
		$compare = Neo_Pulse_App_Platform_Data_Seo_Repo_Tools::resolve_compare_dates( $params, $current );
		$cur     = Neo_Pulse_App_White_Label_Store::gsc_payload( (string) $resolved['siteId'], $current['startDate'], $current['endDate'] );
		$cmp     = Neo_Pulse_App_White_Label_Store::gsc_payload( (string) $resolved['siteId'], $compare['compareStartDate'], $compare['compareEndDate'] );
		if ( ( $cur['status'] ?? '' ) !== 'ok' ) {
			return array( 'ok' => false, 'note' => self::payload_error( $cur, 'GSC performance summary unavailable in neo-pulse-seo-data.' ) );
		}
		$cur_stats = self::period_stats( is_array( $cur['payload'] ?? null ) ? $cur['payload'] : array(), $current['startDate'], $current['endDate'] );
		$cmp_stats = ( ( $cmp['status'] ?? '' ) === 'ok' )
			? self::period_stats( is_array( $cmp['payload'] ?? null ) ? $cmp['payload'] : array(), $compare['compareStartDate'], $compare['compareEndDate'] )
			: array(
				'startDate'   => $compare['compareStartDate'],
				'endDate'     => $compare['compareEndDate'],
				'clicks'      => 0,
				'impressions' => 0,
				'ctr'         => 0.0,
			);
		$lines = array(
			'Source: neo-pulse-seo-data',
			'Current: ' . $cur_stats['startDate'] . ' to ' . $cur_stats['endDate'],
			'Clicks ' . (int) $cur_stats['clicks'] . ' | Impressions ' . (int) $cur_stats['impressions'] . ' | CTR ' . round( (float) $cur_stats['ctr'] * 100, 2 ) . '%',
			'Compare: ' . $cmp_stats['startDate'] . ' to ' . $cmp_stats['endDate'],
			'Clicks ' . (int) $cmp_stats['clicks'] . ' | Impressions ' . (int) $cmp_stats['impressions'],
		);
		return array(
			'ok'    => true,
			'lines' => $lines,
		);
	}

	/**
	 * @param array<string,mixed>            $body
	 * @param array<int,array<string,mixed>> $pages
	 * @return array<int,array<string,mixed>>
	 */
	public static function enrich_pages_with_inventory( array $body, array $pages ): array {
		$url_map = self::inventory_url_map( $body );
		if ( count( $url_map ) === 0 ) {
			return $pages;
		}
		$out = array();
		foreach ( $pages as $page ) {
			if ( ! is_array( $page ) ) {
				continue;
			}
			$url = (string) ( $page['url'] ?? '' );
			if ( $url !== '' && empty( $page['title'] ) ) {
				$norm = self::normalize_page_url( $url );
				if ( isset( $url_map[ $norm ]['title'] ) ) {
					$page['title'] = (string) $url_map[ $norm ]['title'];
				}
			}
			$out[] = $page;
		}
		return $out;
	}

	public static function configured(): bool {
		return Neo_Pulse_App_Platform_Data_Seo_Repo_Tools::is_configured();
	}

	/**
	 * @param array<int,array<string,mixed>> $rows
	 */
	public static function format_blog_performers_table( array $rows ): string {
		if ( count( $rows ) === 0 ) {
			return '';
		}
		$table = array(
			'| Blog | Clicks | Impressions | Position | CTR |',
			'| --- | ---: | ---: | ---: | ---: |',
		);
		foreach ( $rows as $row ) {
			if ( ! is_array( $row ) ) {
				continue;
			}
			$title = (string) ( $row['title'] ?? '' );
			$url   = (string) ( $row['url'] ?? '' );
			$ctr   = isset( $row['ctr'] ) ? (float) $row['ctr'] : self::page_ctr( $row );
			$table[] = '| ' . self::page_link_label( $title, $url )
				. ' | ' . (int) ( $row['clicks'] ?? 0 )
				. ' | ' . (int) ( $row['impressions'] ?? 0 )
				. ' | ' . round( (float) ( $row['position'] ?? 0 ), 1 )
				. ' | ' . (string) ( $row['ctrPercent'] ?? self::ctr_percent_label( $ctr ) )
				. ' |';
		}
		return implode( "\n", $table );
	}

	/** @param array<string,mixed> $page */
	private static function page_ctr( array $page ): float {
		if ( isset( $page['ctr'] ) && (float) $page['ctr'] > 0 ) {
			return round( (float) $page['ctr'], 4 );
		}
		$clicks      = (int) ( $page['clicks'] ?? 0 );
		$impressions = (int) ( $page['impressions'] ?? 0 );
		if ( $impressions <= 0 ) {
			return 0.0;
		}
		return round( $clicks / $impressions, 4 );
	}

	private static function ctr_percent_label( float $ctr ): string {
		return round( $ctr * 100, 2 ) . '%';
	}

	private static function page_link_label( string $title, string $url ): string {
		$url = esc_url_raw( trim( $url ) );
		if ( $url === '' ) {
			return $title !== '' ? $title : 'Unknown page';
		}
		$label = $title !== '' ? str_replace( array( '[', ']' ), '', $title ) : $url;
		return '[' . $label . '](' . $url . ')';
	}

	/** @param array<string,mixed> $payload @return array<int,array<string,mixed>> */
	private static function keywords_from_payload( array $payload ): array {
		$stats = is_array( $payload['stats'] ?? null ) ? $payload['stats'] : array();
		$rows  = is_array( $stats['topKeywords'] ?? null ) ? $stats['topKeywords'] : array();
		return is_array( $rows ) ? $rows : array();
	}

	/** @param array<string,mixed> $payload @return array<int,array<string,mixed>> */
	private static function pages_from_payload( array $payload ): array {
		$raw = is_array( $payload['topPages'] ?? null ) ? $payload['topPages'] : array();
		$out = array();
		foreach ( $raw as $page ) {
			if ( ! is_array( $page ) ) {
				continue;
			}
			$url = (string) ( $page['url'] ?? $page['page'] ?? '' );
			if ( $url === '' ) {
				continue;
			}
			$out[] = array(
				'url'         => $url,
				'title'       => (string) ( $page['title'] ?? '' ),
				'clicks'      => (int) ( $page['clicks'] ?? 0 ),
				'impressions' => (int) ( $page['impressions'] ?? 0 ),
				'position'    => (float) ( $page['position'] ?? 0 ),
				'ctr'         => (float) ( $page['ctr'] ?? 0 ),
			);
		}
		return $out;
	}

	/**
	 * @param array<string,mixed> $payload
	 * @return array{startDate:string,endDate:string,clicks:int,impressions:int,ctr:float}
	 */
	private static function period_stats( array $payload, string $start, string $end ): array {
		$stats = is_array( $payload['stats'] ?? null ) ? $payload['stats'] : array();
		$cur   = is_array( $stats['currentPeriod'] ?? null ) ? $stats['currentPeriod'] : array();
		return array(
			'startDate'   => (string) ( $cur['startDate'] ?? $start ),
			'endDate'     => (string) ( $cur['endDate'] ?? $end ),
			'clicks'      => (int) ( $cur['clicks'] ?? 0 ),
			'impressions' => (int) ( $cur['impressions'] ?? 0 ),
			'ctr'         => (float) ( $cur['ctr'] ?? 0 ),
		);
	}

	/** @param array{status?:string,payload?:array<string,mixed>} $result */
	private static function payload_error( array $result, string $fallback ): string {
		$payload = is_array( $result['payload'] ?? null ) ? $result['payload'] : array();
		$error   = isset( $payload['error'] ) ? trim( (string) $payload['error'] ) : '';
		return $error !== '' ? $error : $fallback;
	}

	/** @param array<string,mixed> $body @return array<string,array<string,mixed>> */
	private static function inventory_url_map( array $body ): array {
		if ( ! Neo_Pulse_App_Platform_Inventory::inventory_configured( $body ) ) {
			return array();
		}
		$resolved = Neo_Pulse_App_Platform_Inventory::resolve_for_subagent(
			$body,
			array(
				'post_type' => 'post',
				'limit'     => self::INVENTORY_JOIN_LIMIT,
				'sort'      => 'date_desc',
			)
		);
		$map = array();
		foreach ( $resolved['rows'] as $row ) {
			if ( ! is_array( $row ) || empty( $row['url'] ) ) {
				continue;
			}
			$map[ self::normalize_page_url( (string) $row['url'] ) ] = $row;
		}
		return $map;
	}

	private static function is_blog_url( string $url ): bool {
		$path = strtolower( (string) ( wp_parse_url( $url, PHP_URL_PATH ) ?? '' ) );
		return str_contains( $path, '/blog/' )
			|| str_contains( $path, '/posts/' )
			|| str_contains( $path, '/article/' );
	}

	private static function normalize_page_url( string $url ): string {
		$url = esc_url_raw( trim( $url ) );
		if ( $url === '' ) {
			return '';
		}
		$parts = wp_parse_url( $url );
		if ( ! is_array( $parts ) || empty( $parts['host'] ) ) {
			return rtrim( strtolower( $url ), '/' );
		}
		$host = strtolower( (string) $parts['host'] );
		if ( str_starts_with( $host, 'www.' ) ) {
			$host = substr( $host, 4 );
		}
		$path   = isset( $parts['path'] ) ? rtrim( strtolower( (string) $parts['path'] ), '/' ) : '';
		$scheme = isset( $parts['scheme'] ) ? strtolower( (string) $parts['scheme'] ) : 'https';
		return $scheme . '://' . $host . $path;
	}
}
