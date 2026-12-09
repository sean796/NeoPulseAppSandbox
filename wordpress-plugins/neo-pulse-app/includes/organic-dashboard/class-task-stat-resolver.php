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
	 * @param array<string,mixed> $body    resolve_client_payload output for the selected period.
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
		);
	}
}
