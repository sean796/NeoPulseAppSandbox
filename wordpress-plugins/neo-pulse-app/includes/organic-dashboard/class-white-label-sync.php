<?php
/**
 * White Label warehouse sync: one site + one source + one date window per call.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_White_Label_Sync {

	public const GA4_MONTHS       = 24;
	public const GSC_MONTHS       = 16;
	public const PW_CHUNK_DAYS    = 90;
	public const DAILY_TRAIL_DAYS = 4;

	private const GSC_QUERY_CHUNK_DAYS = 7;
	private const GSC_ROW_CAP          = 25000;
	private const MAX_WINDOW_DAYS      = 400;
	private const SNAPSHOT_DAYS        = 30;

	/** @var list<string> */
	public const SOURCES = array( 'ga4', 'gsc', 'gsc_queries', 'ndus', 'promptwatch', 'promptwatch_snapshot' );

	/**
	 * @return array<string,mixed> {ok,status,rows,window,message,...}; client errors carry statusCode.
	 */
	public static function sync_site( string $site_id, string $mode, ?string $source = null, ?string $chunk_start = null, ?string $chunk_end = null ): array {
		if ( ! in_array( $mode, array( 'daily', 'backfill' ), true ) ) {
			return self::fail( 'mode must be daily or backfill.', 400 );
		}
		if ( $source === null || ! in_array( $source, self::SOURCES, true ) ) {
			return self::fail( 'source must be one of: ' . implode( ', ', self::SOURCES ), 400 );
		}
		$site = Neo_Pulse_App_Organic_Dashboard_White_Label::find_site_for_read_api( null, $site_id, null );
		if ( ! is_array( $site ) ) {
			return self::fail( 'Site not found in Integrations.', 404 );
		}

		$yesterday = gmdate( 'Y-m-d', time() - DAY_IN_SECONDS );
		if ( $source === 'promptwatch_snapshot' ) {
			$end   = $yesterday;
			$start = gmdate( 'Y-m-d', strtotime( $end . ' UTC' ) - ( ( self::SNAPSHOT_DAYS - 1 ) * DAY_IN_SECONDS ) );
		} elseif ( $mode === 'daily' ) {
			$end   = $yesterday;
			$start = gmdate( 'Y-m-d', strtotime( $end . ' UTC' ) - ( ( self::DAILY_TRAIL_DAYS - 1 ) * DAY_IN_SECONDS ) );
		} else {
			$start = trim( (string) $chunk_start );
			$end   = trim( (string) $chunk_end );
			if ( $start === '' && $end === '' ) {
				return self::suggest_next_chunk( $site_id, $source, $yesterday );
			}
			$bad = self::validate_window( $start, $end, $yesterday );
			if ( $bad !== '' ) {
				return self::fail( $bad, 400 );
			}
		}

		$dates   = array( 'startDate' => $start, 'endDate' => $end );
		$context = Neo_Pulse_App_Organic_Dashboard_White_Label::build_context_for_site( $site, $dates );
		try {
			switch ( $source ) {
				case 'ga4':
					$res = self::sync_ga4( $site_id, $context, $start, $end );
					break;
				case 'gsc':
					$res = self::sync_gsc( $site_id, $context, $start, $end );
					break;
				case 'gsc_queries':
					$res = self::sync_gsc_queries( $site_id, $context, $start, $end );
					break;
				case 'ndus':
					$res = self::sync_ndus( $site_id, $context, $start, $end );
					break;
				case 'promptwatch':
					$res = self::sync_promptwatch( $site_id, $context, $start, $end );
					break;
				default:
					$res = self::sync_promptwatch_snapshot( $site_id, $context );
			}
		} catch ( Throwable $e ) {
			$res = array( 'status' => 'error', 'rows' => 0, 'message' => $e->getMessage() );
		}

		$ok      = $res['status'] === 'ok';
		// Advance backfill windows for empty/skipped (no data to store) so suggest moves past the horizon.
		$covered = $ok
			|| ( $mode === 'backfill' && in_array( (string) $res['status'], array( 'empty', 'skipped' ), true ) );
		$log_min    = $covered && $source !== 'promptwatch_snapshot' ? $start : null;
		$log_max    = $ok && $source !== 'promptwatch_snapshot' ? $end : null;
		$synced_end = ( $ok || ( $mode === 'backfill' && (string) $res['status'] === 'skipped' ) ) ? $end : null;
		Neo_Pulse_App_White_Label_Store::set_sync_log( $site_id, $source, $res['status'], (string) ( $res['message'] ?? '' ), $synced_end, $log_min, $log_max );

		return array_merge(
			array(
				'ok'     => $res['status'] !== 'error',
				'window' => array( 'startDate' => $start, 'endDate' => $end ),
			),
			$res,
			$res['status'] === 'error' ? array( 'statusCode' => 502 ) : array()
		);
	}

	/** @return array<string,mixed> */
	private static function sync_ga4( string $site_id, array $context, string $start, string $end ): array {
		$property_id = (string) ( $context['ga4_property_id'] ?? '' );
		if ( $property_id === '' ) {
			return self::result( 'skipped', 0, 'Site has no GA4 property ID.' );
		}
		$result = Neo_Pulse_App_Ga_Api::report_data(
			array(
				'propertyId'                              => $property_id,
				'startDate'                               => $start,
				'endDate'                                 => $end,
				'includeCompare'                          => false,
				'organicDashboardFastPath'                => true,
				'includeOrganicTrafficAcquisitionDaily'   => true,
				'includeOrganicTrafficAcquisitionMonthly' => false,
			)
		);
		$body = is_array( $result['body'] ?? null ) ? $result['body'] : array();
		if ( 200 !== (int) ( $result['statusCode'] ?? 500 ) || empty( $body['success'] ) ) {
			return self::result( 'error', 0, (string) ( $body['error'] ?? 'GA4 organic traffic fetch failed.' ) );
		}
		$days = is_array( $body['organicTrafficAcquisitionDaily'] ?? null ) ? $body['organicTrafficAcquisitionDaily'] : array();
		if ( empty( $days ) ) {
			return self::result( 'empty', 0, 'GA4 returned no daily organic rows for this window.' );
		}
		return self::result( 'ok', Neo_Pulse_App_White_Label_Store::upsert_ga4_days( $site_id, $property_id, $days ) );
	}

	/** @return array<string,mixed> */
	private static function sync_gsc( string $site_id, array $context, string $start, string $end ): array {
		$property = self::gsc_property( $context, $start, $end );
		if ( $property === '' ) {
			return self::result( 'error', 0, 'Search Console property not found or not accessible.' );
		}
		$days = Neo_Pulse_App_Gsc_Performance::timeseries_for_range( $property, $start, $end );
		if ( empty( $days ) ) {
			return self::result( 'empty', 0, 'Search Console returned no daily rows (no data or API error).' );
		}
		return self::result( 'ok', Neo_Pulse_App_White_Label_Store::upsert_gsc_days( $site_id, $property, $days ) );
	}

	/** @return array<string,mixed> */
	private static function sync_gsc_queries( string $site_id, array $context, string $start, string $end ): array {
		$property = self::gsc_property( $context, $start, $end );
		if ( $property === '' ) {
			return self::result( 'error', 0, 'Search Console property not found or not accessible.' );
		}
		$rows = Neo_Pulse_App_Gsc_Performance::query_daily_for_range( $property, $start, $end );
		if ( empty( $rows ) ) {
			return self::result( 'empty', 0, 'Search Console returned no query rows (no data or API error).' );
		}
		$res = self::result( 'ok', Neo_Pulse_App_White_Label_Store::upsert_gsc_query_days( $site_id, $rows ) );
		if ( count( $rows ) >= self::GSC_ROW_CAP ) {
			$res['truncated'] = true;
			$res['message']   = 'Hit the ' . self::GSC_ROW_CAP . ' row cap; use a shorter chunk to capture every query.';
		}
		return $res;
	}

	/** @return array<string,mixed> */
	private static function sync_ndus( string $site_id, array $context, string $start, string $end ): array {
		$context['include_daily'] = true;
		$res                      = Neo_Pulse_App_Organic_Dashboard_Ndus_Leads::resolve( $context );
		$payload                  = is_array( $res['payload'] ?? null ) ? $res['payload'] : array();
		if ( ( $res['status'] ?? '' ) !== 'ok' ) {
			$status = ( $res['status'] ?? '' ) === 'error' ? 'error' : 'skipped';
			return self::result( $status, 0, (string) ( $payload['error'] ?? $payload['reason'] ?? 'NDUS leads unavailable.' ) );
		}
		$days = is_array( $payload['daily'] ?? null ) ? $payload['daily'] : array();
		if ( empty( $days ) ) {
			return self::result( 'empty', 0, 'NDUS returned no daily rows (zero leads, or the hub lacks includeDaily).' );
		}
		$labels = is_array( $payload['labels'] ?? null ) ? $payload['labels'] : array();
		return self::result( 'ok', Neo_Pulse_App_White_Label_Store::upsert_ndus_days( $site_id, $days, $labels ) );
	}

	/** @return array<string,mixed> */
	private static function sync_promptwatch( string $site_id, array $context, string $start, string $end ): array {
		$res     = Neo_Pulse_App_Organic_Dashboard_Promptwatch_Weekly::resolve( $context );
		$payload = is_array( $res['payload'] ?? null ) ? $res['payload'] : array();
		if ( ( $res['status'] ?? '' ) !== 'ok' || empty( $payload['success'] ) ) {
			$status = ( $res['status'] ?? '' ) === 'error' ? 'error' : 'skipped';
			return self::result( $status, 0, (string) ( $payload['error'] ?? $payload['reason'] ?? 'PromptWatch unavailable.' ) );
		}

		$days = array();
		foreach ( (array) ( $payload['visibilitySeries'] ?? array() ) as $p ) {
			$days[ $p['date'] ]['visibility'] = $p['value'];
		}
		foreach ( (array) ( $payload['sentimentSeries'] ?? array() ) as $p ) {
			$days[ $p['date'] ]['sentiment'] = $p['value'];
		}
		foreach ( (array) ( $payload['brandSeries'] ?? array() ) as $p ) {
			$days[ $p['date'] ]['brands'] = $p['brands'];
		}

		$missing = array();
		$typed   = self::typed_sentiment( $context, $start, $end );
		foreach ( $typed as $col => $points ) {
			if ( $points === null ) {
				$missing[] = $col;
				continue;
			}
			foreach ( $points as $date => $value ) {
				$days[ $date ][ $col ] = $value;
			}
		}

		$rows = array();
		foreach ( $days as $date => $d ) {
			if ( $date >= $start && $date <= $end ) {
				$rows[] = array_merge( array( 'date' => $date ), $d );
			}
		}
		if ( empty( $rows ) ) {
			return self::result( 'empty', 0, 'PromptWatch returned no daily series for this window.' );
		}
		$count = Neo_Pulse_App_White_Label_Store::upsert_pw_days( $site_id, (string) ( $payload['projectId'] ?? '' ), (string) ( $payload['projectName'] ?? '' ), $rows );
		return self::result( 'ok', $count, empty( $missing ) ? '' : 'Typed sentiment unavailable: ' . implode( ', ', $missing ) );
	}

	/** @return array<string,mixed> */
	private static function sync_promptwatch_snapshot( string $site_id, array $context ): array {
		$res     = Neo_Pulse_App_Organic_Dashboard_Promptwatch_Weekly::resolve( $context );
		$payload = is_array( $res['payload'] ?? null ) ? $res['payload'] : array();
		if ( ( $res['status'] ?? '' ) !== 'ok' || empty( $payload['success'] ) ) {
			$status = ( $res['status'] ?? '' ) === 'error' ? 'error' : 'skipped';
			return self::result( $status, 0, (string) ( $payload['error'] ?? $payload['reason'] ?? 'PromptWatch unavailable.' ) );
		}
		$cited   = is_array( $payload['citedUrls'] ?? null ) ? $payload['citedUrls'] : array();
		$prompts = is_array( $payload['trackedPrompts'] ?? null ) ? $payload['trackedPrompts'] : array();
		$meta    = array();
		foreach ( (array) ( $payload['topBrands'] ?? array() ) as $b ) {
			$meta[ (string) $b['name'] ] = array(
				'domain'   => (string) ( $b['domain'] ?? '' ),
				'color'    => (string) ( $b['color'] ?? '' ),
				'relation' => (string) ( $b['relation'] ?? '' ),
				'isSelf'   => ! empty( $b['isSelf'] ),
			);
		}
		if ( empty( $cited ) && empty( $prompts ) && empty( $meta ) ) {
			return self::result( 'empty', 0, 'PromptWatch snapshot came back empty; existing snapshot kept.' );
		}
		Neo_Pulse_App_White_Label_Store::upsert_pw_snapshot( $site_id, (string) ( $payload['projectId'] ?? '' ), (string) ( $payload['projectName'] ?? '' ), $cited, $prompts, $meta );
		return self::result( 'ok', 1 );
	}

	/**
	 * Per prompt-type daily sentiment. A null entry means that call failed.
	 *
	 * @return array<string,array<string,float>|null> store column => date => value
	 */
	private static function typed_sentiment( array $context, string $start, string $end ): array {
		$resolved = Neo_Pulse_App_Organic_Dashboard_Promptwatch::resolve_project_and_key( $context );
		$types    = array(
			'sentiment_organic' => 'ORGANIC',
			'sentiment_comp'    => 'COMPETITOR_COMPARISON',
			'sentiment_brand'   => 'BRAND_SPECIFIC',
		);
		if ( empty( $resolved['ok'] ) ) {
			return array_fill_keys( array_keys( $types ), null );
		}
		$calls = array();
		foreach ( $types as $col => $type ) {
			$calls[ $col ] = array(
				'name'      => 'getSentimentTimeSeries',
				'arguments' => array(
					'projectId'   => (string) $resolved['projectId'],
					'startDate'   => $start,
					'endDate'     => $end,
					'range'       => 'day',
					'promptTypes' => array( $type ),
				),
			);
		}
		$mcp = Neo_Pulse_App_Organic_Dashboard_Promptwatch::mcp_tools_batch( (string) $resolved['apiKey'], $calls );
		$out = array();
		foreach ( array_keys( $types ) as $col ) {
			$raw = $mcp[ $col ] ?? null;
			if ( ! is_array( $raw ) ) {
				$out[ $col ] = null;
				continue;
			}
			$list = $raw['timeSeries'] ?? $raw['data'] ?? $raw;
			$pts  = array();
			foreach ( is_array( $list ) ? $list : array() as $p ) {
				if ( is_array( $p ) && isset( $p['date'] ) && isset( $p['value'] ) && is_numeric( $p['value'] ) ) {
					$pts[ substr( trim( (string) $p['date'] ), 0, 10 ) ] = round( (float) $p['value'], 1 );
				}
			}
			$out[ $col ] = $pts;
		}
		return $out;
	}

	private static function gsc_property( array $context, string $start, string $end ): string {
		$site_url = (string) ( $context['site_url'] ?? '' );
		if ( $site_url === '' ) {
			return '';
		}
		$resolved = Neo_Pulse_App_Gsc_Service_Account::resolve_or_fallback( $site_url, $start, $end );
		return (string) ( $resolved['property'] ?? '' );
	}

	/** @return array<string,mixed> */
	private static function suggest_next_chunk( string $site_id, string $source, string $yesterday ): array {
		if ( $source === 'promptwatch_snapshot' ) {
			return self::fail( 'promptwatch_snapshot has no backfill chunks; call it in daily mode.', 400 );
		}
		$months  = in_array( $source, array( 'gsc', 'gsc_queries' ), true ) ? self::GSC_MONTHS : self::GA4_MONTHS;
		$chunk   = $source === 'gsc_queries' ? self::GSC_QUERY_CHUNK_DAYS : self::PW_CHUNK_DAYS;
		$horizon = gmdate( 'Y-m-d', strtotime( '-' . $months . ' months', strtotime( $yesterday . ' UTC' ) ) );
		$log     = Neo_Pulse_App_White_Label_Store::get_sync_log( $site_id, $source );
		$earliest = is_array( $log ) ? (string) ( $log['earliest_date'] ?? '' ) : '';
		$end     = $earliest === '' ? $yesterday : gmdate( 'Y-m-d', strtotime( $earliest . ' UTC' ) - DAY_IN_SECONDS );
		$done    = $end < $horizon;
		$start   = max( $horizon, gmdate( 'Y-m-d', strtotime( $end . ' UTC' ) - ( ( $chunk - 1 ) * DAY_IN_SECONDS ) ) );
		return array(
			'ok'        => true,
			'status'    => 'suggest',
			'done'      => $done,
			'horizon'   => $horizon,
			'nextChunk' => $done ? null : array( 'startDate' => $start, 'endDate' => $end ),
		);
	}

	private static function validate_window( string $start, string $end, string $yesterday ): string {
		$fmt = '/^\d{4}-\d{2}-\d{2}$/';
		if ( ! preg_match( $fmt, $start ) || ! preg_match( $fmt, $end ) ) {
			return 'chunkStart and chunkEnd must be YYYY-MM-DD.';
		}
		if ( $start > $end || $end > $yesterday ) {
			return 'Window must satisfy start <= end <= yesterday (UTC).';
		}
		$span = (int) floor( ( strtotime( $end . ' UTC' ) - strtotime( $start . ' UTC' ) ) / DAY_IN_SECONDS ) + 1;
		return $span > self::MAX_WINDOW_DAYS ? 'Window is longer than ' . self::MAX_WINDOW_DAYS . ' days.' : '';
	}

	/** @return array{status:string,rows:int,message:string} */
	private static function result( string $status, int $rows, string $message = '' ): array {
		return array( 'status' => $status, 'rows' => $rows, 'message' => $message );
	}

	/** @return array<string,mixed> */
	private static function fail( string $message, int $code ): array {
		return array( 'ok' => false, 'status' => 'error', 'error' => $message, 'statusCode' => $code );
	}
}
