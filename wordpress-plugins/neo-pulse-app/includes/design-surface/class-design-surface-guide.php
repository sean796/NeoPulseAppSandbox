<?php
/**
 * Agent-first discovery guide and compact all-screens layout map.
 * Gives any connecting agent a one-call map of where to go, what widgets exist, and how to edit.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Design_Surface_Guide {

	public const MCP_INSTRUCTIONS = 'NEO Pulse Design Surface MCP (per-user Live View). Call get_agent_design_guide first: confirm caller.email matches the Slack/requester email before any write. Each dsn_ token writes only its owner Live View via target "me". Pass expectedUserEmail on mutating tools so a wrong token fails closed with 403. target "user:<id>" is read-only forever. Never mutate factory UI for one teammate. Prefer batch_widget_ops with dryRun: true first.';

	/**
	 * One-call orientation guide for agents connecting with a persistent dsn_ bearer token.
	 *
	 * @return array{status:int,body:array<string,mixed>}
	 */
	public static function agent_guide( int $user_id ): array {
		$doc        = Neo_Pulse_App_Design_Surface_Store::get_user_design( $user_id );
		if ( null === $doc ) {
			return array( 'status' => 500, 'body' => array( 'ok' => false, 'error' => 'Stored design is invalid.' ) );
		}
		$live_view  = Neo_Pulse_App_Design_Surface_Live_View::live_view_summary( $user_id, $doc );
		$customized = $live_view['customizedSurfaces'];
		$catalog    = Neo_Pulse_App_Design_Surface_Widgets::catalog();
		$owner      = $live_view['owner'];

		$screen_map = array();
		$custom = Neo_Pulse_App_Design_Surface_Custom_Widgets::group( $doc );
		foreach ( $catalog['surfaces'] as $sid => $meta ) {
			$allowed_widgets = array();
			foreach ( $catalog['widgets'] as $wid => $wmeta ) {
				$allowed = is_array( $wmeta['allowedSurfaces'] ?? null ) ? $wmeta['allowedSurfaces'] : array();
				if ( in_array( '*', $allowed, true ) || in_array( $sid, $allowed, true ) ) {
					$allowed_widgets[] = $wid;
				}
			}
			foreach ( $custom as $wid => $wmeta ) {
				$allowed = is_array( $wmeta['allowedSurfaces'] ?? null ) ? $wmeta['allowedSurfaces'] : array( '*' );
				if ( in_array( '*', $allowed, true ) || in_array( $sid, $allowed, true ) ) {
					$allowed_widgets[] = $wid;
				}
			}
			$screen_map[] = array(
				'surfaceId'  => $sid,
				'label'      => (string) ( $meta['label'] ?? $sid ),
				'route'      => (string) ( $meta['route'] ?? '/' ),
				'mode'       => (string) ( $meta['mode'] ?? 'canvas' ),
				'customized' => in_array( $sid, $customized, true ),
				'widgets'    => $allowed_widgets,
			);
		}

		return array(
			'status' => 200,
			'body'   => array(
				'ok'       => true,
				'caller'   => array(
					'userId'             => $user_id,
					'email'              => (string) ( $owner['email'] ?? '' ),
					'displayName'        => (string) ( $owner['displayName'] ?? '' ),
					'liveViewScope'      => Neo_Pulse_App_Design_Surface_Live_View::SCOPE_USER,
					'canManageBrands'    => Neo_Pulse_App_Design_Surface_Store::is_owner_or_admin( $user_id ),
					'customizedSurfaces' => $customized,
				),
				'liveView' => $live_view,
				'isolationRules' => Neo_Pulse_App_Design_Surface_Live_View::isolation_rules(),
				'endpoints' => array(
					'mcp'      => '/api/design-surface/mcp',
					'restBase' => '/api/design-surface',
					'auth'     => 'Authorization: Bearer dsn_<48-hex-chars>',
					'expectedUserEmail' => 'Optional on mutating tools: must match caller.email or the write returns 403.',
				),
				'workflow' => array(
					'1_orient' => 'Confirm caller.email matches the Slack requester. Call get_layout_map for every screen, section, row, and nodeId.',
					'2_edit'   => 'Use batch_widget_ops with dryRun: true and expectedUserEmail first. Then commit with the same expectedUserEmail.',
					'3_verify' => 'Confirm only the requester Live View changed. Roll back with list_design_history + restore_design_revision or reset_surface_layout.',
				),
				'sizeTokens' => array(
					'rowHeight' => '32..72',
					'visibleRows' => '1..8',
					'tileHeight' => '80..160 (ai.visibility_panel KPI tabs use this when set; factory default 84px)',
					'tabPaddingX' => '0..48 (ai.visibility_panel KPI tab horizontal padding; factory default 14)',
					'tabInactiveFill' => 'canvas|card (ai.visibility_panel unselected KPI tabs; factory default canvas)',
					'tabLayout' => 'strip|cards (ai.visibility_panel; factory default strip). cards uses layout.cardGap.',
					'heroStyle' => 'default|spotlight (overview.hero_card; factory default default).',
					'listStyle' => 'cards|rows (sites.overview_clients; factory default cards).',
					'fill' => 'boolean, stretches widget background only',
				),
				'playbook' => array(
					array( 'goal' => 'Confirm which Live View this token owns', 'tool' => 'get_agent_design_guide (caller.email)' ),
					array( 'goal' => 'Inspect every screen layout in 1 call', 'tool' => 'get_layout_map' ),
					array( 'goal' => 'Move widgets or place side-by-side (12-col grid)', 'tool' => 'batch_widget_ops or move_widget' ),
					array( 'goal' => 'Resize width/height or change radius/padding/colors, rowHeight, visibleRows, tileHeight, fill, tabPaddingX, tabInactiveFill', 'tool' => 'update_widget' ),
					array( 'goal' => 'Insert a heading, note, divider, spacer, or data widget. core.note uses props.text. core.heading uses props.text and props.subtitle.', 'tool' => 'add_widget' ),
					array( 'goal' => 'Create a reusable custom widget (composite stack/columns/tabs or typed blocks)', 'tool' => 'create_custom_widget' ),
					array( 'goal' => 'Combine existing nodes on one screen into a composite widget', 'tool' => 'combine_widgets' ),
					array( 'goal' => 'Unwrap a composite widget back into its children', 'tool' => 'split_widget' ),
					array( 'goal' => 'Change global colors, fonts, or report tab visibility', 'tool' => 'patch_my_design' ),
					array( 'goal' => 'Copy a layout between users and brands', 'tool' => 'clone_surface_layout or clone_design' ),
					array( 'goal' => 'Undo or reset one screen to factory', 'tool' => 'restore_design_revision or reset_surface_layout' ),
				),
				'screens'  => $screen_map,
			),
		);
	}

	/**
	 * Compact, token-efficient outline of every surface for a target in one response.
	 *
	 * @return array{status:int,body:array<string,mixed>}
	 */
	public static function layout_map( int $viewer_id, string $target = 'me' ): array {
		$resolved = Neo_Pulse_App_Design_Surface_Live_View::resolve_target( $viewer_id, $target, false );
		if ( ! $resolved['ok'] ) {
			return array( 'status' => $resolved['status'], 'body' => array( 'ok' => false, 'error' => $resolved['error'] ) );
		}
		$doc = $resolved['doc'];
		$t   = trim( $target );

		$catalog = Neo_Pulse_App_Design_Surface_Widgets::catalog();
		$map     = array();
		foreach ( $catalog['surfaces'] as $sid => $meta ) {
			$layout = Neo_Pulse_App_Design_Surface_Widgets::resolve_surface( $doc, $sid );
			$rows   = array();
			foreach ( $layout['sections'] ?? array() as $sec ) {
				foreach ( $sec['rows'] ?? array() as $row ) {
					$slots = array();
					foreach ( $row['columns'] ?? array() as $col ) {
						$flag    = ! empty( $col['hidden'] ) ? ', hidden' : '';
						$slots[] = $col['id'] . ':' . $col['widgetId'] . '(' . (int) ( $col['colSpan'] ?? 12 ) . '/12' . $flag . ')';
					}
					$rows[] = array(
						'sectionId' => $sec['id'],
						'rowId'     => $row['id'],
						'slots'     => $slots,
					);
				}
			}
			$entry = array(
				'surfaceId'  => $sid,
				'route'      => (string) ( $meta['route'] ?? '/' ),
				'mode'       => (string) ( $meta['mode'] ?? 'canvas' ),
				'customized' => isset( $doc['widgets'][ $sid ] ),
				'rows'       => $rows,
			);
			if ( isset( $layout['shell'] ) ) {
				$entry['shell'] = $layout['shell'];
			}
			$map[] = $entry;
		}

		return array(
			'status' => 200,
			'body'   => array(
				'ok'       => true,
				'target'   => '' === $t ? 'me' : $t,
				'surfaces' => $map,
			),
		);
	}
}
