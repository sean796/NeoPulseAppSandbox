<?php
/**
 * Design Surface tools for Pulse Assist. Session user id, not Design MCP tokens.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Pulse_Assist_Action_Tools_Design {

	/** @var array<string,string> */
	private static $map = array(
		'design_list_controls'     => 'list_design_controls',
		'design_get_my'            => 'get_my_design',
		'design_get_layout_map'    => 'get_layout_map',
		'design_get_surface_layout'=> 'get_surface_layout',
		'design_list_brands'       => 'list_brand_designs',
		'design_get_brand'         => 'get_brand_design',
		'design_patch_my'          => 'patch_my_design',
		'design_reset_my'          => 'reset_my_design',
		'design_set_surface_layout'=> 'set_surface_layout',
		'design_batch_widget_ops'  => 'batch_widget_ops',
		'design_reset_surface'     => 'reset_surface_layout',
		'design_patch_brand'       => 'patch_brand_design',
		'design_reset_brand'       => 'reset_brand_design',
		'design_create_brand'      => 'create_brand_design',
	);

	public static function is_design_tool( string $tool_id ): bool {
		return isset( self::$map[ sanitize_key( $tool_id ) ] );
	}

	/**
	 * @param array<string,mixed> $args
	 * @param array<string,mixed> $body
	 * @return array<string,mixed>
	 */
	public static function run( string $tool_id, array $args, array $body, int $user_id ): array {
		$mcp_name = self::$map[ sanitize_key( $tool_id ) ] ?? '';
		if ( $mcp_name === '' ) {
			return array( 'ok' => false, 'error' => 'Unknown design tool.' );
		}
		$result = Neo_Pulse_App_Design_Surface_Mcp::invoke_assist_tool( $mcp_name, $user_id, $args );
		$body_out = isset( $result['body'] ) && is_array( $result['body'] ) ? $result['body'] : array();
		$status   = (int) ( $result['status'] ?? 500 );
		if ( $status >= 400 ) {
			return array(
				'ok'    => false,
				'error' => (string) ( $body_out['error'] ?? 'Design tool failed.' ),
			);
		}
		$body_out['ok'] = true;
		return $body_out;
	}
}
