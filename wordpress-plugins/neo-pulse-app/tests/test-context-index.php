<?php
/**
 * Context Index store and route tests:
 * - run sets lastScore, later run replaces it
 * - score outside 0..1 rejected
 * - empty task rejected
 * - unknown ids dropped, cap at 3, invalid JSON rejected
 *
 * Run via: php wordpress-plugins/neo-pulse-app/tests/test-context-index.php
 */

$tmp_root = sys_get_temp_dir() . '/neo-pulse-context-index-test-' . getmypid();
$abspath  = $tmp_root . '/site/';

define( 'ABSPATH', $abspath );

function wp_mkdir_p( $dir ) {
	return is_dir( $dir ) || mkdir( $dir, 0777, true );
}
function wp_json_encode( $data, $options = 0 ) {
	return json_encode( $data, $options );
}
function wp_generate_password( $length = 12, $special_chars = true ) {
	unset( $special_chars );
	return substr( bin2hex( random_bytes( $length ) ), 0, $length );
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
	public function get_error_data() {
		return $this->data;
	}
}

putenv( 'NEO_PULSE_DATA_DIR=' . $tmp_root . '/neo-pulse-data' );

class Neo_Pulse_App_Auth_Session {
	public static $user = array( 'id' => 7 );
	public static function require_user(): ?array {
		return self::$user;
	}
}

class Neo_Pulse_App_Api_Dispatcher {
	public static $last = null;
	public static function send_json( $data, int $status = 200 ): void {
		self::$last = array( 'status' => $status, 'data' => $data );
	}
}

require_once dirname( __DIR__ ) . '/includes/storage/class-neo-pulse-data-paths.php';
require_once dirname( __DIR__ ) . '/includes/storage/class-json-file-store.php';
require_once dirname( __DIR__ ) . '/includes/context-index/class-context-index-store.php';
require_once dirname( __DIR__ ) . '/includes/context-index/class-context-index-route.php';

$failures = array();
function check( $label, $cond ) {
	global $failures;
	if ( ! $cond ) {
		$failures[] = $label;
		fwrite( STDERR, "FAIL: $label\n" );
	}
}

// 1. Catalog loads and initial lastScore is null.
$catalog = Neo_Pulse_App_Context_Index_Store::list_catalog_with_scores();
check( 'catalog loads', is_array( $catalog ) && count( $catalog ) > 0 );
$first_id = $catalog[0]['id'];
check( 'initial lastScore is null', $catalog[0]['lastScore'] === null );

// 2. Empty task rejected.
$bad_task = Neo_Pulse_App_Context_Index_Store::record_run( '   ', array( $first_id ), 0.8 );
check( 'empty task rejected', is_wp_error( $bad_task ) );

// 3. Score outside 0..1 rejected.
$bad_high = Neo_Pulse_App_Context_Index_Store::record_run( 'test task', array( $first_id ), 1.5 );
check( 'score > 1 rejected', is_wp_error( $bad_high ) );
$bad_low = Neo_Pulse_App_Context_Index_Store::record_run( 'test task', array( $first_id ), -0.1 );
check( 'score < 0 rejected', is_wp_error( $bad_low ) );

// 4. First run sets lastScore, second run replaces it.
$run1 = Neo_Pulse_App_Context_Index_Store::record_run( 'first run', array( $first_id ), 0.4 );
check( 'first run succeeds', is_array( $run1 ) && $run1['score'] === 0.4 );
$after1 = Neo_Pulse_App_Context_Index_Store::list_catalog_with_scores();
check( 'lastScore set to 0.4', $after1[0]['lastScore'] === 0.4 );

$run2 = Neo_Pulse_App_Context_Index_Store::record_run( 'second run', array( $first_id ), 0.9 );
check( 'second run succeeds', is_array( $run2 ) && $run2['score'] === 0.9 );
$after2 = Neo_Pulse_App_Context_Index_Store::list_catalog_with_scores();
check( 'lastScore replaced with 0.9', $after2[0]['lastScore'] === 0.9 );

// 5. filter_picked_ids drops unknown, caps at 3, rejects invalid JSON.
$sample = array(
	array( 'id' => 'a', 'description' => 'A', 'path' => 'a.md' ),
	array( 'id' => 'b', 'description' => 'B', 'path' => 'b.md' ),
	array( 'id' => 'c', 'description' => 'C', 'path' => 'c.md' ),
	array( 'id' => 'd', 'description' => 'D', 'path' => 'd.md' ),
);
$picked = Neo_Pulse_App_Context_Index_Store::filter_picked_ids(
	json_encode( array( 'ids' => array( 'unknown', 'c', 'a', 'd', 'b' ) ) ),
	$sample
);
check( 'filter_picked_ids caps at 3 and preserves order', is_array( $picked ) && count( $picked['matches'] ) === 3 && $picked['matches'][0]['id'] === 'c' );

$unknown_only = Neo_Pulse_App_Context_Index_Store::filter_picked_ids(
	json_encode( array( 'ids' => array( 'nope' ) ) ),
	$sample
);
check( 'unknown only flags hadUnknownOnly', is_array( $unknown_only ) && count( $unknown_only['matches'] ) === 0 && $unknown_only['hadUnknownOnly'] === true );

$bad_json = Neo_Pulse_App_Context_Index_Store::filter_picked_ids( 'not json', $sample );
check( 'invalid JSON rejected', is_wp_error( $bad_json ) );

// 6. Route rejects empty task on POST /retrieve.
Neo_Pulse_App_Context_Index_Route::dispatch_http( 'retrieve', 'POST', array( 'task' => '' ) );
check( 'retrieve empty task returns 400', Neo_Pulse_App_Api_Dispatcher::$last['status'] === 400 );

if ( count( $failures ) > 0 ) {
	exit( 1 );
}
echo "OK: test-context-index.php passed\n";
