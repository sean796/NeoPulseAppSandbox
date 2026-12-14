<?php
/**
 * Authenticated HTTP endpoint for the SEO Outcome Attribution Ledger.
 *
 * Routes:
 * - POST /api/seo-outcomes/record
 * - POST /api/seo-outcomes/score
 * - POST /api/seo-outcomes/playbooks
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Seo_Outcomes_Endpoint {

	/**
	 * @param string              $subpath Path after seo-outcomes/
	 * @param string              $method  HTTP method
	 * @param array<string,mixed> $body    Decoded JSON body
	 */
	public static function dispatch_http( string $subpath, string $method, array $body ): void {
		$user = Neo_Pulse_App_Auth_Session::require_user();
		if ( ! $user ) {
			Neo_Pulse_App_Api_Dispatcher::send_json( array( 'ok' => false, 'error' => 'Unauthorized' ), 401 );
			return;
		}

		$subpath = trim( $subpath, '/' );
		if ( strtoupper( $method ) !== 'POST' ) {
			Neo_Pulse_App_Api_Dispatcher::send_json( array( 'ok' => false, 'error' => 'Method not allowed' ), 405 );
			return;
		}

		if ( $subpath === 'record' ) {
			$res = Neo_Pulse_App_Seo_Outcomes_Store::record_outcome( $body );
			Neo_Pulse_App_Api_Dispatcher::send_json( $res, ! empty( $res['ok'] ) ? 200 : 400 );
			return;
		}

		if ( $subpath === 'list' ) {
			$res = Neo_Pulse_App_Seo_Outcomes_Store::list_outcomes_for_site( $body );
			Neo_Pulse_App_Api_Dispatcher::send_json( $res, ! empty( $res['ok'] ) ? 200 : 400 );
			return;
		}

		if ( $subpath === 'site-evidence' ) {
			$res = Neo_Pulse_App_Seo_Outcomes_Store::get_site_evidence( $body );
			Neo_Pulse_App_Api_Dispatcher::send_json( $res, ! empty( $res['ok'] ) ? 200 : 400 );
			return;
		}

		if ( $subpath === 'highlight-work-evidence' ) {
			$res = Neo_Pulse_App_Seo_Outcomes_Highlight_Work::get_evidence( $body );
			Neo_Pulse_App_Api_Dispatcher::send_json( $res, ! empty( $res['ok'] ) ? 200 : 400 );
			return;
		}

		if ( $subpath === 'score' ) {
			$res = Neo_Pulse_App_Seo_Outcomes_Store::score_outcomes( $body );
			Neo_Pulse_App_Api_Dispatcher::send_json( $res, ! empty( $res['ok'] ) ? 200 : 400 );
			return;
		}

		if ( $subpath === 'playbooks' ) {
			$res = Neo_Pulse_App_Seo_Outcomes_Store::get_top_playbooks( $body );
			Neo_Pulse_App_Api_Dispatcher::send_json( $res, 200 );
			return;
		}

		if ( $subpath === 'win-rates' ) {
			$res = Neo_Pulse_App_Seo_Outcomes_Store::get_win_rates();
			Neo_Pulse_App_Api_Dispatcher::send_json( $res, 200 );
			return;
		}

		if ( $subpath === 'rollbacks' ) {
			$res = Neo_Pulse_App_Seo_Outcomes_Store::get_rollback_candidates();
			Neo_Pulse_App_Api_Dispatcher::send_json( $res, 200 );
			return;
		}

		if ( $subpath === 'competitors' ) {
			$res = Neo_Pulse_App_Seo_Outcomes_Store::handle_competitors( $body );
			Neo_Pulse_App_Api_Dispatcher::send_json( $res, ! empty( $res['ok'] ) ? 200 : 400 );
			return;
		}

		Neo_Pulse_App_Api_Dispatcher::send_json(
			array( 'ok' => false, 'error' => 'Not found', 'path' => 'seo-outcomes/' . $subpath ),
			404
		);
	}
}
