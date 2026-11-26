<?php
/**
 * Blog table usage: library skill and inject on content harness and idea prompts.
 *
 * Run via: php wordpress-plugins/neo-pulse-app/tests/test-blog-table-usage.php
 */

$tmp_root = sys_get_temp_dir() . '/neo-pulse-blog-table-usage-test-' . getmypid();
$abspath  = $tmp_root . '/site/';

define( 'ABSPATH', $abspath );

function wp_mkdir_p( $dir ) {
	return is_dir( $dir ) || mkdir( $dir, 0777, true );
}
function sanitize_file_name( $name ) {
	return preg_replace( '/[^A-Za-z0-9._-]/', '-', (string) $name );
}
function sanitize_text_field( $value ) {
	return trim( (string) preg_replace( '/[\r\n\t ]+/', ' ', strip_tags( (string) $value ) ) );
}
function wp_json_encode( $data, $options = 0 ) {
	return json_encode( $data, $options );
}
function wp_generate_password( $length = 12, $special_chars = true ) {
	unset( $special_chars );
	return substr( bin2hex( random_bytes( $length ) ), 0, $length );
}
function wp_generate_uuid4() {
	$data    = random_bytes( 16 );
	$data[6] = chr( ( ord( $data[6] ) & 0x0f ) | 0x40 );
	$data[8] = chr( ( ord( $data[8] ) & 0x3f ) | 0x80 );
	return vsprintf( '%s%s-%s-%s-%s-%s%s%s', str_split( bin2hex( $data ), 4 ) );
}
function trailingslashit( $value ) {
	return rtrim( (string) $value, '/' ) . '/';
}
function wp_upload_dir() {
	return array( 'basedir' => ABSPATH . 'wp-content/uploads' );
}
function is_wp_error( $thing ) {
	return $thing instanceof WP_Error;
}
function wp_strip_all_tags( $string ) {
	return strip_tags( (string) $string );
}

class WP_Error {
	private $code;
	private $message;
	private $data;
	public function __construct( $code = '', $message = '', $data = '' ) {
		$this->code    = $code;
		$this->message = $message;
		$this->data    = $data;
	}
	public function get_error_message() {
		return (string) $this->message;
	}
}

putenv( 'NEO_PULSE_DATA_DIR=' . $tmp_root . '/neo-pulse-data' );

require_once dirname( __DIR__ ) . '/includes/storage/class-neo-pulse-data-paths.php';
require_once dirname( __DIR__ ) . '/includes/storage/class-json-file-store.php';
require_once dirname( __DIR__ ) . '/includes/skills-library/class-skills-library-store.php';
require_once dirname( __DIR__ ) . '/includes/blog-table-usage/class-blog-table-usage-inject.php';
require_once dirname( __DIR__ ) . '/includes/agent-runs/class-agent-run-checklist-post-process.php';

$failures = array();
function check( $label, $cond ) {
	global $failures;
	if ( $cond ) {
		echo "ok  $label\n";
		return;
	}
	echo "FAIL $label\n";
	$failures[] = $label;
}

check(
	'resolve blog-table-usage slug',
	Neo_Pulse_App_Skills_Library_Store::resolve_skill_id( 'blog-table-usage' )
		=== Neo_Pulse_App_Skills_Library_Store::SKILL_BLOG_TABLE_USAGE
);

$bundle = Neo_Pulse_App_Skills_Library_Store::get_skill( 'blog-table-usage' );
check(
	'default livePrompt present',
	is_array( $bundle ) && strpos( (string) ( $bundle['prompts.json']['livePrompt'] ?? '' ), 'Not every post needs a table.' ) !== false
);

$messages = array(
	array( 'role' => 'system', 'content' => 'You write posts.' ),
	array(
		'role'    => 'user',
		'content' => "=== WORD BLACKLIST (READ ONLY: master rule; read fully before any output) ===\nbanned\n=== END WORD BLACKLIST ===\n\nWrite a post.",
	),
);

$injected = Neo_Pulse_App_Blog_Table_Usage_Inject::maybe_inject( $messages );
check(
	'inject adds table usage block beside blacklist',
	strpos( (string) $injected[1]['content'], 'TABLE USAGE RULES' ) !== false
);
check(
	'inject adds system obey line',
	strpos( (string) $injected[0]['content'], 'TABLE USAGE RULES' ) !== false
);

$again = Neo_Pulse_App_Blog_Table_Usage_Inject::maybe_inject( $injected );
check(
	'inject is idempotent',
	substr_count( (string) $again[1]['content'], '=== TABLE USAGE RULES' ) === 1
);

$ideas = Neo_Pulse_App_Blog_Table_Usage_Inject::maybe_inject(
	array(
		array( 'role' => 'system', 'content' => "Draft ideas.\nBLOG_TABLE_USAGE" ),
		array( 'role' => 'user', 'content' => 'Return JSON only.' ),
	)
);
check(
	'inject adds table usage on blog idea prompts',
	strpos( (string) $ideas[1]['content'], 'Not every post needs a table.' ) !== false
);

$plain = Neo_Pulse_App_Blog_Table_Usage_Inject::maybe_inject(
	array(
		array( 'role' => 'system', 'content' => 'You write posts.' ),
		array( 'role' => 'user', 'content' => 'Write the section.' ),
	)
);
check(
	'inject skips chats that are not content or ideas',
	strpos( (string) $plain[1]['content'], 'TABLE USAGE RULES' ) === false
);

$multimodal = array(
	array( 'role' => 'system', 'content' => "You write posts.\nWORD BLACKLIST" ),
	array(
		'role'    => 'user',
		'content' => array(
			array( 'type' => 'text', 'text' => 'Draw a featured image.' ),
		),
	),
);
$mm_out = Neo_Pulse_App_Blog_Table_Usage_Inject::maybe_inject( $multimodal );
check(
	'inject leaves multimodal user content untouched',
	is_array( $mm_out[1]['content'] ) && $mm_out[1]['content'] === $multimodal[1]['content']
);
check(
	'inject does not rewrite multimodal system prompt',
	$mm_out[0]['content'] === $multimodal[0]['content']
);

$checklist = Neo_Pulse_App_Agent_Run_Checklist_Post_Process::validate_and_enforce_mandatory_elements(
	array(
		'How to Clean Roller Shades [STRUCTURE]: 2 paragraphs. [LIST]: number the steps.',
		'Tools You Need [STRUCTURE]: 1 paragraph.',
	)
);
$joined = implode( "\n", $checklist );
check( 'checklist does not force a comparison table', strpos( $joined, '[TABLE]' ) === false );
check( 'checklist still adds a bullet list when missing', strpos( $joined, '[LIST]: bullet' ) !== false );

if ( count( $failures ) > 0 ) {
	echo "\n" . count( $failures ) . " failed\n";
	exit( 1 );
}
echo "\nAll blog table usage checks passed.\n";
exit( 0 );
