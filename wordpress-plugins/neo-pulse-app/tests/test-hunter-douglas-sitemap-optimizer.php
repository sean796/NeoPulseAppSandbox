<?php
/**
 * Smoke: Hunter Douglas region, plan validation, and photo insertion.
 * Run: php wordpress-plugins/neo-pulse-app/tests/test-hunter-douglas-sitemap-optimizer.php
 */

if ( ! defined( 'ABSPATH' ) ) {
	define( 'ABSPATH', sys_get_temp_dir() . '/neo-pulse-hd-sitemap/' );
}

$plugin_dir = dirname( __DIR__ );
require_once $plugin_dir . '/includes/hunter-douglas-sitemap/class-hd-sitemap-catalog.php';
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

$ctx  = array(
	'region' => 'US',
	'photos' => array( 'us-1' => array( 'id' => 'us-1' ) ),
	'videos' => array( 'USV01' => array( 'id' => 'USV01' ) ),
	'guides' => array( 'US-G01' => array( 'path' => 'x.pdf' ) ),
);
$html = '<!-- wp:heading --><h2>Duette Honeycomb Shades</h2><!-- /wp:heading --><p>Silhouette shades.</p>';
$good = array(
	'summary'         => 'ok',
	'edits'           => array( array( 'find' => 'Silhouette shades', 'replace' => 'Silhouette® Window Shadings', 'ruleId' => 'TM1', 'reason' => 'trademark' ) ),
	'photoPlacements' => array( array( 'photoId' => 'us-1', 'placement' => 'after_h2', 'targetHeading' => 'Duette Honeycomb Shades', 'altText' => 'Duette shades', 'caption' => '' ) ),
	'videoPlacements' => array( array( 'videoId' => 'USV01', 'targetHeading' => 'Duette Honeycomb Shades', 'caption' => '' ) ),
	'pdfLinks'        => array( array( 'guideId' => 'US-G01', 'targetHeading' => 'Duette Honeycomb Shades', 'linkText' => 'Duette® specifications (PDF)' ) ),
);
hd_check( Neo_Pulse_App_Hd_Sitemap_Worker::validate_plan( $good, $ctx ) === array(), 'valid plan passes' );

$bad                                  = $good;
$bad['photoPlacements'][0]['photoId'] = 'ca-9';
hd_check( count( Neo_Pulse_App_Hd_Sitemap_Worker::validate_plan( $bad, $ctx ) ) === 1, 'wrong-region photo id' );

$bad                           = $good;
$bad['pdfLinks'][0]['guideId'] = 'CA-G01';
hd_check( count( Neo_Pulse_App_Hd_Sitemap_Worker::validate_plan( $bad, $ctx ) ) === 1, 'PDF outside the region spec guides' );

$inserted = Neo_Pulse_App_Hd_Sitemap_Worker::insert_after_h2( $html, 'Duette Honeycomb Shades', '<figure>x</figure>' );
hd_check( strpos( $inserted, "<!-- /wp:heading -->\n<figure>x</figure>" ) !== false, 'insert after block heading close' );
hd_check( strpos( Neo_Pulse_App_Hd_Sitemap_Worker::insert_after_h2( $html, 'No such heading', '<figure>y</figure>' ), "<!-- /wp:heading -->\n<figure>y</figure>" ) !== false, 'unmatched heading goes after first H2' );
hd_check( Neo_Pulse_App_Hd_Sitemap_Worker::insert_after_h2( '<p>a</p>', '', 'z' ) === "z\n<p>a</p>", 'no H2 goes at top' );

echo "OK\n";
