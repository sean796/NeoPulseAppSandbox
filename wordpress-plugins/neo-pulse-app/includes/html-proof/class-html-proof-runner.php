<?php
/**
 * HTML Proof runner: inventory, one page per tick, REST write, sheet, email.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Html_Proof_Runner {

	const RECIPE_KEY = 'html_proof';
	const AGENT_ID   = 'content.html.proof';

	/**
	 * @return array<string,mixed>
	 */
	public static function run_scheduled(): array {
		$schedule = Neo_Pulse_App_Html_Proof_Schedule::load();
		if ( empty( $schedule['enabled'] ) ) {
			return array( 'ok' => true, 'skipped' => true, 'reason' => 'not_due' );
		}
		if ( ! Neo_Pulse_App_Html_Proof_Schedule::is_library_enabled() ) {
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
						'to'     => (string) ( Neo_Pulse_App_Html_Proof_Schedule::load()['to'] ?? Neo_Pulse_App_Html_Proof_Schedule::DEFAULT_TO ),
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
	 * @param array{source?:string,siteId?:string,teamId?:int,userId?:int,site?:array<string,mixed>,to?:string} $opts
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
		$to = trim( (string) ( $opts['to'] ?? '' ) );
		if ( $to === '' || ! is_email( $to ) ) {
			$to = (string) ( Neo_Pulse_App_Html_Proof_Schedule::load()['to'] ?? Neo_Pulse_App_Html_Proof_Schedule::DEFAULT_TO );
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
				'plan' => array(
					'executionMode' => 'server',
					'htmlProof'     => array(
						'source' => (string) $resolved['source'],
						'teamId' => (int) $resolved['teamId'],
						'userId' => (int) $resolved['userId'],
						'siteId' => (string) ( $site['id'] ?? '' ),
						'site'   => $site,
						'to'     => $to,
						'cursor' => 0,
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
		$saved = isset( $plan['htmlProof'] ) && is_array( $plan['htmlProof'] ) ? $plan['htmlProof'] : array();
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
				'to'     => (string) ( $saved['to'] ?? Neo_Pulse_App_Html_Proof_Schedule::DEFAULT_TO ),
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
		$to      = (string) ( $started['to'] ?? Neo_Pulse_App_Html_Proof_Schedule::DEFAULT_TO );
		if ( $run_id <= 0 || $team_id <= 0 || $site_id === '' ) {
			return array( 'ok' => false, 'error' => 'Missing started run context' );
		}
		$lock = 'neo_pulse_html_proof_finish_' . $run_id;
		if ( get_transient( $lock ) ) {
			return array( 'ok' => true, 'runId' => $run_id, 'busy' => true );
		}
		set_transient( $lock, '1', 300 );
		if ( function_exists( 'ignore_user_abort' ) ) {
			ignore_user_abort( true );
		}
		@set_time_limit( 900 );

		self::step( $team_id, $run_id, 'start', 'Started', 'running' );
		$sheet = self::open_sheet( $team_id, $run_id, $site );
		if ( (string) ( $sheet['sheetLink'] ?? '' ) !== '' ) {
			$run  = Neo_Pulse_App_Agent_Runs_Store::get_run( $team_id, $run_id, false );
			$plan = is_array( $run ) && isset( $run['plan'] ) && is_array( $run['plan'] ) ? $run['plan'] : array();
			$hp   = isset( $plan['htmlProof'] ) && is_array( $plan['htmlProof'] ) ? $plan['htmlProof'] : array();
			$hp['driveFolderId']   = (string) ( $sheet['folderId'] ?? '' );
			$hp['driveFolderLink'] = (string) ( $sheet['folderLink'] ?? '' );
			$hp['driveSheetLink']  = (string) ( $sheet['sheetLink'] ?? '' );
			$plan['htmlProof']     = $hp;
			Neo_Pulse_App_Agent_Runs_Store::patch_run(
				$team_id,
				$run_id,
				array(
					'plan'   => $plan,
					'result' => array(
						'executionMode'                => 'server',
						'googleDriveFolderWebViewLink' => (string) ( $sheet['folderLink'] ?? '' ),
						'googleDriveWebViewLink'       => (string) ( $sheet['sheetLink'] ?? '' ),
						'googleDriveSheetWebViewLink'  => (string) ( $sheet['sheetLink'] ?? '' ),
					),
				)
			);
		}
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
	 * @param array{source?:string,siteId?:string,teamId?:int,userId?:int,site?:array<string,mixed>,to?:string} $opts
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

	private static function tick_with_site( int $team_id, int $run_id, string $site_id, array $site, string $to ): array {
		if ( Neo_Pulse_App_Agent_Runs_Store::is_cancelled( $team_id, $run_id ) ) {
			return self::cancelled_result( $run_id );
		}
		$work = self::load_work( $run_id );
		if ( $work === null ) {
			$saved_drive = self::saved_drive( $team_id, $run_id );
			self::step( $team_id, $run_id, 'inventory', 'Loading published pages...', 'running' );
			$pages = Neo_Pulse_App_Html_Proof_Worker::fetch_published_content( $site );
			if ( is_wp_error( $pages ) ) {
				return self::fail_run( $team_id, $run_id, $pages->get_error_message(), 3 );
			}
			$work = array(
				'inventory' => array(
					'siteId'    => (string) ( $site['id'] ?? '' ),
					'siteName'  => Neo_Pulse_App_Html_Proof_Worker::public_name( $site ),
					'pageCount' => count( $pages ),
					'pages'     => $pages,
				),
				'rows'             => array(),
				'cursor'           => 0,
				'driveFolderId'    => (string) ( $saved_drive['driveFolderId'] ?? '' ),
				'driveFolderLink'  => (string) ( $saved_drive['driveFolderLink'] ?? '' ),
				'driveSheetLink'   => (string) ( $saved_drive['driveSheetLink'] ?? '' ),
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
							'message'       => 'No published pages to proof.',
						),
						'step'   => array(
							'label'   => 'Zero pages',
							'status'  => 'done',
							'stepKey' => 'complete',
						),
					)
				);
				return array( 'ok' => true, 'runId' => $run_id, 'goalMet' => true );
			}
		}

		$work = self::ensure_drive_folder( $team_id, $run_id, $site, $work );

		$pages  = isset( $work['inventory']['pages'] ) && is_array( $work['inventory']['pages'] ) ? $work['inventory']['pages'] : array();
		$cursor = (int) ( $work['cursor'] ?? 0 );
		$total  = count( $pages );
		$batch  = Neo_Pulse_App_Html_Proof_Worker::BATCH_SIZE;
		$end    = min( $total, $cursor + $batch );
		$rows   = isset( $work['rows'] ) && is_array( $work['rows'] ) ? $work['rows'] : array();

		for ( $i = $cursor; $i < $end; $i++ ) {
			if ( Neo_Pulse_App_Agent_Runs_Store::is_cancelled( $team_id, $run_id ) ) {
				return self::cancelled_result( $run_id );
			}
			$page  = is_array( $pages[ $i ] ?? null ) ? $pages[ $i ] : array();
			$title = (string) ( $page['title'] ?? ( 'Page ' . ( $i + 1 ) ) );
			self::step( $team_id, $run_id, 'proof', 'Proofing ' . ( $i + 1 ) . '/' . $total . ' ' . $title, 'running' );
			$proof = Neo_Pulse_App_Html_Proof_Worker::proof_page( $page, true, $site );
			if ( is_wp_error( $proof ) ) {
				return self::fail_run( $team_id, $run_id, $proof->get_error_message(), 6 );
			}
			$page_rows = array();
			foreach ( (array) ( $proof['rows'] ?? array() ) as $row ) {
				if ( is_array( $row ) ) {
					$page_rows[] = $row;
				}
			}
			$open = (int) ( $proof['open'] ?? 0 );
			$page_url = (string) ( $page['url'] ?? '' );
			$folder_id = trim( (string) ( $work['driveFolderId'] ?? '' ) );
			$remaining = array();
			if ( ! empty( $proof['changed'] ) ) {
				$write = Neo_Pulse_App_Html_Proof_Worker::update_post_content( $site, $page, (string) ( $proof['html'] ?? '' ) );
				if ( is_wp_error( $write ) ) {
					return self::fail_run( $team_id, $run_id, $write->get_error_message(), 6 );
				}
				$reread = Neo_Pulse_App_Html_Proof_Worker::read_post_content( $site, $page );
				if ( is_wp_error( $reread ) ) {
					return self::fail_run( $team_id, $run_id, $reread->get_error_message(), 6 );
				}
				$pages[ $i ]['content'] = $reread;
				$remaining              = Neo_Pulse_App_Html_Proof_Worker::scan_page( $reread );
				$open                   = count( $remaining );
			} elseif ( $open > 0 ) {
				$remaining = Neo_Pulse_App_Html_Proof_Worker::scan_page( (string) ( $proof['html'] ?? '' ) );
			}
			$snap_labels = Neo_Pulse_App_Html_Proof_Worker::empty_description_labels_from_issues(
				array_merge( $remaining, $page_rows )
			);
			if ( $snap_labels !== array() ) {
				self::step( $team_id, $run_id, 'proof', 'Clipping cells on ' . $title, 'running' );
				$snap = Neo_Pulse_App_Html_Proof_Worker::verify_empty_cells_on_live_page( $page_url, $snap_labels );
				$snap_links = self::persist_snap_links( $folder_id, (array) ( $snap['snaps'] ?? array() ) );
				if ( empty( $snap['ok'] ) ) {
					$open = max( $open, count( (array) ( $snap['failures'] ?? array() ) ), 1 );
					if ( $page_rows !== array() ) {
						$last = count( $page_rows ) - 1;
						$page_rows[ $last ]['action'] = 'error';
						if ( $snap_links !== array() ) {
							$page_rows[ $last ]['snap'] = implode( "\n", $snap_links );
						}
						$fail_lines = array_values( array_filter( array_map( 'strval', (array) ( $snap['failures'] ?? array() ) ) ) );
						if ( $fail_lines !== array() ) {
							$prev = trim( (string) ( $page_rows[ $last ]['before'] ?? '' ) );
							$page_rows[ $last ]['before'] = $prev === ''
								? implode( "\n", $fail_lines )
								: ( $prev . "\n" . implode( "\n", $fail_lines ) );
						}
					}
				} elseif ( $page_rows !== array() ) {
					$last = count( $page_rows ) - 1;
					if ( $snap_links !== array() ) {
						$page_rows[ $last ]['snap'] = implode( "\n", $snap_links );
					}
					$verified = array_values( array_filter( array_map( 'strval', (array) ( $snap['verified'] ?? array() ) ) ) );
					if ( $verified !== array() ) {
						$page_rows[ $last ]['after'] = implode( "\n", $verified );
					}
					if ( $snap_links === array() ) {
						$open = max( $open, 1 );
						$page_rows[ $last ]['action'] = 'error';
						$prev = trim( (string) ( $page_rows[ $last ]['before'] ?? '' ) );
						$msg  = 'Snap image missing after clip';
						$page_rows[ $last ]['before'] = $prev === '' ? $msg : ( $prev . "\n" . $msg );
					}
				}
			}
			if ( ! empty( $proof['changed'] ) || $open > 0 ) {
				if ( $page_rows !== array() ) {
					$last = count( $page_rows ) - 1;
					if ( $open === 0 ) {
						if ( $snap_labels !== array() && trim( (string) ( $page_rows[ $last ]['snap'] ?? '' ) ) === '' ) {
							$page_rows[ $last ]['action'] = 'error';
							$open = 1;
							$prev = trim( (string) ( $page_rows[ $last ]['before'] ?? '' ) );
							$msg  = 'Empty description cell requires a saved snap image';
							$page_rows[ $last ]['before'] = $prev === '' ? $msg : ( $prev . "\n" . $msg );
						} else {
							$page_rows[ $last ]['action'] = 'fixed';
							if ( trim( (string) ( $page_rows[ $last ]['after'] ?? '' ) ) === '' ) {
								$page_rows[ $last ]['after'] = 'Verified clean on live cell clip';
							}
						}
					} else {
						$page_rows[ $last ]['action'] = 'error';
						$still = array();
						foreach ( $remaining as $issue ) {
							$still[] = (string) ( $issue['before'] ?? '' );
						}
						$still = array_values( array_filter( $still ) );
						if ( $still !== array() ) {
							$prev = trim( (string) ( $page_rows[ $last ]['before'] ?? '' ) );
							$page_rows[ $last ]['before'] = $prev === '' ? implode( "\n", $still ) : ( $prev . "\n" . implode( "\n", $still ) );
						}
					}
				}
			} elseif ( $open === 0 && $page_rows === array() ) {
				$page_rows[] = array(
					'title'  => $title,
					'url'    => $page_url,
					'issue'  => 'html',
					'action' => 'clean',
					'before' => '',
					'after'  => 'No errors',
					'snap'   => '',
				);
			}
			foreach ( $page_rows as $row ) {
				$rows[] = $row;
			}
			if ( $open > 0 ) {
				$pages[ $i ]['content']     = (string) ( $pages[ $i ]['content'] ?? $proof['html'] ?? '' );
				$work['inventory']['pages'] = $pages;
				$work['rows']               = $rows;
				self::save_work( $run_id, $work );
				$folder_hold = trim( (string) ( $work['driveFolderId'] ?? '' ) );
				if ( $folder_hold !== '' ) {
					Neo_Pulse_App_Html_Proof_Mail::write_progress( $folder_hold, $rows );
				}
				self::step( $team_id, $run_id, 'proof', 'Still fixing ' . ( $i + 1 ) . '/' . $total . ' ' . $title, 'running' );
				return array(
					'ok'      => true,
					'runId'   => $run_id,
					'running' => true,
					'cursor'  => $cursor,
					'total'   => $total,
				);
			}
		}

		$work['rows']   = $rows;
		$work['cursor'] = $end;
		self::save_work( $run_id, $work );
		self::patch_cursor( $team_id, $run_id, $end );

		$folder_id = trim( (string) ( $work['driveFolderId'] ?? '' ) );
		if ( $folder_id !== '' ) {
			$sheet = Neo_Pulse_App_Html_Proof_Mail::write_progress( $folder_id, $rows );
			if ( ! empty( $sheet['ok'] ) ) {
				$work['driveSheetLink'] = (string) ( $sheet['sheetLink'] ?? '' );
				self::save_work( $run_id, $work );
			}
		}
		self::patch_drive_result( $team_id, $run_id, $work, $end, $total );

		if ( $end < $total ) {
			return array(
				'ok'      => true,
				'runId'   => $run_id,
				'running' => true,
				'cursor'  => $end,
				'total'   => $total,
			);
		}

		if ( Neo_Pulse_App_Agent_Runs_Store::is_cancelled( $team_id, $run_id ) ) {
			return self::cancelled_result( $run_id );
		}

		self::step( $team_id, $run_id, 'email', 'Sending html-proof report...', 'running' );
		$rollup      = Neo_Pulse_App_Html_Proof_Worker::rollup( $rows, $work['inventory'] );
		$site_name   = Neo_Pulse_App_Html_Proof_Worker::public_name( $site );
		$folder_link = trim( (string) ( $work['driveFolderLink'] ?? '' ) );
		$email       = Neo_Pulse_App_Html_Proof_Mail::send_summary( $to, $site_name, $site_id, $rows, $rollup, $folder_link );
		if ( empty( $email['ok'] ) ) {
			$mail_err = (string) ( $email['error'] ?? 'Email was not sent' );
			self::clear_work( $run_id );
			Neo_Pulse_App_Agent_Runs_Store::patch_run(
				$team_id,
				$run_id,
				array(
					'status'       => 'failed',
					'errorMessage' => $mail_err,
					'result'       => array(
						'executionMode'                => 'server',
						'pageCount'                    => $total,
						'fixCount'                    => count( $rows ),
						'email'                        => false,
						'emailError'                   => $mail_err,
						'rollup'                       => $rollup,
						'googleDriveFolderWebViewLink' => $folder_link,
					),
					'step'         => array(
						'label'   => $mail_err,
						'status'  => 'error',
						'stepKey' => 'email',
					),
				)
			);
			return array( 'ok' => false, 'runId' => $run_id, 'error' => $mail_err, 'email' => $email );
		}

		self::clear_work( $run_id );
		Neo_Pulse_App_Agent_Runs_Store::patch_run(
			$team_id,
			$run_id,
			array(
				'status'       => 'done',
				'errorMessage' => null,
				'result'       => array(
					'executionMode'                => 'server',
					'pageCount'                    => $total,
					'fixCount'                    => count( $rows ),
					'email'                        => true,
					'rollup'                       => $rollup,
					'googleDriveFolderWebViewLink' => $folder_link,
					'googleDriveWebViewLink'       => trim( (string) ( $work['driveSheetLink'] ?? $work['driveFolderLink'] ?? '' ) ),
					'googleDriveSheetWebViewLink'  => trim( (string) ( $work['driveSheetLink'] ?? '' ) ),
				),
				'step'         => array(
					'label'   => 'Report sent',
					'status'  => 'done',
					'stepKey' => 'complete',
				),
			)
		);
		return array(
			'ok'    => true,
			'runId' => $run_id,
			'pages' => $total,
			'rows'  => count( $rows ),
			'email' => $email,
		);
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
		$name    = Neo_Pulse_App_Html_Proof_Worker::public_name( $site );
		$run     = Neo_Pulse_App_Agent_Runs_Store::create_run(
			$team_id,
			$user_id,
			array(
				'recipeKey' => self::RECIPE_KEY,
				'title'     => 'HTML Proof: ' . $name,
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
			return array( 'ok' => false, 'error' => 'Could not create HTML Proof run' );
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
			return array( 'ok' => false, 'error' => 'No site for HTML Proof' );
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
	 * @param array<string,mixed> $site
	 * @param array<string,mixed> $work
	 * @return array<string,mixed>
	 */
	/**
	 * @param array<string,mixed> $site
	 * @return array{folderId:string,folderLink:string,sheetLink:string}
	 */
	private static function open_sheet( int $team_id, int $run_id, array $site ): array {
		$name   = Neo_Pulse_App_Html_Proof_Worker::public_name( $site );
		$folder = Neo_Pulse_App_Html_Proof_Mail::ensure_folder( $name, $run_id );
		if ( empty( $folder['ok'] ) ) {
			return array(
				'folderId'   => '',
				'folderLink' => '',
				'sheetLink'  => '',
			);
		}
		$sheet = Neo_Pulse_App_Html_Proof_Mail::write_progress( (string) $folder['folderId'], array() );
		return array(
			'folderId'   => (string) $folder['folderId'],
			'folderLink' => (string) $folder['folderLink'],
			'sheetLink'  => ! empty( $sheet['ok'] ) ? (string) ( $sheet['sheetLink'] ?? '' ) : '',
		);
	}

	/**
	 * @return array<string,string>
	 */
	private static function saved_drive( int $team_id, int $run_id ): array {
		$run  = Neo_Pulse_App_Agent_Runs_Store::get_run( $team_id, $run_id, false );
		$plan = is_array( $run ) && isset( $run['plan']['htmlProof'] ) && is_array( $run['plan']['htmlProof'] ) ? $run['plan']['htmlProof'] : array();
		return array(
			'driveFolderId'   => (string) ( $plan['driveFolderId'] ?? '' ),
			'driveFolderLink' => (string) ( $plan['driveFolderLink'] ?? '' ),
			'driveSheetLink'  => (string) ( $plan['driveSheetLink'] ?? '' ),
		);
	}

	private static function ensure_drive_folder( int $team_id, int $run_id, array $site, array $work ): array {
		if ( trim( (string) ( $work['driveFolderId'] ?? '' ) ) !== '' ) {
			return $work;
		}
		$name   = Neo_Pulse_App_Html_Proof_Worker::public_name( $site );
		$folder = Neo_Pulse_App_Html_Proof_Mail::ensure_folder( $name, $run_id );
		if ( empty( $folder['ok'] ) ) {
			$err = (string) ( $folder['error'] ?? 'Drive folder was not created' );
			self::step( $team_id, $run_id, 'drive-error', 'Drive folder failed: ' . $err, 'error' );
			$work['driveError'] = $err;
			self::save_work( $run_id, $work );
			return $work;
		}
		$work['driveFolderId']   = (string) $folder['folderId'];
		$work['driveFolderLink'] = (string) $folder['folderLink'];
		$sheet = Neo_Pulse_App_Html_Proof_Mail::write_progress( (string) $folder['folderId'], array() );
		if ( ! empty( $sheet['ok'] ) ) {
			$work['driveSheetLink'] = (string) ( $sheet['sheetLink'] ?? '' );
		}
		self::save_work( $run_id, $work );
		self::patch_drive_result( $team_id, $run_id, $work, 0, 0 );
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
					'googleDriveWebViewLink'       => (string) ( $work['driveSheetLink'] ?? $work['driveFolderLink'] ?? '' ),
					'googleDriveSheetWebViewLink'  => (string) ( $work['driveSheetLink'] ?? '' ),
					'googleDriveError'             => (string) ( $work['driveError'] ?? '' ),
					'checkpoint'                   => array(
						'currentIndex' => $done,
						'totalCount'   => $total,
						'lastMessage'  => $done . '/' . $total . ' pages',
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

	/**
	 * Save snap PNGs into the Drive folder (or keep the local path when upload fails).
	 *
	 * @param array<int,array<string,mixed>> $snaps
	 * @return array<int,string>
	 */
	private static function persist_snap_links( string $folder_id, array $snaps ): array {
		$links = array();
		foreach ( $snaps as $snap ) {
			if ( ! is_array( $snap ) ) {
				continue;
			}
			$path = trim( (string) ( $snap['path'] ?? '' ) );
			if ( $path === '' || ! is_file( $path ) ) {
				continue;
			}
			$label = (string) ( $snap['label'] ?? '' );
			if ( $folder_id !== '' ) {
				$up = Neo_Pulse_App_Html_Proof_Mail::upload_snap( $folder_id, $path, $label );
				if ( ! empty( $up['ok'] ) && trim( (string) ( $up['link'] ?? '' ) ) !== '' ) {
					$links[] = (string) $up['link'];
					continue;
				}
			}
			$links[] = $path;
		}
		return array_values( array_unique( $links ) );
	}

	private static function patch_cursor( int $team_id, int $run_id, int $cursor ): void {
		$run  = Neo_Pulse_App_Agent_Runs_Store::get_run( $team_id, $run_id, false );
		$plan = is_array( $run ) && isset( $run['plan'] ) && is_array( $run['plan'] ) ? $run['plan'] : array();
		$ea   = isset( $plan['htmlProof'] ) && is_array( $plan['htmlProof'] ) ? $plan['htmlProof'] : array();
		$ea['cursor']       = $cursor;
		$plan['htmlProof']  = $ea;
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
		$path = Neo_Pulse_App_Data_Paths::html_proof_work_path( $run_id );
		$raw  = class_exists( 'Neo_Pulse_App_Json_File_Store' )
			? Neo_Pulse_App_Json_File_Store::read( $path )
			: null;
		return is_array( $raw ) ? $raw : null;
	}

	/**
	 * @param array<string,mixed> $work
	 */
	private static function save_work( int $run_id, array $work ): void {
		$path = Neo_Pulse_App_Data_Paths::html_proof_work_path( $run_id );
		Neo_Pulse_App_Json_File_Store::write( $path, $work );
	}

	private static function clear_work( int $run_id ): void {
		$path = Neo_Pulse_App_Data_Paths::html_proof_work_path( $run_id );
		if ( is_string( $path ) && $path !== '' && file_exists( $path ) ) {
			@unlink( $path );
		}
	}
}
