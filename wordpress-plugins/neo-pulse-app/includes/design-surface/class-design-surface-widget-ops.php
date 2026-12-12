<?php
/**
 * Atomic widget layout operations for agents (MCP & REST).
 * Operates on DesignDocument.widgets for "me", "brand:<slug>", or read-only "user:<id>".
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Design_Surface_Widget_Ops {

	public static function get_surface( int $viewer_id, string $target, string $surface_id ): array {
		$resolved = self::resolve_target( $viewer_id, $target, false );
		if ( ! $resolved['ok'] ) {
			return self::err( $resolved['status'], $resolved['error'] );
		}
		$layout = Neo_Pulse_App_Design_Surface_Widgets::resolve_surface( $resolved['doc'], $surface_id );
		if ( null === $layout ) {
			return self::err( 400, 'Unknown surfaceId: ' . $surface_id, array( 'validSurfaceIds' => Neo_Pulse_App_Design_Surface_Widgets::surface_ids() ) );
		}
		$customized = isset( $resolved['doc']['widgets'][ $surface_id ] ) && is_array( $resolved['doc']['widgets'][ $surface_id ] );
		return self::ok(
			array(
				'target'     => $target === '' ? 'me' : $target,
				'surfaceId'  => $surface_id,
				'customized' => $customized,
				'layout'     => $layout,
			)
		);
	}

	/**
	 * @param mixed $layout
	 * @return array{status:int,body:array<string,mixed>}
	 */
	public static function set_surface( int $viewer_id, string $target, string $surface_id, $layout, bool $dry_run = false ): array {
		$resolved = self::resolve_target( $viewer_id, $target, true );
		if ( ! $resolved['ok'] ) {
			return self::err( $resolved['status'], $resolved['error'] );
		}
		$check = Neo_Pulse_App_Design_Surface_Widgets::validate_surface_layout( $surface_id, $layout, self::custom_of( $resolved['doc'] ) );
		if ( ! $check['ok'] ) {
			return self::err( 400, (string) $check['error'], $check['hint'] ?? array() );
		}
		$next_layout              = $layout;
		$next_layout['surfaceId'] = $surface_id;

		if ( $dry_run ) {
			return self::ok( array( 'dryRun' => true, 'valid' => true, 'surfaceId' => $surface_id, 'layout' => $next_layout ) );
		}
		$doc                            = $resolved['doc'];
		$doc['widgets'][ $surface_id ] = $next_layout;
		self::persist_target( $resolved, $doc, $viewer_id, 'Set surface layout: ' . $surface_id );
		return self::ok( array( 'surfaceId' => $surface_id, 'layout' => $next_layout ) );
	}

	/**
	 * Applies an ordered list of widget operations atomically with optional dryRun.
	 *
	 * @param mixed $ops
	 * @return array{status:int,body:array<string,mixed>}
	 */
	public static function batch_ops( int $viewer_id, string $target, string $surface_id, $ops, bool $dry_run = false ): array {
		$resolved = self::resolve_target( $viewer_id, $target, true );
		if ( ! $resolved['ok'] ) {
			return self::err( $resolved['status'], $resolved['error'] );
		}
		if ( ! is_array( $ops ) || count( $ops ) === 0 ) {
			return self::err( 400, 'ops must be a non-empty array of widget operations.' );
		}
		$layout = Neo_Pulse_App_Design_Surface_Widgets::resolve_surface( $resolved['doc'], $surface_id );
		if ( null === $layout ) {
			return self::err( 400, 'Unknown surfaceId: ' . $surface_id, array( 'validSurfaceIds' => Neo_Pulse_App_Design_Surface_Widgets::surface_ids() ) );
		}

		$doc    = $resolved['doc'];
		$custom = self::custom_of( $doc );
		foreach ( $ops as $idx => $op ) {
			if ( ! is_array( $op ) || ! is_string( $op['op'] ?? null ) ) {
				return self::err( 400, 'Operation at index ' . $idx . ' must be an object with an "op" string.' );
			}
			if ( (string) $op['op'] === 'combine_widgets' ) {
				$comb = Neo_Pulse_App_Design_Surface_Custom_Widget_Ops::combine( $viewer_id, $target, $surface_id, $op, true );
				if ( $comb['status'] >= 400 ) {
					return self::err( 400, 'Op #' . $idx . ' (combine_widgets): ' . (string) ( $comb['body']['error'] ?? 'combine failed' ), $comb['body']['hint'] ?? array() );
				}
				$layout = $comb['body']['layout'];
				$wid    = (string) $comb['body']['widgetId'];
				$custom[ $wid ] = $comb['body']['widget'];
				$doc['customWidgets'] = $custom;
				continue;
			}
			if ( (string) $op['op'] === 'split_widget' ) {
				$spl = Neo_Pulse_App_Design_Surface_Custom_Widget_Ops::split( $viewer_id, $target, $surface_id, (string) ( $op['nodeId'] ?? '' ), true );
				if ( $spl['status'] >= 400 ) {
					return self::err( 400, 'Op #' . $idx . ' (split_widget): ' . (string) ( $spl['body']['error'] ?? 'split failed' ), $spl['body']['hint'] ?? array() );
				}
				$layout = $spl['body']['layout'];
				continue;
			}
			$step = self::apply_single_op( $surface_id, $layout, $op );
			if ( ! $step['ok'] ) {
				return self::err( 400, 'Op #' . $idx . ' (' . $op['op'] . '): ' . $step['error'], $step['hint'] ?? array() );
			}
			$layout = $step['layout'];
		}

		$check = Neo_Pulse_App_Design_Surface_Widgets::validate_surface_layout( $surface_id, $layout, $custom );
		if ( ! $check['ok'] ) {
			return self::err( 400, (string) $check['error'], $check['hint'] ?? array() );
		}
		if ( $dry_run ) {
			return self::ok( array( 'dryRun' => true, 'valid' => true, 'appliedOps' => count( $ops ), 'surfaceId' => $surface_id, 'layout' => $layout ) );
		}
		$doc['widgets'][ $surface_id ] = $layout;
		$doc['customWidgets']          = $custom;
		self::persist_target( $resolved, $doc, $viewer_id, 'Widget ops on ' . $surface_id . ' (' . count( $ops ) . ')' );
		return self::ok( array( 'appliedOps' => count( $ops ), 'surfaceId' => $surface_id, 'layout' => $layout ) );
	}

	/**
	 * @param mixed $confirm
	 * @return array{status:int,body:array<string,mixed>}
	 */
	public static function reset_surface( int $viewer_id, string $target, string $surface_id, $confirm ): array {
		if ( true !== $confirm ) {
			return self::err( 400, 'reset_surface_layout needs confirm: true.' );
		}
		$resolved = self::resolve_target( $viewer_id, $target, true );
		if ( ! $resolved['ok'] ) {
			return self::err( $resolved['status'], $resolved['error'] );
		}
		$factory = Neo_Pulse_App_Design_Surface_Widgets::factory_surface( $surface_id );
		if ( null === $factory ) {
			return self::err( 400, 'Unknown surfaceId: ' . $surface_id, array( 'validSurfaceIds' => Neo_Pulse_App_Design_Surface_Widgets::surface_ids() ) );
		}
		$doc = $resolved['doc'];
		unset( $doc['widgets'][ $surface_id ] );
		self::persist_target( $resolved, $doc, $viewer_id, 'Reset surface layout: ' . $surface_id );
		return self::ok( array( 'surfaceId' => $surface_id, 'layout' => $factory ) );
	}

	/**
	 * @return array{status:int,body:array<string,mixed>}
	 */
	public static function clone_surface( int $viewer_id, string $source, string $target, string $surface_id = '' ): array {
		$src = self::resolve_target( $viewer_id, $source, false );
		if ( ! $src['ok'] ) {
			return self::err( $src['status'], $src['error'] );
		}
		$dst = self::resolve_target( $viewer_id, $target, true );
		if ( ! $dst['ok'] ) {
			return self::err( $dst['status'], $dst['error'] );
		}
		$doc = $dst['doc'];
		if ( $surface_id !== '' ) {
			$layout = Neo_Pulse_App_Design_Surface_Widgets::resolve_surface( $src['doc'], $surface_id );
			if ( null === $layout ) {
				return self::err( 400, 'Unknown surfaceId: ' . $surface_id, array( 'validSurfaceIds' => Neo_Pulse_App_Design_Surface_Widgets::surface_ids() ) );
			}
			$doc['widgets'][ $surface_id ] = $layout;
			self::persist_target( $dst, $doc, $viewer_id, 'Cloned surface ' . $surface_id . ' from ' . $source );
			return self::ok( array( 'surfaceId' => $surface_id, 'layout' => $layout ) );
		}
		$doc['widgets'] = is_array( $src['doc']['widgets'] ?? null ) ? $src['doc']['widgets'] : array();
		self::persist_target( $dst, $doc, $viewer_id, 'Cloned all surface layouts from ' . $source );
		return self::ok( array( 'clonedSurfaces' => array_keys( $doc['widgets'] ) ) );
	}

	/**
	 * @param array<string,mixed> $layout
	 * @param array<string,mixed> $op
	 * @return array{ok:true,layout:array<string,mixed>}|array{ok:false,error:string,hint?:array<string,mixed>}
	 */
	public static function apply_single_op( string $surface_id, array $layout, array $op ): array {
		$type = (string) ( $op['op'] ?? '' );
		switch ( $type ) {
			case 'update_widget':
				return self::op_update_widget( $layout, $op );
			case 'move_widget':
				return self::op_move_widget( $layout, $op );
			case 'add_widget':
				return self::op_add_widget( $surface_id, $layout, $op );
			case 'remove_widget':
				return self::op_remove_widget( $layout, $op );
			case 'manage_section':
				return self::op_manage_section( $layout, $op );
			case 'update_shell':
				if ( ! is_array( $op['shell'] ?? null ) ) {
					return array( 'ok' => false, 'error' => 'shell object is required for update_shell.' );
				}
				$layout['shell'] = array_merge( is_array( $layout['shell'] ?? null ) ? $layout['shell'] : array(), $op['shell'] );
				return array( 'ok' => true, 'layout' => $layout );
			default:
				return array( 'ok' => false, 'error' => 'Unknown widget op: ' . $type );
		}
	}

	/**
	 * @param array<string,mixed> $layout
	 * @param array<string,mixed> $op
	 * @return array{ok:true,layout:array<string,mixed>}|array{ok:false,error:string,hint?:array<string,mixed>}
	 */
	private static function op_update_widget( array $layout, array $op ): array {
		$node_id = (string) ( $op['nodeId'] ?? '' );
		if ( $node_id === '' ) {
			return array( 'ok' => false, 'error' => 'nodeId is required.' );
		}
		foreach ( $layout['sections'] as $si => $sec ) {
			foreach ( $sec['rows'] as $ri => $row ) {
				foreach ( $row['columns'] as $ci => $col ) {
					if ( (string) ( $col['id'] ?? '' ) !== $node_id ) {
						continue;
					}
					if ( array_key_exists( 'colSpan', $op ) ) {
						$col['colSpan'] = $op['colSpan'];
					}
					if ( array_key_exists( 'mdColSpan', $op ) ) {
						$col['mdColSpan'] = $op['mdColSpan'];
					}
					if ( array_key_exists( 'hidden', $op ) ) {
						$col['hidden'] = (bool) $op['hidden'];
					}
					if ( isset( $op['style'] ) && is_array( $op['style'] ) ) {
						$col['style'] = array_merge( is_array( $col['style'] ?? null ) ? $col['style'] : array(), $op['style'] );
					}
					if ( isset( $op['props'] ) && is_array( $op['props'] ) ) {
						$col['props'] = array_merge( is_array( $col['props'] ?? null ) ? $col['props'] : array(), $op['props'] );
					}
					$layout['sections'][ $si ]['rows'][ $ri ]['columns'][ $ci ] = $col;
					return array( 'ok' => true, 'layout' => $layout );
				}
			}
		}
		return array( 'ok' => false, 'error' => 'Widget node not found: ' . $node_id, 'hint' => array( 'availableNodeIds' => self::collect_node_ids( $layout ) ) );
	}

	/**
	 * @param array<string,mixed> $layout
	 * @param array<string,mixed> $op
	 * @return array{ok:true,layout:array<string,mixed>}|array{ok:false,error:string,hint?:array<string,mixed>}
	 */
	private static function op_move_widget( array $layout, array $op ): array {
		$node_id = (string) ( $op['nodeId'] ?? '' );
		$found   = null;
		foreach ( $layout['sections'] as $si => $sec ) {
			foreach ( $sec['rows'] as $ri => $row ) {
				foreach ( $row['columns'] as $ci => $col ) {
					if ( (string) ( $col['id'] ?? '' ) === $node_id ) {
						$found = $col;
						array_splice( $layout['sections'][ $si ]['rows'][ $ri ]['columns'], $ci, 1 );
						break 3;
					}
				}
			}
		}
		if ( null === $found ) {
			return array( 'ok' => false, 'error' => 'Widget node not found: ' . $node_id, 'hint' => array( 'availableNodeIds' => self::collect_node_ids( $layout ) ) );
		}
		if ( array_key_exists( 'colSpan', $op ) ) {
			$found['colSpan'] = $op['colSpan'];
		}
		return self::insert_column( $layout, $found, (string) ( $op['toSectionId'] ?? '' ), (string) ( $op['toRowId'] ?? '' ), isset( $op['toIndex'] ) ? (int) $op['toIndex'] : null );
	}

	/**
	 * @param array<string,mixed> $layout
	 * @param array<string,mixed> $op
	 * @return array{ok:true,layout:array<string,mixed>}|array{ok:false,error:string,hint?:array<string,mixed>}
	 */
	private static function op_add_widget( string $surface_id, array $layout, array $op ): array {
		$widget_id = (string) ( $op['widgetId'] ?? '' );
		$node_id   = trim( (string) ( $op['nodeId'] ?? '' ) );
		if ( $node_id === '' ) {
			$node_id = preg_replace( '/[^a-z0-9_]/', '_', strtolower( $widget_id ) ) . '_' . substr( md5( wp_json_encode( $op ) . microtime() ), 0, 6 );
		}
		$col = array(
			'id'       => $node_id,
			'widgetId' => $widget_id,
			'colSpan'  => isset( $op['colSpan'] ) ? (int) $op['colSpan'] : 12,
			'hidden'   => false,
			'style'    => is_array( $op['style'] ?? null ) ? $op['style'] : array(),
		);
		if ( isset( $op['props'] ) && is_array( $op['props'] ) ) {
			$col['props'] = $op['props'];
		}
		return self::insert_column( $layout, $col, (string) ( $op['sectionId'] ?? '' ), (string) ( $op['rowId'] ?? '' ), isset( $op['index'] ) ? (int) $op['index'] : null );
	}

	/**
	 * @param array<string,mixed> $layout
	 * @param array<string,mixed> $op
	 * @return array{ok:true,layout:array<string,mixed>}|array{ok:false,error:string,hint?:array<string,mixed>}
	 */
	private static function op_remove_widget( array $layout, array $op ): array {
		$node_id = (string) ( $op['nodeId'] ?? '' );
		foreach ( $layout['sections'] as $si => $sec ) {
			foreach ( $sec['rows'] as $ri => $row ) {
				foreach ( $row['columns'] as $ci => $col ) {
					if ( (string) ( $col['id'] ?? '' ) === $node_id ) {
						array_splice( $layout['sections'][ $si ]['rows'][ $ri ]['columns'], $ci, 1 );
						return array( 'ok' => true, 'layout' => $layout );
					}
				}
			}
		}
		return array( 'ok' => false, 'error' => 'Widget node not found: ' . $node_id, 'hint' => array( 'availableNodeIds' => self::collect_node_ids( $layout ) ) );
	}

	/**
	 * @param array<string,mixed> $layout
	 * @param array<string,mixed> $op
	 * @return array{ok:true,layout:array<string,mixed>}|array{ok:false,error:string,hint?:array<string,mixed>}
	 */
	private static function op_manage_section( array $layout, array $op ): array {
		$action     = (string) ( $op['action'] ?? '' );
		$section_id = (string) ( $op['sectionId'] ?? '' );
		if ( $action === 'add' ) {
			$new_sec = array_merge(
				array( 'id' => $section_id !== '' ? $section_id : 'sec_' . ( count( $layout['sections'] ) + 1 ), 'title' => '', 'hidden' => false, 'gap' => 16, 'padding' => 0, 'background' => 'transparent', 'radius' => 0, 'borderWidth' => 0, 'maxWidth' => 'inherit', 'rows' => array() ),
				is_array( $op['section'] ?? null ) ? $op['section'] : array()
			);
			$layout['sections'][] = $new_sec;
			return array( 'ok' => true, 'layout' => $layout );
		}
		if ( $action === 'reorder' ) {
			$order = $op['order'] ?? null;
			if ( ! is_array( $order ) || count( $order ) !== count( $layout['sections'] ) ) {
				return array( 'ok' => false, 'error' => 'reorder needs order[] with every section id.', 'hint' => array( 'sectionIds' => array_map( static function ( $s ) { return (string) ( $s['id'] ?? '' ); }, $layout['sections'] ) ) );
			}
			$by_id = array();
			foreach ( $layout['sections'] as $sec_item ) {
				$by_id[ (string) ( $sec_item['id'] ?? '' ) ] = $sec_item;
			}
			$next = array();
			foreach ( $order as $sid ) {
				$key = (string) $sid;
				if ( ! isset( $by_id[ $key ] ) ) {
					return array( 'ok' => false, 'error' => 'Unknown section id in reorder: ' . $key );
				}
				$next[] = $by_id[ $key ];
				unset( $by_id[ $key ] );
			}
			$layout['sections'] = $next;
			return array( 'ok' => true, 'layout' => $layout );
		}
		foreach ( $layout['sections'] as $si => $sec ) {
			if ( (string) ( $sec['id'] ?? '' ) !== $section_id ) {
				continue;
			}
			if ( $action === 'update' && is_array( $op['section'] ?? null ) ) {
				$layout['sections'][ $si ] = array_merge( $sec, $op['section'], array( 'id' => $section_id ) );
				return array( 'ok' => true, 'layout' => $layout );
			}
			if ( $action === 'delete' ) {
				array_splice( $layout['sections'], $si, 1 );
				return array( 'ok' => true, 'layout' => $layout );
			}
			if ( $action === 'add_row' ) {
				$row_id = trim( (string) ( $op['rowId'] ?? '' ) );
				$layout['sections'][ $si ]['rows'][] = array(
					'id'      => $row_id !== '' ? $row_id : 'row_' . ( count( $sec['rows'] ) + 1 ),
					'gap'     => isset( $op['gap'] ) ? (int) $op['gap'] : 16,
					'align'   => isset( $op['align'] ) ? (string) $op['align'] : 'stretch',
					'columns' => array(),
				);
				return array( 'ok' => true, 'layout' => $layout );
			}
		}
		return array( 'ok' => false, 'error' => 'Section not found or invalid action: ' . $action );
	}

	/**
	 * @param array<string,mixed> $layout
	 * @param array<string,mixed> $col
	 * @return array{ok:true,layout:array<string,mixed>}|array{ok:false,error:string}
	 */
	private static function insert_column( array $layout, array $col, string $section_id, string $row_id, ?int $index ): array {
		foreach ( $layout['sections'] as $si => $sec ) {
			if ( $section_id !== '' && (string) ( $sec['id'] ?? '' ) !== $section_id ) {
				continue;
			}
			foreach ( $sec['rows'] as $ri => $row ) {
				if ( $row_id !== '' && (string) ( $row['id'] ?? '' ) !== $row_id ) {
					continue;
				}
				$cols = $row['columns'];
				if ( null === $index || $index < 0 || $index >= count( $cols ) ) {
					$cols[] = $col;
				} else {
					array_splice( $cols, $index, 0, array( $col ) );
				}
				$layout['sections'][ $si ]['rows'][ $ri ]['columns'] = $cols;
				return array( 'ok' => true, 'layout' => $layout );
			}
		}
		return array( 'ok' => false, 'error' => 'Target section/row not found.' );
	}

	/**
	 * @param array<string,mixed> $layout
	 * @return string[]
	 */
	/**
	 * @param array<string,mixed> $doc
	 * @return array<string,mixed>
	 */
	private static function custom_of( array $doc ): array {
		return Neo_Pulse_App_Design_Surface_Custom_Widgets::group( $doc );
	}

	private static function collect_node_ids( array $layout ): array {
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
	 * @return array{ok:true,kind:'user'|'brand',doc:array<string,mixed>,userId?:int,brand?:array<string,mixed>,scope:string}|array{ok:false,status:int,error:string}
	 */
	private static function resolve_target( int $viewer_id, string $target, bool $write ): array {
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
	private static function persist_target( array $resolved, array $doc, int $actor_id, string $note ): void {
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
