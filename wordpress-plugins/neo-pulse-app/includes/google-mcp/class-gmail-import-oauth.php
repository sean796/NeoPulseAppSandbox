<?php
/**
 * Gmail meeting-import OAuth for sean@neodigital.ca.
 * Tokens live in encrypted wp_options (MySQL) so they survive Render redeploys
 * without colliding with Google Drive MCP tokens.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Gmail_Import_Oauth {

	const ALLOWED_EMAIL   = 'sean@neodigital.ca';
	const OPTION_KEY      = 'neo_pulse_gmail_import_oauth_tokens';
	const STATE_PREFIX    = 'neo_pulse_gmail_import_state_';
	const GMAIL_SCOPES    = 'https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/drive.readonly https://www.googleapis.com/auth/documents.readonly openid email profile';
	const GMAIL_PROFILE   = 'https://gmail.googleapis.com/gmail/v1/users/me/profile';
	const OAUTH_MSG_OK    = 'neo-pulse-gmail-import-oauth';
	const OAUTH_MSG_ERR   = 'neo-pulse-gmail-import-oauth-error';

	/**
	 * @param string              $subpath Route after tasks/meeting-import/.
	 * @param string              $method  HTTP method.
	 * @param array<string,mixed> $body    JSON body.
	 */
	public static function dispatch_http( string $subpath, string $method, array $body ): void {
		$subpath = trim( $subpath, '/' );
		$method  = strtoupper( $method );

		if ( $subpath === 'gmail/status' && $method === 'GET' ) {
			Neo_Pulse_App_Api_Dispatcher::send_json( self::connection_status() );
			return;
		}

		if ( $subpath === 'gmail/auth-url' && $method === 'POST' ) {
			$result = self::build_auth_url_response( $body );
			Neo_Pulse_App_Api_Dispatcher::send_json( $result['body'], $result['statusCode'] );
			return;
		}

		if ( $subpath === 'gmail/disconnect' && $method === 'POST' ) {
			self::clear_tokens();
			Neo_Pulse_App_Api_Dispatcher::send_json(
				array(
					'ok'        => true,
					'connected' => false,
				)
			);
			return;
		}

		if ( $subpath === 'gmail/scan' && $method === 'POST' ) {
			$result = Neo_Pulse_App_Gmail_Import_Client::scan( $body );
			Neo_Pulse_App_Api_Dispatcher::send_json( $result['body'], $result['statusCode'] );
			return;
		}

		if ( $subpath === 'gmail/read' && $method === 'POST' ) {
			$result = Neo_Pulse_App_Gmail_Import_Client::read( $body );
			Neo_Pulse_App_Api_Dispatcher::send_json( $result['body'], $result['statusCode'] );
			return;
		}

		Neo_Pulse_App_Api_Dispatcher::send_json(
			array(
				'ok'    => false,
				'error' => 'Not found',
				'path'  => 'tasks/meeting-import/' . $subpath,
			),
			404
		);
	}

	/**
	 * @return array{connected:bool,configured:bool,email:string,redirectUri:string,frontendUrl:string,error?:string}
	 */
	public static function connection_status(): array {
		$config = Neo_Pulse_App_Google_Mcp_Oauth::config_status();
		$base   = array(
			'connected'   => false,
			'configured'  => ! empty( $config['configured'] ),
			'email'       => '',
			'redirectUri' => Neo_Pulse_App_Google_Mcp_Oauth::redirect_uri(),
			'frontendUrl' => Neo_Pulse_App_Google_Mcp_Oauth::frontend_url(),
		);
		if ( empty( $config['configured'] ) ) {
			$base['error'] = 'Google OAuth not configured. Set Client ID and Client Secret on the hub.';
			return $base;
		}
		$tokens = self::get_tokens();
		if ( ! is_array( $tokens ) || empty( $tokens['refresh_token'] ) ) {
			return $base;
		}
		$access = self::get_valid_access_token();
		if ( is_wp_error( $access ) ) {
			$base['error'] = $access->get_error_message();
			return $base;
		}
		$email = isset( $tokens['email'] ) ? trim( (string) $tokens['email'] ) : '';
		if ( $email === '' ) {
			$email = self::fetch_gmail_email( (string) $access );
			if ( is_wp_error( $email ) ) {
				$base['error'] = $email->get_error_message();
				return $base;
			}
			self::save_tokens(
				array(
					'access_token'  => (string) $access,
					'refresh_token' => (string) $tokens['refresh_token'],
					'expires_in'    => 3000,
					'email'         => $email,
				)
			);
		}
		if ( strtolower( $email ) !== self::ALLOWED_EMAIL ) {
			$base['error'] = 'Connected Google account must be ' . self::ALLOWED_EMAIL . '. Disconnect and reconnect.';
			return $base;
		}
		$base['connected'] = true;
		$base['email']     = $email;
		return $base;
	}

	/**
	 * @param array<string,mixed> $body
	 * @return array{statusCode:int,body:array<string,mixed>}
	 */
	public static function build_auth_url_response( array $body ): array {
		if ( ! Neo_Pulse_App_Google_Mcp_Oauth::is_configured() ) {
			return array(
				'statusCode' => 503,
				'body'       => array(
					'ok'          => false,
					'error'       => 'Google OAuth not configured. Set Client ID and Client Secret on the hub.',
					'redirectUri' => Neo_Pulse_App_Google_Mcp_Oauth::redirect_uri(),
				),
			);
		}
		$user_id = Neo_Pulse_App_Auth_Session::user_id();
		if ( $user_id === null || $user_id < 1 ) {
			return array(
				'statusCode' => 401,
				'body'       => array( 'ok' => false, 'error' => 'A logged-in user is required to connect Gmail.' ),
			);
		}
		$frontend_origin = self::resolve_frontend_origin( $body );
		$state           = wp_generate_password( 40, false, false );
		set_transient(
			self::STATE_PREFIX . $state,
			array(
				'userId'         => (int) $user_id,
				'frontendOrigin' => $frontend_origin,
				'purpose'        => 'gmail-import',
			),
			600
		);
		$config  = Neo_Pulse_App_Google_Mcp_Oauth::load_oauth_client_config();
		$auth_url = add_query_arg(
			array(
				'client_id'     => $config['clientId'],
				'redirect_uri'  => Neo_Pulse_App_Google_Mcp_Oauth::redirect_uri(),
				'response_type' => 'code',
				'scope'         => self::GMAIL_SCOPES,
				'access_type'   => 'offline',
				'prompt'        => 'consent',
				'login_hint'    => self::ALLOWED_EMAIL,
				'state'         => $state,
			),
			Neo_Pulse_App_Google_Mcp_Oauth::GOOGLE_AUTH_URL
		);
		return array(
			'statusCode' => 200,
			'body'       => array(
				'ok'          => true,
				'authUrl'     => $auth_url,
				'redirectUri' => Neo_Pulse_App_Google_Mcp_Oauth::redirect_uri(),
				'frontendUrl' => $frontend_origin,
				'loginHint'   => self::ALLOWED_EMAIL,
			),
		);
	}

	/**
	 * Called from google-mcp/callback when state matches a gmail-import transient.
	 *
	 * @param array<string,mixed> $query
	 * @return bool True when this handler claimed the callback.
	 */
	public static function maybe_handle_callback( array $query ): bool {
		$state = isset( $query['state'] ) ? trim( (string) $query['state'] ) : '';
		if ( $state === '' ) {
			return false;
		}
		$key  = self::STATE_PREFIX . $state;
		$data = get_transient( $key );
		delete_transient( $key );
		if ( ! is_array( $data ) || (string) ( $data['purpose'] ?? '' ) !== 'gmail-import' ) {
			return false;
		}
		$frontend_origin = isset( $data['frontendOrigin'] ) ? trim( (string) $data['frontendOrigin'] ) : Neo_Pulse_App_Google_Mcp_Oauth::frontend_url();
		if ( ! empty( $query['error'] ) ) {
			$message = (string) $query['error'];
			if ( ! empty( $query['error_description'] ) ) {
				$message = (string) $query['error_description'];
			}
			self::finish_oauth_flow( false, $message, $frontend_origin );
			return true;
		}
		if ( ! Neo_Pulse_App_Google_Mcp_Oauth::is_configured() ) {
			self::finish_oauth_flow( false, 'Google OAuth not configured.', $frontend_origin );
			return true;
		}
		$code = isset( $query['code'] ) ? trim( (string) $query['code'] ) : '';
		if ( $code === '' ) {
			self::finish_oauth_flow( false, 'Google did not return an authorization code.', $frontend_origin );
			return true;
		}
		$config   = Neo_Pulse_App_Google_Mcp_Oauth::load_oauth_client_config();
		$response = wp_remote_post(
			Neo_Pulse_App_Google_Mcp_Oauth::GOOGLE_TOKEN_URL,
			array(
				'timeout' => 30,
				'body'    => array(
					'code'          => $code,
					'client_id'     => $config['clientId'],
					'client_secret' => $config['clientSecret'],
					'redirect_uri'  => Neo_Pulse_App_Google_Mcp_Oauth::redirect_uri(),
					'grant_type'    => 'authorization_code',
				),
			)
		);
		if ( is_wp_error( $response ) ) {
			self::finish_oauth_flow( false, $response->get_error_message(), $frontend_origin );
			return true;
		}
		$data_json = json_decode( wp_remote_retrieve_body( $response ), true );
		if ( ! is_array( $data_json ) || empty( $data_json['access_token'] ) ) {
			$msg = is_array( $data_json ) && ! empty( $data_json['error_description'] )
				? (string) $data_json['error_description']
				: ( is_array( $data_json ) && ! empty( $data_json['error'] ) ? (string) $data_json['error'] : 'Token exchange failed.' );
			self::finish_oauth_flow( false, $msg, $frontend_origin );
			return true;
		}
		$access = (string) $data_json['access_token'];
		$email  = self::fetch_gmail_email( $access );
		if ( is_wp_error( $email ) ) {
			self::finish_oauth_flow( false, $email->get_error_message(), $frontend_origin );
			return true;
		}
		if ( strtolower( $email ) !== self::ALLOWED_EMAIL ) {
			self::finish_oauth_flow(
				false,
				'Connected Google account was ' . $email . '. Only ' . self::ALLOWED_EMAIL . ' is allowed for meeting import.',
				$frontend_origin
			);
			return true;
		}
		self::save_tokens(
			array(
				'access_token'  => $access,
				'refresh_token' => isset( $data_json['refresh_token'] ) ? (string) $data_json['refresh_token'] : '',
				'expires_in'    => isset( $data_json['expires_in'] ) ? (int) $data_json['expires_in'] : 3600,
				'email'         => $email,
			)
		);
		self::finish_oauth_flow( true, 'Gmail connected for meeting import. You can close this window.', $frontend_origin );
		return true;
	}

	/**
	 * @return string|WP_Error
	 */
	public static function get_valid_access_token() {
		$tokens = self::get_tokens();
		if ( ! is_array( $tokens ) ) {
			return new WP_Error( 'neo_pulse_gmail_import_not_connected', 'Gmail is not connected. Connect ' . self::ALLOWED_EMAIL . ' first.' );
		}
		if ( empty( $tokens['access_token'] ) && ! empty( $tokens['refresh_token'] ) ) {
			return self::refresh_access_token( $tokens );
		}
		if ( empty( $tokens['access_token'] ) ) {
			return new WP_Error( 'neo_pulse_gmail_import_not_connected', 'Gmail is not connected. Connect ' . self::ALLOWED_EMAIL . ' first.' );
		}
		$expiry        = isset( $tokens['expiry_date'] ) ? (int) $tokens['expiry_date'] : 0;
		$now_ms        = (int) round( microtime( true ) * 1000 );
		$needs_refresh = $expiry > 0 && $now_ms >= ( $expiry - 60000 ) && ! empty( $tokens['refresh_token'] );
		if ( ! $needs_refresh ) {
			return (string) $tokens['access_token'];
		}
		return self::refresh_access_token( $tokens );
	}

	/**
	 * @return array{access_token:string,refresh_token?:string,expiry_date?:int,email?:string}|null
	 */
	public static function get_tokens(): ?array {
		$raw = get_option( self::OPTION_KEY, null );
		if ( ! is_string( $raw ) || $raw === '' ) {
			return null;
		}
		$json = self::decrypt( $raw );
		if ( $json === null ) {
			return null;
		}
		$data = json_decode( $json, true );
		if ( ! is_array( $data ) ) {
			return null;
		}
		if ( empty( $data['access_token'] ) && empty( $data['refresh_token'] ) ) {
			return null;
		}
		return $data;
	}

	/**
	 * @param array<string,mixed> $tokens
	 */
	public static function save_tokens( array $tokens ): void {
		$existing = self::get_tokens();
		$expiry   = 0;
		if ( ! empty( $tokens['expiry_date'] ) ) {
			$expiry = (int) $tokens['expiry_date'];
		} elseif ( ! empty( $tokens['expires_in'] ) ) {
			$expiry = (int) round( ( microtime( true ) * 1000 ) + ( (int) $tokens['expires_in'] * 1000 ) );
		}
		$store = array(
			'access_token'  => isset( $tokens['access_token'] ) ? (string) $tokens['access_token'] : '',
			'refresh_token' => isset( $tokens['refresh_token'] ) ? (string) $tokens['refresh_token'] : '',
			'expiry_date'   => $expiry,
			'email'         => isset( $tokens['email'] ) ? trim( (string) $tokens['email'] ) : '',
		);
		if ( $store['refresh_token'] === '' && is_array( $existing ) && ! empty( $existing['refresh_token'] ) ) {
			$store['refresh_token'] = (string) $existing['refresh_token'];
		}
		if ( $store['email'] === '' && is_array( $existing ) && ! empty( $existing['email'] ) ) {
			$store['email'] = (string) $existing['email'];
		}
		$encrypted = self::encrypt( wp_json_encode( $store ) );
		if ( $encrypted === null ) {
			return;
		}
		update_option( self::OPTION_KEY, $encrypted, false );
	}

	public static function clear_tokens(): void {
		delete_option( self::OPTION_KEY );
	}

	/**
	 * @param array<string,mixed> $tokens
	 * @return string|WP_Error
	 */
	private static function refresh_access_token( array $tokens ) {
		$config   = Neo_Pulse_App_Google_Mcp_Oauth::load_oauth_client_config();
		$response = wp_remote_post(
			Neo_Pulse_App_Google_Mcp_Oauth::GOOGLE_TOKEN_URL,
			array(
				'timeout' => 20,
				'body'    => array(
					'client_id'     => $config['clientId'],
					'client_secret' => $config['clientSecret'],
					'refresh_token' => (string) $tokens['refresh_token'],
					'grant_type'    => 'refresh_token',
				),
			)
		);
		if ( is_wp_error( $response ) ) {
			return $response;
		}
		$code = (int) wp_remote_retrieve_response_code( $response );
		$data = json_decode( wp_remote_retrieve_body( $response ), true );
		if ( $code < 200 || $code >= 300 || ! is_array( $data ) || empty( $data['access_token'] ) ) {
			$msg = is_array( $data ) && ! empty( $data['error_description'] )
				? (string) $data['error_description']
				: 'Gmail token refresh failed.';
			return new WP_Error( 'neo_pulse_gmail_import_refresh', $msg );
		}
		self::save_tokens(
			array(
				'access_token'  => (string) $data['access_token'],
				'refresh_token' => isset( $data['refresh_token'] ) ? (string) $data['refresh_token'] : (string) $tokens['refresh_token'],
				'expires_in'    => isset( $data['expires_in'] ) ? (int) $data['expires_in'] : 3600,
				'email'         => isset( $tokens['email'] ) ? (string) $tokens['email'] : '',
			)
		);
		return (string) $data['access_token'];
	}

	/**
	 * @return string|WP_Error
	 */
	private static function fetch_gmail_email( string $access_token ) {
		$response = wp_remote_get(
			self::GMAIL_PROFILE,
			array(
				'timeout' => 20,
				'headers' => array(
					'Authorization' => 'Bearer ' . $access_token,
				),
			)
		);
		if ( is_wp_error( $response ) ) {
			return $response;
		}
		$code = (int) wp_remote_retrieve_response_code( $response );
		$data = json_decode( wp_remote_retrieve_body( $response ), true );
		if ( $code !== 200 || ! is_array( $data ) || empty( $data['emailAddress'] ) ) {
			$msg = is_array( $data ) && ! empty( $data['error']['message'] )
				? (string) $data['error']['message']
				: 'Could not read Gmail profile. Enable the Gmail API on the Google Cloud project.';
			return new WP_Error( 'neo_pulse_gmail_import_profile', $msg );
		}
		return strtolower( trim( (string) $data['emailAddress'] ) );
	}

	/**
	 * @param array<string,mixed> $body
	 */
	private static function resolve_frontend_origin( array $body ): string {
		$from_body = isset( $body['frontendOrigin'] ) ? trim( (string) $body['frontendOrigin'] ) : '';
		if ( $from_body !== '' && preg_match( '#^https?://#i', $from_body ) ) {
			$parts = wp_parse_url( $from_body );
			if ( is_array( $parts ) && ! empty( $parts['scheme'] ) && ! empty( $parts['host'] ) ) {
				$port = isset( $parts['port'] ) ? ':' . (int) $parts['port'] : '';
				return strtolower( $parts['scheme'] ) . '://' . strtolower( $parts['host'] ) . $port;
			}
		}
		$configured = Neo_Pulse_App_Google_Mcp_Oauth::frontend_url();
		if ( $configured !== '' && preg_match( '#^https?://#i', $configured ) ) {
			$parts = wp_parse_url( $configured );
			if ( is_array( $parts ) && ! empty( $parts['scheme'] ) && ! empty( $parts['host'] ) ) {
				$port = isset( $parts['port'] ) ? ':' . (int) $parts['port'] : '';
				return strtolower( $parts['scheme'] ) . '://' . strtolower( $parts['host'] ) . $port;
			}
		}
		return $configured !== '' ? rtrim( $configured, '/' ) : home_url( '/' );
	}

	private static function finish_oauth_flow( bool $success, string $message, string $frontend_origin ): void {
		$params = $success
			? 'gmailImport=connected'
			: 'gmailImport=error&message=' . rawurlencode( $message );
		$target = rtrim( $frontend_origin, '/' ) . '/?' . $params;
		Neo_Pulse_App_Google_Mcp_Oauth::render_oauth_completion_page_public(
			$success,
			$message,
			$target,
			$frontend_origin,
			$success ? self::OAUTH_MSG_OK : self::OAUTH_MSG_ERR,
			$success ? 'Gmail connected' : 'Gmail connection failed'
		);
	}

	private static function encryption_key(): string {
		if ( defined( 'NEO_PULSE_APP_SESSION_SECRET' ) && NEO_PULSE_APP_SESSION_SECRET !== '' ) {
			return hash( 'sha256', (string) NEO_PULSE_APP_SESSION_SECRET, true );
		}
		if ( function_exists( 'wp_salt' ) ) {
			return hash( 'sha256', (string) wp_salt( 'neo-pulse_gmail_import' ), true );
		}
		return hash( 'sha256', 'neo-pulse-gmail-import-dev', true );
	}

	private static function encrypt( string $plaintext ): ?string {
		if ( ! function_exists( 'openssl_encrypt' ) ) {
			return null;
		}
		$iv  = random_bytes( 12 );
		$tag = '';
		$ct  = openssl_encrypt( $plaintext, 'aes-256-gcm', self::encryption_key(), OPENSSL_RAW_DATA, $iv, $tag, '', 16 );
		if ( $ct === false ) {
			return null;
		}
		return base64_encode( $iv . $tag . $ct );
	}

	private static function decrypt( string $encoded ): ?string {
		if ( ! function_exists( 'openssl_decrypt' ) ) {
			return null;
		}
		$raw = base64_decode( $encoded, true );
		if ( ! is_string( $raw ) || strlen( $raw ) < 29 ) {
			return null;
		}
		$iv  = substr( $raw, 0, 12 );
		$tag = substr( $raw, 12, 16 );
		$ct  = substr( $raw, 28 );
		$pt  = openssl_decrypt( $ct, 'aes-256-gcm', self::encryption_key(), OPENSSL_RAW_DATA, $iv, $tag );
		return is_string( $pt ) ? $pt : null;
	}
}
