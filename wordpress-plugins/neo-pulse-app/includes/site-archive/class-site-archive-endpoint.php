<?php
/**
 * Sync-key guarded site archive pull HTTP endpoint.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Site_Archive_Endpoint {

	/**
	 * @param string              $subpath Path after site-archive/ (pull).
	 * @param array<string,mixed> $body    JSON body.
	 */
	public static function dispatch_http( string $subpath, string $method, array $body ): void {
		$subpath = trim( $subpath, '/' );
		if ( $subpath === 'changes' && strtoupper( $method ) === 'POST' ) {
			$user = Neo_Pulse_App_Auth_Session::require_user();
			if ( ! $user ) {
				Neo_Pulse_App_Api_Dispatcher::send_json( array( 'ok' => false, 'error' => 'Unauthorized' ), 401 );
				return;
			}
			$params = array(
				'siteId'    => trim( (string) ( $body['siteId'] ?? '' ) ),
				'siteName'  => trim( (string) ( $body['siteName'] ?? '' ) ),
				'startDate' => trim( (string) ( $body['startDate'] ?? gmdate( 'Y-m-d', strtotime( '-90 days' ) ) ) ),
				'endDate'   => trim( (string) ( $body['endDate'] ?? gmdate( 'Y-m-d' ) ) ),
				'limit'     => isset( $body['limit'] ) ? max( 1, min( 30, (int) $body['limit'] ) ) : 25,
			);
			$res = Neo_Pulse_App_Platform_Data_Archive_Tools::tool_seo_repo_site_changes(
				$body,
				$params,
				(string) ( $body['siteName'] ?? '' )
			);
			Neo_Pulse_App_Api_Dispatcher::send_json( $res, 200 );
			return;
		}

		$auth = Neo_Pulse_App_White_Label_Sync_Endpoint::require_sync_key();
		if ( $auth !== null ) {
			Neo_Pulse_App_Api_Dispatcher::send_json( $auth['body'], $auth['statusCode'] );
			return;
		}
		if ( $subpath === 'pull' && $method === 'POST' ) {
			$result = self::handle_pull( $body );
		} else {
			$result = array(
				'statusCode' => 404,
				'body'       => array( 'ok' => false, 'error' => 'Not found', 'path' => 'site-archive/' . $subpath ),
			);
		}
		Neo_Pulse_App_Api_Dispatcher::send_json( $result['body'], $result['statusCode'] );
	}

	/**
	 * @param array<string,mixed> $body
	 * @return array{statusCode:int,body:array<string,mixed>}
	 */
	public static function handle_pull( array $body ): array {
		if ( function_exists( 'set_time_limit' ) ) {
			set_time_limit( 300 );
		}
		$pulled = Neo_Pulse_App_Site_Archive_Pull::pull( $body );
		$code   = ! empty( $pulled['ok'] ) ? 200 : 400;
		return array(
			'statusCode' => $code,
			'body'       => $pulled,
		);
	}
}
