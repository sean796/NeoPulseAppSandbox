<?php
/**
 * Skill run tools for Pulse Assist Build.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Pulse_Assist_Action_Tools_Skills {

	public static function is_skills_tool( string $tool_id ): bool {
		return sanitize_key( $tool_id ) === 'skills_semrush_safe_fix_run';
	}

	/**
	 * @param array<string,mixed> $args
	 * @param array<string,mixed> $body
	 * @return array<string,mixed>
	 */
	public static function run( string $tool_id, array $args, array $body, int $user_id ): array {
		if ( ! self::is_skills_tool( $tool_id ) ) {
			return array( 'ok' => false, 'error' => 'Unknown skills tool.' );
		}
		if ( $user_id <= 0 ) {
			return array( 'ok' => false, 'error' => 'Sign in to run Semrush Safe Fix.' );
		}
		$site_id = isset( $args['siteId'] ) ? sanitize_text_field( (string) $args['siteId'] ) : '';
		if ( $site_id === '' && ! empty( $args['wordpressSiteId'] ) ) {
			$site_id = sanitize_text_field( (string) $args['wordpressSiteId'] );
		}
		$team_id = 0;
		if ( isset( $body['team_context'] ) && is_array( $body['team_context'] ) ) {
			$team_id = (int) ( $body['team_context']['teamId'] ?? 0 );
		}
		if ( $team_id <= 0 ) {
			return array( 'ok' => false, 'error' => 'Team context is required to run Semrush Safe Fix.' );
		}
		$started = Neo_Pulse_App_Semrush_Safe_Fix_Runner::start(
			array(
				'source' => 'pulse_assist',
				'siteId' => $site_id,
				'teamId' => $team_id,
				'userId' => $user_id,
				'site'   => array(
					'id'                        => $site_id,
					'name'                      => trim( (string) ( $args['siteName'] ?? '' ) ),
					'siteUrl'                   => trim( (string) ( $args['siteUrl'] ?? ( $body['siteUrl'] ?? '' ) ) ),
					'semrushSiteAuditProjectId' => trim( (string) ( $args['semrushSiteAuditProjectId'] ?? '' ) ),
				),
			)
		);
		if ( empty( $started['ok'] ) || empty( $started['runId'] ) ) {
			return array(
				'ok'    => false,
				'error' => (string) ( $started['error'] ?? 'Could not start Semrush Safe Fix.' ),
			);
		}
		return array(
			'ok'     => true,
			'runId'  => (int) $started['runId'],
			'siteId' => (string) ( $started['siteId'] ?? $site_id ),
			'note'   => 'Semrush Safe Fix queued. Finish runs on the Hub runner.',
		);
	}
}
