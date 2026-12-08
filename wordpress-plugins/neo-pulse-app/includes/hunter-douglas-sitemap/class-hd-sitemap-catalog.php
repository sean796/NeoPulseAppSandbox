<?php
/**
 * Hunter Douglas region catalog + photo and video index (read from skills/hunter-douglas-sitemap-optimizer/assets).
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Hd_Sitemap_Catalog {

	const SKILL_FOLDER = 'hunter-douglas-sitemap-optimizer';
	const REPO         = 'neodigitalca/hunter-douglas';

	/**
	 * CA or US from serviceCountry, then the default location country. Never from the domain.
	 *
	 * @param array<string,mixed> $site
	 */
	public static function region_for_site( array $site ): string {
		$country = trim( (string) ( $site['serviceCountry'] ?? '' ) );
		if ( $country === '' && isset( $site['locations'] ) && is_array( $site['locations'] ) ) {
			foreach ( $site['locations'] as $loc ) {
				if ( is_array( $loc ) && ! empty( $loc['isDefault'] ) ) {
					$country = trim( (string) ( $loc['country'] ?? '' ) );
					break;
				}
			}
		}
		if ( strcasecmp( $country, 'Canada' ) === 0 ) {
			return 'CA';
		}
		if ( strcasecmp( $country, 'United States' ) === 0 ) {
			return 'US';
		}
		return '';
	}

	/**
	 * @return array<string,mixed>|WP_Error
	 */
	public static function catalog( string $region ) {
		return self::read_asset( 'catalog-' . strtolower( $region ) . '.json' );
	}

	/**
	 * @return array<int,array<string,mixed>>|WP_Error
	 */
	public static function photos( string $region ) {
		return self::media( 'photos', $region );
	}

	/**
	 * @return array<int,array<string,mixed>>|WP_Error
	 */
	public static function videos( string $region ) {
		return self::media( 'videos', $region );
	}

	/**
	 * @return array<int,array<string,mixed>>|WP_Error
	 */
	private static function media( string $kind, string $region ) {
		$index = self::read_asset( 'photo-index.json' );
		if ( is_wp_error( $index ) ) {
			return $index;
		}
		$out = array();
		foreach ( (array) ( $index[ $kind ] ?? array() ) as $photo ) {
			if ( is_array( $photo ) && (string) ( $photo['region'] ?? '' ) === $region ) {
				$out[] = $photo;
			}
		}
		return $out;
	}

	public static function photo_ref(): string {
		$index = self::read_asset( 'photo-index.json' );
		return is_wp_error( $index ) ? '' : (string) ( $index['ref'] ?? '' );
	}

	/**
	 * Raw file bytes (photo or video) from the private repo at the indexed commit.
	 * Never downloads PDFs or Product Guides.
	 *
	 * @return string|WP_Error
	 */
	public static function photo_bytes( string $path, string $ref ) {
		$lower_path = strtolower( ltrim( str_replace( '\\', '/', $path ), '/' ) );
		if ( str_ends_with( $lower_path, '.pdf' ) || strpos( $lower_path, 'hd product guides/' ) === 0 ) {
			return new WP_Error( 'neo-pulse_hd_photo', 'Hunter Douglas PDFs and Product Guides are not allowed to be downloaded or uploaded' );
		}
		$token = Neo_Pulse_App_Github_Seo_Data::token();
		if ( $token === '' ) {
			return new WP_Error( 'neo-pulse_hd_photo', 'GitHub token is not configured on the server' );
		}
		$encoded = implode( '/', array_map( 'rawurlencode', explode( '/', $path ) ) );
		$res     = wp_remote_get(
			'https://api.github.com/repos/' . self::REPO . '/contents/' . $encoded . '?ref=' . rawurlencode( $ref ),
			array(
				'timeout' => 300,
				'headers' => array(
					'Authorization' => 'Bearer ' . $token,
					'Accept'        => 'application/vnd.github.raw',
					'User-Agent'    => 'neo-pulse-hd-sitemap',
				),
			)
		);
		if ( is_wp_error( $res ) ) {
			return $res;
		}
		$code = (int) wp_remote_retrieve_response_code( $res );
		$body = (string) wp_remote_retrieve_body( $res );
		if ( $code !== 200 || $body === '' ) {
			return new WP_Error( 'neo-pulse_hd_photo', 'GitHub download HTTP ' . $code . ' for ' . $path );
		}
		return $body;
	}

	const PROMPT_BLOCK_MAX_CHARS = 12000;

	/**
	 * Public region product lineup (product names and consumer website names only; no PDFs or product-guide specs).
	 *
	 * @return string|WP_Error
	 */
	public static function prompt_block( string $region ) {
		$catalog = self::catalog( $region );
		if ( is_wp_error( $catalog ) ) {
			return $catalog;
		}
		$lines = array(
			'=== HUNTER DOUGLAS REGION PRODUCT LINEUP (' . $region . ') ===',
			'HUNTER DOUGLAS RULE: Only reference Hunter Douglas products listed in this ' . $region . ' region lineup and keep the registered marks as written. Never upload, link, attach, or cite Hunter Douglas PDFs or Product Specifications Guides. Never include product-guide-specific specifications (min/max width or height limits, mount deductions, bracket/cassette/fascia/pocket/tube dimensions, hardware tolerances, compatibility matrices, or internal dealer guide notes).',
		);
		foreach ( (array) ( $catalog['guides'] ?? array() ) as $guide ) {
			if ( ! is_array( $guide ) ) {
				continue;
			}
			$product = trim( (string) ( $guide['product'] ?? '' ) );
			$name    = trim( (string) ( $guide['productName'] ?? $product ) );
			if ( $name === '' || strcasecmp( $name, 'General Information' ) === 0 || strcasecmp( $product, 'General Information' ) === 0 ) {
				continue;
			}
			$website = trim( (string) ( $guide['websiteName'] ?? '' ) );
			if ( $website !== '' && strcasecmp( $website, $name ) !== 0 ) {
				$lines[] = '- ' . $name . ' (' . $website . ')';
			} else {
				$lines[] = '- ' . $name;
			}
		}
		$lines[] = '=== END HUNTER DOUGLAS REGION PRODUCT LINEUP ===';
		$text    = implode( "\n", $lines );
		if ( strlen( $text ) > self::PROMPT_BLOCK_MAX_CHARS ) {
			$text = substr( $text, 0, self::PROMPT_BLOCK_MAX_CHARS ) . "\n=== END HUNTER DOUGLAS REGION PRODUCT LINEUP ===";
		}
		return $text;
	}

	/**
	 * @return array<string,mixed>|WP_Error
	 */
	private static function read_asset( string $file ) {
		$path = Neo_Pulse_App_Skill_Markdown::dir( self::SKILL_FOLDER ) . DIRECTORY_SEPARATOR . 'assets' . DIRECTORY_SEPARATOR . $file;
		$raw  = is_readable( $path ) ? file_get_contents( $path ) : false;
		$json = is_string( $raw ) ? json_decode( $raw, true ) : null;
		if ( ! is_array( $json ) ) {
			return new WP_Error( 'neo-pulse_hd_catalog', 'Hunter Douglas catalog file missing or invalid: ' . $file );
		}
		return $json;
	}
}
