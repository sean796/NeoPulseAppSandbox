<?php
/**
 * POST /api/blog-ideas/non-cannibal — Neo MCP gap ideas with notes.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Blog_Ideas_Non_Cannibal_Route {

	/**
	 * @param string              $subpath Route after blog-ideas/.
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
		if ( $subpath === 'non-cannibal' && strtoupper( $method ) === 'POST' ) {
			@set_time_limit( 300 );

			$site = Neo_Pulse_App_Sites_Sync::hydrate_site_for_server_run(
				array(
					'id'      => trim( (string) ( $body['siteId'] ?? '' ) ),
					'name'    => trim( (string) ( $body['siteName'] ?? '' ) ),
					'siteUrl' => trim( (string) ( $body['siteUrl'] ?? '' ) ),
				)
			);

			if (
				trim( (string) ( $site['siteUrl'] ?? '' ) ) === ''
				|| trim( (string) ( $site['username'] ?? '' ) ) === ''
				|| trim( (string) ( $site['appPassword'] ?? '' ) ) === ''
			) {
				Neo_Pulse_App_Api_Dispatcher::send_json(
					array(
						'ok'    => false,
						'error' => 'Site is missing WordPress credentials',
					),
					400
				);
				return;
			}

			$args = array(
				'count'             => (int) ( $body['count'] ?? 0 ),
				'topic'             => trim( (string) ( $body['topic'] ?? '' ) ),
				'gscKeywords'       => isset( $body['gscKeywords'] ) && is_array( $body['gscKeywords'] ) ? $body['gscKeywords'] : array(),
				'contentScope'      => isset( $body['contentScope'] ) && is_array( $body['contentScope'] ) ? $body['contentScope'] : array( 'posts' ),
				'slots'             => isset( $body['slots'] ) && is_array( $body['slots'] ) ? $body['slots'] : array(),
				'promptWatchApiKey' => trim( (string) ( $body['promptWatchApiKey'] ?? '' ) ),
			);

			$result = Neo_Pulse_App_Blog_Ideas_Non_Cannibal::generate( $site, $args );
			if ( is_wp_error( $result ) ) {
				Neo_Pulse_App_Api_Dispatcher::send_json(
					array(
						'ok'    => false,
						'error' => $result->get_error_message(),
					),
					500
				);
				return;
			}

			Neo_Pulse_App_Api_Dispatcher::send_json( $result, 200 );
			return;
		}

		Neo_Pulse_App_Api_Dispatcher::send_json( array( 'error' => 'Not found' ), 404 );
	}
}
