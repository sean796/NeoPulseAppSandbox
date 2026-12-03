<?php
/**
 * Private neodigitalca/neo-pulse-seo-data reader/writer (GitHub Contents API).
 *
 * Source of truth for White Label / Local Grid / client-report share surfaces.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Github_Seo_Data {

	public const DEFAULT_REPO = 'neodigitalca/neo-pulse-seo-data';
	private const CACHE_GROUP = 'neo_pulse_seo_data';
	private const CACHE_TTL   = 120;

	/** @var array<string,mixed>|null */
	private static $catalog_mem = null;

	/** @var array<string,array<string,mixed>> */
	private static $client_by_site = array();

	public static function repo(): string {
		foreach ( array( 'NEO_PULSE_SEO_DATA_REPO', 'NEO_PULSE_APP_SEO_DATA_REPO' ) as $key ) {
			if ( defined( $key ) && is_string( constant( $key ) ) && trim( (string) constant( $key ) ) !== '' ) {
				return trim( (string) constant( $key ) );
			}
			$val = getenv( $key );
			if ( is_string( $val ) && trim( $val ) !== '' ) {
				return trim( $val );
			}
		}
		return self::DEFAULT_REPO;
	}

	public static function token(): string {
		foreach ( array( 'NEO_PULSE_SEO_DATA_GITHUB_TOKEN', 'NEO_GITHUB_TOKEN', 'GITHUB_TOKEN', 'GH_TOKEN' ) as $key ) {
			$val = getenv( $key );
			if ( is_string( $val ) && trim( $val ) !== '' ) {
				return trim( $val );
			}
			if ( defined( $key ) && is_string( constant( $key ) ) && trim( (string) constant( $key ) ) !== '' ) {
				return trim( (string) constant( $key ) );
			}
		}
		return '';
	}

	/**
	 * @return array<string,mixed>
	 */
	public static function catalog(): array {
		if ( is_array( self::$catalog_mem ) ) {
			return self::$catalog_mem;
		}
		$doc = self::get_json( 'catalog.json' );
		if ( ! is_array( $doc ) ) {
			throw new RuntimeException( 'neo-pulse-seo-data catalog.json missing or invalid.' );
		}
		self::$catalog_mem = $doc;
		self::$client_by_site = array();
		foreach ( (array) ( $doc['clients'] ?? array() ) as $client ) {
			if ( ! is_array( $client ) ) {
				continue;
			}
			$site_id = trim( (string) ( $client['siteId'] ?? '' ) );
			if ( $site_id !== '' ) {
				self::$client_by_site[ $site_id ] = $client;
			}
		}
		return $doc;
	}

	/**
	 * @return array<string,mixed>|null
	 */
	public static function client_by_site_id( string $site_id ): ?array {
		$site_id = trim( $site_id );
		if ( $site_id === '' ) {
			return null;
		}
		self::catalog();
		return self::$client_by_site[ $site_id ] ?? null;
	}

	/**
	 * @return array<string,mixed>|null
	 */
	public static function client_by_slug( string $slug ): ?array {
		$slug = trim( $slug );
		if ( $slug === '' ) {
			return null;
		}
		foreach ( (array) ( self::catalog()['clients'] ?? array() ) as $client ) {
			if ( is_array( $client ) && (string) ( $client['slug'] ?? '' ) === $slug ) {
				return $client;
			}
		}
		return null;
	}

	/**
	 * Require a catalog client or throw a visible error string for skipped payloads.
	 *
	 * @return array<string,mixed>
	 */
	public static function require_client( string $site_id ): array {
		$client = self::client_by_site_id( $site_id );
		if ( ! is_array( $client ) ) {
			throw new RuntimeException( 'Site not found in neo-pulse-seo-data catalog: ' . $site_id );
		}
		return $client;
	}

	/**
	 * @return array<string,mixed>|null Decoded JSON object/array.
	 */
	public static function get_json( string $path ): ?array {
		$raw = self::get_text( $path );
		if ( $raw === null || $raw === '' ) {
			return null;
		}
		$data = json_decode( $raw, true );
		return is_array( $data ) ? $data : null;
	}

	/**
	 * @return list<array<string,mixed>>
	 */
	public static function get_jsonl( string $path ): array {
		$raw = self::get_text( $path );
		if ( $raw === null || trim( $raw ) === '' ) {
			return array();
		}
		$out = array();
		foreach ( preg_split( "/\r?\n/", $raw ) as $line ) {
			$line = trim( (string) $line );
			if ( $line === '' ) {
				continue;
			}
			$row = json_decode( $line, true );
			if ( is_array( $row ) ) {
				$out[] = $row;
			}
		}
		return $out;
	}

	public static function get_text( string $path ): ?string {
		$path = ltrim( str_replace( '\\', '/', $path ), '/' );
		if ( $path === '' ) {
			return null;
		}
		$cache_key = 'txt_' . md5( self::repo() . ':' . $path );
		$cached    = wp_cache_get( $cache_key, self::CACHE_GROUP );
		if ( is_string( $cached ) ) {
			return $cached;
		}

		$token = self::token();
		if ( $token === '' ) {
			throw new RuntimeException( 'GitHub token missing for neo-pulse-seo-data (set NEO_PULSE_SEO_DATA_GITHUB_TOKEN or GITHUB_TOKEN).' );
		}

		$url  = 'https://api.github.com/repos/' . self::repo() . '/contents/' . implode( '/', array_map( 'rawurlencode', explode( '/', $path ) ) );
		$res  = wp_remote_get(
			$url,
			array(
				'timeout' => 45,
				'headers' => array(
					'Accept'               => 'application/vnd.github.raw+json',
					'Authorization'        => 'Bearer ' . $token,
					'User-Agent'           => 'NeoPulseGithubSeoData',
					'X-GitHub-Api-Version' => '2022-11-28',
				),
			)
		);
		if ( is_wp_error( $res ) ) {
			throw new RuntimeException( 'GitHub SEO data fetch failed: ' . $res->get_error_message() );
		}
		$code = (int) wp_remote_retrieve_response_code( $res );
		$body = (string) wp_remote_retrieve_body( $res );
		if ( $code === 404 ) {
			return null;
		}
		if ( $code < 200 || $code >= 300 ) {
			throw new RuntimeException( 'GitHub SEO data HTTP ' . $code . ' for ' . $path );
		}
		wp_cache_set( $cache_key, $body, self::CACHE_GROUP, self::CACHE_TTL );
		return $body;
	}

	/**
	 * Create or update a text file in the data repo.
	 *
	 * @return array{ok:bool,path:string,sha?:string}
	 */
	public static function put_text( string $path, string $content, string $message = '' ): array {
		$path = ltrim( str_replace( '\\', '/', $path ), '/' );
		if ( $path === '' ) {
			throw new RuntimeException( 'GitHub put_text path is empty.' );
		}
		$token = self::token();
		if ( $token === '' ) {
			throw new RuntimeException( 'GitHub token missing for neo-pulse-seo-data writes.' );
		}

		$meta_url = 'https://api.github.com/repos/' . self::repo() . '/contents/' . implode( '/', array_map( 'rawurlencode', explode( '/', $path ) ) );
		$headers  = array(
			'Accept'               => 'application/vnd.github+json',
			'Authorization'        => 'Bearer ' . $token,
			'User-Agent'           => 'NeoPulseGithubSeoData',
			'X-GitHub-Api-Version' => '2022-11-28',
			'Content-Type'         => 'application/json',
		);
		$sha      = null;
		$existing = wp_remote_get( $meta_url, array( 'timeout' => 30, 'headers' => $headers ) );
		if ( ! is_wp_error( $existing ) && (int) wp_remote_retrieve_response_code( $existing ) === 200 ) {
			$meta = json_decode( (string) wp_remote_retrieve_body( $existing ), true );
			if ( is_array( $meta ) && ! empty( $meta['sha'] ) ) {
				$sha = (string) $meta['sha'];
			}
		}

		$body = array(
			'message' => $message !== '' ? $message : ( 'chore: update ' . $path ),
			'content' => base64_encode( $content ),
		);
		if ( $sha !== null ) {
			$body['sha'] = $sha;
		}
		$res = wp_remote_request(
			$meta_url,
			array(
				'method'  => 'PUT',
				'timeout' => 60,
				'headers' => $headers,
				'body'    => wp_json_encode( $body ),
			)
		);
		if ( is_wp_error( $res ) ) {
			throw new RuntimeException( 'GitHub put failed: ' . $res->get_error_message() );
		}
		$code = (int) wp_remote_retrieve_response_code( $res );
		$raw  = (string) wp_remote_retrieve_body( $res );
		if ( $code < 200 || $code >= 300 ) {
			throw new RuntimeException( 'GitHub put HTTP ' . $code . ' for ' . $path . ': ' . substr( $raw, 0, 300 ) );
		}
		wp_cache_delete( 'txt_' . md5( self::repo() . ':' . $path ), self::CACHE_GROUP );
		self::$catalog_mem = null;
		$decoded = json_decode( $raw, true );
		return array(
			'ok'   => true,
			'path' => $path,
			'sha'  => is_array( $decoded ) ? (string) ( $decoded['content']['sha'] ?? '' ) : '',
		);
	}

	/**
	 * @param array<string,mixed> $data
	 * @return array{ok:bool,path:string,sha?:string}
	 */
	public static function put_json( string $path, array $data, string $message = '' ): array {
		return self::put_text( $path, wp_json_encode( $data, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES ) . "\n", $message );
	}

	/**
	 * Delete a file from the data repo when it exists.
	 *
	 * @return array{ok:bool,deleted:bool,path:string}
	 */
	public static function delete_file( string $path, string $message = '' ): array {
		$path = ltrim( str_replace( '\\', '/', $path ), '/' );
		if ( $path === '' ) {
			throw new RuntimeException( 'GitHub delete_file path is empty.' );
		}
		$token = self::token();
		if ( $token === '' ) {
			throw new RuntimeException( 'GitHub token missing for neo-pulse-seo-data deletes.' );
		}
		$meta_url = 'https://api.github.com/repos/' . self::repo() . '/contents/' . implode( '/', array_map( 'rawurlencode', explode( '/', $path ) ) );
		$headers  = array(
			'Accept'               => 'application/vnd.github+json',
			'Authorization'        => 'Bearer ' . $token,
			'User-Agent'           => 'NeoPulseGithubSeoData',
			'X-GitHub-Api-Version' => '2022-11-28',
			'Content-Type'         => 'application/json',
		);
		$existing = wp_remote_get( $meta_url, array( 'timeout' => 30, 'headers' => $headers ) );
		if ( is_wp_error( $existing ) ) {
			throw new RuntimeException( 'GitHub delete meta failed: ' . $existing->get_error_message() );
		}
		$code = (int) wp_remote_retrieve_response_code( $existing );
		if ( $code === 404 ) {
			return array( 'ok' => true, 'deleted' => false, 'path' => $path );
		}
		$meta = json_decode( (string) wp_remote_retrieve_body( $existing ), true );
		$sha  = is_array( $meta ) ? (string) ( $meta['sha'] ?? '' ) : '';
		if ( $sha === '' ) {
			throw new RuntimeException( 'GitHub delete missing sha for ' . $path );
		}
		$res = wp_remote_request(
			$meta_url,
			array(
				'method'  => 'DELETE',
				'timeout' => 60,
				'headers' => $headers,
				'body'    => wp_json_encode(
					array(
						'message' => $message !== '' ? $message : ( 'chore: delete ' . $path ),
						'sha'     => $sha,
					)
				),
			)
		);
		if ( is_wp_error( $res ) ) {
			throw new RuntimeException( 'GitHub delete failed: ' . $res->get_error_message() );
		}
		$del_code = (int) wp_remote_retrieve_response_code( $res );
		if ( $del_code < 200 || $del_code >= 300 ) {
			throw new RuntimeException( 'GitHub delete HTTP ' . $del_code . ' for ' . $path );
		}
		wp_cache_delete( 'txt_' . md5( self::repo() . ':' . $path ), self::CACHE_GROUP );
		return array( 'ok' => true, 'deleted' => true, 'path' => $path );
	}

	/**
	 * Match a preset snapshot when its period equals the request window.
	 *
	 * @param array<string,mixed> $client
	 * @return array<string,mixed>|null
	 */
	public static function snapshot_for_period( array $client, string $start, string $end ): ?array {
		$paths = is_array( $client['paths']['snapshots'] ?? null ) ? $client['paths']['snapshots'] : array();
		foreach ( array( 'last_7', 'last_30', 'last_90', 'last_12_months' ) as $preset ) {
			$rel = isset( $paths[ $preset ] ) ? (string) $paths[ $preset ] : '';
			if ( $rel === '' ) {
				continue;
			}
			$snap = self::get_json( $rel );
			if ( ! is_array( $snap ) ) {
				continue;
			}
			$p_start = (string) ( $snap['period']['startDate'] ?? '' );
			$p_end   = (string) ( $snap['period']['endDate'] ?? '' );
			if ( $p_start === $start && $p_end === $end ) {
				return $snap;
			}
		}
		return null;
	}

	/**
	 * Wipe Render reporting disk dirs (Local Grid + client-report shares).
	 *
	 * @return array{localGridDeleted:int,sharesDeleted:int,paths:list<string>}
	 */
	public static function wipe_reporting_disk(): array {
		$root = Neo_Pulse_App_Data_Paths::root();
		$dirs = array(
			$root . '/local-grid',
			$root . '/organic-client-report-shares',
		);
		$deleted_files = array( 'localGridDeleted' => 0, 'sharesDeleted' => 0, 'paths' => array() );
		foreach ( $dirs as $dir ) {
			if ( ! is_dir( $dir ) ) {
				continue;
			}
			$count = self::rm_tree( $dir );
			if ( str_contains( $dir, 'local-grid' ) ) {
				$deleted_files['localGridDeleted'] += $count;
			} else {
				$deleted_files['sharesDeleted'] += $count;
			}
			$deleted_files['paths'][] = $dir;
		}
		return $deleted_files;
	}

	/**
	 * Truncate all White Label warehouse tables.
	 *
	 * @return list<string>
	 */
	public static function wipe_warehouse_tables(): array {
		global $wpdb;
		$names = array( 'ga4_daily', 'gsc_daily', 'gsc_queries_daily', 'ndus_daily', 'pw_daily', 'pw_snapshots', 'sync_log' );
		$done  = array();
		foreach ( $names as $name ) {
			$table = $wpdb->prefix . 'neo_pulse_wl_' . $name;
			// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- table name from fixed allowlist.
			$wpdb->query( "TRUNCATE TABLE {$table}" );
			$done[] = $table;
		}
		return $done;
	}

	private static function rm_tree( string $dir ): int {
		$count = 0;
		$items = @scandir( $dir );
		if ( ! is_array( $items ) ) {
			return 0;
		}
		foreach ( $items as $item ) {
			if ( $item === '.' || $item === '..' ) {
				continue;
			}
			$path = $dir . '/' . $item;
			if ( is_dir( $path ) ) {
				$count += self::rm_tree( $path );
				@rmdir( $path );
			} else {
				if ( @unlink( $path ) ) {
					$count++;
				}
			}
		}
		@rmdir( $dir );
		return $count;
	}
}
