<?php
/**
 * Context Index catalog reader and run score store.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Context_Index_Store {

	const MAX_PICK_RESULTS = 3;

	/**
	 * Default path to the generated context-index.json catalog.
	 */
	public static function catalog_path(): string {
		return __DIR__ . '/context-index.json';
	}

	/**
	 * Read the catalog entries from disk.
	 *
	 * @param string|null $catalog_path Optional override for tests.
	 * @return array<int,array{id:string,description:string,path:string}>|WP_Error
	 */
	public static function read_catalog( ?string $catalog_path = null ) {
		$path = $catalog_path !== null ? $catalog_path : self::catalog_path();
		if ( ! is_file( $path ) || ! is_readable( $path ) ) {
			return new WP_Error(
				'neo-pulse_context_index_missing',
				'Context index catalog not found',
				array( 'status' => 500 )
			);
		}

		$raw = file_get_contents( $path );
		if ( $raw === false ) {
			return new WP_Error(
				'neo-pulse_context_index_unreadable',
				'Could not read context index catalog',
				array( 'status' => 500 )
			);
		}

		$decoded = json_decode( $raw, true );
		if ( ! is_array( $decoded ) || ! isset( $decoded['entries'] ) || ! is_array( $decoded['entries'] ) ) {
			return new WP_Error(
				'neo-pulse_context_index_invalid',
				'Context index catalog JSON is invalid',
				array( 'status' => 500 )
			);
		}

		$entries = array();
		foreach ( $decoded['entries'] as $row ) {
			if ( ! is_array( $row ) ) {
				continue;
			}
			$id   = isset( $row['id'] ) && is_string( $row['id'] ) ? trim( $row['id'] ) : '';
			$desc = isset( $row['description'] ) && is_string( $row['description'] ) ? trim( $row['description'] ) : '';
			$file = isset( $row['path'] ) && is_string( $row['path'] ) ? trim( $row['path'] ) : '';
			if ( $id === '' || $desc === '' || $file === '' ) {
				continue;
			}
			$entries[] = array(
				'id'          => $id,
				'description' => $desc,
				'path'        => $file,
			);
		}

		return $entries;
	}

	/**
	 * Read saved runs and latest scores per id.
	 *
	 * @return array{runs:array<int,array<string,mixed>>,lastScores:array<string,float>}
	 */
	public static function read_runs_state(): array {
		$data = Neo_Pulse_App_Json_File_Store::read( Neo_Pulse_App_Data_Paths::context_index_runs_path() );
		if ( ! is_array( $data ) ) {
			return array(
				'runs'       => array(),
				'lastScores' => array(),
			);
		}
		$runs       = isset( $data['runs'] ) && is_array( $data['runs'] ) ? $data['runs'] : array();
		$last_raw   = isset( $data['lastScores'] ) && is_array( $data['lastScores'] ) ? $data['lastScores'] : array();
		$last_score = array();
		foreach ( $last_raw as $k => $v ) {
			if ( is_string( $k ) && is_numeric( $v ) ) {
				$last_score[ $k ] = (float) $v;
			}
		}
		return array(
			'runs'       => $runs,
			'lastScores' => $last_score,
		);
	}

	/**
	 * Return every catalog row merged with its latest recorded score (or null).
	 *
	 * @param string|null $catalog_path Optional override for tests.
	 * @return array<int,array{id:string,description:string,path:string,lastScore:float|null}>|WP_Error
	 */
	public static function list_catalog_with_scores( ?string $catalog_path = null ) {
		$catalog = self::read_catalog( $catalog_path );
		if ( is_wp_error( $catalog ) ) {
			return $catalog;
		}
		$state      = self::read_runs_state();
		$last_score = $state['lastScores'];

		$out = array();
		foreach ( $catalog as $entry ) {
			$id    = $entry['id'];
			$out[] = array(
				'id'          => $id,
				'description' => $entry['description'],
				'path'        => $entry['path'],
				'lastScore'   => array_key_exists( $id, $last_score ) ? $last_score[ $id ] : null,
			);
		}
		return $out;
	}

	/**
	 * Append one scored run and replace lastScore for each loaded id.
	 *
	 * @param string           $task       Task description.
	 * @param array<int,mixed> $loaded_ids Ids loaded for the run.
	 * @param mixed            $score      Numeric score in [0, 1].
	 * @return array<string,mixed>|WP_Error
	 */
	public static function record_run( string $task, array $loaded_ids, $score ) {
		$task = trim( $task );
		if ( $task === '' ) {
			return new WP_Error(
				'neo-pulse_context_index_bad_task',
				'task is required',
				array( 'status' => 400 )
			);
		}

		if ( ! is_numeric( $score ) ) {
			return new WP_Error(
				'neo-pulse_context_index_bad_score',
				'score must be a number between 0 and 1',
				array( 'status' => 400 )
			);
		}
		$score_f = (float) $score;
		if ( is_nan( $score_f ) || is_infinite( $score_f ) || $score_f < 0.0 || $score_f > 1.0 ) {
			return new WP_Error(
				'neo-pulse_context_index_bad_score',
				'score must be between 0 and 1',
				array( 'status' => 400 )
			);
		}

		$clean_ids = array();
		foreach ( $loaded_ids as $raw_id ) {
			if ( ! is_string( $raw_id ) ) {
				continue;
			}
			$id = trim( $raw_id );
			if ( $id !== '' && ! in_array( $id, $clean_ids, true ) ) {
				$clean_ids[] = $id;
			}
		}

		$state = self::read_runs_state();
		$run   = array(
			'task'      => $task,
			'loadedIds' => $clean_ids,
			'score'     => $score_f,
			'createdAt' => gmdate( 'c' ),
		);

		$state['runs'][] = $run;
		foreach ( $clean_ids as $id ) {
			$state['lastScores'][ $id ] = $score_f;
		}

		$written = Neo_Pulse_App_Json_File_Store::write(
			Neo_Pulse_App_Data_Paths::context_index_runs_path(),
			$state
		);
		if ( ! $written ) {
			return new WP_Error(
				'neo-pulse_context_index_write_failed',
				'Failed to save context index run',
				array( 'status' => 500 )
			);
		}

		return $run;
	}

	/**
	 * Parse the model JSON response, keep only known catalog ids, preserve order, cap at 3.
	 *
	 * @param string                                                       $raw_json Raw model output.
	 * @param array<int,array{id:string,description:string,path:string}>   $catalog  Catalog rows.
	 * @return array{matches:array<int,array{id:string,description:string,path:string}>,hadUnknownOnly:bool}|WP_Error
	 */
	public static function filter_picked_ids( string $raw_json, array $catalog ) {
		$decoded = json_decode( trim( $raw_json ), true );
		if ( ! is_array( $decoded ) || ! isset( $decoded['ids'] ) || ! is_array( $decoded['ids'] ) ) {
			return new WP_Error(
				'neo-pulse_context_index_bad_model_json',
				'Model did not return valid context_index_pick JSON',
				array( 'status' => 502 )
			);
		}

		$by_id = array();
		foreach ( $catalog as $row ) {
			$by_id[ $row['id'] ] = $row;
		}

		$matches = array();
		$seen    = array();
		$had_any = false;

		foreach ( $decoded['ids'] as $candidate ) {
			if ( ! is_string( $candidate ) ) {
				continue;
			}
			$id = trim( $candidate );
			if ( $id === '' ) {
				continue;
			}
			$had_any = true;
			if ( isset( $seen[ $id ] ) || ! isset( $by_id[ $id ] ) ) {
				continue;
			}
			$seen[ $id ] = true;
			$matches[]   = $by_id[ $id ];
			if ( count( $matches ) >= self::MAX_PICK_RESULTS ) {
				break;
			}
		}

		return array(
			'matches'        => $matches,
			'hadUnknownOnly' => $had_any && count( $matches ) === 0,
		);
	}
}
