<?php
/**
 * Site resolution and shared helpers for neo-pulse-seo-data Assist tools.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

trait Neo_Pulse_App_Platform_Data_Seo_Repo_Tools_Trait_Resolve {

	public static function is_configured(): bool {
		return Neo_Pulse_App_Github_Seo_Data::token() !== '';
	}

	/**
	 * Resolve Integrations site + catalog client for repo reads.
	 *
	 * @param array<string,mixed> $body
	 * @param array<string,mixed> $params
	 * @return array{ok:true,siteId:string,siteUrl:string,siteName:string,slug:string,site:?array<string,mixed>,client:?array<string,mixed>}|array{ok:false,note:string}
	 */
	public static function resolve_site( array $body, array $params, string $message ): array {
		if ( ! self::is_configured() ) {
			return array(
				'ok'   => false,
				'note' => 'neo-pulse-seo-data GitHub token is not configured.',
			);
		}

		$site_id  = self::param_string( $params, array( 'siteId', 'site_id' ) );
		$site_url = self::param_string( $params, array( 'siteUrl', 'site_url' ) );
		$slug     = self::param_string( $params, array( 'clientSlug', 'slug' ) );

		$pulse = isset( $body['pulse_context'] ) && is_array( $body['pulse_context'] ) ? $body['pulse_context'] : array();
		$ctx   = isset( $body['properties_context'] ) && is_array( $body['properties_context'] ) ? $body['properties_context'] : array();
		$props = isset( $ctx['properties'] ) && is_array( $ctx['properties'] ) ? $ctx['properties'] : array();
		$msg   = strtolower( trim( $message ) );

		if ( $site_id === '' && ! empty( $pulse['siteId'] ) ) {
			$site_id = sanitize_text_field( (string) $pulse['siteId'] );
		}
		if ( $site_url === '' && ! empty( $pulse['siteUrl'] ) ) {
			$site_url = esc_url_raw( trim( (string) $pulse['siteUrl'] ) );
		}

		if ( $slug === '' && $msg !== '' ) {
			$matched = self::match_catalog_client_from_message( $msg );
			if ( is_array( $matched ) ) {
				$slug    = (string) ( $matched['slug'] ?? '' );
				$site_id = $site_id !== '' ? $site_id : (string) ( $matched['siteId'] ?? '' );
			}
		}

		if ( $site_url === '' && $site_id === '' && $msg !== '' ) {
			foreach ( $props as $prop ) {
				if ( ! is_array( $prop ) || empty( $prop['name'] ) || empty( $prop['siteUrl'] ) ) {
					continue;
				}
				$name = strtolower( trim( (string) $prop['name'] ) );
				if ( $name !== '' && strpos( $msg, $name ) !== false ) {
					$site_url = esc_url_raw( trim( (string) $prop['siteUrl'] ) );
					$site_id  = $site_id !== '' ? $site_id : sanitize_text_field( (string) ( $prop['id'] ?? '' ) );
					break;
				}
			}
		}

		if ( $site_id === '' && $site_url === '' ) {
			$active_id = isset( $ctx['activePropertyId'] ) ? sanitize_text_field( (string) $ctx['activePropertyId'] ) : '';
			foreach ( $props as $prop ) {
				if ( ! is_array( $prop ) ) {
					continue;
				}
				if ( $active_id !== '' && isset( $prop['id'] ) && sanitize_text_field( (string) $prop['id'] ) === $active_id ) {
					$site_id  = sanitize_text_field( (string) ( $prop['id'] ?? '' ) );
					$site_url = ! empty( $prop['siteUrl'] ) ? esc_url_raw( trim( (string) $prop['siteUrl'] ) ) : '';
					break;
				}
			}
		}

		if ( $site_url === '' && ! empty( $body['siteUrl'] ) ) {
			$site_url = esc_url_raw( trim( (string) $body['siteUrl'] ) );
		}

		$site = null;
		if ( $site_id !== '' || $slug !== '' || $site_url !== '' ) {
			$site = Neo_Pulse_App_Organic_Dashboard_White_Label::find_site_for_read_api(
				$slug !== '' ? $slug : null,
				$site_id !== '' ? $site_id : null,
				$site_url !== '' ? $site_url : null
			);
		}

		if ( is_array( $site ) ) {
			$site_id  = $site_id !== '' ? $site_id : sanitize_text_field( (string) ( $site['id'] ?? '' ) );
			$site_url = $site_url !== '' ? $site_url : esc_url_raw( trim( (string) ( $site['siteUrl'] ?? '' ) ) );
		}

		$client = null;
		if ( $site_id !== '' ) {
			$client = Neo_Pulse_App_Github_Seo_Data::client_by_site_id( $site_id );
		}
		if ( ! is_array( $client ) && $slug !== '' ) {
			$client = Neo_Pulse_App_Github_Seo_Data::client_by_slug( $slug );
			if ( is_array( $client ) && $site_id === '' ) {
				$site_id = sanitize_text_field( (string) ( $client['siteId'] ?? '' ) );
			}
		}
		if ( ! is_array( $client ) && $site_url !== '' ) {
			$host = self::host_from_url( $site_url );
			foreach ( (array) ( Neo_Pulse_App_Github_Seo_Data::catalog()['clients'] ?? array() ) as $row ) {
				if ( ! is_array( $row ) ) {
					continue;
				}
				$row_host = self::host_from_url( (string) ( $row['siteUrl'] ?? $row['domain'] ?? '' ) );
				if ( $host !== '' && $row_host === $host ) {
					$client  = $row;
					$site_id = $site_id !== '' ? $site_id : sanitize_text_field( (string) ( $row['siteId'] ?? '' ) );
					$slug    = $slug !== '' ? $slug : sanitize_text_field( (string) ( $row['slug'] ?? '' ) );
					break;
				}
			}
		}

		if ( $site_id === '' && ! is_array( $client ) && ! is_array( $site ) ) {
			return array(
				'ok'   => false,
				'note' => 'Site not found in neo-pulse-seo-data. Select an Integrations property or name a synced client.',
			);
		}

		if ( is_array( $client ) && $slug === '' ) {
			$slug = sanitize_text_field( (string) ( $client['slug'] ?? '' ) );
		}
		if ( is_array( $client ) && $site_url === '' ) {
			$site_url = esc_url_raw( trim( (string) ( $client['siteUrl'] ?? $client['domain'] ?? '' ) ) );
		}

		$site_name = '';
		if ( is_array( $site ) && ! empty( $site['name'] ) ) {
			$site_name = sanitize_text_field( (string) $site['name'] );
		} elseif ( is_array( $client ) && ! empty( $client['name'] ) ) {
			$site_name = sanitize_text_field( (string) $client['name'] );
		} elseif ( ! empty( $pulse['siteName'] ) ) {
			$site_name = sanitize_text_field( (string) $pulse['siteName'] );
		}

		return array(
			'ok'       => true,
			'siteId'   => $site_id,
			'siteUrl'  => $site_url,
			'siteName' => $site_name,
			'slug'     => $slug,
			'site'     => $site,
			'client'   => $client,
		);
	}

	/** @param array<string,mixed> $params @return array{startDate:string,endDate:string} */
	public static function resolve_dates( array $params ): array {
		$end = new DateTimeImmutable( '-3 days', new DateTimeZone( 'UTC' ) );
		$def = array(
			'startDate' => $end->modify( '-27 days' )->format( 'Y-m-d' ),
			'endDate'   => $end->format( 'Y-m-d' ),
		);
		return array(
			'startDate' => ! empty( $params['startDate'] ) ? sanitize_text_field( (string) $params['startDate'] ) : $def['startDate'],
			'endDate'   => ! empty( $params['endDate'] ) ? sanitize_text_field( (string) $params['endDate'] ) : $def['endDate'],
		);
	}

	/**
	 * @param array<string,mixed>                    $params
	 * @param array{startDate:string,endDate:string} $current
	 * @return array{compareStartDate:string,compareEndDate:string}
	 */
	public static function resolve_compare_dates( array $params, array $current ): array {
		if ( ! empty( $params['compareStartDate'] ) && ! empty( $params['compareEndDate'] ) ) {
			return array(
				'compareStartDate' => sanitize_text_field( (string) $params['compareStartDate'] ),
				'compareEndDate'   => sanitize_text_field( (string) $params['compareEndDate'] ),
			);
		}
		$start     = new DateTimeImmutable( $current['startDate'], new DateTimeZone( 'UTC' ) );
		$end       = new DateTimeImmutable( $current['endDate'], new DateTimeZone( 'UTC' ) );
		$days      = (int) $start->diff( $end )->days + 1;
		$cmp_end   = $start->modify( '-1 day' );
		$cmp_start = $cmp_end->modify( '-' . ( $days - 1 ) . ' days' );
		return array(
			'compareStartDate' => $cmp_start->format( 'Y-m-d' ),
			'compareEndDate'   => $cmp_end->format( 'Y-m-d' ),
		);
	}

	/** @param array<string,mixed> $resolved */
	private static function site_label( array $resolved ): string {
		$name = (string) ( $resolved['siteName'] ?? '' );
		$url  = (string) ( $resolved['siteUrl'] ?? '' );
		$id   = (string) ( $resolved['siteId'] ?? '' );
		if ( $name !== '' && $url !== '' ) {
			return $name . ' (' . $url . ')';
		}
		if ( $name !== '' ) {
			return $name;
		}
		if ( $url !== '' ) {
			return $url;
		}
		return $id !== '' ? $id : 'unknown site';
	}

	/** @param array{status?:string,payload?:array<string,mixed>} $result */
	private static function payload_error( array $result, string $fallback ): string {
		$payload = is_array( $result['payload'] ?? null ) ? $result['payload'] : array();
		$error   = isset( $payload['error'] ) ? trim( (string) $payload['error'] ) : '';
		return $error !== '' ? $error : $fallback;
	}

	/** @param mixed $value */
	private static function fmt_num( $value ): string {
		if ( $value === null || $value === '' ) {
			return 'n/a';
		}
		if ( is_numeric( $value ) ) {
			return (string) round( (float) $value, 2 );
		}
		return (string) $value;
	}

	/** @param array<string,mixed> $params @param array<int,string> $keys */
	private static function param_string( array $params, array $keys ): string {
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

	private static function host_from_url( string $url ): string {
		$parts = wp_parse_url( trim( $url ) );
		if ( ! is_array( $parts ) || empty( $parts['host'] ) ) {
			$host = strtolower( preg_replace( '#^https?://#', '', trim( $url ) ) );
			$host = explode( '/', is_string( $host ) ? $host : '' )[0];
		} else {
			$host = strtolower( (string) $parts['host'] );
		}
		if ( str_starts_with( $host, 'www.' ) ) {
			$host = substr( $host, 4 );
		}
		return $host;
	}

	/** @return array<string,mixed>|null */
	private static function match_catalog_client_from_message( string $msg ): ?array {
		$best     = null;
		$best_len = 0;
		foreach ( (array) ( Neo_Pulse_App_Github_Seo_Data::catalog()['clients'] ?? array() ) as $client ) {
			if ( ! is_array( $client ) ) {
				continue;
			}
			foreach ( array( $client['name'] ?? '', $client['slug'] ?? '', $client['domain'] ?? '' ) as $candidate ) {
				$needle = strtolower( trim( (string) $candidate ) );
				if ( $needle === '' || strlen( $needle ) < 3 ) {
					continue;
				}
				if ( strpos( $msg, $needle ) !== false && strlen( $needle ) > $best_len ) {
					$best     = $client;
					$best_len = strlen( $needle );
				}
			}
		}
		return $best;
	}
}
