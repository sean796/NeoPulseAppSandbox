<?php
/**
 * PromptWatch AI Search Visibility metrics for the Organic Performance Report.
 *
 * Uses per-site PromptWatch API key (zero OAuth) against https://server.promptwatch.com/mcp
 * and https://server.promptwatch.com/api/v2 with 10-minute transient caching.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Organic_Dashboard_Promptwatch {

	private const MCP_URL   = 'https://server.promptwatch.com/mcp';
	private const API_BASE  = 'https://server.promptwatch.com/api/v2';
	private const CACHE_TTL = 600; // 10 minutes.

	/**
	 * Resolve PromptWatch AI Search Visibility metrics for one site.
	 *
	 * @param array<string,mixed> $context Bundle fetch context.
	 * @return array{status:string,payload:array<string,mixed>}
	 */
	public static function resolve( array $context ): array {
		$body      = is_array( $context['body'] ?? null ) ? $context['body'] : array();
		$site_url  = (string) ( $context['site_url'] ?? '' );
		$site_host = strtolower( (string) wp_parse_url( $site_url, PHP_URL_HOST ) );
		$site_host = is_string( $site_host ) ? (string) preg_replace( '/^www\./i', '', $site_host ) : '';

		$api_key = isset( $body['promptWatchApiKey'] ) ? trim( (string) $body['promptWatchApiKey'] ) : '';
		if ( $api_key === '' ) {
			$api_key = Neo_Pulse_App_Secrets::promptwatch_org_api_key();
		}
		if ( $api_key === '' && $site_host !== '' && defined( 'NEO_PULSE_APP_PROMPTWATCH_KEYS_BY_HOST' ) && is_array( NEO_PULSE_APP_PROMPTWATCH_KEYS_BY_HOST ) ) {
			if ( ! empty( NEO_PULSE_APP_PROMPTWATCH_KEYS_BY_HOST[ $site_host ] ) ) {
				$api_key = trim( (string) NEO_PULSE_APP_PROMPTWATCH_KEYS_BY_HOST[ $site_host ] );
			}
		}
		if ( $api_key === '' ) {
			return array(
				'status'  => 'skipped',
				'payload' => array(
					'skipped' => true,
					'reason'  => 'missing_promptwatch_api_key',
					'error'   => 'PromptWatch org API key is not configured.',
				),
			);
		}

		$primary    = is_array( $context['primary'] ?? null ) ? $context['primary'] : array();
		$start_date = trim( (string) ( $primary['startDate'] ?? '' ) );
		$end_date   = trim( (string) ( $primary['endDate'] ?? '' ) );

		$cache_key = 'neo_pulse_pw_report_v9_' . substr( md5( $site_host . '|' . $start_date . '|' . $end_date . '|' . $api_key ), 0, 16 );
		if ( function_exists( 'get_transient' ) ) {
			$cached = get_transient( $cache_key );
			if ( is_array( $cached ) && ! empty( $cached['success'] ) ) {
				return array(
					'status'  => 'ok',
					'payload' => $cached,
				);
			}
		}

		// Discover projects via MCP listProjects (cached 10 min) so an Organization API key automatically matches any client by domain/brand name.
		$projects_cache_key = 'neo_pulse_pw_projects_v1_' . substr( md5( $api_key ), 0, 16 );
		$projects           = function_exists( 'get_transient' ) ? get_transient( $projects_cache_key ) : false;
		if ( ! is_array( $projects ) ) {
			$projects = self::call_mcp_tool_single( $api_key, 1, 'listProjects', array() );
			if ( is_array( $projects ) && function_exists( 'set_transient' ) ) {
				set_transient( $projects_cache_key, $projects, self::CACHE_TTL );
			}
		}
		$matched = is_array( $projects ) ? self::match_project_for_site( $projects, $site_host ) : null;

		$project_id   = '';
		$project_name = '';
		$project_slug = '';
		if ( is_array( $matched ) && ! empty( $matched['id'] ) ) {
			$project_id   = trim( (string) $matched['id'] );
			$project_name = trim( (string) ( $matched['name'] ?? 'PromptWatch' ) );
			$project_slug = trim( (string) ( $matched['slug'] ?? '' ) );
		} elseif ( is_array( $projects ) && ! empty( $projects ) ) {
			return array(
				'status'  => 'skipped',
				'payload' => array(
					'skipped' => true,
					'reason'  => 'promptwatch_project_not_found',
					'error'   => sprintf( 'No PromptWatch project matched site %s.', $site_host ),
				),
			);
		} else {
			$auth = self::api_get_json( '/auth/validate', $api_key );
			if ( is_wp_error( $auth ) || empty( $auth['valid'] ) || empty( $auth['project']['id'] ) ) {
				return array(
					'status'  => 'skipped',
					'payload' => array(
						'skipped' => true,
						'reason'  => 'promptwatch_project_not_found',
						'error'   => sprintf( 'No PromptWatch project matched site %s.', $site_host ),
					),
				);
			}
			$project_id   = trim( (string) $auth['project']['id'] );
			$project_name = trim( (string) ( $auth['project']['name'] ?? 'PromptWatch' ) );
			$project_slug = trim( (string) ( $auth['project']['slug'] ?? '' ) );
			if ( $site_host !== '' && ! self::project_matches_site_host( $project_name, $project_slug, $site_host ) ) {
				return array(
					'status'  => 'skipped',
					'payload' => array(
						'skipped' => true,
						'reason'  => 'promptwatch_project_mismatch',
						'error'   => sprintf( 'PromptWatch project "%s" does not match site %s.', $project_name, $site_host ),
					),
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

		$mcp_results = self::call_mcp_tools_batch(
			$api_key,
			array(
				'summary'          => array( 'name' => 'getResponsesSummary', 'arguments' => $date_args ),
				'sentiment_series' => array( 'name' => 'getSentimentTimeSeries', 'arguments' => $date_args ),
				'citations'        => array( 'name' => 'getSelfCitationFrequency', 'arguments' => $date_args ),
				'sentiment'        => array( 'name' => 'getResponseSentimentDistribution', 'arguments' => $date_args ),
				'competitors'      => array( 'name' => 'getTopCompetitors', 'arguments' => $date_args ),
				'prompts'          => array( 'name' => 'listPrompts', 'arguments' => array( 'projectId' => $project_id, 'page' => 1, 'size' => 50 ) ),
			)
		);

		$mcp_prompts = $mcp_results['prompts'] ?? null;
		if ( is_array( $mcp_prompts ) && isset( $mcp_prompts['prompts'] ) && is_array( $mcp_prompts['prompts'] ) ) {
			$raw_prompts = $mcp_prompts['prompts'];
		} elseif ( is_array( $mcp_prompts ) && isset( $mcp_prompts[0]['prompt'] ) ) {
			$raw_prompts = $mcp_prompts;
		} else {
			$prompts_resp = self::api_get_json( '/prompts?page=1&size=50', $api_key );
			$raw_prompts  = ( ! is_wp_error( $prompts_resp ) && isset( $prompts_resp['prompts'] ) && is_array( $prompts_resp['prompts'] ) )
				? $prompts_resp['prompts']
				: array();
		}

		$summary_data     = is_array( $mcp_results['summary'] ?? null ) ? $mcp_results['summary'] : array();
		$total_responses  = (int) ( $summary_data['totalResponses'] ?? 0 );
		$total_mentions   = (int) ( $summary_data['totalBrandMentions'] ?? 0 );
		$mention_rate_pct = $total_responses > 0 ? round( ( $total_mentions * 100.0 ) / $total_responses, 1 ) : null;

		$sentiment_series = is_array( $mcp_results['sentiment_series'] ?? null ) ? $mcp_results['sentiment_series'] : array();
		$sentiment_score  = self::extract_latest_series_value( $sentiment_series );

		$citations_series  = is_array( $mcp_results['citations'] ?? null ) ? $mcp_results['citations'] : array();
		$website_citations = self::sum_series_values( $citations_series );

		$sentiment_rows = is_array( $mcp_results['sentiment'] ?? null ) ? $mcp_results['sentiment'] : array();
		$sentiment      = self::extract_sentiment_summary( $sentiment_rows );

		$brand_split = self::compute_brand_visibility_split(
			$raw_prompts,
			$project_name,
			(string) ( $context['site_url'] ?? '' )
		);

		$top_prompts = self::extract_top_prompts( $raw_prompts, 5 );
		$competitors = self::extract_top_competitors(
			is_array( $mcp_results['competitors'] ?? null ) ? $mcp_results['competitors'] : array(),
			5
		);

		$payload = array(
			'success'                 => true,
			'projectId'               => $project_id,
			'projectName'             => $project_name,
			'sentimentScore'          => $sentiment_score,
			'brandedVisibilityPct'    => $brand_split['brandedVisibilityPct'],
			'brandedPromptCount'      => $brand_split['brandedPromptCount'],
			'nonBrandedVisibilityPct' => $brand_split['nonBrandedVisibilityPct'],
			'nonBrandedPromptCount'   => $brand_split['nonBrandedPromptCount'],
			'totalResponses'          => $total_responses,
			'totalMentions'           => $total_mentions,
			'mentionRatePct'          => $mention_rate_pct,
			'websiteCitations'        => $website_citations,
			'sentiment'               => $sentiment,
			'topPrompts'              => $top_prompts,
			'brandedPrompts'          => $brand_split['brandedPrompts'],
			'nonBrandedPrompts'       => $brand_split['nonBrandedPrompts'],
			'competitors'             => $competitors,
		);

		$has_data = ( $total_responses > 0 || $sentiment_score !== null || $website_citations > 0 || ! empty( $top_prompts ) );
		if ( $has_data && function_exists( 'set_transient' ) ) {
			set_transient( $cache_key, $payload, self::CACHE_TTL );
		}

		return array(
			'status'  => 'ok',
			'payload' => $payload,
		);
	}

	/**
	 * Resolve PromptWatch API key + matched project for a site context (shared by weekly progress).
	 *
	 * @param array<string,mixed> $context Bundle / white-label fetch context.
	 * @return array{ok:true,apiKey:string,projectId:string,projectName:string,projectSlug:string}|array{ok:false,status:string,payload:array<string,mixed>}
	 */
	public static function resolve_project_and_key( array $context ): array {
		$body      = is_array( $context['body'] ?? null ) ? $context['body'] : array();
		$site_url  = (string) ( $context['site_url'] ?? '' );
		$site_host = strtolower( (string) wp_parse_url( $site_url, PHP_URL_HOST ) );
		$site_host = is_string( $site_host ) ? (string) preg_replace( '/^www\./i', '', $site_host ) : '';

		$api_key = isset( $body['promptWatchApiKey'] ) ? trim( (string) $body['promptWatchApiKey'] ) : '';
		if ( $api_key === '' ) {
			$api_key = Neo_Pulse_App_Secrets::promptwatch_org_api_key();
		}
		if ( $api_key === '' && $site_host !== '' && defined( 'NEO_PULSE_APP_PROMPTWATCH_KEYS_BY_HOST' ) && is_array( NEO_PULSE_APP_PROMPTWATCH_KEYS_BY_HOST ) ) {
			if ( ! empty( NEO_PULSE_APP_PROMPTWATCH_KEYS_BY_HOST[ $site_host ] ) ) {
				$api_key = trim( (string) NEO_PULSE_APP_PROMPTWATCH_KEYS_BY_HOST[ $site_host ] );
			}
		}
		if ( $api_key === '' ) {
			return array(
				'ok'      => false,
				'status'  => 'skipped',
				'payload' => array(
					'skipped' => true,
					'reason'  => 'missing_promptwatch_api_key',
					'error'   => 'PromptWatch org API key is not configured.',
				),
			);
		}

		$projects_cache_key = 'neo_pulse_pw_projects_v1_' . substr( md5( $api_key ), 0, 16 );
		$projects           = function_exists( 'get_transient' ) ? get_transient( $projects_cache_key ) : false;
		if ( ! is_array( $projects ) ) {
			$projects = self::call_mcp_tool_single( $api_key, 1, 'listProjects', array() );
			if ( is_array( $projects ) && function_exists( 'set_transient' ) ) {
				set_transient( $projects_cache_key, $projects, self::CACHE_TTL );
			}
		}
		$matched = is_array( $projects ) ? self::match_project_for_site( $projects, $site_host ) : null;

		$project_id   = '';
		$project_name = '';
		$project_slug = '';
		if ( is_array( $matched ) && ! empty( $matched['id'] ) ) {
			$project_id   = trim( (string) $matched['id'] );
			$project_name = trim( (string) ( $matched['name'] ?? 'PromptWatch' ) );
			$project_slug = trim( (string) ( $matched['slug'] ?? '' ) );
		} elseif ( is_array( $projects ) && ! empty( $projects ) ) {
			return array(
				'ok'      => false,
				'status'  => 'skipped',
				'payload' => array(
					'skipped' => true,
					'reason'  => 'promptwatch_project_not_found',
					'error'   => sprintf( 'No PromptWatch project matched site %s.', $site_host ),
				),
			);
		} else {
			$auth = self::api_get_json( '/auth/validate', $api_key );
			if ( is_wp_error( $auth ) || empty( $auth['valid'] ) || empty( $auth['project']['id'] ) ) {
				return array(
					'ok'      => false,
					'status'  => 'skipped',
					'payload' => array(
						'skipped' => true,
						'reason'  => 'promptwatch_project_not_found',
						'error'   => sprintf( 'No PromptWatch project matched site %s.', $site_host ),
					),
				);
			}
			$project_id   = trim( (string) $auth['project']['id'] );
			$project_name = trim( (string) ( $auth['project']['name'] ?? 'PromptWatch' ) );
			$project_slug = trim( (string) ( $auth['project']['slug'] ?? '' ) );
			if ( $site_host !== '' && ! self::project_matches_site_host( $project_name, $project_slug, $site_host ) ) {
				return array(
					'ok'      => false,
					'status'  => 'skipped',
					'payload' => array(
						'skipped' => true,
						'reason'  => 'promptwatch_project_mismatch',
						'error'   => sprintf( 'PromptWatch project "%s" does not match site %s.', $project_name, $site_host ),
					),
				);
			}
		}

		return array(
			'ok'          => true,
			'apiKey'      => $api_key,
			'projectId'   => $project_id,
			'projectName' => $project_name,
			'projectSlug' => $project_slug,
		);
	}

	/**
	 * Public MCP batch wrapper for companion classes.
	 *
	 * @param string                                                   $api_key
	 * @param array<string,array{name:string,arguments:array<string,mixed>}> $calls
	 * @return array<string,mixed>
	 */
	public static function mcp_tools_batch( string $api_key, array $calls ): array {
		return self::call_mcp_tools_batch( $api_key, $calls );
	}

	/**
	 * Execute multiple PromptWatch MCP tools/call requests in rate-limit-safe parallel waves via curl_multi.
	 * PromptWatch enforces a 10 req/s limit; chunking at 6 per wave with a 1.1s gap prevents 429 drops.
	 *
	 * @param string                                                   $api_key
	 * @param array<string,array{name:string,arguments:array<string,mixed>}> $calls
	 * @return array<string,mixed>
	 */
	private static function call_mcp_tools_batch( string $api_key, array $calls ): array {
		$results = array();
		if ( ! function_exists( 'curl_multi_init' ) || ! function_exists( 'curl_init' ) ) {
			$id = 1;
			foreach ( $calls as $key => $spec ) {
				$results[ $key ] = self::call_mcp_tool_single( $api_key, $id++, $spec['name'], $spec['arguments'] );
			}
			return $results;
		}

		$waves = array_chunk( $calls, 4, true );
		$total = count( $waves );
		$id    = 1;

		foreach ( $waves as $wave_idx => $wave ) {
			$mh      = curl_multi_init();
			$handles = array();

			foreach ( $wave as $key => $spec ) {
				$body = wp_json_encode(
					array(
						'jsonrpc' => '2.0',
						'id'      => $id++,
						'method'  => 'tools/call',
						'params'  => array(
							'name'      => $spec['name'],
							'arguments' => (object) $spec['arguments'],
						),
					)
				);
				$ch = curl_init( self::MCP_URL );
				curl_setopt_array(
					$ch,
					array(
						CURLOPT_POST           => true,
						CURLOPT_POSTFIELDS     => $body,
						CURLOPT_RETURNTRANSFER => true,
						CURLOPT_TIMEOUT        => 20,
						CURLOPT_HTTPHEADER     => array(
							'Content-Type: application/json',
							'Accept: application/json, text/event-stream',
							'Authorization: Bearer ' . $api_key,
						),
					)
				);
				curl_multi_add_handle( $mh, $ch );
				$handles[ $key ] = $ch;
			}

			$running = null;
			do {
				$status = curl_multi_exec( $mh, $running );
				if ( $running && CURLM_OK === $status ) {
					curl_multi_select( $mh, 0.2 );
				}
			} while ( $running > 0 && CURLM_OK === $status );

			foreach ( $handles as $key => $ch ) {
				$raw  = curl_multi_getcontent( $ch );
				$code = (int) curl_getinfo( $ch, CURLINFO_HTTP_CODE );
				curl_multi_remove_handle( $mh, $ch );
				curl_close( $ch );
				$results[ $key ] = ( $code >= 200 && $code < 300 && is_string( $raw ) )
					? self::parse_mcp_sse_json( $raw )
					: null;
			}
			curl_multi_close( $mh );

			if ( $wave_idx + 1 < $total ) {
				usleep( 1100000 );
			}
		}

		return $results;
	}

	/**
	 * @param array<string,mixed> $arguments
	 * @return mixed
	 */
	private static function call_mcp_tool_single( string $api_key, int $id, string $name, array $arguments ) {
		$response = wp_remote_post(
			self::MCP_URL,
			array(
				'timeout' => 20,
				'headers' => array(
					'Content-Type'  => 'application/json',
					'Accept'        => 'application/json, text/event-stream',
					'Authorization' => 'Bearer ' . $api_key,
				),
				'body'    => wp_json_encode(
					array(
						'jsonrpc' => '2.0',
						'id'      => $id,
						'method'  => 'tools/call',
						'params'  => array(
							'name'      => $name,
							'arguments' => (object) $arguments,
						),
					)
				),
			)
		);
		if ( is_wp_error( $response ) ) {
			return null;
		}
		$code = (int) wp_remote_retrieve_response_code( $response );
		if ( $code < 200 || $code >= 300 ) {
			return null;
		}
		return self::parse_mcp_sse_json( (string) wp_remote_retrieve_body( $response ) );
	}

	/**
	 * Extract the parsed JSON payload from an MCP SSE (`event: message\ndata: ...`) or JSON-RPC response.
	 *
	 * @return mixed
	 */
	private static function parse_mcp_sse_json( string $raw ) {
		$json_line = trim( $raw );
		foreach ( preg_split( '/\r?\n/', $raw ) as $line ) {
			if ( str_starts_with( $line, 'data: ' ) ) {
				$json_line = trim( substr( $line, 6 ) );
				break;
			}
		}
		$outer = json_decode( $json_line, true );
		if ( ! is_array( $outer ) || ! empty( $outer['result']['isError'] ) ) {
			return null;
		}
		$text = $outer['result']['content'][0]['text'] ?? null;
		if ( ! is_string( $text ) || trim( $text ) === '' ) {
			return null;
		}
		$inner = json_decode( $text, true );
		return is_array( $inner ) ? $inner : null;
	}

	/**
	 * @return array<string,mixed>|WP_Error
	 */
	private static function api_get_json( string $path, string $api_key ) {
		$response = wp_remote_get(
			self::API_BASE . $path,
			array(
				'timeout' => 20,
				'headers' => array(
					'X-API-Key' => $api_key,
					'Accept'    => 'application/json',
				),
			)
		);
		if ( is_wp_error( $response ) ) {
			return $response;
		}
		$code = (int) wp_remote_retrieve_response_code( $response );
		$data = json_decode( (string) wp_remote_retrieve_body( $response ), true );
		if ( $code < 200 || $code >= 300 || ! is_array( $data ) ) {
			return new WP_Error( 'promptwatch_http', 'PromptWatch HTTP ' . $code );
		}
		return $data;
	}

	/**
	 * @param array<int,mixed> $series
	 */
	private static function extract_latest_series_value( array $series ): ?float {
		$latest = null;
		foreach ( $series as $point ) {
			if ( is_array( $point ) && isset( $point['value'] ) && is_numeric( $point['value'] ) ) {
				$latest = round( (float) $point['value'], 1 );
			}
		}
		return $latest;
	}

	/**
	 * @param array<int,mixed> $series
	 */
	private static function sum_series_values( array $series ): int {
		$sum = 0;
		foreach ( $series as $point ) {
			if ( is_array( $point ) && isset( $point['value'] ) && is_numeric( $point['value'] ) ) {
				$sum += (int) round( (float) $point['value'] );
			}
		}
		return $sum;
	}

	/**
	 * @param array<int,mixed> $rows
	 * @return array{positive:int,neutral:int,negative:int}|null
	 */
	private static function extract_sentiment_summary( array $rows ): ?array {
		$pos = 0;
		$neu = 0;
		$neg = 0;
		foreach ( $rows as $row ) {
			if ( ! is_array( $row ) ) {
				continue;
			}
			$label = strtolower( trim( (string) ( $row['sentiment'] ?? $row['label'] ?? '' ) ) );
			$count = (int) ( $row['count'] ?? $row['value'] ?? 0 );
			if ( $count <= 0 ) {
				continue;
			}
			if ( str_contains( $label, 'pos' ) ) {
				$pos += $count;
			} elseif ( str_contains( $label, 'neg' ) ) {
				$neg += $count;
			} elseif ( str_contains( $label, 'neu' ) ) {
				$neu += $count;
			}
		}
		if ( $pos + $neu + $neg === 0 ) {
			return null;
		}
		return array(
			'positive' => $pos,
			'neutral'  => $neu,
			'negative' => $neg,
		);
	}

	/**
	 * Match a PromptWatch project from listProjects by website domain first, then brand name/slug.
	 *
	 * @param array<int,mixed> $projects
	 * @return array<string,mixed>|null
	 */
	private static function match_project_for_site( array $projects, string $site_host ): ?array {
		if ( $site_host === '' ) {
			return null;
		}
		foreach ( $projects as $proj ) {
			if ( ! is_array( $proj ) ) {
				continue;
			}
			$web = strtolower( (string) wp_parse_url( (string) ( $proj['website'] ?? '' ), PHP_URL_HOST ) );
			$web = (string) preg_replace( '/^www\./i', '', $web );
			if ( $web !== '' && $web === $site_host ) {
				return $proj;
			}
		}
		foreach ( $projects as $proj ) {
			if ( ! is_array( $proj ) ) {
				continue;
			}
			$name = trim( (string) ( $proj['name'] ?? '' ) );
			$slug = trim( (string) ( $proj['slug'] ?? '' ) );
			if ( self::project_matches_site_host( $name, $slug, $site_host ) ) {
				return $proj;
			}
		}
		return null;
	}

	/**
	 * Ensure a PromptWatch project belongs to the requested client site host (prevents cross-client leaks).
	 */
	private static function project_matches_site_host( string $project_name, string $project_slug, string $site_host ): bool {
		$stem       = strtolower( (string) preg_replace( '/\.[a-z]{2,}$/i', '', $site_host ) );
		$stem_alnum = (string) preg_replace( '/[^a-z0-9]+/', '', $stem );
		$name_alnum = strtolower( (string) preg_replace( '/[^a-z0-9]+/', '', $project_name ) );
		$slug_alnum = strtolower( (string) preg_replace( '/[^a-z0-9]+/', '', $project_slug ) );
		if ( $stem_alnum === '' || ( $name_alnum === '' && $slug_alnum === '' ) ) {
			return true;
		}
		if (
			str_contains( $name_alnum, $stem_alnum ) ||
			str_contains( $slug_alnum, $stem_alnum ) ||
			str_contains( $stem_alnum, $name_alnum ) ||
			( $slug_alnum !== '' && str_contains( $stem_alnum, $slug_alnum ) )
		) {
			return true;
		}
		// Token overlap fallback (e.g. "Blind Magic Window Coverings" vs "blindmagic").
		$words = array_values( array_filter( preg_split( '/[^a-z0-9]+/', strtolower( $project_name ) ) ?: array() ) );
		$prefix = '';
		foreach ( array_slice( $words, 0, 2 ) as $w ) {
			$prefix .= $w;
		}
		return strlen( $prefix ) >= 5 && str_contains( $stem_alnum, $prefix );
	}

	/**
	 * Split active tracked prompts into Branded vs Non-Branded AI visibility averages.
	 *
	 * @param array<int,mixed> $raw_prompts
	 * @return array{brandedVisibilityPct:?float,brandedPromptCount:int,nonBrandedVisibilityPct:?float,nonBrandedPromptCount:int}
	 */
	private static function compute_brand_visibility_split( array $raw_prompts, string $project_name, string $site_url ): array {
		$brand_needles = array();
		$clean_name    = strtolower( trim( (string) preg_replace( '/[^a-z0-9\s]+/i', ' ', $project_name ) ) );
		if ( $clean_name !== '' ) {
			$brand_needles[] = $clean_name;
			$words           = array_values( array_filter( preg_split( '/\s+/', $clean_name ) ?: array() ) );
			if ( count( $words ) >= 2 ) {
				$brand_needles[] = $words[0] . ' ' . $words[1];
			}
		}
		$host = strtolower( (string) wp_parse_url( $site_url, PHP_URL_HOST ) );
		$host = (string) preg_replace( '/^www\./i', '', $host );
		$stem = (string) preg_replace( '/\.[a-z]{2,}$/i', '', $host );
		if ( strlen( $stem ) >= 4 ) {
			$brand_needles[] = $stem;
		}
		$brand_needles = array_values( array_unique( array_filter( $brand_needles ) ) );

		$branded_sum        = 0.0;
		$branded_count      = 0;
		$non_branded_sum    = 0.0;
		$non_branded_count  = 0;
		$branded_rows       = array();
		$non_branded_rows   = array();

		foreach ( $raw_prompts as $row ) {
			if ( ! is_array( $row ) ) {
				continue;
			}
			if ( array_key_exists( 'isActive', $row ) && ! $row['isActive'] ) {
				continue;
			}
			$raw_vis = $row['averageVisibilityScore'] ?? $row['averageVisibility'] ?? $row['visibility'] ?? null;
			if ( $raw_vis === null || ! is_numeric( $raw_vis ) ) {
				continue;
			}
			$vis       = (float) $raw_vis;
			$orig_text = trim( (string) ( $row['prompt'] ?? '' ) );
			$text      = strtolower( $orig_text );
			$intent    = strtoupper( trim( (string) ( $row['intent'] ?? '' ) ) );
			$volume    = isset( $row['volume'] ) && is_numeric( $row['volume'] ) ? (int) $row['volume'] : 0;
			if ( $text === '' ) {
				continue;
			}
			$is_branded = ( $intent === 'BRANDED' );
			if ( ! $is_branded ) {
				foreach ( $brand_needles as $needle ) {
					if ( str_contains( $text, $needle ) ) {
						$is_branded = true;
						break;
					}
				}
			}
			$entry = array(
				'prompt'     => $orig_text,
				'visibility' => round( $vis, 1 ),
				'volume'     => $volume,
				'intent'     => $intent,
			);
			if ( $is_branded ) {
				$branded_sum += $vis;
				$branded_count++;
				if ( $vis > 0 ) {
					$branded_rows[] = $entry;
				}
			} else {
				$non_branded_sum += $vis;
				$non_branded_count++;
				if ( $vis > 0 ) {
					$non_branded_rows[] = $entry;
				}
			}
		}

		$sort_fn = static function ( array $a, array $b ): int {
			if ( $b['visibility'] !== $a['visibility'] ) {
				return $b['visibility'] <=> $a['visibility'];
			}
			return $b['volume'] <=> $a['volume'];
		};
		usort( $branded_rows, $sort_fn );
		usort( $non_branded_rows, $sort_fn );

		return array(
			'brandedVisibilityPct'    => $branded_count > 0 ? round( $branded_sum / $branded_count, 1 ) : null,
			'brandedPromptCount'      => $branded_count,
			'nonBrandedVisibilityPct' => $non_branded_count > 0 ? round( $non_branded_sum / $non_branded_count, 1 ) : null,
			'nonBrandedPromptCount'   => $non_branded_count,
			'brandedPrompts'          => array_slice( $branded_rows, 0, 5 ),
			'nonBrandedPrompts'       => array_slice( $non_branded_rows, 0, 5 ),
		);
	}

	/**
	 * @param array<int,mixed> $raw_prompts
	 * @return array<int,array{prompt:string,visibility:float,volume:int,intent:string}>
	 */
	private static function extract_top_prompts( array $raw_prompts, int $limit ): array {
		$rows = array();
		foreach ( $raw_prompts as $row ) {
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
			$vis     = ( $raw_vis !== null && is_numeric( $raw_vis ) )
				? round( (float) $raw_vis, 1 )
				: 0.0;
			if ( $vis <= 0 ) {
				continue;
			}
			$rows[] = array(
				'prompt'     => $text,
				'visibility' => $vis,
				'volume'     => isset( $row['volume'] ) && is_numeric( $row['volume'] ) ? (int) $row['volume'] : 0,
				'intent'     => trim( (string) ( $row['intent'] ?? '' ) ),
			);
		}
		usort(
			$rows,
			static function ( array $a, array $b ): int {
				if ( $b['visibility'] !== $a['visibility'] ) {
					return $b['visibility'] <=> $a['visibility'];
				}
				return $b['volume'] <=> $a['volume'];
			}
		);
		return array_slice( $rows, 0, $limit );
	}

	/**
	 * @param array<int,mixed> $raw_competitors
	 * @return array<int,array{name:string,mentions:int,sharePct:int}>
	 */
	private static function extract_top_competitors( array $raw_competitors, int $limit ): array {
		$rows = array();
		foreach ( $raw_competitors as $row ) {
			if ( ! is_array( $row ) ) {
				continue;
			}
			$name = trim( (string) ( $row['competitor'] ?? $row['name'] ?? '' ) );
			if ( $name === '' ) {
				continue;
			}
			$mentions = (int) ( $row['count'] ?? $row['mentions'] ?? 0 );
			$share    = (int) round( (float) ( $row['percentage'] ?? $row['sharePct'] ?? 0 ) );
			if ( $mentions <= 0 && $share <= 0 ) {
				continue;
			}
			$rows[] = array(
				'name'     => $name,
				'mentions' => $mentions,
				'sharePct' => $share,
			);
		}
		return array_slice( $rows, 0, $limit );
	}
}
