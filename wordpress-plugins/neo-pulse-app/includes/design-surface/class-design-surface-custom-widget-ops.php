<?php
/**
 * Custom widget CRUD and combine/split on DesignDocument.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Design_Surface_Custom_Widget_Ops {

	public static function list_widgets( int $viewer_id, string $target ): array {
		$resolved = self::resolve( $viewer_id, $target, false );
		if ( ! $resolved['ok'] ) {
			return self::err( $resolved['status'], $resolved['error'] );
		}
		$custom = Neo_Pulse_App_Design_Surface_Custom_Widgets::group( $resolved['doc'] );
		return self::ok( array( 'target' => $target === '' ? 'me' : $target, 'customWidgets' => $custom ) );
	}

	/**
	 * @param mixed $payload
	 * @return array{status:int,body:array<string,mixed>}
	 */
	public static function create_widget( int $viewer_id, string $target, $payload, bool $dry_run = false ): array {
		$resolved = self::resolve( $viewer_id, $target, true );
		if ( ! $resolved['ok'] ) {
			return self::err( $resolved['status'], $resolved['error'] );
		}
		if ( ! is_array( $payload ) ) {
			return self::err( 400, 'widget must be an object.' );
		}
		$id = (string) ( $payload['widgetId'] ?? $payload['id'] ?? '' );
		$def = $payload;
		unset( $def['widgetId'], $def['id'], $def['dryRun'], $def['target'] );
		$doc    = $resolved['doc'];
		$custom = Neo_Pulse_App_Design_Surface_Custom_Widgets::group( $doc );
		if ( isset( $custom[ $id ] ) ) {
			return self::err( 400, 'Custom widget already exists: ' . $id, array( 'widgetId' => $id ) );
		}
		if ( count( $custom ) >= Neo_Pulse_App_Design_Surface_Custom_Widgets::MAX_WIDGETS ) {
			return self::err( 400, 'Too many custom widgets. Max is ' . Neo_Pulse_App_Design_Surface_Custom_Widgets::MAX_WIDGETS . '.' );
		}
		$custom[ $id ] = $def;
		$check         = Neo_Pulse_App_Design_Surface_Custom_Widgets::validate_group( $custom );
		if ( ! $check['ok'] ) {
			return self::err( 400, (string) $check['error'], $check['hint'] ?? array() );
		}
		if ( $dry_run ) {
			return self::ok( array( 'dryRun' => true, 'widgetId' => $id, 'widget' => $def ) );
		}
		$doc['customWidgets'] = $custom;
		self::persist( $resolved, $doc, $viewer_id, 'Create custom widget ' . $id );
		return self::ok( array( 'widgetId' => $id, 'widget' => $def ) );
	}

	/**
	 * @param mixed $patch
	 * @return array{status:int,body:array<string,mixed>}
	 */
	public static function update_widget( int $viewer_id, string $target, string $widget_id, $patch, bool $dry_run = false ): array {
		$resolved = self::resolve( $viewer_id, $target, true );
		if ( ! $resolved['ok'] ) {
			return self::err( $resolved['status'], $resolved['error'] );
		}
		$doc    = $resolved['doc'];
		$custom = Neo_Pulse_App_Design_Surface_Custom_Widgets::group( $doc );
		if ( ! isset( $custom[ $widget_id ] ) || ! is_array( $custom[ $widget_id ] ) ) {
			return self::err( 400, 'Unknown custom widget: ' . $widget_id, array( 'customWidgetIds' => array_keys( $custom ) ) );
		}
		if ( ! is_array( $patch ) ) {
			return self::err( 400, 'patch must be an object.' );
		}
		$next = array_merge( $custom[ $widget_id ], $patch );
		unset( $next['widgetId'], $next['id'], $next['dryRun'], $next['target'] );
		$custom[ $widget_id ] = $next;
		$check                = Neo_Pulse_App_Design_Surface_Custom_Widgets::validate_group( $custom );
		if ( ! $check['ok'] ) {
			return self::err( 400, (string) $check['error'], $check['hint'] ?? array() );
		}
		if ( $dry_run ) {
			return self::ok( array( 'dryRun' => true, 'widgetId' => $widget_id, 'widget' => $next ) );
		}
		$doc['customWidgets'] = $custom;
		self::persist( $resolved, $doc, $viewer_id, 'Update custom widget ' . $widget_id );
		return self::ok( array( 'widgetId' => $widget_id, 'widget' => $next ) );
	}

	/**
	 * @param mixed $confirm
	 * @return array{status:int,body:array<string,mixed>}
	 */
	public static function delete_widget( int $viewer_id, string $target, string $widget_id, $confirm, bool $remove_from_surfaces = false ): array {
		if ( true !== $confirm ) {
			return self::err( 400, 'delete_custom_widget needs confirm: true.' );
		}
		$resolved = self::resolve( $viewer_id, $target, true );
		if ( ! $resolved['ok'] ) {
			return self::err( $resolved['status'], $resolved['error'] );
		}
		$doc    = $resolved['doc'];
		$custom = Neo_Pulse_App_Design_Surface_Custom_Widgets::group( $doc );
		if ( ! isset( $custom[ $widget_id ] ) ) {
			return self::err( 400, 'Unknown custom widget: ' . $widget_id, array( 'customWidgetIds' => array_keys( $custom ) ) );
		}
		$refs = self::surface_refs( $doc, $widget_id );
		if ( $refs !== array() && ! $remove_from_surfaces ) {
			return self::err( 400, 'Custom widget is still on a surface.', array( 'references' => $refs, 'removeFromSurfaces' => true ) );
		}
		if ( $remove_from_surfaces && $refs !== array() ) {
			$doc['widgets'] = self::strip_widget( is_array( $doc['widgets'] ?? null ) ? $doc['widgets'] : array(), $widget_id );
		}
		unset( $custom[ $widget_id ] );
		$doc['customWidgets'] = $custom;
		self::persist( $resolved, $doc, $viewer_id, 'Delete custom widget ' . $widget_id );
		return self::ok( array( 'widgetId' => $widget_id, 'removedFromSurfaces' => $remove_from_surfaces ) );
	}

	/**
	 * @param mixed $args
	 * @return array{status:int,body:array<string,mixed>}
	 */
	public static function combine( int $viewer_id, string $target, string $surface_id, $args, bool $dry_run = false ): array {
		$resolved = self::resolve( $viewer_id, $target, true );
		if ( ! $resolved['ok'] ) {
			return self::err( $resolved['status'], $resolved['error'] );
		}
		if ( ! is_array( $args ) ) {
			return self::err( 400, 'combine arguments must be an object.' );
		}
		$node_ids = $args['nodeIds'] ?? null;
		if ( ! is_array( $node_ids ) || count( $node_ids ) < 2 || count( $node_ids ) > Neo_Pulse_App_Design_Surface_Custom_Widgets::MAX_CHILDREN ) {
			return self::err( 400, 'nodeIds must list 2 to 8 existing nodes on this surface.' );
		}
		$layout = Neo_Pulse_App_Design_Surface_Widgets::resolve_surface( $resolved['doc'], $surface_id );
		if ( null === $layout ) {
			return self::err( 400, 'Unknown surfaceId: ' . $surface_id, array( 'validSurfaceIds' => Neo_Pulse_App_Design_Surface_Widgets::surface_ids() ) );
		}
		$found = array();
		foreach ( $node_ids as $nid ) {
			$col = self::find_column( $layout, (string) $nid );
			if ( null === $col ) {
				return self::err( 400, 'Widget node not found: ' . (string) $nid, array( 'availableNodeIds' => self::node_ids( $layout ) ) );
			}
			$found[] = $col;
		}
		$widget_id = (string) ( $args['widgetId'] ?? '' );
		if ( $widget_id === '' ) {
			$widget_id = 'custom.combo_' . substr( md5( implode( ',', $node_ids ) . $surface_id ), 0, 10 );
		}
		$children = array();
		foreach ( $found as $i => $col ) {
			$children[] = array(
				'id'       => 'child_' . ( $i + 1 ),
				'widgetId' => (string) $col['widgetId'],
				'colSpan'  => (int) ( $col['colSpan'] ?? 12 ),
				'style'    => is_array( $col['style'] ?? null ) ? $col['style'] : array(),
				'props'    => is_array( $col['props'] ?? null ) ? $col['props'] : array(),
			);
		}
		$def = array(
			'kind'            => 'composite',
			'label'           => (string) ( $args['label'] ?? 'Combined widget' ),
			'layout'          => (string) ( $args['layout'] ?? 'stack' ),
			'gap'             => isset( $args['gap'] ) ? (int) $args['gap'] : 12,
			'children'        => $children,
			'allowedSurfaces' => array( $surface_id ),
		);
		$doc    = $resolved['doc'];
		$custom = Neo_Pulse_App_Design_Surface_Custom_Widgets::group( $doc );
		if ( isset( $custom[ $widget_id ] ) ) {
			return self::err( 400, 'Custom widget already exists: ' . $widget_id );
		}
		$custom[ $widget_id ] = $def;
		$check                = Neo_Pulse_App_Design_Surface_Custom_Widgets::validate_group( $custom );
		if ( ! $check['ok'] ) {
			return self::err( 400, (string) $check['error'], $check['hint'] ?? array() );
		}
		$first = $found[0];
		$keep  = array(
			'id'       => (string) $first['id'],
			'widgetId' => $widget_id,
			'colSpan'  => (int) ( $first['colSpan'] ?? 12 ),
			'hidden'   => false,
			'style'    => is_array( $first['style'] ?? null ) ? $first['style'] : array(),
		);
		$layout = self::replace_nodes( $layout, $node_ids, $keep );
		$v      = Neo_Pulse_App_Design_Surface_Widgets::validate_surface_layout( $surface_id, $layout, $custom );
		if ( ! $v['ok'] ) {
			return self::err( 400, (string) $v['error'], $v['hint'] ?? array() );
		}
		if ( $dry_run ) {
			return self::ok( array( 'dryRun' => true, 'widgetId' => $widget_id, 'layout' => $layout, 'widget' => $def ) );
		}
		$doc['customWidgets']           = $custom;
		$doc['widgets'][ $surface_id ] = $layout;
		self::persist( $resolved, $doc, $viewer_id, 'Combine widgets into ' . $widget_id );
		return self::ok( array( 'widgetId' => $widget_id, 'surfaceId' => $surface_id, 'layout' => $layout, 'widget' => $def ) );
	}

	/**
	 * @return array{status:int,body:array<string,mixed>}
	 */
	public static function split( int $viewer_id, string $target, string $surface_id, string $node_id, bool $dry_run = false ): array {
		$resolved = self::resolve( $viewer_id, $target, true );
		if ( ! $resolved['ok'] ) {
			return self::err( $resolved['status'], $resolved['error'] );
		}
		$doc    = $resolved['doc'];
		$custom = Neo_Pulse_App_Design_Surface_Custom_Widgets::group( $doc );
		$layout = Neo_Pulse_App_Design_Surface_Widgets::resolve_surface( $doc, $surface_id );
		if ( null === $layout ) {
			return self::err( 400, 'Unknown surfaceId: ' . $surface_id, array( 'validSurfaceIds' => Neo_Pulse_App_Design_Surface_Widgets::surface_ids() ) );
		}
		$col = self::find_column( $layout, $node_id );
		if ( null === $col ) {
			return self::err( 400, 'Widget node not found: ' . $node_id, array( 'availableNodeIds' => self::node_ids( $layout ) ) );
		}
		$wid = (string) ( $col['widgetId'] ?? '' );
		$def = $custom[ $wid ] ?? null;
		if ( ! is_array( $def ) || (string) ( $def['kind'] ?? '' ) !== 'composite' || ! is_array( $def['children'] ?? null ) ) {
			return self::err( 400, 'split_widget only unwraps a composite custom widget.', array( 'widgetId' => $wid ) );
		}
		$children_cols = array();
		foreach ( $def['children'] as $i => $child ) {
			if ( ! is_array( $child ) ) {
				continue;
			}
			$span            = isset( $child['colSpan'] ) ? (int) $child['colSpan'] : (int) ( $col['colSpan'] ?? 12 );
			$children_cols[] = array(
				'id'       => $node_id . '_c' . ( $i + 1 ),
				'widgetId' => (string) ( $child['widgetId'] ?? '' ),
				'colSpan'  => $span,
				'hidden'   => false,
				'style'    => is_array( $child['style'] ?? null ) ? $child['style'] : array(),
				'props'    => is_array( $child['props'] ?? null ) ? $child['props'] : array(),
			);
		}
		$layout = self::replace_with_children( $layout, $node_id, $children_cols );
		$v      = Neo_Pulse_App_Design_Surface_Widgets::validate_surface_layout( $surface_id, $layout, $custom );
		if ( ! $v['ok'] ) {
			return self::err( 400, (string) $v['error'], $v['hint'] ?? array() );
		}
		if ( $dry_run ) {
			return self::ok( array( 'dryRun' => true, 'surfaceId' => $surface_id, 'layout' => $layout ) );
		}
		$doc['widgets'][ $surface_id ] = $layout;
		self::persist( $resolved, $doc, $viewer_id, 'Split widget ' . $wid );
		return self::ok( array( 'surfaceId' => $surface_id, 'layout' => $layout, 'widgetId' => $wid ) );
	}

	private static function surface_refs( array $doc, string $widget_id ): array {
		$refs = array();
		foreach ( is_array( $doc['widgets'] ?? null ) ? $doc['widgets'] : array() as $sid => $layout ) {
			if ( ! is_array( $layout ) ) {
				continue;
			}
			foreach ( $layout['sections'] ?? array() as $sec ) {
				foreach ( $sec['rows'] ?? array() as $row ) {
					foreach ( $row['columns'] ?? array() as $col ) {
						if ( (string) ( $col['widgetId'] ?? '' ) === $widget_id ) {
							$refs[] = array( 'surfaceId' => (string) $sid, 'nodeId' => (string) ( $col['id'] ?? '' ) );
						}
					}
				}
			}
		}
		return $refs;
	}

	/**
	 * @param array<string,mixed> $widgets
	 * @return array<string,mixed>
	 */
	private static function strip_widget( array $widgets, string $widget_id ): array {
		foreach ( $widgets as $sid => $layout ) {
			if ( ! is_array( $layout ) ) {
				continue;
			}
			foreach ( $layout['sections'] ?? array() as $si => $sec ) {
				foreach ( $sec['rows'] ?? array() as $ri => $row ) {
					$cols = array();
					foreach ( $row['columns'] ?? array() as $col ) {
						if ( (string) ( $col['widgetId'] ?? '' ) !== $widget_id ) {
							$cols[] = $col;
						}
					}
					$widgets[ $sid ]['sections'][ $si ]['rows'][ $ri ]['columns'] = $cols;
				}
			}
		}
		return $widgets;
	}

	/**
	 * @param array<string,mixed> $layout
	 * @return array<string,mixed>|null
	 */
	private static function find_column( array $layout, string $node_id ): ?array {
		foreach ( $layout['sections'] ?? array() as $sec ) {
			foreach ( $sec['rows'] ?? array() as $row ) {
				foreach ( $row['columns'] ?? array() as $col ) {
					if ( (string) ( $col['id'] ?? '' ) === $node_id ) {
						return $col;
					}
				}
			}
		}
		return null;
	}

	/**
	 * @param array<string,mixed> $layout
	 * @return string[]
	 */
	private static function node_ids( array $layout ): array {
		$ids = array();
		foreach ( $layout['sections'] ?? array() as $sec ) {
			foreach ( $sec['rows'] ?? array() as $row ) {
				foreach ( $row['columns'] ?? array() as $col ) {
					if ( is_string( $col['id'] ?? null ) ) {
						$ids[] = $col['id'];
					}
				}
			}
		}
		return $ids;
	}

	/**
	 * @param array<string,mixed> $layout
	 * @param mixed[]             $node_ids
	 * @param array<string,mixed> $keep
	 * @return array<string,mixed>
	 */
	private static function replace_nodes( array $layout, array $node_ids, array $keep ): array {
		$ids = array_map( 'strval', $node_ids );
		$placed = false;
		foreach ( $layout['sections'] as $si => $sec ) {
			foreach ( $sec['rows'] as $ri => $row ) {
				$cols = array();
				foreach ( $row['columns'] as $col ) {
					$id = (string) ( $col['id'] ?? '' );
					if ( ! in_array( $id, $ids, true ) ) {
						$cols[] = $col;
						continue;
					}
					if ( ! $placed && $id === (string) $keep['id'] ) {
						$cols[] = $keep;
						$placed = true;
					}
				}
				$layout['sections'][ $si ]['rows'][ $ri ]['columns'] = $cols;
			}
		}
		return $layout;
	}

	/**
	 * @param array<string,mixed>             $layout
	 * @param array<int,array<string,mixed>>  $children
	 * @return array<string,mixed>
	 */
	private static function replace_with_children( array $layout, string $node_id, array $children ): array {
		foreach ( $layout['sections'] as $si => $sec ) {
			foreach ( $sec['rows'] as $ri => $row ) {
				$found = false;
				foreach ( $row['columns'] as $col ) {
					if ( (string) ( $col['id'] ?? '' ) === $node_id ) {
						$found = true;
						break;
					}
				}
				if ( ! $found ) {
					continue;
				}
				$cols    = array();
				$used    = 0;
				$extra   = array();
				foreach ( $row['columns'] as $col ) {
					if ( (string) ( $col['id'] ?? '' ) !== $node_id ) {
						$cols[] = $col;
						if ( empty( $col['hidden'] ) ) {
							$used += (int) ( $col['colSpan'] ?? 12 );
						}
					}
				}
				$first_row = true;
				foreach ( $children as $child ) {
					$span = (int) ( $child['colSpan'] ?? 12 );
					if ( $first_row && $used + $span <= 12 ) {
						$cols[] = $child;
						$used  += $span;
					} else {
						$extra[] = array(
							'id'      => $node_id . '_r' . ( count( $extra ) + 1 ),
							'gap'     => $row['gap'] ?? 16,
							'align'   => $row['align'] ?? 'stretch',
							'columns' => array( $child ),
						);
						$first_row = false;
					}
				}
				if ( $cols === array() && $extra !== array() ) {
					$cols = $extra[0]['columns'];
					array_shift( $extra );
				}
				$layout['sections'][ $si ]['rows'][ $ri ]['columns'] = $cols;
				if ( $extra !== array() ) {
					array_splice( $layout['sections'][ $si ]['rows'], $ri + 1, 0, $extra );
				}
				return $layout;
			}
		}
		return $layout;
	}

	/**
	 * @return array{ok:true,kind:'user'|'brand',doc:array<string,mixed>,userId?:int,brand?:array<string,mixed>,scope:string}|array{ok:false,status:int,error:string}
	 */
	private static function resolve( int $viewer_id, string $target, bool $write ): array {
		$t = trim( $target );
		if ( '' === $t || 'me' === $t ) {
			$doc = Neo_Pulse_App_Design_Surface_Store::get_user_design( $viewer_id );
			if ( null === $doc ) {
				return array( 'ok' => false, 'status' => 500, 'error' => 'Stored design is invalid. Use reset to factory to replace it.' );
			}
			return array( 'ok' => true, 'kind' => 'user', 'doc' => $doc, 'userId' => $viewer_id, 'scope' => 'user:' . $viewer_id );
		}
		if ( str_starts_with( $t, 'brand:' ) ) {
			if ( $write && ! Neo_Pulse_App_Design_Surface_Store::is_owner_or_admin( $viewer_id ) ) {
				return array( 'ok' => false, 'status' => 403, 'error' => 'Only owners and admins can edit brand layouts.' );
			}
			$slug  = sanitize_title( substr( $t, 6 ) );
			$brand = Neo_Pulse_App_Design_Surface_Store::get_brand_by_slug( $slug );
			if ( null === $brand ) {
				return array( 'ok' => false, 'status' => 404, 'error' => 'Brand not found.' );
			}
			return array( 'ok' => true, 'kind' => 'brand', 'doc' => $brand['design'], 'brand' => $brand, 'scope' => 'brand:' . $brand['slug'] );
		}
		if ( str_starts_with( $t, 'user:' ) ) {
			if ( $write ) {
				return array( 'ok' => false, 'status' => 403, 'error' => 'Other users designs are read-only.' );
			}
			$uid = (int) substr( $t, 5 );
			if ( $uid <= 0 || ! Neo_Pulse_App_Design_Surface_Store::viewer_can_see_user( $viewer_id, $uid ) ) {
				return array( 'ok' => false, 'status' => 403, 'error' => 'You cannot view that user design.' );
			}
			$doc = Neo_Pulse_App_Design_Surface_Store::get_user_design( $uid );
			if ( null === $doc ) {
				return array( 'ok' => false, 'status' => 500, 'error' => 'Stored design is invalid.' );
			}
			return array( 'ok' => true, 'kind' => 'user', 'doc' => $doc, 'userId' => $uid, 'scope' => 'user:' . $uid );
		}
		return array( 'ok' => false, 'status' => 400, 'error' => 'Target must be "me", "brand:<slug>", or "user:<id>".' );
	}

	/**
	 * @param array<string,mixed> $resolved
	 * @param array<string,mixed> $doc
	 */
	private static function persist( array $resolved, array $doc, int $actor_id, string $note ): void {
		Neo_Pulse_App_Design_Surface_Revisions::record( $resolved['scope'], $resolved['doc'], $actor_id, $note );
		if ( $resolved['kind'] === 'brand' ) {
			Neo_Pulse_App_Design_Surface_Store::save_brand_design( (int) $resolved['brand']['id'], $doc, $actor_id );
			return;
		}
		Neo_Pulse_App_Design_Surface_Store::save_user_design( (int) $resolved['userId'], $doc );
	}

	/**
	 * @param array<string,mixed> $data
	 * @return array{status:int,body:array<string,mixed>}
	 */
	private static function ok( array $data ): array {
		return array( 'status' => 200, 'body' => array_merge( array( 'ok' => true ), $data ) );
	}

	/**
	 * @param array<string,mixed> $hint
	 * @return array{status:int,body:array<string,mixed>}
	 */
	private static function err( int $status, string $message, array $hint = array() ): array {
		$body = array( 'ok' => false, 'error' => $message );
		if ( $hint !== array() ) {
			$body['hint'] = $hint;
		}
		return array( 'status' => $status, 'body' => $body );
	}
}
