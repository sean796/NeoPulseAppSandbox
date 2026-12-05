<?php
/**
 * GSC reporting read-only tools for Pulse Assist, backed by neo-pulse-seo-data.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Platform_Data_Gsc_Reporting_Tools {

	/** @param array<string,mixed> $body @param array<string,mixed> $params @return array{ok:bool,note?:string,lines?:array<int,string>} */
	public static function tool_gsc_reporting_status( array $body, array $params, string $message ): array {
		return Neo_Pulse_App_Platform_Data_Gsc_Tools::tool_gsc_status( $body, $params, $message );
	}

	/** @param array<string,mixed> $body @param array<string,mixed> $params @return array{ok:bool,note?:string,lines?:array<int,string>} */
	public static function tool_gsc_reporting_compare_summary( array $body, array $params, string $message ): array {
		$resolved = Neo_Pulse_App_Platform_Data_Seo_Repo_Tools::resolve_site( $body, $params, $message );
		if ( empty( $resolved['ok'] ) ) {
			return array( 'ok' => false, 'note' => (string) ( $resolved['note'] ?? 'No site for GSC reporting compare summary.' ) );
		}

		$preset = sanitize_key( (string) ( $params['comparePreset'] ?? 'mom' ) );
		$preset = $preset === 'yoy' ? 'yoy' : 'mom';
		$ranges = $preset === 'yoy' ? self::yoy_ranges() : self::mom_ranges();

		$primary_result = Neo_Pulse_App_White_Label_Store::gsc_payload(
			(string) $resolved['siteId'],
			$ranges['primary']['startDate'],
			$ranges['primary']['endDate']
		);
		$compare_result = Neo_Pulse_App_White_Label_Store::gsc_payload(
			(string) $resolved['siteId'],
			$ranges['compare']['startDate'],
			$ranges['compare']['endDate']
		);

		if ( ( $primary_result['status'] ?? '' ) !== 'ok' ) {
			$payload = is_array( $primary_result['payload'] ?? null ) ? $primary_result['payload'] : array();
			return array(
				'ok'   => false,
				'note' => (string) ( $payload['error'] ?? 'GSC reporting compare unavailable in neo-pulse-seo-data.' ),
			);
		}

		$primary = self::totals_from_payload( is_array( $primary_result['payload'] ?? null ) ? $primary_result['payload'] : array() );
		$compare = ( ( $compare_result['status'] ?? '' ) === 'ok' )
			? self::totals_from_payload( is_array( $compare_result['payload'] ?? null ) ? $compare_result['payload'] : array() )
			: array(
				'clicks'      => 0,
				'impressions' => 0,
				'ctr'         => 0.0,
				'position'    => 0.0,
				'queryCount'  => 0,
			);

		$lines = array(
			'Source: neo-pulse-seo-data',
			'Compare preset: ' . strtoupper( $preset ),
			'Period A: ' . $ranges['primary']['startDate'] . ' to ' . $ranges['primary']['endDate'],
			'Period B: ' . $ranges['compare']['startDate'] . ' to ' . $ranges['compare']['endDate'],
			self::format_totals_line( 'Period A', $primary ),
			self::format_totals_line( 'Period B', $compare ),
			self::format_delta_line( 'Clicks', (float) $primary['clicks'], (float) $compare['clicks'] ),
			self::format_delta_line( 'Impressions', (float) $primary['impressions'], (float) $compare['impressions'] ),
			self::format_delta_line( 'Search queries', (float) $primary['queryCount'], (float) $compare['queryCount'] ),
			self::format_delta_line( 'CTR', (float) $primary['ctr'], (float) $compare['ctr'], true ),
			self::format_delta_line( 'Avg position', (float) $primary['position'], (float) $compare['position'], false, true ),
		);

		$pattern = self::classify_compare_pattern(
			(int) $primary['clicks'],
			(int) $compare['clicks'],
			(int) $primary['impressions'],
			(int) $compare['impressions'],
			(int) $primary['queryCount'],
			(int) $compare['queryCount'],
			(float) $primary['ctr'],
			(float) $compare['ctr'],
			(float) $primary['position'],
			(float) $compare['position']
		);
		$lines[] = 'Interpretation: ' . $pattern['interpretation'];
		if ( $pattern['forbidden'] !== '' ) {
			$lines[] = 'Do not: ' . $pattern['forbidden'];
		}

		return array(
			'ok'    => true,
			'lines' => $lines,
		);
	}

	/**
	 * @param array<string,mixed> $payload
	 * @return array{clicks:int,impressions:int,ctr:float,position:float,queryCount:int}
	 */
	private static function totals_from_payload( array $payload ): array {
		$stats   = is_array( $payload['stats'] ?? null ) ? $payload['stats'] : array();
		$cur     = is_array( $stats['currentPeriod'] ?? null ) ? $stats['currentPeriod'] : array();
		$queries = is_array( $stats['topKeywords'] ?? null ) ? $stats['topKeywords'] : array();
		return array(
			'clicks'      => (int) ( $cur['clicks'] ?? 0 ),
			'impressions' => (int) ( $cur['impressions'] ?? 0 ),
			'ctr'         => (float) ( $cur['ctr'] ?? 0 ),
			'position'    => (float) ( $cur['avgPosition'] ?? $cur['position'] ?? 0 ),
			'queryCount'  => count( $queries ),
		);
	}

	/** @return array{primary:array{startDate:string,endDate:string},compare:array{startDate:string,endDate:string}} */
	private static function mom_ranges(): array {
		$now       = new DateTimeImmutable( 'now', new DateTimeZone( 'UTC' ) );
		$cur_start = $now->modify( 'first day of last month' );
		$cur_end   = $now->modify( 'last day of last month' );
		$cmp_start = $cur_start->modify( 'first day of previous month' );
		$cmp_end   = $cur_start->modify( 'last day of previous month' );

		return array(
			'primary' => array(
				'startDate' => $cur_start->format( 'Y-m-d' ),
				'endDate'   => $cur_end->format( 'Y-m-d' ),
			),
			'compare' => array(
				'startDate' => $cmp_start->format( 'Y-m-d' ),
				'endDate'   => $cmp_end->format( 'Y-m-d' ),
			),
		);
	}

	/** @return array{primary:array{startDate:string,endDate:string},compare:array{startDate:string,endDate:string}} */
	private static function yoy_ranges(): array {
		$mom           = self::mom_ranges();
		$primary_start = new DateTimeImmutable( $mom['primary']['startDate'], new DateTimeZone( 'UTC' ) );
		$primary_end   = new DateTimeImmutable( $mom['primary']['endDate'], new DateTimeZone( 'UTC' ) );
		$cmp_start     = $primary_start->modify( '-1 year' );
		$cmp_end       = $primary_end->modify( '-1 year' );

		return array(
			'primary' => $mom['primary'],
			'compare' => array(
				'startDate' => $cmp_start->format( 'Y-m-d' ),
				'endDate'   => $cmp_end->format( 'Y-m-d' ),
			),
		);
	}

	/** @param array<string,mixed> $totals */
	private static function format_totals_line( string $label, array $totals ): string {
		return sprintf(
			'%s: %d clicks, %d impressions, CTR %.2f%%, avg position %.1f',
			$label,
			(int) ( $totals['clicks'] ?? 0 ),
			(int) ( $totals['impressions'] ?? 0 ),
			(float) ( $totals['ctr'] ?? 0 ) * 100,
			(float) ( $totals['position'] ?? 0 )
		);
	}

	private static function format_delta_line(
		string $metric,
		float $current,
		float $previous,
		bool $is_rate = false,
		bool $position = false
	): string {
		if ( $previous == 0.0 ) {
			return $metric . ' change: n/a (prior period was zero)';
		}
		$delta = $current - $previous;
		$pct   = ( $delta / $previous ) * 100;
		if ( $is_rate ) {
			return sprintf( '%s change: %+.2f pts (%+.1f%% vs prior period)', $metric, $delta * 100, $pct );
		}
		if ( $position ) {
			return sprintf( '%s change: %+.1f (%+.1f%% vs prior period; lower is better)', $metric, $delta, $pct );
		}
		return sprintf( '%s change: %+.0f (%+.1f%% vs prior period)', $metric, $delta, $pct );
	}

	/**
	 * @return array{pattern:string,interpretation:string,forbidden:string}
	 */
	private static function classify_compare_pattern(
		int $cur_clicks,
		int $pri_clicks,
		int $cur_imp,
		int $pri_imp,
		int $cur_queries,
		int $pri_queries,
		float $cur_ctr,
		float $pri_ctr,
		float $cur_pos,
		float $pri_pos
	): array {
		$queries_up = $pri_queries > 0 && $cur_queries > $pri_queries;
		$imp_up     = $pri_imp > 0 && $cur_imp > $pri_imp;
		$imp_down   = $pri_imp > 0 && $cur_imp < $pri_imp;
		$pos_worse  = $cur_pos > $pri_pos;
		$clk_down   = $pri_clicks > 0 && $cur_clicks < $pri_clicks;
		$ctr_down   = $pri_ctr > 0 && $cur_ctr < $pri_ctr;

		if ( $queries_up && $imp_up && $pos_worse ) {
			return array(
				'pattern'        => 'query_footprint_expansion',
				'interpretation' => 'Query footprint expanded; site-wide average position diluted by new or long-tail terms.',
				'forbidden'      => 'Do not describe this as overall search visibility decline.',
			);
		}
		if ( $imp_down && $pos_worse ) {
			return array(
				'pattern'        => 'visibility_contraction',
				'interpretation' => 'Search visibility contracted; fewer impressions with worsening average position.',
				'forbidden'      => '',
			);
		}
		if ( $imp_up && $clk_down && $ctr_down ) {
			return array(
				'pattern'        => 'ctr_dilution',
				'interpretation' => 'Impressions rose but clicks and CTR softened; visibility expanded without click efficiency.',
				'forbidden'      => '',
			);
		}
		return array(
			'pattern'        => 'mixed_or_flat',
			'interpretation' => 'Mixed period signals; qualify claims and avoid a single visibility headline from position alone.',
			'forbidden'      => '',
		);
	}
}
