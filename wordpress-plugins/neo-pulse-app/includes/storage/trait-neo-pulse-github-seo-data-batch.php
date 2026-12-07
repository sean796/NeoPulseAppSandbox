<?php
/**
 * Persistent read cache (WP transients) and parallel GitHub Contents fetches for neo-pulse-seo-data.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

trait Neo_Pulse_App_Github_Seo_Data_Batch {

	private static int $cache_ttl = 300;

	/** Larger bodies stay in request memory only (keeps wp_options rows small). */
	private static int $transient_max_bytes = 1048576;

	/** Cap concurrent curl_multi handles so large CSV/JSONL responses cannot OOM PHP. */
	private static int $max_parallel_fetches = 12;

	private static string $missing = '__NEO_404__';

	/** @var array<string,string> Request memory: path => body or missing sentinel. */
	private static array $mem = array();

	/** @var array<string,string> Request memory: path => fetch error, thrown by get_text() for that path. */
	private static array $failed = array();

	/**
	 * Fetch every uncached path in bounded parallel waves so later get_text() calls are memory hits.
	 * Per-file failures are recorded, not thrown, so each reader surfaces its own error.
	 *
	 * @param list<string> $paths
	 */
	public static function prefetch_texts( array $paths ): void {
		$todo = array();
		foreach ( $paths as $raw ) {
			$path = self::normalize_path( (string) $raw );
			if ( $path === '' || isset( $todo[ $path ] ) || isset( self::$failed[ $path ] ) || self::recall( $path ) !== null ) {
				continue;
			}
			$todo[ $path ] = true;
		}
		if ( empty( $todo ) ) {
			return;
		}
		$token = self::token();
		if ( $token === '' ) {
			foreach ( array_keys( $todo ) as $path ) {
				self::$failed[ $path ] = 'GitHub token missing for neo-pulse-seo-data (set NEO_PULSE_SEO_DATA_GITHUB_TOKEN or GITHUB_TOKEN).';
			}
			return;
		}

		$chunks = array_chunk( array_keys( $todo ), self::$max_parallel_fetches );
		foreach ( $chunks as $chunk ) {
			self::prefetch_wave( $chunk, $token );
		}
	}

	/**
	 * Drop request-memory bodies for paths already aggregated (keeps catalog/sites.json intact).
	 *
	 * @param list<string> $paths
	 */
	public static function release_mem( array $paths ): void {
		foreach ( $paths as $raw ) {
			$path = self::normalize_path( (string) $raw );
			if ( $path === '' || $path === 'catalog.json' || $path === 'sites.json' ) {
				continue;
			}
			unset( self::$mem[ $path ] );
		}
	}

	/**
	 * @param list<string> $paths
	 */
	private static function prefetch_wave( array $paths, string $token ): void {
		$multi   = curl_multi_init();
		$handles = array();
		foreach ( $paths as $path ) {
			$ch = curl_init( self::contents_url( $path ) );
			curl_setopt_array(
				$ch,
				array(
					CURLOPT_RETURNTRANSFER => true,
					CURLOPT_TIMEOUT        => 45,
					CURLOPT_HTTP_VERSION   => CURL_HTTP_VERSION_2TLS,
					CURLOPT_HTTPHEADER     => array(
						'Accept: application/vnd.github.raw+json',
						'Authorization: Bearer ' . $token,
						'User-Agent: NeoPulseGithubSeoData',
						'X-GitHub-Api-Version: 2022-11-28',
					),
				)
			);
			curl_multi_add_handle( $multi, $ch );
			$handles[ $path ] = $ch;
		}
		do {
			$status = curl_multi_exec( $multi, $running );
			if ( $running ) {
				curl_multi_select( $multi, 1.0 );
			}
		} while ( $running && $status === CURLM_OK );

		foreach ( $handles as $path => $ch ) {
			$code  = (int) curl_getinfo( $ch, CURLINFO_RESPONSE_CODE );
			$error = curl_error( $ch );
			$body  = (string) curl_multi_getcontent( $ch );
			curl_multi_remove_handle( $multi, $ch );
			curl_close( $ch );
			if ( $error !== '' ) {
				self::$failed[ $path ] = 'GitHub SEO data fetch failed for ' . $path . ': ' . $error;
			} elseif ( $code === 404 ) {
				self::remember( $path, null );
			} elseif ( $code >= 200 && $code < 300 ) {
				self::remember( $path, $body );
			} else {
				self::$failed[ $path ] = 'GitHub SEO data HTTP ' . $code . ' for ' . $path;
			}
		}
		curl_multi_close( $multi );
	}

	/** Cached body (or the missing sentinel for a cached 404); null when not cached. */
	private static function recall( string $path ): ?string {
		if ( isset( self::$mem[ $path ] ) ) {
			return self::$mem[ $path ];
		}
		$hit = get_transient( self::cache_key( $path ) );
		if ( ! is_string( $hit ) ) {
			return null;
		}
		self::$mem[ $path ] = $hit;
		return $hit;
	}

	private static function remember( string $path, ?string $body ): void {
		$value              = $body ?? self::$missing;
		self::$mem[ $path ] = $value;
		if ( strlen( $value ) <= self::$transient_max_bytes ) {
			set_transient( self::cache_key( $path ), $value, self::$cache_ttl );
		}
	}

	private static function forget( string $path ): void {
		$path = self::normalize_path( $path );
		unset( self::$mem[ $path ], self::$failed[ $path ] );
		delete_transient( self::cache_key( $path ) );
	}

	private static function cache_key( string $path ): string {
		return 'npsd_' . md5( self::repo() . ':' . $path );
	}

	private static function normalize_path( string $path ): string {
		return ltrim( str_replace( '\\', '/', $path ), '/' );
	}

	private static function contents_url( string $path ): string {
		return 'https://api.github.com/repos/' . self::repo() . '/contents/' . implode( '/', array_map( 'rawurlencode', explode( '/', $path ) ) );
	}
}
