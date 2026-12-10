<?php
/**
 * /api/context-index/* — GET catalog with lastScore, POST retrieve, POST runs.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Context_Index_Route {

	const CHAT_URL = 'https://openrouter.ai/api/v1/chat/completions';

	const SYSTEM_PROMPT = 'You select Neo Pulse context index entries for a task. Choose at most 3 ids from the provided catalog. Copy ids verbatim. Return an empty ids array when none apply. Return JSON only matching the schema.';

	/**
	 * @param string              $subpath Route after context-index/.
	 * @param string              $method  HTTP method.
	 * @param array<string,mixed> $body    JSON body.
	 */
	public static function dispatch_http( string $subpath, string $method, array $body ): void {
		$user = Neo_Pulse_App_Auth_Session::require_user();
		if ( ! $user ) {
			Neo_Pulse_App_Api_Dispatcher::send_json( array( 'ok' => false, 'error' => 'Unauthorized' ), 401 );
			return;
		}

		$subpath = trim( $subpath, '/' );
		$method  = strtoupper( $method );

		if ( $subpath === '' && $method === 'GET' ) {
			self::handle_get_catalog();
			return;
		}

		if ( $subpath === 'retrieve' && $method === 'POST' ) {
			self::handle_retrieve( $body );
			return;
		}

		if ( $subpath === 'runs' && $method === 'POST' ) {
			self::handle_record_run( $body );
			return;
		}

		Neo_Pulse_App_Api_Dispatcher::send_json( array( 'ok' => false, 'error' => 'Not found' ), 404 );
	}

	private static function handle_get_catalog(): void {
		$entries = Neo_Pulse_App_Context_Index_Store::list_catalog_with_scores();
		if ( is_wp_error( $entries ) ) {
			$status = is_array( $entries->get_error_data() )
				? (int) ( $entries->get_error_data()['status'] ?? 500 )
				: 500;
			Neo_Pulse_App_Api_Dispatcher::send_json(
				array( 'ok' => false, 'error' => $entries->get_error_message() ),
				$status
			);
			return;
		}

		Neo_Pulse_App_Api_Dispatcher::send_json(
			array(
				'ok'      => true,
				'entries' => $entries,
			)
		);
	}

	/**
	 * @param array<string,mixed> $body JSON body.
	 */
	private static function handle_retrieve( array $body ): void {
		$task = isset( $body['task'] ) && is_string( $body['task'] ) ? trim( $body['task'] ) : '';
		if ( $task === '' ) {
			Neo_Pulse_App_Api_Dispatcher::send_json(
				array( 'ok' => false, 'error' => 'task is required' ),
				400
			);
			return;
		}

		$catalog = Neo_Pulse_App_Context_Index_Store::read_catalog();
		if ( is_wp_error( $catalog ) ) {
			$status = is_array( $catalog->get_error_data() )
				? (int) ( $catalog->get_error_data()['status'] ?? 500 )
				: 500;
			Neo_Pulse_App_Api_Dispatcher::send_json(
				array( 'ok' => false, 'error' => $catalog->get_error_message() ),
				$status
			);
			return;
		}

		$api_key = class_exists( 'Neo_Pulse_App_Chat_Openrouter' )
			? Neo_Pulse_App_Chat_Openrouter::api_key_from_request( $body )
			: '';
		if ( $api_key === '' ) {
			Neo_Pulse_App_Api_Dispatcher::send_json(
				array( 'ok' => false, 'error' => 'OpenRouter API key is not configured' ),
				500
			);
			return;
		}

		$model = class_exists( 'Neo_Pulse_App_Openrouter_Agent_Models' )
			? Neo_Pulse_App_Openrouter_Agent_Models::resolve( Neo_Pulse_App_Openrouter_Agent_Models::CATEGORY_RESEARCH )
			: 'deepseek/deepseek-v4.1-flash';

		$lines = array();
		foreach ( $catalog as $row ) {
			$lines[] = $row['id'] . ': ' . $row['description'];
		}
		$user_prompt = "Task:\n" . $task . "\n\nCatalog:\n" . implode( "\n", $lines );

		$payload = array(
			'model'           => $model,
			'temperature'     => 0,
			'max_tokens'      => 256,
			'messages'        => array(
				array( 'role' => 'system', 'content' => self::SYSTEM_PROMPT ),
				array( 'role' => 'user', 'content' => $user_prompt ),
			),
			'response_format' => array(
				'type'        => 'json_schema',
				'json_schema' => array(
					'name'   => 'context_index_pick',
					'strict' => true,
					'schema' => array(
						'type'                 => 'object',
						'properties'           => array(
							'ids' => array(
								'type'  => 'array',
								'items' => array( 'type' => 'string' ),
							),
						),
						'required'             => array( 'ids' ),
						'additionalProperties' => false,
					),
				),
			),
		);

		$headers = class_exists( 'Neo_Pulse_App_Openrouter_Attribution' )
			? Neo_Pulse_App_Openrouter_Attribution::request_headers( $api_key )
			: array(
				'Authorization' => 'Bearer ' . $api_key,
				'Content-Type'  => 'application/json',
			);

		$response = wp_remote_post(
			self::CHAT_URL,
			array(
				'timeout' => 30,
				'headers' => $headers,
				'body'    => wp_json_encode( $payload ),
			)
		);

		if ( is_wp_error( $response ) ) {
			Neo_Pulse_App_Api_Dispatcher::send_json(
				array( 'ok' => false, 'error' => $response->get_error_message() ),
				502
			);
			return;
		}

		$http_code = (int) wp_remote_retrieve_response_code( $response );
		$raw_body  = (string) wp_remote_retrieve_body( $response );
		if ( $http_code < 200 || $http_code >= 300 ) {
			Neo_Pulse_App_Api_Dispatcher::send_json(
				array( 'ok' => false, 'error' => 'OpenRouter error (' . $http_code . ')' ),
				502
			);
			return;
		}

		$decoded = json_decode( $raw_body, true );
		$content = is_array( $decoded )
			&& isset( $decoded['choices'][0]['message']['content'] )
			&& is_string( $decoded['choices'][0]['message']['content'] )
			? $decoded['choices'][0]['message']['content']
			: '';

		$filtered = Neo_Pulse_App_Context_Index_Store::filter_picked_ids( $content, $catalog );
		if ( is_wp_error( $filtered ) ) {
			Neo_Pulse_App_Api_Dispatcher::send_json(
				array( 'ok' => false, 'error' => $filtered->get_error_message() ),
				502
			);
			return;
		}

		$out = array(
			'ok'      => true,
			'matches' => $filtered['matches'],
		);
		if ( $filtered['hadUnknownOnly'] ) {
			$out['error'] = 'No returned ids matched the catalog';
		}

		Neo_Pulse_App_Api_Dispatcher::send_json( $out );
	}

	/**
	 * @param array<string,mixed> $body JSON body.
	 */
	private static function handle_record_run( array $body ): void {
		$task       = isset( $body['task'] ) && is_string( $body['task'] ) ? $body['task'] : '';
		$loaded_ids = isset( $body['loadedIds'] ) && is_array( $body['loadedIds'] ) ? $body['loadedIds'] : array();
		$score      = array_key_exists( 'score', $body ) ? $body['score'] : null;

		$run = Neo_Pulse_App_Context_Index_Store::record_run( $task, $loaded_ids, $score );
		if ( is_wp_error( $run ) ) {
			$status = is_array( $run->get_error_data() )
				? (int) ( $run->get_error_data()['status'] ?? 400 )
				: 400;
			Neo_Pulse_App_Api_Dispatcher::send_json(
				array( 'ok' => false, 'error' => $run->get_error_message() ),
				$status
			);
			return;
		}

		Neo_Pulse_App_Api_Dispatcher::send_json(
			array(
				'ok'  => true,
				'run' => $run,
			)
		);
	}
}
