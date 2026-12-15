<?php
/**
 * Task archive snapshots and 1-year live retention.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Task_Archive_Store {

	const RETENTION_DAYS = 365;

	public static function install_tables(): void {
		global $wpdb;
		require_once ABSPATH . 'wp-admin/includes/upgrade.php';

		$charset  = $wpdb->get_charset_collate();
		$archives = $wpdb->prefix . 'neo_pulse_team_task_archives';
		$zips     = $wpdb->prefix . 'neo_pulse_team_task_archive_zips';

		dbDelta(
			"CREATE TABLE {$archives} (
				id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
				team_id bigint(20) unsigned NOT NULL,
				task_id bigint(20) unsigned NOT NULL,
				project_id bigint(20) unsigned NOT NULL DEFAULT 0,
				parent_task_id bigint(20) unsigned NOT NULL DEFAULT 0,
				owner_user_id bigint(20) unsigned NOT NULL DEFAULT 0,
				visibility varchar(16) NOT NULL DEFAULT 'private',
				title varchar(512) NOT NULL DEFAULT '',
				status varchar(32) NOT NULL DEFAULT 'todo',
				archived_by bigint(20) unsigned NOT NULL DEFAULT 0,
				archived_at datetime NOT NULL,
				completed_at datetime DEFAULT NULL,
				period_key varchar(8) NOT NULL DEFAULT '',
				scope_key varchar(64) NOT NULL DEFAULT 'private-u0',
				snapshot_json longtext NOT NULL,
				PRIMARY KEY (id),
				UNIQUE KEY team_task (team_id, task_id),
				KEY team_archived (team_id, archived_at),
				KEY team_period_scope (team_id, period_key, scope_key)
			) {$charset};"
		);

		dbDelta(
			"CREATE TABLE {$zips} (
				id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
				team_id bigint(20) unsigned NOT NULL,
				period_key varchar(8) NOT NULL DEFAULT '',
				scope_key varchar(64) NOT NULL DEFAULT 'private-u0',
				storage_path varchar(512) NOT NULL,
				task_count int(11) NOT NULL DEFAULT 0,
				byte_size bigint(20) unsigned NOT NULL DEFAULT 0,
				original_byte_size bigint(20) unsigned NOT NULL DEFAULT 0,
				created_at datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
				PRIMARY KEY (id),
				KEY team_period (team_id, period_key)
			) {$charset};"
		);
	}

	/**
	 * @param array<string,mixed> $task
	 */
	public static function scope_key_for_task( array $task ): string {
		$visibility = Neo_Pulse_App_Tasks_Store::normalize_visibility( $task['visibility'] ?? 'private' );
		if ( $visibility === 'shared' ) {
			return 'shared';
		}
		return 'private-u' . (int) ( $task['ownerUserId'] ?? 0 );
	}

	public static function zip_visible_to_user( string $scope_key, int $viewer_user_id ): bool {
		if ( $viewer_user_id <= 0 ) {
			return false;
		}
		if ( $scope_key === 'shared' ) {
			return true;
		}
		if ( strpos( $scope_key, 'private-u' ) !== 0 ) {
			return false;
		}
		$owner_id = (int) substr( $scope_key, 9 );
		return $owner_id > 0 && $owner_id === $viewer_user_id;
	}

	/**
	 * @return array<string,mixed>|null
	 */
	public static function archive_task( int $team_id, int $task_id, int $user_id ): ?array {
		$row = self::get_task_row( $team_id, $task_id );
		if ( ! $row ) {
			return null;
		}
		if ( ! empty( $row['archived_at'] ) ) {
			return self::get_archive_by_task( $team_id, $task_id );
		}

		$task = Neo_Pulse_App_Tasks_Store::get_task( $team_id, $task_id );
		if ( ! is_array( $task ) || ! Neo_Pulse_App_Tasks_Store::task_visible_to_user( $task, $user_id ) ) {
			return null;
		}

		$snapshot = self::build_snapshot( $team_id, $task );
		$now      = gmdate( 'Y-m-d H:i:s' );
		$encoded  = wp_json_encode( $snapshot, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES );
		if ( ! is_string( $encoded ) || $encoded === '' ) {
			return null;
		}

		global $wpdb;
		$archives = $wpdb->prefix . 'neo_pulse_team_task_archives';
		$inserted = $wpdb->insert(
			$archives,
			array(
				'team_id'        => $team_id,
				'task_id'        => $task_id,
				'project_id'     => (int) ( $task['projectId'] ?? 0 ),
				'parent_task_id' => (int) ( $task['parentTaskId'] ?? 0 ),
				'owner_user_id'  => (int) ( $task['ownerUserId'] ?? 0 ),
				'visibility'     => Neo_Pulse_App_Tasks_Store::normalize_visibility( $task['visibility'] ?? 'private' ),
				'title'          => substr( (string) ( $task['title'] ?? '' ), 0, 512 ),
				'status'         => (string) ( $task['status'] ?? 'todo' ),
				'archived_by'    => $user_id,
				'archived_at'    => $now,
				'completed_at'   => ! empty( $task['completedAt'] ) ? (string) $task['completedAt'] : null,
				'period_key'     => substr( str_replace( '-', '', substr( $now, 0, 7 ) ), 0, 6 ),
				'scope_key'      => self::scope_key_for_task( $task ),
				'snapshot_json'  => $encoded,
			),
			array( '%d', '%d', '%d', '%d', '%d', '%s', '%s', '%s', '%d', '%s', '%s', '%s', '%s', '%s' )
		);
		if ( $inserted === false ) {
			return null;
		}

		self::set_archived_at( $team_id, $task_id, $now );
		Neo_Pulse_App_Tasks_Store::cancel_live_work_for_task( $team_id, $task_id );

		foreach ( self::child_ids( $team_id, $task_id ) as $child_id ) {
			self::archive_task( $team_id, $child_id, $user_id );
		}

		return self::get_archive_by_task( $team_id, $task_id );
	}

	/**
	 * @param array<int,int> $task_ids
	 * @return array<string,mixed>
	 */
	public static function archive_tasks( int $team_id, array $task_ids, int $user_id ): array {
		$archived = array();
		$failed   = array();
		foreach ( $task_ids as $raw_id ) {
			$task_id = (int) $raw_id;
			if ( $task_id <= 0 ) {
				continue;
			}
			$row = self::archive_task( $team_id, $task_id, $user_id );
			if ( is_array( $row ) ) {
				$archived[] = $row;
			} else {
				$failed[] = $task_id;
			}
		}
		return array(
			'ok'       => count( $failed ) === 0,
			'archived' => $archived,
			'failed'   => $failed,
		);
	}

	/**
	 * @return array<string,mixed>
	 */
	public static function archive_completed( int $team_id, int $user_id ): array {
		return self::archive_completed_matching( $team_id, $user_id, '' );
	}

	/**
	 * @return array<string,mixed>
	 */
	public static function archive_completed_for_site( int $team_id, int $user_id, string $site_id ): array {
		$site_id = trim( $site_id );
		if ( $site_id === '' ) {
			return array(
				'ok'       => false,
				'error'    => 'siteId required',
				'archived' => array(),
				'failed'   => array(),
			);
		}
		return self::archive_completed_matching( $team_id, $user_id, $site_id );
	}

	public static function archive_completed_all_teams(): void {
		global $wpdb;
		$teams = $wpdb->get_col( 'SELECT id FROM ' . $wpdb->prefix . 'neo_pulse_teams ORDER BY id ASC' );
		foreach ( is_array( $teams ) ? $teams : array() as $raw_team ) {
			$team_id = (int) $raw_team;
			if ( $team_id <= 0 ) {
				continue;
			}
			$table = $wpdb->prefix . 'neo_pulse_team_tasks';
			$rows  = $wpdb->get_results(
				$wpdb->prepare(
					"SELECT id, owner_user_id FROM {$table} WHERE team_id = %d AND parent_task_id = 0 AND status = 'done' AND archived_at IS NULL ORDER BY id ASC",
					$team_id
				),
				ARRAY_A
			);
			$site_ids = array();
			foreach ( is_array( $rows ) ? $rows : array() as $row ) {
				$task_id = (int) ( $row['id'] ?? 0 );
				$user_id = (int) ( $row['owner_user_id'] ?? 0 );
				if ( $task_id <= 0 || $user_id <= 0 ) {
					continue;
				}
				$task = Neo_Pulse_App_Tasks_Store::get_task( $team_id, $task_id );
				if ( ! is_array( $task ) || self::completed_task_still_in_phase( $task ) ) {
					continue;
				}
				$archive = self::archive_task( $team_id, $task_id, $user_id );
				if ( ! is_array( $archive ) ) {
					continue;
				}
				$task = is_array( $archive['task'] ?? null ) ? $archive['task'] : $archive;
				if ( class_exists( 'Neo_Pulse_App_Tasks_Repo_Sync' ) && is_array( $task ) ) {
					$site_ids = array_merge( $site_ids, Neo_Pulse_App_Tasks_Repo_Sync::site_ids_for_payload( $task ) );
				}
			}
			if ( class_exists( 'Neo_Pulse_App_Tasks_Repo_Sync' ) && count( $site_ids ) > 0 ) {
				Neo_Pulse_App_Tasks_Repo_Sync::sync_sites_quiet( $site_ids );
			}
		}
	}

	/**
	 * @return array<string,mixed>
	 */
	private static function archive_completed_matching( int $team_id, int $user_id, string $site_id ): array {
		global $wpdb;
		$table = $wpdb->prefix . 'neo_pulse_team_tasks';
		$ids   = $wpdb->get_col(
			$wpdb->prepare(
				"SELECT id FROM {$table} WHERE team_id = %d AND parent_task_id = 0 AND status = 'done' AND archived_at IS NULL ORDER BY id ASC",
				$team_id
			)
		);
		$visible = array();
		foreach ( is_array( $ids ) ? $ids : array() as $raw_id ) {
			$task = Neo_Pulse_App_Tasks_Store::get_task( $team_id, (int) $raw_id );
			if ( ! is_array( $task ) || ! Neo_Pulse_App_Tasks_Store::task_visible_to_user( $task, $user_id ) ) {
				continue;
			}
			if ( $site_id !== '' && ! self::task_belongs_to_site( $task, $site_id ) ) {
				continue;
			}
			if ( self::completed_task_still_in_phase( $task ) ) {
				continue;
			}
			$visible[] = (int) $raw_id;
		}
		return self::archive_tasks( $team_id, $visible, $user_id );
	}

	/**
	 * Done tasks stay on the live Tasks board until the tracking phase ends.
	 * Phase clock is the bound stat baseline, or completed_at when no stat is bound.
	 *
	 * @param array<string,mixed> $task
	 */
	public static function completed_task_still_in_phase( array $task ): bool {
		$payload = is_array( $task['payload'] ?? null ) ? $task['payload'] : array();
		$tracked = is_array( $payload['trackedStat'] ?? null ) ? $payload['trackedStat'] : null;
		$start   = '';
		if ( is_array( $tracked ) ) {
			$baseline = is_array( $tracked['baseline'] ?? null ) ? $tracked['baseline'] : array();
			$start    = trim( (string) ( $baseline['recordedAt'] ?? '' ) );
		}
		if ( $start === '' ) {
			$start = trim( (string) ( $task['completedAt'] ?? '' ) );
		}
		$ts = $start !== '' ? strtotime( $start ) : false;
		if ( ! is_int( $ts ) ) {
			return true;
		}
		$phase_days = class_exists( 'Neo_Pulse_App_Task_Stat_Correlator' )
			? (int) Neo_Pulse_App_Task_Stat_Correlator::BASELINE_DAYS
			: 28;
		$elapsed = (int) floor( ( time() - $ts ) / DAY_IN_SECONDS );
		return $elapsed < $phase_days;
	}

	/**
	 * @param array<string,mixed> $task
	 */
	private static function task_belongs_to_site( array $task, string $site_id ): bool {
		if ( trim( (string) ( $task['wordpressSiteId'] ?? '' ) ) === $site_id ) {
			return true;
		}
		$ids = isset( $task['wordpressSiteIds'] ) && is_array( $task['wordpressSiteIds'] ) ? $task['wordpressSiteIds'] : array();
		foreach ( $ids as $raw_id ) {
			if ( trim( (string) $raw_id ) === $site_id ) {
				return true;
			}
		}
		return false;
	}

	/**
	 * @return array<string,mixed>|null
	 */
	public static function restore_archive( int $team_id, int $archive_id, int $user_id ): ?array {
		$row = self::get_archive_row( $team_id, $archive_id );
		if ( ! $row ) {
			return null;
		}
		$task = self::snapshot_task( $row );
		if ( ! is_array( $task ) || ! Neo_Pulse_App_Tasks_Store::task_visible_to_user( $task, $user_id ) ) {
			return null;
		}

		$task_id = (int) $row['task_id'];
		self::set_archived_at( $team_id, $task_id, null );

		global $wpdb;
		$archives = $wpdb->prefix . 'neo_pulse_team_task_archives';
		$wpdb->delete( $archives, array( 'id' => $archive_id, 'team_id' => $team_id ), array( '%d', '%d' ) );

		$parent_id = (int) ( $row['parent_task_id'] ?? 0 );
		if ( $parent_id <= 0 ) {
			$children = $wpdb->get_results(
				$wpdb->prepare(
					"SELECT id, task_id FROM {$archives} WHERE team_id = %d AND parent_task_id = %d",
					$team_id,
					$task_id
				),
				ARRAY_A
			);
			if ( is_array( $children ) ) {
				foreach ( $children as $child ) {
					$child_task_id = (int) ( $child['task_id'] ?? 0 );
					$child_id      = (int) ( $child['id'] ?? 0 );
					if ( $child_task_id > 0 ) {
						self::set_archived_at( $team_id, $child_task_id, null );
					}
					if ( $child_id > 0 ) {
						$wpdb->delete( $archives, array( 'id' => $child_id, 'team_id' => $team_id ), array( '%d', '%d' ) );
					}
				}
			}
		}

		return Neo_Pulse_App_Tasks_Store::get_task( $team_id, $task_id );
	}

	/**
	 * @return array<int,array<string,mixed>>
	 */
	public static function list_archives( int $team_id, int $viewer_user_id, array $query = array() ): array {
		global $wpdb;
		$table = $wpdb->prefix . 'neo_pulse_team_task_archives';
		$sql   = "SELECT * FROM {$table} WHERE team_id = %d AND parent_task_id = 0";
		$args  = array( $team_id );

		$from = isset( $query['from'] ) ? sanitize_text_field( (string) $query['from'] ) : '';
		$to   = isset( $query['to'] ) ? sanitize_text_field( (string) $query['to'] ) : '';
		if ( $from !== '' && $to !== '' ) {
			$sql   .= ' AND status = %s AND DATE(COALESCE(completed_at, archived_at)) >= %s AND DATE(COALESCE(completed_at, archived_at)) <= %s';
			$args[] = 'done';
			$args[] = $from;
			$args[] = $to;
		}
		$sql .= ' ORDER BY archived_at DESC, id DESC';

		$rows = $wpdb->get_results( $wpdb->prepare( $sql, $args ), ARRAY_A );
		if ( ! is_array( $rows ) ) {
			return array();
		}

		$out = array();
		foreach ( $rows as $row ) {
			$formatted = self::format_archive( $row, false );
			if ( ! $formatted ) {
				continue;
			}
			$task = self::snapshot_task( $row );
			if ( ! is_array( $task ) || ! Neo_Pulse_App_Tasks_Store::task_visible_to_user( $task, $viewer_user_id ) ) {
				continue;
			}
			$out[] = $formatted;
		}
		return $out;
	}

	/**
	 * @return array<string,mixed>|null
	 */
	public static function get_archive( int $team_id, int $archive_id, int $viewer_user_id ): ?array {
		$row = self::get_archive_row( $team_id, $archive_id );
		if ( ! $row ) {
			return null;
		}
		$task = self::snapshot_task( $row );
		if ( ! is_array( $task ) || ! Neo_Pulse_App_Tasks_Store::task_visible_to_user( $task, $viewer_user_id ) ) {
			return null;
		}
		return self::format_archive( $row, true );
	}

	private static function set_archived_at( int $team_id, int $task_id, ?string $archived_at ): void {
		global $wpdb;
		$table = $wpdb->prefix . 'neo_pulse_team_tasks';
		$now   = gmdate( 'Y-m-d H:i:s' );
		if ( $archived_at === null ) {
			$wpdb->query(
				$wpdb->prepare(
					"UPDATE {$table} SET archived_at = NULL, updated_at = %s WHERE id = %d AND team_id = %d",
					$now,
					$task_id,
					$team_id
				)
			);
			return;
		}
		$wpdb->update(
			$table,
			array( 'archived_at' => $archived_at, 'updated_at' => $now ),
			array( 'id' => $task_id, 'team_id' => $team_id ),
			array( '%s', '%s' ),
			array( '%d', '%d' )
		);
	}

	/**
	 * @return array<int,int>
	 */
	private static function child_ids( int $team_id, int $parent_task_id ): array {
		global $wpdb;
		$table = $wpdb->prefix . 'neo_pulse_team_tasks';
		$ids   = $wpdb->get_col(
			$wpdb->prepare(
				"SELECT id FROM {$table} WHERE team_id = %d AND parent_task_id = %d AND archived_at IS NULL",
				$team_id,
				$parent_task_id
			)
		);
		return is_array( $ids ) ? array_map( 'intval', $ids ) : array();
	}

	/**
	 * @param array<string,mixed> $task
	 * @return array<string,mixed>
	 */
	private static function build_snapshot( int $team_id, array $task ): array {
		$task_id  = (int) ( $task['id'] ?? 0 );
		$subtasks = array();
		foreach ( Neo_Pulse_App_Tasks_Store::list_subtasks( $team_id, $task_id ) as $sub ) {
			if ( ! is_array( $sub ) ) {
				continue;
			}
			$sub_id     = (int) ( $sub['id'] ?? 0 );
			$subtasks[] = array(
				'task'  => $sub,
				'notes' => Neo_Pulse_App_Tasks_Store::list_notes( $team_id, $sub_id ),
				'files' => Neo_Pulse_App_Tasks_Assets::list_for_task( $team_id, $sub_id ),
			);
		}
		return array(
			'task'     => $task,
			'notes'    => Neo_Pulse_App_Tasks_Store::list_notes( $team_id, $task_id ),
			'files'    => Neo_Pulse_App_Tasks_Assets::list_for_task( $team_id, $task_id ),
			'subtasks' => $subtasks,
		);
	}

	/**
	 * @return array<string,mixed>|null
	 */
	private static function get_task_row( int $team_id, int $task_id ): ?array {
		global $wpdb;
		$table = $wpdb->prefix . 'neo_pulse_team_tasks';
		$row   = $wpdb->get_row(
			$wpdb->prepare( "SELECT * FROM {$table} WHERE id = %d AND team_id = %d", $task_id, $team_id ),
			ARRAY_A
		);
		return is_array( $row ) ? $row : null;
	}

	/**
	 * @return array<string,mixed>|null
	 */
	private static function get_archive_row( int $team_id, int $archive_id ): ?array {
		global $wpdb;
		$table = $wpdb->prefix . 'neo_pulse_team_task_archives';
		$row   = $wpdb->get_row(
			$wpdb->prepare( "SELECT * FROM {$table} WHERE id = %d AND team_id = %d", $archive_id, $team_id ),
			ARRAY_A
		);
		return is_array( $row ) ? $row : null;
	}

	/**
	 * @return array<string,mixed>|null
	 */
	private static function get_archive_by_task( int $team_id, int $task_id ): ?array {
		global $wpdb;
		$table = $wpdb->prefix . 'neo_pulse_team_task_archives';
		$row   = $wpdb->get_row(
			$wpdb->prepare( "SELECT * FROM {$table} WHERE team_id = %d AND task_id = %d", $team_id, $task_id ),
			ARRAY_A
		);
		return is_array( $row ) ? self::format_archive( $row, false ) : null;
	}

	/**
	 * @param array<string,mixed> $row
	 * @return array<string,mixed>|null
	 */
	private static function snapshot_task( array $row ): ?array {
		$snapshot = Neo_Pulse_App_Tasks_Store::decode_payload( (string) ( $row['snapshot_json'] ?? '' ) );
		$task     = is_array( $snapshot['task'] ?? null ) ? $snapshot['task'] : null;
		return is_array( $task ) ? $task : null;
	}

	/**
	 * @param array<string,mixed> $row
	 * @return array<string,mixed>|null
	 */
	private static function format_archive( array $row, bool $include_snapshot ): ?array {
		$archived_at = (string) ( $row['archived_at'] ?? '' );
		$snapshot    = Neo_Pulse_App_Tasks_Store::decode_payload( (string) ( $row['snapshot_json'] ?? '' ) );
		$task        = is_array( $snapshot['task'] ?? null ) ? $snapshot['task'] : null;
		if ( is_array( $task ) ) {
			$task = self::hydrate_task_doc_links_from_notes( $task, is_array( $snapshot['notes'] ?? null ) ? $snapshot['notes'] : array() );
		}
		$out         = array(
			'id'               => (int) $row['id'],
			'teamId'           => (int) $row['team_id'],
			'taskId'           => (int) $row['task_id'],
			'projectId'        => (int) ( $row['project_id'] ?? 0 ),
			'parentTaskId'     => (int) ( $row['parent_task_id'] ?? 0 ),
			'ownerUserId'      => (int) ( $row['owner_user_id'] ?? 0 ),
			'visibility'       => Neo_Pulse_App_Tasks_Store::normalize_visibility( $row['visibility'] ?? 'private' ),
			'title'            => (string) ( $row['title'] ?? '' ),
			'status'           => (string) ( $row['status'] ?? 'todo' ),
			'archivedBy'       => (int) ( $row['archived_by'] ?? 0 ),
			'archivedAt'       => $archived_at,
			'completedAt'      => $row['completed_at'],
			'periodKey'        => (string) ( $row['period_key'] ?? '' ),
			'scopeKey'         => (string) ( $row['scope_key'] ?? '' ),
			'daysRemaining'    => self::days_remaining( $archived_at ),
			'projectTitle'     => is_array( $task ) ? (string) ( $task['projectTitle'] ?? '' ) : '',
			'wordpressSiteId'  => is_array( $task ) ? (string) ( $task['wordpressSiteId'] ?? '' ) : '',
			'wordpressSiteIds' => is_array( $task ) && isset( $task['wordpressSiteIds'] ) && is_array( $task['wordpressSiteIds'] )
				? array_map( 'strval', $task['wordpressSiteIds'] )
				: array(),
		);
		if ( $include_snapshot ) {
			$out['snapshot'] = $snapshot;
		}
		if ( is_array( $task ) ) {
			$out['task'] = $task;
		}
		return $out;
	}

	/**
	 * Ensure archived tasks whose Google Doc URL lives only in a note still expose it in task.links.
	 *
	 * @param array<string,mixed>      $task
	 * @param array<int,mixed>         $notes
	 * @return array<string,mixed>
	 */
	private static function hydrate_task_doc_links_from_notes( array $task, array $notes ): array {
		$links = isset( $task['links'] ) && is_array( $task['links'] ) ? $task['links'] : array();
		foreach ( $links as $entry ) {
			$url = is_array( $entry ) ? strtolower( (string) ( $entry['url'] ?? '' ) ) : '';
			if ( strpos( $url, 'docs.google.com' ) !== false ) {
				return $task;
			}
		}
		foreach ( array_reverse( $notes ) as $note ) {
			if ( ! is_array( $note ) ) {
				continue;
			}
			$body = (string) ( $note['body'] ?? '' );
			if ( stripos( $body, 'docs.google.com' ) === false && stripos( $body, 'drive.google.com' ) === false ) {
				continue;
			}
			$tokens = preg_split( '/[\s<>"\'()\[\]]+/', $body );
			if ( ! is_array( $tokens ) ) {
				continue;
			}
			foreach ( $tokens as $token ) {
				$clean = rtrim( (string) $token, '.,;:!?' );
				$lower = strtolower( $clean );
				if ( ( strpos( $lower, 'https://docs.google.com/' ) === 0 || strpos( $lower, 'https://drive.google.com/' ) === 0 ) ) {
					$links[]       = array( 'url' => $clean, 'label' => 'Google Doc' );
					$task['links'] = $links;
					return $task;
				}
			}
		}
		return $task;
	}

	private static function days_remaining( string $archived_at ): int {
		$ts = strtotime( $archived_at . ' UTC' );
		if ( ! is_int( $ts ) ) {
			return 0;
		}
		$end  = $ts + ( self::RETENTION_DAYS * DAY_IN_SECONDS );
		$left = (int) ceil( ( $end - time() ) / DAY_IN_SECONDS );
		return $left > 0 ? $left : 0;
	}
}
