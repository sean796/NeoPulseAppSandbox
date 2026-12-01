<?php
/**
 * White Label warehouse sync REST endpoints (Bearer / X-API-Key, separate sync key).
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_White_Label_Sync_Endpoint {

	/**
	 * @param string              $subpath Path after organic-dashboard/white-label/ (sync or sync-status).
	 * @param array<string,mixed> $body    JSON body.
	 */
	public static function dispatch_http( string $subpath, string $method, array $body ): void {
		$auth = self::require_sync_key();
		if ( $auth !== null ) {
			Neo_Pulse_App_Api_Dispatcher::send_json( $auth['body'], $auth['statusCode'] );
			return;
		}
		if ( $subpath === 'sync' && $method === 'POST' ) {
			$result = self::handle_sync( $body );
		} elseif ( $subpath === 'sync-status' && $method === 'GET' ) {
			$result = self::handle_sync_status();
		} elseif ( $subpath === 'prune-queries' && $method === 'POST' ) {
			$result = self::handle_prune_queries( $body );
		} elseif ( $subpath === 'wipe-reporting-data' && $method === 'POST' ) {
			$result = self::handle_wipe_reporting_data( $body );
		} else {
			$result = array(
				'statusCode' => 404,
				'body'       => array( 'ok' => false, 'error' => 'Not found', 'path' => 'organic-dashboard/white-label/' . $subpath ),
			);
		}
		Neo_Pulse_App_Api_Dispatcher::send_json( $result['body'], $result['statusCode'] );
	}

	/**
	 * @return array{statusCode:int,body:array<string,mixed>}|null Null when authorized.
	 */
	public static function require_sync_key(): ?array {
		$expected = class_exists( 'Neo_Pulse_App_Secrets' ) ? Neo_Pulse_App_Secrets::white_label_sync_key() : '';
		if ( $expected === '' ) {
			return array(
				'statusCode' => 503,
				'body'       => array( 'ok' => false, 'error' => 'White Label sync key is not configured on this server.' ),
			);
		}
		$provided = self::extract_key();
		if ( $provided === '' || ! hash_equals( $expected, $provided ) ) {
			return array(
				'statusCode' => 401,
				'body'       => array( 'ok' => false, 'error' => 'Invalid or missing White Label sync key.' ),
			);
		}
		return null;
	}

	/**
	 * @param array<string,mixed> $body {siteId, mode: daily|backfill, source, chunkStart?, chunkEnd?}
	 * @return array{statusCode:int,body:array<string,mixed>}
	 */
	public static function handle_sync( array $body ): array {
		$site_id = trim( (string) ( $body['siteId'] ?? '' ) );
		$mode    = trim( (string) ( $body['mode'] ?? '' ) );
		$source  = trim( (string) ( $body['source'] ?? '' ) );
		if ( $site_id === '' || $mode === '' || $source === '' ) {
			return array(
				'statusCode' => 400,
				'body'       => array( 'ok' => false, 'error' => 'siteId, mode, and source are required.' ),
			);
		}
		$chunk_start = isset( $body['chunkStart'] ) ? trim( (string) $body['chunkStart'] ) : null;
		$chunk_end   = isset( $body['chunkEnd'] ) ? trim( (string) $body['chunkEnd'] ) : null;

		if ( function_exists( 'set_time_limit' ) ) {
			set_time_limit( 300 );
		}
		$result = Neo_Pulse_App_White_Label_Sync::sync_site( $site_id, $mode, $source, $chunk_start, $chunk_end );
		$code   = (int) ( $result['statusCode'] ?? 200 );
		unset( $result['statusCode'] );

		return array(
			'statusCode' => $code,
			'body'       => array_merge(
				array( 'siteId' => $site_id, 'source' => $source, 'mode' => $mode ),
				$result
			),
		);
	}

	/**
	 * @param array<string,mixed> $body {siteId, keep?}
	 * @return array{statusCode:int,body:array<string,mixed>}
	 */
	public static function handle_prune_queries( array $body ): array {
		$site_id = trim( (string) ( $body['siteId'] ?? '' ) );
		if ( $site_id === '' ) {
			return array(
				'statusCode' => 400,
				'body'       => array( 'ok' => false, 'error' => 'siteId is required.' ),
			);
		}
		$keep = isset( $body['keep'] ) ? (int) $body['keep'] : Neo_Pulse_App_White_Label_Store::GSC_QUERIES_PER_DAY;
		if ( function_exists( 'set_time_limit' ) ) {
			set_time_limit( 300 );
		}
		$result = Neo_Pulse_App_White_Label_Store::prune_gsc_queries_for_site( $site_id, $keep );
		return array(
			'statusCode' => 200,
			'body'       => array(
				'ok'      => true,
				'siteId'  => $site_id,
				'keep'    => max( 1, $keep ),
				'deleted' => (int) $result['deleted'],
				'days'    => (int) $result['days'],
			),
		);
	}

	/**
	 * Truncate White Label MariaDB tables and delete Local Grid / share dirs on disk.
	 *
	 * @param array<string,mixed> $body {confirm:true}
	 * @return array{statusCode:int,body:array<string,mixed>}
	 */
	public static function handle_wipe_reporting_data( array $body ): array {
		if ( empty( $body['confirm'] ) ) {
			return array(
				'statusCode' => 400,
				'body'       => array( 'ok' => false, 'error' => 'confirm:true is required to wipe reporting data.' ),
			);
		}
		$tables = Neo_Pulse_App_Github_Seo_Data::wipe_warehouse_tables();
		$disk   = Neo_Pulse_App_Github_Seo_Data::wipe_reporting_disk();
		return array(
			'statusCode' => 200,
			'body'       => array(
				'ok'      => true,
				'tables'  => $tables,
				'disk'    => $disk,
				'wipedAt' => gmdate( 'c' ),
			),
		);
	}

	/**
	 * @return array{statusCode:int,body:array<string,mixed>}
	 */
	public static function handle_sync_status(): array {
		$log   = Neo_Pulse_App_White_Label_Store::get_all_sync_status();
		$sites = array();
		foreach ( Neo_Pulse_App_Organic_Dashboard_White_Label::list_portfolio_sites() as $site ) {
			$meta    = Neo_Pulse_App_Organic_Dashboard_White_Label::site_public_meta( $site );
			$sources = array();
			foreach ( Neo_Pulse_App_White_Label_Sync::SOURCES as $source ) {
				$row               = $log[ $meta['id'] ][ $source ] ?? null;
				$sources[ $source ] = is_array( $row )
					? array(
						'status'         => (string) $row['status'],
						'message'        => (string) ( $row['message'] ?? '' ),
						'lastSyncedDate' => $row['last_synced_date'] ?? null,
						'earliestDate'   => $row['earliest_date'] ?? null,
						'latestDate'     => $row['latest_date'] ?? null,
						'updatedAt'      => (string) $row['updated_at'],
					)
					: null;
			}
			$sites[] = array(
				'siteId'  => $meta['id'],
				'name'    => $meta['name'],
				'slug'    => $meta['slug'],
				'sources' => $sources,
			);
		}
		return array(
			'statusCode' => 200,
			'body'       => array( 'ok' => true, 'sites' => $sites, 'generatedAt' => gmdate( 'c' ) ),
		);
	}

	private static function extract_key(): string {
		$header = '';
		if ( isset( $_SERVER['HTTP_AUTHORIZATION'] ) ) {
			$header = trim( (string) wp_unslash( $_SERVER['HTTP_AUTHORIZATION'] ) );
		} elseif ( isset( $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ) ) {
			$header = trim( (string) wp_unslash( $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ) );
		}
		if ( $header !== '' && preg_match( '/^Bearer\s+(\S+)/i', $header, $m ) ) {
			return trim( (string) $m[1] );
		}
		if ( isset( $_SERVER['HTTP_X_API_KEY'] ) ) {
			return trim( (string) wp_unslash( $_SERVER['HTTP_X_API_KEY'] ) );
		}
		return '';
	}
}
