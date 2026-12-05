<?php
/**
 * Read-only Wayback archive tools over neo-pulse-seo-data clients/<slug>/archive/.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Platform_Data_Archive_Tools {

	const MAX_LINES = 40;
	const MAX_ROWS  = 30;

	/**
	 * Site-wide changelog from changes.jsonl.
	 *
	 * Params: startDate, endDate, limit, url?, postId?, event?
	 *
	 * @param array<string,mixed> $body
	 * @param array<string,mixed> $params
	 * @return array{ok:bool,note?:string,lines?:array<int,string>,rows?:array<int,array<string,mixed>>}
	 */
	public static function tool_seo_repo_site_changes( array $body, array $params, string $message ): array {
		$resolved = Neo_Pulse_App_Platform_Data_Seo_Repo_Tools::resolve_site( $body, $params, $message );
		if ( empty( $resolved['ok'] ) ) {
			return array( 'ok' => false, 'note' => (string) ( $resolved['note'] ?? 'Site resolve failed.' ) );
		}
		$slug = (string) ( $resolved['slug'] ?? '' );
		if ( $slug === '' ) {
			return array( 'ok' => false, 'note' => 'Client slug missing for archive path.' );
		}

		$dates = Neo_Pulse_App_Platform_Data_Seo_Repo_Tools::resolve_dates( $params );
		$limit = self::limit_param( $params, self::MAX_ROWS );
		$url   = self::param( $params, array( 'url', 'pageUrl' ) );
		$post_id = isset( $params['postId'] ) ? (int) $params['postId'] : 0;
		$event = self::param( $params, array( 'event' ) );

		$path  = 'clients/' . $slug . '/archive/changes.jsonl';
		$rows  = Neo_Pulse_App_Github_Seo_Data::get_jsonl( $path );
		if ( count( $rows ) === 0 ) {
			$manifest = Neo_Pulse_App_Github_Seo_Data::get_json( 'clients/' . $slug . '/archive/manifest.json' );
			$note     = is_array( $manifest )
				? 'No site changes archived yet for this client (manifest present).'
				: 'Site archive missing for this client in neo-pulse-seo-data.';
			return array( 'ok' => false, 'note' => $note );
		}

		$filtered = array();
		foreach ( $rows as $row ) {
			if ( ! is_array( $row ) ) {
				continue;
			}
			$date = (string) ( $row['date'] ?? substr( (string) ( $row['timestamp'] ?? '' ), 0, 10 ) );
			if ( $date !== '' && ( $date < $dates['startDate'] || $date > $dates['endDate'] ) ) {
				continue;
			}
			if ( $post_id > 0 && (int) ( $row['postId'] ?? 0 ) !== $post_id ) {
				continue;
			}
			if ( $url !== '' && stripos( (string) ( $row['url'] ?? '' ), $url ) === false ) {
				continue;
			}
			if ( $event !== '' && sanitize_key( (string) ( $row['event'] ?? '' ) ) !== sanitize_key( $event ) ) {
				continue;
			}
			$filtered[] = $row;
		}

		usort(
			$filtered,
			static function ( $a, $b ) {
				return strcmp( (string) ( $b['timestamp'] ?? '' ), (string) ( $a['timestamp'] ?? '' ) );
			}
		);
		$filtered = array_slice( $filtered, 0, $limit );

		$lines = array(
			'Site: ' . self::label( $resolved ),
			'Source: neo-pulse-seo-data ' . $path,
			'Period: ' . $dates['startDate'] . ' to ' . $dates['endDate'],
			'Changes: ' . count( $filtered ),
		);
		$out_rows = array();
		foreach ( $filtered as $row ) {
			$fields = is_array( $row['changedFields'] ?? null ) ? $row['changedFields'] : array();
			$line   = (string) ( $row['timestamp'] ?? '' )
				. ' | ' . (string) ( $row['event'] ?? '' )
				. ' | ' . (string) ( $row['postType'] ?? '' ) . '-' . (string) ( $row['postId'] ?? '' )
				. ' | ' . (string) ( $row['url'] ?? $row['slug'] ?? '' )
				. ' | fields: ' . ( count( $fields ) ? implode( ',', $fields ) : '-' )
				. ' | source: ' . (string) ( $row['source'] ?? '' );
			$lines[] = $line;
			$out_rows[] = array(
				'timestamp'     => (string) ( $row['timestamp'] ?? '' ),
				'event'         => (string) ( $row['event'] ?? '' ),
				'postId'        => (int) ( $row['postId'] ?? 0 ),
				'postType'      => (string) ( $row['postType'] ?? '' ),
				'url'           => (string) ( $row['url'] ?? '' ),
				'changedFields' => $fields,
				'source'        => (string) ( $row['source'] ?? '' ),
				'blobSha256'    => (string) ( $row['blobSha256'] ?? '' ),
				'prevBlobSha256'=> (string) ( $row['prevBlobSha256'] ?? '' ),
			);
			if ( count( $lines ) >= self::MAX_LINES ) {
				break;
			}
		}

		return array(
			'ok'    => true,
			'lines' => $lines,
			'rows'  => $out_rows,
		);
	}

	/**
	 * Wayback revision timeline for one URL or postId.
	 *
	 * Params: url or postId (required), postType?, limit?
	 *
	 * @param array<string,mixed> $body
	 * @param array<string,mixed> $params
	 * @return array{ok:bool,note?:string,lines?:array<int,string>,rows?:array<int,array<string,mixed>>}
	 */
	public static function tool_seo_repo_url_revisions( array $body, array $params, string $message ): array {
		$resolved = Neo_Pulse_App_Platform_Data_Seo_Repo_Tools::resolve_site( $body, $params, $message );
		if ( empty( $resolved['ok'] ) ) {
			return array( 'ok' => false, 'note' => (string) ( $resolved['note'] ?? 'Site resolve failed.' ) );
		}
		$slug = (string) ( $resolved['slug'] ?? '' );
		if ( $slug === '' ) {
			return array( 'ok' => false, 'note' => 'Client slug missing for archive path.' );
		}

		$item_key = self::resolve_item_key( $slug, $params );
		if ( empty( $item_key['ok'] ) ) {
			return array( 'ok' => false, 'note' => (string) ( $item_key['note'] ?? 'Provide url or postId.' ) );
		}

		$key   = (string) $item_key['key'];
		$limit = self::limit_param( $params, self::MAX_ROWS );
		$path  = 'clients/' . $slug . '/archive/revisions/' . $key . '.jsonl';
		$rows  = Neo_Pulse_App_Github_Seo_Data::get_jsonl( $path );
		if ( count( $rows ) === 0 ) {
			return array( 'ok' => false, 'note' => 'No revisions archived for ' . $key . '.' );
		}

		usort(
			$rows,
			static function ( $a, $b ) {
				return strcmp( (string) ( $b['timestamp'] ?? '' ), (string) ( $a['timestamp'] ?? '' ) );
			}
		);
		$rows = array_slice( $rows, 0, $limit );

		$lines = array(
			'Site: ' . self::label( $resolved ),
			'Source: neo-pulse-seo-data ' . $path,
			'Item: ' . $key,
			'Revisions: ' . count( $rows ),
		);
		$out_rows = array();
		foreach ( $rows as $row ) {
			if ( ! is_array( $row ) ) {
				continue;
			}
			$fields  = is_array( $row['changedFields'] ?? null ) ? $row['changedFields'] : array();
			$lines[] = (string) ( $row['timestamp'] ?? '' )
				. ' | ' . (string) ( $row['action'] ?? $row['source'] ?? '' )
				. ' | sha: ' . substr( (string) ( $row['blobSha256'] ?? '' ), 0, 12 )
				. ' | prev: ' . substr( (string) ( $row['prevBlobSha256'] ?? '' ), 0, 12 )
				. ' | fields: ' . ( count( $fields ) ? implode( ',', $fields ) : '-' );
			$out_rows[] = array(
				'timestamp'      => (string) ( $row['timestamp'] ?? '' ),
				'source'         => (string) ( $row['source'] ?? '' ),
				'actor'          => (string) ( $row['actor'] ?? '' ),
				'action'         => (string) ( $row['action'] ?? '' ),
				'wpRevisionId'   => (int) ( $row['wpRevisionId'] ?? 0 ),
				'blobSha256'     => (string) ( $row['blobSha256'] ?? '' ),
				'prevBlobSha256' => (string) ( $row['prevBlobSha256'] ?? '' ),
				'changedFields'  => $fields,
			);
			if ( count( $lines ) >= self::MAX_LINES ) {
				break;
			}
		}

		return array(
			'ok'    => true,
			'lines' => $lines,
			'rows'  => $out_rows,
		);
	}

	/**
	 * Field-level Wayback diff between two blob SHAs or dates for one URL/post.
	 *
	 * Params: url or postId, fromSha/toSha OR fromDate/toDate
	 *
	 * @param array<string,mixed> $body
	 * @param array<string,mixed> $params
	 * @return array{ok:bool,note?:string,lines?:array<int,string>,rows?:array<int,array<string,mixed>>}
	 */
	public static function tool_seo_repo_wayback_diff( array $body, array $params, string $message ): array {
		$resolved = Neo_Pulse_App_Platform_Data_Seo_Repo_Tools::resolve_site( $body, $params, $message );
		if ( empty( $resolved['ok'] ) ) {
			return array( 'ok' => false, 'note' => (string) ( $resolved['note'] ?? 'Site resolve failed.' ) );
		}
		$slug = (string) ( $resolved['slug'] ?? '' );
		if ( $slug === '' ) {
			return array( 'ok' => false, 'note' => 'Client slug missing for archive path.' );
		}

		$item_key = self::resolve_item_key( $slug, $params );
		if ( empty( $item_key['ok'] ) ) {
			return array( 'ok' => false, 'note' => (string) ( $item_key['note'] ?? 'Provide url or postId.' ) );
		}
		$key = (string) $item_key['key'];

		$from_sha = strtolower( preg_replace( '/[^a-f0-9]/i', '', self::param( $params, array( 'fromSha', 'from_sha' ) ) ) ?? '' );
		$to_sha   = strtolower( preg_replace( '/[^a-f0-9]/i', '', self::param( $params, array( 'toSha', 'to_sha' ) ) ) ?? '' );

		if ( $from_sha === '' || $to_sha === '' ) {
			$resolved_shas = self::shas_from_dates( $slug, $key, $params );
			if ( empty( $resolved_shas['ok'] ) ) {
				return array( 'ok' => false, 'note' => (string) ( $resolved_shas['note'] ?? 'Provide fromSha/toSha or fromDate/toDate.' ) );
			}
			$from_sha = (string) $resolved_shas['fromSha'];
			$to_sha   = (string) $resolved_shas['toSha'];
		}

		$before_blob = self::load_blob( $slug, $from_sha );
		$after_blob  = self::load_blob( $slug, $to_sha );
		if ( ! is_array( $before_blob ) ) {
			return array( 'ok' => false, 'note' => 'fromSha blob not found: ' . $from_sha );
		}
		if ( ! is_array( $after_blob ) ) {
			return array( 'ok' => false, 'note' => 'toSha blob not found: ' . $to_sha );
		}

		$before = Neo_Pulse_App_Site_Archive_Diff::normalize_item( $before_blob );
		$after  = Neo_Pulse_App_Site_Archive_Diff::normalize_item( $after_blob );
		$diff   = Neo_Pulse_App_Site_Archive_Diff::diff_items( $before, $after );

		$lines = array(
			'Site: ' . self::label( $resolved ),
			'Item: ' . $key,
			'From: ' . $from_sha,
			'To: ' . $to_sha,
			'Event: ' . (string) ( $diff['event'] ?? 'updated' ),
			'Changed fields: ' . ( count( $diff['changedFields'] ) ? implode( ', ', $diff['changedFields'] ) : '(none)' ),
		);
		$rows = array();
		foreach ( $diff['fieldDiffs'] as $field => $pair ) {
			if ( ! is_array( $pair ) ) {
				continue;
			}
			$lines[] = $field
				. ' | before: ' . self::preview( $pair['before'] ?? null )
				. ' | after: ' . self::preview( $pair['after'] ?? null );
			$rows[]  = array(
				'field'  => (string) $field,
				'before' => $pair['before'] ?? null,
				'after'  => $pair['after'] ?? null,
			);
			if ( count( $lines ) >= self::MAX_LINES ) {
				break;
			}
		}

		return array(
			'ok'    => true,
			'lines' => $lines,
			'rows'  => $rows,
		);
	}

	/**
	 * @param array<string,mixed> $params
	 * @return array{ok:true,key:string}|array{ok:false,note:string}
	 */
	private static function resolve_item_key( string $slug, array $params ): array {
		$post_id   = isset( $params['postId'] ) ? (int) $params['postId'] : 0;
		$post_type = sanitize_key( self::param( $params, array( 'postType', 'post_type' ) ) );
		$url       = self::param( $params, array( 'url', 'pageUrl' ) );

		if ( $post_id > 0 ) {
			if ( $post_type === '' ) {
				$post_type = 'post';
			}
			return array( 'ok' => true, 'key' => $post_type . '-' . $post_id );
		}

		if ( $url === '' ) {
			return array( 'ok' => false, 'note' => 'Provide url or postId for revision lookup.' );
		}

		$index = Neo_Pulse_App_Github_Seo_Data::get_jsonl( 'clients/' . $slug . '/archive/index.jsonl' );
		$needle = strtolower( untrailingslashit( $url ) );
		foreach ( $index as $row ) {
			if ( ! is_array( $row ) ) {
				continue;
			}
			$row_url = strtolower( untrailingslashit( (string) ( $row['url'] ?? '' ) ) );
			if ( $row_url !== '' && ( $row_url === $needle || str_ends_with( $row_url, $needle ) || str_ends_with( $needle, $row_url ) ) ) {
				$pt = sanitize_key( (string) ( $row['postType'] ?? 'post' ) );
				$id = (int) ( $row['id'] ?? 0 );
				if ( $id > 0 ) {
					return array( 'ok' => true, 'key' => $pt . '-' . $id );
				}
			}
		}
		return array( 'ok' => false, 'note' => 'URL not found in archive index: ' . $url );
	}

	/**
	 * @param array<string,mixed> $params
	 * @return array{ok:true,fromSha:string,toSha:string}|array{ok:false,note:string}
	 */
	private static function shas_from_dates( string $slug, string $key, array $params ): array {
		$from_date = self::param( $params, array( 'fromDate', 'from_date', 'startDate' ) );
		$to_date   = self::param( $params, array( 'toDate', 'to_date', 'endDate' ) );
		if ( $from_date === '' || $to_date === '' ) {
			return array( 'ok' => false, 'note' => 'Provide fromSha/toSha or fromDate/toDate.' );
		}

		$rows = Neo_Pulse_App_Github_Seo_Data::get_jsonl( 'clients/' . $slug . '/archive/revisions/' . $key . '.jsonl' );
		if ( count( $rows ) === 0 ) {
			return array( 'ok' => false, 'note' => 'No revisions to resolve dates for ' . $key . '.' );
		}
		usort(
			$rows,
			static function ( $a, $b ) {
				return strcmp( (string) ( $a['timestamp'] ?? '' ), (string) ( $b['timestamp'] ?? '' ) );
			}
		);

		$from_sha = '';
		$to_sha   = '';
		foreach ( $rows as $row ) {
			if ( ! is_array( $row ) ) {
				continue;
			}
			$ts   = (string) ( $row['timestamp'] ?? '' );
			$date = substr( $ts, 0, 10 );
			$sha  = (string) ( $row['blobSha256'] ?? '' );
			if ( $sha === '' ) {
				continue;
			}
			if ( $date <= $from_date ) {
				$from_sha = $sha;
			}
			if ( $date <= $to_date ) {
				$to_sha = $sha;
			}
		}
		if ( $from_sha === '' || $to_sha === '' ) {
			return array( 'ok' => false, 'note' => 'Could not resolve blobs for the requested dates.' );
		}
		return array( 'ok' => true, 'fromSha' => $from_sha, 'toSha' => $to_sha );
	}

	/** @return array<string,mixed>|null */
	private static function load_blob( string $slug, string $sha ): ?array {
		$aa   = substr( $sha, 0, 2 );
		$path = 'clients/' . $slug . '/archive/blobs/' . $aa . '/' . $sha . '.json';
		return Neo_Pulse_App_Github_Seo_Data::get_json( $path );
	}

	/** @param array<string,mixed> $resolved */
	private static function label( array $resolved ): string {
		$name = (string) ( $resolved['siteName'] ?? '' );
		$url  = (string) ( $resolved['siteUrl'] ?? '' );
		if ( $name !== '' && $url !== '' ) {
			return $name . ' (' . $url . ')';
		}
		return $name !== '' ? $name : ( $url !== '' ? $url : (string) ( $resolved['slug'] ?? 'unknown' ) );
	}

	/** @param array<string,mixed> $params @param array<int,string> $keys */
	private static function param( array $params, array $keys ): string {
		foreach ( $keys as $key ) {
			if ( ! empty( $params[ $key ] ) && is_scalar( $params[ $key ] ) ) {
				$val = trim( (string) $params[ $key ] );
				if ( $val !== '' ) {
					return sanitize_text_field( $val );
				}
			}
		}
		return '';
	}

	/** @param array<string,mixed> $params */
	private static function limit_param( array $params, int $max ): int {
		$n = isset( $params['limit'] ) ? (int) $params['limit'] : $max;
		if ( $n < 1 ) {
			$n = $max;
		}
		return min( $n, $max );
	}

	/** @param mixed $value */
	private static function preview( $value ): string {
		if ( null === $value ) {
			return '(null)';
		}
		if ( is_array( $value ) ) {
			$json = wp_json_encode( $value );
			$str  = is_string( $json ) ? $json : '';
		} else {
			$str = (string) $value;
		}
		$str = preg_replace( '/\s+/', ' ', $str ) ?? $str;
		if ( strlen( $str ) > 120 ) {
			return substr( $str, 0, 117 ) . '...';
		}
		return $str;
	}
}
