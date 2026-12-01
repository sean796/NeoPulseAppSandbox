<?php
/**
 * POST /api/html-proof/run — property Skills Run for one site.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Html_Proof_Route {

	/**
	 * @param string              $subpath Route after html-proof/.
	 * @param string              $method  HTTP method.
	 * @param array<string,mixed> $body    JSON body.
	 */
	public static function dispatch_http( string $subpath, string $method, array $body ): void {
		$user = Neo_Pulse_App_Auth_Session::require_user();
		if ( ! $user ) {
			Neo_Pulse_App_Api_Dispatcher::send_json( array( 'error' => 'Unauthorized' ), 401 );
			return;
		}

		$subpath = trim( $subpath, '/' );
		if ( $subpath === 'run' && strtoupper( $method ) === 'POST' ) {
			$site_id = trim( (string) ( $body['siteId'] ?? '' ) );
			$post_id = (int) ( $body['postId'] ?? 0 );
			$site    = array(
				'id'          => $site_id,
				'name'        => trim( (string) ( $body['siteName'] ?? '' ) ),
				'siteUrl'     => trim( (string) ( $body['siteUrl'] ?? '' ) ),
				'username'    => trim( (string) ( $body['username'] ?? '' ) ),
				'appPassword' => (string) ( $body['appPassword'] ?? '' ),
				'locations'   => isset( $body['locations'] ) && is_array( $body['locations'] ) ? $body['locations'] : array(),
				'napInfo'     => isset( $body['napInfo'] ) && is_array( $body['napInfo'] ) ? $body['napInfo'] : array(),
			);

			if ( $post_id > 0 ) {
				@set_time_limit( 180 );
				$proof = Neo_Pulse_App_Html_Proof_Worker::proof_one_post(
					$site,
					array(
						'id'    => $post_id,
						'title' => trim( (string) ( $body['title'] ?? '' ) ),
						'url'   => trim( (string) ( $body['url'] ?? '' ) ),
					)
				);
				if ( is_wp_error( $proof ) ) {
					Neo_Pulse_App_Api_Dispatcher::send_json(
						array(
							'ok'     => false,
							'postId' => $post_id,
							'error'  => $proof->get_error_message(),
						),
						500
					);
					return;
				}
				Neo_Pulse_App_Api_Dispatcher::send_json( $proof, 200 );
				return;
			}

			$team_id = (int) ( $body['teamId'] ?? 0 );
			$to      = trim( (string) ( $body['to'] ?? '' ) );
			$opts    = array(
				'source' => 'pulse_assist',
				'siteId' => $site_id,
				'teamId' => $team_id,
				'userId' => (int) ( $user['id'] ?? 0 ),
				'to'     => $to !== '' ? $to : Neo_Pulse_App_Html_Proof_Schedule::DEFAULT_TO,
				'site'   => $site,
			);

			$started = Neo_Pulse_App_Html_Proof_Runner::start( $opts );
			if ( empty( $started['ok'] ) || empty( $started['runId'] ) ) {
				Neo_Pulse_App_Api_Dispatcher::send_json( $started, 500 );
				return;
			}

			Neo_Pulse_App_Api_Dispatcher::send_json(
				array(
					'ok'      => true,
					'started' => true,
					'runId'   => (int) $started['runId'],
					'runIds'  => array( (int) $started['runId'] ),
				),
				202
			);

			if ( function_exists( 'fastcgi_finish_request' ) ) {
				fastcgi_finish_request();
			}
			if ( function_exists( 'ignore_user_abort' ) ) {
				ignore_user_abort( true );
			}
			@set_time_limit( 900 );

			Neo_Pulse_App_Html_Proof_Runner::finish( $started );
			return;
		}

		Neo_Pulse_App_Api_Dispatcher::send_json( array( 'error' => 'Not found' ), 404 );
	}
}
