<?php
/**
 * WordPress REST for the Hunter Douglas sitemap optimizer: sitemap inventory, page read/write, media.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Hd_Sitemap_Wp {

	const MIME = array(
		'jpg'  => 'image/jpeg',
		'jpeg' => 'image/jpeg',
		'png'  => 'image/png',
		'webp' => 'image/webp',
		'mp4'  => 'video/mp4',
		'pdf'  => 'application/pdf',
	);

	/**
	 * Published pages listed in the blog sitemap pages (post-sitemap*.xml) and the property entity sitemap pages.
	 *
	 * @param array<string,mixed> $site
	 * @return array<int,array<string,mixed>>|WP_Error
	 */
	public static function inventory( array $site ) {
		$origin = Neo_Pulse_App_Wp_Url_Normalize::normalize_url( (string) ( $site['siteUrl'] ?? '' ) );
		$index  = self::sitemap( $site, $origin . '/sitemap_index.xml', 'index' );
		if ( is_wp_error( $index ) ) {
			return $index;
		}
		$types  = array( 'post' );
		$entity = basename( (string) wp_parse_url( trim( (string) ( $site['entitySitemapUrl'] ?? '' ) ), PHP_URL_PATH ) );
		if ( $entity !== '' ) {
			$types[] = (string) preg_replace( '/-sitemap\d*\.xml$/i', '', $entity );
		}
		$pages = array();
		foreach ( $types as $type ) {
			$wanted = array();
			foreach ( (array) $index['childSitemaps'] as $child ) {
				if ( ! preg_match( '/^' . preg_quote( $type, '/' ) . '-sitemap\d*\.xml$/i', basename( (string) wp_parse_url( (string) $child, PHP_URL_PATH ) ) ) ) {
					continue;
				}
				$set = self::sitemap( $site, (string) $child, 'urlset' );
				if ( is_wp_error( $set ) ) {
					return $set;
				}
				foreach ( (array) $set['urls'] as $url ) {
					$wanted[ self::url_key( (string) $url ) ] = (string) $url;
				}
			}
			if ( $wanted === array() ) {
				continue;
			}
			$rest = self::rest_base( $site, $origin, $type );
			if ( is_wp_error( $rest ) ) {
				return $rest;
			}
			$items = self::list_published( $site, $origin, $rest );
			if ( is_wp_error( $items ) ) {
				return $items;
			}
			$by_key = array();
			foreach ( $items as $item ) {
				$by_key[ self::url_key( (string) ( $item['link'] ?? '' ) ) ] = $item;
			}
			foreach ( $wanted as $key => $url ) {
				$item    = $by_key[ $key ] ?? array();
				$pages[] = array(
					'postId'   => (int) ( $item['id'] ?? 0 ),
					'postType' => $type,
					'restBase' => $rest,
					'url'      => $url,
					'title'    => Neo_Pulse_App_Wp_Url_Normalize::rendered_text( $item['title'] ?? '' ),
				);
			}
		}
		return $pages;
	}

	/**
	 * @param array<string,mixed> $site
	 * @return array<string,mixed>|WP_Error
	 */
	public static function read_page( array $site, string $rest, int $id ) {
		$res = self::call( $site, 'GET', '/wp-json/wp/v2/' . $rest . '/' . $id, array( 'params' => array( 'context' => 'edit' ) ) );
		if ( is_wp_error( $res ) ) {
			return $res;
		}
		return array(
			'content'       => (string) ( $res['content']['raw'] ?? '' ),
			'title'         => (string) ( $res['title']['raw'] ?? '' ),
			'link'          => (string) ( $res['link'] ?? '' ),
			'featuredMedia' => (int) ( $res['featured_media'] ?? 0 ),
		);
	}

	/**
	 * @param array<string,mixed> $site
	 * @param array<string,mixed> $fields
	 * @return true|WP_Error
	 */
	public static function update_page( array $site, string $rest, int $id, array $fields ) {
		$res = self::call( $site, 'POST', '/wp-json/wp/v2/' . $rest . '/' . $id, array( 'body' => $fields ) );
		return is_wp_error( $res ) ? $res : true;
	}

	/**
	 * Reuse a media item whose slug matches the file label, else upload it from the repo.
	 *
	 * @param array<string,mixed> $site
	 * @param array<string,mixed> $photo
	 * @return array{id:int,url:string}|WP_Error
	 */
	public static function ensure_media( array $site, array $photo, string $ref, string $alt, string $caption ) {
		$slug  = sanitize_title( (string) ( $photo['label'] ?? '' ) );
		$found = self::call( $site, 'GET', '/wp-json/wp/v2/media', array( 'params' => array( 'search' => $slug, 'per_page' => 20 ) ) );
		if ( is_wp_error( $found ) ) {
			return $found;
		}
		foreach ( (array) $found as $media ) {
			if ( is_array( $media ) && strpos( (string) ( $media['slug'] ?? '' ), $slug ) === 0 ) {
				return array( 'id' => (int) $media['id'], 'url' => (string) ( $media['source_url'] ?? '' ) );
			}
		}
		$ext  = strtolower( pathinfo( (string) ( $photo['path'] ?? '' ), PATHINFO_EXTENSION ) );
		$mime = self::MIME[ $ext ] ?? '';
		if ( $mime === '' ) {
			return new WP_Error( 'neo-pulse_hd_media', 'Unsupported file type: ' . (string) ( $photo['path'] ?? '' ) );
		}
		$bytes = Neo_Pulse_App_Hd_Sitemap_Catalog::photo_bytes( (string) $photo['path'], $ref );
		if ( is_wp_error( $bytes ) ) {
			return $bytes;
		}
		$made = self::call(
			$site,
			'POST',
			'/wp-json/wp/v2/media',
			array(
				'body'         => $bytes,
				'content_type' => $mime,
				'headers'      => array( 'Content-Disposition' => 'attachment; filename="' . $slug . '.' . $ext . '"' ),
				'params'       => array( 'alt_text' => $alt, 'caption' => $caption, 'title' => (string) ( $photo['label'] ?? '' ) ),
				'timeout'      => 300,
			)
		);
		if ( is_wp_error( $made ) ) {
			return $made;
		}
		return array( 'id' => (int) ( $made['id'] ?? 0 ), 'url' => (string) ( $made['source_url'] ?? '' ) );
	}

	/**
	 * @param array<string,mixed> $site
	 * @return array<string,mixed>|WP_Error
	 */
	private static function sitemap( array $site, string $url, string $type ) {
		$parsed = Neo_Pulse_App_Wp_Sitemap::parse_sitemap(
			array(
				'sitemapUrl'  => $url,
				'username'    => (string) ( $site['username'] ?? '' ),
				'appPassword' => (string) ( $site['appPassword'] ?? '' ),
			)
		);
		if ( $parsed[0] !== 200 || ( $parsed[1]['type'] ?? '' ) !== $type ) {
			return new WP_Error( 'neo-pulse_hd_sitemap', $url . ': ' . (string) ( $parsed[1]['error'] ?? 'expected a sitemap ' . $type ) );
		}
		return $parsed[1];
	}

	/**
	 * @param array<string,mixed> $site
	 * @return string|WP_Error
	 */
	private static function rest_base( array $site, string $origin, string $type ) {
		if ( $type === 'post' ) {
			return 'posts';
		}
		$res = self::call( $site, 'GET', '/wp-json/wp/v2/types/' . rawurlencode( $type ) );
		if ( is_wp_error( $res ) ) {
			return $res;
		}
		$base = (string) ( $res['rest_base'] ?? '' );
		return $base !== '' ? $base : new WP_Error( 'neo-pulse_hd_sitemap', 'Post type ' . $type . ' has no REST base on ' . $origin );
	}

	/**
	 * @param array<string,mixed> $site
	 * @return array<int,array<string,mixed>>|WP_Error
	 */
	private static function list_published( array $site, string $origin, string $rest ) {
		$out   = array();
		$page  = 1;
		$pages = 1;
		do {
			$res = Neo_Pulse_App_Wp_Rest_Client::request(
				'GET',
				$origin . '/wp-json/wp/v2/' . $rest,
				(string) ( $site['username'] ?? '' ),
				(string) ( $site['appPassword'] ?? '' ),
				array(
					'timeout' => 30,
					'params'  => array(
						'status'   => 'publish',
						'per_page' => 100,
						'page'     => $page,
						'_fields'  => 'id,link,title',
					),
				)
			);
			if ( $res['is_wp_error'] || (int) $res['status'] !== 200 || ! is_array( $res['body'] ) ) {
				return new WP_Error( 'neo-pulse_hd_rest', 'Listing ' . $rest . ' failed: HTTP ' . (int) $res['status'] . ' ' . (string) $res['error'] );
			}
			$out   = array_merge( $out, $res['body'] );
			$pages = max( 1, (int) ( $res['headers']['x-wp-totalpages'] ?? 1 ) );
			++$page;
		} while ( $page <= $pages );
		return $out;
	}

	/**
	 * @param array<string,mixed> $site
	 * @param array<string,mixed> $options
	 * @return array<mixed>|WP_Error
	 */
	private static function call( array $site, string $method, string $path, array $options = array() ) {
		$origin = Neo_Pulse_App_Wp_Url_Normalize::normalize_url( (string) ( $site['siteUrl'] ?? '' ) );
		$res    = Neo_Pulse_App_Wp_Rest_Client::request(
			$method,
			$origin . $path,
			(string) ( $site['username'] ?? '' ),
			(string) ( $site['appPassword'] ?? '' ),
			array_merge( array( 'timeout' => 60 ), $options )
		);
		$status = (int) $res['status'];
		if ( $res['is_wp_error'] || $status < 200 || $status >= 300 || ! is_array( $res['body'] ) ) {
			$detail = is_array( $res['body'] ) ? (string) ( $res['body']['message'] ?? '' ) : (string) $res['error'];
			return new WP_Error( 'neo-pulse_hd_rest', $method . ' ' . $path . ' HTTP ' . $status . ( $detail !== '' ? ': ' . $detail : '' ) );
		}
		return $res['body'];
	}

	private static function url_key( string $url ): string {
		return strtolower( untrailingslashit( (string) preg_replace( '#^https?://(www\.)?#i', '', trim( $url ) ) ) );
	}
}
