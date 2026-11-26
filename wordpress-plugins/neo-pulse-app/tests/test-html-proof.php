<?php
/**
 * HTML Proof smoke tests (mechanical fixtures, no OpenRouter).
 *
 * Run: php wordpress-plugins/neo-pulse-app/tests/test-html-proof.php
 *
 * @package Neo_Pulse_App
 */

$plugin_dir = dirname( __DIR__ );

if ( ! defined( 'ABSPATH' ) ) {
	define( 'ABSPATH', sys_get_temp_dir() . '/neo-pulse-html-proof-test-abspath/' );
}
if ( ! is_dir( ABSPATH ) ) {
	mkdir( ABSPATH, 0777, true );
}

if ( ! class_exists( 'WP_Error' ) ) {
	class WP_Error {
		/** @var array<string,array<int,string>> */
		public $errors = array();

		public function __construct( $code = '', $message = '', $data = '' ) {
			$this->errors[ (string) $code ] = array( (string) $message );
		}

		public function get_error_message() {
			foreach ( $this->errors as $messages ) {
				return (string) ( $messages[0] ?? '' );
			}
			return '';
		}
	}
}

if ( ! function_exists( 'is_wp_error' ) ) {
	function is_wp_error( $thing ) {
		return $thing instanceof WP_Error;
	}
}
if ( ! function_exists( 'sanitize_email' ) ) {
	function sanitize_email( $email ) {
		$email = strtolower( trim( (string) $email ) );
		return filter_var( $email, FILTER_SANITIZE_EMAIL ) ?: '';
	}
}
if ( ! function_exists( 'is_email' ) ) {
	function is_email( $email ) {
		return (bool) filter_var( (string) $email, FILTER_VALIDATE_EMAIL );
	}
}
if ( ! function_exists( 'sanitize_key' ) ) {
	function sanitize_key( $key ) {
		$key = strtolower( (string) $key );
		return preg_replace( '/[^a-z0-9_\-]/', '', $key );
	}
}
if ( ! function_exists( 'wp_json_encode' ) ) {
	function wp_json_encode( $data ) {
		return json_encode( $data );
	}
}
if ( ! function_exists( 'wp_strip_all_tags' ) ) {
	function wp_strip_all_tags( $string ) {
		return trim( strip_tags( (string) $string ) );
	}
}
if ( ! function_exists( 'esc_html' ) ) {
	function esc_html( $text ) {
		return htmlspecialchars( (string) $text, ENT_QUOTES, 'UTF-8' );
	}
}
if ( ! function_exists( 'esc_attr' ) ) {
	function esc_attr( $text ) {
		return htmlspecialchars( (string) $text, ENT_QUOTES, 'UTF-8' );
	}
}
if ( ! function_exists( 'esc_url' ) ) {
	function esc_url( $url ) {
		return (string) $url;
	}
}
if ( ! function_exists( 'str_starts_with' ) ) {
	function str_starts_with( $haystack, $needle ) {
		return strncmp( (string) $haystack, (string) $needle, strlen( (string) $needle ) ) === 0;
	}
}
if ( ! function_exists( 'str_contains' ) ) {
	function str_contains( $haystack, $needle ) {
		return $needle === '' || strpos( (string) $haystack, (string) $needle ) !== false;
	}
}

require_once $plugin_dir . '/includes/html-proof/class-html-proof-worker.php';
require_once $plugin_dir . '/includes/html-proof/class-html-proof-mail.php';
require_once $plugin_dir . '/includes/html-proof/class-html-proof-schedule.php';
require_once $plugin_dir . '/includes/agent-runs/class-agent-runs-recipe-registry.php';
require_once $plugin_dir . '/includes/skills-library/class-skills-library-store.php';

$failed = 0;

function assert_true( $cond, $msg ) {
	global $failed;
	if ( $cond ) {
		echo "OK  $msg\n";
		return;
	}
	++$failed;
	echo "FAIL $msg\n";
}

assert_true( Neo_Pulse_App_Html_Proof_Schedule::AGENT_ID === 'content.html.proof', 'agent id matches assignableId' );
assert_true( ( Neo_Pulse_App_Html_Proof_Schedule::defaults()['to'] ?? '' ) === 'sean@neodigital.ca', 'default recipient is sean@neodigital.ca' );

$faq = '<h2>FAQ</h2><table><thead><tr><th>Question</th><th>Answer</th></tr></thead><tbody>'
	. '<tr><td>What factors push remote control blinds toward the $1,000 price point in Edmonton?</td><td>Fabric and dimensions matter.</td></tr>'
	. '<tr><td>Rechargeable or hardwired? A PowerView Solar Charger can charge compatible batteries outdoors.</td></tr>'
	. '<tr><td>What opacity for street-facing windows? Designer Screen fabrics and Dual Roller shades give daytime view and evening privacy.</td></tr>'
	. '</tbody></table>'
	. '<h2 id="fabric-weaves">Fabric weaves</h2>'
	. '<table><thead><tr><th>Question</th><th>Answer</th></tr></thead><tbody>'
	. '<tr><td>What factors push remote control blinds toward the $1,000 price point in Edmonton?</td><td>Fabric and dimensions matter.</td></tr>'
	. '<tr><td>Rechargeable or hardwired? A PowerView Solar Charger can charge compatible batteries outdoors.</td></tr>'
	. '<tr><td>What opacity for street-facing windows? Designer Screen fabrics and Dual Roller shades give daytime view and evening privacy.</td></tr>'
	. '</tbody></table>';

