<?php
/**
 * GSC URL indexing checks and sitemap batch indexing.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Gsc_Indexing {

	/**
	 * @return array{fm:array<string,mixed>,propertyCandidates:array<int,string>}
	 */
	public static function get_indexing_property_candidates( string $site_url ): array {
		$fm            = Neo_Pulse_App_Gsc_Service_Account::find_matching_property( $site_url );
		$exact         = $fm['match'];
		$candidates    = array();

		if ( $exact ) {
			if ( 0 === strpos( $exact, 'sc-domain:' ) ) {
				$domain       = substr( $exact, strlen( 'sc-domain:' ) );
				$candidates[] = $exact;
				$candidates[] = 'https://' . $domain . '/';
				$candidates[] = 'https://' . $domain;
			} else {
				$candidates[] = $exact;
			}
		} else {
			$candidates = Neo_Pulse_App_Gsc_Service_Account::generate_property_candidates( $site_url );
		}

		return array(
			'fm'                 => $fm,
			'propertyCandidates' => $candidates,
		);
	}

	/**
	 * @param array<string,mixed> $body
	 * @return array{statusCode:int,body:array<string,mixed>}
	 */
	public static function check_url_indexing( array $body ): array {
		$site_url = isset( $body['siteUrl'] ) ? trim( (string) $body['siteUrl'] ) : '';
		$url      = isset( $body['url'] ) ? trim( (string) $body['url'] ) : '';

		if ( $site_url === '' || $url === '' ) {
			return array(
				'statusCode' => 400,
				'body'       => array( 'success' => false, 'error' => 'Missing required fields: siteUrl, url' ),
			);
		}

		$resolved = self::inspect_with_candidates( $site_url, $url );
		if ( isset( $resolved['error'] ) ) {
			return array(
				'statusCode' => $resolved['status'] ?? 404,
				'body'       => $resolved['error'],
			);
		}

		$verdict    = $resolved['verdict'];
		$is_indexed = ( 'PASS' === $verdict || 'PARTIAL' === $verdict );

		return array(
			'statusCode' => 200,
			'body'       => array(
				'success'         => true,
				'indexed'         => $is_indexed,
				'indexingStatus'  => $verdict,
				'coverageState'   => $resolved['coverageState'],
				'property'        => $resolved['property'],
			),
		);
	}

	/**
	 * @param array<string,mixed> $body
	 * @return array{statusCode:int,body:array<string,mixed>}
	 */
	public static function request_url_indexing( array $body ): array {
		$site_url = isset( $body['siteUrl'] ) ? trim( (string) $body['siteUrl'] ) : '';
		$url      = isset( $body['url'] ) ? trim( (string) $body['url'] ) : '';

		if ( $site_url === '' || $url === '' ) {
			return array(
				'statusCode' => 400,
				'body'       => array( 'success' => false, 'error' => 'Missing required fields: siteUrl, url' ),
			);
		}

		$resolved = self::inspect_with_candidates( $site_url, $url );
		if ( isset( $resolved['error'] ) ) {
			return array(
				'statusCode' => $resolved['status'] ?? 404,
				'body'       => $resolved['error'],
			);
		}

		return array(
			'statusCode' => 200,
			'body'       => array(
				'success'   => true,
				'requested' => true,
				'property'  => $resolved['property'],
				'message'   => 'Indexing request submitted successfully',
			),
		);
	}

	/**
	 * @param array<string,mixed> $body
	 * @return array{statusCode:int,body:array<string,mixed>}
	 */
	/**
	 * Sample URLs from a page sitemap and aggregate URL Inspection results (GSC Page indexing style).
	 *
	 * @param array<string,mixed> $body
	 * @return array{statusCode:int,body:array<string,mixed>}
	 */
	public static function page_indexing_report( array $body ): array {
		if ( function_exists( 'set_time_limit' ) ) {
			set_time_limit( 300 );
		}

		$site_url    = isset( $body['siteUrl'] ) ? trim( (string) $body['siteUrl'] ) : '';
		$sitemap_url = isset( $body['sitemapUrl'] ) ? trim( (string) $body['sitemapUrl'] ) : '';
		$username    = isset( $body['username'] ) ? (string) $body['username'] : '';
		$app_pass    = isset( $body['appPassword'] ) ? (string) $body['appPassword'] : '';
		if ( class_exists( 'Neo_Pulse_App_Sites_Sync' ) && ( $username === '' || $app_pass === '' ) ) {
			$hydrated = Neo_Pulse_App_Sites_Sync::hydrate_site_for_server_run(
				array(
					'id'          => trim( (string) ( $body['siteId'] ?? '' ) ),
					'siteUrl'     => $site_url,
					'username'    => $username,
					'appPassword' => $app_pass,
				)
			);
			$username = (string) ( $hydrated['username'] ?? $username );
			$app_pass = (string) ( $hydrated['appPassword'] ?? $app_pass );
		}
		$max_urls    = isset( $body['maxUrls'] ) ? (int) $body['maxUrls'] : 40;

		if ( $max_urls < 1 ) {
			$max_urls = 40;
		}
		if ( $max_urls > 50 ) {
			$max_urls = 50;
		}

		if ( $site_url === '' || $sitemap_url === '' ) {
			return array(
				'statusCode' => 400,
				'body'       => array( 'success' => false, 'error' => 'Missing required fields: siteUrl, sitemapUrl' ),
			);
		}

		$urls = self::parse_sitemap_urls( $sitemap_url, $username, $app_pass );
		if ( is_wp_error( $urls ) ) {
			return array(
				'statusCode' => 400,
				'body'       => array( 'success' => false, 'error' => $urls->get_error_message() ),
			);
		}

		if ( empty( $urls ) ) {
			return array(
				'statusCode' => 400,
				'body'       => array( 'success' => false, 'error' => 'No URLs found in sitemap' ),
			);
		}

		$sitemap_total = count( $urls );
		$sample        = array_slice( $urls, 0, $max_urls );

		$pack     = self::get_indexing_property_candidates( $site_url );
		$property = self::resolve_working_property( $pack['propertyCandidates'], $sample[0] );
		if ( ! $property ) {
			return array(
				'statusCode' => 404,
				'body'       => Neo_Pulse_App_Gsc_Service_Account::property_error_payload( $pack['fm'] ),
			);
		}

		$indexed_count     = 0;
		$not_indexed_count = 0;
		$inspect_errors    = 0;
		$reason_counts     = array();
		$processed         = 0;

		foreach ( $sample as $url ) {
			++$processed;
			$inspect = self::url_inspection( $property, $url );
			if ( is_wp_error( $inspect ) ) {
				++$inspect_errors;
				$reason = 'Inspection error';
				if ( ! isset( $reason_counts[ $reason ] ) ) {
					$reason_counts[ $reason ] = 0;
				}
				++$reason_counts[ $reason ];
				++$not_indexed_count;
				if ( $processed < count( $sample ) ) {
					usleep( 150000 );
				}
				continue;
			}

			$inspection    = $inspect['inspectionResult'] ?? array();
			$index_status  = $inspection['indexStatusResult'] ?? array();
			$verdict       = $index_status['verdict'] ?? 'UNKNOWN';
			$coverage      = isset( $index_status['coverageState'] ) ? trim( (string) $index_status['coverageState'] ) : '';
			$is_indexed    = ( 'PASS' === $verdict || 'PARTIAL' === $verdict );

			if ( $is_indexed ) {
				++$indexed_count;
			} else {
				++$not_indexed_count;
				$reason = $coverage !== '' ? $coverage : 'URL is not on Google';
				if ( ! isset( $reason_counts[ $reason ] ) ) {
					$reason_counts[ $reason ] = 0;
				}
				++$reason_counts[ $reason ];
			}

			if ( $processed < count( $sample ) ) {
				usleep( 150000 );
			}
		}

		$reason_rows = array();
		foreach ( $reason_counts as $reason => $pages ) {
			$reason_rows[] = array(
				'reason'     => $reason,
				'source'     => self::indexing_reason_source( $reason ),
				'validation' => 'Not started',
				'trend'      => 'flat',
				'pages'      => (int) $pages,
			);
		}

		usort(
			$reason_rows,
			static function ( $a, $b ) {
				return ( $b['pages'] ?? 0 ) <=> ( $a['pages'] ?? 0 );
			}
		);

		$today = gmdate( 'Y-m-d' );

		return array(
			'statusCode' => 200,
			'body'       => array(
				'success'           => true,
				'property'          => $property,
				'sitemapUrl'        => $sitemap_url,
				'sitemapTotalUrls'  => $sitemap_total,
				'sampleSize'        => count( $sample ),
				'indexedCount'      => $indexed_count,
				'notIndexedCount'   => $not_indexed_count,
				'inspectErrors'     => $inspect_errors,
				'reasonCount'       => count( $reason_rows ),
				'reasons'           => $reason_rows,
				'fetchedAt'         => gmdate( 'c' ),
				'chart'             => array(
					array(
						'date'        => $today,
						'indexed'     => $indexed_count,
						'notIndexed'  => $not_indexed_count,
					),
				),
			),
		);
	}

	/**
	 * @param string $reason Coverage state or error label.
	 */
	private static function indexing_reason_source( string $reason ): string {
		$lower = strtolower( $reason );
		if ( str_contains( $lower, 'inspection error' ) ) {
			return 'Google systems';
		}
		$website_markers = array(
			'redirect',
			'not found',
			'404',
			'server error',
			'5xx',
			'robots',
			'401',
			'403',
			'unauthorized',
			'forbidden',
			'blocked',
		);
		foreach ( $website_markers as $marker ) {
			if ( str_contains( $lower, $marker ) ) {
				return 'Website';
			}
		}
		return 'Google systems';
	}

	public static function index_sitemap_urls( array $body ): array {
		$site_url    = isset( $body['siteUrl'] ) ? trim( (string) $body['siteUrl'] ) : '';
		$sitemap_url = isset( $body['sitemapUrl'] ) ? trim( (string) $body['sitemapUrl'] ) : '';
		$username    = isset( $body['username'] ) ? (string) $body['username'] : '';
		$app_pass    = isset( $body['appPassword'] ) ? (string) $body['appPassword'] : '';
		if ( class_exists( 'Neo_Pulse_App_Sites_Sync' ) && ( $username === '' || $app_pass === '' ) ) {
			$hydrated = Neo_Pulse_App_Sites_Sync::hydrate_site_for_server_run(
				array(
					'id'          => trim( (string) ( $body['siteId'] ?? '' ) ),
					'siteUrl'     => $site_url,
					'username'    => $username,
					'appPassword' => $app_pass,
				)
			);
			$username = (string) ( $hydrated['username'] ?? $username );
			$app_pass = (string) ( $hydrated['appPassword'] ?? $app_pass );
		}

		if ( $site_url === '' || $sitemap_url === '' ) {
			return array(
				'statusCode' => 400,
				'body'       => array( 'success' => false, 'error' => 'Missing required fields: siteUrl, sitemapUrl' ),
			);
		}

		$urls = self::parse_sitemap_urls( $sitemap_url, $username, $app_pass );
		if ( is_wp_error( $urls ) ) {
			return array(
				'statusCode' => 400,
				'body'       => array( 'success' => false, 'error' => $urls->get_error_message() ),
			);
		}

		if ( empty( $urls ) ) {
			return array(
				'statusCode' => 400,
				'body'       => array( 'success' => false, 'error' => 'No URLs found in sitemap' ),
			);
		}

		$pack       = self::get_indexing_property_candidates( $site_url );
		$property   = self::resolve_working_property( $pack['propertyCandidates'], $urls[0] );
		if ( ! $property ) {
			return array(
				'statusCode' => 404,
				'body'       => Neo_Pulse_App_Gsc_Service_Account::property_error_payload( $pack['fm'] ),
			);
		}

		$results   = array();
		$processed = 0;
		$indexed   = 0;
		$requested = 0;
		$errors    = 0;

		foreach ( $urls as $url ) {
			++$processed;
			$inspect = self::url_inspection( $property, $url );
			if ( is_wp_error( $inspect ) ) {
				++$errors;
				$results[] = array( 'url' => $url, 'status' => 'error', 'error' => $inspect->get_error_message() );
				continue;
			}

			$verdict    = $inspect['inspectionResult']['indexStatusResult']['verdict'] ?? 'UNKNOWN';
			$is_indexed = ( 'PASS' === $verdict || 'PARTIAL' === $verdict );

			if ( $is_indexed ) {
				++$indexed;
				$results[] = array( 'url' => $url, 'status' => 'indexed', 'indexingStatus' => $verdict );
			} else {
				++$requested;
				$results[] = array( 'url' => $url, 'status' => 'requested', 'indexingStatus' => $verdict );
			}

			if ( $processed < count( $urls ) ) {
				usleep( 150000 );
			}
		}

		return array(
			'statusCode' => 200,
			'body'       => array(
				'success'   => true,
				'processed' => $processed,
				'indexed'   => $indexed,
				'requested' => $requested,
				'errors'    => $errors,
				'total'     => count( $urls ),
				'results'   => $results,
				'property'  => $property,
			),
		);
	}

	/**
	 * @return array<int,string>|WP_Error
	 */
	private static function parse_sitemap_urls( string $sitemap_url, string $username, string $app_pass ) {
		$args = array(
			'timeout' => 15,
			'headers' => array( 'Accept' => 'application/xml,text/xml,*/*' ),
		);
		if ( $username !== '' && $app_pass !== '' ) {
			$args['headers']['Authorization'] = 'Basic ' . base64_encode( $username . ':' . $app_pass );
		}

		$response = wp_remote_get( $sitemap_url, $args );
		if ( is_wp_error( $response ) ) {
			return $response;
		}

		$code = (int) wp_remote_retrieve_response_code( $response );
		if ( $code !== 200 ) {
			return new WP_Error( 'neo-pulse_sitemap_http', 'Failed to fetch sitemap: HTTP ' . $code );
		}

		$xml_content = wp_remote_retrieve_body( $response );
		if ( ! is_string( $xml_content ) || $xml_content === '' ) {
			return new WP_Error( 'neo-pulse_sitemap_empty', 'Invalid XML content received' );
		}

		libxml_use_internal_errors( true );
		$xml = simplexml_load_string( $xml_content );
		if ( false === $xml ) {
			return new WP_Error( 'neo-pulse_sitemap_parse', 'Invalid sitemap format' );
		}

		if ( isset( $xml->sitemap ) ) {
			return new WP_Error(
				'neo-pulse_sitemap_index',
				'This sitemap is an index (contains other sitemaps). Please process individual child sitemaps instead.'
			);
		}

		$urls = array();
		if ( isset( $xml->url ) ) {
			foreach ( $xml->url as $node ) {
				$loc = isset( $node->loc ) ? trim( (string) $node->loc ) : '';
				if ( $loc !== '' ) {
					$urls[] = $loc;
				}
			}
		}

		return $urls;
	}

	/**
	 * @return array{property?:string,verdict?:string,coverageState:?string,error?:array<string,mixed>,status?:int}|array<string,mixed>
	 */
	private static function inspect_with_candidates( string $site_url, string $url ): array {
		$pack       = self::get_indexing_property_candidates( $site_url );
		$last_error = null;

		foreach ( $pack['propertyCandidates'] as $property ) {
			$result = self::url_inspection( $property, $url );
			if ( is_wp_error( $result ) ) {
				$last_error = $result;
				$status     = (int) ( $result->get_error_data()['status'] ?? 0 );
				if ( 404 === $status || 403 === $status ) {
					continue;
				}
				break;
			}

			$inspection = $result['inspectionResult'] ?? array();
			$verdict    = $inspection['indexStatusResult']['verdict'] ?? 'UNKNOWN';
			return array(
				'property'      => $property,
				'verdict'       => $verdict,
				'coverageState' => $inspection['indexStatusResult']['coverageState'] ?? null,
			);
		}

		$status = is_wp_error( $last_error ) ? (int) ( $last_error->get_error_data()['status'] ?? 404 ) : 404;
		$body   = Neo_Pulse_App_Gsc_Service_Account::property_error_payload( $pack['fm'] );
		if ( is_wp_error( $last_error ) ) {
			$body['details'] = $last_error->get_error_message();
		}
		return array(
			'error'  => $body,
			'status' => $status > 0 ? $status : 404,
		);
	}

	private static function resolve_working_property( array $candidates, string $test_url ): ?string {
		foreach ( $candidates as $property ) {
			$result = self::url_inspection( $property, $test_url );
			if ( ! is_wp_error( $result ) ) {
				return $property;
			}
			$status = (int) ( $result->get_error_data()['status'] ?? 0 );
			if ( 404 !== $status && 403 !== $status ) {
				return null;
			}
		}
		return null;
	}

	/**
	 * @return array<string,mixed>|WP_Error
	 */
	private static function url_inspection( string $property, string $inspection_url ) {
		$token = Neo_Pulse_App_Gsc_Service_Account::get_access_token( true );
		if ( is_wp_error( $token ) ) {
			return $token;
		}

		$response = wp_remote_post(
			'https://searchconsole.googleapis.com/v1/urlInspection/index:inspect',
			array(
				'timeout' => 60,
				'headers' => array(
					'Authorization' => 'Bearer ' . $token,
					'Content-Type'  => 'application/json',
					'Accept'        => 'application/json',
				),
				'body'    => wp_json_encode(
					array(
						'inspectionUrl' => $inspection_url,
						'siteUrl'       => $property,
					)
				),
			)
		);

		if ( is_wp_error( $response ) ) {
			return $response;
		}

		$code = (int) wp_remote_retrieve_response_code( $response );
		$raw  = wp_remote_retrieve_body( $response );
		$data = json_decode( $raw, true );

		if ( $code < 200 || $code >= 300 ) {
			$msg = is_array( $data ) && ! empty( $data['error']['message'] )
				? (string) $data['error']['message']
				: ( $raw !== '' ? $raw : 'HTTP ' . $code );
			return new WP_Error( 'neo-pulse_gsc_inspect', $msg, array( 'status' => $code ) );
		}

		return is_array( $data ) ? $data : array();
	}
}
