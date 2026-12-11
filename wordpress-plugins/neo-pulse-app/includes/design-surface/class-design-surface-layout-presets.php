<?php
/**
 * Curated multi-screen layout presets (Template Gallery) for the Agent Widget Design Layer.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Design_Surface_Layout_Presets {

	/** @var array<string,mixed>|null */
	private static $cache = null;

	/**
	 * @return array<int,array<string,mixed>>
	 */
	public static function all(): array {
		if ( null === self::$cache ) {
			$path        = __DIR__ . '/design-surface-layout-presets.json';
			$raw         = is_readable( $path ) ? file_get_contents( $path ) : false;
			$decoded     = is_string( $raw ) ? json_decode( $raw, true ) : null;
			self::$cache = is_array( $decoded ) && is_array( $decoded['presets'] ?? null ) ? $decoded['presets'] : array();
		}
		return self::$cache;
	}

	/**
	 * @return array<string,mixed>|null
	 */
	public static function find( string $preset_id ): ?array {
		foreach ( self::all() as $preset ) {
			if ( (string) ( $preset['id'] ?? '' ) === $preset_id ) {
				return $preset;
			}
		}
		return null;
	}

	/**
	 * @return array{status:int,body:array<string,mixed>}
	 */
	public static function list_presets(): array {
		$items = array();
		foreach ( self::all() as $preset ) {
			$surfaces = is_array( $preset['surfaces'] ?? null ) ? array_keys( $preset['surfaces'] ) : array();
			$items[]  = array(
				'id'               => (string) ( $preset['id'] ?? '' ),
				'name'             => (string) ( $preset['name'] ?? '' ),
				'role'             => (string) ( $preset['role'] ?? '' ),
				'description'      => (string) ( $preset['description'] ?? '' ),
				'previewRows'      => is_array( $preset['previewRows'] ?? null ) ? $preset['previewRows'] : array(),
				'swatches'         => is_array( $preset['swatches'] ?? null ) ? $preset['swatches'] : array(),
				'surfaces'         => $surfaces,
				'resetAllSurfaces' => ! empty( $preset['resetAllSurfaces'] ),
			);
		}
		return array(
			'status' => 200,
			'body'   => array( 'ok' => true, 'presets' => $items ),
		);
	}

	/**
	 * Applies a layout preset to "me" or "brand:<slug>" with validation, optional dryRun, and revision snapshot.
	 *
	 * @return array{status:int,body:array<string,mixed>}
	 */
	public static function apply_preset( int $viewer_id, string $target, string $preset_id, bool $dry_run = false ): array {
		$preset = self::find( $preset_id );
		if ( null === $preset ) {
			return array(
				'status' => 400,
				'body'   => array(
					'ok'    => false,
					'error' => 'Unknown layout preset: ' . $preset_id,
					'hint'  => array( 'validPresetIds' => array_map( static fn( $p ) => (string) ( $p['id'] ?? '' ), self::all() ) ),
				),
			);
		}

		$t = trim( $target );
		if ( '' === $t || 'me' === $t ) {
			$doc = Neo_Pulse_App_Design_Surface_Store::get_user_design( $viewer_id );
			if ( null === $doc ) {
				return array( 'status' => 500, 'body' => array( 'ok' => false, 'error' => 'Stored design is invalid.' ) );
			}
			$kind  = 'user';
			$scope = 'user:' . $viewer_id;
			$brand = null;
		} elseif ( str_starts_with( $t, 'brand:' ) ) {
			if ( ! Neo_Pulse_App_Design_Surface_Store::is_owner_or_admin( $viewer_id ) ) {
				return array( 'status' => 403, 'body' => array( 'ok' => false, 'error' => 'Only owners and admins can apply layout presets to brands.' ) );
			}
			$slug  = sanitize_title( substr( $t, 6 ) );
			$brand = Neo_Pulse_App_Design_Surface_Store::get_brand_by_slug( $slug );
			if ( null === $brand ) {
				return array( 'status' => 404, 'body' => array( 'ok' => false, 'error' => 'Brand not found.' ) );
			}
			$doc   = $brand['design'];
			$kind  = 'brand';
			$scope = 'brand:' . $brand['slug'];
		} else {
			return array( 'status' => 400, 'body' => array( 'ok' => false, 'error' => 'Target must be "me" or "brand:<slug>".' ) );
		}

		$next = $doc;
		if ( ! isset( $next['widgets'] ) || ! is_array( $next['widgets'] ) ) {
			$next['widgets'] = array();
		}

		$applied_surfaces = array();
		if ( ! empty( $preset['resetAllSurfaces'] ) ) {
			$factory         = 'brand' === $kind
				? Neo_Pulse_App_Design_Surface_Catalog::factory_agency()
				: Neo_Pulse_App_Design_Surface_Catalog::factory_user();
			$next            = $factory;
			$next['widgets'] = array();
		} else {
			if ( is_array( $preset['color'] ?? null ) ) {
				$next['color'] = array_merge( is_array( $next['color'] ?? null ) ? $next['color'] : array(), $preset['color'] );
			}
			if ( is_array( $preset['type'] ?? null ) ) {
				$next['type'] = array_merge( is_array( $next['type'] ?? null ) ? $next['type'] : array(), $preset['type'] );
			}
			if ( is_array( $preset['shape'] ?? null ) ) {
				$next['shape'] = array_merge( is_array( $next['shape'] ?? null ) ? $next['shape'] : array(), $preset['shape'] );
			}
			$surfaces = is_array( $preset['surfaces'] ?? null ) ? $preset['surfaces'] : array();
			foreach ( $surfaces as $surface_id => $layout ) {
				$check = Neo_Pulse_App_Design_Surface_Widgets::validate_surface_layout( (string) $surface_id, $layout );
				if ( ! $check['ok'] ) {
					return array(
						'status' => 400,
						'body'   => array(
							'ok'    => false,
							'error' => 'Preset surface invalid (' . $surface_id . '): ' . (string) $check['error'],
							'hint'  => $check['hint'] ?? array(),
						),
					);
				}
				$next['widgets'][ $surface_id ] = $layout;
				$applied_surfaces[]             = (string) $surface_id;
			}
		}

		if ( $dry_run ) {
			return array(
				'status' => 200,
				'body'   => array(
					'ok'              => true,
					'dryRun'          => true,
					'presetId'        => $preset_id,
					'target'          => '' === $t ? 'me' : $t,
					'appliedSurfaces' => $applied_surfaces,
					'design'          => $next,
				),
			);
		}

		Neo_Pulse_App_Design_Surface_Revisions::record( $scope, $doc, $viewer_id, 'Applied layout preset: ' . $preset_id );
		if ( 'brand' === $kind && is_array( $brand ) ) {
			Neo_Pulse_App_Design_Surface_Store::save_brand_design( (int) $brand['id'], $next, $viewer_id );
		} else {
			Neo_Pulse_App_Design_Surface_Store::save_user_design( $viewer_id, $next );
		}

		return array(
			'status' => 200,
			'body'   => array(
				'ok'              => true,
				'presetId'        => $preset_id,
				'target'          => '' === $t ? 'me' : $t,
				'appliedSurfaces' => $applied_surfaces,
				'design'          => $next,
			),
		);
	}
}
