<?php
/**
 * PromptWatch Weekly Progress metrics for White Label AISEO reports.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Organic_Dashboard_Promptwatch_Weekly {

	private const CACHE_TTL = 600;

	/**
	 * @param array<string,mixed> $context White-label / bundle fetch context.
	 * @return array{status:string,payload:array<string,mixed>}
	 */
	public static function resolve( array $context ): array {
		$resolved = Neo_Pulse_App_Organic_Dashboard_Promptwatch::resolve_project_and_key( $context );
		if ( empty( $resolved['ok'] ) ) {
			return array(
				'status'  => (string) ( $resolved['status'] ?? 'skipped' ),
				'payload' => is_array( $resolved['payload'] ?? null ) ? $resolved['payload'] : array(
					'skipped' => true,
					'reason'  => 'promptwatch_unavailable',
					'error'   => 'PromptWatch project could not be resolved.',
				),
			);
		}

		$api_key      = (string) $resolved['apiKey'];
		$project_id   = (string) $resolved['projectId'];
		$project_name = (string) $resolved['projectName'];

		$primary    = is_array( $context['primary'] ?? null ) ? $context['primary'] : array();
		$start_date = trim( (string) ( $primary['startDate'] ?? '' ) );
		$end_date   = trim( (string) ( $primary['endDate'] ?? '' ) );
		$site_host  = strtolower( (string) wp_parse_url( (string) ( $context['site_url'] ?? '' ), PHP_URL_HOST ) );
		$site_host  = (string) preg_replace( '/^www\./i', '', $site_host );

		$cache_key = 'neo_pulse_pw_weekly_v7_' . substr( md5( $site_host . '|' . $project_id . '|' . $start_date . '|' . $end_date ), 0, 16 );
		if ( function_exists( 'get_transient' ) ) {
			$cached = get_transient( $cache_key );
			if ( is_array( $cached ) && ! empty( $cached['success'] ) ) {
				return array(
					'status'  => 'ok',
					'payload' => $cached,
				);
			}
		}

		$date_args = array( 'projectId' => $project_id );
		if ( $start_date !== '' ) {
			$date_args['startDate'] = $start_date;
		}
		if ( $end_date !== '' ) {
			$date_args['endDate'] = $end_date;
		}

		$compare_args = self::build_compare_date_args( $date_args, $start_date, $end_date );

		$mcp = Neo_Pulse_App_Organic_Dashboard_Promptwatch::mcp_tools_batch(
			$api_key,
			array(
				'visibility'               => array( 'name' => 'getVisibilityTimeSeries', 'arguments' => array_merge( $date_args, array( 'range' => 'day' ) ) ),
				'visibility_compare'       => array( 'name' => 'getVisibilityTimeSeries', 'arguments' => array_merge( $compare_args, array( 'range' => 'day' ) ) ),
				'brand_visibility'         => array(
					'name'      => 'getBrandVisibilityOverTime',
					'arguments' => array_merge(
						$date_args,
						array(
							'range'     => 'day',
							'limit'     => 20,
							// PromptWatch "My brands": empty relations = all detected brands (Home Depot, etc.).
							'relations' => array( 'SELF', 'DIRECT_COMPETITOR' ),
						)
					),
				),
				'brand_visibility_compare' => array(
					'name'      => 'getBrandVisibilityOverTime',
					'arguments' => array_merge(
						$compare_args,
						array(
							'range'     => 'day',
							'limit'     => 20,
							'relations' => array( 'SELF', 'DIRECT_COMPETITOR' ),
						)
					),
				),
				'citation_rank'            => array( 'name' => 'getCitationRankAnalysis', 'arguments' => array_merge( $date_args, array( 'range' => 'day' ) ) ),
				'sentiment'                => array( 'name' => 'getSentimentTimeSeries', 'arguments' => array_merge( $date_args, array( 'range' => 'day' ) ) ),
				'sentiment_organic'        => array( 'name' => 'getSentimentTimeSeries', 'arguments' => array_merge( $date_args, array( 'range' => 'day', 'promptTypes' => array( 'ORGANIC' ) ) ) ),
				'sentiment_comp'           => array( 'name' => 'getSentimentTimeSeries', 'arguments' => array_merge( $date_args, array( 'range' => 'day', 'promptTypes' => array( 'COMPETITOR_COMPARISON' ) ) ) ),
				'sentiment_brand'          => array( 'name' => 'getSentimentTimeSeries', 'arguments' => array_merge( $date_args, array( 'range' => 'day', 'promptTypes' => array( 'BRAND_SPECIFIC' ) ) ) ),
				'citations'                => array(
					'name'      => 'getGroupedCitations',
					'arguments' => array_merge(
						$date_args,
						array(
							'page'      => 1,
							'size'      => 50,
							'sortBy'    => 'count',
							'sortOrder' => 'desc',
						)
					),
				),
				'prompts'                  => array(
					'name'      => 'listPrompts',
					'arguments' => array(
						'projectId' => $project_id,
						'page'      => 1,
						'size'      => 50,
						'isActive'  => true,
						'sortBy'    => 'averageVisibilityScore',
						'sortOrder' => 'desc',
					),
				),
			)
		);

		$visibility_series = self::series_points( $mcp['visibility'] ?? null );
		$compare_series    = self::series_points( $mcp['visibility_compare'] ?? null );
		$visibility_pct    = self::avg_series( $visibility_series );
		$compare_vis_pct   = self::avg_series( $compare_series );
		$visibility_delta  = ( $visibility_pct !== null && $compare_vis_pct !== null )
			? round( $visibility_pct - $compare_vis_pct, 1 )
			: null;

		$vis_count            = count( $visibility_series );
		$latest_vis_pct       = $vis_count > 0 ? $visibility_series[ $vis_count - 1 ]['value'] : $visibility_pct;
		$prev_day_vis_pct     = $vis_count > 1 ? $visibility_series[ $vis_count - 2 ]['value'] : null;
		$latest_vis_delta     = ( $latest_vis_pct !== null && $prev_day_vis_pct !== null )
			? round( $latest_vis_pct - $prev_day_vis_pct, 1 )
			: $visibility_delta;

		$brand_payload         = is_array( $mcp['brand_visibility'] ?? null ) ? $mcp['brand_visibility'] : array();
		$brand_compare_payload = is_array( $mcp['brand_visibility_compare'] ?? null ) ? $mcp['brand_visibility_compare'] : array();
		$compare_brands        = self::extract_top_brands( $brand_compare_payload );
		$top_brands            = self::extract_top_brands( $brand_payload, $compare_brands );
		$brand_series          = self::extract_brand_series( $brand_payload );
		$total_mentions        = 0;
		foreach ( $top_brands as $b_row ) {
			$total_mentions += (int) ( $b_row['mentions'] ?? 0 );
		}

		$self_brand           = self::find_self_brand( $top_brands );
		$share_of_voice       = isset( $self_brand['shareOfVoice'] ) && is_numeric( $self_brand['shareOfVoice'] )
			? round( (float) $self_brand['shareOfVoice'], 1 )
			: null;
		$share_of_voice_delta = isset( $self_brand['shareOfVoiceDelta'] ) && is_numeric( $self_brand['shareOfVoiceDelta'] )
			? round( (float) $self_brand['shareOfVoiceDelta'], 1 )
			: null;

		$citation_rank = is_array( $mcp['citation_rank'] ?? null ) ? $mcp['citation_rank'] : array();
		$avg_position  = ( isset( $self_brand['avgPosition'] ) && is_numeric( $self_brand['avgPosition'] ) )
			? round( (float) $self_brand['avgPosition'], 1 )
			: ( isset( $citation_rank['overallAverageRank'] ) && is_numeric( $citation_rank['overallAverageRank'] )
				? round( (float) $citation_rank['overallAverageRank'], 1 )
				: ( isset( $citation_rank['lastRank'] ) && is_numeric( $citation_rank['lastRank'] )
					? round( (float) $citation_rank['lastRank'], 1 )
					: null ) );
		$avg_position_delta = isset( $self_brand['positionDelta'] ) && is_numeric( $self_brand['positionDelta'] )
			? round( (float) $self_brand['positionDelta'], 1 )
			: null;

		$sentiment_series = self::series_points( $mcp['sentiment'] ?? null );
		$sentiment_score  = self::avg_series( $sentiment_series );
		$sentiment_by_type = array(
			array(
				'type'  => 'ORGANIC',
				'label' => 'Organic',
				'score' => self::avg_series( self::series_points( $mcp['sentiment_organic'] ?? null ) ),
			),
			array(
				'type'  => 'COMPETITOR_COMPARISON',
				'label' => 'Competitor Comparison',
				'score' => self::avg_series( self::series_points( $mcp['sentiment_comp'] ?? null ) ),
			),
			array(
				'type'  => 'BRAND_SPECIFIC',
				'label' => 'Brand Specific',
				'score' => self::avg_series( self::series_points( $mcp['sentiment_brand'] ?? null ) ),
			),
		);

		$cited_urls = self::extract_cited_urls( $mcp['citations'] ?? null );
		$prompts    = self::extract_prompts( $mcp['prompts'] ?? null );

		$payload = array(
			'success'               => true,
			'projectId'             => $project_id,
			'projectName'           => $project_name,
			'latestVisibilityPct'   => $latest_vis_pct,
			'latestVisibilityDelta' => $latest_vis_delta,
			'visibilityPct'         => $visibility_pct,
			'visibilityDelta'       => $visibility_delta,
			'shareOfVoicePct'       => $share_of_voice,
			'shareOfVoiceDelta'     => $share_of_voice_delta,
			'avgPosition'           => $avg_position,
			'avgPositionDelta'      => $avg_position_delta,
			'totalMentions'         => $total_mentions,
			'visibilitySeries'      => $visibility_series,
			'topBrands'             => $top_brands,
			'brandSeries'           => $brand_series,
			'sentimentScore'        => $sentiment_score,
			'sentimentByPromptType' => $sentiment_by_type,
			'sentimentSeries'       => $sentiment_series,
			'citedUrls'             => $cited_urls,
			'trackedPrompts'        => $prompts,
		);

		$core_ok = ( $mcp['visibility'] !== null && $mcp['brand_visibility'] !== null && $mcp['sentiment'] !== null );
		if ( $core_ok && function_exists( 'set_transient' ) ) {
			set_transient( $cache_key, $payload, self::CACHE_TTL );
		}

		return array(
			'status'  => 'ok',
			'payload' => $payload,
		);
	}

	/**
	 * Compact summary card for one site (lightweight 2-call fetch, reuses full cache when warm).
	 *
	 * @param array<string,mixed> $context
	 * @return array{status:string,payload:array<string,mixed>}
	 */
	public static function resolve_summary( array $context ): array {
		$batch = self::resolve_summaries_batch( array( 'single' => $context ) );
		return $batch['single'] ?? array(
			'status'  => 'skipped',
			'payload' => array(
				'skipped' => true,
				'reason'  => 'promptwatch_unavailable',
			),
		);
	}

	/**
	 * Lightweight batched summary cards for all-accounts overview (2 MCP calls per matched site in one paced batch).
	 *
	 * @param array<string,array<string,mixed>> $contexts Map of site_id => context.
	 * @return array<string,array{status:string,payload:array<string,mixed>}>
	 */
	public static function resolve_summaries_batch( array $contexts ): array {
		$results     = array();
		$to_fetch    = array();
		$calls_by_key = array();
		$meta_by_id  = array();

		foreach ( $contexts as $site_id => $context ) {
			$resolved = Neo_Pulse_App_Organic_Dashboard_Promptwatch::resolve_project_and_key( $context );
			if ( empty( $resolved['ok'] ) ) {
				$results[ $site_id ] = array(
					'status'  => (string) ( $resolved['status'] ?? 'skipped' ),
					'payload' => is_array( $resolved['payload'] ?? null ) ? $resolved['payload'] : array(
						'skipped' => true,
						'reason'  => 'promptwatch_unavailable',
					),
				);
				continue;
			}

			$api_key    = (string) $resolved['apiKey'];
			$project_id = (string) $resolved['projectId'];
			$primary    = is_array( $context['primary'] ?? null ) ? $context['primary'] : array();
			$start_date = trim( (string) ( $primary['startDate'] ?? '' ) );
			$end_date   = trim( (string) ( $primary['endDate'] ?? '' ) );
			$site_host  = strtolower( (string) wp_parse_url( (string) ( $context['site_url'] ?? '' ), PHP_URL_HOST ) );
			$site_host  = (string) preg_replace( '/^www\./i', '', $site_host );
			$hash       = substr( md5( $site_host . '|' . $project_id . '|' . $start_date . '|' . $end_date ), 0, 16 );

			if ( function_exists( 'get_transient' ) ) {
				$full_cached = get_transient( 'neo_pulse_pw_weekly_v7_' . $hash );
				if ( is_array( $full_cached ) && ! empty( $full_cached['success'] ) ) {
					$results[ $site_id ] = array(
						'status'  => 'ok',
						'payload' => array(
							'success'          => true,
							'visibilityPct'    => $full_cached['visibilityPct'] ?? null,
							'visibilityDelta'  => $full_cached['visibilityDelta'] ?? null,
							'shareOfVoicePct'  => $full_cached['shareOfVoicePct'] ?? null,
							'avgPosition'      => $full_cached['avgPosition'] ?? null,
							'sentimentScore'   => $full_cached['sentimentScore'] ?? null,
							'visibilitySeries' => is_array( $full_cached['visibilitySeries'] ?? null ) ? array_slice( $full_cached['visibilitySeries'], -14 ) : array(),
						),
					);
					continue;
				}
				$sum_cached = get_transient( 'neo_pulse_pw_summary_v1_' . $hash );
				if ( is_array( $sum_cached ) && ! empty( $sum_cached['success'] ) ) {
					$results[ $site_id ] = array(
						'status'  => 'ok',
						'payload' => $sum_cached,
					);
					continue;
				}
			}

			$date_args = array( 'projectId' => $project_id, 'range' => 'day' );
			if ( $start_date !== '' ) {
				$date_args['startDate'] = $start_date;
			}
			if ( $end_date !== '' ) {
				$date_args['endDate'] = $end_date;
			}

			$calls_by_key[ $api_key ][ $site_id . ':vis' ]  = array( 'name' => 'getVisibilityTimeSeries', 'arguments' => $date_args );
			$calls_by_key[ $api_key ][ $site_id . ':sent' ] = array( 'name' => 'getSentimentTimeSeries', 'arguments' => $date_args );
			$meta_by_id[ $site_id ] = array(
				'apiKey'    => $api_key,
				'cacheKey'  => 'neo_pulse_pw_summary_v1_' . $hash,
			);
			$to_fetch[] = $site_id;
		}

		$mcp_by_key = array();
		foreach ( $calls_by_key as $api_key => $calls ) {
			$mcp_by_key[ $api_key ] = Neo_Pulse_App_Organic_Dashboard_Promptwatch::mcp_tools_batch( $api_key, $calls );
		}

		foreach ( $to_fetch as $site_id ) {
			$meta       = $meta_by_id[ $site_id ];
			$mcp        = $mcp_by_key[ $meta['apiKey'] ] ?? array();
			$vis_raw    = $mcp[ $site_id . ':vis' ] ?? null;
			$sent_raw   = $mcp[ $site_id . ':sent' ] ?? null;
			$vis_series = self::series_points( $vis_raw );
			$vis_pct    = self::avg_series( $vis_series );
			$sent_score = self::avg_series( self::series_points( $sent_raw ) );

			$payload = array(
				'success'          => true,
				'visibilityPct'    => $vis_pct,
				'visibilityDelta'  => null,
				'shareOfVoicePct'  => null,
				'avgPosition'      => null,
				'sentimentScore'   => $sent_score,
				'visibilitySeries' => array_slice( $vis_series, -14 ),
			);

			if ( $vis_raw !== null && $sent_raw !== null && function_exists( 'set_transient' ) ) {
				set_transient( $meta['cacheKey'], $payload, self::CACHE_TTL );
			}

			$results[ $site_id ] = array(
				'status'  => ( $vis_raw !== null || $sent_raw !== null ) ? 'ok' : 'error',
				'payload' => $payload,
			);
		}

		return $results;
	}

	/**
	 * @param array<string,mixed> $date_args
	 * @return array<string,mixed>
	 */
	private static function build_compare_date_args( array $date_args, string $start_date, string $end_date ): array {
		if ( $start_date === '' || $end_date === '' ) {
			return $date_args;
		}
		$start = strtotime( $start_date . ' UTC' );
		$end   = strtotime( $end_date . ' UTC' );
		if ( ! $start || ! $end || $end < $start ) {
			return $date_args;
		}
		$days = (int) floor( ( $end - $start ) / DAY_IN_SECONDS ) + 1;
		$compare_end   = gmdate( 'Y-m-d', $start - DAY_IN_SECONDS );
		$compare_start = gmdate( 'Y-m-d', $start - ( $days * DAY_IN_SECONDS ) );
		$out           = $date_args;
		$out['startDate'] = $compare_start;
		$out['endDate']   = $compare_end;
		return $out;
	}

	/**
	 * Organic, competitor-comparison, and brand-specific sentiment for one period.
	 * The stored report keeps the overall score. These three come from PromptWatch when that breakdown is missing.
	 *
	 * @param array<string,mixed> $context
	 * @return list<array{type:string,label:string,score:?float}>
	 */
	public static function sentiment_by_prompt_type( array $context ): array {
		$types = array(
			'ORGANIC'                => array( 'label' => 'Organic', 'key' => 'sentiment_organic' ),
			'COMPETITOR_COMPARISON'  => array( 'label' => 'Competitor Comparison', 'key' => 'sentiment_comp' ),
			'BRAND_SPECIFIC'         => array( 'label' => 'Brand Specific', 'key' => 'sentiment_brand' ),
		);
		$empty = array();
		foreach ( $types as $type => $def ) {
			$empty[] = array( 'type' => $type, 'label' => $def['label'], 'score' => null );
		}

		$resolved = Neo_Pulse_App_Organic_Dashboard_Promptwatch::resolve_project_and_key( $context );
		if ( empty( $resolved['ok'] ) ) {
			return $empty;
		}

		$primary = is_array( $context['primary'] ?? null ) ? $context['primary'] : array();
		$start   = trim( (string) ( $primary['startDate'] ?? '' ) );
		$end     = trim( (string) ( $primary['endDate'] ?? '' ) );
		$cache_key = 'neo_pulse_pw_sent_types_v1_' . substr( md5( (string) $resolved['projectId'] . '|' . $start . '|' . $end ), 0, 16 );
		if ( function_exists( 'get_transient' ) ) {
			$cached = get_transient( $cache_key );
			if ( is_array( $cached ) && ! empty( $cached ) ) {
				return $cached;
			}
		}

		$date_args = array(
			'projectId' => (string) $resolved['projectId'],
			'range'     => 'day',
		);
		if ( $start !== '' ) {
			$date_args['startDate'] = $start;
		}
		if ( $end !== '' ) {
			$date_args['endDate'] = $end;
		}
		$calls = array();
		foreach ( $types as $type => $def ) {
			$calls[ $def['key'] ] = array(
				'name'      => 'getSentimentTimeSeries',
				'arguments' => array_merge( $date_args, array( 'promptTypes' => array( $type ) ) ),
			);
		}
		$mcp = Neo_Pulse_App_Organic_Dashboard_Promptwatch::mcp_tools_batch( (string) $resolved['apiKey'], $calls );
		$out = array();
		$any = false;
		foreach ( $types as $type => $def ) {
			$score = self::avg_series( self::series_points( $mcp[ $def['key'] ] ?? null ) );
			if ( $score !== null ) {
				$any = true;
			}
			$out[] = array( 'type' => $type, 'label' => $def['label'], 'score' => $score );
		}
		if ( $any && function_exists( 'set_transient' ) ) {
			set_transient( $cache_key, $out, self::CACHE_TTL );
		}
		return $out;
	}

	/**
	 * @param mixed $raw
	 * @return array<int,array{date:string,value:float}>
	 */
	private static function series_points( $raw ): array {
		$rows = array();
		if ( is_array( $raw ) && isset( $raw[0] ) ) {
			$list = $raw;
		} elseif ( is_array( $raw ) && isset( $raw['timeSeries'] ) && is_array( $raw['timeSeries'] ) ) {
			$list = $raw['timeSeries'];
		} elseif ( is_array( $raw ) && isset( $raw['data'] ) && is_array( $raw['data'] ) ) {
			$list = $raw['data'];
		} else {
			$list = array();
		}
		foreach ( $list as $point ) {
			if ( ! is_array( $point ) ) {
				continue;
			}
			$date = trim( (string) ( $point['date'] ?? '' ) );
			if ( strlen( $date ) > 10 ) {
				$date = substr( $date, 0, 10 );
			}
			if ( $date === '' || ! isset( $point['value'] ) || ! is_numeric( $point['value'] ) ) {
				continue;
			}
			$rows[] = array(
				'date'  => $date,
				'value' => round( (float) $point['value'], 1 ),
			);
		}
		return $rows;
	}

	/**
	 * @param array<int,array{date:string,value:float}> $series
	 */
	private static function avg_series( array $series ): ?float {
		if ( empty( $series ) ) {
			return null;
		}
		$sum = 0.0;
		$n   = 0;
		foreach ( $series as $point ) {
			$sum += (float) $point['value'];
			$n++;
		}
		return $n > 0 ? round( $sum / $n, 1 ) : null;
	}

	/**
	 * @param array<string,mixed>        $brand_payload
	 * @param array<int,array<string,mixed>> $compare_brands
	 * @return array<int,array<string,mixed>>
	 */
	private static function extract_top_brands( array $brand_payload, array $compare_brands = array() ): array {
		$compare_map = array();
		foreach ( $compare_brands as $cb ) {
			if ( ! empty( $cb['name'] ) ) {
				$compare_map[ strtolower( (string) $cb['name'] ) ] = $cb;
			}
		}

		$sov_sums   = array();
		$sov_counts = array();
		if ( isset( $brand_payload['timeSeries'] ) && is_array( $brand_payload['timeSeries'] ) ) {
			foreach ( $brand_payload['timeSeries'] as $point ) {
				if ( ! is_array( $point ) || ! isset( $point['shareOfVoice'] ) || ! is_numeric( $point['shareOfVoice'] ) ) {
					continue;
				}
				$b_obj = is_array( $point['brand'] ?? null ) ? $point['brand'] : array();
				$b_key = trim( (string) ( $b_obj['id'] ?? '' ) );
				if ( $b_key === '' ) {
					$b_key = strtolower( trim( (string) ( $b_obj['name'] ?? '' ) ) );
				}
				if ( $b_key === '' ) {
					continue;
				}
				$sov_sums[ $b_key ]   = ( $sov_sums[ $b_key ] ?? 0.0 ) + (float) $point['shareOfVoice'];
				$sov_counts[ $b_key ] = ( $sov_counts[ $b_key ] ?? 0 ) + 1;
			}
		}

		$raw = array();
		if ( isset( $brand_payload['topBrands'] ) && is_array( $brand_payload['topBrands'] ) ) {
			$raw = $brand_payload['topBrands'];
		} elseif ( isset( $brand_payload[0] ) ) {
			$raw = $brand_payload;
		}
		$out = array();
		foreach ( $raw as $row ) {
			if ( ! is_array( $row ) ) {
				continue;
			}
			$brand_obj = is_array( $row['brand'] ?? null ) ? $row['brand'] : array();
			$name      = '';
			if ( ! empty( $brand_obj['name'] ) && is_string( $brand_obj['name'] ) ) {
				$name = trim( $brand_obj['name'] );
			} elseif ( ! empty( $row['name'] ) && is_string( $row['name'] ) ) {
				$name = trim( $row['name'] );
			} elseif ( ! empty( $row['brand'] ) && is_string( $row['brand'] ) ) {
				$name = trim( $row['brand'] );
			} elseif ( ! empty( $row['competitor'] ) && is_string( $row['competitor'] ) ) {
				$name = trim( $row['competitor'] );
			}
			if ( $name === '' ) {
				continue;
			}
			$vis = 0.0;
			if ( isset( $row['averageVisibility'] ) && is_numeric( $row['averageVisibility'] ) ) {
				$vis = (float) $row['averageVisibility'];
			} elseif ( isset( $row['visibilityPercentage'] ) && is_numeric( $row['visibilityPercentage'] ) ) {
				$vis = (float) $row['visibilityPercentage'];
			} elseif ( isset( $row['visibility'] ) && is_numeric( $row['visibility'] ) ) {
				$vis = (float) $row['visibility'];
			} elseif ( isset( $row['percentage'] ) && is_numeric( $row['percentage'] ) ) {
				$vis = (float) $row['percentage'];
			} elseif ( isset( $row['value'] ) && is_numeric( $row['value'] ) ) {
				$vis = (float) $row['value'];
			}
			$b_key = trim( (string) ( $brand_obj['id'] ?? '' ) );
			if ( $b_key === '' ) {
				$b_key = strtolower( $name );
			}
			if ( isset( $row['shareOfVoice'] ) && is_numeric( $row['shareOfVoice'] ) ) {
				$sov = (float) $row['shareOfVoice'];
			} elseif ( ! empty( $sov_counts[ $b_key ] ) ) {
				$sov = $sov_sums[ $b_key ] / $sov_counts[ $b_key ];
			} else {
				$sov = $vis;
			}
			$avg_pos  = isset( $row['averagePosition'] ) && is_numeric( $row['averagePosition'] )
				? round( (float) $row['averagePosition'], 1 )
				: null;
			$mentions = isset( $row['totalMentions'] ) && is_numeric( $row['totalMentions'] )
				? (int) $row['totalMentions']
				: 0;
			$relation = strtoupper( trim( (string) ( $brand_obj['relation'] ?? $row['relation'] ?? '' ) ) );
			$is_self  = ( $relation === 'SELF' ) || ! empty( $row['isSelf'] );
			$domain   = trim( (string) ( $brand_obj['domain'] ?? '' ) );
			$color    = trim( (string) ( $brand_obj['brandColor'] ?? '' ) );

			$prev          = $compare_map[ strtolower( $name ) ] ?? null;
			$vis_round     = round( $vis, 1 );
			$sov_round     = round( $sov, 1 );
			$vis_delta     = ( is_array( $prev ) && isset( $prev['visibilityPct'] ) )
				? round( $vis_round - (float) $prev['visibilityPct'], 1 )
				: ( isset( $row['delta'] ) && is_numeric( $row['delta'] ) ? round( (float) $row['delta'], 1 ) : null );
			$sov_delta     = ( is_array( $prev ) && isset( $prev['shareOfVoice'] ) )
				? round( $sov_round - (float) $prev['shareOfVoice'], 1 )
				: null;
			$pos_delta     = ( $avg_pos !== null && is_array( $prev ) && isset( $prev['avgPosition'] ) && is_numeric( $prev['avgPosition'] ) )
				? round( (float) $prev['avgPosition'] - $avg_pos, 1 )
				: null;

			$out[] = array(
				'name'              => $name,
				'domain'            => $domain,
				'color'             => $color,
				'relation'          => $relation,
				'visibilityPct'     => $vis_round,
				'shareOfVoice'      => $sov_round,
				'avgPosition'       => $avg_pos,
				'mentions'          => $mentions,
				'isSelf'            => $is_self,
				'delta'             => $vis_delta,
				'visibilityDelta'   => $vis_delta,
				'shareOfVoiceDelta' => $sov_delta,
				'positionDelta'     => $pos_delta,
			);
		}
		usort(
			$out,
			static function ( array $a, array $b ): int {
				$by_mentions = ( $b['mentions'] ?? 0 ) <=> ( $a['mentions'] ?? 0 );
				return 0 !== $by_mentions ? $by_mentions : ( $b['visibilityPct'] <=> $a['visibilityPct'] );
			}
		);
		return array_slice( $out, 0, 20 );
	}

	/**
	 * Group daily brand visibility / shareOfVoice / position / mentions by date for stacked & multi-line charts.
	 *
	 * @param array<string,mixed> $brand_payload
	 * @return array<int,array{date:string,brands:array<string,array{visibility:float,shareOfVoice:float,position:?float,mentions:int}>}>
	 */
	private static function extract_brand_series( array $brand_payload ): array {
		$ts = isset( $brand_payload['timeSeries'] ) && is_array( $brand_payload['timeSeries'] )
			? $brand_payload['timeSeries']
			: array();
		$by_date = array();
		foreach ( $ts as $point ) {
			if ( ! is_array( $point ) ) {
				continue;
			}
			$date = trim( (string) ( $point['date'] ?? '' ) );
			if ( strlen( $date ) > 10 ) {
				$date = substr( $date, 0, 10 );
			}
			if ( $date === '' ) {
				continue;
			}
			$b_obj = is_array( $point['brand'] ?? null ) ? $point['brand'] : array();
			$name  = trim( (string) ( $b_obj['name'] ?? '' ) );
			if ( $name === '' ) {
				continue;
			}
			if ( ! isset( $by_date[ $date ] ) ) {
				$by_date[ $date ] = array();
			}
			$vis = isset( $point['averageVisibility'] ) && is_numeric( $point['averageVisibility'] )
				? round( (float) $point['averageVisibility'], 1 )
				: ( isset( $point['visibilityPercentage'] ) && is_numeric( $point['visibilityPercentage'] )
					? round( (float) $point['visibilityPercentage'], 1 )
					: 0.0 );
			$sov = isset( $point['shareOfVoice'] ) && is_numeric( $point['shareOfVoice'] )
				? round( (float) $point['shareOfVoice'], 1 )
				: 0.0;
			$pos = isset( $point['averagePosition'] ) && is_numeric( $point['averagePosition'] )
				? round( (float) $point['averagePosition'], 1 )
				: null;
			$mentions = isset( $point['mentionCount'] ) && is_numeric( $point['mentionCount'] )
				? (int) $point['mentionCount']
				: 0;
			$by_date[ $date ][ $name ] = array(
				'visibility'   => $vis,
				'shareOfVoice' => $sov,
				'position'     => $pos,
				'mentions'     => $mentions,
			);
		}
		ksort( $by_date );
		$rows = array();
		foreach ( $by_date as $date => $brands ) {
			$rows[] = array(
				'date'   => $date,
				'brands' => $brands,
			);
		}
		return $rows;
	}

	/**
	 * @param array<int,array{name:string,visibilityPct:float,shareOfVoice:float,isSelf:bool,delta:?float}> $brands
	 * @return array{name:string,visibilityPct:float,shareOfVoice:float,isSelf:bool,delta:?float}|null
	 */
	private static function find_self_brand( array $brands ): ?array {
		foreach ( $brands as $brand ) {
			if ( ! empty( $brand['isSelf'] ) ) {
				return $brand;
			}
		}
		return $brands[0] ?? null;
	}

	/**
	 * @param mixed $raw
	 * @return array<int,array{url:string,title:string,sourceType:string,citations:int,sharePct:float,avgPosition:?float,domainRank:?int,bestRank:?int,worstRank:?int}>
	 */
	private static function extract_cited_urls( $raw ): array {
		$list = array();
		if ( is_array( $raw ) && isset( $raw['data'] ) && is_array( $raw['data'] ) ) {
			$list = $raw['data'];
		} elseif ( is_array( $raw ) && isset( $raw[0] ) ) {
			$list = $raw;
		}
		$out = array();
		foreach ( $list as $row ) {
			if ( ! is_array( $row ) ) {
				continue;
			}
			$url_obj    = is_array( $row['url'] ?? null ) ? $row['url'] : array();
			$domain_obj = is_array( $url_obj['domain'] ?? null ) ? $url_obj['domain'] : array();
			$url        = '';
			if ( ! empty( $url_obj['url'] ) && is_string( $url_obj['url'] ) ) {
				$url = trim( $url_obj['url'] );
			} elseif ( ! empty( $row['url'] ) && is_string( $row['url'] ) ) {
				$url = trim( $row['url'] );
			}
			if ( $url === '' ) {
				continue;
			}
			$title       = trim( (string) ( $url_obj['title'] ?? $row['title'] ?? $row['pageTitle'] ?? $url ) );
			$source_type = trim( (string) ( $url_obj['sourceType'] ?? $url_obj['contentType'] ?? $row['sourceType'] ?? $row['contentType'] ?? '' ) );
			$domain_rank = $domain_obj['domainRank'] ?? $row['domainRank'] ?? null;
			$out[]       = array(
				'url'         => $url,
				'title'       => $title !== '' ? $title : $url,
				'sourceType'  => $source_type,
				'citations'   => (int) ( $row['count'] ?? $row['citations'] ?? 0 ),
				'sharePct'    => isset( $row['citationShare'] ) && is_numeric( $row['citationShare'] )
					? round( (float) $row['citationShare'], 1 )
					: 0.0,
				'avgPosition' => isset( $row['avgPosition'] ) && is_numeric( $row['avgPosition'] )
					? round( (float) $row['avgPosition'], 1 )
					: null,
				'domainRank'  => is_numeric( $domain_rank )
					? (int) $domain_rank
					: null,
				'bestRank'    => isset( $row['minPosition'] ) && is_numeric( $row['minPosition'] )
					? (int) $row['minPosition']
					: null,
				'worstRank'   => isset( $row['maxPosition'] ) && is_numeric( $row['maxPosition'] )
					? (int) $row['maxPosition']
					: null,
			);
		}
		return array_slice( $out, 0, 50 );
	}

	/**
	 * @param mixed $raw
	 * @return array<int,array{prompt:string,visibility:float,visibilityDelta7d:?float,type:string,intent:string}>
	 */
	private static function extract_prompts( $raw ): array {
		$list = array();
		if ( is_array( $raw ) && isset( $raw['prompts'] ) && is_array( $raw['prompts'] ) ) {
			$list = $raw['prompts'];
		} elseif ( is_array( $raw ) && isset( $raw[0] ) ) {
			$list = $raw;
		}
		$out = array();
		foreach ( $list as $row ) {
			if ( ! is_array( $row ) ) {
				continue;
			}
			if ( array_key_exists( 'isActive', $row ) && ! $row['isActive'] ) {
				continue;
			}
			$text = trim( (string) ( $row['prompt'] ?? '' ) );
			if ( $text === '' ) {
				continue;
			}
			$raw_vis = $row['averageVisibilityScore'] ?? $row['averageVisibility'] ?? $row['visibility'] ?? null;
			$vis     = ( $raw_vis !== null && is_numeric( $raw_vis ) ) ? round( (float) $raw_vis, 1 ) : 0.0;
			$delta   = isset( $row['visibilityScore7dChange'] ) && is_numeric( $row['visibilityScore7dChange'] )
				? round( (float) $row['visibilityScore7dChange'], 1 )
				: null;
			$out[] = array(
				'prompt'            => $text,
				'visibility'        => $vis,
				'visibilityDelta7d' => $delta,
				'type'              => trim( (string) ( $row['type'] ?? $row['promptType'] ?? '' ) ),
				'intent'            => trim( (string) ( $row['intent'] ?? '' ) ),
			);
		}
		return $out;
	}
}
