<?php
/**
 * Dedicated per-client AISEO Meeting Brief generator for account leads on the Share Link.
 * Pulls full site evidence (GSC top queries & pages, Wayback edits, GA4, GBP, AI visibility,
 * completed tasks, published monthly editorial) and calls OpenRouter server-side.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Client_Meeting_Brief {

	const CHAT_URL        = 'https://openrouter.ai/api/v1/chat/completions';
	const MODEL           = 'google/gemini-2.5-flash-lite';
	const CACHE_TTL       = DAY_IN_SECONDS;
	const CACHE_KEY_PRE   = 'neo_pulse_client_meeting_brief_v1_';

	/**
	 * POST /api/organic-dashboard/white-label/client-meeting-brief
	 *
	 * @param array<string,mixed> $body Request JSON body.
	 * @return array{statusCode:int,body:array<string,mixed>}
	 */
	public static function handle( array $body ): array {
		$token = isset( $body['wlk'] ) && is_string( $body['wlk'] ) ? trim( $body['wlk'] ) : '';
		if ( ! Neo_Pulse_App_Organic_Dashboard_White_Label::verify_overview_share_access( $token ) ) {
			return array(
				'statusCode' => 401,
				'body'       => array(
					'ok'    => false,
					'error' => 'Invalid or missing Reporting Overview share link.',
				),
			);
		}

		$site_id       = isset( $body['siteId'] ) && is_string( $body['siteId'] ) ? trim( $body['siteId'] ) : '';
		$site_name     = isset( $body['siteName'] ) && is_string( $body['siteName'] ) ? trim( $body['siteName'] ) : '';
		$force_refresh = ! empty( $body['forceRefresh'] );

		if ( $site_id === '' ) {
			return array(
				'statusCode' => 400,
				'body'       => array(
					'ok'    => false,
					'error' => 'siteId is required.',
				),
			);
		}

		$cache_key = self::CACHE_KEY_PRE . md5( $site_id . '|' . gmdate( 'Y-m-d' ) );
		if ( ! $force_refresh ) {
			$cached = get_transient( $cache_key );
			if ( is_array( $cached ) && isset( $cached['brief'] ) && is_array( $cached['brief'] ) ) {
				return array(
					'statusCode' => 200,
					'body'       => array(
						'ok'          => true,
						'brief'       => $cached['brief'],
						'generatedAt' => $cached['generatedAt'] ?? gmdate( 'c' ),
						'fromCache'   => true,
					),
				);
			}
		}

		$api_key = class_exists( 'Neo_Pulse_App_Secrets' ) ? trim( (string) Neo_Pulse_App_Secrets::openrouter_api_key() ) : '';
		if ( $api_key === '' ) {
			return array(
				'statusCode' => 500,
				'body'       => array(
					'ok'    => false,
					'error' => 'OpenRouter API key is not configured on the server.',
				),
			);
		}

		$evidence_res = class_exists( 'Neo_Pulse_App_Seo_Outcomes_Store' )
			? Neo_Pulse_App_Seo_Outcomes_Store::get_site_evidence( array( 'siteId' => $site_id ) )
			: array();
		$evidence     = is_array( $evidence_res['body']['evidence'] ?? null )
			? $evidence_res['body']['evidence']
			: ( is_array( $evidence_res['body'] ?? null ) ? $evidence_res['body'] : array() );

		$tasks = Neo_Pulse_App_Organic_Dashboard_White_Label::tasks_for_site_public( $site_id );

		$completed_tasks = array();
		$active_tasks    = array();
		foreach ( $tasks as $t ) {
			if ( ! is_array( $t ) ) {
				continue;
			}
			$row = array(
				'title'  => (string) ( $t['title'] ?? '' ),
				'status' => (string) ( $t['status'] ?? '' ),
				'date'   => (string) ( $t['dueDate'] ?? $t['updatedAt'] ?? '' ),
				'docUrl' => (string) ( $t['docUrl'] ?? '' ),
			);
			if ( ! empty( $t['trackedStat'] ) && is_array( $t['trackedStat'] ) ) {
				$row['trackedStat'] = array(
					'label'      => $t['trackedStat']['label'] ?? '',
					'deltaPct'   => $t['trackedStat']['deltaPct'] ?? null,
					'daysElapsed'=> $t['trackedStat']['daysElapsed'] ?? null,
				);
			}
			if ( $row['status'] === 'done' ) {
				$completed_tasks[] = $row;
			} else {
				$active_tasks[] = $row;
			}
		}

		$packet = array(
			'siteId'           => $site_id,
			'siteName'         => $site_name !== '' ? $site_name : (string) ( $evidence['siteName'] ?? $site_id ),
			'siteUrl'          => (string) ( $evidence['siteUrl'] ?? '' ),
			'cardMetrics'      => is_array( $body['cardMetrics'] ?? null ) ? $body['cardMetrics'] : array(),
			'priorityFixes'    => is_array( $body['fixes'] ?? null ) ? $body['fixes'] : array(),
			'monthlyEditorial' => is_array( $body['monthlyEditorial'] ?? null ) ? $body['monthlyEditorial'] : null,
			'completedTasks'   => array_slice( $completed_tasks, 0, 15 ),
			'activeTasks'      => array_slice( $active_tasks, 0, 10 ),
			'topGscQueries'    => array_slice( is_array( $evidence['topQueries'] ?? null ) ? $evidence['topQueries'] : array(), 0, 15 ),
			'topGscPages'      => array_slice( is_array( $evidence['topPages'] ?? null ) ? $evidence['topPages'] : array(), 0, 15 ),
			'waybackChanges'   => array_slice( is_array( $evidence['waybackHistory'] ?? null ) ? $evidence['waybackHistory'] : array(), 0, 8 ),
			'aiVisibility'     => $evidence['aiVisibility'] ?? null,
		);

		$brief = self::call_openrouter( $api_key, $packet );
		if ( is_wp_error( $brief ) ) {
			return array(
				'statusCode' => 502,
				'body'       => array(
					'ok'    => false,
					'error' => $brief->get_error_message(),
				),
			);
		}

		$generated_at = gmdate( 'c' );
		set_transient(
			$cache_key,
			array(
				'brief'       => $brief,
				'generatedAt' => $generated_at,
			),
			self::CACHE_TTL
		);

		return array(
			'statusCode' => 200,
			'body'       => array(
				'ok'          => true,
				'brief'       => $brief,
				'generatedAt' => $generated_at,
				'fromCache'   => false,
			),
		);
	}

	/**
	 * Call OpenRouter with strict JSON schema for a deep, account-lead-ready AISEO Meeting Brief.
	 *
	 * @param string              $api_key OpenRouter API key.
	 * @param array<string,mixed> $packet  Grounded client evidence packet.
	 * @return array<string,mixed>|WP_Error
	 */
	private static function call_openrouter( string $api_key, array $packet ) {
		$schema = array(
			'type'                 => 'object',
			'additionalProperties' => false,
			'required'             => array(
				'executiveBrief',
				'channelDeepDive',
				'workCompletedAndImpact',
				'next30DayPlan',
				'clientCallScript',
			),
			'properties'           => array(
				'executiveBrief'         => array( 'type' => 'string' ),
				'channelDeepDive'        => array(
					'type'  => 'array',
					'items' => array(
						'type'                 => 'object',
						'additionalProperties' => false,
						'required'             => array( 'channel', 'headline', 'detail' ),
						'properties'           => array(
							'channel'  => array( 'type' => 'string' ),
							'headline' => array( 'type' => 'string' ),
							'detail'   => array( 'type' => 'string' ),
						),
					),
				),
				'workCompletedAndImpact' => array(
					'type'  => 'array',
					'items' => array( 'type' => 'string' ),
				),
				'next30DayPlan'          => array(
					'type'  => 'array',
					'items' => array( 'type' => 'string' ),
				),
				'clientCallScript'       => array(
					'type'  => 'array',
					'items' => array( 'type' => 'string' ),
				),
			),
		);

		$system = implode(
			' ',
			array(
				'You are the Head of AISEO at Neo Digital writing a thorough, self-contained Meeting Brief for an account lead who has NOT been working inside WordPress, GSC, or GA4 this month and needs to walk into a client call sounding completely informed and in command of the account.',
				'WE are the SEO/AISEO experts who already know their products, services, and local markets. NEVER write generic fluff or weak questions like "confirm which products to prioritize" or "check if anything changed".',
				'STRICT DATA GROUNDING: Use ONLY real numbers, real URLs, real GSC queries, real completed tasks, real published blogs/service-area pages, and real Wayback edits that appear verbatim in the Client Evidence Packet JSON. NEVER invent, estimate, or guess any metric, call count, impression count, AI visibility %, product line, query, or completed task. If a channel or list is empty/null in the packet, state plainly that no data is logged for it this period. Write from our agency perspective ("we", "our team"). No em dashes.',
				'SECTION REQUIREMENTS:',
				'1. executiveBrief: 3 to 4 detailed, plain-English sentences summarizing the complete picture right now (traffic trend, seasonal context, search rankings, local GBP calls/impressions, AI visibility, and our exact strategic response).',
				'2. channelDeepDive: 4 rich cards covering (a) Organic Search & Rankings (name exact top queries and landing pages from topGscQueries/topGscPages, clicks, impressions, average position, and why traffic moved), (b) Local Google Business Profile & Calls (impressions, calls, website clicks, local demand), (c) AI Visibility & Citations (current AI visibility %, Share of Voice, competitive posture), and (d) Traffic & Seasonality (GA4 sessions MoM, 7-day pace, busy/off-season framing). Each detail must be 2 to 3 substantive sentences.',
				'3. workCompletedAndImpact: 3 to 6 detailed bullets naming the EXACT completed tasks (from completedTasks), published blogs/service-area pages (from monthlyEditorial), and recent site updates (from waybackChanges), explaining in plain English what our team actually shipped and how each item impacts rankings, local visibility, or conversions. If a task has a trackedStat delta, cite it.',
				'4. next30DayPlan: 3 to 5 concrete, expert action items our team is executing next (grounded in priorityFixes and topGscPages/topGscQueries), naming specific pages, content topics, and ranking/CTR/AI visibility goals.',
				'5. clientCallScript: 2 to 4 natural, ready-to-say talking points the account lead can speak directly on the client call so they sound confident, proactive, and deeply familiar with the site.',
			)
		);

		$payload = array(
			'model'           => self::MODEL,
			'temperature'     => 0.25,
			'max_tokens'      => 2600,
			'response_format' => array(
				'type'        => 'json_schema',
				'json_schema' => array(
					'name'   => 'client_aiseo_meeting_brief',
					'strict' => true,
					'schema' => $schema,
				),
			),
			'messages'        => array(
				array( 'role' => 'system', 'content' => $system ),
				array(
					'role'    => 'user',
					'content' => "Client Evidence Packet JSON:\n" . wp_json_encode( $packet ) . "\n\nWrite the detailed AISEO Meeting Brief JSON now.",
				),
			),
		);

		$headers = class_exists( 'Neo_Pulse_App_Openrouter_Attribution' )
			? Neo_Pulse_App_Openrouter_Attribution::request_headers( $api_key )
			: array(
				'Authorization' => 'Bearer ' . $api_key,
				'Content-Type'  => 'application/json',
			);
		$body_payload = class_exists( 'Neo_Pulse_App_Openrouter_Attribution' )
			? Neo_Pulse_App_Openrouter_Attribution::with_external_user( $payload )
			: $payload;

		$resp = wp_remote_post(
			self::CHAT_URL,
			array(
				'timeout' => 45,
				'headers' => $headers,
				'body'    => wp_json_encode( $body_payload ),
			)
		);

		if ( is_wp_error( $resp ) ) {
			return new WP_Error( 'openrouter_http', $resp->get_error_message() );
		}

		$code = (int) wp_remote_retrieve_response_code( $resp );
		$raw  = (string) wp_remote_retrieve_body( $resp );
		if ( $code < 200 || $code >= 300 ) {
			return new WP_Error( 'openrouter_status', 'OpenRouter returned HTTP ' . $code . '.' );
		}

		$decoded = json_decode( $raw, true );
		$content = (string) ( $decoded['choices'][0]['message']['content'] ?? '' );
		$brief   = json_decode( trim( $content ), true );
		if ( ! is_array( $brief ) || empty( $brief['executiveBrief'] ) ) {
			return new WP_Error( 'openrouter_parse', 'Model returned invalid Meeting Brief JSON.' );
		}

		return $brief;
	}
}
