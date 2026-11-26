<?php
/**
 * PromptWatch API v2 client with transient caching for Creator Studio ideation.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Promptwatch_Client {

	const API_BASE   = 'https://server.promptwatch.com/api/v2';
	const CACHE_TTL  = 600; // 10 minutes.
	const MAX_ITEMS  = 50;

	/**
	 * Fetch tracked prompts + content-gap coverage scores for a PromptWatch project key.
	 *
	 * @param string $api_key PromptWatch project API key.
	 * @return array{projectName:string,prompts:array<int,array<string,mixed>>}|WP_Error
	 */
	public static function fetch_packet( string $api_key ) {
		$key = trim( $api_key );
		if ( $key === '' ) {
			return new WP_Error( 'neo-pulse_promptwatch_key', 'PromptWatch API key is empty' );
		}

		$cache_key = 'neo_pulse_pw_' . substr( md5( $key ), 0, 16 );
		if ( function_exists( 'get_transient' ) ) {
			$cached = get_transient( $cache_key );
			if ( is_array( $cached ) && isset( $cached['prompts'] ) && is_array( $cached['prompts'] ) ) {
				return $cached;
			}
		}

		$auth = self::get_json( '/auth/validate', $key );
		if ( is_wp_error( $auth ) ) {
			return $auth;
		}
		$project_id = isset( $auth['project']['id'] ) ? trim( (string) $auth['project']['id'] ) : '';
		if ( empty( $auth['valid'] ) || $project_id === '' ) {
			return new WP_Error( 'neo-pulse_promptwatch_auth', 'PromptWatch API key is invalid' );
		}
		$project_name = isset( $auth['project']['name'] ) && trim( (string) $auth['project']['name'] ) !== ''
			? trim( (string) $auth['project']['name'] )
			: 'PromptWatch';

		$prompt_page = self::get_json( '/prompts?page=1&size=' . self::MAX_ITEMS, $key );
		if ( is_wp_error( $prompt_page ) ) {
			return $prompt_page;
		}

		$gap_page = self::get_json(
			'/content-gap/prompts?page=1&size=' . self::MAX_ITEMS . '&sortBy=contentCoverageScore&sortOrder=asc',
			$key
		);
		$gap_items = ( ! is_wp_error( $gap_page ) && isset( $gap_page['items'] ) && is_array( $gap_page['items'] ) )
			? $gap_page['items']
			: array();

		$prompts = self::merge_and_sort_prompts(
			isset( $prompt_page['prompts'] ) && is_array( $prompt_page['prompts'] ) ? $prompt_page['prompts'] : array(),
			$gap_items
		);

		$packet = array(
			'projectName' => $project_name,
			'prompts'     => $prompts,
		);

		if ( function_exists( 'set_transient' ) ) {
			set_transient( $cache_key, $packet, self::CACHE_TTL );
		}

		return $packet;
	}

	/**
	 * Merge PromptWatch prompts with content-gap scores and sort for sentiment improvement first,
	 * then weakest visibility and lowest content coverage.
	 *
	 * @param array<int,mixed> $raw_prompts
	 * @param array<int,mixed> $raw_gaps
	 * @return array<int,array<string,mixed>>
	 */
	public static function merge_and_sort_prompts( array $raw_prompts, array $raw_gaps ): array {
		$gap_by_id = array();
		foreach ( $raw_gaps as $gap ) {
			if ( ! is_array( $gap ) ) {
				continue;
			}
			$id = isset( $gap['id'] ) ? trim( (string) $gap['id'] ) : '';
			if ( $id === '' ) {
				continue;
			}
			$latest = isset( $gap['latestContentGap'] ) && is_array( $gap['latestContentGap'] )
				? $gap['latestContentGap']
				: array();
			$score = isset( $latest['score'] ) && is_numeric( $latest['score'] )
				? (float) $latest['score']
				: null;
			$gap_sentiment = self::extract_numeric_field(
				$latest,
				array( 'averageSentiment', 'sentimentScore', 'sentiment', 'sentiment_score' )
			);
			$missing_topics = array();
			foreach ( array( 'missingTopics', 'recommendations', 'gaps' ) as $list_key ) {
				if ( isset( $latest[ $list_key ] ) && is_array( $latest[ $list_key ] ) ) {
					foreach ( $latest[ $list_key ] as $item ) {
						if ( is_string( $item ) && trim( $item ) !== '' ) {
							$missing_topics[] = trim( $item );
						}
						if ( count( $missing_topics ) >= 4 ) {
							break 2;
						}
					}
				}
			}
			$gap_by_id[ $id ] = array(
				'coverage'       => $score,
				'sentiment'      => $gap_sentiment,
				'missingTopics'  => $missing_topics,
			);
		}

		$out = array();
		foreach ( $raw_prompts as $row ) {
			if ( ! is_array( $row ) ) {
				continue;
			}
			$text = isset( $row['prompt'] ) ? trim( (string) $row['prompt'] ) : '';
			if ( $text === '' ) {
				continue;
			}
			$id         = isset( $row['id'] ) ? trim( (string) $row['id'] ) : '';
			$gap_meta   = ( $id !== '' && array_key_exists( $id, $gap_by_id ) ) ? $gap_by_id[ $id ] : array();
			$visibility = self::extract_numeric_field( $row, array( 'averageVisibility', 'visibility', 'visibilityScore' ) );
			$volume     = self::extract_numeric_field( $row, array( 'volume', 'searchVolume' ) );
			$sentiment  = self::extract_numeric_field(
				$row,
				array( 'averageSentiment', 'sentimentScore', 'sentiment', 'sentiment_score' )
			);
			if ( $sentiment === null && isset( $gap_meta['sentiment'] ) ) {
				$sentiment = $gap_meta['sentiment'];
			}
			$sentiment_label = null;
			foreach ( array( 'sentimentLabel', 'sentiment_label' ) as $label_key ) {
				if ( isset( $row[ $label_key ] ) && is_string( $row[ $label_key ] ) && trim( $row[ $label_key ] ) !== '' ) {
					$sentiment_label = strtolower( trim( $row[ $label_key ] ) );
					break;
				}
			}
			if ( $sentiment_label === null && $sentiment !== null ) {
				if ( $sentiment < 50.0 ) {
					$sentiment_label = 'negative';
				} elseif ( $sentiment < 65.0 ) {
					$sentiment_label = 'neutral';
				} else {
					$sentiment_label = 'positive';
				}
			}
			$coverage = array_key_exists( 'coverage', $gap_meta ) ? $gap_meta['coverage'] : null;

			$priority_reason = self::classify_priority_reason( $sentiment, $visibility, $coverage );
			$entry           = array(
				'id'             => $id,
				'prompt'         => $text,
				'type'           => isset( $row['type'] ) ? trim( (string) $row['type'] ) : '',
				'intent'         => isset( $row['intent'] ) && is_string( $row['intent'] ) ? trim( $row['intent'] ) : null,
				'sentiment'      => $sentiment,
				'sentimentLabel' => $sentiment_label,
				'visibility'     => $visibility,
				'coverage'       => $coverage,
				'volume'         => $volume,
				'priorityReason' => $priority_reason,
			);
			if ( ! empty( $gap_meta['missingTopics'] ) ) {
				$entry['missingTopics'] = $gap_meta['missingTopics'];
			}
			$out[] = $entry;
		}

		usort(
			$out,
			static function ( array $a, array $b ): int {
				$tier_a = self::priority_tier( $a );
				$tier_b = self::priority_tier( $b );
				if ( $tier_a !== $tier_b ) {
					return $tier_a <=> $tier_b;
				}

				if ( $tier_a === 1 ) {
					$sent_a = $a['sentiment'] ?? 999.0;
					$sent_b = $b['sentiment'] ?? 999.0;
					if ( $sent_a !== $sent_b ) {
						return $sent_a <=> $sent_b;
					}
				}

				$vis_a = $a['visibility'] ?? 999.0;
				$vis_b = $b['visibility'] ?? 999.0;
				if ( $vis_a !== $vis_b ) {
					return $vis_a <=> $vis_b;
				}

				$cov_a = $a['coverage'] ?? 999.0;
				$cov_b = $b['coverage'] ?? 999.0;
				if ( $cov_a !== $cov_b ) {
					return $cov_a <=> $cov_b;
				}

				$sent_a = $a['sentiment'] ?? 999.0;
				$sent_b = $b['sentiment'] ?? 999.0;
				return $sent_a <=> $sent_b;
			}
		);

		return $out;
	}

	/**
	 * Tier 1: negative or neutral sentiment (< 65) — highest priority for sentiment score improvement.
	 * Tier 2: no sentiment yet (usually zero/low visibility) or weak visibility/coverage gap.
	 * Tier 3: already positive sentiment (>= 65) with established visibility.
	 *
	 * @param array<string,mixed> $row
	 */
	private static function priority_tier( array $row ): int {
		$sentiment  = $row['sentiment'] ?? null;
		$visibility = $row['visibility'] ?? null;
		if ( is_float( $sentiment ) && $sentiment < 65.0 ) {
			return 1;
		}
		if ( $sentiment === null || ( is_float( $visibility ) && $visibility <= 25.0 ) ) {
			return 2;
		}
		return 3;
	}

	private static function classify_priority_reason( ?float $sentiment, ?float $visibility, ?float $coverage ): string {
		if ( $sentiment !== null && $sentiment < 50.0 ) {
			return 'negative_sentiment';
		}
		if ( $sentiment !== null && $sentiment < 65.0 ) {
			return 'neutral_sentiment';
		}
		if ( $visibility !== null && $visibility <= 0.0 ) {
			return 'zero_visibility_gap';
		}
		if ( $coverage !== null && $coverage < 50.0 ) {
			return 'low_coverage';
		}
		return 'strengthen_sentiment';
	}

	/**
	 * @param array<string,mixed> $row
	 * @param array<int,string>   $keys
	 */
	private static function extract_numeric_field( array $row, array $keys ): ?float {
		foreach ( $keys as $k ) {
			if ( isset( $row[ $k ] ) && is_numeric( $row[ $k ] ) ) {
				return (float) $row[ $k ];
			}
		}
		return null;
	}

	/**
	 * @param string $path
	 * @param string $key
	 * @return array<string,mixed>|WP_Error
	 */
	private static function get_json( string $path, string $key ) {
		$response = wp_remote_get(
			self::API_BASE . $path,
			array(
				'timeout' => 15,
				'headers' => array(
					'X-API-Key' => $key,
					'Accept'    => 'application/json',
				),
			)
		);
		if ( is_wp_error( $response ) ) {
			return $response;
		}
		$code = (int) wp_remote_retrieve_response_code( $response );
		$body = (string) wp_remote_retrieve_body( $response );
		if ( $code < 200 || $code >= 300 ) {
			return new WP_Error(
				'neo-pulse_promptwatch_http',
				sprintf( 'PromptWatch %s failed (%d)', $path, $code )
			);
		}
		$decoded = json_decode( $body, true );
		if ( ! is_array( $decoded ) ) {
			return new WP_Error( 'neo-pulse_promptwatch_json', 'PromptWatch returned invalid JSON' );
		}
		return $decoded;
	}
}
