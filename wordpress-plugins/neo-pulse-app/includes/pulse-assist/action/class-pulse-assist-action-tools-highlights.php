<?php
/**
 * Highlight reads for Pulse Assist from Hub snapshots.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Pulse_Assist_Action_Tools_Highlights {

	public static function is_highlights_tool( string $tool_id ): bool {
		return in_array(
			sanitize_key( $tool_id ),
			array( 'highlights_portfolio_brief', 'highlights_site_callouts', 'highlights_changelog' ),
			true
		);
	}

	/**
	 * @param array<string,mixed> $args
	 * @param array<string,mixed> $body
	 * @return array<string,mixed>
	 */
	public static function run( string $tool_id, array $args, array $body, int $user_id ): array {
		switch ( sanitize_key( $tool_id ) ) {
			case 'highlights_portfolio_brief':
				return self::portfolio_brief();
			case 'highlights_site_callouts':
				return self::site_callouts( $args );
			case 'highlights_changelog':
				return self::changelog();
			default:
				return array( 'ok' => false, 'error' => 'Unknown highlights tool.' );
		}
	}

	/**
	 * @return array<string,mixed>
	 */
	private static function portfolio_brief(): array {
		$snapshot = Neo_Pulse_App_Organic_Dashboard_White_Label::read_overview_brief_snapshot();
		if ( ! is_array( $snapshot ) ) {
			return array(
				'ok'    => false,
				'error' => 'Reporting Overview brief has not been saved on the Hub yet.',
			);
		}
		$brief = $snapshot['brief'];
		return array(
			'ok'          => true,
			'generatedAt' => (string) ( $snapshot['generatedAt'] ?? '' ),
			'headline'    => (string) ( $brief['headline'] ?? '' ),
			'summary'     => (string) ( $brief['summary'] ?? $brief['executiveSummary'] ?? '' ),
			'brief'       => $brief,
		);
	}

	/**
	 * @param array<string,mixed> $args
	 * @return array<string,mixed>
	 */
	private static function site_callouts( array $args ): array {
		$snapshot = Neo_Pulse_App_Organic_Dashboard_White_Label::read_overview_brief_snapshot();
		if ( ! is_array( $snapshot ) ) {
			return array(
				'ok'    => false,
				'error' => 'Reporting Overview brief has not been saved on the Hub yet.',
			);
		}
		$brief    = $snapshot['brief'];
		$callouts = isset( $brief['siteCallouts'] ) && is_array( $brief['siteCallouts'] ) ? $brief['siteCallouts'] : array();
		$site_id  = isset( $args['siteId'] ) ? sanitize_text_field( (string) $args['siteId'] ) : '';
		if ( $site_id !== '' ) {
			$filtered = array();
			foreach ( $callouts as $row ) {
				if ( is_array( $row ) && (string) ( $row['siteId'] ?? '' ) === $site_id ) {
					$filtered[] = $row;
				}
			}
			$callouts = $filtered;
		}
		return array(
			'ok'       => true,
			'callouts' => $callouts,
		);
	}

	/**
	 * @return array<string,mixed>
	 */
	private static function changelog(): array {
		if ( ! class_exists( 'Neo_Pulse_App_Changelog_Route_Handlers' ) ) {
			return array( 'ok' => false, 'error' => 'Changelog store is not available.' );
		}
		$payload = Neo_Pulse_App_Changelog_Route_Handlers::payload();
		$entries = isset( $payload['entries'] ) && is_array( $payload['entries'] ) ? array_slice( $payload['entries'], 0, 8 ) : array();
		return array(
			'ok'      => true,
			'entries' => $entries,
		);
	}
}