$mechanical = Neo_Pulse_App_Html_Proof_Worker::apply_mechanical( $faq );
assert_true( is_array( $mechanical ) && isset( $mechanical['html'] ), 'mechanical returns html' );
assert_true( substr_count( strtolower( $mechanical['html'] ), '<table' ) === 1, 'duplicate identical table removed' );
assert_true( count( $mechanical['rows'] ) >= 1, 'mechanical rows recorded' );
assert_true( substr_count( strtolower( $mechanical['html'] ), '<td>' ) >= 6, 'FAQ cells split into question and answer' );

$dup_html = '<div class="flo-overview"><h2>Overview</h2><ul><li><strong>Heat loss</strong> <a href="#heat-loss">Heat loss</a></li><li><strong>More heat loss</strong> <a href="#more-heat-loss">More heat loss</a></li></ul></div>'
	. '<h2 id="heat-loss">Heat loss</h2><p>Cellular shades trap air. Cold glass loses heat. Side channels matter.</p>'
	. '<h2 id="more-heat-loss">More heat loss</h2><p>Cellular shades trap air. Cold glass loses heat. Side channels matter.</p>';

$sections = Neo_Pulse_App_Html_Proof_Worker::body_h2_sections( $dup_html );
assert_true( count( $sections ) === 2, 'body H2 sections skip Overview' );
$pairs = Neo_Pulse_App_Html_Proof_Worker::find_duplicate_pairs( $sections );
assert_true( count( $pairs ) === 1, 'duplicate section pair found' );
assert_true( (string) ( $pairs[0]['earlier']['heading'] ?? '' ) === 'Heat loss', 'earlier heading is first section' );
assert_true( (string) ( $pairs[0]['later']['heading'] ?? '' ) === 'More heat loss', 'later heading is second section' );

$patched = Neo_Pulse_App_Html_Proof_Worker::patch_overview_bullet(
	$dup_html,
	'More heat loss',
	'more-heat-loss',
	'Frame leaks',
	'frame-leaks'
);
assert_true( ! empty( $patched['changed'] ), 'overview patch marks change' );
assert_true( str_contains( $patched['html'], 'href="#frame-leaks"' ), 'overview href updated' );
assert_true( str_contains( $patched['html'], 'Frame leaks' ), 'overview label updated' );
assert_true( str_contains( $patched['html'], 'id="heat-loss"' ), 'earlier section still present' );

$proof = Neo_Pulse_App_Html_Proof_Worker::proof_page(
	array(
		'id'      => 1,
		'title'   => 'FAQ fixture',
		'url'     => 'https://example.com/faq/',
		'content' => $faq,
	),
	false
);
assert_true( ! is_wp_error( $proof ) && ! empty( $proof['changed'] ), 'proof_page mechanical changes without model' );

$pros = '<p>Roman shades bring a soft, elegant touch to any room. These shades come in various opacities, from sheer to blackout, allowing for versatile light control.</p>'
	. '<table><thead><tr><th>Pros</th><th>Cons</th></tr></thead><tbody>'
	. '<tr><td><a href="/roman-shades/">Customizable Roman shades</a></td><td></td></tr>'
	. '<tr><td>Wide range of opacities for light control</td><td>&nbsp;</td></tr>'
	. '</tbody></table>';
$empty_cells = Neo_Pulse_App_Html_Proof_Worker::find_empty_description_cells( $pros );
assert_true( count( $empty_cells ) === 2, 'short and linked blank description cells are found' );
$filled = Neo_Pulse_App_Html_Proof_Worker::apply_mechanical( $pros );
assert_true( Neo_Pulse_App_Html_Proof_Worker::find_empty_description_cells( $filled['html'] ) === array(), 'blank description cells are filled from page sentences' );
assert_true( str_contains( $filled['html'], 'Roman shades bring a soft, elegant touch to any room.' ), 'roman shade sentence copied into the blank cell' );
assert_true( str_contains( $filled['html'], 'versatile light control' ), 'opacity sentence copied into the blank cell' );
assert_true( str_contains( $filled['html'], 'href="/roman-shades/"' ), 'product link stays in the label cell' );

