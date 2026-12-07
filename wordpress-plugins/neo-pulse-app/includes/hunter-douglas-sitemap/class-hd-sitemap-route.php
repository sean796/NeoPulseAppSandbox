<?php
/**
 * POST /api/hunter-douglas-sitemap-optimizer/run: property Skills Run for one blinds site.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Hd_Sitemap_Route {

	/**
	 * @param array<string,mixed> $body JSON body.
	 */
	public static function dispatch_http( string $subpath, string $method, array $body ): void {
		$user = Neo_Pulse_App_Auth_Session::require_user();
		if ( ! $user ) {
			Neo_Pulse_App_Api_Dispatcher::send_json( array( 'error' => 'Unauthorized' ), 401 );
			return;
		}
		if ( trim( $subpath, '/' ) === 'catalog' && strtoupper( $method ) === 'GET' ) {
			self::send_catalog_prompt_block();
			return;
		}
		if ( trim( $subpath, '/' ) !== 'run' || strtoupper( $method ) !== 'POST' ) {
			Neo_Pulse_App_Api_Dispatcher::send_json( array( 'error' => 'Not found' ), 404 );
			return;
		}
		$site_id = trim( (string) ( $body['siteId'] ?? '' ) );
		$started = Neo_Pulse_App_Hd_Sitemap_Runner::start(
			array(
				'source' => 'pulse_assist',
				'siteId' => $site_id,
				'teamId' => (int) ( $body['teamId'] ?? 0 ),
				'userId' => (int) ( $user['id'] ?? 0 ),
				'site'   => array(
					'id'               => $site_id,
					'name'             => trim( (string) ( $body['siteName'] ?? '' ) ),
					'siteUrl'          => trim( (string) ( $body['siteUrl'] ?? '' ) ),
					'username'         => trim( (string) ( $body['username'] ?? '' ) ),
					'appPassword'      => (string) ( $body['appPassword'] ?? '' ),
					'serviceCountry'   => trim( (string) ( $body['serviceCountry'] ?? '' ) ),
					'entitySitemapUrl' => trim( (string) ( $body['entitySitemapUrl'] ?? '' ) ),
					'locations'        => isset( $body['locations'] ) && is_array( $body['locations'] ) ? $body['locations'] : array(),
				),
			)
		);
		if ( empty( $started['ok'] ) || empty( $started['runId'] ) ) {
			Neo_Pulse_App_Api_Dispatcher::send_json( $started, 500 );
			return;
		}
		Neo_Pulse_App_Api_Dispatcher::send_json(
			array(
				'ok'             => true,
				'started'        => true,
				'alreadyRunning' => ! empty( $started['alreadyRunning'] ),
				'runId'          => (int) $started['runId'],
				'runIds'         => array( (int) $started['runId'] ),
			),
			202
		);
		if ( ! empty( $started['alreadyRunning'] ) ) {
			return;
		}
		if ( function_exists( 'fastcgi_finish_request' ) ) {
			fastcgi_finish_request();
		}
		if ( function_exists( 'ignore_user_abort' ) ) {
			ignore_user_abort( true );
		}
		@set_time_limit( 900 );
		Neo_Pulse_App_Hd_Sitemap_Runner::finish( $started );
	}

	/** GET /api/hunter-douglas-sitemap-optimizer/catalog?country=Canada|United States */
	private static function send_catalog_prompt_block(): void {
		$country = isset( $_GET['country'] ) ? sanitize_text_field( wp_unslash( (string) $_GET['country'] ) ) : '';
		$region  = Neo_Pulse_App_Hd_Sitemap_Catalog::region_for_site( array( 'serviceCountry' => $country ) );
		if ( $region === '' ) {
			Neo_Pulse_App_Api_Dispatcher::send_json( array( 'error' => 'Hunter Douglas catalog needs country Canada or United States.' ), 400 );
			return;
		}
		$block = Neo_Pulse_App_Hd_Sitemap_Catalog::prompt_block( $region );
		if ( is_wp_error( $block ) ) {
			Neo_Pulse_App_Api_Dispatcher::send_json( array( 'error' => $block->get_error_message() ), 500 );
			return;
		}
		Neo_Pulse_App_Api_Dispatcher::send_json( array( 'ok' => true, 'region' => $region, 'block' => $block ) );
	}
}
