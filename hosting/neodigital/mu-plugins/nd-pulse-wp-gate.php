<?php
/**
 * Plugin Name: ND Pulse WP Gate
 * Description: Neo Digital only. WordPress login unlocks Pulse UI; reporting hub stays public.
 * Author: Neo Digital
 *
 * @package Neo_Digital
 */

defined( 'ABSPATH' ) || exit;

/**
 * Gate Pulse SPA hosts behind neodigital.ca WordPress login.
 * Reporting paths (/white-label, /reporting) are never gated.
 */
final class Nd_Pulse_Wp_Gate {

	private const AUTH_PATH = '/neo-pulse-auth';
	private const TOKEN_QUERY = 'neo_pulse_wp_auth';
	private const TRANSIENT_PREFIX = 'nd_pulse_wp_gate_';
	private const TOKEN_TTL = 120;
	private const REST_NS = 'neo-pulse-wp/v1';

	/** @var list<string> */
	private const PULSE_RETURN_HOSTS = array(
		'pulse.neodigital.ca',
		'neo-pulse-static.onrender.com',
	);

	/** @var list<string> */
	private const STALE_SPA_PREFIXES = array(
		'/app',
		'/neo-pulse',
		'/mobile',
	);

	public static function init(): void {
		if ( ! self::is_neodigital_host() ) {
			return;
		}
		add_filter( 'allowed_redirect_hosts', array( __CLASS__, 'allow_pulse_hosts' ) );
		add_action( 'init', array( __CLASS__, 'add_rewrite' ), 5 );
		add_action( 'template_redirect', array( __CLASS__, 'maybe_handle_auth' ), 0 );
		add_action( 'template_redirect', array( __CLASS__, 'maybe_gate_stale_spa' ), 1 );
		add_action( 'rest_api_init', array( __CLASS__, 'register_rest' ) );
	}

	/**
	 * @param list<string> $hosts Allowed redirect hosts.
	 * @return list<string>
	 */
	public static function allow_pulse_hosts( array $hosts ): array {
		foreach ( self::PULSE_RETURN_HOSTS as $host ) {
			$hosts[] = $host;
		}
		return $hosts;
	}

	private static function is_neodigital_host(): bool {
		$host = strtolower( (string) wp_parse_url( home_url(), PHP_URL_HOST ) );
		return $host === 'neodigital.ca' || $host === 'www.neodigital.ca';
	}

	public static function add_rewrite(): void {
		add_rewrite_rule( '^neo-pulse-auth/?$', 'index.php?nd_pulse_wp_gate=1', 'top' );
		add_rewrite_tag( '%nd_pulse_wp_gate%', '1' );
	}

	public static function register_rest(): void {
		register_rest_route(
			self::REST_NS,
			'/pulse-gate/consume',
			array(
				'methods'             => 'POST',
				'callback'            => array( __CLASS__, 'rest_consume' ),
				'permission_callback' => '__return_true',
			)
		);
	}

