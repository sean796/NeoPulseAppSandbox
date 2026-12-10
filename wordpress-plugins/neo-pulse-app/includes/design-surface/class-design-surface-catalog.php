<?php
/**
 * Design surface catalog: control ids, factory documents, and all-or-nothing patch validation.
 * Mirrors src/lib/design-surface/design-surface-catalog.ts (kept in sync by a vitest test).
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Design_Surface_Catalog {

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
	);

	public const TAB_KEYS = array( 'ai', 'seo', 'local-grid', 'ranked', 'ppc', 'spend', 'tasks' );

	public const FONT_KEYS = array( 'segoe', 'inter', 'poppins' );

	public const RADIUS_MIN = 0;
	public const RADIUS_MAX = 24;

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
		$allowed = array( 'color', 'shape', 'visibility', 'type' );
		foreach ( array_keys( $patch ) as $key ) {
			if ( ! in_array( $key, $allowed, true ) ) {
				return array( 'ok' => false, 'error' => 'Unknown design group: ' . (string) $key );
			}
		}
		if ( isset( $patch['color'] ) ) {
			if ( ! is_array( $patch['color'] ) ) {
				return array( 'ok' => false, 'error' => 'color must be an object.' );
			}
			foreach ( $patch['color'] as $key => $value ) {
				if ( ! in_array( $key, self::COLOR_KEYS, true ) ) {
					return array( 'ok' => false, 'error' => 'Unknown color control: ' . (string) $key );
				}
				if ( ! is_string( $value ) || ! self::is_color( $value ) ) {
					return array( 'ok' => false, 'error' => 'Invalid color for ' . $key . '. Use #rgb, #rrggbb, or rgb()/rgba().' );
				}
			}
		}
		if ( isset( $patch['shape'] ) ) {
			if ( ! is_array( $patch['shape'] ) ) {
				return array( 'ok' => false, 'error' => 'shape must be an object.' );
			}
			foreach ( $patch['shape'] as $key => $value ) {
				if ( 'radius' !== $key ) {
					return array( 'ok' => false, 'error' => 'Unknown shape control: ' . (string) $key );
				}
				if ( ! is_int( $value ) || $value < self::RADIUS_MIN || $value > self::RADIUS_MAX ) {
					return array( 'ok' => false, 'error' => 'shape.radius must be a whole number from ' . self::RADIUS_MIN . ' to ' . self::RADIUS_MAX . '.' );
				}
			}
		}
		if ( isset( $patch['type'] ) ) {
			if ( ! is_array( $patch['type'] ) ) {
				return array( 'ok' => false, 'error' => 'type must be an object.' );
			}
			foreach ( $patch['type'] as $key => $value ) {
				if ( 'fontFamily' !== $key ) {
					return array( 'ok' => false, 'error' => 'Unknown type control: ' . (string) $key );
				}
				if ( ! is_string( $value ) || ! in_array( $value, self::FONT_KEYS, true ) ) {
					return array( 'ok' => false, 'error' => 'type.fontFamily must be segoe, inter, or poppins.' );
				}
			}
		}
		if ( isset( $patch['visibility'] ) ) {
			if ( ! is_array( $patch['visibility'] ) ) {
				return array( 'ok' => false, 'error' => 'visibility must be an object.' );
			}
			foreach ( $patch['visibility'] as $key => $value ) {
				if ( ! in_array( $key, self::TAB_KEYS, true ) ) {
					return array( 'ok' => false, 'error' => 'Unknown visibility control: ' . (string) $key );
				}
				if ( ! is_bool( $value ) ) {
					return array( 'ok' => false, 'error' => 'visibility.' . $key . ' must be true or false.' );
				}
			}
		}

		$doc = $current;
		foreach ( array( 'color', 'shape', 'visibility', 'type' ) as $group ) {
			if ( isset( $patch[ $group ] ) && is_array( $patch[ $group ] ) ) {
				$doc[ $group ] = array_merge( $doc[ $group ], $patch[ $group ] );
			}
		}
		if ( ! in_array( true, $doc['visibility'], true ) ) {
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
		$full = array(
			'color'      => array_fill_keys( self::COLOR_KEYS, '#000000' ),
			'shape'      => array( 'radius' => 0 ),
			'visibility' => array_fill_keys( self::TAB_KEYS, true ),
			'type'       => array( 'fontFamily' => 'segoe' ),
		);
		foreach ( array( 'color', 'shape', 'visibility', 'type' ) as $group ) {
			if ( ! isset( $doc[ $group ] ) || ! is_array( $doc[ $group ] ) ) {
				return false;
			}
			if ( array_diff_key( $full[ $group ], $doc[ $group ] ) !== array() ) {
				return false;
			}
		}
		if ( ! isset( $doc['type']['fontFamily'] ) || ! in_array( $doc['type']['fontFamily'], self::FONT_KEYS, true ) ) {
			return false;
		}
		return true;
	}

	/**
	 * Saved rows from before the font control have no type group. Fill that group from the factory.
	 *
	 * @param mixed $doc
	 * @return mixed
	 */
	public static function complete_stored_document( $doc ) {
		if ( ! is_array( $doc ) || isset( $doc['type'] ) ) {
			return $doc;
		}
		$doc['type'] = array( 'fontFamily' => 'segoe' );
		return $doc;
	}

	private static function is_color( string $value ): bool {
		return 1 === preg_match( self::HEX_PATTERN, $value ) || 1 === preg_match( self::RGBA_PATTERN, $value );
	}
}
