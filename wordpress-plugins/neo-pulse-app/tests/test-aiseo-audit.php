<?php
/**
 * AISEO Blog Audit smoke tests (fixtures, no OpenRouter / Neo MCP).
 *
 * Run: php wordpress-plugins/neo-pulse-app/tests/test-aiseo-audit.php
 *
 * @package Neo_Pulse_App
 */

$plugin_dir = dirname( __DIR__ );

if ( ! defined( 'ABSPATH' ) ) {
	define( 'ABSPATH', sys_get_temp_dir() . '/neo-pulse-aiseo-audit-test-abspath/' );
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
if ( ! function_exists( 'esc_html' ) ) {
	function esc_html( $text ) {
		return htmlspecialchars( (string) $text, ENT_QUOTES, 'UTF-8' );
	}
}
if ( ! function_exists( 'esc_url' ) ) {
	function esc_url( $url ) {
		return (string) $url;
	}
}

require_once $plugin_dir . '/includes/aiseo-audit/class-aiseo-audit-schedule.php';
require_once $plugin_dir . '/includes/aiseo-audit/class-aiseo-audit-worker.php';
require_once $plugin_dir . '/includes/aiseo-audit/class-aiseo-audit-mail.php';
require_once $plugin_dir . '/includes/aiseo-audit/class-aiseo-audit-runner.php';
require_once $plugin_dir . '/includes/agent-runs/class-agent-runs-recipe-registry.php';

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

assert_true( Neo_Pulse_App_Aiseo_Audit_Schedule::AGENT_ID === 'content.aiseo.audit', 'agent id matches assignableId' );
assert_true( Neo_Pulse_App_Aiseo_Audit_Runner::RECIPE_KEY === 'aiseo_blog_audit', 'recipe key matches Agent Runs' );
assert_true( ( Neo_Pulse_App_Aiseo_Audit_Schedule::defaults()['to'] ?? '' ) === 'sean@neodigital.ca', 'default recipient is sean@neodigital.ca' );
assert_true( Neo_Pulse_App_Agent_Runs_Recipe_Registry::is_valid( 'aiseo_blog_audit' ), 'recipe registered' );
assert_true( Neo_Pulse_App_Aiseo_Audit_Worker::letter_for_score( 95 ) === 'A', 'letter A for 95' );
assert_true( Neo_Pulse_App_Aiseo_Audit_Worker::letter_for_score( 72 ) === 'C', 'letter C for 72' );

$capped = Neo_Pulse_App_Aiseo_Audit_Worker::cap_before_html( str_repeat( 'a', 500000 ) );
assert_true( strlen( $capped ) === Neo_Pulse_App_Aiseo_Audit_Worker::BEFORE_HTML_MAX_BYTES, 'beforeHtml capped' );

$html = '<details><summary>What is blackout?</summary><p>Blackout blocks light.</p></details>'
	. '<details><summary>Do you install?</summary><p>Yes, local install.</p></details>';
$faqs = Neo_Pulse_App_Aiseo_Audit_Worker::extract_details_faqs( $html );
assert_true( count( $faqs ) === 2, 'extracts two FAQ pairs' );
assert_true( ( $faqs[0]['question'] ?? '' ) === 'What is blackout?', 'first FAQ question' );
assert_true( str_contains( (string) ( $faqs[0]['answer'] ?? '' ), 'Blackout blocks light' ), 'first FAQ answer' );

$edited = Neo_Pulse_App_Aiseo_Audit_Worker::apply_edits(
	'<p>Old line</p><p>Keep me</p>',
	array(
		array( 'search' => '<p>Old line</p>', 'replace' => '<p>New line</p>' ),
		array( 'search' => '<p>Missing</p>', 'replace' => '<p>Nope</p>' ),
	)
);
assert_true( $edited === '<p>New line</p><p>Keep me</p>', 'applies exact edits and skips missing search' );

$detailed = Neo_Pulse_App_Aiseo_Audit_Worker::apply_edits_detailed(
	"<p>Elite Shutters &amp; Shadings   measures\nin person.</p>",
	array(
		array(
			'rowId'   => 'G1',
			'summary' => 'Standardize brand entity and copy',
			'search'  => '<p>Elite Shutters & Shadings measures in person.</p>',
			'replace' => '<p>Elite Shutters &amp; Shadings measures every window in person.</p>',
		),
	)
);
assert_true( count( $detailed['applied'] ) === 1, 'resilient matcher applies whitespace and entity-normalized edit' );
assert_true( str_contains( $detailed['html'], 'measures every window in person' ), 'resilient matcher updates html' );
assert_true( ! method_exists( 'Neo_Pulse_App_Aiseo_Audit_Mail', 'send_summary' ), 'email step removed from mail class' );

$reports = array(
	array(
		'postId'       => 12,
		'url'          => 'https://example.com/blog/one/',
		'title'        => 'One',
		'beforeScore'  => 61,
		'beforeLetter' => 'D',
		'afterScore'   => 92,
		'afterLetter'  => 'A',
		'fixedIds'     => array( 'A1', 'B1' ),
		'changes'      => array(
			array(
				'rowId'   => 'A1',
				'summary' => 'Rewrote opening answer block to directly answer the query',
				'before'  => 'Old intro copy',
				'after'   => 'Direct answer copy',
			),
		),
		'remaining'    => array(),
		'rows'         => array(
			array( 'id' => 'A1', 'status' => 'pass', 'evidence' => 'SHOULD_NOT_APPEAR_PASS_ROW' ),
		),
		'error'        => '',
	),
);
$md = Neo_Pulse_App_Aiseo_Audit_Mail::markdown_from_reports( 'Blind Magic', $reports );
assert_true( str_contains( $md, '# AISEO Fix Brief: Blind Magic' ), 'markdown has Fix Brief title' );
assert_true( str_contains( $md, '61/100 (D)' ), 'markdown has pre score' );
assert_true( str_contains( $md, '92/100 (A)' ), 'markdown has after score' );
assert_true( str_contains( $md, '### What Neo MCP Changed' ), 'markdown has What Neo MCP Changed section' );
assert_true( str_contains( $md, 'Rewrote opening answer block' ), 'markdown lists applied Neo MCP change' );
assert_true( ! str_contains( $md, 'SHOULD_NOT_APPEAR_PASS_ROW' ), 'markdown omits passing checklist rows' );
assert_true( ! str_contains( $md, '### Still Needs Attention' ), 'markdown omits remaining section when zero fails remain' );

$rollup = Neo_Pulse_App_Aiseo_Audit_Worker::rollup( $reports, array( 'pageCount' => 1 ) );
assert_true( (int) ( $rollup['counts']['postsAudited'] ?? 0 ) === 1, 'rollup postsAudited' );
assert_true( (int) ( $rollup['counts']['fixesApplied'] ?? 0 ) === 2, 'rollup fixesApplied' );

if ( $failed > 0 ) {
	echo "\n$failed failure(s)\n";
	exit( 1 );
}
echo "\nAll AISEO audit tests passed.\n";
exit( 0 );
