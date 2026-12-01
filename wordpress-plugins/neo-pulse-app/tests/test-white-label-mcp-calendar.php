<?php
/**
 * CLI tests for White Label calendar resolution, tab routing, monthly rollups,
 * and MCP/REST JSON Schema helpers.
 *
 * Run: php wordpress-plugins/neo-pulse-app/tests/test-white-label-mcp-calendar.php
 */

$failed = 0;

function assert_true( $cond, string $msg ): void {
	global $failed;
	if ( $cond ) {
		echo "PASS  {$msg}\n";
		return;
	}
	$failed++;
	echo "FAIL  {$msg}\n";
}

function assert_eq( $actual, $expected, string $msg ): void {
	assert_true( $actual === $expected, $msg . ' (got ' . var_export( $actual, true ) . ')' );
}

if ( ! defined( 'ABSPATH' ) ) {
	define( 'ABSPATH', sys_get_temp_dir() . '/neo-pulse-wl-mcp-test/' );
}
if ( ! defined( 'DAY_IN_SECONDS' ) ) {
	define( 'DAY_IN_SECONDS', 86400 );
}

require_once dirname( __DIR__ ) . '/includes/organic-dashboard/class-organic-dashboard-white-label-schema.php';

echo "=== White Label MCP calendar / schema ===\n";

// Tab routing
$ai = Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::resolve_tab( 'ai' );
assert_true( ! empty( $ai['ok'] ) && $ai['tab'] === 'ai', 'tab ai resolves' );
assert_eq( $ai['sections'], array( 'promptwatch' ), 'tab ai sections' );

$seo = Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::resolve_tab( 'seo' );
assert_true( ! empty( $seo['ok'] ) && $seo['tab'] === 'seo', 'tab seo resolves' );
assert_eq( $seo['sections'], array( 'ndusLeads', 'ga4', 'gsc' ), 'tab seo sections' );

$all = Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::resolve_tab( null );
assert_true( ! empty( $all['ok'] ) && $all['tab'] === 'all', 'empty tab defaults to all' );
assert_eq( count( $all['sections'] ), 4, 'tab all has four sections' );

$bad_tab = Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::resolve_tab( 'ads' );
assert_true( empty( $bad_tab['ok'] ), 'invalid tab fails' );

// Calendar validation
$bad_preset = Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::resolve_calendar( 'last_99', null, null );
assert_true( empty( $bad_preset['ok'] ), 'invalid preset fails' );

$bad_date = Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::resolve_calendar( null, '2026-02-30', '2026-02-30' );
assert_true( empty( $bad_date['ok'] ), 'invalid calendar date fails' );

$partial = Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::resolve_calendar( null, '2026-11-01', null );
assert_true( empty( $partial['ok'] ), 'startDate without endDate fails' );

$yesterday = Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::yesterday_utc();
$last7     = Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::resolve_calendar( 'last_7', null, null );
assert_true( ! empty( $last7['ok'] ), 'last_7 preset ok' );
assert_eq( $last7['endDate'], $yesterday, 'last_7 ends yesterday UTC' );
assert_eq( $last7['startDate'], Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::add_days_ymd( $yesterday, -6 ), 'last_7 starts 6 days before end' );
assert_true( isset( $last7['comparePeriod']['startDate'], $last7['comparePeriod']['endDate'] ), 'comparePeriod present' );

$custom = Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::resolve_calendar( 'custom', '2026-11-02', '2026-11-30' );
assert_true( ! empty( $custom['ok'] ), 'custom range ok' );
assert_eq( $custom['startDate'], '2026-11-02', 'custom start kept' );
assert_eq( $custom['endDate'], '2026-11-30', 'custom end kept when <= yesterday or clamped' );

$future = Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::resolve_calendar( 'custom', '2026-11-01', '2099-01-31' );
assert_true( ! empty( $future['ok'] ), 'future end clamps rather than fails' );
assert_eq( $future['endDate'], $yesterday, 'future end clamped to yesterday' );

$future_start = Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::resolve_calendar( 'custom', '2099-01-01', '2099-01-31' );
assert_true( empty( $future_start['ok'] ), 'future start after clamp fails when start > end' );

$default = Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::resolve_calendar( null, null, null );
assert_true( ! empty( $default['ok'] ) && $default['preset'] === 'last_7', 'empty args default last_7' );

$last_month = Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::range_for_preset( 'last_month', '2026-12-01' );
assert_eq( $last_month['startDate'], '2026-11-01', 'last_month start' );
assert_eq( $last_month['endDate'], '2026-11-30', 'last_month end' );

$trailing = Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::range_for_preset( 'last_3_months', '2026-12-01' );
assert_eq( $trailing['startDate'], '2026-09-01', 'last_3_months start' );
assert_eq( $trailing['endDate'], '2026-11-30', 'last_3_months end' );

// Covered months + monthly rollups
$months = Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::list_covered_months( '2026-09-01', '2026-11-29' );
assert_eq( count( $months ), 3, 'three covered months' );
assert_eq( $months[0]['key'], '2026-09', 'first month key' );
assert_eq( $months[2]['isPartial'], true, 'Nov partial through 29' );

