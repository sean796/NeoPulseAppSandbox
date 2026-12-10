<?php
/**
 * Binds one task to one measurable neo-pulse-seo-data metric.
 *
 * The server builds a candidate inventory from the same payload the Tasks tab renders. An OpenRouter
 * agent picks a candidate id (strict json_schema enum). PHP validates the pick and stores the binding
 * plus a baseline on the task payload. Resolution against later repo data lives in
 * Neo_Pulse_App_Task_Stat_Resolver.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Task_Stat_Correlator {

	const MODEL               = 'google/gemini-2.5-flash-lite';
	const CHAT_URL            = 'https://openrouter.ai/api/v1/chat/completions';
	const BASELINE_DAYS  = 28;
	const MAX_GOAL_CHARS = 300;

	/**
	 * Metric catalogue. perDay metrics are counts that scale with window length, so they are compared
	 * as daily averages. Rates (position, visibility) are compared as-is.
	 */
	const METRICS = array(
		'clicks'     => array( 'label' => 'Clicks', 'perDay' => true, 'lowerIsBetter' => false ),
		'impressions' => array( 'label' => 'Impressions', 'perDay' => true, 'lowerIsBetter' => false ),
		'sessions'   => array( 'label' => 'Sessions', 'perDay' => true, 'lowerIsBetter' => false ),
		'leads'      => array( 'label' => 'Leads', 'perDay' => true, 'lowerIsBetter' => false ),
		'position'   => array( 'label' => 'Avg position', 'perDay' => false, 'lowerIsBetter' => true ),
		'visibility' => array( 'label' => 'AI visibility', 'perDay' => false, 'lowerIsBetter' => false ),
	);

	/**
	 * Correlate one task. Idempotent: an existing binding is returned unchanged.
	 *
	 * @return array{ok:bool,status?:string,error?:string,trackedStat?:array<string,mixed>}
	 */
	public static function correlate_task( int $team_id, int $task_id, bool $force = false ): array {
		$task = Neo_Pulse_App_Tasks_Store::get_task( $team_id, $task_id );
		if ( ! is_array( $task ) ) {
			return array( 'ok' => false, 'error' => 'Task not found' );
		}
		$payload = is_array( $task['payload'] ?? null ) ? $task['payload'] : array();
		if ( ! $force && is_array( $payload['trackedStat'] ?? null ) ) {
			return array( 'ok' => true, 'status' => 'existing', 'trackedStat' => $payload['trackedStat'] );
		}

		$site_id = (string) ( $task['wordpressSiteId'] ?? '' );
		if ( $site_id === '' ) {
			return array( 'ok' => true, 'status' => 'no_site' );
		}
		$site = Neo_Pulse_App_Organic_Dashboard_White_Label::find_site_for_read_api( null, $site_id, null );
		if ( ! is_array( $site ) ) {
			return array( 'ok' => false, 'error' => 'Site not found for task' );
		}

		$dates      = self::baseline_window();
		$body       = Neo_Pulse_App_Organic_Dashboard_White_Label::resolve_client_payload( $site, $dates, array(), false, 'tasks' );
		$candidates = self::candidates( $body, $payload );
		if ( array() === $candidates ) {
			return array( 'ok' => true, 'status' => 'no_repo_metrics' );
		}

		try {
			$pick = self::ask_agent( $task, $payload, $candidates );
		} catch ( Exception $e ) {
			return array( 'ok' => false, 'error' => $e->getMessage() );
		}
		if ( ! $pick['hasStat'] ) {
			return array( 'ok' => true, 'status' => 'no_match' );
		}

		$candidate = $candidates[ $pick['candidateId'] ] ?? null;
		if ( ! is_array( $candidate ) ) {
			return array( 'ok' => false, 'error' => 'Agent returned an unknown candidate id' );
		}

		$tracked = array(
			'source'        => $candidate['source'],
			'target'        => $candidate['target'],
			'targets'       => $candidate['targets'] ?? null,
			'metric'        => $candidate['metric'],
			'label'         => $candidate['label'],
			'goalText'      => $pick['goalText'],
			'perDay'        => $candidate['perDay'],
			'lowerIsBetter' => $candidate['lowerIsBetter'],
			'baseline'      => array(
				'value'       => self::normalize( $candidate['raw'], $candidate['perDay'], self::window_days( $dates ) ),
				'days'        => self::window_days( $dates ),
				'windowStart' => $dates['startDate'],
				'windowEnd'   => $dates['endDate'],
				'recordedAt'  => gmdate( 'c' ),
			),
		);

		$payload['trackedStat'] = $tracked;
		if ( ! self::save_payload( $team_id, $task_id, $payload ) ) {
			return array( 'ok' => false, 'error' => 'Could not save task stat binding' );
		}
		if ( class_exists( 'Neo_Pulse_App_Tasks_Repo_Sync' ) ) {
			Neo_Pulse_App_Tasks_Repo_Sync::sync_sites_quiet( Neo_Pulse_App_Tasks_Repo_Sync::site_ids_for_payload( $payload ) );
		}
		return array( 'ok' => true, 'status' => 'bound', 'trackedStat' => $tracked );
	}

	/**
	 * Candidate metrics from one resolve_client_payload body. Keys are candidate ids (c1, c2, ...).
	 *
	 * @param array<string,mixed> $body
	 * @return array<string,array{source:string,target:string,metric:string,label:string,raw:float,perDay:bool,lowerIsBetter:bool,details:string}>
	 */
	public static function candidates( array $body, array $payload = array() ): array {
		$out      = array();
		$gsc      = is_array( $body['gsc'] ?? null ) ? $body['gsc'] : array();
		$stats    = is_array( $gsc['stats'] ?? null ) ? $gsc['stats'] : array();
		$top_rows = self::rows( $gsc['topPages'] ?? null );

		$task_urls = self::task_urls( $payload );
		if ( array() !== $task_urls ) {
			$by_url = array();
			foreach ( $top_rows as $row ) {
				$p = rtrim( strtolower( trim( (string) ( $row['page'] ?? '' ) ) ), '/' );
				if ( $p !== '' ) {
					$by_url[ $p ] = $row;
				}
			}
			$sum_clicks = 0.0;
			$sum_impr   = 0.0;
			$matched    = 0;
			foreach ( $task_urls as $u ) {
				$key = rtrim( strtolower( $u ), '/' );
				if ( isset( $by_url[ $key ] ) ) {
					$sum_clicks += (float) ( $by_url[ $key ]['clicks'] ?? 0 );
					$sum_impr   += (float) ( $by_url[ $key ]['impressions'] ?? 0 );
					$matched++;
				}
			}
			$target_label = count( $task_urls ) === 1 ? $task_urls[0] : count( $task_urls ) . ' created pages';
			$detail       = $matched . '/' . count( $task_urls ) . ' in GSC · ' . (int) $sum_impr . ' impressions';
			self::add( $out, 'gsc_pages', $target_label, 'impressions', $sum_impr, $detail, $task_urls );
			self::add( $out, 'gsc_pages', $target_label, 'clicks', $sum_clicks, $detail, $task_urls );
		}

		foreach ( $top_rows as $row ) {
			$page = trim( (string) ( $row['page'] ?? '' ) );
			if ( $page === '' ) {
				continue;
			}
			$impressions = (int) ( $row['impressions'] ?? 0 );
			self::add( $out, 'gsc_page', $page, 'clicks', (float) ( $row['clicks'] ?? 0 ), $impressions . ' impressions' );
			self::add( $out, 'gsc_page', $page, 'impressions', (float) $impressions, $impressions . ' impressions' );
			self::add( $out, 'gsc_page', $page, 'position', (float) ( $row['position'] ?? 0 ), $impressions . ' impressions' );
		}

		foreach ( self::rows( $stats['topKeywords'] ?? null ) as $row ) {
			$query = trim( (string) ( $row['query'] ?? '' ) );
			if ( $query === '' ) {
				continue;
			}
			$impressions = (int) ( $row['currentImpressions'] ?? 0 );
			self::add( $out, 'gsc_query', $query, 'clicks', (float) ( $row['currentClicks'] ?? 0 ), $impressions . ' impressions' );
			self::add( $out, 'gsc_query', $query, 'impressions', (float) $impressions, $impressions . ' impressions' );
			self::add( $out, 'gsc_query', $query, 'position', (float) ( $row['currentRanking'] ?? 0 ), $impressions . ' impressions' );
		}

		$period = is_array( $stats['currentPeriod'] ?? null ) ? $stats['currentPeriod'] : array();
		if ( isset( $period['clicks'] ) ) {
			self::add( $out, 'gsc_site', 'site', 'clicks', (float) $period['clicks'], (int) ( $period['impressions'] ?? 0 ) . ' impressions' );
			self::add( $out, 'gsc_site', 'site', 'impressions', (float) ( $period['impressions'] ?? 0 ), (int) ( $period['impressions'] ?? 0 ) . ' impressions' );
		}

		$ga4 = is_array( $body['ga4'] ?? null ) ? $body['ga4'] : array();
		if ( isset( $ga4['totals']['sessions'] ) ) {
			self::add( $out, 'ga4_site', 'site', 'sessions', (float) $ga4['totals']['sessions'], 'organic sessions' );
		}

		$pw = is_array( $body['promptwatch'] ?? null ) ? $body['promptwatch'] : array();
		if ( isset( $pw['visibilityPct'] ) ) {
			self::add( $out, 'promptwatch_site', 'site', 'visibility', (float) $pw['visibilityPct'], 'AI answer visibility %' );
		}

		$ndus = is_array( $body['ndusLeads']['primary'] ?? null ) ? $body['ndusLeads']['primary'] : array();
		if ( isset( $ndus['leads'] ) ) {
			self::add( $out, 'ndus_leads', 'site', 'leads', (float) $ndus['leads'], 'organic and GBP leads' );
		}

		return $out;
	}

	public static function normalize( float $raw, bool $per_day, int $days ): float {
		return $per_day && $days > 0 ? $raw / $days : $raw;
	}

	/** @param array{startDate:string,endDate:string} $period */
	public static function window_days( array $period ): int {
		$start = strtotime( $period['startDate'] . ' UTC' );
		$end   = strtotime( $period['endDate'] . ' UTC' );
		return (int) round( ( $end - $start ) / DAY_IN_SECONDS ) + 1;
	}

	/** @return array{startDate:string,endDate:string} */
	public static function baseline_window(): array {
		$end   = gmdate( 'Y-m-d', strtotime( gmdate( 'Y-m-d' ) . ' UTC' ) - DAY_IN_SECONDS );
		$start = gmdate( 'Y-m-d', strtotime( $end . ' UTC' ) - ( self::BASELINE_DAYS - 1 ) * DAY_IN_SECONDS );
		return array( 'startDate' => $start, 'endDate' => $end );
	}

	/**
	 * @param array<string,array<string,mixed>> $out
	 */
	private static function add( array &$out, string $source, string $target, string $metric, float $raw, string $details, ?array $targets = null ): void {
		$meta = self::METRICS[ $metric ];
		$row  = array(
			'source'        => $source,
			'target'        => $target,
			'metric'        => $metric,
			'label'         => $meta['label'] . ' · ' . ( $target === 'site' ? 'Whole site' : $target ),
			'raw'           => $raw,
			'perDay'        => $meta['perDay'],
			'lowerIsBetter' => $meta['lowerIsBetter'],
			'details'       => $details,
		);
		if ( is_array( $targets ) && array() !== $targets ) {
			$row['targets'] = $targets;
		}
		$out[ 'c' . ( count( $out ) + 1 ) ] = $row;
	}

	/** @return list<string> */
	private static function task_urls( array $payload ): array {
		$urls = array();
		foreach ( is_array( $payload['links'] ?? null ) ? $payload['links'] : array() as $link ) {
			if ( is_array( $link ) ) {
				$u = trim( (string) ( $link['url'] ?? '' ) );
				if ( str_starts_with( $u, 'http://' ) || str_starts_with( $u, 'https://' ) ) {
					$urls[] = $u;
				}
			}
		}
		foreach ( is_array( $payload['executionPayload']['targetUrls'] ?? null ) ? $payload['executionPayload']['targetUrls'] : array() as $u ) {
			$u = trim( (string) $u );
			if ( str_starts_with( $u, 'http://' ) || str_starts_with( $u, 'https://' ) ) {
				$urls[] = $u;
			}
		}
		return array_values( array_unique( $urls ) );
	}

	/** @return list<array<string,mixed>> */
	private static function rows( $value ): array {
		return is_array( $value ) ? array_values( array_filter( $value, 'is_array' ) ) : array();
	}

	/**
	 * @param array<string,mixed> $task
	 * @param array<string,mixed> $payload
	 * @param array<string,array<string,mixed>> $candidates
	 * @return array{hasStat:bool,candidateId:?string,goalText:string}
	 */
	private static function ask_agent( array $task, array $payload, array $candidates ): array {
		$key = trim( Neo_Pulse_App_Secrets::openrouter_api_key() );
		if ( $key === '' ) {
			throw new Exception( 'OpenRouter key is not configured' );
		}

		$lines = array();
		foreach ( $candidates as $id => $c ) {
			$lines[] = sprintf( '%s | %s | %s | %s | current %s | %s', $id, $c['source'], $c['target'], $c['metric'], round( (float) $c['raw'], 2 ), $c['details'] );
		}
		$targets = is_array( $payload['executionPayload']['targetUrls'] ?? null ) ? implode( ', ', array_map( 'strval', $payload['executionPayload']['targetUrls'] ) ) : '';
		$links   = array();
		foreach ( is_array( $payload['links'] ?? null ) ? $payload['links'] : array() as $link ) {
			if ( is_array( $link ) && trim( (string) ( $link['url'] ?? '' ) ) !== '' ) {
				$links[] = trim( (string) ( $link['label'] ?? '' ) ) . ' (' . trim( (string) $link['url'] ) . ')';
			}
		}
		$user    = "Task title: " . (string) ( $task['title'] ?? '' ) . "\n"
			. 'Task description: ' . mb_substr( (string) ( $task['description'] ?? '' ), 0, 1200 ) . "\n"
			. 'Target URLs: ' . ( $targets !== '' ? $targets : 'none' ) . "\n"
			. 'Task links: ' . ( array() === $links ? 'none' : implode( '; ', array_slice( $links, 0, 30 ) ) ) . "\n\n"
			. "Candidates (id | source | target | metric | current repo value | detail):\n" . implode( "\n", $lines );

		$schema = array(
			'name'   => 'task_stat_binding',
			'strict' => true,
			'schema' => array(
				'type'                 => 'object',
				'additionalProperties' => false,
				'required'             => array( 'hasStat', 'candidateId', 'goalText' ),
				'properties'           => array(
					'hasStat'     => array( 'type' => 'boolean' ),
					'candidateId' => array( 'type' => array( 'string', 'null' ), 'enum' => array_merge( array_keys( $candidates ), array( null ) ) ),
					'goalText'    => array( 'type' => 'string' ),
				),
			),
		);

		$response = wp_remote_post(
			self::CHAT_URL,
			array(
				'timeout' => 60,
				'headers' => Neo_Pulse_App_Openrouter_Attribution::request_headers( $key ),
				'body'    => wp_json_encode(
					Neo_Pulse_App_Openrouter_Attribution::with_external_user(
						array(
							'model'           => self::MODEL,
							'temperature'     => 0,
							'max_tokens'      => 800,
							'response_format' => array( 'type' => 'json_schema', 'json_schema' => $schema ),
							'messages'        => array(
								array( 'role' => 'system', 'content' => self::system_prompt() ),
								array( 'role' => 'user', 'content' => $user ),
							),
						)
					)
				),
			)
		);
		if ( is_wp_error( $response ) ) {
			throw new Exception( $response->get_error_message() );
		}
		$code = (int) wp_remote_retrieve_response_code( $response );
		$json = json_decode( (string) wp_remote_retrieve_body( $response ), true );
		if ( $code < 200 || $code >= 300 || ! is_array( $json ) ) {
			throw new Exception( 'OpenRouter returned HTTP ' . $code );
		}
		$content = json_decode( (string) ( $json['choices'][0]['message']['content'] ?? '' ), true );
		if ( ! is_array( $content ) || ! is_bool( $content['hasStat'] ?? null ) || ! is_string( $content['goalText'] ?? null ) ) {
			throw new Exception( 'Task stat agent returned an invalid shape' );
		}
		$candidate_id = $content['candidateId'] ?? null;
		if ( $content['hasStat'] && ( ! is_string( $candidate_id ) || trim( $candidate_id ) === '' ) ) {
			throw new Exception( 'Task stat agent set hasStat without a candidate' );
		}
		$goal = trim( mb_substr( $content['goalText'], 0, self::MAX_GOAL_CHARS ) );
		if ( $content['hasStat'] && $goal === '' ) {
			throw new Exception( 'Task stat agent returned an empty goal' );
		}
		return array(
			'hasStat'     => $content['hasStat'],
			'candidateId' => is_string( $candidate_id ) ? $candidate_id : null,
			'goalText'    => $goal,
		);
	}

	private static function system_prompt(): string {
		return 'You bind one SEO agency task to exactly one measurable metric from the client\'s SEO data. '
			. 'You receive the task and a list of candidate metrics (id | source | target | metric | current repo value | detail). '
			. 'Pick the single candidate whose movement the task\'s work is meant to change. '
			. 'Pick a page or query candidate when the task names that URL, page, or search term. '
			. 'Pick a whole-site candidate when the work changes site-wide elements. '
			. 'Leads rule: never pick a leads candidate unless the task title or description explicitly targets leads, form submissions, calls, or bookings. '
			. 'Content rule: for blog posts, service-area pages, or content creation work (created, published, wrote, or built pages), ALWAYS pick the gsc_pages impressions candidate for the task\'s created URLs when present. NEVER substitute an unrelated existing page URL on the site. '
			. 'If no candidate is a sound measure of the goal, set hasStat to false and candidateId to null. '
			. 'Never invent a candidate id. goalText is one plain sentence naming the measurable goal, the same metric as the chosen candidate (clicks, impressions, position, sessions, leads, or visibility), and the exact target page or query text from that candidate. Do not use em dashes.';
	}

	/**
	 * @param array<string,mixed> $payload
	 */
	private static function save_payload( int $team_id, int $task_id, array $payload ): bool {
		global $wpdb;
		$updated = $wpdb->update(
			$wpdb->prefix . 'neo_pulse_team_tasks',
			array( 'payload_json' => Neo_Pulse_App_Tasks_Store::encode_payload( $payload ) ),
			array( 'id' => $task_id, 'team_id' => $team_id ),
			array( '%s' ),
			array( '%d', '%d' )
		);
		return $updated !== false;
	}
}
