<?php
/**
 * Validate DesignDocument.customWidgets definitions.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

require_once __DIR__ . '/class-design-surface-widgets.php';

class Neo_Pulse_App_Design_Surface_Custom_Widgets {

	public const ID_PATTERN = '/^custom\.[a-z][a-z0-9_-]{1,47}$/';
	public const MAX_WIDGETS = 40;
	public const MAX_CHILDREN = 8;
	public const MAX_BLOCKS = 20;
	public const MAX_DEPTH = 3;

	/**
	 * @param mixed $group
	 * @return array{ok:true}|array{ok:false,error:string,hint?:array<string,mixed>}
	 */
	public static function validate_group( $group ): array {
		if ( null === $group ) {
			return array( 'ok' => true );
		}
		if ( ! is_array( $group ) ) {
			return self::fail( 'customWidgets must be an object keyed by custom.<slug>.' );
		}
		if ( count( $group ) > self::MAX_WIDGETS ) {
			return self::fail( 'Too many custom widgets. Max is ' . self::MAX_WIDGETS . '.' );
		}
		foreach ( $group as $id => $def ) {
			$check = self::validate_definition( (string) $id, $def, $group, array(), 0 );
			if ( ! $check['ok'] ) {
				return $check;
			}
		}
		return array( 'ok' => true );
	}

	/**
	 * @param mixed               $def
	 * @param array<string,mixed> $group
	 * @param string[]            $stack
	 * @return array{ok:true}|array{ok:false,error:string,hint?:array<string,mixed>}
	 */
	public static function validate_definition( string $id, $def, array $group, array $stack, int $depth ): array {
		if ( ! preg_match( self::ID_PATTERN, $id ) ) {
			return self::fail( 'Custom widget id must match custom.<slug>.', array( 'pattern' => 'custom.[a-z][a-z0-9_-]{1,47}' ) );
		}
		if ( ! is_array( $def ) ) {
			return self::fail( 'Custom widget ' . $id . ' must be an object.' );
		}
		$kind = (string) ( $def['kind'] ?? '' );
		if ( $kind !== 'composite' && $kind !== 'blocks' ) {
			return self::fail( $id . ' kind must be composite or blocks.' );
		}
		if ( isset( $def['gap'] ) && ( ! is_int( $def['gap'] ) || $def['gap'] < 0 || $def['gap'] > 48 ) ) {
			return self::fail( $id . ' gap must be an integer between 0 and 48.' );
		}
		if ( isset( $def['header'] ) ) {
			$header_err = self::validate_header( $id, $def['header'] );
			if ( ! $header_err['ok'] ) {
				return $header_err;
			}
		}
		if ( isset( $def['style'] ) ) {
			$limits    = Neo_Pulse_App_Design_Surface_Widgets::catalog()['limits'];
			$style_err = Neo_Pulse_App_Design_Surface_Widgets::validate_widget_style( $def['style'], $limits );
			if ( ! $style_err['ok'] ) {
				return $style_err;
			}
		}
		$allowed_err = self::validate_allowed_surfaces( $id, $def );
		if ( ! $allowed_err['ok'] ) {
			return $allowed_err;
		}
		if ( $kind === 'composite' ) {
			return self::validate_composite( $id, $def, $group, $stack, $depth );
		}
		return self::validate_blocks( $id, $def );
	}

	public static function group( array $doc ): array {
		return is_array( $doc['customWidgets'] ?? null ) ? $doc['customWidgets'] : array();
	}

	private static function validate_composite( string $id, array $def, array $group, array $stack, int $depth ): array {
		if ( $depth >= self::MAX_DEPTH ) {
			return self::fail( $id . ' exceeds max composite depth of ' . self::MAX_DEPTH . '.' );
		}
		if ( in_array( $id, $stack, true ) ) {
			return self::fail( 'Circular composite nesting at ' . $id . '.', array( 'cycle' => array_merge( $stack, array( $id ) ) ) );
		}
		$layout = (string) ( $def['layout'] ?? '' );
		if ( ! in_array( $layout, array( 'stack', 'columns', 'tabs' ), true ) ) {
			return self::fail( $id . ' layout must be stack, columns, or tabs.' );
		}
		$children = $def['children'] ?? null;
		if ( ! is_array( $children ) || count( $children ) < 2 || count( $children ) > self::MAX_CHILDREN ) {
			return self::fail( $id . ' children must contain 2 to 8 widgets.' );
		}
		$next_stack = array_merge( $stack, array( $id ) );
		$child_allowed = null;
		foreach ( $children as $child ) {
			if ( ! is_array( $child ) || ! is_string( $child['id'] ?? null ) || ! is_string( $child['widgetId'] ?? null ) ) {
				return self::fail( $id . ' children need id and widgetId.' );
			}
			$cid = (string) $child['widgetId'];
			$meta = Neo_Pulse_App_Design_Surface_Widgets::widget_meta( $cid, $group );
			if ( null === $meta ) {
				return self::fail( 'Unknown child widgetId: ' . $cid );
			}
			$allowed = is_array( $meta['allowedSurfaces'] ?? null ) ? $meta['allowedSurfaces'] : array();
			$child_allowed = null === $child_allowed ? $allowed : self::intersect_surfaces( $child_allowed, $allowed );
			if ( str_starts_with( $cid, 'custom.' ) ) {
				$nested = $group[ $cid ] ?? null;
				$nested_check = self::validate_definition( $cid, $nested, $group, $next_stack, $depth + 1 );
				if ( ! $nested_check['ok'] ) {
					return $nested_check;
				}
			}
		}
		$parent_allowed = is_array( $def['allowedSurfaces'] ?? null ) ? $def['allowedSurfaces'] : ( $child_allowed ?? array( '*' ) );
		if ( ! in_array( '*', $child_allowed ?? array( '*' ), true ) ) {
			foreach ( $parent_allowed as $sid ) {
				if ( $sid !== '*' && ! in_array( $sid, $child_allowed ?? array(), true ) ) {
					return self::fail( $id . ' allowedSurfaces must be a subset of its children.', array( 'allowedSurfaces' => $child_allowed ) );
				}
			}
		}
		return array( 'ok' => true );
	}

	/**
	 * @param array<string,mixed> $def
	 * @return array{ok:true}|array{ok:false,error:string,hint?:array<string,mixed>}
	 */
	private static function validate_blocks( string $id, array $def ): array {
		$layout = (string) ( $def['layout'] ?? 'stack' );
		if ( ! in_array( $layout, array( 'stack', 'grid' ), true ) ) {
			return self::fail( $id . ' blocks layout must be stack or grid.' );
		}
		if ( isset( $def['columns'] ) && ( ! is_int( $def['columns'] ) || $def['columns'] < 1 || $def['columns'] > 4 ) ) {
			return self::fail( $id . ' columns must be an integer between 1 and 4.' );
		}
		$blocks = $def['blocks'] ?? null;
		if ( ! is_array( $blocks ) || count( $blocks ) < 1 || count( $blocks ) > self::MAX_BLOCKS ) {
			return self::fail( $id . ' blocks must contain 1 to 20 items.' );
		}
		$types = array( 'heading', 'text', 'stat', 'list', 'badges', 'link', 'divider', 'spacer' );
		foreach ( $blocks as $block ) {
			if ( ! is_array( $block ) || ! in_array( (string) ( $block['type'] ?? '' ), $types, true ) ) {
				return self::fail( $id . ' block type is invalid.', array( 'validTypes' => $types ) );
			}
			if ( (string) $block['type'] === 'link' ) {
				$href = (string) ( $block['href'] ?? '' );
				if ( ! self::safe_href( $href ) ) {
					return self::fail( 'link href must start with https:// or /.', array( 'href' => $href ) );
				}
			}
		}
		return array( 'ok' => true );
	}

	private static function safe_href( string $href ): bool {
		return str_starts_with( $href, 'https://' ) || str_starts_with( $href, '/' );
	}

	/**
	 * @param mixed $header
	 * @return array{ok:true}|array{ok:false,error:string}
	 */
	private static function validate_header( string $id, $header ): array {
		if ( ! is_array( $header ) ) {
			return self::fail( $id . ' header must be an object.' );
		}
		foreach ( array( 'title', 'subtitle', 'badge' ) as $key ) {
			if ( isset( $header[ $key ] ) && ! is_string( $header[ $key ] ) ) {
				return self::fail( $id . ' header.' . $key . ' must be a string.' );
			}
		}
		return array( 'ok' => true );
	}

	/**
	 * @param array<string,mixed> $def
	 * @return array{ok:true}|array{ok:false,error:string,hint?:array<string,mixed>}
	 */
	private static function validate_allowed_surfaces( string $id, array $def ): array {
		if ( ! isset( $def['allowedSurfaces'] ) ) {
			return array( 'ok' => true );
		}
		$allowed = $def['allowedSurfaces'];
		if ( ! is_array( $allowed ) || $allowed === array() ) {
			return self::fail( $id . ' allowedSurfaces must be a non-empty array.' );
		}
		$valid = Neo_Pulse_App_Design_Surface_Widgets::surface_ids();
		foreach ( $allowed as $sid ) {
			if ( ! is_string( $sid ) || ( $sid !== '*' && ! in_array( $sid, $valid, true ) ) ) {
				return self::fail( 'Unknown surface in ' . $id . ' allowedSurfaces: ' . (string) $sid, array( 'validSurfaceIds' => $valid ) );
			}
		}
		return array( 'ok' => true );
	}

	/**
	 * @param string[] $a
	 * @param string[] $b
	 * @return string[]
	 */
	private static function intersect_surfaces( array $a, array $b ): array {
		if ( in_array( '*', $a, true ) ) {
			return $b;
		}
		if ( in_array( '*', $b, true ) ) {
			return $a;
		}
		return array_values( array_intersect( $a, $b ) );
	}

	private static function fail( string $message, array $hint = array() ): array {
		$out = array( 'ok' => false, 'error' => $message );
		if ( $hint !== array() ) {
			$out['hint'] = $hint;
		}
		return $out;
	}
}
