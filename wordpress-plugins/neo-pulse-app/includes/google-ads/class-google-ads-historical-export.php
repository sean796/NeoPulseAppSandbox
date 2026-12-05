<?php
/**
 * Full-history Google Ads export (daily account + monthly rollups), year-chunked GAQL.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Google_Ads_Historical_Export {

	const DEFAULT_START = '2010-01-01';

	/**
	 * @param array<string,mixed> $body customerId, optional startDate, endDate
	 * @return array<string,mixed>
	 */
	public static function fetch_historical_export( array $body ): array {
		$customer_id = self::resolve_customer_id_from_body( $body );
		if ( strlen( $customer_id ) !== 10 ) {
			return self::err( 400, 'Missing Google Ads customer ID.' );
		}

		$end = Neo_Pulse_App_Google_Ads_Credentials::validate_ymd( (string) ( $body['endDate'] ?? '' ) );
		if ( $end === '' ) {
			$end = gmdate( 'Y-m-d' );
		}
		$start = Neo_Pulse_App_Google_Ads_Credentials::validate_ymd( (string) ( $body['startDate'] ?? '' ) );
		if ( $start === '' ) {
			$start = self::DEFAULT_START;
		}
		if ( $start > $end ) {
			return self::err( 400, 'startDate must be on or before endDate.' );
		}

		$currency = self::fetch_customer_currency_code( $customer_id );

		$account_daily = self::fetch_account_daily( $customer_id, $start, $end );
		if ( isset( $account_daily['error'] ) ) {
			return self::err( (int) ( $account_daily['statusCode'] ?? 502 ), (string) $account_daily['error'] );
		}

		$account_monthly = self::fetch_account_monthly( $customer_id, $start, $end );
		if ( isset( $account_monthly['error'] ) ) {
			return self::err( (int) ( $account_monthly['statusCode'] ?? 502 ), (string) $account_monthly['error'] );
		}

		$campaign_monthly = self::fetch_campaign_monthly( $customer_id, $start, $end );
		if ( isset( $campaign_monthly['error'] ) ) {
			return self::err( (int) ( $campaign_monthly['statusCode'] ?? 502 ), (string) $campaign_monthly['error'] );
		}

		$keyword_monthly = self::fetch_keyword_monthly( $customer_id, $start, $end );
		if ( isset( $keyword_monthly['error'] ) ) {
			return self::err( (int) ( $keyword_monthly['statusCode'] ?? 502 ), (string) $keyword_monthly['error'] );
		}

		$search_term_monthly = self::fetch_search_term_monthly( $customer_id, $start, $end );
		if ( isset( $search_term_monthly['error'] ) ) {
			return self::err( (int) ( $search_term_monthly['statusCode'] ?? 502 ), (string) $search_term_monthly['error'] );
		}

		return array(
			'success'           => true,
			'customerId'        => $customer_id,
			'currencyCode'      => $currency,
			'startDate'         => $start,
			'endDate'           => $end,
			'accountDaily'      => $account_daily['rows'],
			'accountMonthly'    => $account_monthly['rows'],
			'campaignMonthly'   => $campaign_monthly['rows'],
			'keywordMonthly'    => $keyword_monthly['rows'],
			'searchTermMonthly' => $search_term_monthly['rows'],
		);
	}

	/**
	 * @return array{rows:array<int,array<string,mixed>>}|array{error:string,statusCode?:int}
	 */
	private static function fetch_account_daily( string $customer_id, string $start, string $end ): array {
		$rows = array();
		foreach ( self::year_chunks( $start, $end ) as $chunk ) {
			$q      = 'SELECT segments.date, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions, metrics.conversions_value FROM customer WHERE segments.date BETWEEN \'' . $chunk['start'] . '\' AND \'' . $chunk['end'] . '\' ORDER BY segments.date ASC';
			$result = Neo_Pulse_App_Google_Ads_Api::search( $customer_id, $q );
			if ( empty( $result['ok'] ) ) {
				return array(
					'error'      => (string) ( $result['error'] ?? 'Account daily fetch failed.' ),
					'statusCode' => (int) ( $result['statusCode'] ?? 502 ),
				);
			}
			foreach ( isset( $result['results'] ) && is_array( $result['results'] ) ? $result['results'] : array() as $row ) {
				if ( ! is_array( $row ) ) {
					continue;
				}
				$segments = isset( $row['segments'] ) && is_array( $row['segments'] ) ? $row['segments'] : array();
				$date     = (string) ( $segments['date'] ?? '' );
				if ( $date === '' ) {
					continue;
				}
				$rows[] = array_merge( array( 'date' => $date ), Neo_Pulse_App_Google_Ads_Reporting_Bundle::metrics_of( $row ) );
			}
		}
		return array( 'rows' => $rows );
	}

	/**
	 * @return array{rows:array<int,array<string,mixed>>}|array{error:string,statusCode?:int}
	 */
	private static function fetch_account_monthly( string $customer_id, string $start, string $end ): array {
		return self::fetch_monthly_rows(
			$customer_id,
			$start,
			$end,
			'SELECT segments.month, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions, metrics.conversions_value FROM customer WHERE segments.date BETWEEN \'%s\' AND \'%s\' ORDER BY segments.month ASC',
			static function ( array $row ): ?array {
				$segments = isset( $row['segments'] ) && is_array( $row['segments'] ) ? $row['segments'] : array();
				$month    = self::normalize_month( (string) ( $segments['month'] ?? '' ) );
				if ( $month === '' ) {
					return null;
				}
				return array_merge( array( 'month' => $month ), Neo_Pulse_App_Google_Ads_Reporting_Bundle::metrics_of( $row ) );
			}
		);
	}

	/**
	 * @return array{rows:array<int,array<string,mixed>>}|array{error:string,statusCode?:int}
	 */
	private static function fetch_campaign_monthly( string $customer_id, string $start, string $end ): array {
		return self::fetch_monthly_rows(
			$customer_id,
			$start,
			$end,
			'SELECT campaign.id, campaign.name, campaign.status, segments.month, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions, metrics.conversions_value FROM campaign WHERE segments.date BETWEEN \'%s\' AND \'%s\' AND campaign.status != \'REMOVED\' ORDER BY segments.month ASC',
			static function ( array $row ): ?array {
				$segments = isset( $row['segments'] ) && is_array( $row['segments'] ) ? $row['segments'] : array();
				$month    = self::normalize_month( (string) ( $segments['month'] ?? '' ) );
				if ( $month === '' ) {
					return null;
				}
				$campaign = isset( $row['campaign'] ) && is_array( $row['campaign'] ) ? $row['campaign'] : array();
				return array_merge(
					Neo_Pulse_App_Google_Ads_Reporting_Bundle::metrics_of( $row ),
					array(
						'month'  => $month,
						'id'     => (string) ( $campaign['id'] ?? '' ),
						'name'   => (string) ( $campaign['name'] ?? '' ),
						'status' => (string) ( $campaign['status'] ?? '' ),
					)
				);
			}
		);
	}

	/**
	 * @return array{rows:array<int,array<string,mixed>>}|array{error:string,statusCode?:int}
	 */
	private static function fetch_keyword_monthly( string $customer_id, string $start, string $end ): array {
		return self::fetch_monthly_rows(
			$customer_id,
			$start,
			$end,
			'SELECT ad_group_criterion.keyword.text, ad_group_criterion.keyword.match_type, campaign.name, ad_group.name, segments.month, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions, metrics.conversions_value FROM keyword_view WHERE segments.date BETWEEN \'%s\' AND \'%s\' AND campaign.status != \'REMOVED\' ORDER BY segments.month ASC',
			static function ( array $row ): ?array {
				$segments = isset( $row['segments'] ) && is_array( $row['segments'] ) ? $row['segments'] : array();
				$month    = self::normalize_month( (string) ( $segments['month'] ?? '' ) );
				if ( $month === '' ) {
					return null;
				}
				$criterion = isset( $row['adGroupCriterion'] ) && is_array( $row['adGroupCriterion'] ) ? $row['adGroupCriterion'] : array();
				$keyword   = isset( $criterion['keyword'] ) && is_array( $criterion['keyword'] ) ? $criterion['keyword'] : array();
				$campaign  = isset( $row['campaign'] ) && is_array( $row['campaign'] ) ? $row['campaign'] : array();
				$ad_group  = isset( $row['adGroup'] ) && is_array( $row['adGroup'] ) ? $row['adGroup'] : array();
				return array_merge(
					Neo_Pulse_App_Google_Ads_Reporting_Bundle::metrics_of( $row ),
					array(
						'month'        => $month,
						'text'         => (string) ( $keyword['text'] ?? '' ),
						'matchType'    => (string) ( $keyword['matchType'] ?? '' ),
						'campaignName' => (string) ( $campaign['name'] ?? '' ),
						'adGroupName'  => (string) ( $ad_group['name'] ?? '' ),
					)
				);
			}
		);
	}

	/**
	 * @return array{rows:array<int,array<string,mixed>>}|array{error:string,statusCode?:int}
	 */
	private static function fetch_search_term_monthly( string $customer_id, string $start, string $end ): array {
		return self::fetch_monthly_rows(
			$customer_id,
			$start,
			$end,
			'SELECT search_term_view.search_term, campaign.name, segments.month, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions, metrics.conversions_value FROM search_term_view WHERE segments.date BETWEEN \'%s\' AND \'%s\' ORDER BY segments.month ASC',
			static function ( array $row ): ?array {
				$segments = isset( $row['segments'] ) && is_array( $row['segments'] ) ? $row['segments'] : array();
				$month    = self::normalize_month( (string) ( $segments['month'] ?? '' ) );
				if ( $month === '' ) {
					return null;
				}
				$view     = isset( $row['searchTermView'] ) && is_array( $row['searchTermView'] ) ? $row['searchTermView'] : array();
				$campaign = isset( $row['campaign'] ) && is_array( $row['campaign'] ) ? $row['campaign'] : array();
				return array_merge(
					Neo_Pulse_App_Google_Ads_Reporting_Bundle::metrics_of( $row ),
					array(
						'month'        => $month,
						'searchTerm'   => (string) ( $view['searchTerm'] ?? '' ),
						'campaignName' => (string) ( $campaign['name'] ?? '' ),
					)
				);
			}
		);
	}

	/**
	 * @param callable(array<string,mixed>):(?array<string,mixed>) $map_row
	 * @return array{rows:array<int,array<string,mixed>>}|array{error:string,statusCode?:int}
	 */
	private static function fetch_monthly_rows( string $customer_id, string $start, string $end, string $query_tpl, callable $map_row ): array {
		$rows = array();
		foreach ( self::year_chunks( $start, $end ) as $chunk ) {
			$q      = sprintf( $query_tpl, $chunk['start'], $chunk['end'] );
			$result = Neo_Pulse_App_Google_Ads_Api::search( $customer_id, $q );
			if ( empty( $result['ok'] ) ) {
				return array(
					'error'      => (string) ( $result['error'] ?? 'Monthly fetch failed.' ),
					'statusCode' => (int) ( $result['statusCode'] ?? 502 ),
				);
			}
			foreach ( isset( $result['results'] ) && is_array( $result['results'] ) ? $result['results'] : array() as $row ) {
				if ( ! is_array( $row ) ) {
					continue;
				}
				$mapped = $map_row( $row );
				if ( is_array( $mapped ) ) {
					$rows[] = $mapped;
				}
			}
		}
		return array( 'rows' => $rows );
	}

	/**
	 * @return array<int,array{start:string,end:string}>
	 */
	private static function year_chunks( string $start, string $end ): array {
		$start_year = (int) substr( $start, 0, 4 );
		$end_year   = (int) substr( $end, 0, 4 );
		$chunks     = array();
		for ( $y = $start_year; $y <= $end_year; $y++ ) {
			$chunk_start = $y === $start_year ? $start : sprintf( '%04d-01-01', $y );
			$chunk_end   = $y === $end_year ? $end : sprintf( '%04d-12-31', $y );
			$chunks[]    = array(
				'start' => $chunk_start,
				'end'   => $chunk_end,
			);
		}
		return $chunks;
	}

	private static function normalize_month( string $raw ): string {
		$raw = trim( $raw );
		if ( preg_match( '/^(\d{4})-(\d{2})/', $raw, $m ) ) {
			return $m[1] . '-' . $m[2];
		}
		return '';
	}

	private static function fetch_customer_currency_code( string $customer_id ): string {
		$q = 'SELECT customer.currency_code FROM customer LIMIT 1';
		$r = Neo_Pulse_App_Google_Ads_Api::search( $customer_id, $q );
		if ( empty( $r['ok'] ) || empty( $r['results'][0] ) ) {
			return 'USD';
		}
		$row      = $r['results'][0];
		$customer = isset( $row['customer'] ) && is_array( $row['customer'] ) ? $row['customer'] : array();
		$code     = strtoupper( trim( (string) ( $customer['currencyCode'] ?? '' ) ) );
		return $code !== '' ? $code : 'USD';
	}

	/**
	 * @param array<string,mixed> $body
	 */
	private static function resolve_customer_id_from_body( array $body ): string {
		$customer_id = Neo_Pulse_App_Google_Ads_Credentials::normalize_customer_id( (string) ( $body['customerId'] ?? '' ) );
		if ( strlen( $customer_id ) === 10 ) {
			return $customer_id;
		}
		return Neo_Pulse_App_Google_Ads_Credentials::normalize_customer_id( (string) ( $body['googleAdsCustomerId'] ?? '' ) );
	}

	/**
	 * @return array<string,mixed>
	 */
	private static function err( int $status, string $message ): array {
		return array(
			'success'    => false,
			'statusCode' => $status,
			'error'      => $message,
		);
	}
}