<?php
/**
 * Resolves a task's bound stat (trackedStat) against the report period currently being rendered.
 *
 * The binding stores source, target and metric. Those are matched against the same candidate
 * inventory the correlator used, so the current value comes from the repo data the report already loaded.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Task_Stat_Resolver {

	/**
	 * @param array<string,mixed> $tracked Stored trackedStat from the task payload.
	 * @param array<string,mixed> $body    resolve_client_payload output for the period.
	 * @return array<string,mixed>
	 */
	public static function resolve( array $tracked, array $body ): array {
		$period = $body['period'];
		$days   = Neo_Pulse_App_Task_Stat_Correlator::window_days( $period );

		$match = null;
		foreach ( Neo_Pulse_App_Task_Stat_Correlator::candidates( $body ) as $candidate ) {
			if ( $candidate['source'] === $tracked['source'] && $candidate['target'] === $tracked['target'] && $candidate['metric'] === $tracked['metric'] ) {
				$match = $candidate;
				break;
			}
		}

		$recorded_at = strtotime( (string) $tracked['baseline']['recordedAt'] );
		return array(
			'source'        => (string) $tracked['source'],
			'target'        => (string) $tracked['target'],
			'metric'        => (string) $tracked['metric'],
			'label'         => (string) $tracked['label'],
			'goalText'      => (string) $tracked['goalText'],
			'perDay'        => (bool) $tracked['perDay'],
			'lowerIsBetter' => (bool) $tracked['lowerIsBetter'],
			'baseline'      => $tracked['baseline'],
			'current'       => null === $match ? null : array(
				'value'   => Neo_Pulse_App_Task_Stat_Correlator::normalize( (float) $match['raw'], $match['perDay'], $days ),
				'raw'     => (float) $match['raw'],
				'details' => (string) $match['details'],
			),
			'inWindow'      => null !== $match,
			'window'        => array(
				'startDate' => (string) $period['startDate'],
				'endDate'   => (string) $period['endDate'],
				'days'      => $days,
			),
			'daysElapsed'   => false === $recorded_at ? 0 : max( 0, (int) floor( ( time() - $recorded_at ) / DAY_IN_SECONDS ) ),
			'sparkline'     => self::sparkline( $tracked, $body ),
			'pageMetrics'   => self::page_metrics( $tracked, $body ),
		);
	}

	/**
	 * Search metrics for the bound page (gsc_page targets only). inSearch=false means the page has no GSC rows in the window.
	 *
	 * @param array<string,mixed> $tracked
	 * @param array<string,mixed> $body
	 * @return array{clicks:int,impressions:int,avgPosition:?float,ctr:float,inSearch:bool}|null
	 */
	private static function page_metrics( array $tracked, array $body ): ?array {
		if ( (string) $tracked['source'] !== 'gsc_page' ) {
			return null;
		}
		foreach ( is_array( $body['gsc']['topPages'] ?? null ) ? $body['gsc']['topPages'] : array() as $row ) {
			if ( is_array( $row ) && (string) ( $row['page'] ?? '' ) === (string) $tracked['target'] ) {
				return array(
					'clicks'      => (int) $row['clicks'],
					'impressions' => (int) $row['impressions'],
					'avgPosition' => round( (float) $row['position'], 1 ),
					'ctr'         => (float) $row['ctr'],
					'inSearch'    => true,
				);
			}
		}
		return array( 'clicks' => 0, 'impressions' => 0, 'avgPosition' => null, 'ctr' => 0.0, 'inSearch' => false );
	}

	/**
	 * Up to 14 recent trend points for the tile graphic.
	 *
	 * @param array<string,mixed> $tracked
	 * @param array<string,mixed> $body
	 * @return list<float>
	 */
	private static function sparkline( array $tracked, array $body ): array {
		$source = (string) ( $tracked['source'] ?? '' );
		$metric = (string) ( $tracked['metric'] ?? '' );
		$points = array();

		if ( in_array( $source, array( 'gsc_page', 'gsc_query', 'gsc_site' ), true ) ) {
			$rows = is_array( $body['gsc']['timeseries'] ?? null ) ? $body['gsc']['timeseries'] : array();
			$key  = $metric === 'position' ? 'avgPosition' : 'clicks';
			foreach ( $rows as $r ) {
				if ( is_array( $r ) && isset( $r[ $key ] ) && is_numeric( $r[ $key ] ) ) {
					$points[] = round( (float) $r[ $key ], 2 );
				}
			}
		} elseif ( $source === 'ga4_site' ) {
			$rows = is_array( $body['ga4']['daily'] ?? null ) ? $body['ga4']['daily'] : array();
			foreach ( $rows as $r ) {
				if ( is_array( $r ) && isset( $r['sessions'] ) && is_numeric( $r['sessions'] ) ) {
					$points[] = round( (float) $r['sessions'], 2 );
				}
			}
		} elseif ( $source === 'promptwatch_site' ) {
			$rows = is_array( $body['promptwatch']['visibilitySeries'] ?? null ) ? $body['promptwatch']['visibilitySeries'] : array();
			foreach ( $rows as $r ) {
				if ( is_array( $r ) && isset( $r['value'] ) && is_numeric( $r['value'] ) ) {
					$points[] = round( (float) $r['value'], 2 );
				}
			}
		}

		return array_slice( $points, -14 );
	}
}
