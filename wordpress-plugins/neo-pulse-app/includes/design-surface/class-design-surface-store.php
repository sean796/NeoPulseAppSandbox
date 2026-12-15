<?php
/**
 * Design surface storage: per-user designs, brand designs, client brand assignments, agent tokens.
 * Design data only. Never reads or writes report, client, or integration data.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Design_Surface_Store {

	private const DB_VERSION_OPTION = 'neo_pulse_design_surface_db_version';
	private const DB_VERSION        = '5';
	/** @var array<int,string>|null null means this request's token has no write-target list. */
	private static $token_write_targets = null;
	public const AGENCY_SLUG        = 'agency';
	public const MATT_SLUG          = 'matt';
	/** client slug => user id of the login that last issued that client's share link. */
	private const SHARE_USER_OPTION = 'neo_pulse_share_design_user';

	public static function maybe_install_tables(): void {
		if ( get_option( self::DB_VERSION_OPTION ) === self::DB_VERSION ) {
			return;
		}
		global $wpdb;
		require_once ABSPATH . 'wp-admin/includes/upgrade.php';
		$charset = $wpdb->get_charset_collate();

		dbDelta(
			'CREATE TABLE ' . self::user_table() . " (
				user_id BIGINT UNSIGNED NOT NULL,
				doc_json LONGTEXT NOT NULL,
				token_hash CHAR(64) NULL,
				token_created_at DATETIME NULL,
				updated_at DATETIME NOT NULL,
				PRIMARY KEY  (user_id),
				KEY token_hash (token_hash)
			) $charset;"
		);
		dbDelta(
			'CREATE TABLE ' . self::brand_table() . " (
				id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
				slug VARCHAR(64) NOT NULL,
				name VARCHAR(191) NOT NULL,
				doc_json LONGTEXT NOT NULL,
				is_default TINYINT(1) NOT NULL DEFAULT 0,
				updated_at DATETIME NOT NULL,
				updated_by BIGINT UNSIGNED NOT NULL DEFAULT 0,
				PRIMARY KEY  (id),
				UNIQUE KEY slug (slug)
			) $charset;"
		);
		dbDelta(
			'CREATE TABLE ' . self::assignment_table() . " (
				client_slug VARCHAR(191) NOT NULL,
				brand_id BIGINT UNSIGNED NOT NULL,
				updated_at DATETIME NOT NULL,
				updated_by BIGINT UNSIGNED NOT NULL DEFAULT 0,
				PRIMARY KEY  (client_slug),
				KEY brand_id (brand_id)
			) $charset;"
		);
		dbDelta(
			'CREATE TABLE ' . self::tokens_table() . " (
				id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
				user_id BIGINT UNSIGNED NOT NULL,
				label VARCHAR(120) NOT NULL,
				token_hash CHAR(64) NOT NULL,
				created_at DATETIME NOT NULL,
				last_used_at DATETIME NULL,
				allowed_targets LONGTEXT NULL,
				PRIMARY KEY  (id),
				UNIQUE KEY token_hash (token_hash),
				KEY user_id (user_id)
			) $charset;"
		);
		self::migrate_legacy_user_tokens();
		dbDelta( Neo_Pulse_App_Design_Surface_Revisions::schema_sql( $charset ) );

		if ( null === self::get_brand_by_slug( self::AGENCY_SLUG ) ) {
			self::insert_brand( 'Agency', self::AGENCY_SLUG, Neo_Pulse_App_Design_Surface_Catalog::factory_agency(), true, 0 );
		}
		if ( null === self::get_brand_by_slug( self::MATT_SLUG ) ) {
			self::insert_brand( 'Matt', self::MATT_SLUG, Neo_Pulse_App_Design_Surface_Catalog::factory_agency(), false, 0 );
		}
		update_option( self::DB_VERSION_OPTION, self::DB_VERSION, false );
	}

	public static function user_table(): string {
		global $wpdb;
		return $wpdb->prefix . 'neo_pulse_design_user';
	}

	public static function brand_table(): string {
		global $wpdb;
		return $wpdb->prefix . 'neo_pulse_design_brands';
	}

	public static function assignment_table(): string {
		global $wpdb;
		return $wpdb->prefix . 'neo_pulse_design_client_brands';
	}

	public static function tokens_table(): string {
		global $wpdb;
		return $wpdb->prefix . 'neo_pulse_design_tokens';
	}

	/**
	 * Copy legacy single-column token hashes into the multi-token table without revoking them.
	 */
	private static function migrate_legacy_user_tokens(): void {
		global $wpdb;
		$tokens = self::tokens_table();
		$users  = self::user_table();
		$wpdb->query(
			"INSERT IGNORE INTO {$tokens} (user_id, label, token_hash, created_at)
			SELECT user_id, 'Existing token', token_hash, COALESCE(token_created_at, updated_at)
			FROM {$users}
			WHERE token_hash IS NOT NULL AND token_hash <> ''"
		);
	}

	/**
	 * Stored document for a user, or the factory document when the user has no row yet.
	 * Returns null only when a stored row is corrupt (caller must fail, not guess).
	 *
	 * @return array<string,mixed>|null
	 */
	public static function get_user_design( int $user_id ): ?array {
		global $wpdb;
		$json = $wpdb->get_var(
			$wpdb->prepare( 'SELECT doc_json FROM ' . self::user_table() . ' WHERE user_id = %d', $user_id )
		);
		if ( null === $json ) {
			return Neo_Pulse_App_Design_Surface_Catalog::factory_user();
		}
		return self::decode_valid( (string) $json );
	}

	/**
	 * The design this user actually saved. Missing when they have no row.
	 * Invalid when the row exists but will not parse.
	 *
	 * @return array{state:'missing'|'invalid'|'ok',doc?:array<string,mixed>}
	 */
	public static function read_saved_user_design( int $user_id ): array {
		global $wpdb;
		$json = $wpdb->get_var(
			$wpdb->prepare( 'SELECT doc_json FROM ' . self::user_table() . ' WHERE user_id = %d', $user_id )
		);
		if ( null === $json ) {
			return array( 'state' => 'missing' );
		}
		$doc = self::decode_valid( (string) $json );
		if ( null === $doc ) {
			return array( 'state' => 'invalid' );
		}
		return array( 'state' => 'ok', 'doc' => $doc );
	}

	/** Remember which login issued this client's share link. Later edits to that login's design show on the share. */
	public static function set_share_design_user( string $client_slug, int $user_id ): void {
		$slug = sanitize_title( $client_slug );
		if ( $slug === '' || $user_id <= 0 ) {
			return;
		}
		$map          = get_option( self::SHARE_USER_OPTION, array() );
		$map          = is_array( $map ) ? $map : array();
		$map[ $slug ] = $user_id;
		update_option( self::SHARE_USER_OPTION, $map, false );
	}

	public static function share_design_user_id( string $client_slug ): int {
		$slug = sanitize_title( $client_slug );
		if ( $slug === '' ) {
			return 0;
		}
		$map = get_option( self::SHARE_USER_OPTION, array() );
		if ( ! is_array( $map ) || ! isset( $map[ $slug ] ) ) {
			return 0;
		}
		return (int) $map[ $slug ];
	}

	/**
	 * @param array<string,mixed> $doc
	 */
	public static function save_user_design( int $user_id, array $doc ): void {
		global $wpdb;
		$json = wp_json_encode( $doc );
		$now  = current_time( 'mysql', true );
		$exists = $wpdb->get_var(
			$wpdb->prepare( 'SELECT user_id FROM ' . self::user_table() . ' WHERE user_id = %d', $user_id )
		);
		if ( $exists ) {
			$wpdb->update(
				self::user_table(),
				array( 'doc_json' => $json, 'updated_at' => $now ),
				array( 'user_id' => $user_id ),
				array( '%s', '%s' ),
				array( '%d' )
			);
			return;
		}
		$wpdb->insert(
			self::user_table(),
			array( 'user_id' => $user_id, 'doc_json' => $json, 'updated_at' => $now ),
			array( '%d', '%s', '%s' )
		);
	}

	/**
	 * Lists active agent tokens for a user (metadata only; hashes and raw tokens are never returned).
	 *
	 * @return array<int,array<string,mixed>>
	 */
	public static function list_tokens( int $user_id ): array {
		global $wpdb;
		$rows = $wpdb->get_results(
			$wpdb->prepare(
				'SELECT id, label, created_at, last_used_at, allowed_targets FROM ' . self::tokens_table() . ' WHERE user_id = %d ORDER BY created_at DESC, id DESC',
				$user_id
			),
			ARRAY_A
		);
		if ( ! is_array( $rows ) ) {
			return array();
		}
		return array_map(
			static function ( array $row ): array {
				return array(
					'id'                  => (int) $row['id'],
					'label'               => (string) $row['label'],
					'createdAt'           => (string) $row['created_at'],
					'lastUsedAt'          => isset( $row['last_used_at'] ) && $row['last_used_at'] !== '' ? (string) $row['last_used_at'] : null,
					'allowedWriteTargets' => self::decode_allowed_targets( $row['allowed_targets'] ?? null ),
				);
			},
			$rows
		);
	}

	/**
	 * Issues a new agent token for the user without revoking existing ones.
	 * The raw token is returned once; only its SHA-256 hash is stored.
	 * Null allowed targets keep today's open write access. A list limits writes to those labels.
	 *
	 * @param array<int,string>|null $allowed_targets
	 * @return array{token:string,row:array<string,mixed>}
	 */
	public static function issue_token( int $user_id, string $label = '', ?array $allowed_targets = null ): array {
		$clean_label = trim( sanitize_text_field( $label ) );
		if ( $clean_label === '' ) {
			$clean_label = 'Agent token';
		}
		if ( strlen( $clean_label ) > 120 ) {
			$clean_label = substr( $clean_label, 0, 120 );
		}
		$raw  = 'dsn_' . bin2hex( random_bytes( 24 ) );
		$hash = hash( 'sha256', $raw );
		$now  = current_time( 'mysql', true );
		global $wpdb;
		$row = array(
			'user_id'    => $user_id,
			'label'      => $clean_label,
			'token_hash' => $hash,
			'created_at' => $now,
		);
		$formats = array( '%d', '%s', '%s', '%s' );
		if ( null !== $allowed_targets ) {
			$row['allowed_targets'] = (string) wp_json_encode( array_values( $allowed_targets ) );
			$formats[]              = '%s';
		}
		$wpdb->insert( self::tokens_table(), $row, $formats );
		return array(
			'token' => $raw,
			'row'   => array(
				'id'                  => (int) $wpdb->insert_id,
				'label'               => $clean_label,
				'createdAt'           => $now,
				'lastUsedAt'          => null,
				'allowedWriteTargets' => $allowed_targets,
			),
		);
	}

	public static function revoke_token_by_id( int $user_id, int $token_id ): bool {
		if ( $user_id <= 0 || $token_id <= 0 ) {
			return false;
		}
		global $wpdb;
		$deleted = $wpdb->delete(
			self::tokens_table(),
			array(
				'id'      => $token_id,
				'user_id' => $user_id,
			),
			array( '%d', '%d' )
		);
		return is_int( $deleted ) && $deleted > 0;
	}

	public static function revoke_token( int $user_id ): void {
		global $wpdb;
		$wpdb->delete(
			self::tokens_table(),
			array( 'user_id' => $user_id ),
			array( '%d' )
		);
		$wpdb->update(
			self::user_table(),
			array( 'token_hash' => null, 'token_created_at' => null ),
			array( 'user_id' => $user_id ),
			array( '%s', '%s' ),
			array( '%d' )
		);
	}

	public static function has_token( int $user_id ): bool {
		global $wpdb;
		$found = $wpdb->get_var(
			$wpdb->prepare( 'SELECT id FROM ' . self::tokens_table() . ' WHERE user_id = %d LIMIT 1', $user_id )
		);
		return null !== $found;
	}

	/**
	 * Maps a raw bearer token to its user id, or null when unknown or revoked.
	 */
	public static function bind_token_write_targets( ?array $targets ): void {
		self::$token_write_targets = $targets;
	}

	/**
	 * Null when this request has no allowlist. A string when the token may not write $target.
	 */
	public static function token_write_denied( string $target ): ?string {
		if ( null === self::$token_write_targets ) {
			return null;
		}
		$canonical = self::canonical_write_target( $target );
		if ( in_array( $canonical, self::$token_write_targets, true ) ) {
			return null;
		}
		$labels = self::$token_write_targets === array() ? 'none' : implode( ', ', self::$token_write_targets );
		return 'This token cannot write ' . $canonical . '. Allowed write targets: ' . $labels . '.';
	}

	public static function canonical_write_target( string $target ): string {
		$t = trim( $target );
		if ( '' === $t || 'me' === $t ) {
			return 'me';
		}
		if ( str_starts_with( $t, 'brand:' ) ) {
			return 'brand:' . sanitize_title( substr( $t, 6 ) );
		}
		return $t;
	}

	/**
	 * @param mixed $raw
	 * @return array{ok:true,targets:array<int,string>}|array{ok:false,error:string}
	 */
	public static function parse_write_targets( $raw ): array {
		if ( ! is_array( $raw ) ) {
			return array( 'ok' => false, 'error' => 'allowedWriteTargets must be an array of "me" or "brand:<slug>".' );
		}
		$out = array();
		foreach ( $raw as $item ) {
			if ( ! is_string( $item ) ) {
				return array( 'ok' => false, 'error' => 'allowedWriteTargets must be an array of "me" or "brand:<slug>".' );
			}
			$label = trim( $item );
			if ( 'me' === $label ) {
				$out[] = 'me';
				continue;
			}
			if ( str_starts_with( $label, 'brand:' ) ) {
				$slug = sanitize_title( substr( $label, 6 ) );
				if ( '' === $slug ) {
					return array( 'ok' => false, 'error' => 'allowedWriteTargets brand entries need a slug, for example brand:agency.' );
				}
				$out[] = 'brand:' . $slug;
				continue;
			}
			return array( 'ok' => false, 'error' => 'allowedWriteTargets only accepts "me" or "brand:<slug>".' );
		}
		return array( 'ok' => true, 'targets' => array_values( array_unique( $out ) ) );
	}

	/**
	 * @param mixed $raw
	 * @return array<int,string>|null
	 */
	private static function decode_allowed_targets( $raw ): ?array {
		if ( null === $raw || '' === $raw ) {
			return null;
		}
		$parsed = json_decode( (string) $raw, true );
		if ( ! is_array( $parsed ) ) {
			return array();
		}
		$out = array();
		foreach ( $parsed as $item ) {
			if ( is_string( $item ) && '' !== $item ) {
				$out[] = $item;
			}
		}
		return array_values( $out );
	}

	public static function user_id_for_token( string $raw ): ?int {
		self::bind_token_write_targets( null );
		if ( ! str_starts_with( $raw, 'dsn_' ) ) {
			return null;
		}
		global $wpdb;
		$row = $wpdb->get_row(
			$wpdb->prepare(
				'SELECT id, user_id, allowed_targets FROM ' . self::tokens_table() . ' WHERE token_hash = %s',
				hash( 'sha256', $raw )
			),
			ARRAY_A
		);
		if ( ! is_array( $row ) || empty( $row['user_id'] ) ) {
			return null;
		}
		self::bind_token_write_targets( self::decode_allowed_targets( $row['allowed_targets'] ?? null ) );
		$wpdb->update(
			self::tokens_table(),
			array( 'last_used_at' => current_time( 'mysql', true ) ),
			array( 'id' => (int) $row['id'] ),
			array( '%s' ),
			array( '%d' )
		);
		return (int) $row['user_id'];
	}

	/**
	 * @return array<int,array<string,mixed>>
	 */
	public static function list_brands(): array {
		global $wpdb;
		$rows = $wpdb->get_results( 'SELECT * FROM ' . self::brand_table() . ' ORDER BY is_default DESC, name ASC', ARRAY_A );
		return self::map_brand_rows( is_array( $rows ) ? $rows : array() );
	}

	/**
	 * @return array<string,mixed>|null
	 */
	public static function get_brand_by_slug( string $slug ): ?array {
		global $wpdb;
		$row = $wpdb->get_row(
			$wpdb->prepare( 'SELECT * FROM ' . self::brand_table() . ' WHERE slug = %s', $slug ),
			ARRAY_A
		);
		return is_array( $row ) ? self::map_brand_row( $row ) : null;
	}

	/**
	 * @return array<string,mixed>|null
	 */
	public static function get_brand_by_id( int $id ): ?array {
		global $wpdb;
		$row = $wpdb->get_row(
			$wpdb->prepare( 'SELECT * FROM ' . self::brand_table() . ' WHERE id = %d', $id ),
			ARRAY_A
		);
		return is_array( $row ) ? self::map_brand_row( $row ) : null;
	}

	/**
	 * @param array<string,mixed> $doc
	 * @return array<string,mixed>|null Brand row, or null when the slug is taken.
	 */
	public static function insert_brand( string $name, string $slug, array $doc, bool $is_default, int $updated_by ): ?array {
		global $wpdb;
		if ( null !== self::get_brand_by_slug( $slug ) ) {
			return null;
		}
		$wpdb->insert(
			self::brand_table(),
			array(
				'slug'       => $slug,
				'name'       => $name,
				'doc_json'   => wp_json_encode( $doc ),
				'is_default' => $is_default ? 1 : 0,
				'updated_at' => current_time( 'mysql', true ),
				'updated_by' => $updated_by,
			),
			array( '%s', '%s', '%s', '%d', '%s', '%d' )
		);
		return self::get_brand_by_slug( $slug );
	}

	/**
	 * @param array<string,mixed> $doc
	 */
	public static function save_brand_design( int $brand_id, array $doc, int $updated_by ): void {
		global $wpdb;
		$wpdb->update(
			self::brand_table(),
			array(
				'doc_json'   => wp_json_encode( $doc ),
				'updated_at' => current_time( 'mysql', true ),
				'updated_by' => $updated_by,
			),
			array( 'id' => $brand_id ),
			array( '%s', '%s', '%d' ),
			array( '%d' )
		);
	}

	/**
	 * Brand that a client share link uses: the assigned brand, or the Agency default.
	 *
	 * @return array<string,mixed>|null
	 */
	public static function brand_for_client( string $client_slug ): ?array {
		global $wpdb;
		$brand_id = $wpdb->get_var(
			$wpdb->prepare( 'SELECT brand_id FROM ' . self::assignment_table() . ' WHERE client_slug = %s', $client_slug )
		);
		if ( null !== $brand_id ) {
			return self::get_brand_by_id( (int) $brand_id );
		}
		return self::get_brand_by_slug( self::AGENCY_SLUG );
	}

	/**
	 * @return array<int,array<string,mixed>>
	 */
	public static function list_assignments(): array {
		global $wpdb;
		$rows = $wpdb->get_results(
			'SELECT a.client_slug, a.brand_id, b.slug AS brand_slug, b.name AS brand_name
			FROM ' . self::assignment_table() . ' a
			INNER JOIN ' . self::brand_table() . ' b ON b.id = a.brand_id
			ORDER BY a.client_slug ASC',
			ARRAY_A
		);
		return is_array( $rows ) ? $rows : array();
	}

	public static function assign_brand( string $client_slug, int $brand_id, int $updated_by ): void {
		global $wpdb;
		$now    = current_time( 'mysql', true );
		$exists = $wpdb->get_var(
			$wpdb->prepare( 'SELECT client_slug FROM ' . self::assignment_table() . ' WHERE client_slug = %s', $client_slug )
		);
		if ( $exists ) {
			$wpdb->update(
				self::assignment_table(),
				array( 'brand_id' => $brand_id, 'updated_at' => $now, 'updated_by' => $updated_by ),
				array( 'client_slug' => $client_slug ),
				array( '%d', '%s', '%d' ),
				array( '%s' )
			);
			return;
		}
		$wpdb->insert(
			self::assignment_table(),
			array( 'client_slug' => $client_slug, 'brand_id' => $brand_id, 'updated_at' => $now, 'updated_by' => $updated_by ),
			array( '%s', '%d', '%s', '%d' )
		);
	}

	public static function unassign_brand( string $client_slug ): void {
		global $wpdb;
		$wpdb->delete( self::assignment_table(), array( 'client_slug' => $client_slug ), array( '%s' ) );
	}

	public static function rename_brand( int $brand_id, string $name, string $slug, int $updated_by ): bool {
		global $wpdb;
		$existing = self::get_brand_by_slug( $slug );
		if ( null !== $existing && (int) $existing['id'] !== $brand_id ) {
			return false;
		}
		$wpdb->update(
			self::brand_table(),
			array( 'name' => $name, 'slug' => $slug, 'updated_at' => gmdate( 'Y-m-d H:i:s' ), 'updated_by' => $updated_by ),
			array( 'id' => $brand_id ),
			array( '%s', '%s', '%s', '%d' ),
			array( '%d' )
		);
		return true;
	}

	public static function delete_brand( int $brand_id, int $fallback_brand_id ): void {
		global $wpdb;
		$wpdb->update(
			self::assignment_table(),
			array( 'brand_id' => $fallback_brand_id, 'updated_at' => gmdate( 'Y-m-d H:i:s' ) ),
			array( 'brand_id' => $brand_id ),
			array( '%d', '%s' ),
			array( '%d' )
		);
		$wpdb->delete( self::brand_table(), array( 'id' => $brand_id ), array( '%d' ) );
	}

	/**
	 * Every signed-in user can manage design (brands, assignments, layouts).
	 */
	public static function is_owner_or_admin( int $user_id ): bool {
		return $user_id > 0;
	}

	/**
	 * Every signed-in user can view any user's design.
	 */
	public static function viewer_can_see_user( int $viewer_id, int $target_id ): bool {
		return $viewer_id > 0 && $target_id > 0;
	}

	/**
	 * @return array<int,array<string,mixed>>
	 */
	public static function list_users_visible_to( int $viewer_id ): array {
		if ( $viewer_id <= 0 ) {
			return array();
		}
		global $wpdb;
		$rows = $wpdb->get_results(
			$wpdb->prepare(
				'SELECT DISTINCT u.id, u.email, u.display_name FROM ' . Neo_Pulse_App_Teams_Store::users_table_sql() . ' u
				INNER JOIN ' . $wpdb->prefix . 'neo_pulse_team_members m ON m.user_id = u.id AND m.status = %s
				ORDER BY u.email ASC',
				'active'
			),
			ARRAY_A
		);
		return is_array( $rows ) ? $rows : array();
	}

	/**
	 * @return array<string,mixed>|null
	 */
	private static function decode_valid( string $json ): ?array {
		$doc = Neo_Pulse_App_Design_Surface_Catalog::complete_stored_document( json_decode( $json, true ) );
		if ( ! Neo_Pulse_App_Design_Surface_Catalog::is_valid_document( $doc ) ) {
			return null;
		}
		return $doc;
	}

	/**
	 * @param array<int,array<string,mixed>> $rows
	 * @return array<int,array<string,mixed>>
	 */
	private static function map_brand_rows( array $rows ): array {
		return array_values( array_filter( array_map( array( self::class, 'map_brand_row' ), $rows ) ) );
	}

	/**
	 * @param array<string,mixed> $row
	 * @return array<string,mixed>|null
	 */
	private static function map_brand_row( array $row ): ?array {
		$doc = self::decode_valid( (string) $row['doc_json'] );
		if ( null === $doc ) {
			return null;
		}
		return array(
			'id'        => (int) $row['id'],
			'slug'      => (string) $row['slug'],
			'name'      => (string) $row['name'],
			'isDefault' => (int) $row['is_default'] === 1,
			'design'    => $doc,
		);
	}
}
