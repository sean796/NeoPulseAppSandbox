<?php
/**
 * Internal per-site AI strategy reward ledger.
 *
 * Auto-scores completed tasks whose tracked SEO stat has matured (14+ days) and moved off baseline,
 * classifies the task's strategy type via OpenRouter, and aggregates proven winners/underperformers
 * per site so Reporting AI prompts can prioritize what actually works for each client.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Strategy_Reward_Store {

	const OPTION_KEY            = 'neo_pulse_strategy_rewards_v1';
	const CHAT_URL              = 'https://openrouter.ai/api/v1/chat/completions';
	const MODEL                 = 'google/gemini-2.5-flash-lite';
	const MIN_DAYS_ELAPSED      = 14;
	const RE_EVAL_INTERVAL_DAYS = 7;

	const STRATEGY_TYPES = array(
		'content_creation',
		'page_refresh',
		'internal_linking',
		'comparison_guide',
		'technical_seo',
		'local_seo',
		'conversion_cro',
	);

	/**
	 * Auto-score a resolved task stat if it is completed, matured (14+ days), and moved off baseline.
	 *
	 * @param string              $site_id
	 * @param array<string,mixed> $task
	 * @param array<string,mixed> $stat
	 * @return array<string,mixed>|null
	 */
	public static function maybe_record( string $site_id, array $task, array $stat ): ?array {
		if ( $site_id === '' || (string) ( $task['status'] ?? '' ) !== 'done' ) {
			return null;
		}
		$days_elapsed = (int) ( $stat['daysElapsed'] ?? 0 );
		if ( $days_elapsed < self::MIN_DAYS_ELAPSED || empty( $stat['inWindow'] ) || ! is_array( $stat['current'] ?? null ) ) {
			return null;
		}

		$baseline        = (float) ( $stat['baseline']['value'] ?? 0 );
		$current         = (float) ( $stat['current']['value'] ?? 0 );
		$lower_is_better = ! empty( $stat['lowerIsBetter'] );
		$delta           = $current - $baseline;
		$threshold       = max( abs( $baseline ) * 0.005, 0.0001 );
		if ( abs( $delta ) <= $threshold ) {
			return null;
		}

		$improved  = ( $delta > 0 ) !== $lower_is_better;
		$reward    = $improved ? 1 : -1;
		$delta_pct = abs( $baseline ) > 0.0001
			? round( ( $delta / abs( $baseline ) ) * 100, 1 )
			: ( $delta > 0 ? 100.0 : -100.0 );

		$task_id = (string) ( $task['id'] ?? '' );
		if ( $task_id === '' ) {
			return null;
		}

		$ledger   = self::load_ledger();
		$existing = is_array( $ledger[ $site_id ][ $task_id ] ?? null ) ? $ledger[ $site_id ][ $task_id ] : null;
		if ( null !== $existing && ( $days_elapsed - (int) ( $existing['daysElapsed'] ?? 0 ) ) < self::RE_EVAL_INTERVAL_DAYS ) {
			return $existing;
		}

		$strategy_type = is_string( $existing['strategyType'] ?? null ) ? $existing['strategyType'] : '';
		$verdict       = is_string( $existing['verdict'] ?? null ) ? $existing['verdict'] : '';
		if ( $strategy_type === '' || ! in_array( $strategy_type, self::STRATEGY_TYPES, true ) ) {
			$classified = self::classify_strategy( $task, $stat, $reward, $delta_pct );
			if ( null === $classified ) {
				return null;
			}
			$strategy_type = $classified['strategyType'];
			$verdict       = $classified['verdict'];
		}

		$entry = array(
			'taskId'       => (int) $task_id,
			'siteId'       => $site_id,
			'title'        => (string) ( $task['title'] ?? '' ),
			'strategyType' => $strategy_type,
			'source'       => (string) ( $stat['source'] ?? '' ),
			'metric'       => (string) ( $stat['metric'] ?? '' ),
			'target'       => (string) ( $stat['target'] ?? '' ),
			'baseline'     => round( $baseline, 4 ),
			'current'      => round( $current, 4 ),
			'deltaPct'     => $delta_pct,
			'reward'       => $reward,
			'verdict'      => $verdict,
			'daysElapsed'  => $days_elapsed,
			'evaluatedAt'  => gmdate( 'c' ),
		);

		if ( ! isset( $ledger[ $site_id ] ) || ! is_array( $ledger[ $site_id ] ) ) {
			$ledger[ $site_id ] = array();
		}
		$ledger[ $site_id ][ $task_id ] = $entry;
		update_option( self::OPTION_KEY, $ledger, false );
		return $entry;
	}

	/**
	 * Aggregated strategy scoreboard for one site.
	 *
	 * @param string $site_id
	 * @return array<string,mixed>
	 */
	public static function summary_for_site( string $site_id ): array {
		$ledger  = self::load_ledger();
		$entries = is_array( $ledger[ $site_id ] ?? null ) ? array_values( $ledger[ $site_id ] ) : array();
		$by_type = array();

		foreach ( $entries as $e ) {
			if ( ! is_array( $e ) ) {
				continue;
			}
			$type = (string) ( $e['strategyType'] ?? '' );
			if ( $type === '' ) {
				continue;
			}
			if ( ! isset( $by_type[ $type ] ) ) {
				$by_type[ $type ] = array(
					'strategyType' => $type,
					'netReward'    => 0,
					'wins'         => 0,
					'losses'       => 0,
					'deltaSum'     => 0.0,
					'count'        => 0,
					'examples'     => array(),
				);
			}
			$r = (int) ( $e['reward'] ?? 0 );
			$by_type[ $type ]['netReward'] += $r;
			if ( $r > 0 ) {
				$by_type[ $type ]['wins']++;
			} elseif ( $r < 0 ) {
				$by_type[ $type ]['losses']++;
			}
			$by_type[ $type ]['deltaSum'] += (float) ( $e['deltaPct'] ?? 0 );
			$by_type[ $type ]['count']++;
			if ( count( $by_type[ $type ]['examples'] ) < 3 && ! empty( $e['verdict'] ) ) {
				$by_type[ $type ]['examples'][] = (string) $e['verdict'];
			}
		}

		$strategies = array();
		foreach ( $by_type as $row ) {
			$strategies[] = array(
				'strategyType' => $row['strategyType'],
				'netReward'    => $row['netReward'],
				'wins'         => $row['wins'],
				'losses'       => $row['losses'],
				'avgDeltaPct'  => $row['count'] > 0 ? round( $row['deltaSum'] / $row['count'], 1 ) : 0.0,
				'examples'     => $row['examples'],
			);
		}
		usort( $strategies, static fn( $a, $b ) => $b['netReward'] <=> $a['netReward'] );

		return array(
			'siteId'        => $site_id,
			'totalScored'   => count( $entries ),
			'strategies'    => $strategies,
			'recentEntries' => array_slice( $entries, -10 ),
		);
	}

	/**
	 * Aggregated strategy scoreboards for all sites with scored tasks.
	 *
	 * @return array<string,array<string,mixed>>
	 */
	public static function summary_all(): array {
		$ledger = self::load_ledger();
		$out    = array();
		foreach ( array_keys( $ledger ) as $site_id ) {
			$summary = self::summary_for_site( (string) $site_id );
			if ( (int) ( $summary['totalScored'] ?? 0 ) > 0 ) {
				$out[ (string) $site_id ] = $summary;
			}
		}
		return $out;
	}

	/** @return array<string,array<string,array<string,mixed>>> */
	private static function load_ledger(): array {
		$raw = get_option( self::OPTION_KEY, array() );
		return is_array( $raw ) ? $raw : array();
	}

	/**
	 * Classify a matured task into a canonical strategyType + one-line verdict via OpenRouter.
	 *
	 * @param array<string,mixed> $task
	 * @param array<string,mixed> $stat
	 * @return array{strategyType:string,verdict:string}|null
	 */
	private static function classify_strategy( array $task, array $stat, int $reward, float $delta_pct ): ?array {
		$key = trim( Neo_Pulse_App_Secrets::openrouter_api_key() );
		if ( $key === '' ) {
			return null;
		}

		$outcome = $reward > 0 ? 'IMPROVED' : 'REGRESSED';
		$user    = 'Task title: ' . (string) ( $task['title'] ?? '' ) . "\n"
			. 'Goal: ' . (string) ( $stat['goalText'] ?? '' ) . "\n"
			. 'Metric: ' . (string) ( $stat['source'] ?? '' ) . ' / ' . (string) ( $stat['metric'] ?? '' ) . ' (' . (string) ( $stat['target'] ?? '' ) . ")\n"
			. 'Outcome: ' . $outcome . ' (' . ( $delta_pct >= 0 ? '+' : '' ) . $delta_pct . '%)';

		$schema = array(
			'name'   => 'strategy_reward_classification',
			'strict' => true,
			'schema' => array(
				'type'                 => 'object',
				'additionalProperties' => false,
				'required'             => array( 'strategyType', 'verdict' ),
				'properties'           => array(
					'strategyType' => array( 'type' => 'string', 'enum' => self::STRATEGY_TYPES ),
					'verdict'      => array( 'type' => 'string' ),
				),
			),
		);

		$response = wp_remote_post(
			self::CHAT_URL,
			array(
				'timeout' => 25,
				'headers' => Neo_Pulse_App_Openrouter_Attribution::request_headers( $key ),
				'body'    => wp_json_encode(
					Neo_Pulse_App_Openrouter_Attribution::with_external_user(
						array(
							'model'           => self::MODEL,
							'temperature'     => 0,
							'max_tokens'      => 200,
							'response_format' => array( 'type' => 'json_schema', 'json_schema' => $schema ),
							'messages'        => array(
								array(
									'role'    => 'system',
									'content' => 'Classify one completed SEO task into one canonical strategyType and write one short plain-English verdict sentence stating what worked or underperformed. Do not use em dashes.',
								),
								array( 'role' => 'user', 'content' => $user ),
							),
						)
					)
				),
			)
		);
		if ( is_wp_error( $response ) ) {
			return null;
		}
		$code = (int) wp_remote_retrieve_response_code( $response );
		$json = json_decode( (string) wp_remote_retrieve_body( $response ), true );
		if ( $code < 200 || $code >= 300 || ! is_array( $json ) ) {
			return null;
		}
		$content = json_decode( (string) ( $json['choices'][0]['message']['content'] ?? '' ), true );
		if ( ! is_array( $content ) || ! is_string( $content['strategyType'] ?? null ) || ! is_string( $content['verdict'] ?? null ) ) {
			return null;
		}
		if ( ! in_array( $content['strategyType'], self::STRATEGY_TYPES, true ) || trim( $content['verdict'] ) === '' ) {
			return null;
		}
		return array(
			'strategyType' => $content['strategyType'],
			'verdict'      => trim( mb_substr( $content['verdict'], 0, 220 ) ),
		);
	}
}
