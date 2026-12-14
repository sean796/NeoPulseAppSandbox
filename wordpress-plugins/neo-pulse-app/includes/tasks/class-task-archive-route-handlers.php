<?php
/**
 * /api/teams/{id}/tasks/archive* route handlers.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Task_Archive_Route_Handlers {

	/**
	 * @param array<string,mixed> $body
	 */
	public static function dispatch( int $team_id, string $sub, string $method, array $body, int $user_id, ?int $scoped_task_id = null ): bool {
		Neo_Pulse_App_Task_Archive_Store::install_tables();

		if ( $scoped_task_id !== null && $scoped_task_id > 0 && strpos( $sub, 'archive' ) !== false ) {
			Neo_Pulse_App_Api_Dispatcher::send_json( array( 'ok' => false, 'error' => 'Task-scoped token cannot manage archives' ), 403 );
			return true;
		}

		if ( $sub === 'archive' && $method === 'GET' ) {
			$query = array(
				'from' => isset( $_GET['from'] ) ? sanitize_text_field( (string) wp_unslash( $_GET['from'] ) ) : '',
				'to'   => isset( $_GET['to'] ) ? sanitize_text_field( (string) wp_unslash( $_GET['to'] ) ) : '',
			);
			Neo_Pulse_App_Api_Dispatcher::send_json(
				array(
					'ok'       => true,
					'archives' => Neo_Pulse_App_Task_Archive_Store::list_archives( $team_id, $user_id, $query ),
					'zips'     => Neo_Pulse_App_Task_Archive_Zip::list_zips( $team_id, $user_id ),
				)
			);
			return true;
		}

		if ( $sub === 'archive' && $method === 'POST' ) {
			$completed = ! empty( $body['completed'] );
			$site_id   = isset( $body['siteId'] ) ? trim( (string) $body['siteId'] ) : '';
			if ( $completed && $site_id !== '' ) {
				$result = Neo_Pulse_App_Task_Archive_Store::archive_completed_for_site( $team_id, $user_id, $site_id );
			} elseif ( $completed ) {
				$result = Neo_Pulse_App_Task_Archive_Store::archive_completed( $team_id, $user_id );
			} else {
				$ids = array();
				if ( isset( $body['taskIds'] ) && is_array( $body['taskIds'] ) ) {
					foreach ( $body['taskIds'] as $raw ) {
						$ids[] = (int) $raw;
					}
				}
				if ( count( $ids ) === 0 ) {
					Neo_Pulse_App_Api_Dispatcher::send_json( array( 'ok' => false, 'error' => 'taskIds required' ), 400 );
					return true;
				}
				$result = Neo_Pulse_App_Task_Archive_Store::archive_tasks( $team_id, $ids, $user_id );
			}
			self::sync_archived_sites( $result['archived'] ?? array() );
			Neo_Pulse_App_Api_Dispatcher::send_json( $result, ! empty( $result['ok'] ) ? 200 : 400 );
			return true;
		}

		if ( $sub === 'archive/compact' && $method === 'POST' ) {
			$result = Neo_Pulse_App_Task_Archive_Zip::compact_due( $team_id );
			Neo_Pulse_App_Api_Dispatcher::send_json( $result, ! empty( $result['ok'] ) ? 200 : 500 );
			return true;
		}

		if ( preg_match( '#^archive/(\d+)$#', $sub, $m ) && $method === 'GET' ) {
			$archive = Neo_Pulse_App_Task_Archive_Store::get_archive( $team_id, (int) $m[1], $user_id );
			if ( ! $archive ) {
				Neo_Pulse_App_Api_Dispatcher::send_json( array( 'ok' => false, 'error' => 'Not found' ), 404 );
				return true;
			}
			Neo_Pulse_App_Api_Dispatcher::send_json( array( 'ok' => true, 'archive' => $archive ) );
			return true;
		}

		if ( preg_match( '#^archive/(\d+)/restore$#', $sub, $m ) && $method === 'POST' ) {
			$task = Neo_Pulse_App_Task_Archive_Store::restore_archive( $team_id, (int) $m[1], $user_id );
			if ( ! $task ) {
				Neo_Pulse_App_Api_Dispatcher::send_json( array( 'ok' => false, 'error' => 'Not found' ), 404 );
				return true;
			}
			if ( class_exists( 'Neo_Pulse_App_Tasks_Repo_Sync' ) ) {
				Neo_Pulse_App_Tasks_Repo_Sync::sync_sites_quiet( Neo_Pulse_App_Tasks_Repo_Sync::site_ids_for_payload( $task ) );
			}
			Neo_Pulse_App_Api_Dispatcher::send_json( array( 'ok' => true, 'task' => $task ) );
			return true;
		}

		if ( preg_match( '#^archive/zips/(\d+)$#', $sub, $m ) && $method === 'GET' ) {
			Neo_Pulse_App_Task_Archive_Zip::serve_zip( $team_id, (int) $m[1], $user_id );
			return true;
		}

		if ( preg_match( '#^archive/zips/(\d+)/manifest$#', $sub, $m ) && $method === 'GET' ) {
			$manifest = Neo_Pulse_App_Task_Archive_Zip::read_manifest( $team_id, (int) $m[1], $user_id );
			if ( ! is_array( $manifest ) ) {
				Neo_Pulse_App_Api_Dispatcher::send_json( array( 'ok' => false, 'error' => 'Not found' ), 404 );
				return true;
			}
			Neo_Pulse_App_Api_Dispatcher::send_json( array( 'ok' => true, 'tasks' => $manifest ) );
			return true;
		}

		if ( preg_match( '#^archive/zips/(\d+)/tasks/(\d+)$#', $sub, $m ) && $method === 'GET' ) {
			$snapshot = Neo_Pulse_App_Task_Archive_Zip::read_zip_task( $team_id, (int) $m[1], (int) $m[2], $user_id );
			if ( ! $snapshot ) {
				Neo_Pulse_App_Api_Dispatcher::send_json( array( 'ok' => false, 'error' => 'Not found' ), 404 );
				return true;
			}
			$task = is_array( $snapshot['task'] ?? null ) ? $snapshot['task'] : null;
			if ( ! is_array( $task ) || ! Neo_Pulse_App_Tasks_Store::task_visible_to_user( $task, $user_id ) ) {
				Neo_Pulse_App_Api_Dispatcher::send_json( array( 'ok' => false, 'error' => 'Not found' ), 404 );
				return true;
			}
			Neo_Pulse_App_Api_Dispatcher::send_json( array( 'ok' => true, 'snapshot' => $snapshot ) );
			return true;
		}

		if ( preg_match( '#^tasks/(\d+)/archive$#', $sub, $m ) && $method === 'POST' ) {
			$archive = Neo_Pulse_App_Task_Archive_Store::archive_task( $team_id, (int) $m[1], $user_id );
			if ( ! $archive ) {
				Neo_Pulse_App_Api_Dispatcher::send_json( array( 'ok' => false, 'error' => 'Could not archive task' ), 400 );
				return true;
			}
			self::sync_archived_sites( array( $archive ) );
			Neo_Pulse_App_Api_Dispatcher::send_json( array( 'ok' => true, 'archive' => $archive ) );
			return true;
		}

		return false;
	}

	/**
	 * @param array<int,array<string,mixed>> $archives
	 */
	private static function sync_archived_sites( array $archives ): void {
		if ( ! class_exists( 'Neo_Pulse_App_Tasks_Repo_Sync' ) ) {
			return;
		}
		$site_ids = array();
		foreach ( $archives as $archive ) {
			$task = is_array( $archive['task'] ?? null ) ? $archive['task'] : $archive;
			if ( is_array( $task ) ) {
				$site_ids = array_merge( $site_ids, Neo_Pulse_App_Tasks_Repo_Sync::site_ids_for_payload( $task ) );
			}
		}
		Neo_Pulse_App_Tasks_Repo_Sync::sync_sites_quiet( $site_ids );
	}
}
