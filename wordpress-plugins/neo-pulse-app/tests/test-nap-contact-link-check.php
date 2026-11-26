<?php
/**
 * Smoke: NAP contact link pipeline fixer.
 * Run: php wordpress-plugins/neo-pulse-app/tests/test-nap-contact-link-check.php
 */

if ( ! defined( 'ABSPATH' ) ) {
	define( 'ABSPATH', sys_get_temp_dir() . '/neo-pulse-nap-contact-link-check/' );
}

if ( ! function_exists( 'esc_attr' ) ) {
	function esc_attr( $text ) {
		return htmlspecialchars( (string) $text, ENT_QUOTES, 'UTF-8' );
	}
}
if ( ! function_exists( 'esc_html' ) ) {
	function esc_html( $text ) {
		return htmlspecialchars( (string) $text, ENT_QUOTES, 'UTF-8' );
	}
}

$plugin_dir = dirname( __DIR__ );
require_once $plugin_dir . '/includes/nap-contact-link-check/class-nap-contact-link-check-pipeline.php';
require_once $plugin_dir . '/includes/nap-contact-link-check/class-nap-contact-link-check-sheet.php';

$profile = Neo_Pulse_App_Nap_Contact_Link_Check_Pipeline::build_profile(
	array(
		'locations' => array(
			array(
				'phone' => '(780) 484-2390',
				'email' => 'hello@blindmagic.com',
			),
		),
	)
);

assert( isset( $profile['phones']['17804842390'] ), 'profile phone keyed' );

$fixed = Neo_Pulse_App_Nap_Contact_Link_Check_Pipeline::fix_content(
	'<p><a href="tel:7804842390">x</a> (780) 484-2390 hello@blindmagic.com</p>',
	$profile
);

assert( str_contains( $fixed['html'], 'tel:+17804842390' ), 'e164 tel present' );
assert( str_contains( $fixed['html'], 'mailto:hello@blindmagic.com' ), 'mailto present' );
assert( count( $fixed['issues'] ) >= 2, 'issues recorded' );

$empty = Neo_Pulse_App_Nap_Contact_Link_Check_Sheet::matrix(
	'Advance Blinds',
	array(
		'postCount' => 12,
		'applied'   => array(),
		'failed'    => array(),
	)
);
assert( $empty[1][4] === 'No', 'empty run is not a change' );
assert( str_contains( $empty[1][9], 'Scanned 12' ), 'empty run names the scan count' );
assert( $empty[1][1] === '', 'empty run has no page url' );

$changed = Neo_Pulse_App_Nap_Contact_Link_Check_Sheet::matrix(
	'Blind Magic',
	array(
		'postCount' => 3,
		'applied'   => array(
			array(
				'postId' => 22631,
				'url'    => 'https://blindmagic.com/blog/zebra-blinds-light-control/',
				'title'  => 'Zebra',
				'issues' => array(
					array(
						'type'  => 'bad_tel_href',
						'found' => 'tel:7804842390',
						'want'  => 'tel:+17804842390',
					),
				),
			),
		),
		'failed'    => array(),
	)
);
assert( $changed[1][1] === 'https://blindmagic.com/blog/zebra-blinds-light-control/', 'changed row has the page url' );
assert( $changed[1][4] === 'Yes', 'changed row is marked changed' );
assert( $changed[1][6] === 'tel:7804842390', 'changed row keeps the before value' );
assert( $changed[1][7] === 'tel:+17804842390', 'changed row keeps the after value' );

fwrite( STDOUT, "All nap-contact-link-check smoke checks passed.\n" );
