<?php
/**
 * Design surface business rules shared by session routes and the design MCP.
 * Every method returns array{status:int, body:array<string,mixed>}.
 *
 * Roles: any signed-in user edits their own design. Owners and admins also read any
 * user's design (debug view), manage brand designs, and assign client brands.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Design_Surface_Service {

	private const CORRUPT = 'Stored design is invalid. Use reset to factory to replace it.';

	/**
	 * @return array{status:int,body:array<string,mixed>}
	 */
	public static function get_my_design( int $user_id ): array {
		$doc = Neo_Pulse_App_Design_Surface_Store::get_user_design( $user_id );
		if ( null === $doc ) {
			return self::error( 500, self::CORRUPT );
		}
		$tokens = Neo_Pulse_App_Design_Surface_Store::list_tokens( $user_id );
		return self::ok(
			array(
				'design'          => $doc,
				'hasToken'        => count( $tokens ) > 0,
				'tokens'          => $tokens,
				'canManageBrands' => Neo_Pulse_App_Design_Surface_Store::is_owner_or_admin( $user_id ),
			)
		);
	}

	/**
	 * @param mixed $patch
	 * @return array{status:int,body:array<string,mixed>}
	 */
	public static function patch_my_design( int $user_id, $patch ): array {
		$current = Neo_Pulse_App_Design_Surface_Store::get_user_design( $user_id );
		if ( null === $current ) {
			return self::error( 500, self::CORRUPT );
		}
		$result = Neo_Pulse_App_Design_Surface_Catalog::apply_patch( $current, $patch );
		if ( ! $result['ok'] ) {
			return self::error( 400, (string) $result['error'] );
		}
		Neo_Pulse_App_Design_Surface_Store::save_user_design( $user_id, $result['doc'] );
		return self::ok( array( 'design' => $result['doc'] ) );
	}

	/**
	 * Emergency reset. Touches only this user's design. Brands and the token are left alone.
	 *
	 * @param mixed $confirm
	 * @return array{status:int,body:array<string,mixed>}
	 */
	public static function reset_my_design( int $user_id, $confirm ): array {
		if ( true !== $confirm ) {
			return self::error( 400, 'Reset needs confirm: true.' );
		}
		$doc = Neo_Pulse_App_Design_Surface_Catalog::factory_user();
		Neo_Pulse_App_Design_Surface_Store::save_user_design( $user_id, $doc );
		return self::ok( array( 'design' => $doc ) );
	}

	/**
	 * @return array{status:int,body:array<string,mixed>}
	 */
	public static function issue_token( int $user_id, string $label = '' ): array {
		$issued = Neo_Pulse_App_Design_Surface_Store::issue_token( $user_id, $label );
		$tokens = Neo_Pulse_App_Design_Surface_Store::list_tokens( $user_id );
		return self::ok(
			array(
				'token'    => $issued['token'],
				'tokenRow' => $issued['row'],
				'tokens'   => $tokens,
				'hasToken' => count( $tokens ) > 0,
				'note'     => 'Copy this token now. It is shown once. Existing tokens stay active.',
			)
		);
	}

	/**
	 * @return array{status:int,body:array<string,mixed>}
	 */
	public static function revoke_token( int $user_id, ?int $token_id = null ): array {
		if ( null !== $token_id && $token_id > 0 ) {
			$deleted = Neo_Pulse_App_Design_Surface_Store::revoke_token_by_id( $user_id, $token_id );
			if ( ! $deleted ) {
				return self::error( 404, 'Token not found.' );
			}
		} else {
			Neo_Pulse_App_Design_Surface_Store::revoke_token( $user_id );
		}
		$tokens = Neo_Pulse_App_Design_Surface_Store::list_tokens( $user_id );
		return self::ok(
			array(
				'hasToken' => count( $tokens ) > 0,
				'tokens'   => $tokens,
			)
		);
	}

	/**
	 * @return array{status:int,body:array<string,mixed>}
	 */
	public static function list_users( int $viewer_id ): array {
		if ( ! Neo_Pulse_App_Design_Surface_Store::is_owner_or_admin( $viewer_id ) ) {
			return self::error( 403, 'Only owners and admins can view other users designs.' );
		}
		return self::ok( array( 'users' => Neo_Pulse_App_Design_Surface_Store::list_users_visible_to( $viewer_id ) ) );
	}

	/**
	 * Read-only view of another user's design (owners and admins only, same team).
	 *
	 * @return array{status:int,body:array<string,mixed>}
	 */
	public static function read_user_design( int $viewer_id, int $target_id ): array {
		if ( ! Neo_Pulse_App_Design_Surface_Store::viewer_can_see_user( $viewer_id, $target_id ) ) {
			return self::error( 403, 'Only owners and admins of the same team can view this design.' );
		}
		$user = Neo_Pulse_App_Teams_Store::get_user_by_id( $target_id );
		if ( null === $user ) {
			return self::error( 404, 'User not found.' );
		}
		$doc = Neo_Pulse_App_Design_Surface_Store::get_user_design( $target_id );
		if ( null === $doc ) {
			return self::error( 500, self::CORRUPT );
		}
		return self::ok(
			array(
				'user'   => array(
					'id'          => (int) $user['id'],
					'email'       => (string) $user['email'],
					'displayName' => (string) $user['display_name'],
				),
				'design' => $doc,
				'readOnly' => true,
			)
		);
	}

	/**
	 * @return array{status:int,body:array<string,mixed>}
	 */
	public static function list_brands(): array {
		return self::ok( array( 'brands' => Neo_Pulse_App_Design_Surface_Store::list_brands() ) );
	}

	/**
	 * @return array{status:int,body:array<string,mixed>}
	 */
	public static function get_brand( string $slug ): array {
		$brand = Neo_Pulse_App_Design_Surface_Store::get_brand_by_slug( sanitize_title( $slug ) );
		if ( null === $brand ) {
			return self::error( 404, 'Brand not found or its stored design is invalid.' );
		}
		return self::ok( array( 'brand' => $brand ) );
	}

	/**
	 * @param mixed $name
	 * @param mixed $patch Optional partial design applied to the Agency factory.
	 * @return array{status:int,body:array<string,mixed>}
	 */
	public static function create_brand( int $viewer_id, $name, $patch ): array {
		if ( ! Neo_Pulse_App_Design_Surface_Store::is_owner_or_admin( $viewer_id ) ) {
			return self::error( 403, 'Only owners and admins can manage brand designs.' );
		}
		$label = is_string( $name ) ? trim( sanitize_text_field( $name ) ) : '';
		if ( $label === '' || strlen( $label ) > 80 ) {
			return self::error( 400, 'Brand name is required (1 to 80 characters).' );
		}
		$slug = sanitize_title( $label );
		if ( $slug === '' ) {
			return self::error( 400, 'Brand name must contain letters or numbers.' );
		}
		$doc = Neo_Pulse_App_Design_Surface_Catalog::factory_agency();
		if ( is_array( $patch ) && array() !== $patch ) {
			$applied = Neo_Pulse_App_Design_Surface_Catalog::apply_patch( $doc, $patch );
			if ( ! $applied['ok'] ) {
				return self::error( 400, (string) $applied['error'] );
			}
			$doc = $applied['doc'];
		}
		$brand = Neo_Pulse_App_Design_Surface_Store::insert_brand( $label, $slug, $doc, false, $viewer_id );
		if ( null === $brand ) {
			return self::error( 409, 'A brand with that name already exists.' );
		}
		return self::ok( array( 'brand' => $brand ) );
	}

	/**
	 * @param mixed $patch
	 * @return array{status:int,body:array<string,mixed>}
	 */
	public static function patch_brand( int $viewer_id, string $slug, $patch ): array {
		if ( ! Neo_Pulse_App_Design_Surface_Store::is_owner_or_admin( $viewer_id ) ) {
			return self::error( 403, 'Only owners and admins can manage brand designs.' );
		}
		$brand = Neo_Pulse_App_Design_Surface_Store::get_brand_by_slug( sanitize_title( $slug ) );
		if ( null === $brand ) {
			return self::error( 404, 'Brand not found or its stored design is invalid.' );
		}
		$applied = Neo_Pulse_App_Design_Surface_Catalog::apply_patch( $brand['design'], $patch );
		if ( ! $applied['ok'] ) {
			return self::error( 400, (string) $applied['error'] );
		}
		Neo_Pulse_App_Design_Surface_Store::save_brand_design( (int) $brand['id'], $applied['doc'], $viewer_id );
		return self::get_brand( (string) $brand['slug'] );
	}

	/**
	 * Resets one brand design to the Agency factory. Does not touch user designs.
	 *
	 * @param mixed $confirm
	 * @return array{status:int,body:array<string,mixed>}
	 */
	public static function reset_brand( int $viewer_id, string $slug, $confirm ): array {
		if ( ! Neo_Pulse_App_Design_Surface_Store::is_owner_or_admin( $viewer_id ) ) {
			return self::error( 403, 'Only owners and admins can manage brand designs.' );
		}
		if ( true !== $confirm ) {
			return self::error( 400, 'Reset needs confirm: true.' );
		}
		$brand = Neo_Pulse_App_Design_Surface_Store::get_brand_by_slug( sanitize_title( $slug ) );
		if ( null === $brand ) {
			return self::error( 404, 'Brand not found or its stored design is invalid.' );
		}
		Neo_Pulse_App_Design_Surface_Store::save_brand_design(
			(int) $brand['id'],
			Neo_Pulse_App_Design_Surface_Catalog::factory_agency(),
			$viewer_id
		);
		return self::get_brand( (string) $brand['slug'] );
	}

	/**
	 * @return array{status:int,body:array<string,mixed>}
	 */
	public static function list_assignments(): array {
		return self::ok( array( 'assignments' => Neo_Pulse_App_Design_Surface_Store::list_assignments() ) );
	}

	/**
	 * @return array{status:int,body:array<string,mixed>}
	 */
	public static function assign_brand( int $viewer_id, string $client_slug, string $brand_slug ): array {
		if ( ! Neo_Pulse_App_Design_Surface_Store::is_owner_or_admin( $viewer_id ) ) {
			return self::error( 403, 'Only owners and admins can assign client brands.' );
		}
		$client = sanitize_title( $client_slug );
		if ( $client === '' ) {
			return self::error( 400, 'clientSlug is required.' );
		}
		$brand = Neo_Pulse_App_Design_Surface_Store::get_brand_by_slug( sanitize_title( $brand_slug ) );
		if ( null === $brand ) {
			return self::error( 404, 'Brand not found or its stored design is invalid.' );
		}
		Neo_Pulse_App_Design_Surface_Store::assign_brand( $client, (int) $brand['id'], $viewer_id );
		return self::ok( array( 'clientSlug' => $client, 'brand' => $brand ) );
	}

	/**
	 * Public share-link lookup. No user identity in the response.
	 * When a login has issued this client's share and that login has a saved design, the share uses that design.
	 * Otherwise the assigned brand (Agency when none).
	 *
	 * @return array{status:int,body:array<string,mixed>}
	 */
	public static function share_brand_for_client( string $client_slug ): array {
		$slug    = sanitize_title( $client_slug );
		$user_id = Neo_Pulse_App_Design_Surface_Store::share_design_user_id( $slug );
		if ( $user_id > 0 ) {
			$saved = Neo_Pulse_App_Design_Surface_Store::read_saved_user_design( $user_id );
			if ( 'invalid' === $saved['state'] ) {
				return self::error( 500, self::CORRUPT );
			}
			if ( 'ok' === $saved['state'] ) {
				return self::ok( array( 'design' => $saved['doc'] ) );
			}
		}
		$brand = Neo_Pulse_App_Design_Surface_Store::brand_for_client( $slug );
		if ( null === $brand ) {
			return self::error( 500, 'Brand design is missing or invalid.' );
		}
		return self::ok(
			array(
				'brand' => array( 'slug' => $brand['slug'], 'name' => $brand['name'] ),
				'design' => $brand['design'],
			)
		);
	}

	/**
	 * @param array<string,mixed> $body
	 * @return array{status:int,body:array<string,mixed>}
	 */
	private static function ok( array $body ): array {
		return array( 'status' => 200, 'body' => array_merge( array( 'ok' => true ), $body ) );
	}

	/**
	 * @return array{status:int,body:array<string,mixed>}
	 */
	private static function error( int $status, string $message ): array {
		return array( 'status' => $status, 'body' => array( 'ok' => false, 'error' => $message ) );
	}
}
