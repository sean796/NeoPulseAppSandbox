<?php
/**
 * HTTP session for NEO Pulse app users (signed cookie, no PHP session files).
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Auth_Session {

	const COOKIE_NAME = 'neo_pulse_session';

	/** Owner sign-in used when the login email is left blank, and for local auto sign-in. */
	const DEFAULT_LOGIN_EMAIL = 'sean@neodigital.ca';

	/** Bot account excluded from browser sign-in. */
	const BOT_LOGIN_EMAIL = 'pulse@neodigital.ca';

	public static function is_allowed_login_email( string $email ): bool {
		$normalized = sanitize_email( strtolower( trim( $email ) ) );
		if ( $normalized === '' || $normalized === self::BOT_LOGIN_EMAIL ) {
			return false;
		}
		$user = Neo_Pulse_App_Teams_Store::get_user_by_email( $normalized );
		if ( ! $user ) {
			return false;
		}
		$teams = Neo_Pulse_App_Teams_Store::list_teams_for_user( (int) $user['id'] );
		return count( $teams ) > 0;
	}

	public static function start(): void {
		// Kept for callers; signed cookies do not need PHP sessions.
	}

	private static function secret(): string {
		if ( defined( 'NEO_PULSE_APP_SESSION_SECRET' ) && NEO_PULSE_APP_SESSION_SECRET !== '' ) {
			return (string) NEO_PULSE_APP_SESSION_SECRET;
		}
		if ( function_exists( 'wp_salt' ) ) {
			return wp_salt( 'neo-pulse_app_session' );
		}
		if ( defined( 'AUTH_KEY' ) && AUTH_KEY !== '' ) {
			return (string) AUTH_KEY;
		}
		return '';
	}

	/**
	 * WP REST permission callback: a valid app session (cookie or Bearer).
	 *
	 * @param mixed $request Unused.
	 */
	public static function rest_permission( $request ): bool {
		unset( $request );
		return self::require_user() !== null;
	}

	/**
	 * @return array{uid:int,tid:?int,exp:int}|null
	 */
	private static function decode_token( string $token ): ?array {
		$sep = strrpos( $token, '|' );
		if ( $sep === false ) {
			return null;
		}
		$b64 = substr( $token, 0, $sep );
		$sig = substr( $token, $sep + 1 );
		if ( $b64 === '' || $sig === '' ) {
			return null;
		}
		if ( ! hash_equals( hash_hmac( 'sha256', $b64, self::secret() ), $sig ) ) {
			return null;
		}
		$pad   = ( 4 - ( strlen( $b64 ) % 4 ) ) % 4;
		$json  = base64_decode( strtr( $b64, '-_', '+/' ) . str_repeat( '=', $pad ), true );
		$data  = is_string( $json ) ? json_decode( $json, true ) : null;
		if ( ! is_array( $data ) || empty( $data['uid'] ) || empty( $data['exp'] ) ) {
			return null;
		}
		if ( (int) $data['exp'] < time() ) {
			return null;
		}
		return array(
			'uid' => (int) $data['uid'],
			'tid' => isset( $data['tid'] ) ? (int) $data['tid'] : null,
			'exp' => (int) $data['exp'],
		);
	}

	private static function read_bearer_header(): string {
		$auth = isset( $_SERVER['HTTP_AUTHORIZATION'] ) ? (string) wp_unslash( $_SERVER['HTTP_AUTHORIZATION'] ) : '';
		if ( $auth === '' && isset( $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ) ) {
			$auth = (string) wp_unslash( $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] );
		}
		if ( preg_match( '/^Bearer\s+(\S+)/i', $auth, $m ) ) {
			return rawurldecode( $m[1] );
		}
		return '';
	}

	private static function read_token_from_request(): string {
		$bearer = self::read_bearer_header();
		if ( $bearer !== '' ) {
			return $bearer;
		}
		if ( isset( $_COOKIE[ self::COOKIE_NAME ] ) ) {
			return rawurldecode( (string) wp_unslash( $_COOKIE[ self::COOKIE_NAME ] ) );
		}
		$raw = isset( $_SERVER['HTTP_COOKIE'] ) ? (string) wp_unslash( $_SERVER['HTTP_COOKIE'] ) : '';
		if ( $raw === '' ) {
			return '';
		}
		foreach ( explode( ';', $raw ) as $part ) {
			$part = trim( $part );
			if ( strncmp( $part, self::COOKIE_NAME . '=', strlen( self::COOKIE_NAME ) + 1 ) === 0 ) {
				return rawurldecode( substr( $part, strlen( self::COOKIE_NAME ) + 1 ) );
			}
		}
		return '';
	}

	/**
	 * Resolves the active auth context from Bearer token (session, persistent dsn_ user token,
	 * or persistent tsk_ task token) or session cookie.
	 *
	 * @return array{uid:int,tid:?int,scope:string,scoped_task_id:?int}|null
	 */
	public static function resolve_auth_context(): ?array {
		$bearer = self::read_bearer_header();
		if ( $bearer !== '' ) {
			if ( str_starts_with( $bearer, 'tsk_' ) && class_exists( 'Neo_Pulse_App_Task_Tokens_Store' ) ) {
				$resolved = Neo_Pulse_App_Task_Tokens_Store::resolve_token( $bearer );
				if ( ! is_array( $resolved ) ) {
					return null;
				}
				return array(
					'uid'            => (int) $resolved['ownerUserId'],
					'tid'            => (int) $resolved['teamId'] > 0 ? (int) $resolved['teamId'] : null,
					'scope'          => 'task_token',
					'scoped_task_id' => (int) $resolved['taskId'],
				);
			}
			if ( str_starts_with( $bearer, 'dsn_' ) && class_exists( 'Neo_Pulse_App_Design_Surface_Store' ) ) {
				$uid = Neo_Pulse_App_Design_Surface_Store::user_id_for_token( $bearer );
				if ( $uid === null || $uid <= 0 ) {
					return null;
				}
				return array(
					'uid'            => $uid,
					'tid'            => null,
					'scope'          => 'user_token',
					'scoped_task_id' => null,
				);
			}
			$decoded = self::decode_token( $bearer );
			if ( ! is_array( $decoded ) ) {
				return null;
			}
			return array(
				'uid'            => (int) $decoded['uid'],
				'tid'            => $decoded['tid'],
				'scope'          => 'session',
				'scoped_task_id' => null,
			);
		}

		$token = self::read_token_from_request();
		if ( $token === '' ) {
			return null;
		}
		$decoded = self::decode_token( $token );
		if ( ! is_array( $decoded ) ) {
			return null;
		}
		return array(
			'uid'            => (int) $decoded['uid'],
			'tid'            => $decoded['tid'],
			'scope'          => 'session',
			'scoped_task_id' => null,
		);
	}

	/**
	 * @return array{uid:int,tid:?int,exp:int}|null
	 */
	private static function read_payload(): ?array {
		$ctx = self::resolve_auth_context();
		if ( ! is_array( $ctx ) ) {
			return null;
		}
		return array(
			'uid' => (int) $ctx['uid'],
			'tid' => $ctx['tid'],
			'exp' => time() + 60,
		);
	}

	public static function scoped_task_id(): ?int {
		$ctx = self::resolve_auth_context();
		return is_array( $ctx ) && isset( $ctx['scoped_task_id'] ) ? (int) $ctx['scoped_task_id'] : null;
	}

	private static function encode_token( int $user_id, ?int $team_id ): string {
		$payload = wp_json_encode(
			array(
				'uid' => $user_id,
				'tid' => $team_id,
				'exp' => time() + DAY_IN_SECONDS * 14,
			)
		);
		$b64 = rtrim( strtr( base64_encode( (string) $payload ), '+/', '-_' ), '=' );
		$sig = hash_hmac( 'sha256', $b64, self::secret() );
		return $b64 . '|' . $sig;
	}

	private static function write_cookie( int $user_id, ?int $team_id ): void {
		$value = self::encode_token( $user_id, $team_id );
		if ( headers_sent() ) {
			$_COOKIE[ self::COOKIE_NAME ] = $value;
			return;
		}
		setcookie(
			self::COOKIE_NAME,
			$value,
			array(
				// Persistent for the token lifetime (14 days, see encode_token):
				// browser callers that send only the cookie must stay signed in
				// across browser restarts, same as the stored Bearer token.
				'expires'  => time() + DAY_IN_SECONDS * 14,
				'path'     => '/',
				'domain'   => '',
				'secure'   => is_ssl(),
				'httponly' => true,
				'samesite' => 'Lax',
			)
		);
		$_COOKIE[ self::COOKIE_NAME ] = $value;
	}

	public static function user_id(): ?int {
		$data = self::read_payload();
		return $data ? $data['uid'] : null;
	}

	public static function active_team_id(): ?int {
		$data = self::read_payload();
		if ( ! $data || empty( $data['tid'] ) ) {
			return null;
		}
		return (int) $data['tid'];
	}

	public static function set_session( int $user_id, ?int $team_id ): void {
		self::write_cookie( $user_id, ( $team_id === null || $team_id <= 0 ) ? null : $team_id );
	}

	/** Bearer token for the browser. Does not set a cookie. */
	public static function issue_token( int $user_id, ?int $team_id ): string {
		return self::encode_token( $user_id, ( $team_id === null || $team_id <= 0 ) ? null : $team_id );
	}

	public static function current_token(): string {
		return self::read_token_from_request();
	}

	public static function set_user( int $user_id ): void {
		$team_id = self::active_team_id();
		self::write_cookie( $user_id, $team_id );
	}

	public static function set_active_team( ?int $team_id ): void {
		$user_id = self::user_id();
		if ( $user_id === null ) {
			$payload = self::read_payload();
			$user_id = $payload ? $payload['uid'] : null;
		}
		if ( $user_id === null ) {
			return;
		}
		self::write_cookie( $user_id, ( $team_id === null || $team_id <= 0 ) ? null : $team_id );
	}

	public static function clear(): void {
		if ( ! headers_sent() ) {
			setcookie(
				self::COOKIE_NAME,
				'',
				array(
					'expires'  => time() - DAY_IN_SECONDS,
					'path'     => '/',
					'domain'   => '',
					'secure'   => is_ssl(),
					'httponly' => true,
					'samesite' => 'Lax',
				)
			);
		}
		unset( $_COOKIE[ self::COOKIE_NAME ] );
	}

	private static function is_local_dev_host(): bool {
		$host = isset( $_SERVER['HTTP_HOST'] ) ? strtolower( (string) wp_unslash( $_SERVER['HTTP_HOST'] ) ) : '';
		$host = (string) preg_replace( '/:\d+$/', '', $host );
		return $host === 'neopulse.local' || $host === 'localhost' || $host === '127.0.0.1';
	}

	/**
	 * Sign in as DEFAULT_LOGIN_EMAIL and write the session cookie.
	 *
	 * @return array<string,mixed>|null
	 */
	public static function sign_in_default_user(): ?array {
		$user = Neo_Pulse_App_Teams_Store::get_user_by_email( self::DEFAULT_LOGIN_EMAIL );
		if ( ! $user ) {
			return null;
		}
		$user_id = (int) $user['id'];
		$teams   = Neo_Pulse_App_Teams_Store::list_teams_for_user( $user_id );
		$team_id = count( $teams ) > 0 ? (int) $teams[0]['id'] : null;
		self::set_session( $user_id, $team_id );
		return $user;
	}

	public static function require_user(): ?array {
		$user_id = self::user_id();
		if ( $user_id === null && self::read_bearer_header() !== '' ) {
			return null;
		}
		if ( $user_id === null && self::is_local_dev_host() ) {
			$user = self::sign_in_default_user();
			if ( $user ) {
				return $user;
			}
		}
		if ( $user_id === null ) {
			return null;
		}
		return Neo_Pulse_App_Teams_Store::get_user_by_id( $user_id );
	}

	/**
	 * Short-lived bearer token for server worker API calls.
	 */
	public static function mint_bearer_token( int $user_id, ?int $team_id, int $ttl_seconds = 3600 ): string {
		$payload = wp_json_encode(
			array(
				'uid' => $user_id,
				'tid' => ( $team_id === null || $team_id <= 0 ) ? null : $team_id,
				'exp' => time() + max( 60, $ttl_seconds ),
			)
		);
		$b64 = rtrim( strtr( base64_encode( (string) $payload ), '+/', '-_' ), '=' );
		$sig = hash_hmac( 'sha256', $b64, self::secret() );
		return $b64 . '|' . $sig;
	}
}