$single = Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::ga4_monthly_rows(
	'2026-11-01',
	'2026-11-29',
	array( array( 'date' => '2026-11-02', 'sessions' => 10, 'engagedSessions' => 5, 'engagementRate' => 0.5, 'averageSessionDurationSec' => 60 ) )
);
assert_eq( $single, array(), 'single-month GA4 monthly empty' );

$ga4_daily = array(
	array( 'date' => '2026-09-15', 'sessions' => 10, 'engagedSessions' => 4, 'engagementRate' => 0.4, 'averageSessionDurationSec' => 50 ),
	array( 'date' => '2026-10-10', 'sessions' => 20, 'engagedSessions' => 10, 'engagementRate' => 0.5, 'averageSessionDurationSec' => 100 ),
	array( 'date' => '2026-11-05', 'sessions' => 0, 'engagedSessions' => 0, 'engagementRate' => 0, 'averageSessionDurationSec' => 0 ),
);
$ga4_months = Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::ga4_monthly_rows( '2026-09-01', '2026-11-29', $ga4_daily );
assert_eq( count( $ga4_months ), 3, 'GA4 monthly three rows' );
assert_eq( $ga4_months[0]['sessions'], 10, 'GA4 Sep sessions' );
assert_eq( $ga4_months[1]['sessions'], 20, 'GA4 Oct sessions' );
assert_eq( $ga4_months[2]['sessions'], 0, 'GA4 Nov zero sessions safe' );
assert_eq( $ga4_months[2]['engagementRate'], 0.0, 'GA4 zero denom engagementRate' );

$gsc_ts = array(
	array( 'date' => '2026-09-01', 'clicks' => 5, 'impressions' => 100, 'avgPosition' => 4.0 ),
	array( 'date' => '2026-10-01', 'clicks' => 0, 'impressions' => 0, 'avgPosition' => 0 ),
);
$gsc_months = Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::gsc_monthly_rows( '2026-09-01', '2026-10-31', $gsc_ts );
assert_eq( count( $gsc_months ), 2, 'GSC monthly two rows' );
assert_eq( $gsc_months[0]['clicks'], 5, 'GSC Sep clicks' );
assert_eq( $gsc_months[1]['ctr'], 0.0, 'GSC zero impressions ctr' );

// Schema surfaces
$input = Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::tool_input_schema( 'get_client_ai_tab' );
assert_true( isset( $input['properties']['startDate']['format'] ) && $input['properties']['startDate']['format'] === 'date', 'startDate format date' );
assert_true( isset( $input['properties']['preset']['enum'] ), 'preset enum present' );
assert_true( in_array( 'last_30', $input['properties']['preset']['enum'], true ), 'last_30 in preset enum' );

$report_input = Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::tool_input_schema( 'get_client_report' );
assert_true( isset( $report_input['properties']['tab']['enum'] ), 'get_client_report tab enum' );
assert_true( in_array( 'ai', $report_input['properties']['tab']['enum'], true ), 'tab enum includes ai' );
assert_true( in_array( 'seo', $report_input['properties']['tab']['enum'], true ), 'tab enum includes seo' );

$ai_out = Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::tool_output_schema( 'get_client_ai_tab' );
assert_true( isset( $ai_out['properties']['promptwatch'] ), 'AI output has promptwatch' );
assert_true( isset( $ai_out['properties']['calendar'] ), 'AI output has calendar' );

$seo_out = Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::tool_output_schema( 'get_client_seo_tab' );
assert_true( isset( $seo_out['properties']['ndusLeads'], $seo_out['properties']['ga4'], $seo_out['properties']['gsc'] ), 'SEO output has leads+ga4+gsc' );

$doc = Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::full_schema_document();
assert_true( isset( $doc['schemas']['aiTabOutput'], $doc['schemas']['seoTabOutput'], $doc['schemas']['calendarInput'] ), 'full schema document keys' );
assert_eq( $doc['version'], '1.1.0', 'schema version' );

// Calendar metadata block
$meta = Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::calendar_metadata(
	array( 'startDate' => '2026-11-02', 'endDate' => '2026-11-30' ),
	array( 'minDate' => null, 'maxDate' => $yesterday, 'bySource' => array() ),
	'custom',
	array( 'startDate' => '2026-10-04', 'endDate' => '2026-11-01' )
);
assert_eq( $meta['timezone'], 'UTC', 'calendar timezone UTC' );
assert_eq( $meta['minDate'], null, 'empty warehouse minDate null' );
assert_eq( $meta['spansMultipleMonths'], false, 'Nov-only span false when same month' );

$span_meta = Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::calendar_metadata(
	array( 'startDate' => '2026-09-01', 'endDate' => '2026-11-30' ),
	array( 'minDate' => '2025-01-01', 'maxDate' => $yesterday, 'bySource' => array() ),
	'last_90',
	Neo_Pulse_App_Organic_Dashboard_White_Label_Schema::previous_period( '2026-09-01', '2026-11-30' )
);
assert_eq( $span_meta['spansMultipleMonths'], true, 'multi-month spansMultipleMonths' );
assert_eq( count( $span_meta['coveredMonths'] ), 3, 'coveredMonths length' );

echo $failed === 0 ? "\nAll White Label MCP calendar tests passed.\n" : "\n{$failed} test(s) failed.\n";
exit( $failed === 0 ? 0 : 1 );
