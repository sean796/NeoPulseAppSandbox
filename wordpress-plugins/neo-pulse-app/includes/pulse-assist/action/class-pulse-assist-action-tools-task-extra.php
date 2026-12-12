<?php
/**
 * Extra team-task tools for Pulse Assist: notes, subtasks, archive, delete, correlate.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Pulse_Assist_Action_Tools_Task_Extra {

	public static function is_extra_tool( string $tool_id ): bool {
		return in_array(
			sanitize_key( $tool_id ),
			array(
				'tasks_list_notes',
				'tasks_add_note',
				'tasks_create_subtask',
				'tasks_archive',
				'tasks_delete',
				'tasks_correlate_stat',
			),
			true
		);
	}

	/**
	 * @param array<string,mixed> $args
	 * @param array<string,mixed> $body
	 * @return array<string,mixed>
	 */
	public static function run( string $tool_id, array $args, array $body, int $user_id ): array {
		$team_id = Neo_Pulse_App_Pulse_Assist_Action_Tools_Tasks::resolve_team_id( $body );
		if ( $team_id <= 0 ) {
			return array( 'ok' => false, 'error' => 'Team context is required for task actions.' );
		}
		$membership = Neo_Pulse_App_Teams_Store::get_membership( $team_id, $user_id );
		if ( ! is_array( $membership ) ) {
			return array( 'ok' => false, 'error' => 'You are not a member of this team.' );
		}

		switch ( sanitize_key( $tool_id ) ) {
			case 'tasks_list_notes':
				return self::list_notes( $team_id, $args );
			case 'tasks_add_note':
				return self::add_note( $team_id, $user_id, $args );
			case 'tasks_create_subtask':
				return self::create_subtask( $team_id, $user_id, $args );
			case 'tasks_archive':
				return self::archive( $team_id, $user_id, $args );
			case 'tasks_delete':
				return self::delete_task( $team_id, $args );
			case 'tasks_correlate_stat':
				return self::correlate( $team_id, $args );
			default:
				return array( 'ok' => false, 'error' => 'Unknown task extra tool.' );
		}
	}

	public static function correlate_created( int $team_id, int $task_id ): void {
		if ( $team_id <= 0 || $task_id <= 0 ) {
			return;
		}
		Neo_Pulse_App_Task_Stat_Correlator::correlate_task( $team_id, $task_id );
	}

	/**
	 * @param array<string,mixed> $args
	 * @return array<string,mixed>
	 */
	private static function list_notes( int $team_id, array $args ): array {
		$task_id = (int) ( $args['taskId'] ?? 0 );
		if ( $task_id <= 0 ) {
			return array( 'ok' => false, 'error' => 'taskId is required.' );
		}
		return array(
			'ok'    => true,
			'notes' => Neo_Pulse_App_Tasks_Store::list_notes( $team_id, $task_id ),
		);
	}

	/**
	 * @param array<string,mixed> $args
	 * @return array<string,mixed>
	 */
	private static function add_note( int $team_id, int $user_id, array $args ): array {
		$task_id = (int) ( $args['taskId'] ?? 0 );
		if ( $task_id <= 0 ) {
			return array( 'ok' => false, 'error' => 'taskId is required.' );
		}
		$note = Neo_Pulse_App_Tasks_Store::add_note( $team_id, $task_id, $user_id, $args );
		if ( ! $note ) {
			return array( 'ok' => false, 'error' => 'Could not add note.' );
		}
		return array( 'ok' => true, 'note' => $note );
	}

	/**
	 * @param array<string,mixed> $args
	 * @return array<string,mixed>
	 */
	private static function create_subtask( int $team_id, int $user_id, array $args ): array {
		$parent_id = (int) ( $args['parentTaskId'] ?? $args['taskId'] ?? 0 );
		if ( $parent_id <= 0 ) {
			return array( 'ok' => false, 'error' => 'parentTaskId is required.' );
		}
		$parent = Neo_Pulse_App_Tasks_Store::get_task( $team_id, $parent_id );
		if ( ! $parent ) {
			return array( 'ok' => false, 'error' => 'Parent task not found.' );
		}
		$payload = array_merge(
			$args,
			array( 'parentTaskId' => $parent_id )
		);
		$task = Neo_Pulse_App_Tasks_Store::create_task( $team_id, (int) $parent['projectId'], $user_id, $payload );
		if ( ! $task ) {
			return array( 'ok' => false, 'error' => 'Could not create subtask.' );
		}
		self::correlate_created( $team_id, (int) ( $task['id'] ?? 0 ) );
		return array(
			'ok'        => true,
			'task'      => $task,
			'projectId' => (int) $parent['projectId'],
		);
	}

	/**
	 * @param array<string,mixed> $args
	 * @return array<string,mixed>
	 */
	private static function archive( int $team_id, int $user_id, array $args ): array {
		$task_id = (int) ( $args['taskId'] ?? 0 );
		if ( $task_id <= 0 ) {
			return array( 'ok' => false, 'error' => 'taskId is required.' );
		}
		$row = Neo_Pulse_App_Task_Archive_Store::archive_task( $team_id, $task_id, $user_id );
		if ( ! $row ) {
			return array( 'ok' => false, 'error' => 'Could not archive task.' );
		}
		return array( 'ok' => true, 'archive' => $row );
	}

	/**
	 * @param array<string,mixed> $args
	 * @return array<string,mixed>
	 */
	private static function delete_task( int $team_id, array $args ): array {
		$task_id = (int) ( $args['taskId'] ?? 0 );
		if ( $task_id <= 0 ) {
			return array( 'ok' => false, 'error' => 'taskId is required.' );
		}
		if ( empty( $args['confirm'] ) ) {
			return array( 'ok' => false, 'error' => 'Delete requires confirm true.' );
		}
		$ok = Neo_Pulse_App_Tasks_Store::delete_task( $team_id, $task_id );
		if ( ! $ok ) {
			return array( 'ok' => false, 'error' => 'Could not delete task.' );
		}
		return array( 'ok' => true, 'deletedTaskId' => $task_id );
	}

	/**
	 * @param array<string,mixed> $args
	 * @return array<string,mixed>
	 */
	private static function correlate( int $team_id, array $args ): array {
		$task_id = (int) ( $args['taskId'] ?? 0 );
		if ( $task_id <= 0 ) {
			return array( 'ok' => false, 'error' => 'taskId is required.' );
		}
		$result = Neo_Pulse_App_Task_Stat_Correlator::correlate_task( $team_id, $task_id, ! empty( $args['force'] ) );
		if ( empty( $result['ok'] ) ) {
			return array( 'ok' => false, 'error' => (string) ( $result['error'] ?? 'Could not correlate task stats.' ) );
		}
		return $result;
	}
}
