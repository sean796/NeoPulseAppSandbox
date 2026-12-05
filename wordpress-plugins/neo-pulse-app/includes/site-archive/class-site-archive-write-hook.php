<?php
/**
 * Immediate pre/post archive capture on Pulse WordPress writes.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Site_Archive_Write_Hook {

	/**
	 * Capture before + after a successful write and commit to neo-pulse-seo-data.
	 *
	 * Never throws into the caller. Returns archiveSync metadata.
	 *
	 * @param array<string,mixed> $ctx siteUrl, username, appPassword, siteId?, postId, postType?, action, actor?
	 * @return array{ok:bool,skipped?:bool,error?:string,commitSha?:string,event?:string}
	 */
	public static function after_write( array $ctx ): array {
		try {
			$site_id = trim( (string) ( $ctx['siteId'] ?? '' ) );
			$site_url = trim( (string) ( $ctx['siteUrl'] ?? '' ) );
			$username = (string) ( $ctx['username'] ?? '' );
			$app_password = (string) ( $ctx['appPassword'] ?? '' );
			$post_id = (int) ( $ctx['postId'] ?? 0 );
			$action  = sanitize_key( (string) ( $ctx['action'] ?? 'update' ) );
			$actor   = (string) ( $ctx['actor'] ?? 'pulse_write' );

			if ( $post_id <= 0 && $action !== 'create' ) {
				return array( 'ok' => false, 'skipped' => true, 'error' => 'Missing postId' );
			}
			if ( $site_id === '' && $site_url !== '' ) {
				$site_id = self::site_id_from_url( $site_url );
			}
			if ( $site_id === '' ) {
				return array( 'ok' => false, 'skipped' => true, 'error' => 'Missing siteId' );
			}
			if ( Neo_Pulse_App_Github_Seo_Data::token() === '' ) {
				return array( 'ok' => false, 'skipped' => true, 'error' => 'GitHub token missing' );
			}

			$before = is_array( $ctx['before'] ?? null ) ? $ctx['before'] : null;
			$after  = null;
			if ( $action !== 'delete' ) {
				$pull = Neo_Pulse_App_Site_Archive_Pull::pull(
					array(
						'siteId'           => $site_id,
						'postId'           => $post_id > 0 ? $post_id : (int) ( $ctx['createdPostId'] ?? 0 ),
						'includeRevisions' => false,
					)
				);
				if ( empty( $pull['ok'] ) ) {
					return array(
						'ok'    => false,
						'error' => (string) ( $pull['error'] ?? 'Post-write pull failed' ),
					);
				}
				$items = is_array( $pull['items'] ?? null ) ? $pull['items'] : array();
				$after = $items[0] ?? null;
				$slug  = (string) ( $pull['site']['slug'] ?? '' );
				$domain = (string) ( $pull['site']['domain'] ?? '' );
			} else {
				$client = Neo_Pulse_App_Github_Seo_Data::client_by_site_id( $site_id );
				$slug   = is_array( $client ) ? (string) ( $client['slug'] ?? '' ) : '';
				$domain = is_array( $client ) ? (string) ( $client['domain'] ?? '' ) : '';
			}

			if ( $slug === '' ) {
				return array( 'ok' => false, 'skipped' => true, 'error' => 'Client slug missing in catalog' );
			}

			$diff = Neo_Pulse_App_Site_Archive_Diff::diff_items( $before, $after );
			if ( ( $diff['event'] ?? '' ) === 'unchanged' && $action !== 'delete' ) {
				return array( 'ok' => true, 'skipped' => true, 'event' => 'unchanged' );
			}

			$now = gmdate( 'c' );
			$base = 'clients/' . $slug . '/archive';
			$files = array();

			$item = $after ?? $before;
			if ( ! is_array( $item ) ) {
				return array( 'ok' => false, 'error' => 'No item snapshot available' );
			}
			$post_type = (string) ( $item['postType'] ?? 'post' );
			$id        = (int) ( $item['id'] ?? $post_id );
			$item_key  = $post_type . '-' . $id;
			$blob_sha  = (string) ( $item['blobSha256'] ?? '' );
			$prev_sha  = is_array( $before ) ? (string) ( $before['blobSha256'] ?? '' ) : '';

			if ( is_array( $after ) && $blob_sha !== '' ) {
				$blob_doc = Neo_Pulse_App_Site_Archive_Diff::blob_document( $after );
				$files[ $base . '/' . Neo_Pulse_App_Site_Archive_Diff::blob_rel_path( $blob_sha ) ] =
					wp_json_encode( $blob_doc, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES ) . "\n";
				$files[ $base . '/items/' . $item_key . '.json' ] =
					wp_json_encode( $after, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES ) . "\n";
			}

			$rev_path = $base . '/revisions/' . $item_key . '.jsonl';
			$rev_line = wp_json_encode(
				array(
					'timestamp'      => $now,
					'source'         => 'pulse_write',
					'actor'          => $actor,
					'action'         => $action,
					'wpRevisionId'   => null,
					'blobSha256'     => $blob_sha,
					'prevBlobSha256' => $prev_sha !== '' ? $prev_sha : null,
					'changedFields'  => $diff['changedFields'],
				),
				JSON_UNESCAPED_SLASHES
			);
			$existing_rev = Neo_Pulse_App_Github_Seo_Data::get_text( $rev_path );
			$files[ $rev_path ] = ( is_string( $existing_rev ) ? rtrim( $existing_rev ) . "\n" : '' ) . $rev_line . "\n";

			$change_path = $base . '/changes.jsonl';
			$change_line = wp_json_encode(
				array(
					'timestamp'      => $now,
					'date'           => substr( $now, 0, 10 ),
					'postId'         => $id,
					'postType'       => $post_type,
					'url'            => (string) ( $item['url'] ?? '' ),
					'slug'           => (string) ( $item['slug'] ?? '' ),
					'event'          => (string) ( $diff['event'] ?? $action ),
					'source'         => 'pulse_write',
					'actor'          => $actor,
					'action'         => $action,
					'changedFields'  => $diff['changedFields'],
					'fieldDiffs'     => $diff['fieldDiffs'],
					'blobSha256'     => $blob_sha !== '' ? $blob_sha : null,
					'prevBlobSha256' => $prev_sha !== '' ? $prev_sha : null,
				),
				JSON_UNESCAPED_SLASHES
			);
			$existing_ch = Neo_Pulse_App_Github_Seo_Data::get_text( $change_path );
			$files[ $change_path ] = ( is_string( $existing_ch ) ? rtrim( $existing_ch ) . "\n" : '' ) . $change_line . "\n";

			$manifest = self::touch_manifest( $slug, $site_id, $domain, $now );
			$files[ $base . '/manifest.json' ] = wp_json_encode( $manifest, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES ) . "\n";

			$result = Neo_Pulse_App_Github_Seo_Data::commit_files(
				$files,
				'chore: site archive pulse_write ' . $slug . ' ' . $item_key . ' ' . substr( $now, 0, 10 )
			);
			return array(
				'ok'        => true,
				'commitSha' => (string) ( $result['commitSha'] ?? '' ),
				'event'     => (string) ( $diff['event'] ?? $action ),
			);
		} catch ( Throwable $e ) {
			return array(
				'ok'    => false,
				'error' => $e->getMessage(),
			);
		}
	}

	/**
	 * Best-effort before snapshot for a post about to be written.
	 *
	 * @param array<string,mixed> $ctx
	 * @return array<string,mixed>|null
	 */
	public static function capture_before( array $ctx ): ?array {
		try {
			$site_id = trim( (string) ( $ctx['siteId'] ?? '' ) );
			if ( $site_id === '' && ! empty( $ctx['siteUrl'] ) ) {
				$site_id = self::site_id_from_url( (string) $ctx['siteUrl'] );
			}
			$post_id = (int) ( $ctx['postId'] ?? 0 );
			if ( $site_id === '' || $post_id <= 0 ) {
				return null;
			}
			$pull = Neo_Pulse_App_Site_Archive_Pull::pull(
				array(
					'siteId'           => $site_id,
					'postId'           => $post_id,
					'includeRevisions' => false,
				)
			);
			if ( empty( $pull['ok'] ) || empty( $pull['items'][0] ) || ! is_array( $pull['items'][0] ) ) {
				return null;
			}
			return $pull['items'][0];
		} catch ( Throwable $e ) {
			unset( $e );
			return null;
		}
	}

	/**
	 * @return array<string,mixed>
	 */
	private static function touch_manifest( string $slug, string $site_id, string $domain, string $now ): array {
		$path = 'clients/' . $slug . '/archive/manifest.json';
		$existing = Neo_Pulse_App_Github_Seo_Data::get_json( $path );
		$manifest = is_array( $existing ) ? $existing : array();
		$manifest['schemaVersion']   = '1.0.0';
		$manifest['siteId']          = $site_id;
		$manifest['slug']            = $slug;
		$manifest['domain']          = $domain;
		$manifest['lastPulledAt']    = $now;
		$manifest['lastPullStatus']  = 'ok';
		$manifest['lastError']       = null;
		$manifest['lastWriteHookAt'] = $now;
		return $manifest;
	}

	private static function site_id_from_url( string $site_url ): string {
		$host = preg_replace( '#^www\.#', '', (string) parse_url( $site_url, PHP_URL_HOST ) );
		$mirror = Neo_Pulse_App_Sites_Sync::load_mirror();
		if ( ! is_array( $mirror ) || empty( $mirror['sites'] ) || ! is_array( $mirror['sites'] ) ) {
			return '';
		}
		foreach ( $mirror['sites'] as $site ) {
			if ( ! is_array( $site ) ) {
				continue;
			}
			$u = preg_replace( '#^www\.#', '', (string) parse_url( (string) ( $site['siteUrl'] ?? '' ), PHP_URL_HOST ) );
			if ( $u !== '' && $u === $host ) {
				return (string) ( $site['id'] ?? '' );
			}
		}
		return '';
	}
}
