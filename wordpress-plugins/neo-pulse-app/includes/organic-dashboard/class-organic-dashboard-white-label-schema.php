<?php
/**
 * White Label calendar resolution, tab routing, monthly rollups, and JSON Schema.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Organic_Dashboard_White_Label_Schema {

	/** @var list<string> */
	public const PRESETS = array(
		'yesterday',
		'last_7',
		'last_28',
		'last_30',
		'last_60',
		'last_90',
		'last_month',
		'last_3_months',
		'last_6_months',
		'last_12_months',
		'this_month',
		'last_week_sun_sat',
		'last_week_mon_sat',
		'custom',
	);

	/** @var list<string> */
	public const TABS = array( 'ai', 'seo', 'spend', 'ppc', 'ranked', 'local-grid', 'tasks', 'archive', 'all' );

	/** @var list<string> */
	public const SECTIONS = array( 'promptwatch', 'ndusLeads', 'ga4', 'gsc', 'gbp', 'spend', 'ppc', 'ranked', 'localGrid' );

	/**
	 * @return list<string>
	 */
	public static function sections_for_tab( string $tab ): array {
		$tab = strtolower( trim( $tab ) );
		if ( $tab === 'ai' ) {
			return array( 'promptwatch' );
		}
		if ( $tab === 'seo' ) {
			return array( 'ndusLeads', 'ga4', 'gsc', 'gbp' );
		}
		if ( $tab === 'spend' ) {
			return array( 'spend' );
		}
		if ( $tab === 'ppc' ) {
			return array( 'ppc' );
		}
		if ( $tab === 'ranked' ) {
			return array( 'ranked' );
		}
		if ( $tab === 'local-grid' ) {
			return array( 'localGrid' );
		}
		if ( $tab === 'tasks' || $tab === 'archive' ) {
			return array();
		}
		return self::SECTIONS;
	}

	/**
	 * @param string|null $tab
	 * @return array{ok:true,tab:string,sections:list<string>}|array{ok:false,error:string}
	 */
	public static function resolve_tab( ?string $tab ): array {
		$raw = is_string( $tab ) ? strtolower( trim( $tab ) ) : '';
		if ( $raw === '' ) {
			return array(
				'ok'       => true,
				'tab'      => 'all',
				'sections' => self::SECTIONS,
			);
		}
		if ( ! in_array( $raw, self::TABS, true ) ) {
			return array(
				'ok'    => false,
				'error' => 'Invalid tab. Use ai, seo, spend, ppc, ranked, local-grid, tasks, archive, or all.',
			);
		}
		return array(
			'ok'       => true,
			'tab'      => $raw,
			'sections' => self::sections_for_tab( $raw ),
		);
	}

	/**
	 * Resolve calendar from preset and/or explicit dates (UTC).
	 *
	 * @return array{ok:true,preset:string,startDate:string,endDate:string,comparePeriod:array{startDate:string,endDate:string}}|array{ok:false,error:string}
	 */
	public static function resolve_calendar( ?string $preset, ?string $start_date, ?string $end_date ): array {
		$preset_raw = is_string( $preset ) ? strtolower( trim( $preset ) ) : '';
		$start_raw  = is_string( $start_date ) ? trim( $start_date ) : '';
		$end_raw    = is_string( $end_date ) ? trim( $end_date ) : '';

		if ( $preset_raw !== '' && ! in_array( $preset_raw, self::PRESETS, true ) ) {
			return array(
				'ok'    => false,
				'error' => 'Invalid preset. Use one of: ' . implode( ', ', self::PRESETS ) . '.',
			);
		}

		if ( $start_raw !== '' && ! self::is_valid_ymd( $start_raw ) ) {
			return array(
				'ok'    => false,
				'error' => 'Invalid startDate. Use YYYY-MM-DD (UTC calendar date).',
			);
		}
		if ( $end_raw !== '' && ! self::is_valid_ymd( $end_raw ) ) {
			return array(
				'ok'    => false,
				'error' => 'Invalid endDate. Use YYYY-MM-DD (UTC calendar date).',
			);
		}

		$yesterday = self::yesterday_utc();
		$use_preset = $preset_raw !== '' && $preset_raw !== 'custom';

		if ( $use_preset ) {
			$range = self::range_for_preset( $preset_raw, $yesterday );
		} elseif ( $start_raw !== '' || $end_raw !== '' ) {
			if ( $start_raw === '' || $end_raw === '' ) {
				return array(
					'ok'    => false,
					'error' => 'Provide both startDate and endDate, or a non-custom preset.',
				);
			}
			$range       = array( 'startDate' => $start_raw, 'endDate' => $end_raw );
			$preset_raw  = $preset_raw !== '' ? $preset_raw : 'custom';
		} else {
			$range      = array(
				'startDate' => self::add_days_ymd( $yesterday, -6 ),
				'endDate'   => $yesterday,
			);
			$preset_raw = 'last_7';
		}

		if ( $range['endDate'] > $yesterday ) {
			$range['endDate'] = $yesterday;
		}
		if ( $range['startDate'] > $range['endDate'] ) {
			return array(
				'ok'    => false,
				'error' => 'startDate must be on or before endDate (after clamping to yesterday UTC).',
			);
		}

		return array(
			'ok'            => true,
			'preset'        => $preset_raw,
			'startDate'     => $range['startDate'],
			'endDate'       => $range['endDate'],
			'comparePeriod' => self::previous_period( $range['startDate'], $range['endDate'] ),
		);
	}

	/**
	 * @param array{startDate:string,endDate:string} $dates
	 * @param array{minDate:?string,maxDate:?string,bySource:array<string,array{minDate:?string,maxDate:?string}>} $bounds
	 * @param string $preset
	 * @param array{startDate:string,endDate:string} $compare
	 * @return array<string,mixed>
	 */
	public static function calendar_metadata( array $dates, array $bounds, string $preset, array $compare ): array {
		$months = self::list_covered_months( $dates['startDate'], $dates['endDate'] );
		return array(
			'preset'              => $preset,
			'startDate'           => $dates['startDate'],
			'endDate'             => $dates['endDate'],
			'comparePeriod'       => $compare,
			'minDate'             => $bounds['minDate'] ?? null,
			'maxDate'             => $bounds['maxDate'] ?? self::yesterday_utc(),
			'bySource'            => $bounds['bySource'] ?? new stdClass(),
			'spansMultipleMonths' => count( $months ) > 1,
			'coveredMonths'       => $months,
			'timezone'            => 'UTC',
		);
	}

	/**
	 * @param array<int,array{date:string,sessions:int,engagedSessions:int,engagementRate:float,averageSessionDurationSec:float|int}> $daily
	 * @return list<array<string,mixed>>
	 */
	public static function ga4_monthly_rows( string $start, string $end, array $daily ): array {
		$months = self::list_covered_months( $start, $end );
		if ( count( $months ) <= 1 ) {
			return array();
		}
		$by = array();
		foreach ( $months as $m ) {
			$by[ $m['key'] ] = array( 'sessions' => 0, 'engaged' => 0, 'rateW' => 0.0, 'durW' => 0.0 );
		}
		foreach ( $daily as $point ) {
			$key = self::month_key( (string) ( $point['date'] ?? '' ) );
			if ( $key === null || ! isset( $by[ $key ] ) ) {
				continue;
			}
			$s = (int) ( $point['sessions'] ?? 0 );
			$by[ $key ]['sessions'] += $s;
			$by[ $key ]['engaged']  += (int) ( $point['engagedSessions'] ?? 0 );
			$by[ $key ]['rateW']    += (float) ( $point['engagementRate'] ?? 0 ) * $s;
			$by[ $key ]['durW']     += (float) ( $point['averageSessionDurationSec'] ?? 0 ) * $s;
		}
		$out = array();
		foreach ( $months as $m ) {
			$acc = $by[ $m['key'] ];
			$den = max( 0, $acc['sessions'] );
			$out[] = array_merge(
				$m,
				array(
					'sessions'                  => $acc['sessions'],
					'engagedSessions'           => $acc['engaged'],
					'engagementRate'            => $den > 0 ? $acc['rateW'] / $den : 0.0,
					'averageSessionDurationSec' => $den > 0 ? (int) round( $acc['durW'] / $den ) : 0,
				)
			);
		}
		return $out;
	}

	/**
	 * @param array<int,array{date:string,clicks:int,impressions:int,avgPosition:float}> $timeseries
	 * @return list<array<string,mixed>>
	 */
	public static function gsc_monthly_rows( string $start, string $end, array $timeseries ): array {
		$months = self::list_covered_months( $start, $end );
		if ( count( $months ) <= 1 ) {
			return array();
		}
		$by = array();
		foreach ( $months as $m ) {
			$by[ $m['key'] ] = array( 'clicks' => 0, 'impressions' => 0, 'posW' => 0.0 );
		}
		foreach ( $timeseries as $point ) {
			$key = self::month_key( (string) ( $point['date'] ?? '' ) );
			if ( $key === null || ! isset( $by[ $key ] ) ) {
				continue;
			}
			$clicks = (int) ( $point['clicks'] ?? 0 );
			$impr   = (int) ( $point['impressions'] ?? 0 );
			$by[ $key ]['clicks']      += $clicks;
			$by[ $key ]['impressions'] += $impr;
			$by[ $key ]['posW']        += (float) ( $point['avgPosition'] ?? 0 ) * $impr;
		}
		$out = array();
		foreach ( $months as $m ) {
			$acc  = $by[ $m['key'] ];
			$impr = max( 0, $acc['impressions'] );
			$out[] = array_merge(
				$m,
				array(
					'clicks'      => $acc['clicks'],
					'impressions' => $acc['impressions'],
					'ctr'         => $impr > 0 ? $acc['clicks'] / $impr : 0.0,
					'avgPosition' => $impr > 0 ? $acc['posW'] / $impr : 0.0,
				)
			);
		}
		return $out;
	}

	/** @return array{type:string,properties:array<string,mixed>,additionalProperties:bool} */
	public static function client_props_schema(): array {
		return array(
			'type'                 => 'object',
			'additionalProperties' => false,
			'properties'           => array(
				'clientSlug' => array(
					'type'        => 'string',
					'description' => 'Client slug (e.g. blind-magic, blinds-west).',
				),
				'siteId'     => array(
					'type'        => 'string',
					'description' => 'Integrations site UUID (optional alternative to clientSlug).',
				),
				'domain'     => array(
					'type'        => 'string',
					'description' => 'Site domain host (optional alternative to clientSlug).',
				),
				'startDate'  => self::date_prop( 'Inclusive start date YYYY-MM-DD (UTC).' ),
				'endDate'    => self::date_prop( 'Inclusive end date YYYY-MM-DD (UTC). Clamped to yesterday UTC.' ),
				'preset'     => array(
					'type'        => 'string',
					'enum'        => self::PRESETS,
					'description' => 'Calendar preset. When set (not custom), overrides startDate/endDate.',
				),
			),
		);
	}

	/** @return array<string,mixed> */
	public static function date_prop( string $description ): array {
		return array(
			'type'        => 'string',
			'format'      => 'date',
			'pattern'     => '^\\d{4}-\\d{2}-\\d{2}$',
			'description' => $description,
		);
	}

	/** @return array<string,mixed> */
	public static function tool_input_schema( string $tool ): array {
		$base = self::client_props_schema();
		if ( $tool === 'list_accounts' ) {
			return array(
				'type'                 => 'object',
				'additionalProperties' => false,
				'properties'           => array(
					'startDate'      => $base['properties']['startDate'],
					'endDate'        => $base['properties']['endDate'],
					'preset'         => $base['properties']['preset'],
					'includeMetrics' => array(
						'type'        => 'boolean',
						'description' => 'When false, return directory only (fast). Default true.',
					),
				),
			);
		}
		if ( $tool === 'get_client_report' ) {
			$base['properties']['tab'] = array(
				'type'        => 'string',
				'enum'        => self::TABS,
				'description' => 'Report tab: ai (PromptWatch), seo (leads+GA4+GSC), spend (OpenRouter), ppc (Google Ads), ranked (Semrush organic positions), local-grid (latest Local Grid scan), or all.',
			);
			$base['properties']['sections'] = array(
				'type'        => 'array',
				'items'       => array(
					'type' => 'string',
					'enum' => self::SECTIONS,
				),
				'description' => 'Optional subset: promptwatch, ndusLeads, ga4, gsc, spend. Ignored when tab is set.',
			);
			return $base;
		}
		if ( $tool === 'get_report_schema' ) {
			return array(
				'type'                 => 'object',
				'additionalProperties' => false,
				'properties'           => new stdClass(),
			);
		}
		return $base;
	}

	/** @return array<string,mixed> */
	public static function tool_output_schema( string $tool ): array {
		$common = array(
			'ok'        => array( 'type' => 'boolean' ),
			'period'    => self::period_schema(),
			'calendar'  => self::calendar_schema(),
			'fetchedAt' => array( 'type' => 'string', 'format' => 'date-time' ),
			'error'     => array( 'type' => 'string' ),
		);
		if ( $tool === 'list_accounts' ) {
			return array(
				'type'                 => 'object',
				'additionalProperties' => true,
				'required'             => array( 'ok' ),
				'properties'           => array_merge(
					$common,
					array(
						'summary'  => array( 'type' => 'object' ),
						'accounts' => array( 'type' => 'array', 'items' => array( 'type' => 'object' ) ),
					)
				),
			);
		}
		if ( $tool === 'get_report_schema' ) {
			return array(
				'type'                 => 'object',
				'additionalProperties' => true,
				'required'             => array( 'ok', 'schemas' ),
				'properties'           => array(
					'ok'      => array( 'type' => 'boolean' ),
					'schemas' => array( 'type' => 'object' ),
					'error'   => array( 'type' => 'string' ),
				),
			);
		}
		$props = array_merge(
			$common,
			array(
				'tab'  => array( 'type' => 'string', 'enum' => self::TABS ),
				'site' => array( 'type' => 'object' ),
			)
		);
		if ( $tool === 'get_client_ai_tab' || $tool === 'get_client_ai_visibility' ) {
			$props['promptwatch'] = array( 'type' => 'object' );
			$props['sources']     = array( 'type' => 'object' );
		} elseif ( $tool === 'get_client_seo_tab' ) {
			$props['ndusLeads'] = array( 'type' => 'object' );
			$props['ga4']       = array( 'type' => 'object' );
			$props['gsc']       = array( 'type' => 'object' );
			$props['sources']   = array( 'type' => 'object' );
		} elseif ( $tool === 'get_client_spend_tab' ) {
			$props['spend']   = array( 'type' => 'object' );
			$props['sources'] = array( 'type' => 'object' );
		} elseif ( $tool === 'get_client_leads' ) {
			$props['ndusLeads'] = array( 'type' => 'object' );
			$props['sources']   = array( 'type' => 'object' );
		} elseif ( $tool === 'get_client_ga4_organic' ) {
			$props['ga4']     = array( 'type' => 'object' );
			$props['sources'] = array( 'type' => 'object' );
		} elseif ( $tool === 'get_client_gsc' ) {
			$props['gsc']     = array( 'type' => 'object' );
			$props['sources'] = array( 'type' => 'object' );
		} else {
			$props['promptwatch'] = array( 'type' => 'object' );
			$props['ndusLeads']   = array( 'type' => 'object' );
			$props['ga4']         = array( 'type' => 'object' );
			$props['gsc']         = array( 'type' => 'object' );
			$props['spend']       = array( 'type' => 'object' );
			$props['ppc']         = array( 'type' => 'object' );
			$props['ranked']      = array( 'type' => 'object' );
			$props['localGrid']   = array( 'type' => 'object' );
			$props['sources']     = array( 'type' => 'object' );
		}
		return array(
			'type'                 => 'object',
			'additionalProperties' => true,
			'required'             => array( 'ok' ),
			'properties'           => $props,
		);
	}

	/** @return array<string,mixed> */
	public static function full_schema_document(): array {
		return array(
			'$schema' => 'https://json-schema.org/draft/2020-12/schema',
			'title'   => 'Neo Pulse White Label Report Schemas',
			'version' => '1.1.0',
			'schemas' => array(
				'calendarInput'      => self::tool_input_schema( 'get_client_ai_tab' ),
				'aiTabOutput'        => self::tool_output_schema( 'get_client_ai_tab' ),
				'seoTabOutput'       => self::tool_output_schema( 'get_client_seo_tab' ),
				'clientReportOutput' => self::tool_output_schema( 'get_client_report' ),
				'accountsOutput'     => self::tool_output_schema( 'list_accounts' ),
				'presets'            => self::PRESETS,
				'tabs'               => self::TABS,
				'sections'           => self::SECTIONS,
			),
		);
	}

	public static function is_valid_ymd( string $ymd ): bool {
		if ( ! preg_match( '/^\d{4}-\d{2}-\d{2}$/', $ymd ) ) {
			return false;
		}
		$y = (int) substr( $ymd, 0, 4 );
		$m = (int) substr( $ymd, 5, 2 );
		$d = (int) substr( $ymd, 8, 2 );
		return checkdate( $m, $d, $y );
	}

	public static function yesterday_utc(): string {
		return gmdate( 'Y-m-d', time() - DAY_IN_SECONDS );
	}

	/**
	 * @return array{startDate:string,endDate:string}
	 */
	public static function range_for_preset( string $preset, string $reference_ymd ): array {
		$ref = $reference_ymd;
		switch ( $preset ) {
			case 'yesterday':
				return array( 'startDate' => $ref, 'endDate' => $ref );
			case 'last_7':
				return array( 'startDate' => self::add_days_ymd( $ref, -6 ), 'endDate' => $ref );
			case 'last_28':
				return array( 'startDate' => self::add_days_ymd( $ref, -27 ), 'endDate' => $ref );
			case 'last_30':
				return array( 'startDate' => self::add_days_ymd( $ref, -29 ), 'endDate' => $ref );
			case 'last_60':
				return array( 'startDate' => self::add_days_ymd( $ref, -59 ), 'endDate' => $ref );
			case 'last_90':
				return array( 'startDate' => self::add_days_ymd( $ref, -89 ), 'endDate' => $ref );
			case 'last_month':
				$y = (int) substr( $ref, 0, 4 );
				$m = (int) substr( $ref, 5, 2 );
				$prev_m = $m === 1 ? 12 : $m - 1;
				$prev_y = $m === 1 ? $y - 1 : $y;
				$start  = sprintf( '%04d-%02d-01', $prev_y, $prev_m );
				$end    = sprintf( '%04d-%02d-%02d', $prev_y, $prev_m, (int) gmdate( 't', strtotime( $start . ' UTC' ) ) );
				return array( 'startDate' => $start, 'endDate' => $end );
			case 'last_3_months':
				return self::trailing_full_months( 3, $ref );
			case 'last_6_months':
				return self::trailing_full_months( 6, $ref );
			case 'last_12_months':
				return self::trailing_full_months( 12, $ref );
			case 'this_month':
				$start = substr( $ref, 0, 7 ) . '-01';
				return array( 'startDate' => $start, 'endDate' => $ref );
			case 'last_week_sun_sat':
				$dow      = (int) gmdate( 'w', strtotime( $ref . ' UTC' ) );
				$this_sun = self::add_days_ymd( $ref, -$dow );
				$last_sun = self::add_days_ymd( $this_sun, -7 );
				$last_sat = self::add_days_ymd( $this_sun, -1 );
				return array( 'startDate' => $last_sun, 'endDate' => $last_sat );
			case 'last_week_mon_sat':
				$dow      = (int) gmdate( 'w', strtotime( $ref . ' UTC' ) );
				$diff     = $dow === 0 ? -6 : 1 - $dow;
				$this_mon = self::add_days_ymd( $ref, $diff );
				$last_mon = self::add_days_ymd( $this_mon, -7 );
				$last_sun = self::add_days_ymd( $this_mon, -1 );
				return array( 'startDate' => $last_mon, 'endDate' => $last_sun );
			default:
				return array( 'startDate' => self::add_days_ymd( $ref, -6 ), 'endDate' => $ref );
		}
	}

	/**
	 * @return array{startDate:string,endDate:string}
	 */
	private static function trailing_full_months( int $month_count, string $ref ): array {
		$y = (int) substr( $ref, 0, 4 );
		$m = (int) substr( $ref, 5, 2 );
		// Last day of previous calendar month relative to ref month.
		$end_ts   = strtotime( sprintf( '%04d-%02d-01 UTC', $y, $m ) ) - DAY_IN_SECONDS;
		$end      = gmdate( 'Y-m-d', $end_ts );
		$end_y    = (int) gmdate( 'Y', $end_ts );
		$end_m    = (int) gmdate( 'n', $end_ts );
		$start_m  = $end_m - ( $month_count - 1 );
		$start_y  = $end_y;
		while ( $start_m < 1 ) {
			$start_m += 12;
			$start_y--;
		}
		$start = sprintf( '%04d-%02d-01', $start_y, $start_m );
		return array( 'startDate' => $start, 'endDate' => $end );
	}

	/**
	 * @return array{startDate:string,endDate:string}
	 */
	public static function previous_period( string $start, string $end ): array {
		$s    = strtotime( $start . ' UTC' );
		$e    = strtotime( $end . ' UTC' );
		$days = (int) floor( ( $e - $s ) / DAY_IN_SECONDS ) + 1;
		return array(
			'startDate' => gmdate( 'Y-m-d', $s - ( $days * DAY_IN_SECONDS ) ),
			'endDate'   => gmdate( 'Y-m-d', $s - DAY_IN_SECONDS ),
		);
	}

	public static function add_days_ymd( string $ymd, int $days ): string {
		return gmdate( 'Y-m-d', strtotime( $ymd . ' UTC' ) + ( $days * DAY_IN_SECONDS ) );
	}

	/**
	 * @return list<array{key:string,year:int,monthIndex:int,label:string,monthStart:string,monthEnd:string,coveredStart:string,coveredEnd:string,coveredDays:int,totalDays:int,isPartial:bool,completionPct:int}>
	 */
	public static function list_covered_months( string $start, string $end ): array {
		if ( ! self::is_valid_ymd( $start ) || ! self::is_valid_ymd( $end ) || $start > $end ) {
			return array();
		}
		$labels = array( 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec' );
		$out    = array();
		$y      = (int) substr( $start, 0, 4 );
		$m      = (int) substr( $start, 5, 2 );
		$end_y  = (int) substr( $end, 0, 4 );
		$end_m  = (int) substr( $end, 5, 2 );
		while ( $y < $end_y || ( $y === $end_y && $m <= $end_m ) ) {
			$total       = (int) gmdate( 't', strtotime( sprintf( '%04d-%02d-01 UTC', $y, $m ) ) );
			$month_start = sprintf( '%04d-%02d-01', $y, $m );
			$month_end   = sprintf( '%04d-%02d-%02d', $y, $m, $total );
			$covered_s   = $start > $month_start ? $start : $month_start;
			$covered_e   = $end < $month_end ? $end : $month_end;
			$covered     = (int) floor( ( strtotime( $covered_e . ' UTC' ) - strtotime( $covered_s . ' UTC' ) ) / DAY_IN_SECONDS ) + 1;
			$partial     = $covered < $total;
			$out[]       = array(
				'key'           => sprintf( '%04d-%02d', $y, $m ),
				'year'          => $y,
				'monthIndex'    => $m - 1,
				'label'         => $labels[ $m - 1 ] . ' ' . $y,
				'monthStart'    => $month_start,
				'monthEnd'      => $month_end,
				'coveredStart'  => $covered_s,
				'coveredEnd'    => $covered_e,
				'coveredDays'   => $covered,
				'totalDays'     => $total,
				'isPartial'     => $partial,
				'completionPct' => $total > 0 ? (int) round( ( $covered / $total ) * 100 ) : 0,
			);
			$m++;
			if ( $m > 12 ) {
				$m = 1;
				$y++;
			}
		}
		return $out;
	}

	private static function month_key( string $ymd ): ?string {
		if ( ! self::is_valid_ymd( $ymd ) ) {
			return null;
		}
		return substr( $ymd, 0, 7 );
	}

	/** @return array<string,mixed> */
	private static function period_schema(): array {
		return array(
			'type'       => 'object',
			'properties' => array(
				'startDate' => self::date_prop( 'Resolved inclusive start.' ),
				'endDate'   => self::date_prop( 'Resolved inclusive end.' ),
			),
		);
	}

	/** @return array<string,mixed> */
	private static function calendar_schema(): array {
		return array(
			'type'       => 'object',
			'properties' => array(
				'preset'              => array( 'type' => 'string', 'enum' => self::PRESETS ),
				'startDate'           => self::date_prop( 'Resolved inclusive start.' ),
				'endDate'             => self::date_prop( 'Resolved inclusive end.' ),
				'comparePeriod'       => self::period_schema(),
				'minDate'             => array( 'type' => array( 'string', 'null' ), 'format' => 'date' ),
				'maxDate'             => array( 'type' => array( 'string', 'null' ), 'format' => 'date' ),
				'bySource'            => array( 'type' => 'object' ),
				'spansMultipleMonths' => array( 'type' => 'boolean' ),
				'coveredMonths'       => array( 'type' => 'array', 'items' => array( 'type' => 'object' ) ),
				'timezone'            => array( 'type' => 'string', 'const' => 'UTC' ),
			),
		);
	}
}
