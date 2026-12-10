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
		$svc       = Neo_Pulse_App_Design_Surface_Service::class;

		if ( $sub === 'controls' && $method === 'GET' ) {
			Neo_Pulse_App_Api_Dispatcher::send_json( Neo_Pulse_App_Design_Surface_Catalog::controls_schema(), 200 );
			return;
		}
		if ( $sub === 'presets' && $method === 'GET' ) {
			self::send( $svc::list_presets() );
			return;
		}
		if ( $sub === 'me' && $method === 'GET' ) {
			self::send( $svc::get_my_design( $viewer_id ) );
			return;
		}
		if ( $sub === 'me' && $method === 'PATCH' ) {
			self::send( $svc::patch_my_design( $viewer_id, $body['patch'] ?? $body ) );
			return;
		}
		if ( $sub === 'me/reset' && $method === 'POST' ) {
			self::send( $svc::reset_my_design( $viewer_id, $body['confirm'] ?? null ) );
			return;
		}
		if ( $sub === 'me/validate' && $method === 'POST' ) {
			self::send( $svc::validate_patch( $viewer_id, 'me', $body['patch'] ?? $body ) );
			return;
		}
		if ( $sub === 'me/diff' && $method === 'GET' ) {
			$against = isset( $_GET['against'] ) ? (string) wp_unslash( $_GET['against'] ) : 'factory';
			self::send( $svc::get_diff( $viewer_id, 'me', $against ) );
			return;
		}
		if ( $sub === 'me/preset' && $method === 'POST' ) {
			self::send( $svc::apply_preset( $viewer_id, 'me', (string) ( $body['preset'] ?? '' ), $body['patch'] ?? null ) );
			return;
		}
		if ( $sub === 'me/history' && $method === 'GET' ) {
			self::send( $svc::list_history( $viewer_id, 'me' ) );
			return;
		}
		if ( $sub === 'me/restore' && $method === 'POST' ) {
			self::send( $svc::restore_revision( $viewer_id, 'me', (int) ( $body['revisionId'] ?? 0 ), $body['confirm'] ?? null ) );
			return;
		}
		if ( $sub === 'clone' && $method === 'POST' ) {
			self::send( $svc::clone_design( $viewer_id, (string) ( $body['source'] ?? '' ), (string) ( $body['target'] ?? '' ) ) );
			return;
		}
		if ( $sub === 'token' && $method === 'POST' ) {
			$label = isset( $body['label'] ) && is_string( $body['label'] ) ? $body['label'] : '';
			self::send( $svc::issue_token( $viewer_id, $label ) );
			return;
		}
		if ( $sub === 'token' && $method === 'DELETE' ) {
			$token_id = isset( $body['tokenId'] ) ? (int) $body['tokenId'] : null;
			self::send( $svc::revoke_token( $viewer_id, $token_id ) );
			return;
		}
		if ( preg_match( '#^tokens/(\d+)$#', $sub, $m ) && $method === 'DELETE' ) {
			self::send( $svc::revoke_token( $viewer_id, (int) $m[1] ) );
			return;
		}
		if ( $sub === 'users' && $method === 'GET' ) {
			self::send( $svc::list_users( $viewer_id ) );
			return;
		}
		if ( preg_match( '#^users/(\d+)$#', $sub, $m ) && $method === 'GET' ) {
			self::send( $svc::read_user_design( $viewer_id, (int) $m[1] ) );
			return;
		}
		if ( $sub === 'brands' && $method === 'GET' ) {
			self::send( $svc::list_brands() );
			return;
		}
		if ( $sub === 'brands' && $method === 'POST' ) {
			self::send( $svc::create_brand( $viewer_id, $body['name'] ?? null, $body['patch'] ?? null ) );
			return;
		}
		if ( preg_match( '#^brands/([a-z0-9-]+)$#', $sub, $m ) ) {
			if ( $method === 'GET' ) {
				self::send( $svc::get_brand( $m[1] ) );
				return;
			}
			if ( $method === 'PATCH' ) {
				self::send( $svc::patch_brand( $viewer_id, $m[1], $body['patch'] ?? $body ) );
				return;
			}
			if ( $method === 'DELETE' ) {
				self::send( $svc::delete_brand( $viewer_id, $m[1], $body['confirm'] ?? null ) );
				return;
			}
		}
		if ( preg_match( '#^brands/([a-z0-9-]+)/rename$#', $sub, $m ) && $method === 'PATCH' ) {
			self::send( $svc::rename_brand( $viewer_id, $m[1], $body['name'] ?? null ) );
			return;
		}
		if ( preg_match( '#^brands/([a-z0-9-]+)/reset$#', $sub, $m ) && $method === 'POST' ) {
			self::send( $svc::reset_brand( $viewer_id, $m[1], $body['confirm'] ?? null ) );
			return;
		}
		if ( preg_match( '#^brands/([a-z0-9-]+)/preset$#', $sub, $m ) && $method === 'POST' ) {
			self::send( $svc::apply_preset( $viewer_id, 'brand:' . $m[1], (string) ( $body['preset'] ?? '' ), $body['patch'] ?? null ) );
			return;
		}
		if ( preg_match( '#^brands/([a-z0-9-]+)/history$#', $sub, $m ) && $method === 'GET' ) {
			self::send( $svc::list_history( $viewer_id, 'brand:' . $m[1] ) );
			return;
		}
		if ( preg_match( '#^brands/([a-z0-9-]+)/restore$#', $sub, $m ) && $method === 'POST' ) {
			self::send( $svc::restore_revision( $viewer_id, 'brand:' . $m[1], (int) ( $body['revisionId'] ?? 0 ), $body['confirm'] ?? null ) );
			return;
		}
		if ( $sub === 'assignments' && $method === 'GET' ) {
			self::send( $svc::list_assignments() );
			return;
		}
		if ( $sub === 'assignments' && $method === 'PUT' ) {
			self::send( $svc::assign_brand( $viewer_id, (string) ( $body['clientSlug'] ?? '' ), (string) ( $body['brandSlug'] ?? '' ) ) );
			return;
		}
		if ( $sub === 'assignments/bulk' && $method === 'PUT' ) {
			self::send( $svc::bulk_assign_brand( $viewer_id, $body['clientSlugs'] ?? null, (string) ( $body['brandSlug'] ?? '' ) ) );
			return;
		}
		if ( preg_match( '#^assignments/([a-z0-9-]+)$#', $sub, $m ) && $method === 'DELETE' ) {
			self::send( $svc::unassign_brand( $viewer_id, $m[1] ) );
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
