<?php
/**
 * Design-only MCP (JSON-RPC over HTTP) at /api/design-surface/mcp.
 * Bearer token binds the session to one user. No tool writes report, client, or integration data.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Design_Surface_Mcp {

	private const PROTOCOL_VERSION = '2024-11-05';
	private const SERVER_NAME      = 'neo-pulse-design-surface';

	/**
	 * @param array<string,mixed> $body JSON-RPC request.
	 */
	public static function dispatch_http( array $body ): void {
		$user_id = self::authenticate();
		if ( null === $user_id ) {
			Neo_Pulse_App_Api_Dispatcher::send_json(
				array( 'jsonrpc' => '2.0', 'id' => null, 'error' => array( 'code' => -32001, 'message' => 'Missing or revoked design token.' ) ),
				401
			);
			return;
		}

		$method = isset( $body['method'] ) && is_string( $body['method'] ) ? $body['method'] : '';
		$id     = $body['id'] ?? null;
		$params = isset( $body['params'] ) && is_array( $body['params'] ) ? $body['params'] : array();

		if ( $method === '' ) {
			self::rpc_error( $id, -32600, 'Invalid request: method is required.' );
			return;
		}
		if ( ! array_key_exists( 'id', $body ) ) {
			// Notification (for example notifications/initialized): no response body.
			Neo_Pulse_App_Api_Dispatcher::send_json( null, 202 );
			return;
		}

		switch ( $method ) {
			case 'initialize':
				self::rpc_result(
					$id,
					array(
						'protocolVersion' => self::PROTOCOL_VERSION,
						'capabilities'    => array( 'tools' => new stdClass() ),
						'serverInfo'      => array( 'name' => self::SERVER_NAME, 'version' => '1' ),
					)
				);
				return;
			case 'tools/list':
				self::rpc_result( $id, array( 'tools' => self::tool_definitions() ) );
				return;
			case 'tools/call':
				self::call_tool( $id, $user_id, $params );
				return;
			default:
				self::rpc_error( $id, -32601, 'Method not found: ' . $method );
		}
	}

	private static function authenticate(): ?int {
		$header = isset( $_SERVER['HTTP_AUTHORIZATION'] )
			? (string) wp_unslash( $_SERVER['HTTP_AUTHORIZATION'] )
			: ( isset( $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ) ? (string) wp_unslash( $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ) : '' );
		if ( ! preg_match( '/^Bearer\s+(\S+)$/i', $header, $m ) ) {
			return null;
		}
		return Neo_Pulse_App_Design_Surface_Store::user_id_for_token( $m[1] );
	}

	/**
	 * @param mixed               $id
	 * @param array<string,mixed> $params
	 */
	private static function call_tool( $id, int $user_id, array $params ): void {
		$name = isset( $params['name'] ) && is_string( $params['name'] ) ? $params['name'] : '';
		$args = isset( $params['arguments'] ) && is_array( $params['arguments'] ) ? $params['arguments'] : array();
		if ( ! in_array( $name, self::tool_names(), true ) ) {
			self::rpc_error( $id, -32602, 'Unknown tool: ' . $name );
			return;
		}
		$result = self::run_tool( $name, $user_id, $args );
		self::rpc_result(
			$id,
			array(
				'content' => array( array( 'type' => 'text', 'text' => (string) wp_json_encode( $result['body'] ) ) ),
				'isError' => $result['status'] >= 400,
			)
		);
	}

	/**
	 * @param array<string,mixed> $a
	 * @return array{status:int,body:array<string,mixed>}
	 */
	private static function run_tool( string $name, int $user_id, array $a ): array {
		$svc = Neo_Pulse_App_Design_Surface_Service::class;
		switch ( $name ) {
			case 'list_design_controls':
				return array( 'status' => 200, 'body' => self::controls() );
			case 'get_my_design':
				return $svc::get_my_design( $user_id );
			case 'patch_my_design':
				return $svc::patch_my_design( $user_id, $a['patch'] ?? null );
			case 'reset_my_design':
				return $svc::reset_my_design( $user_id, $a['confirm'] ?? null );
			case 'list_design_users':
				return $svc::list_users( $user_id );
			case 'get_user_design':
				return $svc::read_user_design( $user_id, (int) ( $a['userId'] ?? 0 ) );
			case 'list_brand_designs':
				return $svc::list_brands();
			case 'get_brand_design':
				return $svc::get_brand( (string) ( $a['brand'] ?? '' ) );
			case 'create_brand_design':
				return $svc::create_brand( $user_id, $a['name'] ?? null, $a['patch'] ?? null );
			case 'patch_brand_design':
				return $svc::patch_brand( $user_id, (string) ( $a['brand'] ?? '' ), $a['patch'] ?? null );
			case 'reset_brand_design':
				return $svc::reset_brand( $user_id, (string) ( $a['brand'] ?? '' ), $a['confirm'] ?? null );
			case 'list_brand_assignments':
				return $svc::list_assignments();
			case 'assign_brand_design':
				return $svc::assign_brand( $user_id, (string) ( $a['clientSlug'] ?? '' ), (string) ( $a['brand'] ?? '' ) );
		}
		return array( 'status' => 400, 'body' => array( 'ok' => false, 'error' => 'Unknown tool.' ) );
	}

	/**
	 * @return array<string,mixed>
	 */
	private static function controls(): array {
		return array(
			'ok'         => true,
			'color'      => Neo_Pulse_App_Design_Surface_Catalog::COLOR_KEYS,
			'shape'      => array( 'radius' => array( 'min' => Neo_Pulse_App_Design_Surface_Catalog::RADIUS_MIN, 'max' => Neo_Pulse_App_Design_Surface_Catalog::RADIUS_MAX, 'unit' => 'px' ) ),
			'type'       => array( 'fontFamily' => Neo_Pulse_App_Design_Surface_Catalog::FONT_KEYS ),
			'visibility' => Neo_Pulse_App_Design_Surface_Catalog::TAB_KEYS,
			'rules'      => array(
				'Patches are all or nothing: one bad key or value rejects the whole patch.',
				'Colours: #rgb, #rrggbb, or rgb()/rgba() with plain numbers.',
				'reset_* tools need confirm: true. Resetting a user design never changes brands.',
			),
		);
	}

	/**
	 * @return array<int,array<string,mixed>>
	 */
	private static function tool_definitions(): array {
		$patch = array( 'type' => 'object', 'description' => 'Partial design: {color?, shape?, visibility?, type?}. type.fontFamily is segoe, inter, or poppins. Only the keys you send change.' );
		$brand = array( 'type' => 'string', 'description' => 'Brand slug, for example "agency".' );
		$confirm = array( 'type' => 'boolean', 'description' => 'Must be true.' );
		return array(
			self::tool( 'list_design_controls', 'List every design control, its allowed values, and the rules.', array() ),
			self::tool( 'get_my_design', 'Read the signed-in user design (the token owner).', array() ),
			self::tool( 'patch_my_design', 'Change your own design. All or nothing.', array( 'patch' => $patch ), array( 'patch' ) ),
			self::tool( 'reset_my_design', 'Emergency reset of your own design to factory. Does not change brands or the token.', array( 'confirm' => $confirm ), array( 'confirm' ) ),
			self::tool( 'list_design_users', 'Owners and admins: list users in teams you manage (read-only debug).', array() ),
			self::tool( 'get_user_design', 'Owners and admins: read another user design (read-only).', array( 'userId' => array( 'type' => 'integer' ) ), array( 'userId' ) ),
			self::tool( 'list_brand_designs', 'List brand designs. The Agency brand is the default for share links.', array() ),
			self::tool( 'get_brand_design', 'Read one brand design.', array( 'brand' => $brand ), array( 'brand' ) ),
			self::tool( 'create_brand_design', 'Owners and admins: create a brand from the Agency factory plus an optional patch.', array( 'name' => array( 'type' => 'string' ), 'patch' => $patch ), array( 'name' ) ),
			self::tool( 'patch_brand_design', 'Owners and admins: change one brand design. All or nothing.', array( 'brand' => $brand, 'patch' => $patch ), array( 'brand', 'patch' ) ),
			self::tool( 'reset_brand_design', 'Owners and admins: reset one brand to the Agency factory. Does not change user designs.', array( 'brand' => $brand, 'confirm' => $confirm ), array( 'brand', 'confirm' ) ),
			self::tool( 'list_brand_assignments', 'List which client share links use which brand.', array() ),
			self::tool( 'assign_brand_design', 'Owners and admins: point one client share link at a brand.', array( 'clientSlug' => array( 'type' => 'string' ), 'brand' => $brand ), array( 'clientSlug', 'brand' ) ),
		);
	}

	/**
	 * @param array<string,mixed> $properties
	 * @param string[]            $required
	 * @return array<string,mixed>
	 */
	private static function tool( string $name, string $description, array $properties, array $required = array() ): array {
		return array(
			'name'        => $name,
			'description' => $description,
			'inputSchema' => array(
				'type'       => 'object',
				'properties' => $properties === array() ? new stdClass() : $properties,
				'required'   => $required,
			),
		);
	}

	/**
	 * @return string[]
	 */
	private static function tool_names(): array {
		return array_map(
			static function ( array $tool ): string {
				return (string) $tool['name'];
			},
			self::tool_definitions()
		);
	}

	/**
	 * @param mixed $id
	 * @param mixed $result
	 */
	private static function rpc_result( $id, $result ): void {
		Neo_Pulse_App_Api_Dispatcher::send_json( array( 'jsonrpc' => '2.0', 'id' => $id, 'result' => $result ) );
	}

	/**
	 * @param mixed $id
	 */
	private static function rpc_error( $id, int $code, string $message ): void {
		Neo_Pulse_App_Api_Dispatcher::send_json( array( 'jsonrpc' => '2.0', 'id' => $id, 'error' => array( 'code' => $code, 'message' => $message ) ) );
	}
}
