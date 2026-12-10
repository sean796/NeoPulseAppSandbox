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
						'serverInfo'      => array( 'name' => self::SERVER_NAME, 'version' => '2' ),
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
				return array( 'status' => 200, 'body' => Neo_Pulse_App_Design_Surface_Catalog::controls_schema() );
			case 'list_google_fonts':
				return array(
					'status' => 200,
					'body'   => Neo_Pulse_App_Design_Surface_Fonts::search(
						(string) ( $a['query'] ?? '' ),
						(string) ( $a['category'] ?? '' ),
						(int) ( $a['limit'] ?? 50 ),
						(int) ( $a['offset'] ?? 0 )
					),
				);
			case 'validate_design_patch':
				return $svc::validate_patch( $user_id, (string) ( $a['target'] ?? 'me' ), $a['patch'] ?? null );
			case 'get_design_diff':
				return $svc::get_diff( $user_id, (string) ( $a['target'] ?? 'me' ), (string) ( $a['against'] ?? 'factory' ) );
			case 'list_design_presets':
				return $svc::list_presets();
			case 'apply_design_preset':
				return $svc::apply_preset( $user_id, (string) ( $a['target'] ?? 'me' ), (string) ( $a['preset'] ?? '' ), $a['patch'] ?? null );
			case 'clone_design':
				return $svc::clone_design( $user_id, (string) ( $a['source'] ?? '' ), (string) ( $a['target'] ?? '' ) );
			case 'list_design_history':
				return $svc::list_history( $user_id, (string) ( $a['target'] ?? 'me' ) );
			case 'restore_design_revision':
				return $svc::restore_revision( $user_id, (string) ( $a['target'] ?? 'me' ), (int) ( $a['revisionId'] ?? 0 ), $a['confirm'] ?? null );
			case 'get_my_design':
				return $svc::get_my_design( $user_id );
			case 'patch_my_design':
				return $svc::patch_my_design( $user_id, $a['patch'] ?? null );
			case 'reset_my_design':
				return $svc::reset_my_design( $user_id, $a['confirm'] ?? null );
			case 'list_my_tokens':
				return $svc::list_my_tokens( $user_id );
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
			case 'rename_brand_design':
				return $svc::rename_brand( $user_id, (string) ( $a['brand'] ?? '' ), $a['name'] ?? null );
			case 'delete_brand_design':
				return $svc::delete_brand( $user_id, (string) ( $a['brand'] ?? '' ), $a['confirm'] ?? null );
			case 'reset_brand_design':
				return $svc::reset_brand( $user_id, (string) ( $a['brand'] ?? '' ), $a['confirm'] ?? null );
			case 'list_brand_assignments':
				return $svc::list_assignments();
			case 'assign_brand_design':
				return $svc::assign_brand( $user_id, (string) ( $a['clientSlug'] ?? '' ), (string) ( $a['brand'] ?? '' ) );
			case 'unassign_brand_design':
				return $svc::unassign_brand( $user_id, (string) ( $a['clientSlug'] ?? '' ) );
			case 'bulk_assign_brand_design':
				return $svc::bulk_assign_brand( $user_id, $a['clientSlugs'] ?? null, (string) ( $a['brand'] ?? '' ) );
		}
		return array( 'status' => 400, 'body' => array( 'ok' => false, 'error' => 'Unknown tool.' ) );
	}

	/**
	 * @return array<int,array<string,mixed>>
	 */
	private static function tool_definitions(): array {
		$patch   = array( 'type' => 'object', 'description' => 'Partial design: {color?, brand?, shape?, type?, layout?, charts?, visibility?}. Call list_design_controls for all keys and bounds.' );
		$brand   = array( 'type' => 'string', 'description' => 'Brand slug, for example "agency".' );
		$target  = array( 'type' => 'string', 'description' => '"me", "brand:<slug>", or "user:<id>" (read-only).' );
		$confirm = array( 'type' => 'boolean', 'description' => 'Must be true.' );

		return array(
			self::tool( 'list_design_controls', 'List every design control across all 7 groups, allowed enums, bounds, and rules.', array() ),
			self::tool( 'list_google_fonts', 'Search every Google Font family plus Segoe UI. Pass a family name as type.fontFamily or type.headingFontFamily in a design patch.', array( 'query' => array( 'type' => 'string', 'description' => 'Case-insensitive name match. Empty lists all.' ), 'category' => array( 'type' => 'string', 'description' => 'Sans Serif, Serif, Display, Handwriting, Monospace, or System.' ), 'limit' => array( 'type' => 'integer', 'description' => '1 to 200, default 50.' ), 'offset' => array( 'type' => 'integer' ) ) ),
			self::tool( 'validate_design_patch', 'Dry-run a patch without saving. Returns merged document and WCAG contrast ratios.', array( 'target' => $target, 'patch' => $patch ), array( 'patch' ) ),
			self::tool( 'get_design_diff', 'Show only the fields that differ from factory or another target.', array( 'target' => $target, 'against' => array( 'type' => 'string', 'description' => '"factory" or another target.' ) ) ),
			self::tool( 'list_design_presets', 'List built-in named themes (modern, light, dark, paper, executive, minimal, midnight, high-contrast).', array() ),
			self::tool( 'apply_design_preset', 'Apply a named theme preset to me or a brand, with an optional extra patch.', array( 'target' => $target, 'preset' => array( 'type' => 'string' ), 'patch' => $patch ), array( 'preset' ) ),
			self::tool( 'clone_design', 'Copy a design from source ("me", "brand:<slug>", or "user:<id>") onto target ("me" or "brand:<slug>").', array( 'source' => $target, 'target' => $target ), array( 'source', 'target' ) ),
			self::tool( 'list_design_history', 'List up to 25 saved design revisions for me or a brand.', array( 'target' => $target ) ),
			self::tool( 'restore_design_revision', 'Roll back me or a brand to a previous revision ID.', array( 'target' => $target, 'revisionId' => array( 'type' => 'integer' ), 'confirm' => $confirm ), array( 'revisionId', 'confirm' ) ),
			self::tool( 'get_my_design', 'Read the signed-in user design (the token owner).', array() ),
			self::tool( 'patch_my_design', 'Change your own design. All or nothing.', array( 'patch' => $patch ), array( 'patch' ) ),
			self::tool( 'reset_my_design', 'Emergency reset of your own design to factory. Does not change brands or tokens.', array( 'confirm' => $confirm ), array( 'confirm' ) ),
			self::tool( 'list_my_tokens', 'List active design tokens for the token owner (labels and last-used times only).', array() ),
			self::tool( 'list_design_users', 'Owners and admins: list users in teams you manage (read-only debug).', array() ),
			self::tool( 'get_user_design', 'Owners and admins: read another user design (read-only).', array( 'userId' => array( 'type' => 'integer' ) ), array( 'userId' ) ),
			self::tool( 'list_brand_designs', 'List brand designs. The Agency brand is the default for share links.', array() ),
			self::tool( 'get_brand_design', 'Read one brand design.', array( 'brand' => $brand ), array( 'brand' ) ),
			self::tool( 'create_brand_design', 'Owners and admins: create a brand from the Agency factory plus an optional patch.', array( 'name' => array( 'type' => 'string' ), 'patch' => $patch ), array( 'name' ) ),
			self::tool( 'patch_brand_design', 'Owners and admins: change one brand design. All or nothing.', array( 'brand' => $brand, 'patch' => $patch ), array( 'brand', 'patch' ) ),
			self::tool( 'rename_brand_design', 'Owners and admins: rename a non-default brand.', array( 'brand' => $brand, 'name' => array( 'type' => 'string' ) ), array( 'brand', 'name' ) ),
			self::tool( 'delete_brand_design', 'Owners and admins: delete a non-default brand and reassign its clients to Agency.', array( 'brand' => $brand, 'confirm' => $confirm ), array( 'brand', 'confirm' ) ),
			self::tool( 'reset_brand_design', 'Owners and admins: reset one brand to the Agency factory. Does not change user designs.', array( 'brand' => $brand, 'confirm' => $confirm ), array( 'brand', 'confirm' ) ),
			self::tool( 'list_brand_assignments', 'List which client share links use which brand.', array() ),
			self::tool( 'assign_brand_design', 'Owners and admins: point one client share link at a brand.', array( 'clientSlug' => array( 'type' => 'string' ), 'brand' => $brand ), array( 'clientSlug', 'brand' ) ),
			self::tool( 'unassign_brand_design', 'Owners and admins: remove a client brand override so it uses Agency.', array( 'clientSlug' => array( 'type' => 'string' ) ), array( 'clientSlug' ) ),
			self::tool( 'bulk_assign_brand_design', 'Owners and admins: assign multiple client share links to one brand.', array( 'clientSlugs' => array( 'type' => 'array', 'items' => array( 'type' => 'string' ) ), 'brand' => $brand ), array( 'clientSlugs', 'brand' ) ),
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
