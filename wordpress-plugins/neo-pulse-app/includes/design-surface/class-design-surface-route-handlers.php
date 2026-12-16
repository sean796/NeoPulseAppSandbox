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

		$viewer_id = self::resolve_viewer_id();
		if ( null === $viewer_id ) {
			Neo_Pulse_App_Api_Dispatcher::send_json( array( 'ok' => false, 'error' => 'Unauthorized' ), 401 );
			return;
		}
		$svc = Neo_Pulse_App_Design_Surface_Service::class;

		if ( $sub === 'guide' && $method === 'GET' ) {
			self::send( Neo_Pulse_App_Design_Surface_Guide::agent_guide( $viewer_id ) );
			return;
		}
		if ( $sub === 'widgets/surfaces' && $method === 'GET' ) {
			Neo_Pulse_App_Api_Dispatcher::send_json( array( 'ok' => true, 'surfaces' => Neo_Pulse_App_Design_Surface_Widgets::surfaces_summary() ), 200 );
			return;
		}
		if ( $sub === 'widgets/catalog' && $method === 'GET' ) {
			$sid    = isset( $_GET['surfaceId'] ) ? (string) wp_unslash( $_GET['surfaceId'] ) : '';
			$cat    = isset( $_GET['category'] ) ? (string) wp_unslash( $_GET['category'] ) : '';
			$target = isset( $_GET['target'] ) ? (string) wp_unslash( $_GET['target'] ) : 'me';
			$listed = Neo_Pulse_App_Design_Surface_Custom_Widget_Ops::list_widgets( $viewer_id, $target );
			if ( $listed['status'] >= 400 ) {
				self::send( $listed );
				return;
			}
			$custom = is_array( $listed['body']['customWidgets'] ?? null ) ? $listed['body']['customWidgets'] : array();
			Neo_Pulse_App_Api_Dispatcher::send_json( array( 'ok' => true, 'widgets' => Neo_Pulse_App_Design_Surface_Widgets::widgets_summary( $sid, $cat, $custom ) ), 200 );
			return;
		}
		if ( $sub === 'layout-presets' && $method === 'GET' ) {
			self::send( Neo_Pulse_App_Design_Surface_Layout_Presets::list_presets() );
			return;
		}
		$exp = self::expected_email_from_request( $body );

		if ( preg_match( '#^(me|brand:[a-z0-9-]+)/layout-presets/([a-z0-9-]+)$#', $sub, $m ) && $method === 'POST' ) {
			self::send( Neo_Pulse_App_Design_Surface_Layout_Presets::apply_preset( $viewer_id, $m[1], $m[2], ! empty( $body['dryRun'] ), $exp ) );
			return;
		}
		if ( preg_match( '#^(me|brand:[a-z0-9-]+|user:\d+)/map$#', $sub, $m ) && $method === 'GET' ) {
			self::send( Neo_Pulse_App_Design_Surface_Guide::layout_map( $viewer_id, $m[1] ) );
			return;
		}
		if ( preg_match( '#^(me|brand:[a-z0-9-]+|user:\d+)/surfaces/([a-z0-9._-]+)$#', $sub, $m ) ) {
			if ( $method === 'GET' ) {
				self::send( Neo_Pulse_App_Design_Surface_Widget_Ops::get_surface( $viewer_id, $m[1], $m[2] ) );
				return;
			}
			if ( $method === 'PUT' ) {
				self::send( Neo_Pulse_App_Design_Surface_Widget_Ops::set_surface( $viewer_id, $m[1], $m[2], $body['layout'] ?? $body, ! empty( $body['dryRun'] ), $exp ) );
				return;
			}
		}
		if ( preg_match( '#^(me|brand:[a-z0-9-]+|user:\d+)/surfaces/([a-z0-9._-]+)/ops$#', $sub, $m ) && $method === 'POST' ) {
			self::send( Neo_Pulse_App_Design_Surface_Widget_Ops::batch_ops( $viewer_id, $m[1], $m[2], $body['ops'] ?? null, ! empty( $body['dryRun'] ), $exp ) );
			return;
		}
		if ( preg_match( '#^(me|brand:[a-z0-9-]+|user:\d+)/surfaces/([a-z0-9._-]+)/reset$#', $sub, $m ) && $method === 'POST' ) {
			self::send( Neo_Pulse_App_Design_Surface_Widget_Ops::reset_surface( $viewer_id, $m[1], $m[2], $body['confirm'] ?? null, $exp ) );
			return;
		}
		if ( preg_match( '#^(me|brand:[a-z0-9-]+|user:\d+)/custom-widgets$#', $sub, $m ) ) {
			if ( $method === 'GET' ) {
				self::send( Neo_Pulse_App_Design_Surface_Custom_Widget_Ops::list_widgets( $viewer_id, $m[1] ) );
				return;
			}
			if ( $method === 'POST' ) {
				self::send( Neo_Pulse_App_Design_Surface_Custom_Widget_Ops::create_widget( $viewer_id, $m[1], $body['widget'] ?? $body, ! empty( $body['dryRun'] ), $exp ) );
				return;
			}
		}
		if ( preg_match( '#^(me|brand:[a-z0-9-]+|user:\d+)/custom-widgets/(custom\.[a-z][a-z0-9_-]{1,47})$#', $sub, $m ) ) {
			if ( $method === 'PATCH' ) {
				self::send( Neo_Pulse_App_Design_Surface_Custom_Widget_Ops::update_widget( $viewer_id, $m[1], $m[2], $body['patch'] ?? $body, ! empty( $body['dryRun'] ), $exp ) );
				return;
			}
			if ( $method === 'DELETE' ) {
				self::send( Neo_Pulse_App_Design_Surface_Custom_Widget_Ops::delete_widget( $viewer_id, $m[1], $m[2], $body['confirm'] ?? null, ! empty( $body['removeFromSurfaces'] ), $exp ) );
				return;
			}
		}
		if ( preg_match( '#^(me|brand:[a-z0-9-]+|user:\d+)/surfaces/([a-z0-9._-]+)/combine$#', $sub, $m ) && $method === 'POST' ) {
			self::send( Neo_Pulse_App_Design_Surface_Custom_Widget_Ops::combine( $viewer_id, $m[1], $m[2], $body, ! empty( $body['dryRun'] ), $exp ) );
			return;
		}
		if ( preg_match( '#^(me|brand:[a-z0-9-]+|user:\d+)/surfaces/([a-z0-9._-]+)/split$#', $sub, $m ) && $method === 'POST' ) {
			self::send( Neo_Pulse_App_Design_Surface_Custom_Widget_Ops::split( $viewer_id, $m[1], $m[2], (string) ( $body['nodeId'] ?? '' ), ! empty( $body['dryRun'] ), $exp ) );
			return;
		}

		if ( $sub === 'controls' && $method === 'GET' ) {
			Neo_Pulse_App_Api_Dispatcher::send_json( Neo_Pulse_App_Design_Surface_Catalog::controls_schema(), 200 );
			return;
		}
		if ( $sub === 'presets' && $method === 'GET' ) {
			self::send( $svc::list_presets() );
			return;
		}
		if ( $sub === 'me/live-view' && $method === 'GET' ) {
			self::send( $svc::get_my_live_view( $viewer_id ) );
			return;
		}
		if ( $sub === 'me' && $method === 'GET' ) {
			self::send( $svc::get_my_design( $viewer_id ) );
			return;
		}
		if ( $sub === 'me' && $method === 'PATCH' ) {
			self::send( $svc::patch_my_design( $viewer_id, $body['patch'] ?? $body, $exp ) );
			return;
		}
		if ( $sub === 'me/reset' && $method === 'POST' ) {
			self::send( $svc::reset_my_design( $viewer_id, $body['confirm'] ?? null, $exp ) );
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
			self::send( $svc::apply_preset( $viewer_id, 'me', (string) ( $body['preset'] ?? '' ), $body['patch'] ?? null, $exp ) );
			return;
		}
		if ( $sub === 'me/history' && $method === 'GET' ) {
			self::send( $svc::list_history( $viewer_id, 'me' ) );
			return;
		}
		if ( $sub === 'me/restore' && $method === 'POST' ) {
			self::send( $svc::restore_revision( $viewer_id, 'me', (int) ( $body['revisionId'] ?? 0 ), $body['confirm'] ?? null, $exp ) );
			return;
		}
		if ( $sub === 'clone' && $method === 'POST' ) {
			self::send( $svc::clone_design( $viewer_id, (string) ( $body['source'] ?? '' ), (string) ( $body['target'] ?? '' ), $exp ) );
			return;
		}
		if ( $sub === 'token' && $method === 'POST' ) {
			$label = isset( $body['label'] ) && is_string( $body['label'] ) ? $body['label'] : '';
			$targets = array_key_exists( 'allowedWriteTargets', $body ) ? $body['allowedWriteTargets'] : null;
			self::send( $svc::issue_token( $viewer_id, $label, $targets ) );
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

	private static function resolve_viewer_id(): ?int {
		$header = isset( $_SERVER['HTTP_AUTHORIZATION'] )
			? (string) wp_unslash( $_SERVER['HTTP_AUTHORIZATION'] )
			: ( isset( $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ) ? (string) wp_unslash( $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ) : '' );
		if ( preg_match( '/^Bearer\s+(dsn_\S+)$/i', $header, $m ) ) {
			return Neo_Pulse_App_Design_Surface_Store::user_id_for_token( $m[1] );
		}
		Neo_Pulse_App_Design_Surface_Store::bind_token_write_targets( null );
		$user = Neo_Pulse_App_Auth_Session::require_user();
		return is_array( $user ) && ! empty( $user['id'] ) ? (int) $user['id'] : null;
	}

	/**
	 * Optional fail-closed identity guard from JSON body or X-Pulse-Expected-User-Email.
	 *
	 * @param array<string,mixed> $body
	 * @return mixed
	 */
	private static function expected_email_from_request( array $body ) {
		if ( array_key_exists( 'expectedUserEmail', $body ) ) {
			return $body['expectedUserEmail'];
		}
		$header = isset( $_SERVER['HTTP_X_PULSE_EXPECTED_USER_EMAIL'] )
			? trim( (string) wp_unslash( $_SERVER['HTTP_X_PULSE_EXPECTED_USER_EMAIL'] ) )
			: '';
		return $header !== '' ? $header : null;
	}

	/**
	 * @param array{status:int,body:array<string,mixed>} $result
	 */
	private static function send( array $result ): void {
		Neo_Pulse_App_Api_Dispatcher::send_json( $result['body'], $result['status'] );
	}
}
