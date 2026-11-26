<?php
/**
 * /api/blog-table-usage/* — live-prompt for Details drawer.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Blog_Table_Usage_Route {

	/**
	 * @param string              $subpath Route after blog-table-usage/.
	 * @param string              $method  HTTP method.
	 * @param array<string,mixed> $body    JSON body.
	 */
	public static function dispatch_http( string $subpath, string $method, array $body ): void {
		$user = Neo_Pulse_App_Auth_Session::require_user();
		if ( ! $user ) {
			return;
		}
		unset( $body );
		$subpath = trim( $subpath, '/' );
		if ( $method === 'GET' && ( $subpath === 'live-prompt' || $subpath === '' ) ) {
			$live = '';
			if ( class_exists( 'Neo_Pulse_App_Blog_Table_Usage_Inject' ) ) {
				$live = Neo_Pulse_App_Blog_Table_Usage_Inject::live_prompt_text();
			}
			Neo_Pulse_App_Api_Dispatcher::send_json(
				array(
					'ok'         => true,
					'livePrompt' => $live,
					'updatedAt'  => '',
				)
			);
			return;
		}
		Neo_Pulse_App_Api_Dispatcher::send_json(
			array(
				'ok'    => false,
				'error' => 'Unknown blog-table-usage route',
				'path'  => 'blog-table-usage/' . $subpath,
			),
			404
		);
	}
}
