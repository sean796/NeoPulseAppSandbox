<?php
/**
 * Hub parity: export/import allowlisted neo-pulse-data JSON (Google Ads tokens, etc.).
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Hub_Data_Sync {

	/** @var array<string,callable():string> */
	private const KEY_TO_PATH = array(
		'google-ads-tokens'    => array( Neo_Pulse_App_Data_Paths::class, 'google_ads_tokens_path' ),
		'google-ads-api'       => array( Neo_Pulse_App_Data_Paths::class, 'google_ads_api_path' ),
		'google-ads-oauth'     => array( Neo_Pulse_App_Data_Paths::class, 'google_ads_oauth_config_path' ),
		'gmb-oauth'            => array( Neo_Pulse_App_Data_Paths::class, 'gmb_oauth_config_path' ),
		'site-openrouter-keys' => array( Neo_Pulse_App_Data_Paths::class, 'site_openrouter_keys_path' ),
		'sites-secrets'        => array( Neo_Pulse_App_Data_Paths::class, 'sites_secrets_path' ),
	);

	/**
	 * True when X-Pulse-Host-Api-Token matches the configured hub sync token.
	 */
	public static function request_has_valid_sync_token(): bool {
		$expected = self::sync_token();
		if ( $expected === '' ) {
			return false;
		}
		$sent = isset( $_SERVER['HTTP_X_PULSE_HOST_API_TOKEN'] )
			? trim( (string) wp_unslash( $_SERVER['HTTP_X_PULSE_HOST_API_TOKEN'] ) )
			: '';
		return $sent !== '' && hash_equals( $expected, $sent );
	}

	public static function require_sync_token(): bool {
		$expected = self::sync_token();
		if ( $expected === '' ) {
			Neo_Pulse_App_Api_Dispatcher::send_json(
				array(
					'ok'    => false,
					'error' => 'PULSE_HOST_API_TOKEN is not configured.',
				),
				503
			);
			return false;
		}
		$sent = isset( $_SERVER['HTTP_X_PULSE_HOST_API_TOKEN'] )
			? trim( (string) wp_unslash( $_SERVER['HTTP_X_PULSE_HOST_API_TOKEN'] ) )
			: '';
		if ( $sent === '' || ! hash_equals( $expected, $sent ) ) {
			Neo_Pulse_App_Api_Dispatcher::send_json(
				array(
					'ok'    => false,
					'error' => 'Unauthorized.',
				),
				401
			);
			return false;
		}
		return true;
	}

	/**
	 * @param array<string,mixed> $body
	 */
	public static function export( array $body ): void {
		if ( ! self::require_sync_token() ) {
			return;
		}
		$key = isset( $body['key'] ) ? trim( (string) $body['key'] ) : '';
		if ( $key === 'team-tasks' ) {
			Neo_Pulse_App_Api_Dispatcher::send_json(
				array(
					'ok'   => true,
					'key'  => $key,
					'data' => self::export_team_tasks(),
				)
			);
			return;
		}
		if ( $key === '' || ! isset( self::KEY_TO_PATH[ $key ] ) ) {
			Neo_Pulse_App_Api_Dispatcher::send_json(
				array(
					'ok'    => false,
					'error' => 'Invalid or missing key.',
				),
				400
			);
			return;
		}

		$data = null;
		if ( $key === 'google-ads-tokens' ) {
			$data = Neo_Pulse_App_Google_Ads_Tokens::get_tokens();
		}
		if ( $data === null ) {
			$path = call_user_func( self::KEY_TO_PATH[ $key ] );
			$data = Neo_Pulse_App_Json_File_Store::read( $path );
		}
		if ( $key === 'gmb-oauth' && ( ! is_array( $data ) || empty( $data['clientId'] ) ) ) {
			$data = Neo_Pulse_App_Gmb_Oauth::load_config_for_tokens();
		}

		if ( ! is_array( $data ) || $data === array() ) {
			Neo_Pulse_App_Api_Dispatcher::send_json(
				array(
					'ok'    => false,
					'error' => 'No data for key.',
				),
				404
			);
			return;
		}

		Neo_Pulse_App_Api_Dispatcher::send_json(
			array(
				'ok'   => true,
				'key'  => $key,
				'data' => $data,
			)
		);
	}

	/**
	 * @param array<string,mixed> $body
	 */
	public static function import( array $body ): void {
		if ( ! self::require_sync_token_for_import() ) {
			return;
		}
		$key = isset( $body['key'] ) ? trim( (string) $body['key'] ) : '';
		$data = isset( $body['data'] ) && is_array( $body['data'] ) ? $body['data'] : null;
		if ( $key === 'team-tasks' && $data !== null ) {
			$counts = self::import_team_tasks( $data );
			Neo_Pulse_App_Api_Dispatcher::send_json(
				array(
					'ok'     => true,
					'key'    => $key,
					'counts' => $counts,
				)
			);
			return;
		}
		if ( $key === '' || ! isset( self::KEY_TO_PATH[ $key ] ) || $data === null ) {
			Neo_Pulse_App_Api_Dispatcher::send_json(
				array(
					'ok'    => false,
					'error' => 'Invalid key or missing data object.',
				),
				400
			);
			return;
		}

		if ( $key === 'google-ads-tokens' ) {
			Neo_Pulse_App_Google_Ads_Tokens::save_tokens( $data );
			Neo_Pulse_App_Api_Dispatcher::send_json( array( 'ok' => true, 'key' => $key ) );
			return;
		}

		$path    = call_user_func( self::KEY_TO_PATH[ $key ] );
		$written = Neo_Pulse_App_Json_File_Store::write( $path, $data );
		if ( ! $written ) {
			Neo_Pulse_App_Api_Dispatcher::send_json(
				array(
					'ok'    => false,
					'error' => 'Could not write file.',
				),
				500
			);
			return;
		}
		if ( $key === 'gmb-oauth' && class_exists( 'Neo_Pulse_App_Gmb_Oauth' ) ) {
			Neo_Pulse_App_Gmb_Oauth::reload_config();
		}
		if ( $key === 'google-ads-oauth' && class_exists( 'Neo_Pulse_App_Google_Ads_Oauth' ) ) {
			Neo_Pulse_App_Google_Ads_Oauth::reload_config();
		}

		Neo_Pulse_App_Api_Dispatcher::send_json( array( 'ok' => true, 'key' => $key ) );
	}

	private static function sync_token(): string {
		if ( defined( 'PULSE_HOST_API_TOKEN' ) && is_string( PULSE_HOST_API_TOKEN ) ) {
			return trim( PULSE_HOST_API_TOKEN );
		}
		$from_getenv = getenv( 'PULSE_HOST_API_TOKEN' );
		if ( is_string( $from_getenv ) && trim( $from_getenv ) !== '' ) {
			return trim( $from_getenv );
		}
		if ( isset( $_SERVER['PULSE_HOST_API_TOKEN'] ) ) {
			$from_server = trim( (string) wp_unslash( $_SERVER['PULSE_HOST_API_TOKEN'] ) );
			if ( $from_server !== '' ) {
				return $from_server;
			}
		}
		return '';
	}

	private static function require_sync_token_for_import(): bool {
		$expected = self::sync_token();
		if ( $expected === '' ) {
			Neo_Pulse_App_Api_Dispatcher::send_json(
				array(
					'ok'    => false,
					'error' => 'PULSE_HOST_API_TOKEN is not configured.',
				),
				503
			);
			return false;
		}
		$sent = isset( $_SERVER['HTTP_X_PULSE_HOST_API_TOKEN'] )
			? trim( (string) wp_unslash( $_SERVER['HTTP_X_PULSE_HOST_API_TOKEN'] ) )
			: '';
		if ( $sent === '' || ! hash_equals( $expected, $sent ) ) {
			Neo_Pulse_App_Api_Dispatcher::send_json(
				array(
					'ok'    => false,
					'error' => 'Unauthorized.',
				),
				401
			);
			return false;
		}
		return true;
	}

	/**
	 * @return array<string,mixed>
	 */
	private static function export_team_tasks(): array {
		global $wpdb;
		Neo_Pulse_App_Teams_Store::install_tables();
		Neo_Pulse_App_Tasks_Store::install_tables();

		$teams_table    = $wpdb->prefix . 'neo_pulse_teams';
		$projects_table = $wpdb->prefix . 'neo_pulse_team_task_projects';
		$sections_table = $wpdb->prefix . 'neo_pulse_team_task_sections';
		$tasks_table    = $wpdb->prefix . 'neo_pulse_team_tasks';
		$notes_table    = $wpdb->prefix . 'neo_pulse_team_task_notes';
		$files_table    = $wpdb->prefix . 'neo_pulse_team_task_files';

		$teams    = $wpdb->get_results( "SELECT id, name, slug FROM {$teams_table} ORDER BY id ASC", ARRAY_A );
		$projects = $wpdb->get_results( "SELECT * FROM {$projects_table} ORDER BY id ASC", ARRAY_A );
		$sections = $wpdb->get_results( "SELECT * FROM {$sections_table} ORDER BY id ASC", ARRAY_A );
		$tasks    = $wpdb->get_results( "SELECT * FROM {$tasks_table} ORDER BY id ASC", ARRAY_A );
		$notes    = $wpdb->get_results( "SELECT * FROM {$notes_table} ORDER BY id ASC", ARRAY_A );
		$files    = $wpdb->get_results( "SELECT * FROM {$files_table} ORDER BY id ASC", ARRAY_A );

		$tags_by_team = array();
		if ( is_array( $teams ) ) {
			foreach ( $teams as $team ) {
				$tid = (int) ( $team['id'] ?? 0 );
				if ( $tid > 0 ) {
					$tags_by_team[ (string) $tid ] = Neo_Pulse_App_Tasks_Store::list_tags( $tid );
				}
			}
		}

		return array(
			'teams'      => is_array( $teams ) ? $teams : array(),
			'projects'   => is_array( $projects ) ? $projects : array(),
			'sections'   => is_array( $sections ) ? $sections : array(),
			'tasks'      => is_array( $tasks ) ? $tasks : array(),
			'notes'      => is_array( $notes ) ? $notes : array(),
			'files'      => is_array( $files ) ? $files : array(),
			'tagsByTeam' => $tags_by_team,
		);
	}

	/**
	 * @param array<string,mixed> $data
	 * @return array<string,int>
	 */
	private static function import_team_tasks( array $data ): array {
		global $wpdb;
		Neo_Pulse_App_Teams_Store::install_tables();
		Neo_Pulse_App_Tasks_Store::install_tables();

		$teams_table    = $wpdb->prefix . 'neo_pulse_teams';
		$projects_table = $wpdb->prefix . 'neo_pulse_team_task_projects';
		$sections_table = $wpdb->prefix . 'neo_pulse_team_task_sections';
		$tasks_table    = $wpdb->prefix . 'neo_pulse_team_tasks';
		$notes_table    = $wpdb->prefix . 'neo_pulse_team_task_notes';
		$files_table    = $wpdb->prefix . 'neo_pulse_team_task_files';

		$dest_teams    = $wpdb->get_results( "SELECT id, name, slug FROM {$teams_table} ORDER BY id ASC", ARRAY_A );
		$dest_teams    = is_array( $dest_teams ) ? $dest_teams : array();
		$first_dest_id = ! empty( $dest_teams ) ? (int) $dest_teams[0]['id'] : 0;

		$team_map = array();
		$src_teams = isset( $data['teams'] ) && is_array( $data['teams'] ) ? $data['teams'] : array();
		foreach ( $src_teams as $src ) {
			$src_id   = (int) ( $src['id'] ?? 0 );
			$src_slug = strtolower( trim( (string) ( $src['slug'] ?? '' ) ) );
			$src_name = strtolower( trim( (string) ( $src['name'] ?? '' ) ) );
			if ( $src_id <= 0 ) {
				continue;
			}
			$matched = 0;
			foreach ( $dest_teams as $dst ) {
				if ( $src_slug !== '' && strtolower( trim( (string) ( $dst['slug'] ?? '' ) ) ) === $src_slug ) {
					$matched = (int) $dst['id'];
					break;
				}
			}
			if ( $matched === 0 ) {
				foreach ( $dest_teams as $dst ) {
					if ( $src_name !== '' && strtolower( trim( (string) ( $dst['name'] ?? '' ) ) ) === $src_name ) {
						$matched = (int) $dst['id'];
						break;
					}
				}
			}
			if ( $matched === 0 ) {
				foreach ( $dest_teams as $dst ) {
					if ( (int) ( $dst['id'] ?? 0 ) === $src_id ) {
						$matched = $src_id;
						break;
					}
				}
			}
			$team_map[ $src_id ] = $matched > 0 ? $matched : ( $first_dest_id > 0 ? $first_dest_id : $src_id );
		}

		$map_team = static function ( int $src_tid ) use ( $team_map, $first_dest_id ): int {
			if ( isset( $team_map[ $src_tid ] ) ) {
				return $team_map[ $src_tid ];
			}
			return $first_dest_id > 0 ? $first_dest_id : $src_tid;
		};

		$wpdb->query( "DELETE FROM {$files_table}" );
		$wpdb->query( "DELETE FROM {$notes_table}" );
		$wpdb->query( "DELETE FROM {$tasks_table}" );
		$wpdb->query( "DELETE FROM {$sections_table}" );
		$wpdb->query( "DELETE FROM {$projects_table}" );

		$counts = array(
			'projects' => 0,
			'sections' => 0,
			'tasks'    => 0,
			'notes'    => 0,
			'files'    => 0,
		);

		foreach ( ( isset( $data['projects'] ) && is_array( $data['projects'] ) ? $data['projects'] : array() ) as $row ) {
			if ( ! is_array( $row ) ) {
				continue;
			}
			$wpdb->insert(
				$projects_table,
				array(
					'id'           => (int) ( $row['id'] ?? 0 ),
					'team_id'      => $map_team( (int) ( $row['team_id'] ?? 0 ) ),
					'payload_json' => (string) ( $row['payload_json'] ?? '{}' ),
					'status'       => (string) ( $row['status'] ?? 'active' ),
					'sort_order'   => (int) ( $row['sort_order'] ?? 0 ),
					'created_at'   => (string) ( $row['created_at'] ?? current_time( 'mysql', true ) ),
					'updated_at'   => (string) ( $row['updated_at'] ?? current_time( 'mysql', true ) ),
					'archived_at'  => isset( $row['archived_at'] ) && $row['archived_at'] !== '' ? (string) $row['archived_at'] : null,
				)
			);
			$counts['projects'] += 1;
		}

		foreach ( ( isset( $data['sections'] ) && is_array( $data['sections'] ) ? $data['sections'] : array() ) as $row ) {
			if ( ! is_array( $row ) ) {
				continue;
			}
			$wpdb->insert(
				$sections_table,
				array(
					'id'           => (int) ( $row['id'] ?? 0 ),
					'team_id'      => $map_team( (int) ( $row['team_id'] ?? 0 ) ),
					'project_id'   => (int) ( $row['project_id'] ?? 0 ),
					'payload_json' => (string) ( $row['payload_json'] ?? '{}' ),
					'sort_order'   => (int) ( $row['sort_order'] ?? 0 ),
					'created_at'   => (string) ( $row['created_at'] ?? current_time( 'mysql', true ) ),
				)
			);
			$counts['sections'] += 1;
		}

		foreach ( ( isset( $data['tasks'] ) && is_array( $data['tasks'] ) ? $data['tasks'] : array() ) as $row ) {
			if ( ! is_array( $row ) ) {
				continue;
			}
			$wpdb->insert(
				$tasks_table,
				array(
					'id'             => (int) ( $row['id'] ?? 0 ),
					'team_id'        => $map_team( (int) ( $row['team_id'] ?? 0 ) ),
					'project_id'     => (int) ( $row['project_id'] ?? 0 ),
					'section_id'     => (int) ( $row['section_id'] ?? 0 ),
					'parent_task_id' => (int) ( $row['parent_task_id'] ?? 0 ),
					'payload_json'   => (string) ( $row['payload_json'] ?? '{}' ),
					'status'         => (string) ( $row['status'] ?? 'todo' ),
					'sort_order'     => (int) ( $row['sort_order'] ?? 0 ),
					'completed_at'   => isset( $row['completed_at'] ) && $row['completed_at'] !== '' ? (string) $row['completed_at'] : null,
					'created_at'     => (string) ( $row['created_at'] ?? current_time( 'mysql', true ) ),
					'updated_at'     => (string) ( $row['updated_at'] ?? current_time( 'mysql', true ) ),
				)
			);
			$counts['tasks'] += 1;
		}

		foreach ( ( isset( $data['notes'] ) && is_array( $data['notes'] ) ? $data['notes'] : array() ) as $row ) {
			if ( ! is_array( $row ) ) {
				continue;
			}
			$wpdb->insert(
				$notes_table,
				array(
					'id'           => (int) ( $row['id'] ?? 0 ),
					'team_id'      => $map_team( (int) ( $row['team_id'] ?? 0 ) ),
					'task_id'      => (int) ( $row['task_id'] ?? 0 ),
					'payload_json' => (string) ( $row['payload_json'] ?? '{}' ),
					'created_at'   => (string) ( $row['created_at'] ?? current_time( 'mysql', true ) ),
				)
			);
			$counts['notes'] += 1;
		}

		foreach ( ( isset( $data['files'] ) && is_array( $data['files'] ) ? $data['files'] : array() ) as $row ) {
			if ( ! is_array( $row ) ) {
				continue;
			}
			$wpdb->insert(
				$files_table,
				array(
					'id'           => (int) ( $row['id'] ?? 0 ),
					'team_id'      => $map_team( (int) ( $row['team_id'] ?? 0 ) ),
					'task_id'      => (int) ( $row['task_id'] ?? 0 ),
					'storage_path' => (string) ( $row['storage_path'] ?? '' ),
					'payload_json' => (string) ( $row['payload_json'] ?? '{}' ),
					'created_at'   => (string) ( $row['created_at'] ?? current_time( 'mysql', true ) ),
				)
			);
			$counts['files'] += 1;
		}

		if ( isset( $data['tagsByTeam'] ) && is_array( $data['tagsByTeam'] ) ) {
			foreach ( $data['tagsByTeam'] as $src_tid => $tags ) {
				if ( ! is_array( $tags ) ) {
					continue;
				}
				$dest_tid = $map_team( (int) $src_tid );
				if ( $dest_tid > 0 ) {
					Neo_Pulse_App_Tasks_Store::save_tags( $dest_tid, $tags );
				}
			}
		}

		return $counts;
	}
}
