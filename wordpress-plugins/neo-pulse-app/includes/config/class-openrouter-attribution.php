<?php
/**
 * OpenRouter app attribution for NEO Pulse Web App (neo-pulse-app REST proxy).
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Openrouter_Attribution {

	const APP_TITLE = 'NEO Pulse Web App';

	const DEFAULT_HTTP_REFERER = 'https://neodigital.ca/neo-pulse/';

	/** @var array<int,array<string,mixed>|null> */
	private static $site_stack = array();

	/**
	 * @param array<string,mixed>|null $site
	 * @param callable                 $fn
	 * @return mixed
	 */
	public static function with_site( $site, callable $fn ) {
		self::push_site( is_array( $site ) ? $site : null );
		try {
			return $fn();
		} finally {
			self::pop_site();
		}
	}

	/**
	 * @param array<string,mixed>|null $site
	 */
	public static function push_site( $site ): void {
		self::$site_stack[] = is_array( $site ) ? $site : null;
	}

	public static function pop_site(): void {
		if ( count( self::$site_stack ) > 0 ) {
			array_pop( self::$site_stack );
		}
	}

	/**
	 * @return array<string,mixed>|null
	 */
	public static function current_site() {
		$n = count( self::$site_stack );
		if ( $n === 0 ) {
			return null;
		}
		$site = self::$site_stack[ $n - 1 ];
		return is_array( $site ) ? $site : null;
	}

	/**
	 * Resolve site from request body / headers for OpenRouter attribution.
	 *
	 * @param array<string,mixed> $body
	 * @return array<string,mixed>|null
	 */
	public static function resolve_site_from_request( array $body ) {
		$site_id = '';
		if ( isset( $body['siteId'] ) && is_string( $body['siteId'] ) ) {
			$site_id = trim( $body['siteId'] );
		}
		if ( $site_id === '' && isset( $_SERVER['HTTP_X_NEO_PULSE_SITE_ID'] ) ) {
			$site_id = trim( (string) wp_unslash( $_SERVER['HTTP_X_NEO_PULSE_SITE_ID'] ) );
		}
		if ( $site_id !== '' ) {
			$by_id = self::find_site_by_id( $site_id );
			if ( is_array( $by_id ) ) {
				return $by_id;
			}
		}

		$site_url = '';
		if ( isset( $body['siteUrl'] ) && is_string( $body['siteUrl'] ) ) {
			$site_url = trim( $body['siteUrl'] );
		}
		if ( $site_url === '' && isset( $body['wordpress'] ) && is_array( $body['wordpress'] ) && isset( $body['wordpress']['siteUrl'] ) ) {
			$site_url = trim( (string) $body['wordpress']['siteUrl'] );
		}
		if ( $site_url !== '' ) {
			return self::find_site_by_url( $site_url );
		}

		return null;
	}

	/**
	 * @return array<string,mixed>|null
	 */
	public static function find_site_by_id( string $site_id ) {
		$site_id = trim( $site_id );
		if ( $site_id === '' ) {
			return null;
		}
		foreach ( self::all_sites() as $site ) {
			if ( ! is_array( $site ) ) {
				continue;
			}
			if ( trim( (string) ( $site['id'] ?? '' ) ) === $site_id ) {
				return $site;
			}
		}
		return null;
	}

	/**
	 * @return array<string,mixed>|null
	 */
	public static function find_site_by_url( string $site_url ) {
		$host = self::host_from_url( $site_url );
		if ( $host === '' ) {
			return null;
		}
		foreach ( self::all_sites() as $site ) {
			if ( ! is_array( $site ) ) {
				continue;
			}
			$site_host = self::host_from_url( (string) ( $site['siteUrl'] ?? '' ) );
			if ( $site_host !== '' && $site_host === $host ) {
				return $site;
			}
		}
		return null;
	}

	/**
	 * @return array<int,array<string,mixed>>
	 */
	private static function all_sites(): array {
		if ( ! class_exists( 'Neo_Pulse_App_Sites_Sync' ) ) {
			return array();
		}
		$mirror = Neo_Pulse_App_Sites_Sync::load_mirror();
		if ( ! is_array( $mirror ) || ! isset( $mirror['sites'] ) || ! is_array( $mirror['sites'] ) ) {
			return array();
		}
		return $mirror['sites'];
	}

	public static function host_from_url( string $url ): string {
		$url = trim( $url );
		if ( $url === '' ) {
			return '';
		}
		$parts = wp_parse_url( $url );
		if ( ! is_array( $parts ) || empty( $parts['host'] ) ) {
			$parts = wp_parse_url( 'https://' . ltrim( $url, '/' ) );
		}
		if ( ! is_array( $parts ) || empty( $parts['host'] ) ) {
			return '';
		}
		$host = strtolower( (string) $parts['host'] );
		if ( str_starts_with( $host, 'www.' ) ) {
			$host = substr( $host, 4 );
		}
		return $host;
	}

	public static function origin_from_url( string $url ): string {
		$url = trim( $url );
		if ( $url === '' ) {
			return '';
		}
		$parts = wp_parse_url( $url );
		if ( ! is_array( $parts ) || empty( $parts['host'] ) ) {
			$parts = wp_parse_url( 'https://' . ltrim( $url, '/' ) );
		}
		if ( ! is_array( $parts ) || empty( $parts['host'] ) ) {
			return '';
		}
		$scheme = ! empty( $parts['scheme'] ) ? (string) $parts['scheme'] : 'https';
		$host   = (string) $parts['host'];
		$port   = isset( $parts['port'] ) ? ':' . (int) $parts['port'] : '';
		return $scheme . '://' . $host . $port . '/';
	}

	/**
	 * @return string
	 */
	public static function get_http_referer(): string {
		$site = self::current_site();
		if ( is_array( $site ) ) {
			$origin = self::origin_from_url( (string) ( $site['siteUrl'] ?? '' ) );
			if ( $origin !== '' ) {
				return $origin;
			}
		}
		if ( defined( 'NEO_PULSE_APP_FRONTEND_URL' ) && NEO_PULSE_APP_FRONTEND_URL !== '' ) {
			return trim( (string) NEO_PULSE_APP_FRONTEND_URL );
		}
		return self::DEFAULT_HTTP_REFERER;
	}

	/**
	 * @return string
	 */
	public static function get_app_title(): string {
		$site = self::current_site();
		if ( is_array( $site ) ) {
			$name = trim( (string) ( $site['name'] ?? '' ) );
			if ( $name !== '' ) {
				return self::ascii_header_value( 'Pulse - ' . $name );
			}
		}
		return self::APP_TITLE;
	}

	public static function ascii_header_value( string $value ): string {
		$value = str_replace( array( "\r", "\n", "\0" ), '', $value );
		$value = str_replace( array( '…', '–', '—' ), array( '...', '-', '-' ), $value );
		$ascii = preg_replace( '/[^\x20-\x7E]/', '', $value );
		$ascii = is_string( $ascii ) ? trim( $ascii ) : '';
		return $ascii !== '' ? $ascii : self::APP_TITLE;
	}

	public static function external_user_id(): string {
		$site = self::current_site();
		if ( ! is_array( $site ) ) {
			return '';
		}
		$host = self::host_from_url( (string) ( $site['siteUrl'] ?? '' ) );
		if ( $host === '' ) {
			$id = trim( (string) ( $site['id'] ?? '' ) );
			return $id !== '' ? 'pulse:' . $id : '';
		}
		return 'pulse:' . $host;
	}

	/**
	 * @param array<string,mixed> $payload
	 * @return array<string,mixed>
	 */
	public static function with_external_user( array $payload ): array {
		$user = self::external_user_id();
		if ( $user !== '' ) {
			$payload['user'] = $user;
		}
		return $payload;
	}

	/**
	 * @return array<string, string>
	 */
	public static function attribution_headers(): array {
		$title = self::get_app_title();
		return array(
			'HTTP-Referer'        => self::get_http_referer(),
			'X-Title'             => $title,
			'X-OpenRouter-Title'  => $title,
		);
	}

	/**
	 * @param string $api_key
	 * @return array<string, string>
	 */
	public static function request_headers( string $api_key ): array {
		return array_merge(
			array(
				'Content-Type'  => 'application/json',
				'Authorization' => 'Bearer ' . $api_key,
			),
			self::attribution_headers()
		);
	}
}
