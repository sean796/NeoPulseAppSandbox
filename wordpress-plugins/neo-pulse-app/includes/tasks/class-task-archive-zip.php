<?php
/**
 * 1-year ZipArchive compaction for archived tasks.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Task_Archive_Zip {

	public static function available(): bool {
		return class_exists( 'ZipArchive' );
	}

	/**
	 * @return array<int,array<string,mixed>>
	 */
	public static function list_zips( int $team_id, int $viewer_user_id ): array {
		global $wpdb;
		$table = $wpdb->prefix . 'neo_pulse_team_task_archive_zips';
		$rows  = $wpdb->get_results(
			$wpdb->prepare(
				"SELECT * FROM {$table} WHERE team_id = %d ORDER BY period_key DESC, id DESC",
				$team_id
			),
			ARRAY_A
		);
		if ( ! is_array( $rows ) ) {
			return array();
		}
		$out = array();
		foreach ( $rows as $row ) {
			$formatted = self::format_zip( $row );
			if ( $formatted && Neo_Pulse_App_Task_Archive_Store::zip_visible_to_user( (string) $formatted['scopeKey'], $viewer_user_id ) ) {
				$out[] = $formatted;
			}
		}
		return $out;
	}

	/**
	 * @return array<string,mixed>
	 */
	public static function compact_due( int $team_id ): array {
		if ( ! self::available() ) {
			return array( 'ok' => false, 'error' => 'PHP ZipArchive is not available', 'compacted' => 0 );
		}

		global $wpdb;
		$table  = $wpdb->prefix . 'neo_pulse_team_task_archives';
		$cutoff = gmdate( 'Y-m-d H:i:s', time() - ( Neo_Pulse_App_Task_Archive_Store::RETENTION_DAYS * DAY_IN_SECONDS ) );
		$rows   = $wpdb->get_results(
			$wpdb->prepare(
				"SELECT * FROM {$table} WHERE team_id = %d AND archived_at <= %s ORDER BY period_key ASC, scope_key ASC, id ASC",
				$team_id,
				$cutoff
			),
			ARRAY_A
		);
		if ( ! is_array( $rows ) || count( $rows ) === 0 ) {
			return array( 'ok' => true, 'compacted' => 0, 'zips' => array() );
		}

		$groups = array();
		foreach ( $rows as $row ) {
			$key              = (string) $row['period_key'] . '|' . (string) $row['scope_key'];
			$groups[ $key ]   = isset( $groups[ $key ] ) ? $groups[ $key ] : array();
			$groups[ $key ][] = $row;
		}

		$zips = array();
		foreach ( $groups as $group ) {
			$result = self::compact_group( $team_id, $group );
			if ( empty( $result['ok'] ) ) {
				return array(
					'ok'        => false,
					'error'     => (string) ( $result['error'] ?? 'Zip compaction failed' ),
					'compacted' => count( $zips ),
					'zips'      => $zips,
				);
			}
			if ( ! empty( $result['zip'] ) && is_array( $result['zip'] ) ) {
				$zips[] = $result['zip'];
			}
		}

		return array( 'ok' => true, 'compacted' => count( $zips ), 'zips' => $zips );
	}

	public static function compact_all_teams(): void {
		if ( ! self::available() ) {
			return;
		}
		global $wpdb;
		$table = $wpdb->prefix . 'neo_pulse_teams';
		$rows  = $wpdb->get_results( "SELECT id FROM {$table} ORDER BY id ASC", ARRAY_A );
		if ( ! is_array( $rows ) ) {
			return;
		}
		foreach ( $rows as $row ) {
			$team_id = (int) ( $row['id'] ?? 0 );
			if ( $team_id <= 0 ) {
				continue;
			}
			$result = self::compact_due( $team_id );
			if ( empty( $result['ok'] ) ) {
				return;
			}
		}
	}

	public static function serve_zip( int $team_id, int $zip_id, int $viewer_user_id ): void {
		$row = self::get_zip_row( $team_id, $zip_id );
		if ( ! $row || ! Neo_Pulse_App_Task_Archive_Store::zip_visible_to_user( (string) ( $row['scope_key'] ?? '' ), $viewer_user_id ) ) {
			status_header( 404 );
			exit;
		}
		$abs = Neo_Pulse_App_Data_Paths::resolve_readable_abs( (string) $row['storage_path'] );
		if ( $abs === null ) {
			status_header( 404 );
			exit;
		}
		$file_name = basename( $abs );
		header( 'Content-Type: application/zip' );
		header( 'Content-Length: ' . (string) filesize( $abs ) );
		header( 'Content-Disposition: attachment; filename="' . rawurlencode( $file_name ) . '"' );
		readfile( $abs );
		exit;
	}

	/**
	 * @return array<int,array<string,mixed>>|null
	 */
	public static function read_manifest( int $team_id, int $zip_id, int $viewer_user_id ): ?array {
		$json = self::read_zip_entry( $team_id, $zip_id, 'manifest.json', $viewer_user_id );
		if ( ! is_string( $json ) ) {
			return null;
		}
		$decoded = json_decode( $json, true );
		return is_array( $decoded ) ? $decoded : null;
	}

	/**
	 * @return array<string,mixed>|null
	 */
	public static function read_zip_task( int $team_id, int $zip_id, int $task_id, int $viewer_user_id ): ?array {
		$json = self::read_zip_entry( $team_id, $zip_id, 'tasks/' . $task_id . '.json', $viewer_user_id );
		if ( ! is_string( $json ) ) {
			return null;
		}
		$decoded = json_decode( $json, true );
		return is_array( $decoded ) ? $decoded : null;
	}

	private static function read_zip_entry( int $team_id, int $zip_id, string $entry, int $viewer_user_id ): ?string {
		$row = self::get_zip_row( $team_id, $zip_id );
		if ( ! $row || ! Neo_Pulse_App_Task_Archive_Store::zip_visible_to_user( (string) ( $row['scope_key'] ?? '' ), $viewer_user_id ) ) {
			return null;
		}
		if ( ! self::available() ) {
			return null;
		}
		$abs = Neo_Pulse_App_Data_Paths::resolve_readable_abs( (string) $row['storage_path'] );
		if ( $abs === null ) {
			return null;
		}
		$zip = new ZipArchive();
		if ( true !== $zip->open( $abs ) ) {
			return null;
		}
		$raw = $zip->getFromName( $entry );
		$zip->close();
		return is_string( $raw ) && $raw !== '' ? $raw : null;
	}

	/**
	 * @param array<int,array<string,mixed>> $rows
	 * @return array<string,mixed>
	 */
	private static function compact_group( int $team_id, array $rows ): array {
		if ( count( $rows ) === 0 ) {
			return array( 'ok' => true );
		}

		$period_key = (string) ( $rows[0]['period_key'] ?? '' );
		$scope_key  = (string) ( $rows[0]['scope_key'] ?? '' );
		$dir        = Neo_Pulse_App_Data_Paths::subdir( 'tasks/archives/teams/' . $team_id );
		$file_name  = 'period-' . $period_key . '-' . $scope_key . '.zip';
		$final_abs  = $dir . '/' . $file_name;
		$temp_abs   = $dir . '/' . $file_name . '.tmp';
		if ( is_file( $temp_abs ) ) {
			wp_delete_file( $temp_abs );
		}

		$zip = new ZipArchive();
		if ( true !== $zip->open( $temp_abs, ZipArchive::CREATE | ZipArchive::OVERWRITE ) ) {
			return array( 'ok' => false, 'error' => 'Could not create archive zip' );
		}

		$manifest = array();
		$csv      = "id,title,status,completedAt,archivedAt,projectTitle,clientIds\n";
		$original = 0;

		foreach ( $rows as $row ) {
			$task_id  = (int) $row['task_id'];
			$snapshot = Neo_Pulse_App_Tasks_Store::decode_payload( (string) ( $row['snapshot_json'] ?? '' ) );
			$json     = wp_json_encode( $snapshot, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES );
			if ( ! is_string( $json ) ) {
				$zip->close();
				wp_delete_file( $temp_abs );
				return array( 'ok' => false, 'error' => 'Could not encode archive snapshot' );
			}
			if ( true !== $zip->addFromString( 'tasks/' . $task_id . '.json', $json ) ) {
				$zip->close();
				wp_delete_file( $temp_abs );
				return array( 'ok' => false, 'error' => 'Could not write task JSON into zip' );
			}
			$original += strlen( $json );
			$task      = is_array( $snapshot['task'] ?? null ) ? $snapshot['task'] : array();
			$clients   = array();
			if ( isset( $task['wordpressSiteIds'] ) && is_array( $task['wordpressSiteIds'] ) ) {
				foreach ( $task['wordpressSiteIds'] as $sid ) {
					$clients[] = (string) $sid;
				}
			}
			$csv .= self::csv_cell( (string) $task_id ) . ','
				. self::csv_cell( (string) ( $row['title'] ?? '' ) ) . ','
				. self::csv_cell( (string) ( $row['status'] ?? '' ) ) . ','
				. self::csv_cell( (string) ( $row['completed_at'] ?? '' ) ) . ','
				. self::csv_cell( (string) ( $row['archived_at'] ?? '' ) ) . ','
				. self::csv_cell( (string) ( $task['projectTitle'] ?? '' ) ) . ','
				. self::csv_cell( implode( ';', $clients ) ) . "\n";

			$files = array();
			if ( isset( $snapshot['files'] ) && is_array( $snapshot['files'] ) ) {
				$files = $snapshot['files'];
			}
			if ( isset( $snapshot['subtasks'] ) && is_array( $snapshot['subtasks'] ) ) {
				foreach ( $snapshot['subtasks'] as $sub ) {
					if ( is_array( $sub ) && isset( $sub['files'] ) && is_array( $sub['files'] ) ) {
						$files = array_merge( $files, $sub['files'] );
					}
				}
			}
			foreach ( $files as $file ) {
				if ( ! is_array( $file ) ) {
					continue;
				}
				$rel = (string) ( $file['storagePath'] ?? '' );
				$abs = $rel !== '' ? Neo_Pulse_App_Data_Paths::resolve_readable_abs( $rel ) : null;
				if ( $abs === null ) {
					continue;
				}
				$entry = 'files/' . $task_id . '/' . sanitize_file_name( (string) ( $file['fileName'] ?? basename( $abs ) ) );
				if ( true !== $zip->addFile( $abs, $entry ) ) {
					$zip->close();
					wp_delete_file( $temp_abs );
					return array( 'ok' => false, 'error' => 'Could not add attachment into zip' );
				}
				$original += (int) filesize( $abs );
			}

			$manifest[] = array(
				'taskId'     => $task_id,
				'title'      => (string) ( $row['title'] ?? '' ),
				'status'     => (string) ( $row['status'] ?? '' ),
				'archivedAt' => (string) ( $row['archived_at'] ?? '' ),
			);
		}

		$manifest_json = wp_json_encode( $manifest, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES );
		if ( ! is_string( $manifest_json ) || true !== $zip->addFromString( 'manifest.json', $manifest_json ) ) {
			$zip->close();
			wp_delete_file( $temp_abs );
			return array( 'ok' => false, 'error' => 'Could not write zip manifest' );
		}
		if ( true !== $zip->addFromString( 'tasks.csv', $csv ) ) {
			$zip->close();
			wp_delete_file( $temp_abs );
			return array( 'ok' => false, 'error' => 'Could not write zip CSV sheet' );
		}
		if ( true !== $zip->close() ) {
			wp_delete_file( $temp_abs );
			return array( 'ok' => false, 'error' => 'Could not close archive zip' );
		}
		if ( ! is_file( $temp_abs ) || filesize( $temp_abs ) <= 0 ) {
			if ( is_file( $temp_abs ) ) {
				wp_delete_file( $temp_abs );
			}
			return array( 'ok' => false, 'error' => 'Archive zip was empty after close' );
		}
		if ( is_file( $final_abs ) ) {
			wp_delete_file( $final_abs );
		}
		if ( ! rename( $temp_abs, $final_abs ) ) {
			wp_delete_file( $temp_abs );
			return array( 'ok' => false, 'error' => 'Could not finalize archive zip' );
		}

		$rel_path = 'tasks/archives/teams/' . $team_id . '/' . $file_name;
		global $wpdb;
		$zips = $wpdb->prefix . 'neo_pulse_team_task_archive_zips';
		$ins  = $wpdb->insert(
			$zips,
			array(
				'team_id'            => $team_id,
				'period_key'         => $period_key,
				'scope_key'          => $scope_key,
				'storage_path'       => $rel_path,
				'task_count'         => count( $rows ),
				'byte_size'          => (int) filesize( $final_abs ),
				'original_byte_size' => $original,
			),
			array( '%d', '%s', '%s', '%s', '%d', '%d', '%d' )
		);
		if ( $ins === false ) {
			return array( 'ok' => false, 'error' => 'Could not record archive zip manifest' );
		}

		foreach ( $rows as $row ) {
			self::purge_compacted_task( $team_id, $row );
		}

		$zip_id = (int) $wpdb->insert_id;
		return array( 'ok' => true, 'zip' => self::format_zip( self::get_zip_row( $team_id, $zip_id ) ?? array() ) );
	}

	/**
	 * @param array<string,mixed> $archive_row
	 */
	private static function purge_compacted_task( int $team_id, array $archive_row ): void {
		$task_id = (int) ( $archive_row['task_id'] ?? 0 );
		if ( $task_id <= 0 ) {
			return;
		}
		global $wpdb;
		$tasks    = $wpdb->prefix . 'neo_pulse_team_tasks';
		$notes    = $wpdb->prefix . 'neo_pulse_team_task_notes';
		$files    = $wpdb->prefix . 'neo_pulse_team_task_files';
		$archives = $wpdb->prefix . 'neo_pulse_team_task_archives';

		$file_rows = $wpdb->get_results(
			$wpdb->prepare( "SELECT storage_path FROM {$files} WHERE team_id = %d AND task_id = %d", $team_id, $task_id ),
			ARRAY_A
		);
		if ( is_array( $file_rows ) ) {
			foreach ( $file_rows as $fr ) {
				$rel = (string) ( $fr['storage_path'] ?? '' );
				if ( $rel === '' ) {
					continue;
				}
				foreach ( Neo_Pulse_App_Data_Paths::rel_abs_candidates( $rel ) as $abs ) {
					if ( is_readable( $abs ) ) {
						wp_delete_file( $abs );
					}
				}
			}
		}

		$wpdb->delete( $notes, array( 'team_id' => $team_id, 'task_id' => $task_id ), array( '%d', '%d' ) );
		$wpdb->delete( $files, array( 'team_id' => $team_id, 'task_id' => $task_id ), array( '%d', '%d' ) );
		$wpdb->delete( $tasks, array( 'id' => $task_id, 'team_id' => $team_id ), array( '%d', '%d' ) );
		$wpdb->delete( $archives, array( 'id' => (int) $archive_row['id'], 'team_id' => $team_id ), array( '%d', '%d' ) );
	}

	private static function csv_cell( string $value ): string {
		$escaped = str_replace( '"', '""', $value );
		return '"' . $escaped . '"';
	}

	/**
	 * @return array<string,mixed>|null
	 */
	private static function get_zip_row( int $team_id, int $zip_id ): ?array {
		global $wpdb;
		$table = $wpdb->prefix . 'neo_pulse_team_task_archive_zips';
		$row   = $wpdb->get_row(
			$wpdb->prepare( "SELECT * FROM {$table} WHERE id = %d AND team_id = %d", $zip_id, $team_id ),
			ARRAY_A
		);
		return is_array( $row ) ? $row : null;
	}

	/**
	 * @param array<string,mixed>|null $row
	 * @return array<string,mixed>|null
	 */
	private static function format_zip( $row ): ?array {
		if ( ! is_array( $row ) || empty( $row['id'] ) ) {
			return null;
		}
		return array(
			'id'               => (int) $row['id'],
			'teamId'           => (int) $row['team_id'],
			'periodKey'        => (string) ( $row['period_key'] ?? '' ),
			'scopeKey'         => (string) ( $row['scope_key'] ?? '' ),
			'storagePath'      => (string) ( $row['storage_path'] ?? '' ),
			'taskCount'        => (int) ( $row['task_count'] ?? 0 ),
			'byteSize'         => (int) ( $row['byte_size'] ?? 0 ),
			'originalByteSize' => (int) ( $row['original_byte_size'] ?? 0 ),
			'createdAt'        => (string) ( $row['created_at'] ?? '' ),
		);
	}
}
