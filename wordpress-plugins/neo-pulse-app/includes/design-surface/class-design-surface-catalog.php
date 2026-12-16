<?php
/**
 * Design surface catalog: control ids, factory documents, and all-or-nothing patch validation.
 * Mirrors src/lib/design-surface/design-surface-catalog.ts (kept in sync by a vitest test).
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

require_once __DIR__ . '/class-design-surface-widgets.php';
require_once __DIR__ . '/class-design-surface-custom-widgets.php';
require_once __DIR__ . '/class-design-surface-custom-widget-ops.php';

class Neo_Pulse_App_Design_Surface_Catalog {

	public const GROUPS = array( 'color', 'brand', 'shape', 'type', 'layout', 'charts', 'visibility', 'widgets', 'customWidgets' );

	public const COLOR_KEYS = array(
		'topBarBg',
		'topBarInk',
		'primaryInk',
		'accentPrimary',
		'accentSecondary',
		'canvasBg',
		'cardBg',
		'border',
		'gridline',
		'tableStripe',
		'tableHeaderPill',
		'mutedText',
		'dashedSeries',
		'positive',
		'negative',
		'cardHoverBg',
		'badgeBg',
		'badgeInk',
		'chartTooltipBg',
		'sectionBarColor',
		'appChromeBg',
		'appSurfaceBg',
		'appPanelBg',
		'appPanelHoverBg',
		'appAccent',
		'appDataAccent',
		'appWarning',
		'appDanger',
		'statusImproving',
		'statusWarming',
		'statusNeutral',
		'statusDeclining',
		'fieldBg',
		'sectionNews',
		'sectionHighlights',
		'sectionImmediate',
	);

	public const TAB_KEYS = array( 'ai', 'seo', 'local-grid', 'ranked', 'ppc', 'spend', 'tasks', 'archive' );

	public const SECTION_VISIBILITY_KEYS = array(
		'showDateMeta',
		'showClientLogo',
		'showKpiDeltas',
		'showSectionBadges',
		'showFooter',
	);

	public const KPI_ACCENT_BAR_KEYS        = array( 'top', 'left', 'none' );
	public const SHADOW_KEYS                = array( 'none', 'subtle', 'soft', 'elevated' );
	public const WEIGHT_KEYS                = array( 600, 700, 800 );
	public const LABEL_CASE_KEYS            = array( 'uppercase', 'capitalize', 'normal' );
	public const LETTER_SPACING_KEYS        = array( 'tight', 'normal', 'wide' );
	public const KPI_SCALE_KEYS             = array( 'compact', 'default', 'large' );
	public const MAX_WIDTH_KEYS             = array( '5xl', '6xl', '7xl', 'full' );
	public const DENSITY_KEYS               = array( 'compact', 'comfortable', 'spacious' );
	public const HEADER_STYLE_KEYS          = array( 'solid', 'bordered', 'minimal' );
	public const SECTION_HEADING_STYLE_KEYS = array( 'bar', 'underline', 'plain' );
	public const TABLE_STYLE_KEYS           = array( 'striped', 'bordered', 'minimal' );
	public const CHART_GRID_STYLE_KEYS      = array( 'both', 'horizontal', 'none' );
	public const CHART_GRID_DASH_KEYS       = array( 'solid', 'dashed', 'dotted' );
	public const SHARE_LINK_DESIGN_KEYS     = array( 'creator', 'brand' );
	public const CLIENT_LOGO_PREFER_KEYS    = array( 'logo', 'icon' );
	public const KPI_ACCENT_LENGTH_KEYS     = array( 'full', 'stub' );
	public const PPC_KPI_ACCENTS_KEYS       = array( 'fixed', 'design' );
	public const CARD_GAP_MIN               = 8;
	public const CARD_GAP_MAX               = 32;
	public const CARD_PADDING_MIN           = 8;
	public const CARD_PADDING_MAX           = 32;
	public const PANEL_PADDING_MIN          = 8;
	public const PANEL_PADDING_MAX          = 40;

	public const RADIUS_MIN = 0;
	public const RADIUS_MAX = 24;
	public const BORDER_WIDTH_MIN      = 0;
	public const BORDER_WIDTH_MAX      = 3;
	public const KPI_ACCENT_WIDTH_MIN  = 0;
	public const KPI_ACCENT_WIDTH_MAX  = 6;
	public const CHART_STROKE_MIN      = 1;
	public const CHART_STROKE_MAX      = 4;
	public const CHART_BAR_RADIUS_MIN  = 0;
	public const CHART_BAR_RADIUS_MAX  = 12;
	public const CHART_PALETTE_MIN     = 4;
	public const CHART_PALETTE_MAX     = 10;

	private const HEX_PATTERN  = '/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/';
	private const RGBA_PATTERN = '/^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(,\s*(0|1|0?\.\d+)\s*)?\)$/';

	/**
	 * @return array<string,mixed>
	 */
	public static function factory_user(): array {
		return self::factory_set( 'user' );
	}

	/**
	 * @return array<string,mixed>
	 */
	public static function factory_agency(): array {
		return self::factory_set( 'agency' );
	}

	/**
	 * @return array<string,mixed>
	 */
	private static function factory_set( string $key ): array {
		$raw = file_get_contents( __DIR__ . '/design-surface-factory.json' );
		if ( ! is_string( $raw ) ) {
			throw new RuntimeException( 'Design factory file is missing.' );
		}
		$all = json_decode( $raw, true );
		if ( ! is_array( $all ) || ! isset( $all[ $key ] ) || ! is_array( $all[ $key ] ) ) {
			throw new RuntimeException( 'Design factory file is invalid.' );
		}
		return $all[ $key ];
	}

	/**
	 * Full machine-readable catalog for list_design_controls (MCP and REST).
	 *
	 * @return array<string,mixed>
	 */
	public static function controls_schema(): array {
		return array(
			'ok'         => true,
			'groups'     => self::GROUPS,
			'color'      => self::COLOR_KEYS,
			'brand'      => array(
				'name'            => array( 'type' => 'string', 'maxLength' => 80, 'note' => 'Empty string inherits default.' ),
				'accentPrefix'    => array( 'type' => 'string', 'maxLength' => 24 ),
				'logoUrl'         => array( 'type' => 'string', 'maxLength' => 500, 'note' => 'https:// URL or empty string.' ),
				'footerText'      => array( 'type' => 'string', 'maxLength' => 120 ),
				'shareLinkDesign' => array( 'enum' => self::SHARE_LINK_DESIGN_KEYS, 'default' => 'creator', 'note' => 'On the client brand. creator keeps the login that issued the share link. brand skips that lookup and uses the client brand design.' ),
				'clientLogoPrefer' => array( 'enum' => self::CLIENT_LOGO_PREFER_KEYS, 'default' => 'logo', 'note' => 'logo keeps the saved wordmark on the client report. icon shows the site square icon (clientIconUrl) and falls back to the wordmark when none is saved. Unset is logo. A manual or uploaded logo still wins.' ),
			),
			'shape'      => array(
				'radius'          => array( 'min' => self::RADIUS_MIN, 'max' => self::RADIUS_MAX, 'unit' => 'px' ),
				'controlRadius'   => array( 'min' => self::RADIUS_MIN, 'max' => self::RADIUS_MAX, 'unit' => 'px' ),
				'borderWidth'     => array( 'min' => self::BORDER_WIDTH_MIN, 'max' => self::BORDER_WIDTH_MAX, 'unit' => 'px' ),
				'kpiAccentBar'    => self::KPI_ACCENT_BAR_KEYS,
				'kpiAccentWidth'  => array( 'min' => self::KPI_ACCENT_WIDTH_MIN, 'max' => self::KPI_ACCENT_WIDTH_MAX, 'unit' => 'px' ),
				'kpiAccentLength' => array( 'enum' => self::KPI_ACCENT_LENGTH_KEYS, 'default' => 'full', 'note' => 'stub is a 32px bar, kpiAccentWidth thick, rounded ends, starting at the card inner padding.' ),
				'shadow'          => self::SHADOW_KEYS,
			),
			'type'       => array(
				'fontFamily'        => array( 'type' => 'google-font-family', 'note' => 'Any family from list_google_fonts (Google Fonts or Segoe UI).' ),
				'headingFontFamily' => array( 'type' => 'google-font-family', 'note' => '"inherit" or any family from list_google_fonts.' ),
				'kpiWeight'         => self::WEIGHT_KEYS,
				'headingWeight'     => self::WEIGHT_KEYS,
				'labelCase'         => self::LABEL_CASE_KEYS,
				'letterSpacing'     => self::LETTER_SPACING_KEYS,
				'kpiScale'          => self::KPI_SCALE_KEYS,
			),
			'layout'     => array(
				'maxWidth'            => self::MAX_WIDTH_KEYS,
				'density'             => self::DENSITY_KEYS,
				'headerStyle'         => self::HEADER_STYLE_KEYS,
				'sectionHeadingStyle' => self::SECTION_HEADING_STYLE_KEYS,
				'tableStyle'          => self::TABLE_STYLE_KEYS,
				'cardGap'             => array( 'min' => self::CARD_GAP_MIN, 'max' => self::CARD_GAP_MAX, 'unit' => 'px', 'default' => 12, 'note' => 'KPI card grid gap. Unset keeps today\'s gap-3. Density does not change this.' ),
				'cardPadding'         => array( 'min' => self::CARD_PADDING_MIN, 'max' => self::CARD_PADDING_MAX, 'unit' => 'px', 'default' => 14, 'note' => 'Padding inside KPI cards. Unset keeps today\'s p-3.5.' ),
				'panelPadding'        => array( 'min' => self::PANEL_PADDING_MIN, 'max' => self::PANEL_PADDING_MAX, 'unit' => 'px', 'default' => 14, 'note' => 'Padding inside report panels (tables, charts, brand list). Unset keeps today\'s padding.' ),
			),
			'charts'     => array(
				'palette'       => array( 'type' => 'color[]', 'minItems' => self::CHART_PALETTE_MIN, 'maxItems' => self::CHART_PALETTE_MAX ),
				'strokeWidth'   => array( 'min' => self::CHART_STROKE_MIN, 'max' => self::CHART_STROKE_MAX, 'unit' => 'px' ),
				'barRadius'     => array( 'min' => self::CHART_BAR_RADIUS_MIN, 'max' => self::CHART_BAR_RADIUS_MAX, 'unit' => 'px' ),
				'gridStyle'     => self::CHART_GRID_STYLE_KEYS,
				'gridDash'      => self::CHART_GRID_DASH_KEYS,
				'fillOpacity'   => array( 'min' => 0, 'max' => 1 ),
				'showDots'      => array( 'type' => 'boolean' ),
				'ppcKpiAccents' => array( 'enum' => self::PPC_KPI_ACCENTS_KEYS, 'default' => 'fixed', 'note' => 'design maps green to accentPrimary, olive to accentSecondary, sky to sectionNews, amber to sectionImmediate.' ),
			),
			'visibility' => array(
				'tabs'     => self::TAB_KEYS,
				'sections' => self::SECTION_VISIBILITY_KEYS,
			),
			'rules'      => array(
				'Patches are all or nothing: one bad key or value rejects the whole patch.',
				'Colours: #rgb, #rrggbb, or rgb()/rgba() with plain numbers.',
				'At least one report tab in visibility must stay true.',
				'Fonts: use a family name from list_google_fonts. Old keys such as poppins are converted on read.',
				'brand.logoUrl must be an https:// URL or empty string.',
				'reset_* and restore_* and delete_* tools require confirm: true.',
				'customWidgets keys must match custom.<slug> and are stored on the same user or brand document.',
			),
		);
	}

	/**
	 * Applies a partial patch on top of a full document. All or nothing.
	 *
	 * @param array<string,mixed> $current Full document.
	 * @param mixed               $patch   Partial document from the caller.
	 * @return array{ok:bool,doc?:array<string,mixed>,error?:string}
	 */
	public static function apply_patch( array $current, $patch ): array {
		if ( ! is_array( $patch ) || array() === $patch ) {
			return array( 'ok' => false, 'error' => 'Patch must be a non-empty object.' );
		}
		foreach ( array_keys( $patch ) as $key ) {
			if ( ! in_array( $key, self::GROUPS, true ) ) {
				return array( 'ok' => false, 'error' => 'Unknown design group: ' . (string) $key );
			}
		}

		$err = self::validate_color_patch( $patch['color'] ?? null );
		if ( null === $err ) {
			$err = self::validate_brand_patch( $patch['brand'] ?? null );
		}
		if ( null === $err ) {
			$err = self::validate_shape_patch( $patch['shape'] ?? null );
		}
		if ( null === $err ) {
			$err = self::validate_type_patch( $patch['type'] ?? null );
		}
		if ( null === $err ) {
			$err = self::validate_layout_patch( $patch['layout'] ?? null );
		}
		if ( null === $err ) {
			$err = self::validate_charts_patch( $patch['charts'] ?? null );
		}
		if ( null === $err ) {
			$err = self::validate_visibility_patch( $patch['visibility'] ?? null );
		}
		if ( null === $err && array_key_exists( 'customWidgets', $patch ) ) {
			$c_res = Neo_Pulse_App_Design_Surface_Custom_Widgets::validate_group( $patch['customWidgets'] );
			if ( ! $c_res['ok'] ) {
				$err = (string) $c_res['error'];
			}
		}
		if ( null === $err && array_key_exists( 'widgets', $patch ) ) {
			$merged_custom = is_array( $current['customWidgets'] ?? null ) ? $current['customWidgets'] : array();
			if ( is_array( $patch['customWidgets'] ?? null ) ) {
				$merged_custom = array_merge( $merged_custom, $patch['customWidgets'] );
			}
			$w_res = Neo_Pulse_App_Design_Surface_Widgets::validate_widgets_group( $patch['widgets'], $merged_custom );
			if ( ! $w_res['ok'] ) {
				$err = (string) $w_res['error'];
			}
		}
		if ( null !== $err ) {
			return array( 'ok' => false, 'error' => $err );
		}

		$doc = self::complete_stored_document( $current );
		foreach ( self::GROUPS as $group ) {
			if ( isset( $patch[ $group ] ) && is_array( $patch[ $group ] ) ) {
				$doc[ $group ] = array_merge( $doc[ $group ], $patch[ $group ] );
			}
		}

		$any_tab = false;
		foreach ( self::TAB_KEYS as $tab ) {
			if ( ! empty( $doc['visibility'][ $tab ] ) ) {
				$any_tab = true;
				break;
			}
		}
		if ( ! $any_tab ) {
			return array( 'ok' => false, 'error' => 'At least one report tab must stay visible.' );
		}
		return array( 'ok' => true, 'doc' => $doc );
	}

	/**
	 * @param mixed $doc Stored document.
	 */
	public static function is_valid_document( $doc ): bool {
		if ( ! is_array( $doc ) ) {
			return false;
		}
		$factory = self::factory_user();
		foreach ( self::GROUPS as $group ) {
			if ( ! isset( $doc[ $group ] ) || ! is_array( $doc[ $group ] ) ) {
				return false;
			}
			if ( array_diff_key( $factory[ $group ], $doc[ $group ] ) !== array() ) {
				return false;
			}
		}
		if ( ! Neo_Pulse_App_Design_Surface_Fonts::is_known( $doc['type']['fontFamily'] ) ) {
			return false;
		}
		return true;
	}

	/**
	 * Hydrates older saved rows with any newly added groups or keys from the factory.
	 *
	 * @param mixed $doc
	 * @return mixed
	 */
	public static function complete_stored_document( $doc ) {
		if ( ! is_array( $doc ) ) {
			return $doc;
		}
		$factory = self::factory_user();
		foreach ( self::GROUPS as $group ) {
			if ( ! isset( $doc[ $group ] ) || ! is_array( $doc[ $group ] ) ) {
				$doc[ $group ] = $factory[ $group ];
				continue;
			}
			foreach ( $factory[ $group ] as $key => $default_value ) {
				if ( ! array_key_exists( $key, $doc[ $group ] ) ) {
					$doc[ $group ][ $key ] = $default_value;
				}
			}
		}
		foreach ( array( 'fontFamily', 'headingFontFamily' ) as $key ) {
			if ( is_string( $doc['type'][ $key ] ?? null ) ) {
				$doc['type'][ $key ] = Neo_Pulse_App_Design_Surface_Fonts::normalize( $doc['type'][ $key ] );
			}
		}
		return $doc;
	}

	/**
	 * @param mixed $section
	 */
	private static function validate_color_patch( $section ): ?string {
		if ( null === $section ) {
			return null;
		}
		if ( ! is_array( $section ) ) {
			return 'color must be an object.';
		}
		foreach ( $section as $key => $value ) {
			if ( ! in_array( $key, self::COLOR_KEYS, true ) ) {
				return 'Unknown color control: ' . (string) $key;
			}
			if ( ! is_string( $value ) || ! self::is_color( $value ) ) {
				return 'Invalid color for ' . $key . '. Use #rgb, #rrggbb, or rgb()/rgba().';
			}
		}
		return null;
	}

	/**
	 * @param mixed $section
	 */
	private static function validate_brand_patch( $section ): ?string {
		if ( null === $section ) {
			return null;
		}
		if ( ! is_array( $section ) ) {
			return 'brand must be an object.';
		}
		$limits = array( 'name' => 80, 'accentPrefix' => 24, 'logoUrl' => 500, 'footerText' => 120 );
		foreach ( $section as $key => $value ) {
			if ( 'shareLinkDesign' === $key ) {
				if ( ! is_string( $value ) || ! in_array( $value, self::SHARE_LINK_DESIGN_KEYS, true ) ) {
					return 'brand.shareLinkDesign must be creator or brand.';
				}
				continue;
			}
			if ( 'clientLogoPrefer' === $key ) {
				if ( ! is_string( $value ) || ! in_array( $value, self::CLIENT_LOGO_PREFER_KEYS, true ) ) {
					return 'brand.clientLogoPrefer must be logo or icon.';
				}
				continue;
			}
			if ( ! array_key_exists( $key, $limits ) ) {
				return 'Unknown brand control: ' . (string) $key;
			}
			if ( ! is_string( $value ) || strlen( $value ) > $limits[ $key ] ) {
				return 'brand.' . $key . ' must be a string up to ' . $limits[ $key ] . ' characters.';
			}
			if ( 'logoUrl' === $key && '' !== $value && 1 !== preg_match( '/^https:\/\/[^\s]+$/i', $value ) ) {
				return 'brand.logoUrl must be an https:// URL or empty string.';
			}
		}
		return null;
	}

	/**
	 * @param mixed $section
	 */
	private static function validate_shape_patch( $section ): ?string {
		if ( null === $section ) {
			return null;
		}
		if ( ! is_array( $section ) ) {
			return 'shape must be an object.';
		}
		foreach ( $section as $key => $value ) {
			if ( 'radius' === $key || 'controlRadius' === $key ) {
				if ( ! is_int( $value ) || $value < self::RADIUS_MIN || $value > self::RADIUS_MAX ) {
					return 'shape.' . $key . ' must be a whole number from ' . self::RADIUS_MIN . ' to ' . self::RADIUS_MAX . '.';
				}
			} elseif ( 'borderWidth' === $key ) {
				if ( ! is_int( $value ) || $value < self::BORDER_WIDTH_MIN || $value > self::BORDER_WIDTH_MAX ) {
					return 'shape.borderWidth must be a whole number from ' . self::BORDER_WIDTH_MIN . ' to ' . self::BORDER_WIDTH_MAX . '.';
				}
			} elseif ( 'kpiAccentWidth' === $key ) {
				if ( ! is_int( $value ) || $value < self::KPI_ACCENT_WIDTH_MIN || $value > self::KPI_ACCENT_WIDTH_MAX ) {
					return 'shape.kpiAccentWidth must be a whole number from ' . self::KPI_ACCENT_WIDTH_MIN . ' to ' . self::KPI_ACCENT_WIDTH_MAX . '.';
				}
			} elseif ( 'kpiAccentBar' === $key ) {
				if ( ! is_string( $value ) || ! in_array( $value, self::KPI_ACCENT_BAR_KEYS, true ) ) {
					return 'shape.kpiAccentBar must be top, left, or none.';
				}
			} elseif ( 'kpiAccentLength' === $key ) {
				if ( ! is_string( $value ) || ! in_array( $value, self::KPI_ACCENT_LENGTH_KEYS, true ) ) {
					return 'shape.kpiAccentLength must be full or stub.';
				}
			} elseif ( 'shadow' === $key ) {
				if ( ! is_string( $value ) || ! in_array( $value, self::SHADOW_KEYS, true ) ) {
					return 'shape.shadow must be none, subtle, soft, or elevated.';
				}
			} else {
				return 'Unknown shape control: ' . (string) $key;
			}
		}
		return null;
	}

	/**
	 * @param mixed $section
	 */
	private static function validate_type_patch( $section ): ?string {
		if ( null === $section ) {
			return null;
		}
		if ( ! is_array( $section ) ) {
			return 'type must be an object.';
		}
		foreach ( $section as $key => $value ) {
			if ( 'fontFamily' === $key ) {
				if ( ! Neo_Pulse_App_Design_Surface_Fonts::is_known( $value ) ) {
					return 'type.fontFamily must be a family name from list_google_fonts.';
				}
			} elseif ( 'headingFontFamily' === $key ) {
				if ( 'inherit' !== $value && ! Neo_Pulse_App_Design_Surface_Fonts::is_known( $value ) ) {
					return 'type.headingFontFamily must be inherit or a family name from list_google_fonts.';
				}
			} elseif ( 'kpiWeight' === $key || 'headingWeight' === $key ) {
				if ( ! is_int( $value ) || ! in_array( $value, self::WEIGHT_KEYS, true ) ) {
					return 'type.' . $key . ' must be 600, 700, or 800.';
				}
			} elseif ( 'labelCase' === $key ) {
				if ( ! is_string( $value ) || ! in_array( $value, self::LABEL_CASE_KEYS, true ) ) {
					return 'type.labelCase must be uppercase, capitalize, or normal.';
				}
			} elseif ( 'letterSpacing' === $key ) {
				if ( ! is_string( $value ) || ! in_array( $value, self::LETTER_SPACING_KEYS, true ) ) {
					return 'type.letterSpacing must be tight, normal, or wide.';
				}
			} elseif ( 'kpiScale' === $key ) {
				if ( ! is_string( $value ) || ! in_array( $value, self::KPI_SCALE_KEYS, true ) ) {
					return 'type.kpiScale must be compact, default, or large.';
				}
			} else {
				return 'Unknown type control: ' . (string) $key;
			}
		}
		return null;
	}

	/**
	 * @param mixed $section
	 */
	private static function validate_layout_patch( $section ): ?string {
		if ( null === $section ) {
			return null;
		}
		if ( ! is_array( $section ) ) {
			return 'layout must be an object.';
		}
		$enums = array(
			'maxWidth'            => self::MAX_WIDTH_KEYS,
			'density'             => self::DENSITY_KEYS,
			'headerStyle'         => self::HEADER_STYLE_KEYS,
			'sectionHeadingStyle' => self::SECTION_HEADING_STYLE_KEYS,
			'tableStyle'          => self::TABLE_STYLE_KEYS,
		);
		$pixels = array(
			'cardGap'      => array( self::CARD_GAP_MIN, self::CARD_GAP_MAX ),
			'cardPadding'  => array( self::CARD_PADDING_MIN, self::CARD_PADDING_MAX ),
			'panelPadding' => array( self::PANEL_PADDING_MIN, self::PANEL_PADDING_MAX ),
		);
		foreach ( $section as $key => $value ) {
			if ( isset( $pixels[ $key ] ) ) {
				if ( ! is_int( $value ) || $value < $pixels[ $key ][0] || $value > $pixels[ $key ][1] ) {
					return 'layout.' . $key . ' must be a whole number from ' . $pixels[ $key ][0] . ' to ' . $pixels[ $key ][1] . '.';
				}
				continue;
			}
			if ( ! array_key_exists( $key, $enums ) ) {
				return 'Unknown layout control: ' . (string) $key;
			}
			if ( ! is_string( $value ) || ! in_array( $value, $enums[ $key ], true ) ) {
				return 'layout.' . $key . ' must be one of: ' . implode( ', ', $enums[ $key ] ) . '.';
			}
		}
		return null;
	}

	/**
	 * @param mixed $section
	 */
	private static function validate_charts_patch( $section ): ?string {
		if ( null === $section ) {
			return null;
		}
		if ( ! is_array( $section ) ) {
			return 'charts must be an object.';
		}
		foreach ( $section as $key => $value ) {
			if ( 'palette' === $key ) {
				if ( ! is_array( $value ) || count( $value ) < self::CHART_PALETTE_MIN || count( $value ) > self::CHART_PALETTE_MAX ) {
					return 'charts.palette must be an array of ' . self::CHART_PALETTE_MIN . ' to ' . self::CHART_PALETTE_MAX . ' colors.';
				}
				foreach ( $value as $c ) {
					if ( ! is_string( $c ) || ! self::is_color( $c ) ) {
						return 'Invalid color in charts.palette. Use #rgb, #rrggbb, or rgb()/rgba().';
					}
				}
			} elseif ( 'strokeWidth' === $key ) {
				if ( ! is_int( $value ) || $value < self::CHART_STROKE_MIN || $value > self::CHART_STROKE_MAX ) {
					return 'charts.strokeWidth must be a whole number from ' . self::CHART_STROKE_MIN . ' to ' . self::CHART_STROKE_MAX . '.';
				}
			} elseif ( 'barRadius' === $key ) {
				if ( ! is_int( $value ) || $value < self::CHART_BAR_RADIUS_MIN || $value > self::CHART_BAR_RADIUS_MAX ) {
					return 'charts.barRadius must be a whole number from ' . self::CHART_BAR_RADIUS_MIN . ' to ' . self::CHART_BAR_RADIUS_MAX . '.';
				}
			} elseif ( 'gridStyle' === $key ) {
				if ( ! is_string( $value ) || ! in_array( $value, self::CHART_GRID_STYLE_KEYS, true ) ) {
					return 'charts.gridStyle must be both, horizontal, or none.';
				}
			} elseif ( 'gridDash' === $key ) {
				if ( ! is_string( $value ) || ! in_array( $value, self::CHART_GRID_DASH_KEYS, true ) ) {
					return 'charts.gridDash must be solid, dashed, or dotted.';
				}
			} elseif ( 'fillOpacity' === $key ) {
				if ( ( ! is_int( $value ) && ! is_float( $value ) ) || $value < 0 || $value > 1 ) {
					return 'charts.fillOpacity must be a number between 0 and 1.';
				}
			} elseif ( 'showDots' === $key ) {
				if ( ! is_bool( $value ) ) {
					return 'charts.showDots must be true or false.';
				}
			} elseif ( 'ppcKpiAccents' === $key ) {
				if ( ! is_string( $value ) || ! in_array( $value, self::PPC_KPI_ACCENTS_KEYS, true ) ) {
					return 'charts.ppcKpiAccents must be fixed or design.';
				}
			} else {
				return 'Unknown charts control: ' . (string) $key;
			}
		}
		return null;
	}

	/**
	 * @param mixed $section
	 */
	private static function validate_visibility_patch( $section ): ?string {
		if ( null === $section ) {
			return null;
		}
		if ( ! is_array( $section ) ) {
			return 'visibility must be an object.';
		}
		$allowed = array_merge( self::TAB_KEYS, self::SECTION_VISIBILITY_KEYS );
		foreach ( $section as $key => $value ) {
			if ( ! in_array( $key, $allowed, true ) ) {
				return 'Unknown visibility control: ' . (string) $key;
			}
			if ( ! is_bool( $value ) ) {
				return 'visibility.' . $key . ' must be true or false.';
			}
		}
		return null;
	}

	public static function is_color( string $value ): bool {
		return 1 === preg_match( self::HEX_PATTERN, $value ) || 1 === preg_match( self::RGBA_PATTERN, $value );
	}
}
