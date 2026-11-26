<?php
/**
 * Smoke tests for Originality and Authority helpers.
 *
 * Run: php wordpress-plugins/neo-pulse-app/tests/test-originality-authority.php
 *
 * @package Neo_Pulse_App
 */

$plugin_dir = dirname( __DIR__ );

if ( ! defined( 'ABSPATH' ) ) {
	define( 'ABSPATH', sys_get_temp_dir() . '/neo-pulse-originality-authority-test-abspath/' );
}
if ( ! is_dir( ABSPATH ) ) {
	mkdir( ABSPATH, 0777, true );
}
if ( ! defined( 'NEO_PULSE_APP_PLUGIN_DIR' ) ) {
	define( 'NEO_PULSE_APP_PLUGIN_DIR', $plugin_dir . '/' );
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

		public function get_error_code() {
			foreach ( $this->errors as $code => $_messages ) {
				return (string) $code;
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
if ( ! function_exists( 'wp_parse_url' ) ) {
	function wp_parse_url( $url, $component = -1 ) {
		return parse_url( $url, $component );
	}
}
if ( ! function_exists( 'str_starts_with' ) ) {
	function str_starts_with( $haystack, $needle ) {
		return $needle === '' || strpos( (string) $haystack, (string) $needle ) === 0;
	}
}

require_once $plugin_dir . '/includes/skills/class-skill-markdown.php';
require_once $plugin_dir . '/includes/editorial-content-audit/class-editorial-content-audit-worker.php';
require_once $plugin_dir . '/includes/fact-checker/class-fact-checker-worker.php';
require_once $plugin_dir . '/includes/originality-authority/class-originality-authority-schedule.php';
require_once $plugin_dir . '/includes/originality-authority/class-originality-authority-worker.php';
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

$defaults = Neo_Pulse_App_Originality_Authority_Schedule::defaults();
assert_true( ( $defaults['to'] ?? '' ) === 'sean@neodigital.ca', 'default recipient is sean@neodigital.ca' );
assert_true(
	Neo_Pulse_App_Originality_Authority_Schedule::AGENT_ID === 'content.editorial.originality',
	'agent id matches assignableId'
);

$norm = Neo_Pulse_App_Originality_Authority_Schedule::normalize(
	array(
		'to'   => 'not-an-email',
		'time' => 'not-a-time',
	)
);
assert_true( $norm['to'] === 'sean@neodigital.ca', 'bad email falls back to default' );
assert_true( $norm['time'] === '08:00', 'bad time falls back to default' );

assert_true(
	Neo_Pulse_App_Originality_Authority_Worker::BATCH_SIZE === 1,
	'originality authority processes one page per tick'
);

$skill_dir = Neo_Pulse_App_Skill_Markdown::dir( 'originality-authority' );
assert_true(
	is_readable( $skill_dir . DIRECTORY_SEPARATOR . 'SKILL.md' ),
	'skill markdown resolves originality-authority SKILL.md'
);
$skill_body = Neo_Pulse_App_Skill_Markdown::read(
	'originality-authority',
	'SKILL.md',
	'neo-pulse_originality_skill'
);
assert_true( ! is_wp_error( $skill_body ) && is_string( $skill_body ) && $skill_body !== '', 'SKILL.md reads non-empty' );

$kept = Neo_Pulse_App_Originality_Authority_Worker::missing_internal_links(
	'<p><a href="/blog/shades/">Shades</a></p>',
	'<p>Improved <a href="/blog/shades/">Shades</a> guide.</p>',
	'https://example.com'
);
assert_true( $kept === '', 'kept root-relative internal link passes' );

$dropped = Neo_Pulse_App_Originality_Authority_Worker::missing_internal_links(
	'<p><a href="/blog/shades/">Shades</a></p>',
	'<p>Improved guide with no link.</p>',
	'https://example.com'
);
assert_true( strpos( $dropped, '/blog/shades/' ) !== false, 'dropped internal link is reported' );

$failed_row = Neo_Pulse_App_Originality_Authority_Worker::failed_page_row(
	array(
		'id'    => 9,
		'title' => 'Sample',
		'url'   => 'https://example.com/sample/',
	),
	'OpenRouter reply missing revisedArticle'
);
assert_true( ! empty( $failed_row['failed'] ), 'failed page row is marked failed' );
assert_true( ( $failed_row['revisedArticle'] ?? 'x' ) === '', 'failed page has no invented article' );
assert_true( ( $failed_row['scores'] ?? null ) === array(), 'failed page has no invented scores' );

$rollup = Neo_Pulse_App_Originality_Authority_Worker::rollup(
	array(
		array(
			'rowKind'  => 'finding',
			'quote'    => 'We are industry leaders.',
			'why'      => 'Any dealer could write this.',
			'severity' => 'major',
		),
	),
	array( 'pageCount' => 2 )
);
assert_true( (int) ( $rollup['counts']['statementCount'] ?? -1 ) === 1, 'rollup counts findings' );
assert_true( (int) ( $rollup['counts']['major'] ?? -1 ) === 1, 'rollup counts major findings' );
assert_true( ! isset( $rollup['counts']['aiseoScore'] ), 'rollup has no article grade' );

assert_true(
	Neo_Pulse_App_Agent_Runs_Recipe_Registry::is_valid( 'originality_authority' ),
	'recipe originality_authority is registered'
);

$resolved = Neo_Pulse_App_Skills_Library_Store::resolve_skill_id( 'originality-authority' );
assert_true( $resolved === 'content.editorial.originality', 'skills library resolves originality-authority slug' );

if ( $failed > 0 ) {
	echo "\n$failed assertion(s) failed\n";
	exit( 1 );
}
echo "\nAll Originality and Authority smoke tests passed\n";
exit( 0 );
