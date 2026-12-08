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
		$site    = array(
			'id'               => $site_id,
			'name'             => trim( (string) ( $body['siteName'] ?? '' ) ),
			'siteUrl'          => trim( (string) ( $body['siteUrl'] ?? '' ) ),
					'serviceCountry'   => trim( (string) ( $body['serviceCountry'] ?? '' ) ),
			'entitySitemapUrl' => trim( (string) ( $body['entitySitemapUrl'] ?? '' ) ),
			'locations'        => isset( $body['locations'] ) && is_array( $body['locations'] ) ? $body['locations'] : array(),
		);
		$post_id = (int) ( $body['postId'] ?? 0 );
		if ( $post_id > 0 ) {
			self::optimize_single_post( $site, $post_id, $body );
			return;
		}
		$started = Neo_Pulse_App_Hd_Sitemap_Runner::start(
			array(
				'source' => 'pulse_assist',
				'siteId' => $site_id,
				'teamId' => (int) ( $body['teamId'] ?? 0 ),
				'userId' => (int) ( $user['id'] ?? 0 ),
				'site'   => $site,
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

	/**
	 * Single-post mode for POST /api/hunter-douglas-sitemap-optimizer/run when postId is provided.
	 *
	 * @param array<string,mixed> $site
	 * @param array<string,mixed> $body
	 */
	private static function optimize_single_post( array $site, int $post_id, array $body ): void {
		$site   = self::hydrate_site_credentials( $site );
		$region = Neo_Pulse_App_Hd_Sitemap_Catalog::region_for_site( $site );
		if ( $region === '' ) {
			Neo_Pulse_App_Api_Dispatcher::send_json( array( 'ok' => false, 'error' => 'Set Canada or United States on the dealer profile before running Hunter Douglas media' ), 400 );
			return;
		}
		$ctx = Neo_Pulse_App_Hd_Sitemap_Worker::context( $region );
		if ( is_wp_error( $ctx ) ) {
			Neo_Pulse_App_Api_Dispatcher::send_json( array( 'ok' => false, 'error' => $ctx->get_error_message() ), 500 );
			return;
		}
		$rest_base = trim( (string) ( $body['restBase'] ?? '' ) );
		if ( $rest_base === '' ) {
			$rest_base = 'posts';
		}
		$post_type = trim( (string) ( $body['postType'] ?? '' ) );
		if ( $post_type === '' ) {
			$post_type = $rest_base === 'posts' ? 'post' : $rest_base;
		}
		$page = array(
			'postId'   => $post_id,
			'restBase' => $rest_base,
			'postType' => $post_type,
			'url'      => trim( (string) ( $body['url'] ?? '' ) ),
			'title'    => trim( (string) ( $body['title'] ?? '' ) ),
		);
		@set_time_limit( 300 );
		Neo_Pulse_App_Openrouter_Attribution::push_site( $site );
		try {
			$row = Neo_Pulse_App_Hd_Sitemap_Worker::optimize_page( $site, $page, $ctx );
		} finally {
			Neo_Pulse_App_Openrouter_Attribution::pop_site();
		}
		$ok = (string) ( $row['status'] ?? 'error' ) !== 'error';
		Neo_Pulse_App_Api_Dispatcher::send_json(
			array(
				'ok'     => $ok,
				'report' => $row,
				'error'  => $ok ? '' : (string) ( $row['summary'] ?? 'Hunter Douglas media pass failed' ),
			),
			$ok ? 200 : 500
		);
	}

	/**
	 * Merge saved WordPress credentials and profile fields from the Integrations mirror.
	 *
	 * @param array<string,mixed> $site
	 * @return array<string,mixed>
	 */
	private static function hydrate_site_credentials( array $site ): array {
		if ( ! class_exists( 'Neo_Pulse_App_Sites_Sync' ) ) {
			return $site;
		}
		$mirror   = Neo_Pulse_App_Sites_Sync::load_mirror();
		$site_id  = trim( (string) ( $site['id'] ?? '' ) );
		$site_url = rtrim( strtolower( trim( (string) ( $site['siteUrl'] ?? '' ) ) ), '/' );
		foreach ( (array) ( $mirror['sites'] ?? array() ) as $saved ) {
			if ( ! is_array( $saved ) ) {
				continue;
			}
			$saved_id  = trim( (string) ( $saved['id'] ?? '' ) );
			$saved_url = rtrim( strtolower( trim( (string) ( $saved['siteUrl'] ?? '' ) ) ), '/' );
			if ( ( $site_id !== '' && $saved_id === $site_id ) || ( $site_url !== '' && $saved_url === $site_url ) ) {
				$merged = $saved;
				foreach ( $site as $k => $v ) {
					if ( is_string( $v ) && trim( $v ) !== '' ) {
						$merged[ $k ] = $v;
					} elseif ( is_array( $v ) && $v !== array() ) {
						$merged[ $k ] = $v;
					}
				}
				return $merged;
			}
		}
		return $site;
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
