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
						'serverInfo'      => array( 'name' => self::SERVER_NAME, 'version' => '3' ),
						'instructions'    => Neo_Pulse_App_Design_Surface_Guide::MCP_INSTRUCTIONS,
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
	/**
	 * Run a design tool for a signed-in Pulse user. Used by Assist. Does not accept MCP tokens.
	 *
	 * @param array<string,mixed> $a
	 * @return array{status:int,body:array<string,mixed>}
	 */
	public static function invoke_assist_tool( string $name, int $user_id, array $a ): array {
		Neo_Pulse_App_Design_Surface_Store::bind_token_write_targets( null );
		if ( $user_id <= 0 ) {
			return array( 'status' => 401, 'body' => array( 'ok' => false, 'error' => 'Sign in to use design tools.' ) );
		}
		return self::run_tool( $name, $user_id, $a );
	}

	private static function run_tool( string $name, int $user_id, array $a ): array {
		$svc = Neo_Pulse_App_Design_Surface_Service::class;
		$exp = array_key_exists( 'expectedUserEmail', $a ) ? $a['expectedUserEmail'] : null;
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
				return $svc::apply_preset( $user_id, (string) ( $a['target'] ?? 'me' ), (string) ( $a['preset'] ?? '' ), $a['patch'] ?? null, $exp );
			case 'clone_design':
				return $svc::clone_design( $user_id, (string) ( $a['source'] ?? '' ), (string) ( $a['target'] ?? '' ), $exp );
			case 'list_design_history':
				return $svc::list_history( $user_id, (string) ( $a['target'] ?? 'me' ) );
			case 'restore_design_revision':
				return $svc::restore_revision( $user_id, (string) ( $a['target'] ?? 'me' ), (int) ( $a['revisionId'] ?? 0 ), $a['confirm'] ?? null, $exp );
			case 'get_my_design':
				return $svc::get_my_design( $user_id );
			case 'patch_my_design':
				return $svc::patch_my_design( $user_id, $a['patch'] ?? null, $exp );
			case 'reset_my_design':
				return $svc::reset_my_design( $user_id, $a['confirm'] ?? null, $exp );
			case 'list_my_tokens':
				return $svc::list_my_tokens( $user_id );
			case 'issue_design_token':
				return $svc::issue_token( $user_id, (string) ( $a['label'] ?? '' ), array_key_exists( 'allowedWriteTargets', $a ) ? $a['allowedWriteTargets'] : null );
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
			case 'get_agent_design_guide':
				return Neo_Pulse_App_Design_Surface_Guide::agent_guide( $user_id );
			case 'get_layout_map':
				return Neo_Pulse_App_Design_Surface_Guide::layout_map( $user_id, (string) ( $a['target'] ?? 'me' ) );
			case 'list_widget_surfaces':
				return array( 'status' => 200, 'body' => array( 'ok' => true, 'surfaces' => Neo_Pulse_App_Design_Surface_Widgets::surfaces_summary() ) );
			case 'list_widget_catalog':
				$listed = Neo_Pulse_App_Design_Surface_Custom_Widget_Ops::list_widgets( $user_id, (string) ( $a['target'] ?? 'me' ) );
				if ( $listed['status'] >= 400 ) {
					return $listed;
				}
				$custom = is_array( $listed['body']['customWidgets'] ?? null ) ? $listed['body']['customWidgets'] : array();
				return array( 'status' => 200, 'body' => array( 'ok' => true, 'widgets' => Neo_Pulse_App_Design_Surface_Widgets::widgets_summary( (string) ( $a['surfaceId'] ?? '' ), (string) ( $a['category'] ?? '' ), $custom ) ) );
			case 'get_surface_layout':
				return Neo_Pulse_App_Design_Surface_Widget_Ops::get_surface( $user_id, (string) ( $a['target'] ?? 'me' ), (string) ( $a['surfaceId'] ?? '' ) );
			case 'set_surface_layout':
				return Neo_Pulse_App_Design_Surface_Widget_Ops::set_surface( $user_id, (string) ( $a['target'] ?? 'me' ), (string) ( $a['surfaceId'] ?? '' ), $a['layout'] ?? null, ! empty( $a['dryRun'] ), $exp );
			case 'batch_widget_ops':
				return Neo_Pulse_App_Design_Surface_Widget_Ops::batch_ops( $user_id, (string) ( $a['target'] ?? 'me' ), (string) ( $a['surfaceId'] ?? '' ), $a['ops'] ?? null, ! empty( $a['dryRun'] ), $exp );
			case 'move_widget':
				return Neo_Pulse_App_Design_Surface_Widget_Ops::batch_ops( $user_id, (string) ( $a['target'] ?? 'me' ), (string) ( $a['surfaceId'] ?? '' ), array( array_merge( $a, array( 'op' => 'move_widget' ) ) ), ! empty( $a['dryRun'] ), $exp );
			case 'update_widget':
				return Neo_Pulse_App_Design_Surface_Widget_Ops::batch_ops( $user_id, (string) ( $a['target'] ?? 'me' ), (string) ( $a['surfaceId'] ?? '' ), array( array_merge( $a, array( 'op' => 'update_widget' ) ) ), ! empty( $a['dryRun'] ), $exp );
			case 'add_widget':
				return Neo_Pulse_App_Design_Surface_Widget_Ops::batch_ops( $user_id, (string) ( $a['target'] ?? 'me' ), (string) ( $a['surfaceId'] ?? '' ), array( array_merge( $a, array( 'op' => 'add_widget' ) ) ), ! empty( $a['dryRun'] ), $exp );
			case 'remove_widget':
				return Neo_Pulse_App_Design_Surface_Widget_Ops::batch_ops( $user_id, (string) ( $a['target'] ?? 'me' ), (string) ( $a['surfaceId'] ?? '' ), array( array_merge( $a, array( 'op' => 'remove_widget' ) ) ), ! empty( $a['dryRun'] ), $exp );
			case 'manage_surface_section':
				return Neo_Pulse_App_Design_Surface_Widget_Ops::batch_ops( $user_id, (string) ( $a['target'] ?? 'me' ), (string) ( $a['surfaceId'] ?? '' ), array( array_merge( $a, array( 'op' => 'manage_section' ) ) ), ! empty( $a['dryRun'] ), $exp );
			case 'reset_surface_layout':
				return Neo_Pulse_App_Design_Surface_Widget_Ops::reset_surface( $user_id, (string) ( $a['target'] ?? 'me' ), (string) ( $a['surfaceId'] ?? '' ), $a['confirm'] ?? null, $exp );
			case 'clone_surface_layout':
				return Neo_Pulse_App_Design_Surface_Widget_Ops::clone_surface( $user_id, (string) ( $a['source'] ?? '' ), (string) ( $a['target'] ?? '' ), (string) ( $a['surfaceId'] ?? '' ), $exp );
			case 'list_layout_presets':
				return Neo_Pulse_App_Design_Surface_Layout_Presets::list_presets();
			case 'apply_layout_preset':
				return Neo_Pulse_App_Design_Surface_Layout_Presets::apply_preset( $user_id, (string) ( $a['target'] ?? 'me' ), (string) ( $a['presetId'] ?? '' ), ! empty( $a['dryRun'] ), $exp );
			case 'list_custom_widgets':
				return Neo_Pulse_App_Design_Surface_Custom_Widget_Ops::list_widgets( $user_id, (string) ( $a['target'] ?? 'me' ) );
			case 'create_custom_widget':
				return Neo_Pulse_App_Design_Surface_Custom_Widget_Ops::create_widget( $user_id, (string) ( $a['target'] ?? 'me' ), $a['widget'] ?? $a, ! empty( $a['dryRun'] ), $exp );
			case 'update_custom_widget':
				return Neo_Pulse_App_Design_Surface_Custom_Widget_Ops::update_widget( $user_id, (string) ( $a['target'] ?? 'me' ), (string) ( $a['widgetId'] ?? '' ), $a['patch'] ?? $a, ! empty( $a['dryRun'] ), $exp );
			case 'delete_custom_widget':
				return Neo_Pulse_App_Design_Surface_Custom_Widget_Ops::delete_widget( $user_id, (string) ( $a['target'] ?? 'me' ), (string) ( $a['widgetId'] ?? '' ), $a['confirm'] ?? null, ! empty( $a['removeFromSurfaces'] ), $exp );
			case 'combine_widgets':
				return Neo_Pulse_App_Design_Surface_Custom_Widget_Ops::combine( $user_id, (string) ( $a['target'] ?? 'me' ), (string) ( $a['surfaceId'] ?? '' ), $a, ! empty( $a['dryRun'] ), $exp );
			case 'split_widget':
				return Neo_Pulse_App_Design_Surface_Custom_Widget_Ops::split( $user_id, (string) ( $a['target'] ?? 'me' ), (string) ( $a['surfaceId'] ?? '' ), (string) ( $a['nodeId'] ?? '' ), ! empty( $a['dryRun'] ), $exp );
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
		$exp     = array( 'type' => 'string', 'description' => 'Fail-closed Live View guard: must match the dsn_ token owner email (caller.email from get_agent_design_guide) or the write returns 403.' );

		return array(
			self::tool( 'list_design_controls', 'List every design control across all 7 groups, allowed enums, bounds, and rules.', array() ),
			self::tool( 'list_google_fonts', 'Search every Google Font family plus Segoe UI. Pass a family name as type.fontFamily or type.headingFontFamily in a design patch.', array( 'query' => array( 'type' => 'string', 'description' => 'Case-insensitive name match. Empty lists all.' ), 'category' => array( 'type' => 'string', 'description' => 'Sans Serif, Serif, Display, Handwriting, Monospace, or System.' ), 'limit' => array( 'type' => 'integer', 'description' => '1 to 200, default 50.' ), 'offset' => array( 'type' => 'integer' ) ) ),
			self::tool( 'validate_design_patch', 'Dry-run a patch without saving. Returns merged document and WCAG contrast ratios.', array( 'target' => $target, 'patch' => $patch ), array( 'patch' ) ),
			self::tool( 'get_design_diff', 'Show only the fields that differ from factory or another target.', array( 'target' => $target, 'against' => array( 'type' => 'string', 'description' => '"factory" or another target.' ) ) ),
			self::tool( 'list_design_presets', 'List built-in named themes (modern, light, dark, paper, executive, minimal, midnight, high-contrast).', array() ),
			self::tool( 'apply_design_preset', 'Apply a named theme preset to me or a brand, with an optional extra patch.', array( 'target' => $target, 'preset' => array( 'type' => 'string' ), 'patch' => $patch, 'expectedUserEmail' => $exp ), array( 'preset' ) ),
			self::tool( 'clone_design', 'Copy a design from source ("me", "brand:<slug>", or "user:<id>") onto target ("me" or "brand:<slug>").', array( 'source' => $target, 'target' => $target, 'expectedUserEmail' => $exp ), array( 'source', 'target' ) ),
			self::tool( 'list_design_history', 'List up to 25 saved design revisions for me or a brand.', array( 'target' => $target ) ),
			self::tool( 'restore_design_revision', 'Roll back me or a brand to a previous revision ID.', array( 'target' => $target, 'revisionId' => array( 'type' => 'integer' ), 'confirm' => $confirm, 'expectedUserEmail' => $exp ), array( 'revisionId', 'confirm' ) ),
			self::tool( 'get_my_design', 'Read the signed-in user design (the token owner).', array() ),
			self::tool( 'patch_my_design', 'Change your own Live View. All or nothing. Pass expectedUserEmail to fail closed on wrong token.', array( 'patch' => $patch, 'expectedUserEmail' => $exp ), array( 'patch' ) ),
			self::tool( 'reset_my_design', 'Emergency reset of your own Live View to factory. Does not change brands or tokens.', array( 'confirm' => $confirm, 'expectedUserEmail' => $exp ), array( 'confirm' ) ),
			self::tool( 'list_my_tokens', 'List active design tokens for the token owner. Returns labels, last-used times, and allowedWriteTargets labels only. Never returns the token secret.', array() ),
			self::tool( 'issue_design_token', 'Create a design token. Pass allowedWriteTargets (for example ["me","brand:agency"]) to limit writes. Omit it and the token keeps today\'s access. The raw token is returned once.', array( 'label' => array( 'type' => 'string' ), 'allowedWriteTargets' => array( 'type' => 'array', 'items' => array( 'type' => 'string' ), 'description' => 'Optional. "me" and "brand:<slug>" only. Unset means no list.' ) ) ),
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
			self::tool( 'get_agent_design_guide', 'Start here: returns caller identity, URL-to-surface map, allowed widgets per screen, and goal-to-tool playbook in one call.', array() ),
			self::tool( 'get_layout_map', 'Compact outline of every screen, section, row, and widget nodeId for target in one call.', array( 'target' => $target ) ),
			self::tool( 'list_widget_surfaces', 'List all registered screens (surfaceId, route, mode, description).', array() ),
			self::tool( 'list_widget_catalog', 'List registered widgets with column bounds, allowedSurfaces, and props schema. Includes the target saved custom.* widgets marked isCustom.', array( 'surfaceId' => array( 'type' => 'string' ), 'category' => array( 'type' => 'string' ), 'target' => $target ) ),
			self::tool( 'get_surface_layout', 'Read the full Elementor-style section/row/widget tree for one surface.', array( 'target' => $target, 'surfaceId' => array( 'type' => 'string' ) ), array( 'surfaceId' ) ),
			self::tool( 'set_surface_layout', 'Replace one surface layout tree atomically. Supports dryRun: true.', array( 'target' => $target, 'surfaceId' => array( 'type' => 'string' ), 'layout' => array( 'type' => 'object' ), 'dryRun' => array( 'type' => 'boolean' ), 'expectedUserEmail' => $exp ), array( 'surfaceId', 'layout' ) ),
			self::tool( 'batch_widget_ops', 'Apply multiple widget ops (move_widget, update_widget, add_widget, remove_widget, manage_section, update_shell, combine_widgets, split_widget) atomically in one call. Supports dryRun: true.', array( 'target' => $target, 'surfaceId' => array( 'type' => 'string' ), 'ops' => array( 'type' => 'array', 'items' => array( 'type' => 'object' ) ), 'dryRun' => array( 'type' => 'boolean' ), 'expectedUserEmail' => $exp ), array( 'surfaceId', 'ops' ) ),
			self::tool( 'move_widget', 'Move a widget node to another section, row, or index and optionally change colSpan.', array( 'target' => $target, 'surfaceId' => array( 'type' => 'string' ), 'nodeId' => array( 'type' => 'string' ), 'toSectionId' => array( 'type' => 'string' ), 'toRowId' => array( 'type' => 'string' ), 'toIndex' => array( 'type' => 'integer' ), 'colSpan' => array( 'type' => 'integer' ), 'dryRun' => array( 'type' => 'boolean' ), 'expectedUserEmail' => $exp ), array( 'surfaceId', 'nodeId' ) ),
			self::tool( 'update_widget', 'Resize or restyle one widget node (colSpan, hidden, style: minHeight/maxHeight/radius/padding/borderWidth/shadow/bg/accentBar/titleOverride/rowHeight/visibleRows/tileHeight/fill/tabPaddingX/tabInactiveFill/tabLayout/heroStyle/listStyle, props). ai.visibility_panel reads tabPaddingX (default 14), tileHeight (default 84), tabInactiveFill canvas|card (default canvas), and tabLayout strip|cards (default strip). overview.hero_card reads heroStyle default|spotlight (default default). sites.overview_clients reads listStyle cards|rows (default cards). core.note uses props.text. core.heading uses props.text and props.subtitle.', array( 'target' => $target, 'surfaceId' => array( 'type' => 'string' ), 'nodeId' => array( 'type' => 'string' ), 'colSpan' => array( 'type' => 'integer' ), 'hidden' => array( 'type' => 'boolean' ), 'style' => array( 'type' => 'object' ), 'props' => array( 'type' => 'object' ), 'dryRun' => array( 'type' => 'boolean' ), 'expectedUserEmail' => $exp ), array( 'surfaceId', 'nodeId' ) ),
			self::tool( 'add_widget', 'Insert a registered data or core.* structural widget into a section/row.', array( 'target' => $target, 'surfaceId' => array( 'type' => 'string' ), 'widgetId' => array( 'type' => 'string' ), 'nodeId' => array( 'type' => 'string' ), 'sectionId' => array( 'type' => 'string' ), 'rowId' => array( 'type' => 'string' ), 'index' => array( 'type' => 'integer' ), 'colSpan' => array( 'type' => 'integer' ), 'style' => array( 'type' => 'object' ), 'props' => array( 'type' => 'object' ), 'dryRun' => array( 'type' => 'boolean' ), 'expectedUserEmail' => $exp ), array( 'surfaceId', 'widgetId' ) ),
			self::tool( 'remove_widget', 'Remove a widget node from a surface.', array( 'target' => $target, 'surfaceId' => array( 'type' => 'string' ), 'nodeId' => array( 'type' => 'string' ), 'dryRun' => array( 'type' => 'boolean' ), 'expectedUserEmail' => $exp ), array( 'surfaceId', 'nodeId' ) ),
			self::tool( 'manage_surface_section', 'Add, update, delete, reorder a section, or add_row inside a section.', array( 'target' => $target, 'surfaceId' => array( 'type' => 'string' ), 'action' => array( 'type' => 'string' ), 'sectionId' => array( 'type' => 'string' ), 'section' => array( 'type' => 'object' ), 'rowId' => array( 'type' => 'string' ), 'order' => array( 'type' => 'array', 'items' => array( 'type' => 'string' ) ), 'dryRun' => array( 'type' => 'boolean' ), 'expectedUserEmail' => $exp ), array( 'surfaceId', 'action' ) ),
			self::tool( 'reset_surface_layout', 'Reset one surface back to factory layout without touching other screens. Requires confirm: true.', array( 'target' => $target, 'surfaceId' => array( 'type' => 'string' ), 'confirm' => $confirm, 'expectedUserEmail' => $exp ), array( 'surfaceId', 'confirm' ) ),
			self::tool( 'clone_surface_layout', 'Copy one surface layout (or all surfaces when surfaceId is omitted) from source to target.', array( 'source' => $target, 'target' => $target, 'surfaceId' => array( 'type' => 'string' ), 'expectedUserEmail' => $exp ), array( 'source', 'target' ) ),
			self::tool( 'list_layout_presets', 'List all 10 curated multi-screen layout presets in the Template Gallery.', array(), array() ),
			self::tool( 'apply_layout_preset', 'Apply a curated layout preset to me or brand:<slug> (supports dryRun: true).', array( 'target' => $target, 'presetId' => array( 'type' => 'string' ), 'dryRun' => array( 'type' => 'boolean' ), 'expectedUserEmail' => $exp ), array( 'presetId' ) ),
			self::tool( 'list_custom_widgets', 'List customWidgets saved on me, brand:<slug>, or user:<id>.', array( 'target' => $target ) ),
			self::tool( 'create_custom_widget', 'Create a composite or blocks custom widget. Supports dryRun: true.', array( 'target' => $target, 'widget' => array( 'type' => 'object' ), 'dryRun' => array( 'type' => 'boolean' ), 'expectedUserEmail' => $exp ), array( 'widget' ) ),
			self::tool( 'update_custom_widget', 'Patch one custom widget definition. Supports dryRun: true.', array( 'target' => $target, 'widgetId' => array( 'type' => 'string' ), 'patch' => array( 'type' => 'object' ), 'dryRun' => array( 'type' => 'boolean' ), 'expectedUserEmail' => $exp ), array( 'widgetId', 'patch' ) ),
			self::tool( 'delete_custom_widget', 'Delete a custom widget. Requires confirm: true. Pass removeFromSurfaces: true to strip it from layouts.', array( 'target' => $target, 'widgetId' => array( 'type' => 'string' ), 'confirm' => $confirm, 'removeFromSurfaces' => array( 'type' => 'boolean' ), 'expectedUserEmail' => $exp ), array( 'widgetId', 'confirm' ) ),
			self::tool( 'combine_widgets', 'Bundle 2 to 8 nodes on a surface into a new composite custom widget. Supports dryRun: true.', array( 'target' => $target, 'surfaceId' => array( 'type' => 'string' ), 'nodeIds' => array( 'type' => 'array', 'items' => array( 'type' => 'string' ) ), 'widgetId' => array( 'type' => 'string' ), 'label' => array( 'type' => 'string' ), 'layout' => array( 'type' => 'string' ), 'dryRun' => array( 'type' => 'boolean' ), 'expectedUserEmail' => $exp ), array( 'surfaceId', 'nodeIds' ) ),
			self::tool( 'split_widget', 'Unwrap a composite custom widget node back into its children. Supports dryRun: true.', array( 'target' => $target, 'surfaceId' => array( 'type' => 'string' ), 'nodeId' => array( 'type' => 'string' ), 'dryRun' => array( 'type' => 'boolean' ), 'expectedUserEmail' => $exp ), array( 'surfaceId', 'nodeId' ) ),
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
