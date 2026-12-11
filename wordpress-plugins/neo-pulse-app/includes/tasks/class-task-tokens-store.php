<?php
/**
 * Persistent per-task SHA-256 user tokens (wp_neo_pulse_task_tokens).
 * Mirrors wp_neo_pulse_design_tokens security model: raw token shown once on mint/rotate,
 * only SHA-256 hash + non-secret display prefix stored in DB.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Task_Tokens_Store {

	public const TOKEN_PREFIX = 'tsk_';

	public static function table_name(): string {
		global $wpdb;
		return $wpdb->prefix . 'neo_pulse_task_tokens';
	}

	public static function install_tables(): void {
		global $wpdb;
		require_once ABSPATH . 'wp-admin/includes/upgrade.php';
		$charset = $wpdb->get_charset_collate();
		$table   = self::table_name();

		dbDelta(
			"CREATE TABLE {$table} (
				id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
				team_id bigint(20) unsigned NOT NULL,
				task_id bigint(20) unsigned NOT NULL,
				owner_user_id bigint(20) unsigned NOT NULL,
				token_prefix varchar(16) NOT NULL DEFAULT '',
				token_hash char(64) NOT NULL,
				label varchar(120) NOT NULL DEFAULT 'Task owner token',
				created_at datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
				last_used_at datetime DEFAULT NULL,
				revoked_at datetime DEFAULT NULL,
				PRIMARY KEY (id),
				UNIQUE KEY token_hash (token_hash),
				KEY task_active (task_id, revoked_at),
				KEY owner_user_id (owner_user_id),
				KEY team_task (team_id, task_id)
			) {$charset};"
		);
	}

	/**
	 * Mint a persistent task token for (team_id, task_id, owner_user_id).
	 *
	 * @return array{token:string,meta:array<string,mixed>}
	 */
	public static function mint_for_task(
		int $team_id,
		int $task_id,
		int $owner_user_id,
		string $label = 'Task owner token'
	): array {
		self::install_tables();
		$clean_label = trim( sanitize_text_field( $label ) );
		if ( $clean_label === '' ) {
			$clean_label = 'Task owner token';
		}
		if ( strlen( $clean_label ) > 120 ) {
			$clean_label = substr( $clean_label, 0, 120 );
		}

		$raw    = self::TOKEN_PREFIX . bin2hex( random_bytes( 24 ) );
		$prefix = substr( $raw, 0, 12 );
		$hash   = hash( 'sha256', $raw );
		$now    = current_time( 'mysql', true );

		global $wpdb;
		$wpdb->insert(
			self::table_name(),
			array(
				'team_id'       => $team_id,
				'task_id'       => $task_id,
				'owner_user_id' => $owner_user_id,
				'token_prefix'  => $prefix,
				'token_hash'    => $hash,
				'label'         => $clean_label,
				'created_at'    => $now,
				'last_used_at'  => null,
				'revoked_at'    => null,
			),
			array( '%d', '%d', '%d', '%s', '%s', '%s', '%s', '%s', '%s' )
		);

		$id = (int) $wpdb->insert_id;
		return array(
			'token' => $raw,
			'meta'  => array(
				'id'          => $id,
				'taskId'      => $task_id,
				'ownerUserId' => $owner_user_id,
				'tokenPrefix' => $prefix,
				'label'       => $clean_label,
				'createdAt'   => $now,
				'lastUsedAt'  => null,
			),
		);
	}

	/**
	 * Ensure an active token exists for the task without revoking an existing one.
	 *
	 * @return array<string,mixed>|null Safe metadata only.
	 */
	public static function ensure_for_task( int $team_id, int $task_id, int $owner_user_id ): ?array {
		if ( $team_id <= 0 || $task_id <= 0 || $owner_user_id <= 0 ) {
			return null;
		}
		$existing = self::get_active_meta( $task_id );
		if ( is_array( $existing ) && (int) $existing['ownerUserId'] === $owner_user_id ) {
			return $existing;
		}
		$minted = self::mint_for_task( $team_id, $task_id, $owner_user_id );
		return $minted['meta'];
	}

	/**
	 * Revoke any active tokens for this task and mint a fresh one.
	 *
	 * @return array{token:string,meta:array<string,mixed>}
	 */
	public static function rotate_for_task( int $team_id, int $task_id, int $owner_user_id, string $label = 'Task owner token' ): array {
		self::revoke_for_task( $task_id, $owner_user_id );
		return self::mint_for_task( $team_id, $task_id, $owner_user_id, $label );
	}

	public static function revoke_for_task( int $task_id, int $owner_user_id ): bool {
		if ( $task_id <= 0 || $owner_user_id <= 0 ) {
			return false;
		}
		self::install_tables();
		global $wpdb;
		$now     = current_time( 'mysql', true );
		$updated = $wpdb->query(
			$wpdb->prepare(
				'UPDATE ' . self::table_name() . ' SET revoked_at = %s WHERE task_id = %d AND owner_user_id = %d AND revoked_at IS NULL',
				$now,
				$task_id,
				$owner_user_id
			)
		);
		return is_int( $updated ) && $updated > 0;
	}

	/**
	 * Safe active token metadata for a single task (never exposes hash or raw token).
	 *
	 * @return array<string,mixed>|null
	 */
	public static function get_active_meta( int $task_id ): ?array {
		if ( $task_id <= 0 ) {
			return null;
		}
		global $wpdb;
		$row = $wpdb->get_row(
			$wpdb->prepare(
				'SELECT id, task_id, owner_user_id, token_prefix, label, created_at, last_used_at FROM ' . self::table_name() . ' WHERE task_id = %d AND revoked_at IS NULL ORDER BY id DESC LIMIT 1',
				$task_id
			),
			ARRAY_A
		);
		if ( ! is_array( $row ) ) {
			return null;
		}
		return array(
			'id'          => (int) $row['id'],
			'taskId'      => (int) $row['task_id'],
			'ownerUserId' => (int) $row['owner_user_id'],
			'tokenPrefix' => (string) $row['token_prefix'],
			'label'       => (string) $row['label'],
			'createdAt'   => (string) $row['created_at'],
			'lastUsedAt'  => isset( $row['last_used_at'] ) && $row['last_used_at'] !== '' ? (string) $row['last_used_at'] : null,
		);
	}

	/**
	 * Resolve a raw tsk_ bearer token to its bound (tokenId, teamId, taskId, ownerUserId).
	 *
	 * @return array{tokenId:int,teamId:int,taskId:int,ownerUserId:int}|null
	 */
	public static function resolve_token( string $raw ): ?array {
		if ( ! str_starts_with( $raw, self::TOKEN_PREFIX ) ) {
			return null;
		}
		global $wpdb;
		$row = $wpdb->get_row(
			$wpdb->prepare(
				'SELECT id, team_id, task_id, owner_user_id FROM ' . self::table_name() . ' WHERE token_hash = %s AND revoked_at IS NULL LIMIT 1',
				hash( 'sha256', $raw )
			),
			ARRAY_A
		);
		if ( ! is_array( $row ) || empty( $row['owner_user_id'] ) || empty( $row['task_id'] ) ) {
			return null;
		}
		$wpdb->update(
			self::table_name(),
			array( 'last_used_at' => current_time( 'mysql', true ) ),
			array( 'id' => (int) $row['id'] ),
			array( '%s' ),
			array( '%d' )
		);
		return array(
			'tokenId'     => (int) $row['id'],
			'teamId'      => (int) $row['team_id'],
			'taskId'      => (int) $row['task_id'],
			'ownerUserId' => (int) $row['owner_user_id'],
		);
	}

	/**
	 * Idempotent backfill: sets owner_user_id and visibility='private' on any task missing them,
	 * and mints a persistent tsk_ token for every task that does not yet have an active token.
	 *
	 * @return array{tasksChecked:int,ownersUpdated:int,tokensMinted:int}
	 */
	public static function backfill_all_tasks( int $default_owner_user_id = 0 ): array {
		self::install_tables();
		global $wpdb;
		$tasks_table = $wpdb->prefix . 'neo_pulse_team_tasks';
		$bot_id      = Neo_Pulse_App_Tasks_Store::pulse_bot_user_id();

		if ( $default_owner_user_id <= 0 && class_exists( 'Neo_Pulse_App_Teams_Store' ) ) {
			$default_user          = Neo_Pulse_App_Teams_Store::get_user_by_email( Neo_Pulse_App_Auth_Session::DEFAULT_LOGIN_EMAIL );
			$default_owner_user_id = is_array( $default_user ) ? (int) ( $default_user['id'] ?? 0 ) : 0;
		}

		$rows = $wpdb->get_results(
			"SELECT id, team_id, owner_user_id, visibility, payload_json FROM {$tasks_table} ORDER BY id ASC",
			ARRAY_A
		);
		if ( ! is_array( $rows ) ) {
			return array( 'tasksChecked' => 0, 'ownersUpdated' => 0, 'tokensMinted' => 0 );
		}

		$owners_updated = 0;
		$tokens_minted  = 0;

		foreach ( $rows as $row ) {
			$task_id    = (int) ( $row['id'] ?? 0 );
			$team_id    = (int) ( $row['team_id'] ?? 0 );
			$owner_id   = (int) ( $row['owner_user_id'] ?? 0 );
			$visibility = (string) ( $row['visibility'] ?? '' );
			$payload    = Neo_Pulse_App_Tasks_Store::decode_payload( $row['payload_json'] ?? '' );

			$resolved_owner = $owner_id;
			if ( $resolved_owner <= 0 || ( $bot_id > 0 && $resolved_owner === $bot_id ) ) {
				$created_by = (int) ( $payload['createdBy'] ?? 0 );
				if ( $created_by > 0 && ( $bot_id <= 0 || $created_by !== $bot_id ) ) {
					$resolved_owner = $created_by;
				} else {
					$resolved_owner = $default_owner_user_id;
				}
			}
			$resolved_visibility = $visibility === 'shared' ? 'shared' : 'private';

			if ( $resolved_owner !== $owner_id || $resolved_visibility !== $visibility ) {
				$wpdb->update(
					$tasks_table,
					array(
						'owner_user_id' => $resolved_owner,
						'visibility'    => $resolved_visibility,
					),
					array( 'id' => $task_id ),
					array( '%d', '%s' ),
					array( '%d' )
				);
				$owners_updated++;
			}

			if ( $resolved_owner > 0 ) {
				$existing = self::get_active_meta( $task_id );
				if ( ! is_array( $existing ) ) {
					self::mint_for_task( $team_id, $task_id, $resolved_owner, 'Backfilled task token' );
					$tokens_minted++;
				}
			}
		}

		return array(
			'tasksChecked'  => count( $rows ),
			'ownersUpdated' => $owners_updated,
			'tokensMinted'  => $tokens_minted,
		);
	}
}
