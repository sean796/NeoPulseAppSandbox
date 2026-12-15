<?php
/**
 * Design surface business rules shared by session routes and the design MCP.
 * Every method returns array{status:int, body:array<string,mixed>}.
 *
 * Roles: any signed-in user edits their own design, reads any user's design,
 * manages brand designs, and assigns client brands. Another user's personal
 * design stays read-only.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Design_Surface_Service {

	private const CORRUPT = 'Stored design is invalid. Use reset to factory to replace it.';

	public static function get_my_design( int $user_id ): array {
		$doc = Neo_Pulse_App_Design_Surface_Store::get_user_design( $user_id );
		if ( null === $doc ) {
			return self::error( 500, self::CORRUPT );
		}
		$tokens = Neo_Pulse_App_Design_Surface_Store::list_tokens( $user_id );
		return self::ok(
			array(
				'design'          => $doc,
				'liveView'        => Neo_Pulse_App_Design_Surface_Live_View::live_view_summary( $user_id, $doc ),
				'hasToken'        => count( $tokens ) > 0,
				'tokens'          => $tokens,
				'canManageBrands' => Neo_Pulse_App_Design_Surface_Store::is_owner_or_admin( $user_id ),
			)
		);
	}

	public static function get_my_live_view( int $user_id ): array {
		$doc = Neo_Pulse_App_Design_Surface_Store::get_user_design( $user_id );
		if ( null === $doc ) {
			return self::error( 500, self::CORRUPT );
		}
		return self::ok(
			array(
				'liveView' => Neo_Pulse_App_Design_Surface_Live_View::live_view_summary( $user_id, $doc ),
			)
		);
	}

	public static function patch_my_design( int $user_id, $patch, $expected_email = null ): array {
		$blocked = self::token_write_block( 'me' );
		if ( null !== $blocked ) {
			return $blocked;
		}
		$check = Neo_Pulse_App_Design_Surface_Live_View::assert_expected_owner( $user_id, $expected_email );
		if ( ! $check['ok'] ) {
			return self::error( $check['status'], $check['error'] );
		}
		$current = Neo_Pulse_App_Design_Surface_Store::get_user_design( $user_id );
		if ( null === $current ) {
			return self::error( 500, self::CORRUPT );
		}
		$result = Neo_Pulse_App_Design_Surface_Catalog::apply_patch( $current, $patch );
		if ( ! $result['ok'] ) {
			return self::error( 400, (string) $result['error'] );
		}
		Neo_Pulse_App_Design_Surface_Revisions::record( 'user:' . $user_id, $current, $user_id, 'Before patch' );
		Neo_Pulse_App_Design_Surface_Store::save_user_design( $user_id, $result['doc'] );
		return self::ok(
			array(
				'design'   => $result['doc'],
				'liveView' => Neo_Pulse_App_Design_Surface_Live_View::live_view_summary( $user_id, $result['doc'] ),
			)
		);
	}

	public static function reset_my_design( int $user_id, $confirm, $expected_email = null ): array {
		$blocked = self::token_write_block( 'me' );
		if ( null !== $blocked ) {
			return $blocked;
		}
		if ( true !== $confirm ) {
			return self::error( 400, 'Reset needs confirm: true.' );
		}
		$check = Neo_Pulse_App_Design_Surface_Live_View::assert_expected_owner( $user_id, $expected_email );
		if ( ! $check['ok'] ) {
			return self::error( $check['status'], $check['error'] );
		}
		$current = Neo_Pulse_App_Design_Surface_Store::get_user_design( $user_id );
		if ( is_array( $current ) ) {
			Neo_Pulse_App_Design_Surface_Revisions::record( 'user:' . $user_id, $current, $user_id, 'Before reset' );
		}
		$doc = Neo_Pulse_App_Design_Surface_Catalog::factory_user();
		Neo_Pulse_App_Design_Surface_Store::save_user_design( $user_id, $doc );
		return self::ok(
			array(
				'design'   => $doc,
				'liveView' => Neo_Pulse_App_Design_Surface_Live_View::live_view_summary( $user_id, $doc ),
			)
		);
	}

	public static function list_my_tokens( int $user_id ): array {
		$tokens = Neo_Pulse_App_Design_Surface_Store::list_tokens( $user_id );
		return self::ok( array( 'tokens' => $tokens, 'hasToken' => count( $tokens ) > 0 ) );
	}

	public static function issue_token( int $user_id, string $label = '', $allowed_targets = null ): array {
		$normalized = null;
		if ( null !== $allowed_targets ) {
			$parsed = Neo_Pulse_App_Design_Surface_Store::parse_write_targets( $allowed_targets );
			if ( ! $parsed['ok'] ) {
				return self::error( 400, (string) $parsed['error'] );
			}
			$normalized = $parsed['targets'];
		}
		$issued = Neo_Pulse_App_Design_Surface_Store::issue_token( $user_id, $label, $normalized );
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
		return self::ok( array( 'hasToken' => count( $tokens ) > 0, 'tokens' => $tokens ) );
	}

	public static function validate_patch( int $user_id, string $target, $patch ): array {
		$resolved = Neo_Pulse_App_Design_Surface_Live_View::resolve_target( $user_id, $target, false );
		if ( ! $resolved['ok'] ) {
			return self::error( $resolved['status'], $resolved['error'] );
		}
		$applied = Neo_Pulse_App_Design_Surface_Catalog::apply_patch( $resolved['doc'], $patch );
		if ( ! $applied['ok'] ) {
			return self::error( 400, (string) $applied['error'] );
		}
		return self::ok(
			array(
				'valid'    => true,
				'design'   => $applied['doc'],
				'contrast' => Neo_Pulse_App_Design_Surface_Presets::contrast_report( $applied['doc'] ),
			)
		);
	}

	public static function get_diff( int $user_id, string $target, string $against = 'factory' ): array {
		$resolved = Neo_Pulse_App_Design_Surface_Live_View::resolve_target( $user_id, $target, false );
		if ( ! $resolved['ok'] ) {
			return self::error( $resolved['status'], $resolved['error'] );
		}
		if ( 'factory' === $against || '' === $against ) {
			$base = str_starts_with( $target, 'brand:' )
				? Neo_Pulse_App_Design_Surface_Catalog::factory_agency()
				: Neo_Pulse_App_Design_Surface_Catalog::factory_user();
		} else {
			$base_res = Neo_Pulse_App_Design_Surface_Live_View::resolve_target( $user_id, $against, false );
			if ( ! $base_res['ok'] ) {
				return self::error( $base_res['status'], $base_res['error'] );
			}
			$base = $base_res['doc'];
		}
		return self::ok(
			array(
				'target'  => $target,
				'against' => '' === $against ? 'factory' : $against,
				'diff'    => Neo_Pulse_App_Design_Surface_Presets::diff( $base, $resolved['doc'] ),
			)
		);
	}

	public static function list_presets(): array {
		return self::ok( array( 'presets' => Neo_Pulse_App_Design_Surface_Presets::list_summaries() ) );
	}

	public static function apply_preset( int $user_id, string $target, string $preset_slug, $extra_patch = null, $expected_email = null ): array {
		$preset_patch = Neo_Pulse_App_Design_Surface_Presets::get_patch( sanitize_title( $preset_slug ) );
		if ( null === $preset_patch ) {
			return self::error( 404, 'Preset not found: ' . $preset_slug );
		}
		$resolved = Neo_Pulse_App_Design_Surface_Live_View::resolve_target( $user_id, $target, true, $expected_email );
		if ( ! $resolved['ok'] ) {
			return self::error( $resolved['status'], $resolved['error'] );
		}
		$applied = Neo_Pulse_App_Design_Surface_Catalog::apply_patch( $resolved['doc'], $preset_patch );
		if ( ! $applied['ok'] ) {
			return self::error( 400, (string) $applied['error'] );
		}
		$doc = $applied['doc'];
		if ( is_array( $extra_patch ) && array() !== $extra_patch ) {
			$extra = Neo_Pulse_App_Design_Surface_Catalog::apply_patch( $doc, $extra_patch );
			if ( ! $extra['ok'] ) {
				return self::error( 400, (string) $extra['error'] );
			}
			$doc = $extra['doc'];
		}
		return self::commit_target_doc( $user_id, $resolved, $doc, 'Preset: ' . sanitize_title( $preset_slug ) );
	}

	public static function clone_design( int $user_id, string $source, string $target, $expected_email = null ): array {
		$src = Neo_Pulse_App_Design_Surface_Live_View::resolve_target( $user_id, $source, false );
		if ( ! $src['ok'] ) {
			return self::error( $src['status'], $src['error'] );
		}
		$dst = Neo_Pulse_App_Design_Surface_Live_View::resolve_target( $user_id, $target, true, $expected_email );
		if ( ! $dst['ok'] ) {
			return self::error( $dst['status'], $dst['error'] );
		}
		return self::commit_target_doc( $user_id, $dst, $src['doc'], 'Cloned from ' . $source );
	}

	public static function list_history( int $user_id, string $target ): array {
		$resolved = Neo_Pulse_App_Design_Surface_Live_View::resolve_target( $user_id, $target, false );
		if ( ! $resolved['ok'] ) {
			return self::error( $resolved['status'], $resolved['error'] );
		}
		return self::ok(
			array(
				'target'    => $resolved['scope'],
				'revisions' => Neo_Pulse_App_Design_Surface_Revisions::list_for_target( $resolved['scope'] ),
			)
		);
	}

	public static function restore_revision( int $user_id, string $target, int $revision_id, $confirm, $expected_email = null ): array {
		if ( true !== $confirm ) {
			return self::error( 400, 'Restore needs confirm: true.' );
		}
		$resolved = Neo_Pulse_App_Design_Surface_Live_View::resolve_target( $user_id, $target, true, $expected_email );
		if ( ! $resolved['ok'] ) {
			return self::error( $resolved['status'], $resolved['error'] );
		}
		$doc = Neo_Pulse_App_Design_Surface_Revisions::get_for_target( $resolved['scope'], $revision_id );
		if ( null === $doc ) {
			return self::error( 404, 'Revision not found for this target.' );
		}
		return self::commit_target_doc( $user_id, $resolved, $doc, 'Restored revision #' . $revision_id );
	}

	public static function list_users( int $viewer_id ): array {
		if ( ! Neo_Pulse_App_Design_Surface_Store::is_owner_or_admin( $viewer_id ) ) {
			return self::error( 403, 'Only owners and admins can view other users designs.' );
		}
		return self::ok( array( 'users' => Neo_Pulse_App_Design_Surface_Store::list_users_visible_to( $viewer_id ) ) );
	}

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
				'user'     => array(
					'id'          => (int) $user['id'],
					'email'       => (string) $user['email'],
					'displayName' => (string) $user['display_name'],
				),
				'design'   => $doc,
				'liveView' => Neo_Pulse_App_Design_Surface_Live_View::live_view_summary( $target_id, $doc ),
				'readOnly' => true,
			)
		);
	}

	public static function list_brands(): array {
		return self::ok( array( 'brands' => Neo_Pulse_App_Design_Surface_Store::list_brands() ) );
	}

	public static function get_brand( string $slug ): array {
		$brand = Neo_Pulse_App_Design_Surface_Store::get_brand_by_slug( sanitize_title( $slug ) );
		if ( null === $brand ) {
			return self::error( 404, 'Brand not found or its stored design is invalid.' );
		}
		return self::ok( array( 'brand' => $brand ) );
	}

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
		$blocked = self::token_write_block( 'brand:' . $slug );
		if ( null !== $blocked ) {
			return $blocked;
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

	public static function patch_brand( int $viewer_id, string $slug, $patch ): array {
		if ( ! Neo_Pulse_App_Design_Surface_Store::is_owner_or_admin( $viewer_id ) ) {
			return self::error( 403, 'Only owners and admins can manage brand designs.' );
		}
		$brand = Neo_Pulse_App_Design_Surface_Store::get_brand_by_slug( sanitize_title( $slug ) );
		if ( null === $brand ) {
			return self::error( 404, 'Brand not found or its stored design is invalid.' );
		}
		$blocked = self::token_write_block( 'brand:' . (string) $brand['slug'] );
		if ( null !== $blocked ) {
			return $blocked;
		}
		$applied = Neo_Pulse_App_Design_Surface_Catalog::apply_patch( $brand['design'], $patch );
		if ( ! $applied['ok'] ) {
			return self::error( 400, (string) $applied['error'] );
		}
		Neo_Pulse_App_Design_Surface_Revisions::record( 'brand:' . $brand['slug'], $brand['design'], $viewer_id, 'Before patch' );
		Neo_Pulse_App_Design_Surface_Store::save_brand_design( (int) $brand['id'], $applied['doc'], $viewer_id );
		return self::get_brand( (string) $brand['slug'] );
	}

	public static function rename_brand( int $viewer_id, string $slug, $new_name ): array {
		if ( ! Neo_Pulse_App_Design_Surface_Store::is_owner_or_admin( $viewer_id ) ) {
			return self::error( 403, 'Only owners and admins can manage brand designs.' );
		}
		$brand = Neo_Pulse_App_Design_Surface_Store::get_brand_by_slug( sanitize_title( $slug ) );
		if ( null === $brand ) {
			return self::error( 404, 'Brand not found.' );
		}
		$blocked = self::token_write_block( 'brand:' . (string) $brand['slug'] );
		if ( null !== $blocked ) {
			return $blocked;
		}
		if ( ! empty( $brand['isDefault'] ) ) {
			return self::error( 400, 'The default Agency brand cannot be renamed.' );
		}
		$label = is_string( $new_name ) ? trim( sanitize_text_field( $new_name ) ) : '';
		$new_slug = sanitize_title( $label );
		if ( $label === '' || strlen( $label ) > 80 || $new_slug === '' ) {
			return self::error( 400, 'New brand name is required (1 to 80 characters).' );
		}
		if ( ! Neo_Pulse_App_Design_Surface_Store::rename_brand( (int) $brand['id'], $label, $new_slug, $viewer_id ) ) {
			return self::error( 409, 'A brand with that name already exists.' );
		}
		return self::get_brand( $new_slug );
	}

	public static function delete_brand( int $viewer_id, string $slug, $confirm ): array {
		if ( ! Neo_Pulse_App_Design_Surface_Store::is_owner_or_admin( $viewer_id ) ) {
			return self::error( 403, 'Only owners and admins can manage brand designs.' );
		}
		if ( true !== $confirm ) {
			return self::error( 400, 'Delete needs confirm: true.' );
		}
		$brand = Neo_Pulse_App_Design_Surface_Store::get_brand_by_slug( sanitize_title( $slug ) );
		if ( null === $brand ) {
			return self::error( 404, 'Brand not found.' );
		}
		$blocked = self::token_write_block( 'brand:' . (string) $brand['slug'] );
		if ( null !== $blocked ) {
			return $blocked;
		}
		if ( ! empty( $brand['isDefault'] ) ) {
			return self::error( 400, 'The default Agency brand cannot be deleted.' );
		}
		$agency = Neo_Pulse_App_Design_Surface_Store::get_brand_by_slug( Neo_Pulse_App_Design_Surface_Store::AGENCY_SLUG );
		if ( null === $agency ) {
			return self::error( 500, 'Default Agency brand is missing.' );
		}
		Neo_Pulse_App_Design_Surface_Store::delete_brand( (int) $brand['id'], (int) $agency['id'] );
		return self::ok( array( 'deleted' => (string) $brand['slug'] ) );
	}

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
		$blocked = self::token_write_block( 'brand:' . (string) $brand['slug'] );
		if ( null !== $blocked ) {
			return $blocked;
		}
		Neo_Pulse_App_Design_Surface_Revisions::record( 'brand:' . $brand['slug'], $brand['design'], $viewer_id, 'Before reset' );
		Neo_Pulse_App_Design_Surface_Store::save_brand_design(
			(int) $brand['id'],
			Neo_Pulse_App_Design_Surface_Catalog::factory_agency(),
			$viewer_id
		);
		return self::get_brand( (string) $brand['slug'] );
	}

	public static function list_assignments(): array {
		return self::ok( array( 'assignments' => Neo_Pulse_App_Design_Surface_Store::list_assignments() ) );
	}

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
		$blocked = self::token_write_block( 'brand:' . (string) $brand['slug'] );
		if ( null !== $blocked ) {
			return $blocked;
		}
		Neo_Pulse_App_Design_Surface_Store::assign_brand( $client, (int) $brand['id'], $viewer_id );
		return self::ok( array( 'clientSlug' => $client, 'brand' => $brand ) );
	}

	public static function unassign_brand( int $viewer_id, string $client_slug ): array {
		if ( ! Neo_Pulse_App_Design_Surface_Store::is_owner_or_admin( $viewer_id ) ) {
			return self::error( 403, 'Only owners and admins can assign client brands.' );
		}
		$client = sanitize_title( $client_slug );
		if ( $client === '' ) {
			return self::error( 400, 'clientSlug is required.' );
		}
		$current = Neo_Pulse_App_Design_Surface_Store::brand_for_client( $client );
		$blocked = self::token_write_block( 'brand:' . ( is_array( $current ) ? (string) $current['slug'] : Neo_Pulse_App_Design_Surface_Store::AGENCY_SLUG ) );
		if ( null !== $blocked ) {
			return $blocked;
		}
		Neo_Pulse_App_Design_Surface_Store::unassign_brand( $client );
		return self::ok( array( 'unassigned' => $client ) );
	}

	public static function bulk_assign_brand( int $viewer_id, $client_slugs, string $brand_slug ): array {
		if ( ! Neo_Pulse_App_Design_Surface_Store::is_owner_or_admin( $viewer_id ) ) {
			return self::error( 403, 'Only owners and admins can assign client brands.' );
		}
		if ( ! is_array( $client_slugs ) || array() === $client_slugs ) {
			return self::error( 400, 'clientSlugs must be a non-empty array.' );
		}
		$brand = Neo_Pulse_App_Design_Surface_Store::get_brand_by_slug( sanitize_title( $brand_slug ) );
		if ( null === $brand ) {
			return self::error( 404, 'Brand not found or its stored design is invalid.' );
		}
		$blocked = self::token_write_block( 'brand:' . (string) $brand['slug'] );
		if ( null !== $blocked ) {
			return $blocked;
		}
		$assigned = array();
		foreach ( $client_slugs as $raw ) {
			$client = is_string( $raw ) ? sanitize_title( $raw ) : '';
			if ( '' !== $client ) {
				Neo_Pulse_App_Design_Surface_Store::assign_brand( $client, (int) $brand['id'], $viewer_id );
				$assigned[] = $client;
			}
		}
		return self::ok( array( 'assigned' => $assigned, 'brand' => $brand ) );
	}

	public static function share_brand_for_client( string $client_slug ): array {
		$slug  = sanitize_title( $client_slug );
		$brand = Neo_Pulse_App_Design_Surface_Store::brand_for_client( $slug );
		$share_link_design = is_array( $brand ) ? (string) ( $brand['design']['brand']['shareLinkDesign'] ?? 'creator' ) : 'creator';
		if ( 'brand' !== $share_link_design ) {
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
		}
		if ( null === $brand ) {
			return self::error( 500, 'Brand design is missing or invalid.' );
		}
		return self::ok(
			array(
				'brand'  => array( 'slug' => $brand['slug'], 'name' => $brand['name'] ),
				'design' => $brand['design'],
			)
		);
	}

	/**
	 * @param array<string,mixed> $resolved
	 * @param array<string,mixed> $doc
	 * @return array{status:int,body:array<string,mixed>}
	 */
	private static function commit_target_doc( int $viewer_id, array $resolved, array $doc, string $note ): array {
		Neo_Pulse_App_Design_Surface_Revisions::record( (string) $resolved['scope'], $resolved['doc'], $viewer_id, $note );
		if ( 'user' === $resolved['kind'] ) {
			Neo_Pulse_App_Design_Surface_Store::save_user_design( (int) $resolved['userId'], $doc );
			return self::ok(
				array(
					'design'   => $doc,
					'liveView' => Neo_Pulse_App_Design_Surface_Live_View::live_view_summary( (int) $resolved['userId'], $doc ),
				)
			);
		}
		Neo_Pulse_App_Design_Surface_Store::save_brand_design( (int) $resolved['brand']['id'], $doc, $viewer_id );
		return self::get_brand( (string) $resolved['brand']['slug'] );
	}

	private static function token_write_block( string $target ): ?array {
		$denied = Neo_Pulse_App_Design_Surface_Store::token_write_denied( $target );
		if ( null === $denied ) {
			return null;
		}
		return self::error( 403, $denied );
	}

	private static function ok( array $body ): array {
		return array( 'status' => 200, 'body' => array_merge( array( 'ok' => true ), $body ) );
	}

	private static function error( int $status, string $message ): array {
		return array( 'status' => $status, 'body' => array( 'ok' => false, 'error' => $message ) );
	}
}
