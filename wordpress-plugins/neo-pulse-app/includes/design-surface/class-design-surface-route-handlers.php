<?php
/**
 * /api/design-surface/* routes.
 * Session routes use the signed-in user. `share` is public and returns the design for that client share.
 * `mcp` authenticates with the user's bearer token inside the MCP handler.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Design_Surface_Route_Handlers {

	/**
	 * @param array<string,mixed> $body
	 */
	public static function dispatch_http( string $sub, string $method, array $body ): void {
		$sub    = trim( $sub, '/' );
		$method = strtoupper( $method );

		if ( $sub === 'mcp' && $method === 'POST' ) {
			Neo_Pulse_App_Design_Surface_Mcp::dispatch_http( $body );
			return;
		}

		if ( $sub === 'share' && $method === 'GET' ) {
			$slug = isset( $_GET['clientSlug'] ) ? (string) wp_unslash( $_GET['clientSlug'] ) : '';
			self::send( Neo_Pulse_App_Design_Surface_Service::share_brand_for_client( $slug ) );
			return;
		}

		$user = Neo_Pulse_App_Auth_Session::require_user();
		if ( null === $user ) {
			Neo_Pulse_App_Api_Dispatcher::send_json( array( 'ok' => false, 'error' => 'Unauthorized' ), 401 );
			return;
		}
		$viewer_id = (int) $user['id'];

		if ( $sub === 'me' && $method === 'GET' ) {
			self::send( Neo_Pulse_App_Design_Surface_Service::get_my_design( $viewer_id ) );
			return;
		}
		if ( $sub === 'me' && $method === 'PATCH' ) {
			$patch = isset( $body['patch'] ) ? $body['patch'] : $body;
			self::send( Neo_Pulse_App_Design_Surface_Service::patch_my_design( $viewer_id, $patch ) );
			return;
		}
		if ( $sub === 'me/reset' && $method === 'POST' ) {
			self::send( Neo_Pulse_App_Design_Surface_Service::reset_my_design( $viewer_id, $body['confirm'] ?? null ) );
			return;
		}
		if ( $sub === 'token' && $method === 'POST' ) {
			$label = isset( $body['label'] ) && is_string( $body['label'] ) ? $body['label'] : '';
			self::send( Neo_Pulse_App_Design_Surface_Service::issue_token( $viewer_id, $label ) );
			return;
		}
		if ( $sub === 'token' && $method === 'DELETE' ) {
			$token_id = isset( $body['tokenId'] ) ? (int) $body['tokenId'] : null;
			self::send( Neo_Pulse_App_Design_Surface_Service::revoke_token( $viewer_id, $token_id ) );
			return;
		}
		if ( preg_match( '#^tokens/(\d+)$#', $sub, $m ) && $method === 'DELETE' ) {
			self::send( Neo_Pulse_App_Design_Surface_Service::revoke_token( $viewer_id, (int) $m[1] ) );
			return;
		}
		if ( $sub === 'users' && $method === 'GET' ) {
			self::send( Neo_Pulse_App_Design_Surface_Service::list_users( $viewer_id ) );
			return;
		}
		if ( preg_match( '#^users/(\d+)$#', $sub, $m ) && $method === 'GET' ) {
			self::send( Neo_Pulse_App_Design_Surface_Service::read_user_design( $viewer_id, (int) $m[1] ) );
			return;
		}
		if ( $sub === 'brands' && $method === 'GET' ) {
			self::send( Neo_Pulse_App_Design_Surface_Service::list_brands() );
			return;
		}
		if ( $sub === 'brands' && $method === 'POST' ) {
			self::send( Neo_Pulse_App_Design_Surface_Service::create_brand( $viewer_id, $body['name'] ?? null, $body['patch'] ?? null ) );
			return;
		}
		if ( preg_match( '#^brands/([a-z0-9-]+)$#', $sub, $m ) && $method === 'GET' ) {
			self::send( Neo_Pulse_App_Design_Surface_Service::get_brand( $m[1] ) );
			return;
		}
		if ( preg_match( '#^brands/([a-z0-9-]+)$#', $sub, $m ) && $method === 'PATCH' ) {
			$patch = isset( $body['patch'] ) ? $body['patch'] : $body;
			self::send( Neo_Pulse_App_Design_Surface_Service::patch_brand( $viewer_id, $m[1], $patch ) );
			return;
		}
		if ( preg_match( '#^brands/([a-z0-9-]+)/reset$#', $sub, $m ) && $method === 'POST' ) {
			self::send( Neo_Pulse_App_Design_Surface_Service::reset_brand( $viewer_id, $m[1], $body['confirm'] ?? null ) );
			return;
		}
		if ( $sub === 'assignments' && $method === 'GET' ) {
			self::send( Neo_Pulse_App_Design_Surface_Service::list_assignments() );
			return;
		}
		if ( $sub === 'assignments' && $method === 'PUT' ) {
			$client = isset( $body['clientSlug'] ) && is_string( $body['clientSlug'] ) ? $body['clientSlug'] : '';
			$brand  = isset( $body['brandSlug'] ) && is_string( $body['brandSlug'] ) ? $body['brandSlug'] : '';
			self::send( Neo_Pulse_App_Design_Surface_Service::assign_brand( $viewer_id, $client, $brand ) );
			return;
		}

		Neo_Pulse_App_Api_Dispatcher::send_json( array( 'ok' => false, 'error' => 'Not found' ), 404 );
	}

	/**
	 * @param array{status:int,body:array<string,mixed>} $result
	 */
	private static function send( array $result ): void {
		Neo_Pulse_App_Api_Dispatcher::send_json( $result['body'], $result['status'] );
	}
}
