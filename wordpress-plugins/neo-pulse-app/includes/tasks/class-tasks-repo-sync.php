<?php
/**
 * Syncs client-linked tasks from wp_neo_pulse_team_tasks to clients/<slug>/tasks.json
 * in neodigitalca/neo-pulse-seo-data so local and live Render Reporting dashboards stay in sync.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Tasks_Repo_Sync {

	/** @return list<string> */
	public static function site_ids_for_payload( array $payload ): array {
		$ids = array();
		if ( isset( $payload['wordpressSiteIds'] ) && is_array( $payload['wordpressSiteIds'] ) ) {
			foreach ( $payload['wordpressSiteIds'] as $raw ) {
				$id = trim( (string) $raw );
				if ( $id !== '' && $id !== 'neo-pulse-internal' ) {
					$ids[] = $id;
				}
			}
		}
		$single = trim( (string) ( $payload['wordpressSiteId'] ?? '' ) );
		if ( $single !== '' && $single !== 'neo-pulse-internal' ) {
			$ids[] = $single;
		}
		return array_values( array_unique( $ids ) );
	}

	/**
	 * Normalize a DB task row + decoded payload into a repo task record.
	 *
	 * @param array<string,mixed> $row
	 * @param array<string,mixed> $payload
	 * @return array<string,mixed>|null
	 */
	public static function build_entry( array $row, array $payload ): ?array {
		$title = trim( (string) ( $payload['title'] ?? '' ) );
		if ( $title === '' ) {
			return null;
		}
		$doc_url = '';
		$links   = array();
		if ( isset( $payload['links'] ) && is_array( $payload['links'] ) ) {
			foreach ( $payload['links'] as $link ) {
				if ( ! is_array( $link ) ) {
					continue;
				}
				$url = trim( (string) ( $link['url'] ?? '' ) );
				if ( $url === '' ) {
					continue;
				}
				if ( $doc_url === '' && stripos( $url, 'docs.google.com' ) !== false ) {
					$doc_url = $url;
					continue;
				}
				$links[] = array(
					'url'   => $url,
					'label' => trim( (string) ( $link['label'] ?? '' ) ),
				);
			}
		}

		$entry = array(
			'id'          => (int) ( $row['id'] ?? 0 ),
			'title'       => $title,
			'status'      => (string) ( $row['status'] ?? 'todo' ),
			'dueDate'     => trim( (string) ( $payload['dueDate'] ?? '' ) ),
			'updatedAt'   => trim( (string) ( $row['updated_at'] ?? '' ) ),
			'docUrl'      => $doc_url !== '' ? $doc_url : null,
			'links'       => $links,
			'trackedStat' => is_array( $payload['trackedStat'] ?? null ) ? $payload['trackedStat'] : null,
		);
		return $entry;
	}

	/**
	 * Read synced tasks for one client from neo-pulse-seo-data.
	 *
	 * @return list<array<string,mixed>>
	 */
	public static function read_for_site( string $site_id ): array {
		if ( $site_id === '' || ! class_exists( 'Neo_Pulse_App_Github_Seo_Data' ) ) {
			return array();
		}
		try {
			$client = Neo_Pulse_App_Github_Seo_Data::client_by_site_id( $site_id );
			if ( ! is_array( $client ) || empty( $client['slug'] ) ) {
				return array();
			}
			$doc = Neo_Pulse_App_Github_Seo_Data::get_json( 'clients/' . (string) $client['slug'] . '/tasks.json' );
			return is_array( $doc['tasks'] ?? null ) ? array_values( array_filter( $doc['tasks'], 'is_array' ) ) : array();
		} catch ( Throwable $e ) {
			return array();
		}
	}

	/**
	 * Sync one client's tasks to clients/<slug>/tasks.json.
	 *
	 * @return array<string,mixed>
	 */
	public static function sync_site( string $site_id ): array {
		if ( $site_id === '' || ! class_exists( 'Neo_Pulse_App_Github_Seo_Data' ) ) {
			return array( 'ok' => false, 'error' => 'Missing siteId or GitHub store' );
		}
		$client = Neo_Pulse_App_Github_Seo_Data::client_by_site_id( $site_id );
		if ( ! is_array( $client ) || empty( $client['slug'] ) ) {
			return array( 'ok' => true, 'skipped' => true );
		}
		$by_site = self::collect_by_site();
		$tasks   = $by_site[ $site_id ] ?? array();
		$path    = 'clients/' . (string) $client['slug'] . '/tasks.json';
		$payload = array(
			'siteId'    => $site_id,
			'slug'      => (string) $client['slug'],
			'updatedAt' => gmdate( 'c' ),
			'tasks'     => $tasks,
		);
		$res = Neo_Pulse_App_Github_Seo_Data::put_json( $path, $payload, 'Sync tasks for ' . (string) $client['slug'] );
		return array( 'ok' => true, 'path' => $path, 'count' => count( $tasks ), 'result' => $res );
	}

	/** Best-effort hook called after task write/delete/correlate mutations. */
	public static function sync_sites_quiet( array $site_ids ): void {
		foreach ( array_values( array_unique( array_filter( $site_ids ) ) ) as $sid ) {
			try {
				self::sync_site( (string) $sid );
			} catch ( Throwable $e ) {
				error_log( 'Neo_Pulse_App_Tasks_Repo_Sync failed for ' . $sid . ': ' . $e->getMessage() );
			}
		}
	}

	/**
	 * Atomically sync every catalog client's tasks.json in one GitHub commit.
	 *
	 * @return array<string,mixed>
	 */
	public static function sync_all(): array {
		if ( ! class_exists( 'Neo_Pulse_App_Github_Seo_Data' ) ) {
			return array( 'ok' => false, 'error' => 'GitHub SEO data store unavailable' );
		}
		$catalog = Neo_Pulse_App_Github_Seo_Data::catalog();
		$clients = is_array( $catalog['clients'] ?? null ) ? $catalog['clients'] : array();
		$by_site = self::collect_by_site();
		$files   = array();
		$counts  = array();
		$now     = gmdate( 'c' );

		foreach ( $clients as $client ) {
			if ( ! is_array( $client ) || empty( $client['siteId'] ) || empty( $client['slug'] ) ) {
				continue;
			}
			$sid   = (string) $client['siteId'];
			$slug  = (string) $client['slug'];
			$tasks = $by_site[ $sid ] ?? array();
			$path  = 'clients/' . $slug . '/tasks.json';
			$doc   = array(
				'siteId'    => $sid,
				'slug'      => $slug,
				'updatedAt' => $now,
				'tasks'     => $tasks,
			);
			$files[ $path ]  = wp_json_encode( $doc, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES ) . "\n";
			$counts[ $slug ] = count( $tasks );
		}

		$res = Neo_Pulse_App_Github_Seo_Data::commit_files( $files, 'Sync all client tasks and post links to neo-pulse-seo-data' );
		return array(
			'ok'        => ! empty( $res['ok'] ),
			'commitSha' => (string) ( $res['commitSha'] ?? '' ),
			'clients'   => count( $files ),
			'counts'    => $counts,
		);
	}

	/** @return array<string,list<array<string,mixed>>> */
	private static function collect_by_site(): array {
		global $wpdb;
		$table = $wpdb->prefix . 'neo_pulse_team_tasks';
		$rows  = $wpdb->get_results(
			"SELECT id, status, payload_json, updated_at FROM {$table} WHERE (parent_task_id = 0 OR parent_task_id IS NULL) AND visibility = 'shared' AND archived_at IS NULL ORDER BY updated_at DESC, id DESC LIMIT 500",
			ARRAY_A
		);
		$by_site = array();
		if ( ! is_array( $rows ) ) {
			return $by_site;
		}
		foreach ( $rows as $row ) {
			if ( ! is_array( $row ) ) {
				continue;
			}
			$payload  = Neo_Pulse_App_Tasks_Store::decode_payload( $row['payload_json'] ?? null );
			$site_ids = self::site_ids_for_payload( $payload );
			if ( array() === $site_ids ) {
				continue;
			}
			$entry = self::build_entry( $row, $payload );
			if ( null === $entry ) {
				continue;
			}
			foreach ( $site_ids as $sid ) {
				if ( ! isset( $by_site[ $sid ] ) ) {
					$by_site[ $sid ] = array();
				}
				$by_site[ $sid ][] = $entry;
			}
		}
		return $by_site;
	}
}