$stuffed = '<table><tr><td>UV film. It cuts glare on south glass.</td><td></td></tr></table>';
$split = Neo_Pulse_App_Html_Proof_Worker::apply_mechanical( $stuffed );
assert_true( str_contains( $split['html'], '<td>UV film</td>' ), 'short stuffed label keeps the name' );
assert_true( str_contains( $split['html'], 'It cuts glare on south glass.' ), 'short stuffed label moves the sentence' );
assert_true( Neo_Pulse_App_Html_Proof_Worker::find_empty_description_cells( $split['html'] ) === array(), 'split row is no longer an empty description cell' );

$orphan = '<table><tr><td>Ensures warranty compliance</td><td></td></tr></table>';
assert_true( count( Neo_Pulse_App_Html_Proof_Worker::find_empty_description_cells( $orphan ) ) === 1, 'blank cell with no page sentence stays listed' );
$orphan_proof = Neo_Pulse_App_Html_Proof_Worker::proof_page(
	array(
		'id'      => 2,
		'title'   => 'Blank cons',
		'url'     => 'https://example.com/service-area/window-treatments-winnipeg-winkler-mb/',
		'content' => $orphan,
	),
	false
);
assert_true( ! is_wp_error( $orphan_proof ), 'blank description proof returns' );
assert_true( ( $orphan_proof['rows'][0]['action'] ?? '' ) === 'error', 'blank description cell is not marked fixed' );
assert_true( str_contains( (string) ( $orphan_proof['html'] ?? '' ), '<td></td>' ), 'unfilled description cell is left blank' );

assert_true(
	Neo_Pulse_App_Html_Proof_Worker::is_label_only_fill(
		'Which window coverings handle direct shower splash better between faux wood and vinyl roller shades?',
		'Which window coverings handle direct shower splash better between faux wood and vinyl roller shades?'
	),
	'question-only fill is rejected'
);
assert_true(
	! Neo_Pulse_App_Html_Proof_Worker::is_label_only_fill(
		'Which window coverings handle direct shower splash better between faux wood and vinyl roller shades?',
		'Faux wood handles splash better than vinyl roller shades in a wet bathroom.'
	),
	'real answer fill is accepted'
);
$labels = Neo_Pulse_App_Html_Proof_Worker::empty_description_labels_from_issues(
	array(
		array( 'before' => "Empty description cell: Q1?\nEmpty description cell: Q2?" ),
	)
);
assert_true( $labels === array( 'Q1?', 'Q2?' ), 'empty description labels parse from before text' );
assert_true(
	Neo_Pulse_App_Html_Proof_Worker::second_cell_plain_text( '<tr><td>Q</td><td>Answer sentence here.</td></tr>' ) === 'Answer sentence here.',
	'second cell plain text is the answer only'
);

assert_true( Neo_Pulse_App_Agent_Runs_Recipe_Registry::is_valid( 'html_proof' ), 'recipe html_proof is registered' );

$resolved = Neo_Pulse_App_Skills_Library_Store::resolve_skill_id( 'html-proof' );
assert_true( $resolved === 'content.html.proof', 'skills library resolves html-proof slug' );

$matrix = Neo_Pulse_App_Html_Proof_Mail::matrix( array() );
assert_true( count( $matrix ) === 2, 'empty sheet still has a no-change row' );
assert_true( ( $matrix[0][6] ?? '' ) === 'Snap', 'sheet has Snap column' );

$error_matrix = Neo_Pulse_App_Html_Proof_Mail::matrix(
	array(
		array(
			'title'  => 'Bathroom',
			'url'    => 'https://blindmagic.com/bathroom-blinds/',
			'issue'  => 'html',
			'action' => 'error',
			'before' => "Empty description cell: Q1?\nEmpty list item",
			'after'  => '',
			'snap'   => 'https://drive.google.com/file/d/abc/view',
		),
	)
);
assert_true( ( $error_matrix[1][3] ?? '' ) === 'error', 'sheet keeps error action instead of upgrading to fixed' );
assert_true( str_contains( (string) ( $error_matrix[1][6] ?? '' ), 'drive.google.com' ), 'sheet Snap column keeps the image link' );

$empty_li_html = '<ul><li>Run the fan.</li><li></li><li>&nbsp;</li><li>Wipe the sill.</li></ul>';
$empty_lis     = Neo_Pulse_App_Html_Proof_Worker::find_empty_list_items( $empty_li_html );
assert_true( count( $empty_lis ) === 2, 'empty list items are found' );
$stripped = Neo_Pulse_App_Html_Proof_Worker::apply_mechanical( $empty_li_html );
assert_true( Neo_Pulse_App_Html_Proof_Worker::find_empty_list_items( $stripped['html'] ) === array(), 'empty list items are stripped' );
assert_true( str_contains( $stripped['html'], 'Run the fan.' ), 'real bullets stay' );
assert_true( str_contains( $stripped['html'], 'Wipe the sill.' ), 'filled bullets stay' );

if ( $failed > 0 ) {
	fwrite( STDERR, "$failed assertion(s) failed\n" );
	exit( 1 );
}
echo "All HTML Proof smoke tests passed.\n";
exit( 0 );
