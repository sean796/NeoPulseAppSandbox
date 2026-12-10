<?php
/**
 * Design surface revision history (last 25 snapshots per user or brand).
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Design_Surface_Revisions {

	private const MAX_PER_TARGET = 25;

	public static function table(): string {
		global $wpdb;
		return $wpdb->prefix . 'neo_pulse_design_revisions';
	}

	public static function schema_sql( string $charset ): string {
		$table = self::table();
		return "CREATE TABLE {$table} (
			id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
			target_key VARCHAR(96) NOT NULL,
			design_json LONGTEXT NOT NULL,
			actor_user_id BIGINT UNSIGNED NULL,
			note VARCHAR(120) NOT NULL DEFAULT '',
			created_at DATETIME NOT NULL,
			PRIMARY KEY  (id),
			KEY target_created (target_key, created_at)
		) {$charset};";
	}

	/**
	 * @param array<string,mixed> $doc
	 */
	public static function record( string $target_key, array $doc, ?int $actor_user_id, string $note ): void {
		global $wpdb;
		$table = self::table();
		$wpdb->insert(
			$table,
			array(
				'target_key'    => substr( $target_key, 0, 96 ),
				'design_json'   => wp_json_encode( $doc ),
				'actor_user_id' => $actor_user_id,
				'note'          => substr( sanitize_text_field( $note ), 0, 120 ),
				'created_at'    => gmdate( 'Y-m-d H:i:s' ),
			),
			array( '%s', '%s', '%d', '%s', '%s' )
		);

		$ids = $wpdb->get_col(
			$wpdb->prepare(
				"SELECT id FROM {$table} WHERE target_key = %s ORDER BY id DESC LIMIT 100 OFFSET %d",
				$target_key,
				self::MAX_PER_TARGET
			)
		);
		if ( is_array( $ids ) && array() !== $ids ) {
			$in = implode( ',', array_map( 'intval', $ids ) );
			$wpdb->query( "DELETE FROM {$table} WHERE id IN ({$in})" ); // phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared
		}
	}

	/**
	 * @return array<int,array<string,mixed>>
	 */
	public static function list_for_target( string $target_key ): array {
		global $wpdb;
		$table = self::table();
		$rows  = $wpdb->get_results(
			$wpdb->prepare(
				"SELECT id, actor_user_id, note, created_at FROM {$table} WHERE target_key = %s ORDER BY id DESC LIMIT %d",
				$target_key,
				self::MAX_PER_TARGET
			),
			ARRAY_A
		);
		if ( ! is_array( $rows ) ) {
			return array();
		}
		return array_map(
			static function ( array $r ): array {
				return array(
					'id'          => (int) $r['id'],
					'actorUserId' => null !== $r['actor_user_id'] ? (int) $r['actor_user_id'] : null,
					'note'        => (string) $r['note'],
					'createdAt'   => (string) $r['created_at'],
				);
			},
			$rows
		);
	}

	/**
	 * @return array<string,mixed>|null
	 */
	public static function get_for_target( string $target_key, int $revision_id ): ?array {
		global $wpdb;
		$table = self::table();
		$row   = $wpdb->get_row(
			$wpdb->prepare(
				"SELECT design_json FROM {$table} WHERE id = %d AND target_key = %s LIMIT 1",
				$revision_id,
				$target_key
			),
			ARRAY_A
		);
		if ( ! is_array( $row ) || empty( $row['design_json'] ) ) {
			return null;
		}
		$decoded = Neo_Pulse_App_Design_Surface_Catalog::complete_stored_document( json_decode( (string) $row['design_json'], true ) );
		return Neo_Pulse_App_Design_Surface_Catalog::is_valid_document( $decoded ) ? $decoded : null;
	}
}
