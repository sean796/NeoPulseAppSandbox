<?php
/**
 * Per-site OpenRouter credit spend (GET /api/v1/key with the site key).
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Openrouter_Site_Spend {

	const KEY_INFO_URL = 'https://openrouter.ai/api/v1/key';

	/**
	 * @param array<string,mixed> $site
	 * @return array{
	 *   configured:bool,
	 *   keyHint:string,
	 *   usageDailyUsd:float|null,
	 *   usageWeeklyUsd:float|null,
	 *   usageMonthlyUsd:float|null,
	 *   usageLifetimeUsd:float|null,
	 *   limitUsd:float|null,
	 *   limitRemainingUsd:float|null,
	 *   limitReset:string|null,
	 *   fetchedAt:string,
	 *   error?:string
	 * }
	 */
	public static function for_site( array $site ): array {
		$site_id = isset( $site['id'] ) ? trim( (string) $site['id'] ) : '';
		$fetched = gmdate( 'c' );
		$empty   = array(
			'configured'         => false,
			'keyHint'            => '',
			'usageDailyUsd'      => null,
			'usageWeeklyUsd'     => null,
			'usageMonthlyUsd'    => null,
			'usageLifetimeUsd'  => null,
			'limitUsd'           => null,
			'limitRemainingUsd'  => null,
			'limitReset'         => null,
			'fetchedAt'          => $fetched,
		);

		if ( $site_id === '' || ! class_exists( 'Neo_Pulse_App_Site_Openrouter_Keys' ) ) {
			$empty['error'] = 'No per-site OpenRouter key configured.';
			return $empty;
		}

		$api_key = trim( Neo_Pulse_App_Site_Openrouter_Keys::api_key_for_site_id( $site_id ) );
		if ( $api_key === '' ) {
			$empty['error'] = 'No per-site OpenRouter key configured.';
			return $empty;
		}

		$status = Neo_Pulse_App_Site_Openrouter_Keys::status_for_site_id( $site_id );
		$key_hint = isset( $status['keyHint'] ) ? (string) $status['keyHint'] : Neo_Pulse_App_Site_Openrouter_Keys::mask( $api_key );

		$response = wp_remote_get(
			self::KEY_INFO_URL,
			array(
				'timeout' => 20,
				'headers' => array(
					'Authorization' => 'Bearer ' . $api_key,
					'Accept'        => 'application/json',
				),
			)
		);

		if ( is_wp_error( $response ) ) {
			return array_merge(
				$empty,
				array(
					'configured' => true,
					'keyHint'    => $key_hint,
					'error'      => 'OpenRouter spend request failed: ' . $response->get_error_message(),
				)
			);
		}

		$code = (int) wp_remote_retrieve_response_code( $response );
		$raw  = (string) wp_remote_retrieve_body( $response );
		$data = json_decode( $raw, true );
		if ( $code < 200 || $code >= 300 || ! is_array( $data ) ) {
			$msg = is_array( $data ) && isset( $data['error']['message'] )
				? (string) $data['error']['message']
				: ( 'OpenRouter spend request failed (HTTP ' . $code . ').' );
			return array_merge(
				$empty,
				array(
					'configured' => true,
					'keyHint'    => $key_hint,
					'error'      => $msg,
				)
			);
		}

		$row = isset( $data['data'] ) && is_array( $data['data'] ) ? $data['data'] : $data;

		return array(
			'configured'        => true,
			'keyHint'           => $key_hint,
			'usageDailyUsd'     => self::money( $row['usage_daily'] ?? null ),
			'usageWeeklyUsd'    => self::money( $row['usage_weekly'] ?? null ),
			'usageMonthlyUsd'   => self::money( $row['usage_monthly'] ?? null ),
			'usageLifetimeUsd' => self::money( $row['usage'] ?? null ),
			'limitUsd'          => self::money( $row['limit'] ?? null ),
			'limitRemainingUsd' => self::money( $row['limit_remaining'] ?? null ),
			'limitReset'        => isset( $row['limit_reset'] ) && is_string( $row['limit_reset'] )
				? trim( (string) $row['limit_reset'] )
				: null,
			'fetchedAt'         => $fetched,
		);
	}

	/**
	 * @param mixed $value
	 */
	private static function money( $value ): ?float {
		if ( $value === null || $value === '' ) {
			return null;
		}
		if ( ! is_numeric( $value ) ) {
			return null;
		}
		return (float) $value;
	}
}
