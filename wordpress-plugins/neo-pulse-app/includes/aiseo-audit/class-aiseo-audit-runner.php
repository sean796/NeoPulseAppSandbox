<?php
/**
 * AISEO Blog Audit runner: inventory, one post per tick, Google Doc, email Sean.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Aiseo_Audit_Runner {

	const RECIPE_KEY = 'aiseo_blog_audit';
	const AGENT_ID   = 'content.aiseo.audit';

	/**
	 * @return array<string,mixed>
	 */
	public static function run_scheduled(): array {
		$schedule = Neo_Pulse_App_Aiseo_Audit_Schedule::load();
		if ( empty( $schedule['enabled'] ) ) {
			return array( 'ok' => true, 'skipped' => true, 'reason' => 'not_due' );
		}
		if ( ! Neo_Pulse_App_Aiseo_Audit_Schedule::is_library_enabled() ) {
			return array( 'ok' => true, 'skipped' => true, 'reason' => 'library_disabled' );
		}
		return self::run_due_sites();
	}

	/**
	 * @return array<string,mixed>
	 */
	private static function run_due_sites(): array {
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
						'to'     => (string) ( Neo_Pulse_App_Aiseo_Audit_Schedule::load()['to'] ?? Neo_Pulse_App_Aiseo_Audit_Schedule::DEFAULT_TO ),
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
	 * @param array<string,mixed> $opts
	 * @return array<string,mixed>
	 */
	public static function start( array $opts = array() ): array {
		$resolved = self::resolve_run_context( $opts );
		if ( empty( $resolved['ok'] ) ) {
			return $resolved;
		}
		$site  = $resolved['site'];
		$posts = isset( $opts['posts'] ) && is_array( $opts['posts'] ) ? $opts['posts'] : array();
		$run   = self::create_site_run(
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
		$to = trim( (string) ( $opts['to'] ?? '' ) );
		if ( $to === '' || ! is_email( $to ) ) {
			$to = (string) ( Neo_Pulse_App_Aiseo_Audit_Schedule::load()['to'] ?? Neo_Pulse_App_Aiseo_Audit_Schedule::DEFAULT_TO );
		}
		Neo_Pulse_App_Agent_Runs_Store::patch_run(
			(int) $resolved['teamId'],
			(int) $run['runId'],
			array(
				'status' => 'running',
				'step'   => array(
					'label'   => 'Started',
					'status'  => 'running',
					'stepKey' => 'start',
				),
				'plan'   => array(
					'executionMode' => 'server',
					'aiseoAudit'    => array(
						'source' => (string) $resolved['source'],
						'teamId' => (int) $resolved['teamId'],
						'userId' => (int) $resolved['userId'],
						'siteId' => (string) ( $site['id'] ?? '' ),
						'site'   => $site,
						'to'     => $to,
						'cursor' => 0,
						'posts'  => $posts,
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
			'to'     => $to,
			'posts'  => $posts,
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
		$saved = isset( $plan['aiseoAudit'] ) && is_array( $plan['aiseoAudit'] ) ? $plan['aiseoAudit'] : array();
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
				'to'     => (string) ( $saved['to'] ?? Neo_Pulse_App_Aiseo_Audit_Schedule::DEFAULT_TO ),
				'posts'  => isset( $saved['posts'] ) && is_array( $saved['posts'] ) ? $saved['posts'] : array(),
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
		$to      = (string) ( $started['to'] ?? Neo_Pulse_App_Aiseo_Audit_Schedule::DEFAULT_TO );
		if ( $run_id <= 0 || $team_id <= 0 || $site_id === '' ) {
			return array( 'ok' => false, 'error' => 'Missing started run context' );
		}
		$lock = 'neo_pulse_aiseo_audit_finish_' . $run_id;
		if ( get_transient( $lock ) ) {
			return array( 'ok' => true, 'runId' => $run_id, 'busy' => true );
		}
		set_transient( $lock, '1', 300 );
		if ( function_exists( 'ignore_user_abort' ) ) {
			ignore_user_abort( true );
		}
		@set_time_limit( 900 );

		$result   = null;
		$deadline = microtime( true ) + 600;
		try {
			do {
				if ( Neo_Pulse_App_Agent_Runs_Store::is_cancelled( $team_id, $run_id ) ) {
					return self::cancelled_result( $run_id );
				}
				$result = self::tick( $team_id, $run_id, $site_id, $site, $to );
				set_transient( $lock, '1', 300 );
				if ( empty( $result['running'] ) ) {
					return $result;
				}
			} while ( microtime( true ) < $deadline );
		} finally {
			delete_transient( $lock );
		}

		if (
			! empty( $result['running'] )
			&& empty( $result['cancelled'] )
			&& ! Neo_Pulse_App_Agent_Runs_Store::is_cancelled( $team_id, $run_id )
			&& class_exists( 'Neo_Pulse_App_Agent_Run_Worker_Cron' )
		) {
			Neo_Pulse_App_Agent_Run_Worker_Cron::kick();
		}
		return is_array( $result )
			? $result
			: array(
				'ok'      => true,
				'runId'   => $run_id,
				'running' => true,
			);
	}

	/**
	 * @param array<string,mixed> $opts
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
	 * @return array<string,mixed>
	 */
	private static function cancelled_result( int $run_id ): array {
		self::clear_work( $run_id );
		return array(
			'ok'        => true,
			'runId'     => $run_id,
			'running'   => false,
			'cancelled' => true,
		);
	}

	/**
	 * @param array<string,mixed> $site
	 * @return array<string,mixed>
	 */
	private static function tick( int $team_id, int $run_id, string $site_id, array $site, string $to ): array {
		Neo_Pulse_App_Openrouter_Attribution::push_site( $site );
		try {
			return self::tick_with_site( $team_id, $run_id, $site_id, $site, $to );
		} finally {
			Neo_Pulse_App_Openrouter_Attribution::pop_site();
		}
	}

	/**
	 * @param array<string,mixed> $site
	 * @return array<string,mixed>
	 */
	private static function tick_with_site( int $team_id, int $run_id, string $site_id, array $site, string $to ): array {
		if ( Neo_Pulse_App_Agent_Runs_Store::is_cancelled( $team_id, $run_id ) ) {
			return self::cancelled_result( $run_id );
		}
		$work = self::load_work( $run_id );
		if ( $work === null ) {
			$saved_drive = self::saved_drive( $team_id, $run_id );
			self::step( $team_id, $run_id, 'inventory', 'Loading posts...', 'running' );
			$posted = self::plan_posts( $team_id, $run_id );
			if ( $posted !== array() ) {
				$pages = array();
				foreach ( $posted as $row ) {
					if ( ! is_array( $row ) ) {
						continue;
					}
					$pages[] = array(
						'id'         => (int) ( $row['postId'] ?? $row['id'] ?? 0 ),
						'postId'     => (int) ( $row['postId'] ?? $row['id'] ?? 0 ),
						'url'        => (string) ( $row['url'] ?? '' ),
						'title'      => (string) ( $row['title'] ?? '' ),
						'beforeHtml' => (string) ( $row['beforeHtml'] ?? '' ),
					);
				}
			} else {
				$fetched = Neo_Pulse_App_Aiseo_Audit_Worker::fetch_blog_posts( $site );
				if ( is_wp_error( $fetched ) ) {
					return self::fail_run( $team_id, $run_id, $fetched->get_error_message(), 3 );
				}
				$pages = array();
				foreach ( $fetched as $page ) {
					if ( ! is_array( $page ) ) {
						continue;
					}
					$pages[] = array(
						'id'         => (int) ( $page['id'] ?? 0 ),
						'postId'     => (int) ( $page['id'] ?? 0 ),
						'url'        => (string) ( $page['url'] ?? '' ),
						'title'      => (string) ( $page['title'] ?? '' ),
						'beforeHtml' => '',
						'content'    => (string) ( $page['content'] ?? '' ),
					);
				}
			}
			$work = array(
				'inventory' => array(
					'siteId'    => (string) ( $site['id'] ?? '' ),
					'siteName'  => Neo_Pulse_App_Aiseo_Audit_Worker::public_name( $site ),
					'pageCount' => count( $pages ),
					'pages'     => $pages,
				),
				'reports'         => array(),
				'cursor'          => 0,
				'driveFolderId'   => (string) ( $saved_drive['driveFolderId'] ?? '' ),
				'driveFolderLink' => (string) ( $saved_drive['driveFolderLink'] ?? '' ),
				'driveDocLink'    => (string) ( $saved_drive['driveDocLink'] ?? '' ),
				'markdown'        => '',
			);
			self::save_work( $run_id, $work );
			if ( count( $pages ) < 1 ) {
				self::clear_work( $run_id );
				Neo_Pulse_App_Agent_Runs_Store::patch_run(
					$team_id,
					$run_id,
					array(
						'status' => 'done',
						'result' => array(
							'executionMode' => 'server',
							'goalMet'       => true,
							'pageCount'     => 0,
							'email'         => false,
							'message'       => 'No blog posts to audit.',
						),
						'step'   => array(
							'label'   => 'Zero posts',
							'status'  => 'done',
							'stepKey' => 'complete',
						),
					)
				);
				return array( 'ok' => true, 'runId' => $run_id, 'goalMet' => true );
			}
		}

		$work   = self::ensure_drive_folder( $team_id, $run_id, $site, $work );
		$pages  = isset( $work['inventory']['pages'] ) && is_array( $work['inventory']['pages'] ) ? $work['inventory']['pages'] : array();
		$cursor = (int) ( $work['cursor'] ?? 0 );
		$total  = count( $pages );
		$end    = min( $total, $cursor + Neo_Pulse_App_Aiseo_Audit_Worker::BATCH_SIZE );
		$reports = isset( $work['reports'] ) && is_array( $work['reports'] ) ? $work['reports'] : array();

		for ( $i = $cursor; $i < $end; $i++ ) {
			if ( Neo_Pulse_App_Agent_Runs_Store::is_cancelled( $team_id, $run_id ) ) {
				return self::cancelled_result( $run_id );
			}
			$page  = is_array( $pages[ $i ] ?? null ) ? $pages[ $i ] : array();
			$title = (string) ( $page['title'] ?? ( 'Post ' . ( $i + 1 ) ) );
			self::step( $team_id, $run_id, 'audit', 'Auditing ' . ( $i + 1 ) . '/' . $total . ' ' . $title, 'running' );
			$reports[] = Neo_Pulse_App_Aiseo_Audit_Worker::audit_post( $site, $page );
		}

		$work['reports'] = $reports;
		$work['cursor']  = $end;
		self::save_work( $run_id, $work );
		self::patch_cursor( $team_id, $run_id, $end );
		self::patch_drive_result( $team_id, $run_id, $work, $end, $total );

		if ( $end < $total ) {
			return array( 'ok' => true, 'runId' => $run_id, 'running' => true );
		}

		return self::complete_run( $team_id, $run_id, $site, $to, $work );
	}

	/**
	 * @param array<string,mixed> $site
	 * @param array<string,mixed> $work
	 * @return array<string,mixed>
	 */
	private static function complete_run( int $team_id, int $run_id, array $site, string $to, array $work ): array {
		$name     = Neo_Pulse_App_Aiseo_Audit_Worker::public_name( $site );
		$reports  = isset( $work['reports'] ) && is_array( $work['reports'] ) ? $work['reports'] : array();
		$inventory = isset( $work['inventory'] ) && is_array( $work['inventory'] ) ? $work['inventory'] : array();
		$rollup   = Neo_Pulse_App_Aiseo_Audit_Worker::rollup( $reports, $inventory );
		$markdown = Neo_Pulse_App_Aiseo_Audit_Mail::markdown_from_reports( $name, $reports );
		$work['markdown'] = $markdown;
		self::save_work( $run_id, $work );

		$doc_link = trim( (string) ( $work['driveDocLink'] ?? '' ) );
		$folder_id = trim( (string) ( $work['driveFolderId'] ?? '' ) );
		$drive_error = '';
		if ( $folder_id !== '' ) {
			$doc = Neo_Pulse_App_Aiseo_Audit_Mail::write_report( $folder_id, $markdown );
			if ( empty( $doc['ok'] ) ) {
				$drive_error = (string) ( $doc['error'] ?? 'Google Doc upload failed' );
			} else {
				$doc_link = (string) ( $doc['docLink'] ?? '' );
				$work['driveDocLink'] = $doc_link;
				self::save_work( $run_id, $work );
			}
		} else {
			$drive_error = (string) ( $work['driveError'] ?? 'Drive folder was not created' );
		}

		$email = Neo_Pulse_App_Aiseo_Audit_Mail::send_summary(
			$to,
			$name,
			(string) ( $site['id'] ?? '' ),
			$reports,
			$rollup,
			$doc_link
		);
		$email_ok = ! empty( $email['ok'] );
		$email_error = $email_ok ? '' : (string) ( $email['error'] ?? 'AgentMail send failed' );

		if ( $drive_error !== '' || ! $email_ok ) {
			$message = trim( $drive_error . ( $drive_error !== '' && $email_error !== '' ? ' | ' : '' ) . $email_error );
			Neo_Pulse_App_Agent_Runs_Store::patch_run(
				$team_id,
				$run_id,
				array(
					'status'       => 'failed',
					'errorMessage' => $message,
					'result'       => array(
						'executionMode'                => 'server',
						'goalMet'                      => false,
						'pageCount'                    => count( $reports ),
						'email'                        => $email_ok,
						'markdown'                     => $markdown,
						'googleDriveFolderWebViewLink' => (string) ( $work['driveFolderLink'] ?? '' ),
						'googleDriveWebViewLink'       => $doc_link !== '' ? $doc_link : (string) ( $work['driveFolderLink'] ?? '' ),
						'googleDriveDocWebViewLink'    => $doc_link,
						'googleDriveError'             => $drive_error,
						'emailError'                   => $email_error,
						'rollup'                       => $rollup,
						'scores'                       => self::scores( $reports ),
					),
					'step'         => array(
						'label'   => $message,
						'status'  => 'error',
						'stepKey' => 'error',
					),
				)
			);
			return array( 'ok' => false, 'runId' => $run_id, 'error' => $message, 'markdown' => $markdown );
		}

		self::clear_work( $run_id );
		Neo_Pulse_App_Agent_Runs_Store::patch_run(
			$team_id,
			$run_id,
			array(
				'status' => 'done',
				'result' => array(
					'executionMode'                => 'server',
					'goalMet'                      => true,
					'pageCount'                    => count( $reports ),
					'email'                        => true,
					'rollup'                       => $rollup,
					'scores'                       => self::scores( $reports ),
					'googleDriveFolderWebViewLink' => (string) ( $work['driveFolderLink'] ?? '' ),
					'googleDriveWebViewLink'       => $doc_link,
					'googleDriveDocWebViewLink'    => $doc_link,
				),
				'step'   => array(
					'label'   => 'Report sent',
					'status'  => 'done',
					'stepKey' => 'complete',
				),
			)
		);
		return array(
			'ok'      => true,
			'runId'   => $run_id,
			'pages'   => count( $reports ),
			'email'   => true,
			'docLink' => $doc_link,
		);
	}

	/**
	 * @param array<int,array<string,mixed>> $reports
	 * @return array<int,array<string,mixed>>
	 */
	private static function scores( array $reports ): array {
		$out = array();
		foreach ( $reports as $report ) {
			if ( ! is_array( $report ) ) {
				continue;
			}
			$out[] = array(
				'postId'      => (int) ( $report['postId'] ?? 0 ),
				'url'         => (string) ( $report['url'] ?? '' ),
				'title'       => (string) ( $report['title'] ?? '' ),
				'beforeScore' => isset( $report['beforeScore'] ) ? (int) round( (float) $report['beforeScore'] ) : null,
				'afterScore'  => isset( $report['afterScore'] ) ? (int) round( (float) $report['afterScore'] ) : null,
				'error'       => (string) ( $report['error'] ?? '' ),
			);
		}
		return $out;
	}

	/**
	 * @return array<int,array<string,mixed>>
	 */
	private static function plan_posts( int $team_id, int $run_id ): array {
		$run  = Neo_Pulse_App_Agent_Runs_Store::get_run( $team_id, $run_id, false );
		$plan = is_array( $run ) && isset( $run['plan']['aiseoAudit'] ) && is_array( $run['plan']['aiseoAudit'] )
			? $run['plan']['aiseoAudit']
			: array();
		return isset( $plan['posts'] ) && is_array( $plan['posts'] ) ? $plan['posts'] : array();
	}

	/**
	 * @param array<string,mixed> $site
	 * @param array{source:string,teamId:int,userId:int} $ctx
	 * @return array<string,mixed>
	 */
	private static function create_site_run( array $site, array $ctx ): array {
		$team_id = (int) $ctx['teamId'];
		$user_id = (int) $ctx['userId'];
		$site_id = trim( (string) ( $site['id'] ?? '' ) );
		$name    = Neo_Pulse_App_Aiseo_Audit_Worker::public_name( $site );
		$run     = Neo_Pulse_App_Agent_Runs_Store::create_run(
			$team_id,
			$user_id,
			array(
				'recipeKey' => self::RECIPE_KEY,
				'title'     => 'AISEO Blog Audit: ' . $name,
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
			return array( 'ok' => false, 'error' => 'Could not create AISEO Blog Audit run' );
		}
		return array( 'ok' => true, 'runId' => (int) $run['id'] );
	}

	/**
	 * @param array<string,mixed> $opts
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
			return array( 'ok' => false, 'error' => 'No site for AISEO Blog Audit' );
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
		foreach ( array( 'name', 'locations', 'napInfo' ) as $key ) {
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

	/**
	 * @return array<string,string>
	 */
	private static function saved_drive( int $team_id, int $run_id ): array {
		$run  = Neo_Pulse_App_Agent_Runs_Store::get_run( $team_id, $run_id, false );
		$plan = is_array( $run ) && isset( $run['plan']['aiseoAudit'] ) && is_array( $run['plan']['aiseoAudit'] )
			? $run['plan']['aiseoAudit']
			: array();
		return array(
			'driveFolderId'   => (string) ( $plan['driveFolderId'] ?? '' ),
			'driveFolderLink' => (string) ( $plan['driveFolderLink'] ?? '' ),
			'driveDocLink'    => (string) ( $plan['driveDocLink'] ?? '' ),
		);
	}

	/**
	 * @param array<string,mixed> $site
	 * @param array<string,mixed> $work
	 * @return array<string,mixed>
	 */
	private static function ensure_drive_folder( int $team_id, int $run_id, array $site, array $work ): array {
		if ( trim( (string) ( $work['driveFolderId'] ?? '' ) ) !== '' ) {
			return $work;
		}
		$name   = Neo_Pulse_App_Aiseo_Audit_Worker::public_name( $site );
		$folder = Neo_Pulse_App_Aiseo_Audit_Mail::ensure_folder( $name, $run_id );
		if ( empty( $folder['ok'] ) ) {
			$err = (string) ( $folder['error'] ?? 'Drive folder was not created' );
			self::step( $team_id, $run_id, 'drive-error', 'Drive folder failed: ' . $err, 'error' );
			$work['driveError'] = $err;
			self::save_work( $run_id, $work );
			return $work;
		}
		$work['driveFolderId']   = (string) $folder['folderId'];
		$work['driveFolderLink'] = (string) $folder['folderLink'];
		self::save_work( $run_id, $work );
		self::patch_drive_result( $team_id, $run_id, $work, 0, (int) ( $work['inventory']['pageCount'] ?? 0 ) );
		return $work;
	}

	/**
	 * @param array<string,mixed> $work
	 */
	private static function patch_drive_result( int $team_id, int $run_id, array &$work, int $done, int $total ): void {
		Neo_Pulse_App_Agent_Runs_Store::patch_run(
			$team_id,
			$run_id,
			array(
				'result' => array(
					'executionMode'                => 'server',
					'googleDriveFolderWebViewLink' => (string) ( $work['driveFolderLink'] ?? '' ),
					'googleDriveWebViewLink'       => (string) ( $work['driveDocLink'] ?? $work['driveFolderLink'] ?? '' ),
					'googleDriveDocWebViewLink'    => (string) ( $work['driveDocLink'] ?? '' ),
					'googleDriveError'             => (string) ( $work['driveError'] ?? '' ),
					'checkpoint'                   => array(
						'currentIndex' => $done,
						'totalCount'   => $total,
						'lastMessage'  => $done . '/' . $total . ' posts',
					),
				),
			)
		);
	}

	private static function step( int $team_id, int $run_id, string $key, string $label, string $status ): void {
		Neo_Pulse_App_Agent_Runs_Store::patch_run(
			$team_id,
			$run_id,
			array(
				'status' => 'running',
				'step'   => array(
					'label'   => $label,
					'status'  => $status,
					'stepKey' => $key,
				),
			)
		);
	}

	private static function patch_cursor( int $team_id, int $run_id, int $cursor ): void {
		$run  = Neo_Pulse_App_Agent_Runs_Store::get_run( $team_id, $run_id, false );
		$plan = is_array( $run ) && isset( $run['plan'] ) && is_array( $run['plan'] ) ? $run['plan'] : array();
		$ea   = isset( $plan['aiseoAudit'] ) && is_array( $plan['aiseoAudit'] ) ? $plan['aiseoAudit'] : array();
		$ea['cursor']          = $cursor;
		$plan['aiseoAudit']    = $ea;
		$plan['executionMode'] = 'server';
		Neo_Pulse_App_Agent_Runs_Store::patch_run(
			$team_id,
			$run_id,
			array( 'plan' => $plan )
		);
	}

	/**
	 * @return array<string,mixed>
	 */
	private static function fail_run( int $team_id, int $run_id, string $message, int $exit_hint ): array {
		self::clear_work( $run_id );
		Neo_Pulse_App_Agent_Runs_Store::patch_run(
			$team_id,
			$run_id,
			array(
				'status'       => 'failed',
				'errorMessage' => $message,
				'step'         => array(
					'label'   => $message,
					'status'  => 'error',
					'stepKey' => 'error',
				),
				'result'       => array(
					'executionMode' => 'server',
					'exitHint'      => $exit_hint,
				),
			)
		);
		return array( 'ok' => false, 'runId' => $run_id, 'error' => $message );
	}

	/**
	 * @return array<string,mixed>|null
	 */
	private static function load_work( int $run_id ): ?array {
		$path = Neo_Pulse_App_Data_Paths::aiseo_audit_work_path( $run_id );
		$raw  = class_exists( 'Neo_Pulse_App_Json_File_Store' )
			? Neo_Pulse_App_Json_File_Store::read( $path )
			: null;
		return is_array( $raw ) ? $raw : null;
	}

	/**
	 * @param array<string,mixed> $work
	 */
	private static function save_work( int $run_id, array $work ): void {
		$path = Neo_Pulse_App_Data_Paths::aiseo_audit_work_path( $run_id );
		Neo_Pulse_App_Json_File_Store::write( $path, $work );
	}

	private static function clear_work( int $run_id ): void {
		$path = Neo_Pulse_App_Data_Paths::aiseo_audit_work_path( $run_id );
		if ( is_string( $path ) && $path !== '' && file_exists( $path ) ) {
			@unlink( $path );
		}
	}
}
