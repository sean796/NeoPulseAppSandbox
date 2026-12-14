<?php
/**
 * Highlight work HTML parse fixtures.
 *
 * Run: php wordpress-plugins/neo-pulse-app/tests/test-highlight-work-parse.php
 *
 * @package Neo_Pulse_App
 */

if ( ! defined( 'ABSPATH' ) ) {
	define( 'ABSPATH', sys_get_temp_dir() . '/neo-pulse-highlight-work-test/' );
}

if ( ! function_exists( 'wp_parse_url' ) ) {
	/**
	 * @param string $url
	 * @param int    $component
	 * @return mixed
	 */
	function wp_parse_url( $url, $component = -1 ) {
		return parse_url( $url, $component );
	}
}

require_once dirname( __DIR__ ) . '/includes/seo-outcomes/class-seo-outcomes-highlight-work.php';

$failed = 0;

/**
 * @param bool   $ok
 * @param string $label
 */
function neo_pulse_highlight_assert( $ok, $label ) {
	global $failed;
	if ( $ok ) {
		echo "ok  {$label}\n";
		return;
	}
	$failed++;
	echo "FAIL {$label}\n";
}

$video = Neo_Pulse_App_Seo_Outcomes_Highlight_Work::parse_page_html(
	'<html><body><video src="/clips/showroom.mp4"></video></body></html>',
	'blindmagic.com'
);
neo_pulse_highlight_assert( $video['multimedia'] === true, 'video tag is multimedia' );
neo_pulse_highlight_assert( $video['videoCount'] >= 1, 'video tag counts as a video' );

$gallery = Neo_Pulse_App_Seo_Outcomes_Highlight_Work::parse_page_html(
	'<div class="wp-block-gallery"><img src="/a.jpg"><img src="/b.jpg"></div>',
	'blindmagic.com'
);
neo_pulse_highlight_assert( $gallery['multimedia'] === true, 'gallery markup is multimedia' );
neo_pulse_highlight_assert( $gallery['gallery'] === true, 'gallery flag is set' );

$schema = Neo_Pulse_App_Seo_Outcomes_Highlight_Work::parse_page_html(
	'<script type="application/ld+json">{"@type":"FAQPage"}</script><script type="application/ld+json">{"@type":"Product"}</script>',
	'blindmagic.com'
);
neo_pulse_highlight_assert( $schema['schemaTypes'] === array( 'FAQPage', 'Product' ), 'FAQPage and Product are work schema' );

$chrome = Neo_Pulse_App_Seo_Outcomes_Highlight_Work::parse_page_html(
	'<header><img src="/logo.png"></header><img src="/a.jpg"><img src="/b.jpg"><img src="/c.jpg"><footer><img src="/badge.png"></footer>',
	'blindmagic.com'
);
neo_pulse_highlight_assert( $chrome['multimedia'] === false, 'chrome images alone are not multimedia' );

$video_schema = Neo_Pulse_App_Seo_Outcomes_Highlight_Work::parse_page_html(
	'<script type="application/ld+json">{"@type":"VideoObject"}</script>',
	'blindmagic.com'
);
neo_pulse_highlight_assert( $video_schema['multimedia'] === true, 'VideoObject is multimedia' );

$org = Neo_Pulse_App_Seo_Outcomes_Highlight_Work::work_schema_types(
	'<script type="application/ld+json">{"@type":"Organization"}</script><script type="application/ld+json">{"@graph":[{"@type":"LocalBusiness"},{"@type":"Service"}]}</script>'
);
neo_pulse_highlight_assert( $org === array(), 'Organization-only markup is not work schema' );

if ( $failed > 0 ) {
	fwrite( STDERR, "{$failed} highlight work parse checks failed\n" );
	exit( 1 );
}

echo "highlight work parse checks passed\n";
