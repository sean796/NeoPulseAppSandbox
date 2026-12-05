<?php
/**
 * Chat Assist tools that read neo-pulse-seo-data (GitHub) instead of live Google APIs.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

require_once __DIR__ . '/trait-platform-data-seo-repo-tools-resolve.php';

class Neo_Pulse_App_Platform_Data_Seo_Repo_Tools {

	const MAX_LINES = 40;
	const MAX_ROWS  = 30;

	use Neo_Pulse_App_Platform_Data_Seo_Repo_Tools_Trait_Resolve;

	/**
	 * @param array<string,mixed> $body
	 * @param array<string,mixed> $params
	 * @return array{ok:bool,note?:string,lines?:array<int,string>,rows?:array<int,array<string,mixed>>}
	 */
	public static function tool_ga_organic_summary( array $body, array $params, string $message ): array {
		$resolved = self::resolve_site( $body, $params, $message );
		if ( empty( $resolved['ok'] ) ) {
			return array( 'ok' => false, 'note' => (string) ( $resolved['note'] ?? 'Site resolve failed.' ) );
		}
		$dates   = self::resolve_dates( $params );
		$compare = self::resolve_compare_dates( $params, $dates );
		$cur     = Neo_Pulse_App_White_Label_Store::ga4_payload( (string) $resolved['siteId'], $dates['startDate'], $dates['endDate'] );
		$cmp     = Neo_Pulse_App_White_Label_Store::ga4_payload( (string) $resolved['siteId'], $compare['compareStartDate'], $compare['compareEndDate'] );

		if ( ( $cur['status'] ?? '' ) !== 'ok' ) {
			return array(
				'ok'   => false,
				'note' => self::payload_error( $cur, 'GA4 organic summary unavailable in neo-pulse-seo-data.' ),
			);
		}

		$cur_tot = is_array( $cur['payload']['totals'] ?? null ) ? $cur['payload']['totals'] : array();
		$cmp_tot = ( ( $cmp['status'] ?? '' ) === 'ok' && is_array( $cmp['payload']['totals'] ?? null ) )
			? $cmp['payload']['totals']
			: array();

		$lines = array(
			'Site: ' . self::site_label( $resolved ),
			'Source: neo-pulse-seo-data',
			'Period: ' . $dates['startDate'] . ' to ' . $dates['endDate'],
			'Organic sessions current: ' . (int) ( $cur_tot['sessions'] ?? 0 )
				. ' | compare: ' . (int) ( $cmp_tot['sessions'] ?? 0 ),
			'Engaged sessions current: ' . (int) ( $cur_tot['engagedSessions'] ?? 0 )
				. ' | compare: ' . (int) ( $cmp_tot['engagedSessions'] ?? 0 ),
			'Key events current: ' . (int) ( $cur_tot['keyEvents'] ?? 0 )
				. ' | compare: ' . (int) ( $cmp_tot['keyEvents'] ?? 0 ),
			'Compare period: ' . $compare['compareStartDate'] . ' to ' . $compare['compareEndDate'],
		);

		return array(
			'ok'    => true,
			'lines' => $lines,
		);
	}

	/**
	 * @param array<string,mixed> $body
	 * @param array<string,mixed> $params
	 * @return array{ok:bool,note?:string,lines?:array<int,string>}
	 */
	public static function tool_seo_repo_summary( array $body, array $params, string $message ): array {
		$resolved = self::resolve_site( $body, $params, $message );
		if ( empty( $resolved['ok'] ) ) {
			return array( 'ok' => false, 'note' => (string) ( $resolved['note'] ?? 'Site resolve failed.' ) );
		}
		$client = is_array( $resolved['client'] ?? null ) ? $resolved['client'] : null;
		if ( ! is_array( $client ) ) {
			return array( 'ok' => false, 'note' => 'Client not found in neo-pulse-seo-data catalog.' );
		}
		$path = (string) ( $client['paths']['summary'] ?? '' );
		if ( $path === '' ) {
			$path = 'clients/' . (string) ( $client['slug'] ?? '' ) . '/SUMMARY.md';
		}
		$text = Neo_Pulse_App_Github_Seo_Data::get_text( $path );
		if ( ! is_string( $text ) || trim( $text ) === '' ) {
			return array( 'ok' => false, 'note' => 'SUMMARY.md missing for this client in neo-pulse-seo-data.' );
		}
		$lines = array(
			'Site: ' . self::site_label( $resolved ),
			'Source: neo-pulse-seo-data ' . $path,
		);
		foreach ( preg_split( '/\r\n|\r|\n/', trim( $text ) ) as $line ) {
			$lines[] = (string) $line;
			if ( count( $lines ) >= self::MAX_LINES ) {
				break;
			}
		}
		return array( 'ok' => true, 'lines' => $lines );
	}

	/**
	 * @param array<string,mixed> $body
	 * @param array<string,mixed> $params
	 * @return array{ok:bool,note?:string,lines?:array<int,string>}
	 */
	public static function tool_seo_repo_gbp_summary( array $body, array $params, string $message ): array {
		$resolved = self::resolve_site( $body, $params, $message );
		if ( empty( $resolved['ok'] ) ) {
			return array( 'ok' => false, 'note' => (string) ( $resolved['note'] ?? 'Site resolve failed.' ) );
		}
		$dates  = self::resolve_dates( $params );
		$result = Neo_Pulse_App_White_Label_Store::gbp_payload( (string) $resolved['siteId'], $dates['startDate'], $dates['endDate'] );
		if ( ( $result['status'] ?? '' ) !== 'ok' ) {
			return array( 'ok' => false, 'note' => self::payload_error( $result, 'GBP data unavailable in neo-pulse-seo-data.' ) );
		}
		$payload = is_array( $result['payload'] ?? null ) ? $result['payload'] : array();
		$totals  = is_array( $payload['totals'] ?? null ) ? $payload['totals'] : array();
		$lines   = array(
			'Site: ' . self::site_label( $resolved ),
			'Source: neo-pulse-seo-data',
			'Period: ' . $dates['startDate'] . ' to ' . $dates['endDate'],
			'Search impressions: ' . (int) ( $totals['businessImpressionsDesktopSearch'] ?? $totals['searchImpressions'] ?? $totals['impressions'] ?? 0 ),
			'Maps impressions: ' . (int) ( $totals['businessImpressionsDesktopMaps'] ?? $totals['mapsImpressions'] ?? 0 ),
			'Website clicks: ' . (int) ( $totals['websiteClicks'] ?? 0 ),
			'Call clicks: ' . (int) ( $totals['callClicks'] ?? 0 ),
			'Direction requests: ' . (int) ( $totals['businessDirectionRequests'] ?? $totals['directionRequests'] ?? 0 ),
		);
		$locations = is_array( $payload['locations'] ?? null ) ? $payload['locations'] : array();
		if ( count( $locations ) > 0 ) {
			$lines[] = 'Locations: ' . count( $locations );
		}
		return array( 'ok' => true, 'lines' => $lines );
	}

	/**
	 * @param array<string,mixed> $body
	 * @param array<string,mixed> $params
	 * @return array{ok:bool,note?:string,lines?:array<int,string>}
	 */
	public static function tool_seo_repo_promptwatch( array $body, array $params, string $message ): array {
		$resolved = self::resolve_site( $body, $params, $message );
		if ( empty( $resolved['ok'] ) ) {
			return array( 'ok' => false, 'note' => (string) ( $resolved['note'] ?? 'Site resolve failed.' ) );
		}
		$dates  = self::resolve_dates( $params );
		$result = Neo_Pulse_App_White_Label_Store::promptwatch_payload( (string) $resolved['siteId'], $dates['startDate'], $dates['endDate'] );
		if ( ( $result['status'] ?? '' ) !== 'ok' ) {
			return array( 'ok' => false, 'note' => self::payload_error( $result, 'PromptWatch data unavailable in neo-pulse-seo-data.' ) );
		}
		$p     = is_array( $result['payload'] ?? null ) ? $result['payload'] : array();
		$lines = array(
			'Site: ' . self::site_label( $resolved ),
			'Source: neo-pulse-seo-data',
			'Period: ' . $dates['startDate'] . ' to ' . $dates['endDate'],
			'Visibility %: ' . self::fmt_num( $p['visibilityPct'] ?? null )
				. ' (delta ' . self::fmt_num( $p['visibilityDelta'] ?? null ) . ')',
			'Share of voice %: ' . self::fmt_num( $p['shareOfVoicePct'] ?? null ),
			'Sentiment score: ' . self::fmt_num( $p['sentimentScore'] ?? null ),
			'Tracked prompts: ' . count( is_array( $p['trackedPrompts'] ?? null ) ? $p['trackedPrompts'] : array() ),
			'Cited URLs: ' . count( is_array( $p['citedUrls'] ?? null ) ? $p['citedUrls'] : array() ),
		);
		$brands = is_array( $p['topBrands'] ?? null ) ? array_slice( $p['topBrands'], 0, 8 ) : array();
		foreach ( $brands as $brand ) {
			if ( ! is_array( $brand ) ) {
				continue;
			}
			$lines[] = '- Brand ' . (string) ( $brand['name'] ?? '' )
				. ' | visibility ' . self::fmt_num( $brand['visibilityPct'] ?? null )
				. ' | SoV ' . self::fmt_num( $brand['shareOfVoice'] ?? null )
				. ' | mentions ' . (int) ( $brand['mentions'] ?? 0 );
		}
		return array( 'ok' => true, 'lines' => $lines );
	}

	/**
	 * @param array<string,mixed> $body
	 * @param array<string,mixed> $params
	 * @return array{ok:bool,note?:string,lines?:array<int,string>}
	 */
	public static function tool_seo_repo_ndus_leads( array $body, array $params, string $message ): array {
		$resolved = self::resolve_site( $body, $params, $message );
		if ( empty( $resolved['ok'] ) ) {
			return array( 'ok' => false, 'note' => (string) ( $resolved['note'] ?? 'Site resolve failed.' ) );
		}
		$dates  = self::resolve_dates( $params );
		$result = Neo_Pulse_App_White_Label_Store::ndus_payload( (string) $resolved['siteId'], $dates['startDate'], $dates['endDate'] );
		if ( ( $result['status'] ?? '' ) !== 'ok' ) {
			return array( 'ok' => false, 'note' => self::payload_error( $result, 'SEO leads data unavailable in neo-pulse-seo-data.' ) );
		}
		$primary = is_array( $result['payload']['primary'] ?? null ) ? $result['payload']['primary'] : array();
		$by_src  = is_array( $primary['by_source'] ?? null ) ? $primary['by_source'] : array();
		$by_form = is_array( $primary['by_form'] ?? null ) ? $primary['by_form'] : array();
		$lines   = array(
			'Site: ' . self::site_label( $resolved ),
			'Source: neo-pulse-seo-data',
			'Period: ' . $dates['startDate'] . ' to ' . $dates['endDate'],
			'Total SEO leads: ' . (int) ( $primary['leads'] ?? 0 ),
			'Spam: ' . (int) ( $primary['spam'] ?? 0 ),
			'Organic leads: ' . (int) ( $by_src['google_organic'] ?? 0 ),
			'GBP leads: ' . (int) ( $by_src['google_business'] ?? 0 ),
		);
		foreach ( array_slice( $by_form, 0, 10, true ) as $form => $count ) {
			$lines[] = '- Form ' . (string) $form . ': ' . (int) $count;
		}
		return array( 'ok' => true, 'lines' => $lines );
	}

	/**
	 * @param array<string,mixed> $body
	 * @param array<string,mixed> $params
	 * @return array{ok:bool,note?:string,lines?:array<int,string>}
	 */
	public static function tool_seo_repo_local_grid( array $body, array $params, string $message ): array {
		$resolved = self::resolve_site( $body, $params, $message );
		if ( empty( $resolved['ok'] ) ) {
			return array( 'ok' => false, 'note' => (string) ( $resolved['note'] ?? 'Site resolve failed.' ) );
		}
		$client = is_array( $resolved['client'] ?? null ) ? $resolved['client'] : null;
		if ( ! is_array( $client ) ) {
			return array( 'ok' => false, 'note' => 'Client not found in neo-pulse-seo-data catalog.' );
		}
		$index_path = (string) ( $client['paths']['localGridIndex'] ?? '' );
		if ( $index_path === '' ) {
			$index_path = 'clients/' . (string) ( $client['slug'] ?? '' ) . '/local-grid/index.json';
		}
		$index = Neo_Pulse_App_Github_Seo_Data::get_json( $index_path );
		if ( ! is_array( $index ) ) {
			return array( 'ok' => false, 'note' => 'Local Grid index missing in neo-pulse-seo-data for this client.' );
		}
		$lines = array(
			'Site: ' . self::site_label( $resolved ),
			'Source: neo-pulse-seo-data ' . $index_path,
		);
		foreach ( array( 'keyword', 'avgRank', 'tarp', 'gridSize', 'latestScanAt', 'scanCount' ) as $key ) {
			if ( isset( $index[ $key ] ) && is_scalar( $index[ $key ] ) ) {
				$lines[] = ucfirst( $key ) . ': ' . (string) $index[ $key ];
			}
		}
		$scans = is_array( $index['scans'] ?? null ) ? array_slice( $index['scans'], 0, 8 ) : array();
		foreach ( $scans as $scan ) {
			if ( ! is_array( $scan ) ) {
				continue;
			}
			$lines[] = '- Scan ' . (string) ( $scan['id'] ?? $scan['file'] ?? '' )
				. ' | keyword ' . (string) ( $scan['keyword'] ?? '' )
				. ' | avgRank ' . self::fmt_num( $scan['avgRank'] ?? null )
				. ' | tarp ' . self::fmt_num( $scan['tarp'] ?? null );
		}
		if ( count( $lines ) <= 2 ) {
			$lines[] = 'Local Grid index present but no scan rows listed.';
		}
		return array( 'ok' => true, 'lines' => $lines );
	}

	/**
	 * @param array<string,mixed> $body
	 * @param array<string,mixed> $params
	 * @return array{ok:bool,note?:string,lines?:array<int,string>,rows?:array<int,array<string,mixed>>}
	 */
	public static function tool_seo_repo_semrush( array $body, array $params, string $message ): array {
		$resolved = self::resolve_site( $body, $params, $message );
		if ( empty( $resolved['ok'] ) ) {
			return array( 'ok' => false, 'note' => (string) ( $resolved['note'] ?? 'Site resolve failed.' ) );
		}
		$client = is_array( $resolved['client'] ?? null ) ? $resolved['client'] : null;
		if ( ! is_array( $client ) ) {
			return array( 'ok' => false, 'note' => 'Client not found in neo-pulse-seo-data catalog.' );
		}
		$sem          = is_array( $client['paths']['semrush'] ?? null ) ? $client['paths']['semrush'] : array();
		$organic_path = (string) ( $sem['organic'] ?? ( 'clients/' . (string) ( $client['slug'] ?? '' ) . '/semrush/organic-keywords.jsonl' ) );
		$comp_path    = (string) ( $sem['competitors'] ?? ( 'clients/' . (string) ( $client['slug'] ?? '' ) . '/semrush/competitors.json' ) );

		$keywords = Neo_Pulse_App_Github_Seo_Data::get_jsonl( $organic_path );
		$comps    = Neo_Pulse_App_Github_Seo_Data::get_json( $comp_path );
		if ( count( $keywords ) === 0 && ! is_array( $comps ) ) {
			return array( 'ok' => false, 'note' => 'Semrush archive missing in neo-pulse-seo-data for this client.' );
		}

		$lines = array(
			'Site: ' . self::site_label( $resolved ),
			'Source: neo-pulse-seo-data',
			'Organic keywords rows: ' . count( $keywords ),
		);
		$rows = array();
		foreach ( array_slice( $keywords, 0, self::MAX_ROWS ) as $row ) {
			if ( ! is_array( $row ) ) {
				continue;
			}
			$kw      = (string) ( $row['keyword'] ?? $row['query'] ?? '' );
			$lines[] = '- ' . $kw
				. ' | pos ' . self::fmt_num( $row['position'] ?? $row['pos'] ?? null )
				. ' | volume ' . (int) ( $row['volume'] ?? $row['searchVolume'] ?? 0 )
				. ' | traffic ' . (int) ( $row['traffic'] ?? 0 );
			$rows[] = $row;
		}
		if ( is_array( $comps ) ) {
			$list  = is_array( $comps['competitors'] ?? null ) ? $comps['competitors'] : $comps;
			$count = 0;
			foreach ( $list as $comp ) {
				if ( ! is_array( $comp ) ) {
					continue;
				}
				$lines[] = '- Competitor ' . (string) ( $comp['domain'] ?? $comp['name'] ?? '' )
					. ' | common keywords ' . (int) ( $comp['commonKeywords'] ?? $comp['keywords'] ?? 0 );
				$count++;
				if ( $count >= 10 ) {
					break;
				}
			}
		}
		return array(
			'ok'    => true,
			'lines' => $lines,
			'rows'  => $rows,
		);
	}

	/**
	 * @param array<string,mixed> $body
	 * @param array<string,mixed> $params
	 * @return array{ok:bool,note?:string,lines?:array<int,string>}
	 */
	public static function tool_seo_repo_portfolio( array $body, array $params, string $message ): array {
		unset( $body, $params, $message );
		if ( ! self::is_configured() ) {
			return array( 'ok' => false, 'note' => 'neo-pulse-seo-data GitHub token is not configured.' );
		}
		$summary = Neo_Pulse_App_Github_Seo_Data::get_text( 'portfolio/summary.md' );
		$latest  = Neo_Pulse_App_Github_Seo_Data::get_json( 'portfolio/latest.json' );
		$catalog = Neo_Pulse_App_Github_Seo_Data::catalog();
		$lines   = array( 'Source: neo-pulse-seo-data portfolio' );
		$clients = is_array( $catalog['clients'] ?? null ) ? $catalog['clients'] : array();
		$lines[] = 'Catalog clients: ' . count( $clients );

		if ( is_string( $summary ) && trim( $summary ) !== '' ) {
			foreach ( preg_split( '/\r\n|\r|\n/', trim( $summary ) ) as $line ) {
				$lines[] = (string) $line;
				if ( count( $lines ) >= self::MAX_LINES ) {
					break;
				}
			}
		} elseif ( is_array( $latest ) ) {
			$lines[] = 'portfolio/latest.json keys: ' . implode( ', ', array_keys( $latest ) );
			foreach ( array_slice( $clients, 0, 15 ) as $client ) {
				if ( ! is_array( $client ) ) {
					continue;
				}
				$lines[] = '- ' . (string) ( $client['name'] ?? $client['slug'] ?? '' )
					. ' | ' . (string) ( $client['siteUrl'] ?? $client['domain'] ?? '' );
			}
		} else {
			return array( 'ok' => false, 'note' => 'Portfolio summary missing in neo-pulse-seo-data.' );
		}

		return array( 'ok' => true, 'lines' => $lines );
	}
}
