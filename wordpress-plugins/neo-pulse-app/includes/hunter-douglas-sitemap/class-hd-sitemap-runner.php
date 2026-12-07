<?php
/**
 * Hunter Douglas runner: sitemap inventory, one page per tick, Google Doc, email Sean.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Hd_Sitemap_Runner {

	const RECIPE_KEY = 'hunter_douglas_sitemap_optimizer';
	const AGENT_ID   = 'vertical.window-treatments.sitemap-optimizer';
	const PLAN_KEY   = 'hdSitemap';
	const TZ         = 'America/Edmonton';
	const DEFAULT_TO = 'sean@neodigital.ca';

	/**
	 * @return array<string,mixed>
	 */
	public static function run_scheduled(): array {
		$results = array();
		foreach ( self::sites_for_run( '' ) as $site ) {
			$due = Neo_Pulse_App_Skill_Run_Schedule::due_for_site( $site, self::AGENT_ID );
			if ( empty( $due['due'] ) ) {
				continue;
			}
			$id = (string) ( $site['id'] ?? '' );
			try {
				$results[] = self::run( array( 'source' => 'scheduled', 'siteId' => $id ) );
			} catch ( Throwable $e ) {
				$results[] = array( 'ok' => false, 'error' => $e->getMessage() );
			}
			Neo_Pulse_App_Skill_Run_Schedule::stamp( $id, self::AGENT_ID, (string) ( $due['runKey'] ?? '' ) );
		}
		return $results === array()
			? array( 'ok' => true, 'skipped' => true, 'reason' => 'not_due' )
			: array( 'ok' => true, 'results' => $results );
	}

	/**
	 * @param array<string,mixed> $opts
	 * @return array<string,mixed>
	 */
	public static function run( array $opts = array() ): array {
		$started = self::start( $opts );
		if ( empty( $started['ok'] ) || ! empty( $started['alreadyRunning'] ) ) {
			return $started;
		}
		return self::finish( $started );
	}

	/**
	 * @param array<string,mixed> $opts
	 * @return array<string,mixed>
	 */
	public static function start( array $opts = array() ): array {
		$team_id = (int) ( $opts['teamId'] ?? 0 );
		$user_id = (int) ( $opts['userId'] ?? 0 );
		if ( $team_id <= 0 ) {
			$ids     = Neo_Pulse_App_Teams_Store::list_all_team_ids();
			$team_id = (int) ( $ids[0] ?? 0 );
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
			: self::sites_for_run( trim( (string) ( $opts['siteId'] ?? '' ) ) );
		if ( $sites === array() ) {
			return array( 'ok' => false, 'error' => 'No site for Hunter Douglas' );
		}
		$site = $sites[0];
		if ( ! Neo_Pulse_App_Window_Treatments_Vertical_Inject::site_uses_skill( $site ) ) {
			return array( 'ok' => false, 'error' => 'Hunter Douglas runs on window treatments clients only' );
		}
		$site_id = (string) ( $site['id'] ?? '' );
		$source  = sanitize_key( (string) ( $opts['source'] ?? 'pulse_assist' ) );
		$name    = self::public_name( $site );

		$existing = Neo_Pulse_App_Agent_Runs_Store::find_active_run_for_site( $team_id, self::RECIPE_KEY, $site_id );
		if ( is_array( $existing ) && ! empty( $existing['id'] ) ) {
			return array( 'ok' => true, 'runId' => (int) $existing['id'], 'alreadyRunning' => true );
		}
		$run = Neo_Pulse_App_Agent_Runs_Store::create_run(
			$team_id,
			$user_id,
			array(
				'recipeKey' => self::RECIPE_KEY,
				'title'     => 'Hunter Douglas: ' . $name,
				'source'    => $source,
				'context'   => array( 'siteId' => $site_id, 'managerTab' => 'dashboard' ),
				'plan'      => array( 'executionMode' => 'server' ),
			)
		);
		if ( ! $run || empty( $run['id'] ) ) {
			return array( 'ok' => false, 'error' => 'Could not create Hunter Douglas run' );
		}
		$to      = self::DEFAULT_TO;
		$started = array(
			'runId'  => (int) $run['id'],
			'teamId' => $team_id,
			'userId' => $user_id,
			'source' => $source,
			'siteId' => $site_id,
			'site'   => $site,
			'to'     => $to,
		);
		Neo_Pulse_App_Agent_Runs_Store::patch_run(
			$team_id,
			(int) $run['id'],
			array(
				'status' => 'running',
				'step'   => array( 'label' => 'Started', 'status' => 'running', 'stepKey' => 'start' ),
				'plan'   => array( 'executionMode' => 'server', self::PLAN_KEY => $started ),
			)
		);
		return array_merge( array( 'ok' => true ), $started );
	}

	/**
	 * @param array<string,mixed> $run
	 */
	public static function resume( array $run ): void {
		$fresh = Neo_Pulse_App_Agent_Runs_Store::get_run( (int) ( $run['teamId'] ?? 0 ), (int) ( $run['id'] ?? 0 ), false );
		$run   = is_array( $fresh ) ? $fresh : $run;
		if ( ! in_array( (string) ( $run['status'] ?? '' ), array( 'queued', 'running' ), true ) ) {
			return;
		}
		$saved = $run['plan'][ self::PLAN_KEY ] ?? null;
		if ( ! is_array( $saved ) || ! is_array( $saved['site'] ?? null ) ) {
			return;
		}
		self::finish( array_merge( $saved, array( 'runId' => (int) ( $run['id'] ?? 0 ) ) ) );
	}

	/**
	 * @param array<string,mixed> $started
	 * @return array<string,mixed>
	 */
	public static function finish( array $started ): array {
		$run_id  = (int) ( $started['runId'] ?? 0 );
		$team_id = (int) ( $started['teamId'] ?? 0 );
		$site    = is_array( $started['site'] ?? null ) ? $started['site'] : array();
		$to      = (string) ( $started['to'] ?? self::DEFAULT_TO );
		if ( $run_id <= 0 || $team_id <= 0 || $site === array() ) {
			return array( 'ok' => false, 'error' => 'Missing started run context' );
		}
		$lock = 'neo_pulse_hd_sitemap_finish_' . $run_id;
		if ( get_transient( $lock ) ) {
			return array( 'ok' => true, 'runId' => $run_id, 'busy' => true );
		}
		set_transient( $lock, '1', 300 );
		if ( function_exists( 'ignore_user_abort' ) ) {
			ignore_user_abort( true );
		}
		@set_time_limit( 900 );
		$result   = array( 'ok' => true, 'runId' => $run_id, 'running' => true );
		$deadline = microtime( true ) + 600;
		try {
			do {
				if ( Neo_Pulse_App_Agent_Runs_Store::is_cancelled( $team_id, $run_id ) ) {
					self::clear_work( $run_id );
					return array( 'ok' => true, 'runId' => $run_id, 'running' => false, 'cancelled' => true );
				}
				Neo_Pulse_App_Openrouter_Attribution::push_site( $site );
				try {
					$result = self::tick( $team_id, $run_id, $site, $to );
				} finally {
					Neo_Pulse_App_Openrouter_Attribution::pop_site();
				}
				set_transient( $lock, '1', 300 );
			} while ( ! empty( $result['running'] ) && microtime( true ) < $deadline );
		} finally {
			delete_transient( $lock );
		}
		if ( ! empty( $result['running'] ) ) {
			Neo_Pulse_App_Agent_Run_Worker_Cron::kick();
		}
		return $result;
	}

	/**
	 * @param array<string,mixed> $site
	 * @return array<string,mixed>
	 */
	private static function tick( int $team_id, int $run_id, array $site, string $to ): array {
		$work = self::load_work( $run_id );
		if ( $work === null ) {
			$region = Neo_Pulse_App_Hd_Sitemap_Catalog::region_for_site( $site );
			if ( $region === '' ) {
				return self::fail_run( $team_id, $run_id, 'Set Canada or United States on the dealer profile before running' );
			}
			self::step( $team_id, $run_id, 'inventory', 'Reading blog and service area sitemaps...' );
			$pages = Neo_Pulse_App_Hd_Sitemap_Wp::inventory( $site );
			if ( is_wp_error( $pages ) ) {
				return self::fail_run( $team_id, $run_id, $pages->get_error_message() );
			}
			$work = array( 'region' => $region, 'pages' => $pages, 'reports' => array(), 'cursor' => 0 );
			self::save_work( $run_id, $work );
		}
		$pages  = $work['pages'];
		$cursor = (int) $work['cursor'];
		$total  = count( $pages );
		if ( $cursor < $total ) {
			$ctx = Neo_Pulse_App_Hd_Sitemap_Worker::context( (string) $work['region'] );
			if ( is_wp_error( $ctx ) ) {
				return self::fail_run( $team_id, $run_id, $ctx->get_error_message() );
			}
			$page = $pages[ $cursor ];
			self::step( $team_id, $run_id, 'optimize', 'Optimizing ' . ( $cursor + 1 ) . '/' . $total . ' ' . $page['title'] );
			$work['reports'][] = Neo_Pulse_App_Hd_Sitemap_Worker::optimize_page( $site, $page, $ctx );
			$work['cursor']    = $cursor + 1;
			self::save_work( $run_id, $work );
			Neo_Pulse_App_Agent_Runs_Store::patch_run(
				$team_id,
				$run_id,
				array(
					'result' => array(
						'executionMode' => 'server',
						'checkpoint'    => array(
							'currentIndex' => $cursor + 1,
							'totalCount'   => $total,
							'lastMessage'  => ( $cursor + 1 ) . '/' . $total . ' pages',
						),
					),
				)
			);
			if ( $cursor + 1 < $total ) {
				return array( 'ok' => true, 'runId' => $run_id, 'running' => true );
			}
		}
		return self::complete_run( $team_id, $run_id, $site, $to, $work );
	}

	/**
	 * @param array<string,mixed> $site
	 * @param array<string,mixed> $work
	 * @return array<string,mixed>
	 */
	private static function complete_run( int $team_id, int $run_id, array $site, string $to, array $work ): array {
		$name    = self::public_name( $site );
		$reports = $work['reports'];
		$counts  = array_count_values( array_map( static fn( $r ) => (string) $r['status'], $reports ) );
		$sent    = Neo_Pulse_App_Hd_Sitemap_Mail::deliver( $to, $name, (string) $work['region'], $run_id, $reports );
		$result  = array(
			'executionMode'             => 'server',
			'goalMet'                   => ! empty( $sent['ok'] ),
			'pageCount'                 => count( $reports ),
			'counts'                    => $counts,
			'email'                     => ! empty( $sent['email'] ),
			'googleDriveWebViewLink'    => (string) ( $sent['docLink'] ?? '' ),
			'googleDriveDocWebViewLink' => (string) ( $sent['docLink'] ?? '' ),
		);
		self::clear_work( $run_id );
		if ( empty( $sent['ok'] ) ) {
			$message = (string) ( $sent['error'] ?? 'Report delivery failed' );
			Neo_Pulse_App_Agent_Runs_Store::patch_run(
				$team_id,
				$run_id,
				array(
					'status'       => 'failed',
					'errorMessage' => $message,
					'result'       => $result,
					'step'         => array( 'label' => $message, 'status' => 'error', 'stepKey' => 'error' ),
				)
			);
			return array( 'ok' => false, 'runId' => $run_id, 'error' => $message );
		}
		Neo_Pulse_App_Agent_Runs_Store::patch_run(
			$team_id,
			$run_id,
			array(
				'status' => 'done',
				'result' => $result,
				'step'   => array( 'label' => 'Report sent', 'status' => 'done', 'stepKey' => 'complete' ),
			)
		);
		return array( 'ok' => true, 'runId' => $run_id, 'pages' => count( $reports ), 'docLink' => (string) $sent['docLink'] );
	}

	/**
	 * @param array<string,mixed> $site
	 */
	public static function public_name( array $site ): string {
		$name = trim( (string) ( $site['name'] ?? '' ) );
		return $name !== '' ? $name : (string) ( $site['siteUrl'] ?? '' );
	}

	/**
	 * @param array<string,mixed> $posted
	 * @return array<string,mixed>
	 */
	private static function merge_posted_site( array $posted ): array {
		$id     = trim( (string) ( $posted['id'] ?? '' ) );
		$mirror = $id !== '' ? self::sites_for_run( $id ) : array();
		if ( $mirror === array() ) {
			return $posted;
		}
		foreach ( array( 'name', 'locations', 'serviceCountry', 'entitySitemapUrl', 'username', 'appPassword' ) as $key ) {
			if ( empty( $posted[ $key ] ) && ! empty( $mirror[0][ $key ] ) ) {
				$posted[ $key ] = $mirror[0][ $key ];
			}
		}
		return $posted;
	}

	/**
	 * One site by id, or every site with this skill assigned.
	 *
	 * @return array<int,array<string,mixed>>
	 */
	private static function sites_for_run( string $site_id ): array {
		$mirror = Neo_Pulse_App_Sites_Sync::load_mirror();
		$out    = array();
		foreach ( (array) ( $mirror['sites'] ?? array() ) as $site ) {
			if ( ! is_array( $site ) ) {
				continue;
			}
			$match = $site_id !== ''
				? (string) ( $site['id'] ?? '' ) === $site_id
				: in_array( self::AGENT_ID, array_map( 'strval', (array) ( $site['assignedAgentIds'] ?? array() ) ), true );
			if ( $match ) {
				$out[] = $site;
			}
		}
		return $out;
	}

	private static function step( int $team_id, int $run_id, string $key, string $label ): void {
		Neo_Pulse_App_Agent_Runs_Store::patch_run(
			$team_id,
			$run_id,
			array(
				'status' => 'running',
				'step'   => array( 'label' => $label, 'status' => 'running', 'stepKey' => $key ),
			)
		);
	}

	/**
	 * @return array<string,mixed>
	 */
	private static function fail_run( int $team_id, int $run_id, string $message ): array {
		self::clear_work( $run_id );
		Neo_Pulse_App_Agent_Runs_Store::patch_run(
			$team_id,
			$run_id,
			array(
				'status'       => 'failed',
				'errorMessage' => $message,
				'step'         => array( 'label' => $message, 'status' => 'error', 'stepKey' => 'error' ),
				'result'       => array( 'executionMode' => 'server' ),
			)
		);
		return array( 'ok' => false, 'runId' => $run_id, 'error' => $message );
	}

	/**
	 * @return array<string,mixed>|null
	 */
	private static function load_work( int $run_id ): ?array {
		$raw = Neo_Pulse_App_Json_File_Store::read( Neo_Pulse_App_Data_Paths::hunter_douglas_sitemap_work_path( $run_id ) );
		return is_array( $raw ) && isset( $raw['pages'] ) ? $raw : null;
	}

	/**
	 * @param array<string,mixed> $work
	 */
	private static function save_work( int $run_id, array $work ): void {
		Neo_Pulse_App_Json_File_Store::write( Neo_Pulse_App_Data_Paths::hunter_douglas_sitemap_work_path( $run_id ), $work );
	}

	private static function clear_work( int $run_id ): void {
		$path = Neo_Pulse_App_Data_Paths::hunter_douglas_sitemap_work_path( $run_id );
		if ( file_exists( $path ) ) {
			@unlink( $path );
		}
	}
}
