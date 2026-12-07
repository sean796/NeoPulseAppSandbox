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
	 * Raw file bytes (photo, video, or spec guide PDF) from the private repo at the indexed commit.
	 *
	 * @return string|WP_Error
	 */
	public static function photo_bytes( string $path, string $ref ) {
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
	 * Compact product list from the synced repo catalog for new-content prompts.
	 *
	 * @return string|WP_Error
	 */
	public static function prompt_block( string $region ) {
		$catalog = self::catalog( $region );
		if ( is_wp_error( $catalog ) ) {
			return $catalog;
		}
		$lines = array(
			'=== HUNTER DOUGLAS PRODUCT REPO (' . self::REPO . ', ' . $region . ') ===',
			'HUNTER DOUGLAS RULE: When the content mentions Hunter Douglas products, use only the product names, operating systems, light control options, and features listed here. Do not invent Hunter Douglas product names, specs, or features. Keep the registered marks as written.',
		);
		foreach ( (array) ( $catalog['guides'] ?? array() ) as $guide ) {
			if ( ! is_array( $guide ) ) {
				continue;
			}
			$name = trim( (string) ( $guide['productName'] ?? $guide['product'] ?? '' ) );
			if ( $name === '' ) {
				continue;
			}
			$parts = array( '- ' . $name );
			foreach ( array( 'operatingSystems' => 'operating', 'lightControl' => 'light', 'features' => 'features' ) as $key => $label ) {
				$values = array_slice( array_filter( array_map( 'strval', (array) ( $guide[ $key ] ?? array() ) ) ), 0, 6 );
				if ( $values !== array() ) {
					$parts[] = $label . ': ' . implode( '; ', $values );
				}
			}
			$lines[] = implode( ' | ', $parts );
		}
		$lines[] = '=== END HUNTER DOUGLAS PRODUCT REPO ===';
		$text    = implode( "\n", $lines );
		if ( strlen( $text ) > self::PROMPT_BLOCK_MAX_CHARS ) {
			$text = substr( $text, 0, self::PROMPT_BLOCK_MAX_CHARS ) . "\n=== END HUNTER DOUGLAS PRODUCT REPO ===";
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
