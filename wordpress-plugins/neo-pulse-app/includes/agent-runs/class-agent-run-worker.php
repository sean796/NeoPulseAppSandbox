<?php
/**
 * Server-side agent run worker (one bounded tick per run).
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Agent_Run_Worker {

	const LOCK_TTL = 300;

	public static function process_pending_runs(): void {
		Neo_Pulse_App_Agent_Runs_Store::install_tables();
		$runs = Neo_Pulse_App_Agent_Runs_Store::list_server_worker_runs( 5 );
		foreach ( $runs as $run ) {
			if ( ! is_array( $run ) ) {
				continue;
			}
			self::process_run_tick( $run );
		}
	}

	/**
	 * @param array<string,mixed> $run
	 */
	public static function process_run_tick( array $run, bool $force = false ): void {
		@set_time_limit( 900 );
		Neo_Pulse_App_Agent_Runs_Store::install_tables();
		$run_id  = (int) ( $run['id'] ?? 0 );
		$team_id = (int) ( $run['teamId'] ?? 0 );
		if ( $run_id <= 0 || $team_id <= 0 ) {
			return;
		}

		if ( in_array( (string) ( $run['status'] ?? '' ), array( 'done', 'failed', 'cancelled' ), true ) ) {
			return;
		}

		$lock_key = 'neo_pulse_agent_run_lock_' . $run_id;
		if ( $force ) {
			delete_transient( $lock_key );
		} elseif ( get_transient( $lock_key ) ) {
			return;
		}
		set_transient( $lock_key, '1', self::LOCK_TTL );

		try {
			$fresh = Neo_Pulse_App_Agent_Runs_Store::get_run( $team_id, $run_id, true );
			if (
				! is_array( $fresh )
				|| in_array( (string) ( $fresh['status'] ?? '' ), array( 'done', 'failed', 'cancelled' ), true )
			) {
				return;
			}
			$run = $fresh;

			if ( (string) ( $run['status'] ?? '' ) === 'queued' ) {
				Neo_Pulse_App_Agent_Runs_Store::patch_run(
					$team_id,
					$run_id,
					array( 'status' => 'running' )
				);
				$run = Neo_Pulse_App_Agent_Runs_Store::get_run( $team_id, $run_id, true );
				if ( ! $run ) {
					return;
				}
			}

			$recipe = sanitize_key( (string) ( $run['recipeKey'] ?? '' ) );
			if ( $recipe === 'post_creator' && class_exists( 'Neo_Pulse_App_Agent_Run_Harness_Post_Creator' ) ) {
				Neo_Pulse_App_Agent_Run_Harness_Post_Creator::tick( $team_id, $run );
			}
			if ( $recipe === 'local_dominator_export' && class_exists( 'Neo_Pulse_App_Agent_Run_Harness_Local_Dominator_Export' ) ) {
				Neo_Pulse_App_Agent_Run_Harness_Local_Dominator_Export::tick( $team_id, $run );
			}
			if ( $recipe === 'semrush_safe_fix' && class_exists( 'Neo_Pulse_App_Semrush_Safe_Fix_Runner' ) ) {
				Neo_Pulse_App_Semrush_Safe_Fix_Runner::resume( $run );
			}
			if ( $recipe === 'posts_content_gap_check' && class_exists( 'Neo_Pulse_App_Posts_Content_Gap_Runner' ) ) {
				Neo_Pulse_App_Posts_Content_Gap_Runner::resume( $run );
			}
			if ( $recipe === 'editorial_content_audit' && class_exists( 'Neo_Pulse_App_Editorial_Content_Audit_Runner' ) ) {
				Neo_Pulse_App_Editorial_Content_Audit_Runner::resume( $run );
			}
			if ( $recipe === 'fact_checker' && class_exists( 'Neo_Pulse_App_Fact_Checker_Runner' ) ) {
				Neo_Pulse_App_Fact_Checker_Runner::resume( $run );
			}
			if ( $recipe === 'html_proof' && class_exists( 'Neo_Pulse_App_Html_Proof_Runner' ) ) {
				Neo_Pulse_App_Html_Proof_Runner::resume( $run );
			}
			if ( $recipe === 'aiseo_blog_audit' && class_exists( 'Neo_Pulse_App_Aiseo_Audit_Runner' ) ) {
				Neo_Pulse_App_Aiseo_Audit_Runner::resume( $run );
			}
			if ( $recipe === 'originality_authority' && class_exists( 'Neo_Pulse_App_Originality_Authority_Runner' ) ) {
				Neo_Pulse_App_Originality_Authority_Runner::resume( $run );
			}
			if ( $recipe === 'cannibalization_audit' && class_exists( 'Neo_Pulse_App_Cannibalization_Audit_Runner' ) ) {
				Neo_Pulse_App_Cannibalization_Audit_Runner::resume( $run );
			}
			if ( $recipe === 'nap_contact_link_check' && class_exists( 'Neo_Pulse_App_Nap_Contact_Link_Check_Runner' ) ) {
				Neo_Pulse_App_Nap_Contact_Link_Check_Runner::resume( $run );
			}
			if ( $recipe === 'hunter_douglas_sitemap_optimizer' && class_exists( 'Neo_Pulse_App_Hd_Sitemap_Runner' ) ) {
				Neo_Pulse_App_Hd_Sitemap_Runner::resume( $run );
			}
		} catch ( Exception $e ) {
			Neo_Pulse_App_Agent_Runs_Store::patch_run(
				$team_id,
				$run_id,
				array(
					'status'       => 'failed',
					'errorMessage' => $e->getMessage(),
					'step'         => array(
						'label'    => $e->getMessage(),
						'status'   => 'error',
						'stepKey'  => 'error',
					),
				)
			);
		} finally {
			delete_transient( $lock_key );
		}
	}
}