	/**
	 * @param WP_REST_Request $request Request.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function rest_consume( WP_REST_Request $request ) {
		self::send_cors_headers();
		if ( $request->get_method() === 'OPTIONS' ) {
			return new WP_REST_Response( null, 204 );
		}

		$token = trim( (string) $request->get_param( 'token' ) );
		if ( $token === '' || ! preg_match( '/^[a-f0-9]{32,64}$/', $token ) ) {
			return new WP_REST_Response( array( 'ok' => false, 'error' => 'invalid_token' ), 400 );
		}

		$key  = self::TRANSIENT_PREFIX . $token;
		$data = get_transient( $key );
		delete_transient( $key );

		if ( ! is_array( $data ) || empty( $data['user_id'] ) ) {
			return new WP_REST_Response( array( 'ok' => false, 'error' => 'expired_token' ), 401 );
		}

		$user = get_userdata( (int) $data['user_id'] );
		if ( ! $user ) {
			return new WP_REST_Response( array( 'ok' => false, 'error' => 'user_missing' ), 401 );
		}

		return new WP_REST_Response(
			array(
				'ok'   => true,
				'user' => array(
					'id'          => (int) $user->ID,
					'email'       => (string) $user->user_email,
					'displayName' => (string) ( $user->display_name ?: $user->user_login ),
				),
			),
			200
		);
	}

	private static function send_cors_headers(): void {
		$origin = isset( $_SERVER['HTTP_ORIGIN'] ) ? (string) wp_unslash( $_SERVER['HTTP_ORIGIN'] ) : '';
		$host   = strtolower( (string) wp_parse_url( $origin, PHP_URL_HOST ) );
		if ( $host !== '' && in_array( $host, self::PULSE_RETURN_HOSTS, true ) ) {
			header( 'Access-Control-Allow-Origin: ' . $origin );
			header( 'Access-Control-Allow-Methods: POST, OPTIONS' );
			header( 'Access-Control-Allow-Headers: Content-Type' );
			header( 'Vary: Origin' );
		}
	}

	public static function maybe_handle_auth(): void {
		$path = self::request_path();
		$is_gate = $path === self::AUTH_PATH || $path === self::AUTH_PATH . '/'
			|| (string) get_query_var( 'nd_pulse_wp_gate' ) === '1';
		if ( ! $is_gate ) {
			return;
		}

		$return = isset( $_GET['return'] ) ? (string) wp_unslash( $_GET['return'] ) : '';
		$return = self::sanitize_return_url( $return );
		if ( $return === '' ) {
			status_header( 400 );
			nocache_headers();
			echo esc_html__( 'Missing or invalid return URL for Pulse gate.', 'neo-pulse-wp' );
			exit;
		}

		if ( ! is_user_logged_in() ) {
			$gate = home_url( self::AUTH_PATH . '/?return=' . rawurlencode( $return ) );
			wp_safe_redirect( wp_login_url( $gate ), 302 );
			exit;
		}

		$token = bin2hex( random_bytes( 24 ) );
		set_transient(
			self::TRANSIENT_PREFIX . $token,
			array(
				'user_id' => get_current_user_id(),
				'at'      => time(),
			),
			self::TOKEN_TTL
		);

		$joined = self::append_query( $return, self::TOKEN_QUERY, $token );
		wp_safe_redirect( $joined, 302 );
		exit;
	}

	public static function maybe_gate_stale_spa(): void {
		$path = self::request_path();
		if ( ! self::is_stale_spa_path( $path ) ) {
			return;
		}
		// Static assets under the SPA folders stay readable.
		if ( preg_match( '#^/(app|neo-pulse|mobile)/assets/#', $path ) ) {
			return;
		}

		$rest = self::strip_stale_spa_prefix( $path );
		$dest = 'https://pulse.neodigital.ca' . ( str_starts_with( $rest, '/' ) ? $rest : '/' . $rest );
		if ( ! empty( $_SERVER['QUERY_STRING'] ) ) {
			$dest .= '?' . (string) wp_unslash( $_SERVER['QUERY_STRING'] );
		}

		// Reporting hub under stale SPA folders stays public: send to live host, no login.
		if ( self::is_public_reporting_path( $path ) || self::is_public_reporting_path( $rest ) ) {
			wp_safe_redirect( $dest, 302 );
			exit;
		}

		if ( ! is_user_logged_in() ) {
			$here = home_url( $path );
			if ( ! empty( $_SERVER['QUERY_STRING'] ) ) {
				$here .= '?' . (string) wp_unslash( $_SERVER['QUERY_STRING'] );
			}
			wp_safe_redirect( wp_login_url( $here ), 302 );
			exit;
		}

		// Logged-in staff: send them to the live Pulse host (not the stale WP Engine copy).
		wp_safe_redirect( $dest, 302 );
		exit;
	}

	private static function strip_stale_spa_prefix( string $path ): string {
		$rest = $path;
		foreach ( self::STALE_SPA_PREFIXES as $prefix ) {
			if ( $path === $prefix ) {
				return '/';
			}
			if ( str_starts_with( $path, $prefix . '/' ) ) {
				$rest = substr( $path, strlen( $prefix ) ) ?: '/';
				break;
			}
		}
		if ( $rest === '/index.html' ) {
			return '/';
		}
		return $rest;
	}

	private static function request_path(): string {
		$uri = isset( $_SERVER['REQUEST_URI'] ) ? (string) wp_unslash( $_SERVER['REQUEST_URI'] ) : '/';
		$path = (string) ( wp_parse_url( $uri, PHP_URL_PATH ) ?: '/' );
		return untrailingslashit( $path ) === '' ? '/' : untrailingslashit( $path );
	}

	private static function is_stale_spa_path( string $path ): bool {
		foreach ( self::STALE_SPA_PREFIXES as $prefix ) {
			if ( $path === $prefix || str_starts_with( $path, $prefix . '/' ) ) {
				return true;
			}
		}
		return false;
	}

	private static function is_public_reporting_path( string $path ): bool {
		foreach ( array( '/white-label', '/reporting' ) as $public ) {
			if ( $path === $public || str_starts_with( $path, $public . '/' ) ) {
				return true;
			}
		}
		foreach ( self::STALE_SPA_PREFIXES as $prefix ) {
			foreach ( array( '/white-label', '/reporting' ) as $public ) {
				$full = $prefix . $public;
				if ( $path === $full || str_starts_with( $path, $full . '/' ) ) {
					return true;
				}
			}
		}
		return false;
	}

	private static function sanitize_return_url( string $url ): string {
		$url = trim( $url );
		if ( $url === '' || ! wp_http_validate_url( $url ) ) {
			return '';
		}
		$parts = wp_parse_url( $url );
		if ( ! is_array( $parts ) ) {
			return '';
		}
		$scheme = strtolower( (string) ( $parts['scheme'] ?? '' ) );
		$host   = strtolower( (string) ( $parts['host'] ?? '' ) );
		if ( $scheme !== 'https' || ! in_array( $host, self::PULSE_RETURN_HOSTS, true ) ) {
			return '';
		}
		$path = (string) ( $parts['path'] ?? '/' );
		// Never send the gate into reporting with a one-time auth token requirement;
		// reporting is public. Still allow return there if someone linked it.
		$query = isset( $parts['query'] ) ? '?' . $parts['query'] : '';
		$frag  = isset( $parts['fragment'] ) ? '#' . $parts['fragment'] : '';
		return 'https://' . $host . $path . $query . $frag;
	}

	private static function append_query( string $url, string $key, string $value ): string {
		$sep = str_contains( $url, '?' ) ? '&' : '?';
		return $url . $sep . rawurlencode( $key ) . '=' . rawurlencode( $value );
	}
}

Nd_Pulse_Wp_Gate::init();
