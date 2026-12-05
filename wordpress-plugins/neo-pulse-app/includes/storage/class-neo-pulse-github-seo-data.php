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
	use Neo_Pulse_App_Github_Seo_Data_Batch;

	public const DEFAULT_REPO = 'neodigitalca/neo-pulse-seo-data';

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
		$path = self::normalize_path( $path );
		if ( $path === '' ) {
			return null;
		}
		$body = self::recall( $path );
		if ( $body === null ) {
			self::prefetch_texts( array( $path ) );
			if ( isset( self::$failed[ $path ] ) ) {
				throw new RuntimeException( self::$failed[ $path ] );
			}
			$body = self::recall( $path );
		}
		return $body === self::$missing ? null : $body;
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
		self::forget( $path );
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
	 * Atomically create or update many text files in one Git Data API commit.
	 *
	 * @param array<string,string> $files Relative path => UTF-8 content.
	 * @return array{ok:bool,commitSha:string,changed:int}
	 */
	public static function commit_files( array $files, string $message = '', string $branch = 'main' ): array {
		if ( count( $files ) === 0 ) {
			return array( 'ok' => true, 'commitSha' => '', 'changed' => 0 );
		}
		$token = self::token();
		if ( $token === '' ) {
			throw new RuntimeException( 'GitHub token missing for neo-pulse-seo-data commits.' );
		}
		$headers = array(
			'Accept'               => 'application/vnd.github+json',
			'Authorization'        => 'Bearer ' . $token,
			'User-Agent'           => 'NeoPulseGithubSeoData',
			'X-GitHub-Api-Version' => '2022-11-28',
			'Content-Type'         => 'application/json',
		);
		$repo = self::repo();
		$base = 'https://api.github.com/repos/' . $repo;

		$ref = self::github_json(
			$base . '/git/ref/heads/' . rawurlencode( $branch ),
			'GET',
			$headers
		);
		$parent_sha = (string) ( $ref['object']['sha'] ?? '' );
		if ( $parent_sha === '' ) {
			throw new RuntimeException( 'GitHub ref missing sha for ' . $branch );
		}
		$commit = self::github_json( $base . '/git/commits/' . rawurlencode( $parent_sha ), 'GET', $headers );
		$base_tree = (string) ( $commit['tree']['sha'] ?? '' );
		if ( $base_tree === '' ) {
			throw new RuntimeException( 'GitHub commit missing tree sha.' );
		}

		$tree = array();
		foreach ( $files as $path => $content ) {
			$rel = ltrim( str_replace( '\\', '/', (string) $path ), '/' );
			if ( $rel === '' ) {
				continue;
			}
			$blob = self::github_json(
				$base . '/git/blobs',
				'POST',
				$headers,
				array(
					'content'  => (string) $content,
					'encoding' => 'utf-8',
				)
			);
			$blob_sha = (string) ( $blob['sha'] ?? '' );
			if ( $blob_sha === '' ) {
				throw new RuntimeException( 'GitHub blob create failed for ' . $rel );
			}
			$tree[] = array(
				'path' => $rel,
				'mode' => '100644',
				'type' => 'blob',
				'sha'  => $blob_sha,
			);
			self::forget( $rel );
		}
		if ( count( $tree ) === 0 ) {
			return array( 'ok' => true, 'commitSha' => '', 'changed' => 0 );
		}

		$new_tree = self::github_json(
			$base . '/git/trees',
			'POST',
			$headers,
			array(
				'base_tree' => $base_tree,
				'tree'      => $tree,
			)
		);
		$tree_sha = (string) ( $new_tree['sha'] ?? '' );
		if ( $tree_sha === '' ) {
			throw new RuntimeException( 'GitHub tree create failed.' );
		}

		$msg = $message !== '' ? $message : ( 'chore: site archive update ' . gmdate( 'Y-m-d\TH:i:s\Z' ) );
		$new_commit = self::github_json(
			$base . '/git/commits',
			'POST',
			$headers,
			array(
				'message' => $msg,
				'tree'    => $tree_sha,
				'parents' => array( $parent_sha ),
			)
		);
		$commit_sha = (string) ( $new_commit['sha'] ?? '' );
		if ( $commit_sha === '' ) {
			throw new RuntimeException( 'GitHub commit create failed.' );
		}

		self::github_json(
			$base . '/git/refs/heads/' . rawurlencode( $branch ),
			'PATCH',
			$headers,
			array( 'sha' => $commit_sha )
		);
		self::$catalog_mem = null;
		return array(
			'ok'        => true,
			'commitSha' => $commit_sha,
			'changed'   => count( $tree ),
		);
	}

	/**
	 * @param array<string,string>      $headers
	 * @param array<string,mixed>|null  $body
	 * @return array<string,mixed>
	 */
	private static function github_json( string $url, string $method, array $headers, ?array $body = null ): array {
		$args = array(
			'method'  => $method,
			'timeout' => 60,
			'headers' => $headers,
		);
		if ( $body !== null ) {
			$args['body'] = wp_json_encode( $body );
		}
		$res = wp_remote_request( $url, $args );
		if ( is_wp_error( $res ) ) {
			throw new RuntimeException( 'GitHub request failed: ' . $res->get_error_message() );
		}
		$code = (int) wp_remote_retrieve_response_code( $res );
		$raw  = (string) wp_remote_retrieve_body( $res );
		if ( $code < 200 || $code >= 300 ) {
			throw new RuntimeException( 'GitHub HTTP ' . $code . ': ' . substr( $raw, 0, 300 ) );
		}
		$decoded = json_decode( $raw, true );
		return is_array( $decoded ) ? $decoded : array();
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
		self::forget( $path );
		return array( 'ok' => true, 'deleted' => true, 'path' => $path );
	}

	/**
	 * Match a preset snapshot when its period equals the request window.
	 *
	 * @param array<string,mixed> $client
	 * @return array<string,mixed>|null
	 */
	public static function snapshot_for_period( array $client, string $start, string $end ): ?array {
		$rel = self::snapshot_path_for_period( $client, $start, $end );
		if ( $rel === '' ) {
			return null;
		}
		$snap = self::get_json( $rel );
		if ( ! is_array( $snap ) ) {
			return null;
		}
		$p_start = (string) ( $snap['period']['startDate'] ?? '' );
		$p_end   = (string) ( $snap['period']['endDate'] ?? '' );
		return ( $p_start === $start && $p_end === $end ) ? $snap : null;
	}

	/**
	 * The one preset snapshot path whose window length matches the request ('' when none can).
	 *
	 * @param array<string,mixed> $client
	 */
	public static function snapshot_path_for_period( array $client, string $start, string $end ): string {
		$from = strtotime( $start . ' 00:00:00 UTC' );
		$to   = strtotime( $end . ' 00:00:00 UTC' );
		if ( $from === false || $to === false || $to < $from ) {
			return '';
		}
		$days   = (int) round( ( $to - $from ) / 86400 ) + 1;
		$preset = match ( true ) {
			$days === 7 => 'last_7',
			$days === 30 => 'last_30',
			$days === 90 => 'last_90',
			$days >= 365 && $days <= 366 => 'last_12_months',
			default => '',
		};
		return $preset === '' ? '' : (string) ( $client['paths']['snapshots'][ $preset ] ?? '' );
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
