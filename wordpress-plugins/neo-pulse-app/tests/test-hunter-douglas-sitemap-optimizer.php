<?php
/**
 * Smoke: Hunter Douglas region, plan validation, no-PDF/no-spec-guide guards, and photo insertion.
 * Run: php wordpress-plugins/neo-pulse-app/tests/test-hunter-douglas-sitemap-optimizer.php
 */

if ( ! defined( 'ABSPATH' ) ) {
	define( 'ABSPATH', sys_get_temp_dir() . '/neo-pulse-hd-sitemap/' );
}

$plugin_dir = dirname( __DIR__ );
if ( ! defined( 'NEO_PULSE_APP_PLUGIN_DIR' ) ) {
	define( 'NEO_PULSE_APP_PLUGIN_DIR', $plugin_dir . DIRECTORY_SEPARATOR );
}
if ( ! class_exists( 'WP_Error' ) ) {
	class WP_Error {
		public string $code;
		public string $message;
		public function __construct( string $code = '', string $message = '' ) {
			$this->code    = $code;
			$this->message = $message;
		}
		public function get_error_message(): string {
			return $this->message;
		}
	}
}
if ( ! function_exists( 'is_wp_error' ) ) {
	function is_wp_error( $thing ): bool {
		return $thing instanceof WP_Error;
	}
}

require_once $plugin_dir . '/includes/skills/class-skill-markdown.php';
require_once $plugin_dir . '/includes/hunter-douglas-sitemap/class-hd-sitemap-catalog.php';
require_once $plugin_dir . '/includes/hunter-douglas-sitemap/class-hd-sitemap-wp.php';
require_once $plugin_dir . '/includes/hunter-douglas-sitemap/class-hd-sitemap-worker.php';

function hd_check( bool $ok, string $label ): void {
	if ( ! $ok ) {
		fwrite( STDERR, "FAIL: $label\n" );
		exit( 1 );
	}
}

hd_check( Neo_Pulse_App_Hd_Sitemap_Catalog::region_for_site( array( 'serviceCountry' => 'Canada' ) ) === 'CA', 'serviceCountry Canada' );
hd_check(
	Neo_Pulse_App_Hd_Sitemap_Catalog::region_for_site(
		array( 'locations' => array( array( 'country' => 'Canada' ), array( 'isDefault' => true, 'country' => 'United States' ) ) )
	) === 'US',
	'default location country'
);
hd_check( Neo_Pulse_App_Hd_Sitemap_Catalog::region_for_site( array( 'siteUrl' => 'https://example.ca' ) ) === '', 'never from domain' );

hd_check( ! isset( Neo_Pulse_App_Hd_Sitemap_Wp::MIME['pdf'] ), 'WP uploader MIME excludes pdf' );
hd_check(
	is_wp_error( Neo_Pulse_App_Hd_Sitemap_Catalog::photo_bytes( 'HD Product Guides/Canada/Duette_Honeycomb_Shades_-_Product_Specifications_Guide_CA_-_NOV_2026.pdf', 'abc' ) ),
	'photo_bytes rejects Product Guide PDF'
);
hd_check(
	is_wp_error( Neo_Pulse_App_Hd_Sitemap_Catalog::photo_bytes( 'Hunter Douglas Photography/some-guide.pdf', 'abc' ) ),
	'photo_bytes rejects any .pdf'
);

foreach ( array( 'CA', 'US' ) as $reg ) {
	$block = Neo_Pulse_App_Hd_Sitemap_Catalog::prompt_block( $reg );
	hd_check( is_string( $block ) && strpos( $block, 'Duette® Honeycomb Shades' ) !== false, "prompt_block($reg) includes public product name" );
	hd_check( strpos( $block, 'Never upload, link, attach, or cite Hunter Douglas PDFs' ) !== false, "prompt_block($reg) forbids PDFs" );
	foreach ( array( '.pdf', 'Product_Specifications_Guide', 'General Information', 'Window Fashions', 'Price Guide', '120"', '4" Fascia', '1/8"', 'Spacer blocks' ) as $leaked ) {
		hd_check( stripos( $block, $leaked ) === false, "prompt_block($reg) omits spec-guide material: " . $leaked );
	}
}

$ctx  = array(
	'region' => 'US',
	'photos' => array( 'us-1' => array( 'id' => 'us-1' ) ),
	'videos' => array( 'USV01' => array( 'id' => 'USV01' ) ),
);
$html = '<!-- wp:heading --><h2>Duette Honeycomb Shades</h2><!-- /wp:heading --><p>Silhouette shades.</p>';
$good = array(
	'summary'         => 'ok',
	'edits'           => array( array( 'find' => 'Silhouette shades', 'replace' => 'Silhouette® Window Shadings', 'ruleId' => 'TM1', 'reason' => 'trademark' ) ),
	'photoPlacements' => array( array( 'photoId' => 'us-1', 'placement' => 'after_h2', 'targetHeading' => 'Duette Honeycomb Shades', 'altText' => 'Duette shades', 'caption' => '' ) ),
	'videoPlacements' => array( array( 'videoId' => 'USV01', 'targetHeading' => 'Duette Honeycomb Shades', 'caption' => '' ) ),
);
hd_check( Neo_Pulse_App_Hd_Sitemap_Worker::validate_plan( $good, $ctx ) === array(), 'valid plan passes' );

$bad                                  = $good;
$bad['photoPlacements'][0]['photoId'] = 'ca-9';
hd_check( count( Neo_Pulse_App_Hd_Sitemap_Worker::validate_plan( $bad, $ctx ) ) === 1, 'wrong-region photo id' );

$bad             = $good;
$bad['pdfLinks'] = array( array( 'guideId' => 'US-G01', 'targetHeading' => 'Duette Honeycomb Shades', 'linkText' => 'Duette® specifications (PDF)' ) );
hd_check( count( Neo_Pulse_App_Hd_Sitemap_Worker::validate_plan( $bad, $ctx ) ) === 1, 'pdfLinks rejected' );

$bad                       = $good;
$bad['edits'][0]['replace'] = '<a href="/uploads/Duette_Product_Specifications_Guide.pdf">Duette®</a>';
hd_check( count( Neo_Pulse_App_Hd_Sitemap_Worker::validate_plan( $bad, $ctx ) ) === 1, 'PDF link inside edit rejected' );

$inserted = Neo_Pulse_App_Hd_Sitemap_Worker::insert_after_h2( $html, 'Duette Honeycomb Shades', '<figure>x</figure>' );
hd_check( strpos( $inserted, "<!-- /wp:heading -->\n<figure>x</figure>" ) !== false, 'insert after block heading close' );
hd_check( strpos( Neo_Pulse_App_Hd_Sitemap_Worker::insert_after_h2( $html, 'No such heading', '<figure>y</figure>' ), "<!-- /wp:heading -->\n<figure>y</figure>" ) !== false, 'unmatched heading goes after first H2' );
hd_check( Neo_Pulse_App_Hd_Sitemap_Worker::insert_after_h2( '<p>a</p>', '', 'z' ) === "z\n<p>a</p>", 'no H2 goes at top' );

echo "OK\n";
