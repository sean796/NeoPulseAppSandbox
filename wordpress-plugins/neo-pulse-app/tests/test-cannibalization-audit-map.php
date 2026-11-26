<?php
/**
 * Cannibalization map: collapse chains to one keeper.
 *
 * Run: php wordpress-plugins/neo-pulse-app/tests/test-cannibalization-audit-map.php
 *
 * @package Neo_Pulse_App
 */

$plugin_dir = dirname( __DIR__ );

if ( ! defined( 'ABSPATH' ) ) {
	define( 'ABSPATH', sys_get_temp_dir() . '/neo-pulse-cannibalization-audit-map/' );
}
if ( ! is_dir( ABSPATH ) ) {
	mkdir( ABSPATH, 0777, true );
}
if ( ! function_exists( 'wp_parse_url' ) ) {
	function wp_parse_url( $url, $component = -1 ) {
		return parse_url( $url, $component );
	}
}
if ( ! function_exists( 'untrailingslashit' ) ) {
	function untrailingslashit( $value ) {
		return rtrim( (string) $value, '/\\' );
	}
}

require_once $plugin_dir . '/includes/cannibalization-audit/class-cannibalization-audit-pipeline.php';

function assert_true( $cond, string $message ): void {
	if ( ! $cond ) {
		fwrite( STDERR, "FAIL: {$message}\n" );
		exit( 1 );
	}
	fwrite( STDOUT, "OK: {$message}\n" );
}

$by_url = array(
	'https://blindmagic.com/blog/roman-shades'      => array( 'url' => 'https://blindmagic.com/blog/roman-shades/' ),
	'https://blindmagic.com/blog/roman-shades-cost' => array( 'url' => 'https://blindmagic.com/blog/roman-shades-cost/' ),
	'https://blindmagic.com/blog/roman-shade'       => array( 'url' => 'https://blindmagic.com/blog/roman-shade/' ),
);

$chain = new ReflectionMethod( 'Neo_Pulse_App_Cannibalization_Audit_Pipeline', 'point_at_keepers' );
$chain->setAccessible( true );
$collapsed = $chain->invoke(
	null,
	array(
		'https://blindmagic.com/blog/roman-shades-cost' => array(
			'from' => 'https://blindmagic.com/blog/roman-shades-cost/',
			'to'   => 'https://blindmagic.com/blog/roman-shades/',
		),
		'https://blindmagic.com/blog/roman-shades'      => array(
			'from' => 'https://blindmagic.com/blog/roman-shades/',
			'to'   => 'https://blindmagic.com/blog/roman-shade/',
		),
	),
	$by_url
);

assert_true(
	( $collapsed['https://blindmagic.com/blog/roman-shades-cost']['to'] ?? '' ) === 'https://blindmagic.com/blog/roman-shade/',
	'a chain collapses onto the final keeper'
);
assert_true(
	( $collapsed['https://blindmagic.com/blog/roman-shades']['to'] ?? '' ) === 'https://blindmagic.com/blog/roman-shade/',
	'the middle URL also points at the final keeper'
);

$inventory = array(
	'blog/low/'  => array( 'url' => 'https://youjunkit.ca/blog/high-wait-low/', 'clicks' => 2 ),
	'blog/mid/'  => array( 'url' => 'https://youjunkit.ca/blog/mid/', 'clicks' => 5 ),
	'blog/high/' => array( 'url' => 'https://youjunkit.ca/blog/high/', 'clicks' => 20 ),
);
$inventory['blog/low/']['url'] = 'https://youjunkit.ca/blog/low/';

$interpret = new ReflectionMethod( 'Neo_Pulse_App_Cannibalization_Audit_Pipeline', 'interpret_redirect_reply' );
$interpret->setAccessible( true );

$prose = "Write the Pulse Redirect sheet for these blog posts. choose keeper = highest clicks. One keeper per similar intent.";
assert_true( $interpret->invoke( null, $prose, $inventory ) === null, 'prose is not a redirect map' );

$mixed = "Thinking about groups.\n"
	. '{"redirects":['
	. '{"source":"/blog/low/","destination":"https://youjunkit.ca/blog/high/"},'
	. '{"source":"/blog/high/","destination":"https://youjunkit.ca/blog/high/"},'
	. '{"source":"/blog/mid/","destination":"https://youjunkit.ca/blog/low/"},'
	. '{"source":"/blog/missing/","destination":"https://youjunkit.ca/blog/high/"}'
	. ']}';
$csv = (string) $interpret->invoke( null, $mixed, $inventory );
assert_true( strpos( $csv, '/blog/low/' ) !== false, 'lower-click source is kept' );
assert_true( strpos( $csv, 'https://youjunkit.ca/blog/high/' ) !== false, 'destination is the inventory keeper URL' );
assert_true( substr_count( $csv, "\n" ) === 2, 'self, uphill, and unknown rows are dropped' );

$chain_raw = '{"redirects":['
	. '{"source":"/blog/low/","destination":"https://youjunkit.ca/blog/mid/"},'
	. '{"source":"/blog/mid/","destination":"https://youjunkit.ca/blog/high/"}'
	. ']}';
$chained = (string) $interpret->invoke( null, $chain_raw, $inventory );
assert_true( strpos( $chained, 'https://youjunkit.ca/blog/mid/' ) === false, 'a chain does not keep the middle URL as a destination' );
assert_true( substr_count( $chained, 'https://youjunkit.ca/blog/high/' ) === 2, 'both sources point at the final keeper' );

require_once $plugin_dir . '/includes/cannibalization-audit/class-cannibalization-audit-mail.php';
$rows_of = new ReflectionMethod( 'Neo_Pulse_App_Cannibalization_Audit_Mail', 'answer_rows' );
$rows_of->setAccessible( true );
$dumped = $rows_of->invoke( null, $prose . "\nStill deciding whether recycling and waste sorting match." );
assert_true( count( $dumped ) === 1 && ( $dumped[0][0] ?? '' ) === 'id', 'model commentary is not written as sheet rows' );

fwrite( STDOUT, "All cannibalization map checks passed.\n" );
