<?php
/**
 * NAP contact link check runner: scan posts and apply tel/mailto fixes.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Nap_Contact_Link_Check_Runner {

	const RECIPE_KEY = 'nap_contact_link_check';
	const AGENT_ID   = 'content.nap.contact-links';

	/**
	 * @return array<string,mixed>
	 */
	public static function run_scheduled(): array {
		$schedule = Neo_Pulse_App_Nap_Contact_Link_Check_Schedule::load();
		if ( empty( $schedule['enabled'] ) ) {
			return array( 'ok' => true, 'skipped' => true, 'reason' => 'not_due' );
		}
		if ( ! Neo_Pulse_App_Nap_Contact_Link_Check_Schedule::is_library_enabled() ) {
			return array( 'ok' => true, 'skipped' => true, 'reason' => 'library_disabled' );
		}
		$results = array();
		foreach ( self::sites_for_run( '' ) as $site ) {
			$due = Neo_Pulse_App_Skill_Run_Schedule::due_for_site( $site, self::AGENT_ID );
			if ( empty( $due['due'] ) ) {
				continue;
			}
			$id = (string) ( $site['id'] ?? '' );
			try {
				$results[] = self::run(
					array(
						'source' => 'scheduled',
						'siteId' => $id,
					)
				);
			} catch ( Throwable $e ) {
				$results[] = array( 'ok' => false, 'error' => $e->getMessage() );
			}
			Neo_Pulse_App_Skill_Run_Schedule::stamp( $id, self::AGENT_ID, (string) ( $due['runKey'] ?? '' ) );
		}
		if ( $results === array() ) {
			return array( 'ok' => true, 'skipped' => true, 'reason' => 'not_due' );
		}
		return array( 'ok' => true, 'results' => $results );
	}

	/**
	 * @param array{source?:string,siteId?:string,teamId?:int,userId?:int,site?:array<string,mixed>} $opts
	 * @return array<string,mixed>
	 */
	public static function start( array $opts = array() ): array {
		$resolved = self::resolve_run_context( $opts );
		if ( empty( $resolved['ok'] ) ) {
			return $resolved;
		}
		$site = $resolved['site'];
		$run  = self::create_site_run(
			$site,
			array(
				'source' => (string) $resolved['source'],
				'teamId' => (int) $resolved['teamId'],
				'userId' => (int) $resolved['userId'],
			)
		);
		if ( empty( $run['ok'] ) || empty( $run['runId'] ) ) {
			return $run;
		}
		Neo_Pulse_App_Agent_Runs_Store::patch_run(
			(int) $resolved['teamId'],
			(int) $run['runId'],
			array(
				'plan' => array(
					'executionMode'       => 'server',
					'napContactLinkCheck' => array(
						'source' => (string) $resolved['source'],
						'teamId' => (int) $resolved['teamId'],
						'userId' => (int) $resolved['userId'],
						'siteId' => (string) ( $site['id'] ?? '' ),
						'site'   => $site,
					),
				),
			)
		);
		return array(
			'ok'     => true,
			'runId'  => (int) $run['runId'],
			'source' => (string) $resolved['source'],
			'teamId' => (int) $resolved['teamId'],
			'userId' => (int) $resolved['userId'],
			'siteId' => (string) ( $site['id'] ?? '' ),
			'site'   => $site,
		);
	}

	/**
	 * @param array<string,mixed> $run
	 */
	public static function resume( array $run ): void {
		$status = (string) ( $run['status'] ?? '' );
		if ( ! in_array( $status, array( 'queued', 'running' ), true ) ) {
			return;
		}
		$fresh = Neo_Pulse_App_Agent_Runs_Store::get_run( (int) ( $run['teamId'] ?? 0 ), (int) ( $run['id'] ?? 0 ), false );
		if ( is_array( $fresh ) ) {
			$run = $fresh;
		}
		if ( (string) ( $run['status'] ?? '' ) === 'cancelled' ) {
			return;
		}
		$plan  = isset( $run['plan'] ) && is_array( $run['plan'] ) ? $run['plan'] : array();
		$saved = isset( $plan['napContactLinkCheck'] ) && is_array( $plan['napContactLinkCheck'] ) ? $plan['napContactLinkCheck'] : array();
		$site  = isset( $saved['site'] ) && is_array( $saved['site'] ) ? $saved['site'] : array();
		if ( empty( $site['id'] ) && empty( $site['siteUrl'] ) ) {
			return;
		}
		self::finish(
			array(
				'runId'  => (int) ( $run['id'] ?? 0 ),
				'teamId' => (int) ( $saved['teamId'] ?? $run['teamId'] ?? 0 ),
				'userId' => (int) ( $saved['userId'] ?? 0 ),
				'source' => (string) ( $saved['source'] ?? 'pulse_assist' ),
				'siteId' => (string) ( $saved['siteId'] ?? $site['id'] ?? '' ),
				'site'   => $site,
			)
		);
	}

	/**
	 * @param array<string,mixed> $started
	 * @return array<string,mixed>
	 */
	public static function finish( array $started ): array {
		$run_id  = (int) ( $started['runId'] ?? 0 );
		$team_id = (int) ( $started['teamId'] ?? 0 );
		$site_id = trim( (string) ( $started['siteId'] ?? '' ) );
		$site    = isset( $started['site'] ) && is_array( $started['site'] ) ? $started['site'] : array();
		if ( $run_id <= 0 || $team_id <= 0 || $site_id === '' ) {
			return array( 'ok' => false, 'error' => 'Missing started run context' );
		}
		$lock = 'neo_pulse_nap_contact_link_check_finish_' . $run_id;
		if ( get_transient( $lock ) ) {
			return array( 'ok' => true, 'runId' => $run_id, 'busy' => true );
		}
		set_transient( $lock, '1', 900 );
		if ( function_exists( 'ignore_user_abort' ) ) {
			ignore_user_abort( true );
		}
		@set_time_limit( 900 );

		try {
			if ( Neo_Pulse_App_Agent_Runs_Store::is_cancelled( $team_id, $run_id ) ) {
				return array( 'ok' => true, 'runId' => $run_id, 'cancelled' => true );
			}

			self::step( $team_id, $run_id, 'scan', 'Scanning site content for contact links...', 'running' );
			$result = Neo_Pulse_App_Nap_Contact_Link_Check_Pipeline::run( $site );
			if ( is_wp_error( $result ) ) {
				return self::fail_run( $team_id, $run_id, $result->get_error_message(), 4 );
			}

			$applied_count = count( $result['applied'] ?? array() );
			$failed_count  = count( $result['failed'] ?? array() );
			$issue_count   = (int) ( $result['issueCount'] ?? 0 );
			$goal_met      = ! empty( $result['goalMet'] ) && $failed_count === 0;

			$scanned = (int) ( $result['postCount'] ?? 0 );
			if ( $applied_count === 0 && $failed_count === 0 ) {
				$summary = 'Scanned ' . $scanned . ' items. No contact links were changed.';
			} else {
				$summary = 'Updated ' . $applied_count . ' page(s); ' . $issue_count . ' link change(s).';
				if ( $failed_count > 0 ) {
					$summary .= ' ' . $failed_count . ' page(s) failed to save.';
				}
			}

			self::step( $team_id, $run_id, 'sheet', 'Writing results spreadsheet...', 'running' );
			$site_name = trim( (string) ( $site['name'] ?? '' ) );
			if ( $site_name === '' && class_exists( 'Neo_Pulse_App_Editorial_Content_Audit_Worker' ) ) {
				$site_name = Neo_Pulse_App_Editorial_Content_Audit_Worker::public_name( $site );
			}
			$sheet       = Neo_Pulse_App_Nap_Contact_Link_Check_Sheet::write( $site_name, $run_id, $result );
			$sheet_link  = ! empty( $sheet['ok'] ) ? trim( (string) ( $sheet['sheetLink'] ?? '' ) ) : '';
			$folder_link = trim( (string) ( $sheet['folderLink'] ?? '' ) );
			$sheet_error = $sheet_link !== '' ? '' : (string) ( $sheet['error'] ?? 'Could not write the results spreadsheet' );
			$summary    .= $sheet_link !== ''
				? ' Results spreadsheet ready.'
				: ( ' Results spreadsheet failed: ' . $sheet_error );

			$sheet_result = array(
				'googleDriveWebViewLink'       => $sheet_link,
				'googleDriveSheetWebViewLink'  => $sheet_link,
				'googleDriveFolderWebViewLink' => $folder_link,
				'sheetError'                   => $sheet_error,
				'postCount'                    => $scanned,
				'issueCount'                   => $issue_count,
				'appliedCount'                 => $applied_count,
				'failedCount'                  => $failed_count,
				'applied'                      => $result['applied'] ?? array(),
				'failed'                       => $result['failed'] ?? array(),
				'summary'                      => $summary,
			);

			if ( $failed_count > 0 && $applied_count === 0 ) {
				return self::fail_run(
					$team_id,
					$run_id,
					$summary,
					6,
					$sheet_result
				);
			}

			self::step( $team_id, $run_id, 'complete', $summary, 'done' );
			Neo_Pulse_App_Agent_Runs_Store::patch_run(
				$team_id,
				$run_id,
				array(
					'status' => 'done',
					'result' => array_merge(
						array(
							'executionMode' => 'server',
							'goalMet'       => $goal_met,
						),
						$sheet_result
					),
					'step'   => array(
						'label'   => $summary,
						'status'  => 'done',
						'stepKey' => 'complete',
					),
				)
			);

			return array(
				'ok'           => true,
				'runId'        => $run_id,
				'goalMet'      => $goal_met,
				'appliedCount' => $applied_count,
				'issueCount'   => $issue_count,
			);
		} finally {
			delete_transient( $lock );
		}
	}

	/**
	 * @param array{source?:string,siteId?:string,teamId?:int,userId?:int,site?:array<string,mixed>} $opts
	 * @return array<string,mixed>
	 */
	public static function run( array $opts = array() ): array {
		$started = self::start( $opts );
		if ( empty( $started['ok'] ) ) {
			return $started;
		}
		return self::finish( $started );
	}

	/**
	 * @param array<string,mixed> $site
	 * @param array{source:string,teamId:int,userId:int} $ctx
	 * @return array<string,mixed>
	 */
	private static function create_site_run( array $site, array $ctx ): array {
		$team_id  = (int) $ctx['teamId'];
		$user_id  = (int) $ctx['userId'];
		$site_id  = trim( (string) ( $site['id'] ?? '' ) );
		$name     = trim( (string) ( $site['name'] ?? $site_id ) );
		$existing = Neo_Pulse_App_Agent_Runs_Store::find_active_run_for_site( $team_id, self::RECIPE_KEY, $site_id );
		if ( is_array( $existing ) && ! empty( $existing['id'] ) ) {
			return array(
				'ok'             => true,
				'runId'          => (int) $existing['id'],
				'alreadyRunning' => true,
			);
		}
		$run = Neo_Pulse_App_Agent_Runs_Store::create_run(
			$team_id,
			$user_id,
			array(
				'recipeKey' => self::RECIPE_KEY,
				'title'     => 'NAP contact links: ' . $name,
				'source'    => (string) $ctx['source'],
				'context'   => array(
					'siteId'     => $site_id,
					'managerTab' => 'dashboard',
				),
				'plan'      => array(
					'executionMode' => 'server',
				),
			)
		);
		if ( ! $run || empty( $run['id'] ) ) {
			return array( 'ok' => false, 'error' => 'Could not create NAP contact link check run' );
		}
		return array( 'ok' => true, 'runId' => (int) $run['id'] );
	}

	/**
	 * @param array{source?:string,siteId?:string,teamId?:int,userId?:int,site?:array<string,mixed>} $opts
	 * @return array<string,mixed>
	 */
	private static function resolve_run_context( array $opts ): array {
		$source  = sanitize_key( (string) ( $opts['source'] ?? 'pulse_assist' ) );
		$site_id = trim( (string) ( $opts['siteId'] ?? '' ) );
		$team_id = (int) ( $opts['teamId'] ?? 0 );
		$user_id = (int) ( $opts['userId'] ?? 0 );

		if ( $team_id <= 0 ) {
			$ids     = Neo_Pulse_App_Teams_Store::list_all_team_ids();
			$team_id = isset( $ids[0] ) ? (int) $ids[0] : 0;
		}
		if ( $user_id <= 0 ) {
			$user_id = Neo_Pulse_App_Tasks_Store::pulse_bot_user_id();
		}
		if ( $team_id <= 0 || $user_id <= 0 ) {
			return array( 'ok' => false, 'error' => 'No team or pulse user for agent run log' );
		}

		$posted = isset( $opts['site'] ) && is_array( $opts['site'] ) ? $opts['site'] : null;
		$sites  = ( is_array( $posted ) && trim( (string) ( $posted['siteUrl'] ?? '' ) ) !== '' )
			? array( self::merge_posted_site( $posted ) )
			: self::sites_for_run( $site_id );
		if ( count( $sites ) === 0 ) {
			return array( 'ok' => false, 'error' => 'No site for NAP contact link check' );
		}

		return array(
			'ok'     => true,
			'source' => $source,
			'siteId' => $site_id !== '' ? $site_id : (string) ( $sites[0]['id'] ?? '' ),
			'teamId' => $team_id,
			'userId' => $user_id,
			'sites'  => $sites,
			'site'   => $sites[0],
		);
	}

	/**
	 * @param array<string,mixed> $posted
	 * @return array<string,mixed>
	 */
	private static function merge_posted_site( array $posted ): array {
		$id = trim( (string) ( $posted['id'] ?? '' ) );
		if ( $id === '' ) {
			return $posted;
		}
		$mirror_sites = self::sites_for_run( $id );
		if ( count( $mirror_sites ) === 0 ) {
			return $posted;
		}
		$mirror = $mirror_sites[0];
		foreach ( array( 'locations', 'napInfo', 'name', 'username', 'appPassword' ) as $key ) {
			if ( empty( $posted[ $key ] ) && ! empty( $mirror[ $key ] ) ) {
				$posted[ $key ] = $mirror[ $key ];
			}
		}
		return $posted;
	}

	/**
	 * @return array<int,array<string,mixed>>
	 */
	private static function sites_for_run( string $site_id ): array {
		$mirror = Neo_Pulse_App_Sites_Sync::load_mirror();
		$sites  = is_array( $mirror ) && isset( $mirror['sites'] ) && is_array( $mirror['sites'] )
			? $mirror['sites']
			: array();
		$out = array();
		foreach ( $sites as $site ) {
			if ( ! is_array( $site ) ) {
				continue;
			}
			$id = (string) ( $site['id'] ?? '' );
			if ( $site_id !== '' ) {
				if ( $id !== $site_id ) {
					continue;
				}
				$out[] = $site;
				continue;
			}
			if ( ! self::site_has_skill_assigned( $site ) ) {
				continue;
			}
			$out[] = $site;
		}
		return $out;
	}

	/**
	 * @param array<string,mixed> $site
	 */
	public static function site_has_skill_assigned( array $site ): bool {
		$ids = $site['assignedAgentIds'] ?? null;
		if ( ! is_array( $ids ) || $ids === array() ) {
			return false;
		}
		foreach ( $ids as $id ) {
			if ( (string) $id === self::AGENT_ID ) {
				return true;
			}
		}
		return false;
	}

	private static function step( int $team_id, int $run_id, string $key, string $label, string $status ): void {
		Neo_Pulse_App_Agent_Runs_Store::patch_run(
			$team_id,
			$run_id,
			array(
				'status' => $status === 'done' ? 'running' : 'running',
				'step'   => array(
					'label'   => $label,
					'status'  => $status === 'error' ? 'error' : 'running',
					'stepKey' => $key,
				),
			)
		);
	}

	/**
	 * @param array<string,mixed> $extra
	 * @return array<string,mixed>
	 */
	private static function fail_run( int $team_id, int $run_id, string $message, int $code, array $extra = array() ): array {
		Neo_Pulse_App_Agent_Runs_Store::patch_run(
			$team_id,
			$run_id,
			array(
				'status'       => 'failed',
				'errorMessage' => $message,
				'result'       => array_merge(
					array(
						'goalMet' => false,
						'error'   => $message,
						'code'    => $code,
					),
					$extra
				),
				'step'         => array(
					'label'   => $message,
					'status'  => 'error',
					'stepKey' => 'error',
				),
			)
		);
		return array( 'ok' => false, 'runId' => $run_id, 'error' => $message, 'code' => $code );
	}
}
