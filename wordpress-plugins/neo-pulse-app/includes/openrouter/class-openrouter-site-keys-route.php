<?php
/**
 * GET/POST /api/openrouter/site-keys (masked status; verify + save/clear).
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Openrouter_Site_Keys_Route {

	/**
	 * @param string              $method HTTP method.
	 * @param array<string,mixed> $body   JSON body.
	 */
	public static function dispatch_http( string $method, array $body ): void {
		if ( $method === 'GET' ) {
			self::get_status( $body );
			return;
		}
		if ( $method === 'POST' ) {
			self::post_mutate( $body );
			return;
		}
		Neo_Pulse_App_Api_Dispatcher::send_json(
			array(
				'ok'    => false,
				'error' => 'Method not allowed',
			),
			405
		);
	}

	/**
	 * @param array<string,mixed> $body
	 */
	private static function get_status( array $body ): void {
		$site_id = self::site_id_from_request( $body );
		if ( $site_id === '' ) {
			Neo_Pulse_App_Api_Dispatcher::send_json(
				array(
					'ok'    => false,
					'error' => 'siteId is required',
				),
				400
			);
			return;
		}
		$status = Neo_Pulse_App_Site_Openrouter_Keys::status_for_site_id( $site_id );
		Neo_Pulse_App_Api_Dispatcher::send_json(
			array(
				'ok'         => true,
				'siteId'     => $site_id,
				'configured' => ! empty( $status['configured'] ),
				'keyHint'    => (string) ( $status['keyHint'] ?? '' ),
				'updatedAt'  => (string) ( $status['updatedAt'] ?? '' ),
			)
		);
	}

	/**
	 * @param array<string,mixed> $body
	 */
	private static function post_mutate( array $body ): void {
		$site_id = self::site_id_from_request( $body );
		if ( $site_id === '' ) {
			Neo_Pulse_App_Api_Dispatcher::send_json(
				array(
					'ok'    => false,
					'error' => 'siteId is required',
				),
				400
			);
			return;
		}

		$clear = ! empty( $body['clear'] );
		if ( $clear ) {
			try {
				$status = Neo_Pulse_App_Site_Openrouter_Keys::clear_site_key( $site_id );
			} catch ( Exception $e ) {
				Neo_Pulse_App_Api_Dispatcher::send_json(
					array(
						'ok'    => false,
						'error' => $e->getMessage(),
					),
					400
				);
				return;
			}
			Neo_Pulse_App_Api_Dispatcher::send_json(
				array(
					'ok'         => true,
					'siteId'     => $site_id,
					'configured' => false,
					'keyHint'    => '',
					'updatedAt'  => (string) ( $status['updatedAt'] ?? '' ),
				)
			);
			return;
		}

		$api_key = '';
		if ( isset( $body['apiKey'] ) && is_string( $body['apiKey'] ) ) {
			$api_key = trim( $body['apiKey'] );
		} elseif ( isset( $body['openRouterApiKey'] ) && is_string( $body['openRouterApiKey'] ) ) {
			$api_key = trim( $body['openRouterApiKey'] );
		}
		if ( $api_key === '' ) {
			Neo_Pulse_App_Api_Dispatcher::send_json(
				array(
					'ok'    => false,
					'error' => 'apiKey is required (or pass clear: true)',
				),
				400
			);
			return;
		}

		try {
			$status = Neo_Pulse_App_Site_Openrouter_Keys::save_site_key( $site_id, $api_key );
		} catch ( Exception $e ) {
			Neo_Pulse_App_Api_Dispatcher::send_json(
				array(
					'ok'    => false,
					'error' => $e->getMessage(),
				),
				400
			);
			return;
		}

		Neo_Pulse_App_Api_Dispatcher::send_json(
			array(
				'ok'         => true,
				'siteId'     => $site_id,
				'configured' => ! empty( $status['configured'] ),
				'keyHint'    => (string) ( $status['keyHint'] ?? '' ),
				'updatedAt'  => (string) ( $status['updatedAt'] ?? '' ),
			)
		);
	}

	/**
	 * @param array<string,mixed> $body
	 */
	private static function site_id_from_request( array $body ): string {
		if ( isset( $body['siteId'] ) && is_string( $body['siteId'] ) ) {
			$id = trim( $body['siteId'] );
			if ( $id !== '' ) {
				return $id;
			}
		}
		if ( isset( $_GET['siteId'] ) ) {
			return trim( (string) wp_unslash( $_GET['siteId'] ) );
		}
		if ( isset( $_SERVER['HTTP_X_NEO_PULSE_SITE_ID'] ) ) {
			return trim( (string) wp_unslash( $_SERVER['HTTP_X_NEO_PULSE_SITE_ID'] ) );
		}
		return '';
	}
}
