<?php
/**
 * Shared widget surface catalog, resolver, and strict Elementor-style tree validator.
 * Reads design-surface-widgets.json (same source of truth as TypeScript).
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Design_Surface_Widgets {

	/** @var array<string,mixed>|null */
	private static $catalog = null;

	private const SECTION_BG_KEYWORDS   = array( 'transparent', 'surface', 'panel' );
	private const MAX_WIDTH_OPTIONS     = array( 'inherit', '5xl', '6xl', '7xl', 'full' );
	private const ROW_ALIGN_OPTIONS     = array( 'stretch', 'start', 'center' );
	private const ASPECT_RATIO_OPTIONS  = array( 'auto', '16/9', '4/3', '1/1' );
	private const SHADOW_OPTIONS        = array( 'inherit', 'none', 'subtle', 'soft', 'elevated' );
	private const DENSITY_OPTIONS       = array( 'inherit', 'compact', 'comfortable', 'spacious' );
	private const ACCENT_BAR_OPTIONS         = array( 'inherit', 'top', 'left', 'none' );
	private const TAB_INACTIVE_FILL_OPTIONS  = array( 'canvas', 'card' );
	private const TAB_LAYOUT_OPTIONS         = array( 'strip', 'cards' );
	private const HERO_STYLE_OPTIONS         = array( 'default', 'spotlight' );
	private const LIST_STYLE_OPTIONS         = array( 'cards', 'rows' );
	private const DOCK_SIDE_OPTIONS          = array( 'left', 'right', 'hidden' );
	private const PANE_ORDER_OPTIONS         = array( 'dock-first', 'main-first' );

	public static function catalog(): array {
		if ( is_array( self::$catalog ) ) {
			return self::$catalog;
		}
		$raw = file_get_contents( __DIR__ . '/design-surface-widgets.json' );
		if ( ! is_string( $raw ) ) {
			throw new RuntimeException( 'Design widgets catalog file is missing.' );
		}
		$parsed = json_decode( $raw, true );
		if ( ! is_array( $parsed ) || ! is_array( $parsed['surfaces'] ?? null ) || ! is_array( $parsed['widgets'] ?? null ) ) {
			throw new RuntimeException( 'Design widgets catalog file is invalid.' );
		}
		self::$catalog = $parsed;
		return self::$catalog;
	}

	public static function surface_ids(): array {
		return array_keys( self::catalog()['surfaces'] );
	}

	public static function surfaces_summary(): array {
		$out = array();
		foreach ( self::catalog()['surfaces'] as $id => $meta ) {
			$out[] = array(
				'surfaceId'   => $id,
				'label'       => (string) ( $meta['label'] ?? $id ),
				'route'       => (string) ( $meta['route'] ?? '/' ),
				'mode'        => (string) ( $meta['mode'] ?? 'canvas' ),
				'description' => (string) ( $meta['description'] ?? '' ),
			);
		}
		return $out;
	}

	public static function widgets_summary( string $surface_id = '', string $category = '', array $custom_widgets = array() ): array {
		$out = array();
		foreach ( self::catalog()['widgets'] as $id => $meta ) {
			if ( $category !== '' && (string) ( $meta['category'] ?? '' ) !== $category ) {
				continue;
			}
			$allowed = is_array( $meta['allowedSurfaces'] ?? null ) ? $meta['allowedSurfaces'] : array();
			if ( $surface_id !== '' && ! in_array( '*', $allowed, true ) && ! in_array( $surface_id, $allowed, true ) ) {
				continue;
			}
			$out[] = array_merge( array( 'widgetId' => $id ), $meta );
		}
		if ( $category === '' || $category === 'custom' ) {
			foreach ( $custom_widgets as $id => $meta ) {
				if ( ! is_string( $id ) || ! is_array( $meta ) ) {
					continue;
				}
				$allowed = is_array( $meta['allowedSurfaces'] ?? null ) ? $meta['allowedSurfaces'] : array();
				if ( $surface_id !== '' && ! in_array( '*', $allowed, true ) && ! in_array( $surface_id, $allowed, true ) ) {
					continue;
				}
				$out[] = array_merge( array( 'widgetId' => $id, 'isCustom' => true, 'category' => 'custom' ), $meta );
			}
		}
		return $out;
	}

	public static function widget_meta( string $widget_id, array $custom_widgets = array() ): ?array {
		$widgets = self::catalog()['widgets'];
		if ( isset( $widgets[ $widget_id ] ) && is_array( $widgets[ $widget_id ] ) ) {
			return $widgets[ $widget_id ];
		}
		if ( isset( $custom_widgets[ $widget_id ] ) && is_array( $custom_widgets[ $widget_id ] ) ) {
			$meta = $custom_widgets[ $widget_id ];
			return array(
				'label'           => (string) ( $meta['label'] ?? $widget_id ),
				'category'        => 'custom',
				'allowedSurfaces' => is_array( $meta['allowedSurfaces'] ?? null ) ? $meta['allowedSurfaces'] : array( '*' ),
				'defaultColSpan'  => (int) ( $meta['defaultColSpan'] ?? 12 ),
				'minColSpan'      => (int) ( $meta['minColSpan'] ?? 4 ),
				'maxColSpan'      => (int) ( $meta['maxColSpan'] ?? 12 ),
				'isCustom'        => true,
			);
		}
		return null;
	}

	public static function validate_core_props( string $widget_id, $props ): array {
		if ( ! is_array( $props ) ) {
			return self::fail( 'props for ' . $widget_id . ' must be an object.' );
		}
		$schema = self::catalog()['widgets'][ $widget_id ]['propsSchema'] ?? array();
		if ( ! is_array( $schema ) ) {
			return array( 'ok' => true );
		}
		foreach ( $props as $key => $value ) {
			if ( ! isset( $schema[ $key ] ) || ! is_array( $schema[ $key ] ) ) {
				return self::fail( 'Unknown prop ' . (string) $key . ' for ' . $widget_id . '.', array( 'validProps' => array_keys( $schema ) ) );
			}
			$rule = $schema[ $key ];
			if ( isset( $rule['enum'] ) && ( ! is_string( $value ) || ! in_array( $value, $rule['enum'], true ) ) ) {
				return self::fail( $widget_id . '.' . $key . ' must be one of: ' . implode( ', ', $rule['enum'] ) . '.' );
			}
			if ( ( $rule['type'] ?? '' ) === 'string' ) {
				$max = isset( $rule['maxLength'] ) ? (int) $rule['maxLength'] : 600;
				if ( ! is_string( $value ) || strlen( $value ) > $max ) {
					return self::fail( $widget_id . '.' . $key . ' must be a string up to ' . $max . ' chars.' );
				}
			}
			if ( ( $rule['type'] ?? '' ) === 'integer' ) {
				$min = isset( $rule['min'] ) ? (int) $rule['min'] : 0;
				$max = isset( $rule['max'] ) ? (int) $rule['max'] : 200;
				if ( ! is_int( $value ) || $value < $min || $value > $max ) {
					return self::fail( $widget_id . '.' . $key . ' must be an integer between ' . $min . ' and ' . $max . '.' );
				}
			}
		}
		return array( 'ok' => true );
	}

	/**
	 * @return array<string,mixed>|null
	 */
	public static function factory_surface( string $surface_id ): ?array {
		$surfaces = self::catalog()['surfaces'];
		if ( ! isset( $surfaces[ $surface_id ]['factory'] ) || ! is_array( $surfaces[ $surface_id ]['factory'] ) ) {
			return null;
		}
		return $surfaces[ $surface_id ]['factory'];
	}

	/**
	 * Resolves one surface layout from a user/brand design document (override or factory).
	 *
	 * @param array<string,mixed> $doc
	 * @return array<string,mixed>|null
	 */
	public static function resolve_surface( array $doc, string $surface_id ): ?array {
		$factory = self::factory_surface( $surface_id );
		if ( null === $factory ) {
			return null;
		}
		$stored = $doc['widgets'][ $surface_id ] ?? null;
		if ( ! is_array( $stored ) ) {
			return $factory;
		}
		return array_merge( $factory, $stored, array( 'surfaceId' => $surface_id ) );
	}

	/**
	 * Validates a widgets group patch (map of surfaceId => layout or null to clear override).
	 *
	 * @param mixed $section
	 * @return array{ok:true}|array{ok:false,error:string,hint?:array<string,mixed>}
	 */
	public static function validate_widgets_group( $section, array $custom_widgets = array() ): array {
		if ( null === $section ) {
			return array( 'ok' => true );
		}
		if ( ! is_array( $section ) ) {
			return self::fail( 'widgets must be an object keyed by surfaceId.' );
		}
		$valid_surfaces = self::surface_ids();
		foreach ( $section as $surface_id => $layout ) {
			if ( ! is_string( $surface_id ) || ! in_array( $surface_id, $valid_surfaces, true ) ) {
				return self::fail(
					'Unknown surfaceId: ' . (string) $surface_id,
					array( 'validSurfaceIds' => $valid_surfaces )
				);
			}
			if ( null === $layout ) {
				continue;
			}
			$check = self::validate_surface_layout( $surface_id, $layout, $custom_widgets );
			if ( ! $check['ok'] ) {
				return $check;
			}
		}
		return array( 'ok' => true );
	}

	/**
	 * Validates a full surface layout object. All or nothing with self-correcting error hints.
	 *
	 * @param mixed $layout
	 * @return array{ok:true}|array{ok:false,error:string,hint?:array<string,mixed>}
	 */
	public static function validate_surface_layout( string $surface_id, $layout, array $custom_widgets = array() ): array {
		$catalog = self::catalog();
		if ( ! isset( $catalog['surfaces'][ $surface_id ] ) ) {
			return self::fail(
				'Unknown surfaceId: ' . $surface_id,
				array( 'validSurfaceIds' => self::surface_ids() )
			);
		}
		if ( ! is_array( $layout ) ) {
			return self::fail( 'Surface layout must be an object.' );
		}
		$limits = $catalog['limits'];

		if ( isset( $layout['shell'] ) ) {
			$shell_err = self::validate_shell( $layout['shell'], $limits );
			if ( ! $shell_err['ok'] ) {
				return $shell_err;
			}
		}

		if ( isset( $layout['sections'] ) ) {
			if ( ! is_array( $layout['sections'] ) ) {
				return self::fail( 'sections must be an array.' );
			}
			if ( count( $layout['sections'] ) > (int) $limits['maxSections'] ) {
				return self::fail( 'Too many sections. Max is ' . (int) $limits['maxSections'] . '.' );
			}
			$seen_node_ids = array();
			foreach ( $layout['sections'] as $s_idx => $sec ) {
				$sec_err = self::validate_section( $surface_id, $sec, $s_idx, $limits, $seen_node_ids, $custom_widgets );
				if ( ! $sec_err['ok'] ) {
					return $sec_err;
				}
			}
		}
		return array( 'ok' => true );
	}

	/**
	 * @param mixed               $shell
	 * @param array<string,mixed> $limits
	 * @return array{ok:true}|array{ok:false,error:string,hint?:array<string,mixed>}
	 */
	private static function validate_shell( $shell, array $limits ): array {
		if ( ! is_array( $shell ) ) {
			return self::fail( 'shell must be an object.' );
		}
		if ( isset( $shell['dockWidth'] ) ) {
			$w = $shell['dockWidth'];
			$max = isset( $limits['dockWidthMax'] ) ? (int) $limits['dockWidthMax'] : 520;
			if ( ! is_int( $w ) || $w < (int) $limits['dockWidthMin'] || $w > $max ) {
				return self::fail( 'shell.dockWidth must be an integer between ' . (int) $limits['dockWidthMin'] . ' and ' . $max . '.' );
			}
		}
		if ( isset( $shell['dockSide'] ) && ( ! is_string( $shell['dockSide'] ) || ! in_array( $shell['dockSide'], self::DOCK_SIDE_OPTIONS, true ) ) ) {
			return self::fail( 'shell.dockSide must be left, right, or hidden.' );
		}
		if ( isset( $shell['paneOrder'] ) && ( ! is_string( $shell['paneOrder'] ) || ! in_array( $shell['paneOrder'], self::PANE_ORDER_OPTIONS, true ) ) ) {
			return self::fail( 'shell.paneOrder must be dock-first or main-first.' );
		}
		if ( isset( $shell['rightRailWidth'] ) && ( ! is_int( $shell['rightRailWidth'] ) || $shell['rightRailWidth'] < 0 || $shell['rightRailWidth'] > 120 ) ) {
			return self::fail( 'shell.rightRailWidth must be an integer between 0 and 120.' );
		}
		if ( isset( $shell['navLayout'] ) && ( ! is_string( $shell['navLayout'] ) || ! in_array( $shell['navLayout'], array( 'top', 'side' ), true ) ) ) {
			return self::fail( 'shell.navLayout must be top or side.' );
		}
		$valid_tabs = self::app_shell_tab_ids();
		if ( isset( $shell['homeTab'] ) ) {
			if ( ! is_string( $shell['homeTab'] ) || ! in_array( $shell['homeTab'], $valid_tabs, true ) ) {
				return self::fail( 'shell.homeTab must be a valid top-nav tab id.', array( 'validTabs' => $valid_tabs ) );
			}
		}
		if ( isset( $shell['navOrder'] ) ) {
			if ( ! is_array( $shell['navOrder'] ) ) {
				return self::fail( 'shell.navOrder must be an array of tab ids.' );
			}
			foreach ( $shell['navOrder'] as $tab_id ) {
				if ( ! is_string( $tab_id ) || ! in_array( $tab_id, $valid_tabs, true ) ) {
					return self::fail( 'Unknown tab id in shell.navOrder: ' . (string) $tab_id, array( 'validTabs' => $valid_tabs ) );
				}
			}
		}
		if ( isset( $shell['hiddenTabs'] ) ) {
			if ( ! is_array( $shell['hiddenTabs'] ) ) {
				return self::fail( 'shell.hiddenTabs must be an array of tab ids.' );
			}
			$hidden_set = array();
			foreach ( $shell['hiddenTabs'] as $tab_id ) {
				if ( ! is_string( $tab_id ) || ! in_array( $tab_id, $valid_tabs, true ) ) {
					return self::fail( 'Unknown tab id in shell.hiddenTabs: ' . (string) $tab_id, array( 'validTabs' => $valid_tabs ) );
				}
				$hidden_set[ $tab_id ] = true;
			}
			if ( count( $hidden_set ) >= count( $valid_tabs ) ) {
				return self::fail( 'Cannot hide every top-nav tab; at least one tab must remain visible.' );
			}
		}
		return array( 'ok' => true );
	}

	/**
	 * @return string[]
	 */
	private static function app_shell_tab_ids(): array {
		$factory = self::factory_surface( 'app.shell' );
		$order   = $factory['shell']['navOrder'] ?? array();
		return is_array( $order ) ? array_values( array_filter( $order, 'is_string' ) ) : array();
	}

	/**
	 * @param mixed                $sec
	 * @param array<string,mixed>  $limits
	 * @param array<string,bool>   $seen_node_ids
	 * @return array{ok:true}|array{ok:false,error:string,hint?:array<string,mixed>}
	 */
	private static function validate_section( string $surface_id, $sec, int $s_idx, array $limits, array &$seen_node_ids, array $custom_widgets ): array {
		if ( ! is_array( $sec ) || ! is_string( $sec['id'] ?? null ) || trim( $sec['id'] ) === '' ) {
			return self::fail( 'Section at index ' . $s_idx . ' must be an object with a non-empty string id.' );
		}
		if ( isset( $sec['gap'] ) && ( ! is_int( $sec['gap'] ) || $sec['gap'] < 0 || $sec['gap'] > (int) $limits['gapMax'] ) ) {
			return self::fail( 'Section gap must be 0..' . (int) $limits['gapMax'] . 'px.' );
		}
		if ( isset( $sec['padding'] ) && ( ! is_int( $sec['padding'] ) || $sec['padding'] < 0 || $sec['padding'] > (int) $limits['paddingMax'] ) ) {
			return self::fail( 'Section padding must be 0..' . (int) $limits['paddingMax'] . 'px.' );
		}
		if ( isset( $sec['radius'] ) && ( ! is_int( $sec['radius'] ) || $sec['radius'] < 0 || $sec['radius'] > (int) $limits['radiusMax'] ) ) {
			return self::fail( 'Section radius must be 0..' . (int) $limits['radiusMax'] . 'px.' );
		}
		if ( isset( $sec['borderWidth'] ) && ( ! is_int( $sec['borderWidth'] ) || $sec['borderWidth'] < 0 || $sec['borderWidth'] > (int) $limits['borderWidthMax'] ) ) {
			return self::fail( 'Section borderWidth must be 0..' . (int) $limits['borderWidthMax'] . 'px.' );
		}
		if ( isset( $sec['maxWidth'] ) && ( ! is_string( $sec['maxWidth'] ) || ! in_array( $sec['maxWidth'], self::MAX_WIDTH_OPTIONS, true ) ) ) {
			return self::fail( 'Section maxWidth must be one of: ' . implode( ', ', self::MAX_WIDTH_OPTIONS ) . '.' );
		}
		if ( isset( $sec['background'] ) ) {
			$bg = $sec['background'];
			if ( ! is_string( $bg ) || ( ! in_array( $bg, self::SECTION_BG_KEYWORDS, true ) && ! Neo_Pulse_App_Design_Surface_Catalog::is_color( $bg ) ) ) {
				return self::fail( 'Section background must be transparent, surface, panel, or a valid color.' );
			}
		}
		$rows = $sec['rows'] ?? array();
		if ( ! is_array( $rows ) ) {
			return self::fail( 'Section rows must be an array.' );
		}
		if ( count( $rows ) > (int) $limits['maxRowsPerSection'] ) {
			return self::fail( 'Too many rows in section ' . $sec['id'] . '.' );
		}
		foreach ( $rows as $r_idx => $row ) {
			$row_err = self::validate_row( $surface_id, $row, $r_idx, $limits, $seen_node_ids, $custom_widgets );
			if ( ! $row_err['ok'] ) {
				return $row_err;
			}
		}
		return array( 'ok' => true );
	}

	/**
	 * @param mixed               $row
	 * @param array<string,mixed> $limits
	 * @param array<string,bool>  $seen_node_ids
	 * @return array{ok:true}|array{ok:false,error:string,hint?:array<string,mixed>}
	 */
	private static function validate_row( string $surface_id, $row, int $r_idx, array $limits, array &$seen_node_ids, array $custom_widgets ): array {
		if ( ! is_array( $row ) || ! is_string( $row['id'] ?? null ) || trim( $row['id'] ) === '' ) {
			return self::fail( 'Row at index ' . $r_idx . ' must have a non-empty string id.' );
		}
		if ( isset( $row['align'] ) && ( ! is_string( $row['align'] ) || ! in_array( $row['align'], self::ROW_ALIGN_OPTIONS, true ) ) ) {
			return self::fail( 'Row align must be stretch, start, or center.' );
		}
		$cols = $row['columns'] ?? array();
		if ( ! is_array( $cols ) ) {
			return self::fail( 'Row columns must be an array.' );
		}
		$grid_cols = (int) $limits['gridColumns'];
		$span_sum  = 0;
		$widgets   = self::catalog()['widgets'];

		foreach ( $cols as $c_idx => $col ) {
			if ( ! is_array( $col ) || ! is_string( $col['id'] ?? null ) || trim( $col['id'] ) === '' ) {
				return self::fail( 'Widget slot at index ' . $c_idx . ' in row ' . $row['id'] . ' must have a non-empty string id.' );
			}
			$node_id = $col['id'];
			if ( isset( $seen_node_ids[ $node_id ] ) ) {
				return self::fail( 'Duplicate widget node id on surface: ' . $node_id );
			}
			$seen_node_ids[ $node_id ] = true;

			$widget_id = $col['widgetId'] ?? '';
			$meta = self::widget_meta( (string) $widget_id, $custom_widgets );
			if ( null === $meta ) {
				return self::fail(
					'Unknown widgetId: ' . (string) $widget_id,
					array( 'availableWidgetIds' => array_merge( array_keys( $widgets ), array_keys( $custom_widgets ) ) )
				);
			}
			$allowed = is_array( $meta['allowedSurfaces'] ?? null ) ? $meta['allowedSurfaces'] : array();
			if ( ! in_array( '*', $allowed, true ) && ! in_array( $surface_id, $allowed, true ) ) {
				return self::fail(
					'Widget ' . $widget_id . ' is not allowed on surface ' . $surface_id . '.',
					array( 'allowedSurfaces' => $allowed )
				);
			}
			if ( str_starts_with( (string) $widget_id, 'core.' ) && isset( $col['props'] ) ) {
				$props_err = self::validate_core_props( (string) $widget_id, $col['props'] );
				if ( ! $props_err['ok'] ) {
					return $props_err;
				}
			}
			$span = $col['colSpan'] ?? (int) ( $meta['defaultColSpan'] ?? 12 );
			$min  = (int) ( $meta['minColSpan'] ?? 1 );
			$max  = (int) ( $meta['maxColSpan'] ?? $grid_cols );
			if ( ! is_int( $span ) || $span < $min || $span > $max ) {
				return self::fail(
					'colSpan for ' . $widget_id . ' must be an integer between ' . $min . ' and ' . $max . '.',
					array( 'minColSpan' => $min, 'maxColSpan' => $max )
				);
			}
			if ( empty( $col['hidden'] ) ) {
				$span_sum += $span;
				if ( $span_sum > $grid_cols ) {
					return self::fail(
						'Row ' . $row['id'] . ' exceeds ' . $grid_cols . ' columns (sum is ' . $span_sum . ').',
						array( 'rowId' => $row['id'], 'rowSpanUsed' => $span_sum - $span, 'maxSpanRemaining' => max( 0, $grid_cols - ( $span_sum - $span ) ) )
					);
				}
			}
			if ( isset( $col['style'] ) ) {
				$style_err = self::validate_widget_style( $col['style'], $limits );
				if ( ! $style_err['ok'] ) {
					return $style_err;
				}
			}
		}
		return array( 'ok' => true );
	}

	public static function validate_widget_style( $style, array $limits ): array {
		if ( ! is_array( $style ) ) {
			return self::fail( 'Widget style must be an object.' );
		}
		$int_bounds = array(
			'minHeight'    => array( 0, (int) $limits['minHeightMax'] ),
			'maxHeight'    => array( 0, (int) $limits['maxHeightMax'] ),
			'radius'       => array( 0, (int) $limits['radiusMax'] ),
			'padding'      => array( 0, (int) $limits['paddingMax'] ),
			'borderWidth'  => array( 0, (int) $limits['borderWidthMax'] ),
			'rowHeight'    => array( (int) $limits['rowHeightMin'], (int) $limits['rowHeightMax'] ),
			'visibleRows'  => array( (int) $limits['visibleRowsMin'], (int) $limits['visibleRowsMax'] ),
			'tileHeight'   => array( (int) $limits['tileHeightMin'], (int) $limits['tileHeightMax'] ),
			'tabPaddingX'  => array(
				(int) ( $limits['tabPaddingXMin'] ?? 0 ),
				(int) ( $limits['tabPaddingXMax'] ?? $limits['paddingMax'] ),
			),
		);
		$enum_bounds = array(
			'aspectRatio'     => self::ASPECT_RATIO_OPTIONS,
			'shadow'          => self::SHADOW_OPTIONS,
			'density'         => self::DENSITY_OPTIONS,
			'accentBar'       => self::ACCENT_BAR_OPTIONS,
			'tabInactiveFill' => self::TAB_INACTIVE_FILL_OPTIONS,
			'tabLayout'       => self::TAB_LAYOUT_OPTIONS,
			'heroStyle'       => self::HERO_STYLE_OPTIONS,
			'listStyle'       => self::LIST_STYLE_OPTIONS,
		);
		$color_keys = array( 'bg', 'borderColor', 'accentColor' );
		foreach ( $style as $key => $val ) {
			if ( isset( $int_bounds[ $key ] ) ) {
				if ( ! is_int( $val ) || $val < $int_bounds[ $key ][0] || $val > $int_bounds[ $key ][1] ) {
					return self::fail( 'style.' . $key . ' must be an integer between ' . $int_bounds[ $key ][0] . ' and ' . $int_bounds[ $key ][1] . '.' );
				}
			} elseif ( isset( $enum_bounds[ $key ] ) ) {
				if ( ! is_string( $val ) || ! in_array( $val, $enum_bounds[ $key ], true ) ) {
					return self::fail( 'style.' . $key . ' must be one of: ' . implode( ', ', $enum_bounds[ $key ] ) . '.' );
				}
			} elseif ( in_array( $key, $color_keys, true ) ) {
				if ( ! is_string( $val ) || ( 'inherit' !== $val && ! Neo_Pulse_App_Design_Surface_Catalog::is_color( $val ) ) ) {
					return self::fail( 'style.' . $key . ' must be inherit or a valid color.' );
				}
			} elseif ( 'titleOverride' === $key ) {
				if ( ! is_string( $val ) || strlen( $val ) > (int) $limits['titleOverrideMax'] ) {
					return self::fail( 'style.titleOverride must be a string up to ' . (int) $limits['titleOverrideMax'] . ' chars.' );
				}
			} elseif ( 'hideHeader' === $key || 'fill' === $key ) {
				if ( ! is_bool( $val ) ) {
					return self::fail( 'style.' . $key . ' must be true or false.' );
				}
			} else {
				return self::fail( 'Unknown widget style key: ' . (string) $key );
			}
		}
		return array( 'ok' => true );
	}

	private static function fail( string $message, array $hint = array() ): array {
		$out = array( 'ok' => false, 'error' => $message );
		if ( $hint !== array() ) {
			$out['hint'] = $hint;
		}
		return $out;
	}
}
