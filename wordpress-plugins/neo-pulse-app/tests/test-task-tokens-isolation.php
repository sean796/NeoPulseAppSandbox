<?php
/**
 * End-to-end verification of per-task persistent tokens, owner isolation,
 * FLO-assigned task isolation, dsn_ compatibility, and GitHub repo-sync exclusion.
 *
 * Run inside wpstg-neopulse-local-php:
 *   docker exec -i wpstg-neopulse-local-php php /var/www/wp-content/plugins/neo-pulse-app/tests/test-task-tokens-isolation.php
 */

require_once '/var/www/wp-load.php';

function assert_true( bool $cond, string $msg ): void {
	if ( ! $cond ) {
		fwrite( STDERR, "FAIL: {$msg}\n" );
		exit( 1 );
	}
	echo "PASS: {$msg}\n";
}

// 1. Install tables & run idempotent backfill.
Neo_Pulse_App_Tasks_Store::install_tables();
$backfill = Neo_Pulse_App_Task_Tokens_Store::backfill_all_tasks( 2 );
echo 'Backfill summary: ' . wp_json_encode( $backfill ) . "\n";

global $wpdb;
$tasks_table  = $wpdb->prefix . 'neo_pulse_team_tasks';
$tokens_table = Neo_Pulse_App_Task_Tokens_Store::table_name();

$total_tasks = (int) $wpdb->get_var( "SELECT COUNT(*) FROM {$tasks_table}" );
$sean_owned  = (int) $wpdb->get_var( "SELECT COUNT(*) FROM {$tasks_table} WHERE owner_user_id = 2 AND visibility = 'private'" );
$active_toks = (int) $wpdb->get_var( "SELECT COUNT(DISTINCT task_id) FROM {$tokens_table} WHERE owner_user_id = 2 AND revoked_at IS NULL" );

assert_true( $total_tasks >= 37, "Found {$total_tasks} local tasks" );
assert_true( $sean_owned === $total_tasks, "All {$total_tasks} tasks owned by Sean (user_id=2) and private" );
assert_true( $active_toks === $total_tasks, "All {$total_tasks} tasks have an active persistent tsk_ token" );

// 2. Existing dsn_ token preserved.
$dsn_count = (int) $wpdb->get_var( "SELECT COUNT(*) FROM {$wpdb->prefix}neo_pulse_design_tokens WHERE user_id = 2" );
assert_true( $dsn_count >= 1, "Sean's existing persistent dsn_ token is preserved ({$dsn_count})" );

// 3. Isolation: Sean (2) vs Matt (4).
$team_id     = (int) $wpdb->get_var( "SELECT team_id FROM {$tasks_table} LIMIT 1" );
$sean_all    = Neo_Pulse_App_Tasks_Store::list_all_team_tasks( $team_id, 2 );
$matt_all    = Neo_Pulse_App_Tasks_Store::list_all_team_tasks( $team_id, 4 );
$matt_my     = Neo_Pulse_App_Tasks_Store::list_my_tasks( $team_id, 4 );
$matt_pulse  = Neo_Pulse_App_Tasks_Store::list_pulse_assigned_tasks( $team_id, 4 );

assert_true( count( $sean_all ) === $total_tasks, 'Sean sees all his tasks via list_all_team_tasks' );
assert_true( count( $matt_all ) === 0, 'Matt sees 0 of Sean private tasks via list_all_team_tasks' );
assert_true( count( $matt_my ) === 0, 'Matt sees 0 of Sean private/FLO tasks via list_my_tasks' );
assert_true( count( $matt_pulse ) === 0, 'Matt sees 0 of Sean FLO-assigned tasks via list_pulse_assigned_tasks' );

// 4. Per-task tsk_ token scoping + revocation + invalid Bearer fail-fast.
$sample_task = $sean_all[0];
$sample_id   = (int) $sample_task['id'];
$other_id    = (int) $sean_all[1]['id'];
$rotated     = Neo_Pulse_App_Task_Tokens_Store::rotate_for_task( $team_id, $sample_id, 2, 'Isolation test token' );
$raw_token   = $rotated['token'];

assert_true( str_starts_with( $raw_token, 'tsk_' ), 'Rotated token has tsk_ prefix' );
$resolved = Neo_Pulse_App_Task_Tokens_Store::resolve_token( $raw_token );
assert_true( is_array( $resolved ) && (int) $resolved['taskId'] === $sample_id && (int) $resolved['ownerUserId'] === 2, 'tsk_ token resolves to exact taskId and ownerUserId' );

assert_true( Neo_Pulse_App_Tasks_Store::task_visible_to_user( $sample_task, 2, $sample_id ), 'tsk_ token can access its bound task' );
assert_true( ! Neo_Pulse_App_Tasks_Store::task_visible_to_user( $sean_all[1], 2, $sample_id ), 'tsk_ token is blocked from accessing other task IDs' );

// Revoke and re-mint clean active token for sample_id.
Neo_Pulse_App_Task_Tokens_Store::revoke_for_task( $sample_id, 2 );
assert_true( Neo_Pulse_App_Task_Tokens_Store::resolve_token( $raw_token ) === null, 'Revoked tsk_ token immediately fails resolution' );
Neo_Pulse_App_Task_Tokens_Store::ensure_for_task( $team_id, $sample_id, 2 );

// 5. Explicit human assignee visibility (non-owner cannot manage token).
$assigned_task                 = $sample_task;
$assigned_task['assigneeIds']  = array( 4 );
assert_true( Neo_Pulse_App_Tasks_Store::task_visible_to_user( $assigned_task, 4 ), 'Explicitly assigned teammate (Matt) can view assigned task' );
assert_true( ! Neo_Pulse_App_Tasks_Store::can_manage_task_token( $assigned_task, 4 ), 'Non-owner (Matt) cannot rotate/revoke task token' );

// 6. Repo sync excludes private tasks.
$ref = new ReflectionMethod( 'Neo_Pulse_App_Tasks_Repo_Sync', 'collect_by_site' );
$ref->setAccessible( true );
$synced = $ref->invoke( null );
$synced_count = 0;
foreach ( $synced as $site_tasks ) {
	$synced_count += count( $site_tasks );
}
assert_true( $synced_count === 0, 'Tasks_Repo_Sync exports 0 private tasks to shared GitHub tasks.json' );

echo "ALL ISOLATION AND TOKEN CHECKS PASSED.\n";
