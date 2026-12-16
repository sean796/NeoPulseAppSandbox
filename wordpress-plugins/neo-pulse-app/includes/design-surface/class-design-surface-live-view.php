<?php
/**
 * Canonical per-user Live View identity, summary, and target resolution.
 * One resolver for service, widget ops, custom widgets, layout presets, and MCP.
 * Design data only. Never reads or writes report, client, or integration data.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Design_Surface_Live_View {

	public const SCOPE_FACTORY = 'factory';
	public const SCOPE_USER    = 'user';
	public const SCOPE_BRAND   = 'brand';

	/**
	 * Owner profile for a Pulse user id. Email/displayName come from Teams when available.
	 *
	 * @return array{userId:int,email:string,displayName:string}
	 */
	public static function owner_profile( int $user_id ): array {
		$email = '';
		$name  = '';
		if ( $user_id > 0 && class_exists( 'Neo_Pulse_App_Teams_Store' ) ) {
			$user = Neo_Pulse_App_Teams_Store::get_user_by_id( $user_id );
			if ( is_array( $user ) ) {
				$email = strtolower( trim( (string) ( $user['email'] ?? '' ) ) );
				$name  = trim( (string) ( $user['display_name'] ?? '' ) );
			}
		}
		return array(
			'userId'      => $user_id,
			'email'       => $email,
			'displayName' => $name,
		);
	}

	/**
	 * Compact Live View summary for Settings UI and agent orientation.
	 *
	 * @param array<string,mixed> $doc
	 * @return array<string,mixed>
	 */
	public static function live_view_summary( int $user_id, array $doc, string $scope = self::SCOPE_USER ): array {
		$owner              = self::owner_profile( $user_id );
		$widgets            = is_array( $doc['widgets'] ?? null ) ? $doc['widgets'] : array();
		$custom             = is_array( $doc['customWidgets'] ?? null ) ? $doc['customWidgets'] : array();
		$customized_surfaces = array_values(
			array_filter(
				array_keys( $widgets ),
				static function ( $sid ) use ( $widgets ): bool {
					return is_string( $sid ) && is_array( $widgets[ $sid ] ?? null );
				}
			)
		);
		return array(
			'scope'               => $scope,
			'owner'               => $owner,
			'customizedSurfaces'  => $customized_surfaces,
			'customizedSurfaceCount' => count( $customized_surfaces ),
			'customWidgetCount'   => count( $custom ),
			'hasCustomizations'   => count( $customized_surfaces ) > 0 || count( $custom ) > 0,
			'isolation'           => array(
				'writesOwnRowOnly'      => true,
				'otherUsersReadOnly'    => true,
				'factoryImmutable'      => true,
				'expectedUserEmailHint' => 'Pass expectedUserEmail on writes so the server rejects the wrong dsn_ token.',
			),
		);
	}

	/**
	 * Fail closed when expectedUserEmail is provided and does not match the authenticated owner.
	 *
	 * @param mixed $expected_email
	 * @return array{ok:true}|array{ok:false,status:int,error:string}
	 */
	public static function assert_expected_owner( int $viewer_id, $expected_email ): array {
		if ( null === $expected_email || false === $expected_email || '' === $expected_email ) {
			return array( 'ok' => true );
		}
		if ( ! is_string( $expected_email ) ) {
			return array( 'ok' => false, 'status' => 400, 'error' => 'expectedUserEmail must be a string email.' );
		}
		$want = strtolower( trim( $expected_email ) );
		$email_ok = function_exists( 'is_email' ) ? (bool) is_email( $want ) : (bool) filter_var( $want, FILTER_VALIDATE_EMAIL );
		if ( $want === '' || ! $email_ok ) {
			return array( 'ok' => false, 'status' => 400, 'error' => 'expectedUserEmail must be a valid email.' );
		}
		$owner = self::owner_profile( $viewer_id );
		if ( $owner['email'] === '' ) {
			return array(
				'ok'     => false,
				'status' => 403,
				'error'  => 'Cannot verify Live View owner email for this token. Refuse the write.',
			);
		}
		if ( $owner['email'] !== $want ) {
			return array(
				'ok'     => false,
				'status' => 403,
				'error'  => 'expectedUserEmail does not match the authenticated Live View owner (' . $owner['email'] . '). Wrong dsn_ token for this requester.',
			);
		}
		return array( 'ok' => true );
	}

	/**
	 * Unified target resolution for me / brand:<slug> / user:<id>.
	 *
	 * @return array{ok:true,kind:'user'|'brand',doc:array<string,mixed>,userId?:int,brand?:array<string,mixed>,scope:string}|array{ok:false,status:int,error:string}
	 */
	public static function resolve_target( int $viewer_id, string $target, bool $for_write, $expected_email = null ): array {
		if ( $for_write ) {
			$denied = Neo_Pulse_App_Design_Surface_Store::token_write_denied( $target );
			if ( null !== $denied ) {
				return array( 'ok' => false, 'status' => 403, 'error' => $denied );
			}
			$check = self::assert_expected_owner( $viewer_id, $expected_email );
			if ( ! $check['ok'] ) {
				return $check;
			}
		}

		$t = trim( $target );
		if ( '' === $t || 'me' === $t ) {
			$doc = Neo_Pulse_App_Design_Surface_Store::get_user_design( $viewer_id );
			if ( null === $doc ) {
				return array( 'ok' => false, 'status' => 500, 'error' => 'Stored design is invalid. Use reset to factory to replace it.' );
			}
			return array(
				'ok'     => true,
				'kind'   => 'user',
				'doc'    => $doc,
				'userId' => $viewer_id,
				'scope'  => 'user:' . $viewer_id,
			);
		}
		if ( str_starts_with( $t, 'brand:' ) ) {
			if ( $for_write && ! Neo_Pulse_App_Design_Surface_Store::is_owner_or_admin( $viewer_id ) ) {
				return array( 'ok' => false, 'status' => 403, 'error' => 'Only owners and admins can edit brand layouts.' );
			}
			$slug  = sanitize_title( substr( $t, 6 ) );
			$brand = Neo_Pulse_App_Design_Surface_Store::get_brand_by_slug( $slug );
			if ( null === $brand ) {
				return array( 'ok' => false, 'status' => 404, 'error' => 'Brand not found.' );
			}
			return array(
				'ok'    => true,
				'kind'  => 'brand',
				'doc'   => $brand['design'],
				'brand' => $brand,
				'scope' => 'brand:' . $brand['slug'],
			);
		}
		if ( str_starts_with( $t, 'user:' ) ) {
			if ( $for_write ) {
				return array( 'ok' => false, 'status' => 403, 'error' => 'Other users Live Views are read-only. Use that user\'s own dsn_ token with target "me".' );
			}
			$uid = (int) substr( $t, 5 );
			if ( $uid <= 0 || ! Neo_Pulse_App_Design_Surface_Store::viewer_can_see_user( $viewer_id, $uid ) ) {
				return array( 'ok' => false, 'status' => 403, 'error' => 'You cannot view that user Live View.' );
			}
			$doc = Neo_Pulse_App_Design_Surface_Store::get_user_design( $uid );
			if ( null === $doc ) {
				return array( 'ok' => false, 'status' => 500, 'error' => 'Stored design is invalid.' );
			}
			return array(
				'ok'     => true,
				'kind'   => 'user',
				'doc'    => $doc,
				'userId' => $uid,
				'scope'  => 'user:' . $uid,
			);
		}
		return array( 'ok' => false, 'status' => 400, 'error' => 'Target must be "me", "brand:<slug>", or "user:<id>".' );
	}

	/**
	 * Isolation rules returned to agents in get_agent_design_guide.
	 *
	 * @return array<string,mixed>
	 */
	public static function isolation_rules(): array {
		return array(
			'layers' => array(
				'factory' => 'Shared default UI in design-surface-factory.json and design-surface-widgets.json. Never mutate for one teammate.',
				'user'    => 'Per-user Live View in neo_pulse_design_user. Each dsn_ token writes only its owner row via target "me".',
				'brand'   => 'Client share designs in neo_pulse_design_brands. Owner/admin writes only. Never a logged-in user Live View.',
			),
			'writeRules' => array(
				'Use target "me" with the requester\'s own dsn_ token.',
				'Pass expectedUserEmail matching the Slack requester so the wrong token fails closed with 403.',
				'target "user:<id>" is read-only forever.',
				'Do not edit factory components, hardcode teammate emails in UI, or write brand designs for a personal Live View request.',
			),
			'slackRouting' => array(
				'Classify the requester email first.',
				'If one teammate asks for UI changes, update only that teammate\'s Live View.',
				'If scope is ambiguous, stop and clarify before any write.',
			),
		);
	}
}
