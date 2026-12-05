<?php
/**
 * Pulse-only site archive snapshot normalize, hash, and field diffs (zero ACF).
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Site_Archive_Diff {

	/** @var list<string> */
	public const PULSE_SEO_KEYS = array(
		'neo_pulse_seo_title',
		'neo_pulse_seo_description',
		'neo_pulse_seo_focus_keyword',
		'seo_title',
		'meta_description',
		'keyword_focus',
		'focus_keyword',
		'seo_research',
		'faq',
		'seo_faq',
		'date_modifier',
		'seo_date_modifier',
		'prompt_modifier',
		'seo_prompt_modifier',
		'origin',
		'page_url',
	);

	/** @var list<string> */
	private const CORE_KEYS = array(
		'id',
		'postType',
		'status',
		'slug',
		'url',
		'title',
		'excerpt',
		'content',
		'authorId',
		'authorName',
		'dateGmt',
		'modifiedGmt',
		'parentId',
		'menuOrder',
		'featuredMediaId',
		'featuredMediaUrl',
		'categories',
		'tags',
	);

	/**
	 * Normalize a raw pull/write row into the archive item contract (no acf).
	 *
	 * @param array<string,mixed> $raw
	 * @return array<string,mixed>
	 */
	public static function normalize_item( array $raw ): array {
		$pulse = array();
		$src   = array();
		if ( isset( $raw['pulseSeo'] ) && is_array( $raw['pulseSeo'] ) ) {
			$src = $raw['pulseSeo'];
		} elseif ( isset( $raw['fields'] ) && is_array( $raw['fields'] ) ) {
			$src = $raw['fields'];
		} elseif ( isset( $raw['meta'] ) && is_array( $raw['meta'] ) ) {
			$src = $raw['meta'];
		}
		foreach ( self::PULSE_SEO_KEYS as $key ) {
			if ( ! array_key_exists( $key, $src ) ) {
				continue;
			}
			$val = $src[ $key ];
			if ( null === $val || ( is_string( $val ) && trim( $val ) === '' ) ) {
				continue;
			}
			$pulse[ $key ] = is_scalar( $val ) ? (string) $val : wp_json_encode( $val );
		}

		$categories = self::string_list( $raw['categories'] ?? array() );
		$tags       = self::string_list( $raw['tags'] ?? array() );

		$item = array(
			'id'               => (int) ( $raw['id'] ?? 0 ),
			'postType'         => (string) ( $raw['postType'] ?? $raw['type'] ?? 'post' ),
			'status'           => (string) ( $raw['status'] ?? '' ),
			'slug'             => (string) ( $raw['slug'] ?? '' ),
			'url'              => (string) ( $raw['url'] ?? $raw['link'] ?? '' ),
			'title'            => (string) ( $raw['title'] ?? '' ),
			'excerpt'          => (string) ( $raw['excerpt'] ?? '' ),
			'content'          => (string) ( $raw['content'] ?? '' ),
			'authorId'         => (int) ( $raw['authorId'] ?? $raw['author'] ?? 0 ),
			'authorName'       => (string) ( $raw['authorName'] ?? '' ),
			'dateGmt'          => (string) ( $raw['dateGmt'] ?? $raw['date_gmt'] ?? '' ),
			'modifiedGmt'      => (string) ( $raw['modifiedGmt'] ?? $raw['modified_gmt'] ?? '' ),
			'parentId'         => (int) ( $raw['parentId'] ?? $raw['parent'] ?? 0 ),
			'menuOrder'        => (int) ( $raw['menuOrder'] ?? $raw['menu_order'] ?? 0 ),
			'featuredMediaId'  => (int) ( $raw['featuredMediaId'] ?? $raw['featured_media'] ?? 0 ),
			'featuredMediaUrl' => (string) ( $raw['featuredMediaUrl'] ?? '' ),
			'categories'       => $categories,
			'tags'             => $tags,
			'pulseSeo'         => $pulse,
		);

		$blob_payload = self::blob_payload( $item );
		$sha          = self::sha256_json( $blob_payload );
		$item['blobSha256']  = $sha;
		$item['contentSha256'] = hash( 'sha256', (string) $item['content'] );
		$item['metaSha256']    = self::sha256_json( $pulse );
		return $item;
	}

	/**
	 * Content-addressed blob body (immutable snapshot).
	 *
	 * @param array<string,mixed> $item Normalized item.
	 * @return array<string,mixed>
	 */
	public static function blob_payload( array $item ): array {
		return array(
			'sha256'           => '',
			'title'            => (string) ( $item['title'] ?? '' ),
			'excerpt'          => (string) ( $item['excerpt'] ?? '' ),
			'content'          => (string) ( $item['content'] ?? '' ),
			'pulseSeo'         => is_array( $item['pulseSeo'] ?? null ) ? $item['pulseSeo'] : array(),
			'slug'             => (string) ( $item['slug'] ?? '' ),
			'url'              => (string) ( $item['url'] ?? '' ),
			'status'           => (string) ( $item['status'] ?? '' ),
			'categories'       => self::string_list( $item['categories'] ?? array() ),
			'tags'             => self::string_list( $item['tags'] ?? array() ),
			'featuredMediaUrl' => (string) ( $item['featuredMediaUrl'] ?? '' ),
		);
	}

	/**
	 * @param array<string,mixed> $item Normalized item.
	 * @return array<string,mixed>
	 */
	public static function blob_document( array $item ): array {
		$payload         = self::blob_payload( $item );
		$payload['sha256'] = (string) ( $item['blobSha256'] ?? self::sha256_json( $payload ) );
		return $payload;
	}

	/**
	 * Relative blob path under clients/<slug>/archive/.
	 */
	public static function blob_rel_path( string $sha ): string {
		$sha = strtolower( preg_replace( '/[^a-f0-9]/i', '', $sha ) ?? '' );
		$aa  = substr( $sha, 0, 2 );
		if ( strlen( $aa ) < 2 ) {
			$aa = '00';
		}
		return 'blobs/' . $aa . '/' . $sha . '.json';
	}

	/**
	 * Field-level diffs between two normalized items.
	 *
	 * @param array<string,mixed>|null $before
	 * @param array<string,mixed>|null $after
	 * @return array{changedFields:list<string>,fieldDiffs:array<string,array{before:mixed,after:mixed}>,event:string}
	 */
	public static function diff_items( ?array $before, ?array $after ): array {
		if ( null === $before && null === $after ) {
			return array(
				'changedFields' => array(),
				'fieldDiffs'    => array(),
				'event'         => 'unchanged',
			);
		}
		if ( null === $before && null !== $after ) {
			return array(
				'changedFields' => array( 'created' ),
				'fieldDiffs'    => array(),
				'event'         => 'created',
			);
		}
		if ( null !== $before && null === $after ) {
			return array(
				'changedFields' => array( 'deleted' ),
				'fieldDiffs'    => array(),
				'event'         => 'deleted',
			);
		}

		$changed = array();
		$diffs   = array();
		foreach ( self::CORE_KEYS as $key ) {
			if ( in_array( $key, array( 'content', 'excerpt', 'title' ), true ) ) {
				$b = (string) ( $before[ $key ] ?? '' );
				$a = (string) ( $after[ $key ] ?? '' );
			} elseif ( in_array( $key, array( 'categories', 'tags' ), true ) ) {
				$b = self::string_list( $before[ $key ] ?? array() );
				$a = self::string_list( $after[ $key ] ?? array() );
			} else {
				$b = $before[ $key ] ?? null;
				$a = $after[ $key ] ?? null;
			}
			if ( self::values_equal( $b, $a ) ) {
				continue;
			}
			$changed[]      = $key;
			$diffs[ $key ]  = array(
				'before' => self::diff_preview( $b ),
				'after'  => self::diff_preview( $a ),
			);
		}

		$bp = is_array( $before['pulseSeo'] ?? null ) ? $before['pulseSeo'] : array();
		$ap = is_array( $after['pulseSeo'] ?? null ) ? $after['pulseSeo'] : array();
		$keys = array_values( array_unique( array_merge( array_keys( $bp ), array_keys( $ap ) ) ) );
		sort( $keys );
		foreach ( $keys as $key ) {
			$b = $bp[ $key ] ?? null;
			$a = $ap[ $key ] ?? null;
			if ( self::values_equal( $b, $a ) ) {
				continue;
			}
			$field            = 'pulseSeo.' . $key;
			$changed[]        = $field;
			$diffs[ $field ]  = array(
				'before' => self::diff_preview( $b ),
				'after'  => self::diff_preview( $a ),
			);
		}

		$event = 'updated';
		if ( in_array( 'status', $changed, true ) && count( $changed ) === 1 ) {
			$event = 'status_changed';
		} elseif ( in_array( 'url', $changed, true ) || in_array( 'slug', $changed, true ) ) {
			$event = 'url_changed';
		} elseif ( count( $changed ) > 0 && count( array_filter( $changed, static fn( $f ) => str_starts_with( (string) $f, 'pulseSeo.' ) ) ) === count( $changed ) ) {
			$event = 'meta_changed';
		}
		if ( count( $changed ) === 0 ) {
			$event = 'unchanged';
		}

		return array(
			'changedFields' => $changed,
			'fieldDiffs'    => $diffs,
			'event'         => $event,
		);
	}

	/**
	 * Stable JSON for hashing (sorted object keys).
	 *
	 * @param mixed $value
	 */
	public static function sha256_json( $value ): string {
		return hash( 'sha256', self::stable_json( $value ) );
	}

	/**
	 * @param mixed $value
	 */
	public static function stable_json( $value ): string {
		return wp_json_encode( self::sort_keys( $value ), JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE ) ?: 'null';
	}

	/**
	 * @param mixed $value
	 * @return mixed
	 */
	private static function sort_keys( $value ) {
		if ( ! is_array( $value ) ) {
			return $value;
		}
		$is_list = array_keys( $value ) === range( 0, count( $value ) - 1 );
		if ( $is_list ) {
			$out = array();
			foreach ( $value as $item ) {
				$out[] = self::sort_keys( $item );
			}
			return $out;
		}
		$keys = array_keys( $value );
		sort( $keys );
		$out = array();
		foreach ( $keys as $key ) {
			$out[ $key ] = self::sort_keys( $value[ $key ] );
		}
		return $out;
	}

	/**
	 * @param mixed $value
	 * @return list<string>
	 */
	private static function string_list( $value ): array {
		if ( ! is_array( $value ) ) {
			return array();
		}
		$out = array();
		foreach ( $value as $item ) {
			if ( is_scalar( $item ) && (string) $item !== '' ) {
				$out[] = (string) $item;
			} elseif ( is_array( $item ) && isset( $item['name'] ) ) {
				$out[] = (string) $item['name'];
			} elseif ( is_array( $item ) && isset( $item['slug'] ) ) {
				$out[] = (string) $item['slug'];
			}
		}
		$out = array_values( array_unique( $out ) );
		sort( $out );
		return $out;
	}

	/**
	 * @param mixed $a
	 * @param mixed $b
	 */
	private static function values_equal( $a, $b ): bool {
		return self::stable_json( $a ) === self::stable_json( $b );
	}

	/**
	 * @param mixed $value
	 * @return mixed
	 */
	private static function diff_preview( $value ) {
		if ( is_string( $value ) && strlen( $value ) > 400 ) {
			return substr( $value, 0, 400 ) . '…';
		}
		return $value;
	}
}
