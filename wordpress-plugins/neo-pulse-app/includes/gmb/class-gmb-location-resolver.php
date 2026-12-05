<?php
/**
 * Resolve Google Business Profile Business Information location resources.
 *
 * Used by GBP category write/recommend flows (Local Grid). Not for social posting.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Gmb_Location_Resolver {

	const ACCOUNT_MGMT_BASE  = 'https://mybusinessaccountmanagement.googleapis.com/v1';
	const BUSINESS_INFO_BASE = 'https://mybusinessbusinessinformation.googleapis.com/v1';

	/** @var array<int,string>|null */
	private static $account_names_cache = null;

	/**
	 * Resolve Business Information resource `locations/{id}` from an optional GBP id and/or site URL/name.
	 *
	 * @return string|WP_Error locations/{numericId}
	 */
	public static function resolve_business_info_location(
		string $access_token,
		string $raw_location,
		string $site_name = '',
		string $site_url = ''
	) {
		$raw = trim( $raw_location );
		if ( $raw !== '' ) {
			$normalized = Neo_Pulse_App_Gmb_Performance::normalize_location_id( $raw );
			if ( $normalized !== '' ) {
				return 'locations/' . $normalized;
			}
		}

		if ( $site_url === '' && $site_name === '' ) {
			return new WP_Error( 'neo-pulse_gmb_no_location', 'GBP location ID or site URL is required.' );
		}

		$accounts = self::list_account_names( $access_token );
		if ( ! $accounts ) {
			return new WP_Error( 'neo-pulse_gmb_no_account', 'No Google Business Profile accounts found.' );
		}
		$records = self::list_all_location_records( $access_token, $accounts );
		if ( ! $records ) {
			return new WP_Error( 'neo-pulse_gmb_location_not_found', 'No GBP locations in the connected account.' );
		}

		if ( $site_url !== '' ) {
			$by_website = self::match_locations_by_site_url( $records, $site_url );
			if ( count( $by_website ) === 1 ) {
				$id = Neo_Pulse_App_Gmb_Performance::normalize_location_id( $by_website[0] );
				if ( $id !== '' ) {
					return 'locations/' . $id;
				}
			}
		}

		if ( $site_name !== '' ) {
			$by_title = self::match_locations_by_site_name( $records, $site_name );
			if ( count( $by_title ) === 1 ) {
				$id = Neo_Pulse_App_Gmb_Performance::normalize_location_id( $by_title[0] );
				if ( $id !== '' ) {
					return 'locations/' . $id;
				}
			}
			if ( count( $by_title ) > 1 && $site_url !== '' ) {
				$by_both = self::match_locations_by_site_url( $records, $site_url );
				$overlap = array_values( array_intersect( $by_title, $by_both ) );
				if ( count( $overlap ) === 1 ) {
					$id = Neo_Pulse_App_Gmb_Performance::normalize_location_id( $overlap[0] );
					if ( $id !== '' ) {
						return 'locations/' . $id;
					}
				}
			}
		}

		return new WP_Error(
			'neo-pulse_gmb_location_not_found',
			'Could not match a GBP location for this site. Connect Google Business and ensure the listing website matches the property URL.'
		);
	}

	/**
	 * @return array<int,string>
	 */
	private static function list_account_names( string $access_token ): array {
		if ( is_array( self::$account_names_cache ) ) {
			return self::$account_names_cache;
		}
		$response = wp_remote_get(
			self::ACCOUNT_MGMT_BASE . '/accounts',
			array(
				'timeout' => 20,
				'headers' => array( 'Authorization' => 'Bearer ' . $access_token ),
			)
		);
		if ( is_wp_error( $response ) ) {
			return array();
		}
		$data = json_decode( wp_remote_retrieve_body( $response ), true );
		if ( ! is_array( $data ) || empty( $data['accounts'] ) ) {
			return array();
		}
		$out = array();
		foreach ( $data['accounts'] as $account ) {
			if ( is_array( $account ) && ! empty( $account['name'] ) ) {
				$out[] = (string) $account['name'];
			}
		}
		self::$account_names_cache = $out;
		return $out;
	}

	/**
	 * @param array<int,string> $accounts
	 * @return array<int,array<string,mixed>>
	 */
	private static function list_all_location_records( string $access_token, array $accounts ): array {
		$records = array();
		foreach ( $accounts as $account_name ) {
			$page_token = '';
			do {
				$url = self::BUSINESS_INFO_BASE . '/' . $account_name . '/locations?readMask=name,title,websiteUri,metadata&pageSize=100';
				if ( $page_token !== '' ) {
					$url .= '&pageToken=' . rawurlencode( $page_token );
				}
				$response = wp_remote_get(
					$url,
					array(
						'timeout' => 20,
						'headers' => array( 'Authorization' => 'Bearer ' . $access_token ),
					)
				);
				if ( is_wp_error( $response ) ) {
					break;
				}
				$code = (int) wp_remote_retrieve_response_code( $response );
				if ( $code < 200 || $code >= 300 ) {
					break;
				}
				$data = json_decode( (string) wp_remote_retrieve_body( $response ), true );
				if ( ! is_array( $data ) ) {
					break;
				}
				$locations = isset( $data['locations'] ) && is_array( $data['locations'] ) ? $data['locations'] : array();
				foreach ( $locations as $location ) {
					if ( ! is_array( $location ) || empty( $location['name'] ) ) {
						continue;
					}
					$records[] = array(
						'name'  => (string) $location['name'],
						'title' => (string) ( $location['title'] ?? '' ),
						'raw'   => $location,
					);
				}
				$page_token = isset( $data['nextPageToken'] ) ? (string) $data['nextPageToken'] : '';
			} while ( $page_token !== '' );
		}
		return $records;
	}

	/**
	 * @param array<int,array<string,mixed>> $records
	 * @return array<int,string>
	 */
	private static function match_locations_by_site_name( array $records, string $site_name ): array {
		$out = array();
		foreach ( $records as $record ) {
			$name = (string) ( $record['name'] ?? '' );
			if ( $name === '' ) {
				continue;
			}
			$title = (string) ( $record['title'] ?? '' );
			if ( self::location_title_matches_site( $title, $site_name ) ) {
				$out[] = $name;
			}
		}
		return array_values( array_unique( $out ) );
	}

	/**
	 * @param array<int,array<string,mixed>> $records
	 * @return array<int,string>
	 */
	private static function match_locations_by_site_url( array $records, string $site_url ): array {
		$site_host = self::normalize_host( $site_url );
		if ( $site_host === '' ) {
			return array();
		}
		$out = array();
		foreach ( $records as $record ) {
			$name = (string) ( $record['name'] ?? '' );
			if ( $name === '' ) {
				continue;
			}
			if ( self::location_website_matches_host( $record, $site_host ) ) {
				$out[] = $name;
			}
		}
		return array_values( array_unique( $out ) );
	}

	private static function normalize_host( string $url ): string {
		$normalized = Neo_Pulse_App_Wp_Url_Normalize::normalize_url( trim( $url ) );
		if ( $normalized === '' ) {
			return '';
		}
		$host = wp_parse_url( $normalized, PHP_URL_HOST );
		if ( ! is_string( $host ) || $host === '' ) {
			return '';
		}
		$host = strtolower( $host );
		if ( str_starts_with( $host, 'www.' ) ) {
			$host = substr( $host, 4 );
		}
		return $host;
	}

	/**
	 * @param array<string,mixed> $record
	 */
	private static function location_website_matches_host( array $record, string $site_host ): bool {
		$raw = isset( $record['raw'] ) && is_array( $record['raw'] ) ? $record['raw'] : array();
		$candidates = array();
		if ( ! empty( $raw['websiteUri'] ) ) {
			$candidates[] = (string) $raw['websiteUri'];
		}
		if ( ! empty( $raw['websiteUrl'] ) ) {
			$candidates[] = (string) $raw['websiteUrl'];
		}
		foreach ( $candidates as $website ) {
			$host = self::normalize_host( $website );
			if ( $host !== '' && $host === $site_host ) {
				return true;
			}
		}
		return false;
	}

	private static function location_title_matches_site( string $title, string $site_name ): bool {
		$title_norm = strtolower( trim( $title ) );
		$site_norm  = strtolower( trim( $site_name ) );
		if ( $title_norm === '' || $site_norm === '' ) {
			return false;
		}
		if ( strpos( $title_norm, $site_norm ) !== false || strpos( $site_norm, $title_norm ) !== false ) {
			return true;
		}
		$site_first = preg_split( '/[\s:\-,]+/', $site_norm );
		$site_token = is_array( $site_first ) && isset( $site_first[0] ) ? trim( (string) $site_first[0] ) : '';
		return strlen( $site_token ) >= 4 && strpos( $title_norm, $site_token ) !== false;
	}
}
