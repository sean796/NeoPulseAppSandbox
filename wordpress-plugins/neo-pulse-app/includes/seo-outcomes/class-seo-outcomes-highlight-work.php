<?php
/**
 * Live-page multimedia and schema evidence for Client Highlights.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Seo_Outcomes_Highlight_Work {

	private const PAGE_CAP = 40;

	/** @var string[] */
	private const WORK_SCHEMA_TYPES = array( 'FAQPage', 'Product', 'Article', 'HowTo', 'VideoObject' );

	/** @var string[] */
	private const SITEWIDE_SCHEMA_TYPES = array( 'LocalBusiness', 'Organization', 'Service' );

	/**
	 * @param array<string,mixed> $payload
	 * @return array<string,mixed>
	 */
	public static function get_evidence( array $payload ): array {
		$site_id = trim( (string) ( $payload['siteId'] ?? '' ) );
		if ( $site_id === '' ) {
			return array( 'ok' => false, 'error' => 'siteId is required' );
		}
		if ( ! class_exists( 'Neo_Pulse_App_OpenRouter_Attribution' ) ) {
			return array( 'ok' => false, 'error' => 'Site lookup is unavailable.' );
		}
		$site = Neo_Pulse_App_OpenRouter_Attribution::find_site_by_id( $site_id );
		if ( ! is_array( $site ) ) {
			return array( 'ok' => false, 'error' => 'Site not found.' );
		}
		$site_url = trim( (string) ( $site['siteUrl'] ?? '' ) );
		if ( $site_url === '' ) {
			return array( 'ok' => false, 'error' => 'Site URL is missing.' );
		}
		if ( ! class_exists( 'Neo_Pulse_App_White_Label_Store' ) ) {
			return array( 'ok' => false, 'error' => 'Search snapshot store is unavailable.' );
		}

		$end   = gmdate( 'Y-m-d', strtotime( '-2 days' ) );
		$start = gmdate( 'Y-m-d', strtotime( '-30 days' ) );
		$gsc   = Neo_Pulse_App_White_Label_Store::gsc_payload( $site_id, $start, $end );
		$pages = array();
		if ( ( $gsc['status'] ?? '' ) === 'ok' && is_array( $gsc['payload']['topPages'] ?? null ) ) {
			$pages = $gsc['payload']['topPages'];
		}
		if ( $pages === array() ) {
			return array( 'ok' => false, 'error' => 'No Search Console page snapshot is available for this site.' );
		}

		$ga_views = self::ga_views_by_path( $site_id, $start, $end );
		$inspect  = self::pages_by_impressions( $pages, self::PAGE_CAP );
		$read     = 0;
		$multimedia = array();
		$schema     = array();
		$host       = self::host_from_url( $site_url );

		foreach ( $inspect as $row ) {
			$url = self::absolute_url( (string) ( $row['page'] ?? $row['url'] ?? '' ), $site_url );
			if ( $url === '' || self::host_from_url( $url ) !== $host ) {
				continue;
			}
			$html = self::fetch_html( $url );
			if ( $html === '' ) {
				continue;
			}
			$read++;
			$facts = self::parse_page_html( $html, $host );
			$path  = self::path_from_url( $url );
			$stats = self::page_stats( $row, $path, $ga_views );
			if ( ! empty( $facts['multimedia'] ) ) {
				$multimedia[] = array_merge(
					$stats,
					array(
						'path'       => $path,
						'videoCount' => (int) $facts['videoCount'],
						'imageCount' => (int) $facts['imageCount'],
						'gallery'    => ! empty( $facts['gallery'] ),
					)
				);
			}
			if ( $facts['schemaTypes'] !== array() ) {
				$schema[] = array_merge(
					$stats,
					array(
						'path'        => $path,
						'schemaTypes' => $facts['schemaTypes'],
					)
				);
			}
		}

		if ( $read === 0 ) {
			return array( 'ok' => false, 'error' => 'Could not read live page HTML for this site.' );
		}

		return array(
			'ok'               => true,
			'siteId'           => $site_id,
			'siteUrl'          => $site_url,
			'pagesRead'        => $read,
			'multimediaPages'  => $multimedia,
			'schemaPages'      => $schema,
			'multimediaTotals' => self::totals( $multimedia ),
			'schemaTotals'     => self::totals( $schema ),
		);
	}

	/**
	 * @return array{multimedia:bool,videoCount:int,imageCount:int,gallery:bool,schemaTypes:string[]}
	 */
	public static function parse_page_html( string $html, string $site_host ): array {
		$video_count = 0;
		if ( preg_match_all( '/<video\b/i', $html, $video_tags ) ) {
			$video_count += count( $video_tags[0] );
		}
		if ( preg_match_all( '/(?:src|href)=["\']([^"\']+\.(?:mp4|webm|ogg)(?:\?[^"\']*)?)["\']/i', $html, $video_files ) ) {
			foreach ( $video_files[1] as $src ) {
				$src_host = self::host_from_url( (string) $src );
				if ( $src_host === '' || $src_host === $site_host ) {
					$video_count++;
				}
			}
		}
		$image_count = 0;
		if ( preg_match_all( '/<img\b/i', $html, $images ) ) {
			$image_count = count( $images[0] );
		}
		$gallery = (bool) preg_match(
			'/wp-block-gallery|elementor-image-gallery|elementor-gallery|class=["\'][^"\']*\bgallery\b/i',
			$html
		);
		$schema_types = self::work_schema_types( $html );
		$multimedia   = $video_count > 0 || $gallery || in_array( 'VideoObject', $schema_types, true );
		return array(
			'multimedia'  => $multimedia,
			'videoCount'  => $video_count,
			'imageCount'  => $image_count,
			'gallery'     => $gallery,
			'schemaTypes' => $schema_types,
		);
	}

	/**
	 * @return string[]
	 */
	public static function work_schema_types( string $html ): array {
		if ( ! preg_match_all( '#<script[^>]*application/ld\+json[^>]*>(.*?)</script>#is', $html, $blocks, PREG_SET_ORDER ) ) {
			return array();
		}
		$found = array();
		foreach ( $blocks as $block ) {
			$data = json_decode( html_entity_decode( (string) $block[1], ENT_NOQUOTES, 'UTF-8' ), true );
			if ( ! is_array( $data ) ) {
				$data = json_decode( (string) $block[1], true );
			}
			if ( ! is_array( $data ) ) {
				continue;
			}
			$nodes = isset( $data['@graph'] ) && is_array( $data['@graph'] ) ? $data['@graph'] : array( $data );
			foreach ( $nodes as $node ) {
				if ( ! is_array( $node ) || ! isset( $node['@type'] ) ) {
					continue;
				}
				foreach ( (array) $node['@type'] as $type ) {
					$type = (string) $type;
					if ( in_array( $type, self::SITEWIDE_SCHEMA_TYPES, true ) ) {
						continue;
					}
					if ( in_array( $type, self::WORK_SCHEMA_TYPES, true ) ) {
						$found[] = $type;
					}
				}
			}
		}
		$found = array_values( array_unique( $found ) );
		sort( $found );
		return $found;
	}

	/**
	 * @param list<array<string,mixed>> $pages
	 * @return list<array<string,mixed>>
	 */
	private static function pages_by_impressions( array $pages, int $cap ): array {
		$rows = array();
		foreach ( $pages as $row ) {
			if ( is_array( $row ) ) {
				$rows[] = $row;
			}
		}
		usort(
			$rows,
			static function ( array $a, array $b ): int {
				return (int) ( $b['impressions'] ?? 0 ) <=> (int) ( $a['impressions'] ?? 0 );
			}
		);
		return array_slice( $rows, 0, $cap );
	}

	/**
	 * @return array<string,int>
	 */
	private static function ga_views_by_path( string $site_id, string $start, string $end ): array {
		$ga = Neo_Pulse_App_White_Label_Store::ga4_payload( $site_id, $start, $end );
		$out = array();
		if ( ( $ga['status'] ?? '' ) !== 'ok' || ! is_array( $ga['payload']['topPages'] ?? null ) ) {
			return $out;
		}
		foreach ( $ga['payload']['topPages'] as $row ) {
			if ( ! is_array( $row ) ) {
				continue;
			}
			$path = self::path_from_url( (string) ( $row['page'] ?? '' ) );
			if ( $path === '' ) {
				continue;
			}
			$out[ $path ] = (int) ( $row['views'] ?? 0 );
		}
		return $out;
	}

	/**
	 * @param array<string,mixed> $row
	 * @param array<string,int>   $ga_views
	 * @return array<string,mixed>
	 */
	private static function page_stats( array $row, string $path, array $ga_views ): array {
		$impressions = (int) ( $row['impressions'] ?? 0 );
		$clicks      = (int) ( $row['clicks'] ?? 0 );
		$ctr         = isset( $row['ctr'] ) ? (float) $row['ctr'] : ( $impressions > 0 ? $clicks / $impressions : 0.0 );
		$stats       = array(
			'clicks'      => $clicks,
			'impressions' => $impressions,
			'ctr'         => $ctr,
			'position'    => (float) ( $row['position'] ?? 0 ),
		);
		if ( isset( $ga_views[ $path ] ) ) {
			$stats['ga4Views'] = (int) $ga_views[ $path ];
		}
		return $stats;
	}

	/**
	 * @param list<array<string,mixed>> $rows
	 * @return array<string,int|float>
	 */
	private static function totals( array $rows ): array {
		$clicks = 0;
		$impr   = 0;
		$views  = 0;
		$pos    = 0.0;
		foreach ( $rows as $row ) {
			$clicks += (int) ( $row['clicks'] ?? 0 );
			$page_impr = (int) ( $row['impressions'] ?? 0 );
			$impr     += $page_impr;
			$views    += (int) ( $row['ga4Views'] ?? 0 );
			$pos      += (float) ( $row['position'] ?? 0 ) * max( 1, $page_impr );
		}
		return array(
			'pageCount'   => count( $rows ),
			'clicks'      => $clicks,
			'impressions' => $impr,
			'ctr'         => $impr > 0 ? $clicks / $impr : 0.0,
			'position'    => $impr > 0 ? $pos / $impr : 0.0,
			'ga4Views'    => $views,
		);
	}

	private static function fetch_html( string $url ): string {
		$args = array(
			'timeout'    => 8,
			'sslverify'  => true,
			'user-agent' => 'NeoPulseHighlightWork/1.0',
		);
		$response = class_exists( 'Neo_Pulse_App_Ssrf_Guard' )
			? Neo_Pulse_App_Ssrf_Guard::get( $url, $args, 3, true )
			: wp_remote_get( $url, $args );
		if ( is_wp_error( $response ) ) {
			return '';
		}
		$code = (int) wp_remote_retrieve_response_code( $response );
		if ( $code < 200 || $code >= 300 ) {
			return '';
		}
		return (string) wp_remote_retrieve_body( $response );
	}

	private static function absolute_url( string $page, string $site_url ): string {
		$page = trim( $page );
		if ( $page === '' ) {
			return '';
		}
		if ( preg_match( '#^https?://#i', $page ) ) {
			return $page;
		}
		$base = rtrim( $site_url, '/' );
		$path = $page[0] === '/' ? $page : '/' . $page;
		return $base . $path;
	}

	public static function path_from_url( string $url ): string {
		$url = trim( $url );
		if ( $url === '' ) {
			return '';
		}
		if ( preg_match( '#^https?://#i', $url ) ) {
			$path = (string) ( wp_parse_url( $url, PHP_URL_PATH ) ?? '/' );
		} else {
			$path = $url;
		}
		$path = strtolower( $path );
		if ( $path === '' ) {
			$path = '/';
		}
		if ( $path !== '/' ) {
			$path = rtrim( $path, '/' );
		}
		return $path;
	}

	public static function host_from_url( string $url ): string {
		$host = strtolower( (string) ( wp_parse_url( $url, PHP_URL_HOST ) ?? '' ) );
		return preg_replace( '/^www\./', '', $host ) ?: '';
	}
}
