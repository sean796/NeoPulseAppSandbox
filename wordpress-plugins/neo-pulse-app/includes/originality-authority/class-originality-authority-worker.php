<?php
/**
 * Originality and Authority: scorecard + revised article via OpenRouter blog model.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Originality_Authority_Worker {

	const BATCH_SIZE = 1;
	const MAX_REVISED_CHARS = 49000;

	/** @var array<int,array<string,mixed>> */
	private static $api_notes = array();

	/** @var array<int,string> */
	private static $score_keys = array(
		'overall',
		'originality',
		'authority',
		'informationGain',
		'practicalExpertise',
		'contentDifferentiation',
		'semanticClarity',
		'aiExtractability',
		'editorialQuality',
		'userValue',
	);

	/**
	 * @param array<string,mixed> $event
	 */
	public static function note_api( array $event ): void {
		$kind = sanitize_key( (string) ( $event['kind'] ?? '' ) );
		if ( $kind === '' ) {
			return;
		}
		self::$api_notes[] = array(
			'kind'        => $kind,
			'model'       => (string) ( $event['model'] ?? '' ),
			'promptChars' => isset( $event['promptChars'] ) ? (int) $event['promptChars'] : null,
			'maxTokens'   => isset( $event['maxTokens'] ) ? (int) $event['maxTokens'] : null,
			'replyChars'  => isset( $event['replyChars'] ) ? (int) $event['replyChars'] : null,
			'finish'      => (string) ( $event['finish'] ?? '' ),
			'seconds'     => isset( $event['seconds'] ) ? (float) $event['seconds'] : null,
			'status'      => isset( $event['status'] ) ? (int) $event['status'] : null,
			'url'         => (string) ( $event['url'] ?? '' ),
			'label'       => (string) ( $event['label'] ?? '' ),
			'error'       => (string) ( $event['error'] ?? '' ),
			'rows'        => isset( $event['rows'] ) ? (int) $event['rows'] : null,
		);
	}

	/**
	 * @return array<int,array<string,mixed>>
	 */
	public static function drain_api_notes(): array {
		$notes           = self::$api_notes;
		self::$api_notes = array();
		return $notes;
	}

	/**
	 * @param array<string,mixed> $site
	 * @param array<string,mixed> $fetch
	 * @return array{pages:array<int,array<string,mixed>>,fetch:array<string,mixed>}|WP_Error
	 */
	public static function load_next_batch( array $site, array $fetch ) {
		return Neo_Pulse_App_Fact_Checker_Worker::load_next_batch( $site, $fetch );
	}

	/**
	 * @param array<string,mixed> $site
	 */
	public static function public_name( array $site ): string {
		return Neo_Pulse_App_Fact_Checker_Worker::public_name( $site );
	}

	/**
	 * @param array<string,mixed> $site
	 * @return array<string,mixed>
	 */
	public static function macro_location_context( array $site ): array {
		return Neo_Pulse_App_Fact_Checker_Worker::macro_location_context( $site );
	}

	/**
	 * One sheet row per weak statement. No full-article rewrite.
	 *
	 * @param array<string,mixed> $page
	 * @param array<string,mixed> $macro
	 * @return array<int,array<string,mixed>>|WP_Error
	 */
	public static function review_page( array $page, array $macro ) {
		unset( $macro );
		$model = class_exists( 'Neo_Pulse_App_Openrouter_Agent_Models' )
			? Neo_Pulse_App_Openrouter_Agent_Models::resolve( 'blog' )
			: 'google/gemini-2.5-flash';
		$system = self::system_prompt();
		if ( is_wp_error( $system ) ) {
			return $system;
		}
		$user = self::user_prompt( $page, array() );
		$raw  = self::openrouter_json( $model, $system, $user );
		if ( is_wp_error( $raw ) ) {
			return $raw;
		}
		$findings = isset( $raw['findings'] ) && is_array( $raw['findings'] ) ? $raw['findings'] : null;
		if ( $findings === null ) {
			return new WP_Error( 'neo-pulse_originality_json', 'OpenRouter reply missing findings array' );
		}
		$page_text = (string) ( $page['text'] ?? '' );
		$out       = array();
		foreach ( $findings as $row ) {
			if ( ! is_array( $row ) ) {
				continue;
			}
			$normalized = self::normalize_finding( $row, $page, $page_text );
			if ( $normalized !== null ) {
				$out[] = $normalized;
			}
		}
		return $out;
	}

	/**
	 * Failed page row for the sheet. No invented scores.
	 *
	 * @param array<string,mixed> $page
	 * @return array<string,mixed>
	 */
	public static function failed_page_row( array $page, string $error ): array {
		return array(
			'pageId'             => (int) ( $page['id'] ?? 0 ),
			'url'                => (string) ( $page['url'] ?? '' ),
			'title'              => (string) ( $page['title'] ?? '' ),
			'status'             => (string) ( $page['status'] ?? '' ),
			'type'               => (string) ( $page['type'] ?? '' ),
			'failed'             => true,
			'error'              => trim( $error ),
			'scores'             => array(),
			'improved'           => array(),
			'weaknesses'         => array(),
			'opportunities'      => array(),
			'repetitiveSections' => array(),
			'genericPassages'    => array(),
			'differentiation'    => array(),
			'knowledgeFlags'     => array(),
			'revisedArticle'     => '',
		);
	}

	/**
	 * @param array<int,array<string,mixed>> $reviews
	 * @param array<string,mixed>            $inventory
	 * @return array<string,mixed>
	 */
	public static function rollup( array $reviews, array $inventory ): array {
		$pages  = (int) ( $inventory['pageCount'] ?? 0 );
		$major  = 0;
		$finds  = 0;
		$why    = array();
		foreach ( $reviews as $row ) {
			if ( ! is_array( $row ) ) {
				continue;
			}
			if ( (string) ( $row['rowKind'] ?? '' ) === 'assessment' ) {
				continue;
			}
			++$finds;
			if ( (string) ( $row['severity'] ?? '' ) === 'major' ) {
				++$major;
			}
			$text = trim( (string) ( $row['why'] ?? '' ) );
			if ( $text !== '' ) {
				$why[] = $text;
			}
		}
		$summary = 'Audited ' . $pages . ' pages. '
			. $finds . ' changes' . ( $major > 0 ? ( ', ' . $major . ' major.' ) : '.' );
		return array(
			'counts' => array(
				'pagesAudited'   => $pages,
				'statementCount' => $finds,
				'major'          => $major,
			),
			'summary'              => $summary,
			'mainProblems'         => array_values( array_unique( array_slice( $why, 0, 8 ) ) ),
			'optionalImprovements' => array(),
			'nextSteps'            => array(
				'Open the originality-authority sheet. Each row is a change with a public proof link.',
			),
		);
	}

	public static function aiseo_letter( float $score ): string {
		if ( $score >= 9.0 ) {
			return 'A';
		}
		if ( $score >= 8.0 ) {
			return 'B';
		}
		if ( $score >= 7.0 ) {
			return 'C';
		}
		if ( $score >= 6.0 ) {
			return 'D';
		}
		return 'F';
	}

	/**
	 * @param array<string,mixed> $raw
	 * @param array<string,mixed> $page
	 * @return array<string,mixed>|WP_Error
	 */
	/**
	 * @param array<string,mixed> $row
	 * @param array<string,mixed> $page
	 * @return array<string,mixed>|null
	 */
	/**
	 * @param mixed $block
	 * @return array<string,float>|null
	 */
	private static function normalize_audit_scores( $block ): ?array {
		if ( ! is_array( $block ) ) {
			return null;
		}
		$keys = array( 'expertise', 'informationGain', 'originality', 'authority', 'editorialQuality', 'overall' );
		$out  = array();
		foreach ( $keys as $key ) {
			if ( ! array_key_exists( $key, $block ) || ! is_numeric( $block[ $key ] ) ) {
				return null;
			}
			$value = (float) $block[ $key ];
			if ( $value < 0 || $value > 10 ) {
				return null;
			}
			$out[ $key ] = $value;
		}
		return $out;
	}

	/**
	 * @param array<string,mixed> $raw
	 * @param array<string,mixed> $page
	 * @param array<string,float> $scores
	 * @return array<string,mixed>
	 */
	private static function assessment_row( array $raw, array $page, array $scores ): array {
		$disposition = strtolower( trim( (string) ( $raw['disposition'] ?? 'selective' ) ) );
		if ( ! in_array( $disposition, array( 'keep', 'selective', 'revise' ), true ) ) {
			$disposition = 'selective';
		}
		$useful = strtolower( trim( (string) ( $raw['usefulness'] ?? 'mixed' ) ) );
		if ( ! in_array( $useful, array( 'useful', 'mixed', 'generic' ), true ) ) {
			$useful = 'mixed';
		}
		$tops = array();
		foreach ( (array) ( $raw['topImprovements'] ?? array() ) as $item ) {
			$text = trim( (string) $item );
			if ( $text !== '' ) {
				$tops[] = $text;
			}
		}
		$tops = array_slice( $tops, 0, 3 );
		return array(
			'rowKind'          => 'assessment',
			'pageId'           => (int) ( $page['id'] ?? 0 ),
			'title'            => (string) ( $page['title'] ?? '' ),
			'url'              => (string) ( $page['url'] ?? '' ),
			'quote'            => 'Article',
			'why'              => $useful,
			'suggestedWording' => count( $tops ) > 0 ? implode( ' ', $tops ) : '',
			'severity'         => '',
			'action'           => $disposition,
			'expertise'        => $scores['expertise'],
			'informationGain'  => $scores['informationGain'],
			'originality'      => $scores['originality'],
			'authority'        => $scores['authority'],
			'editorialQuality' => $scores['editorialQuality'],
			'overall'          => $scores['overall'],
		);
	}

	/**
	 * @param array<string,mixed> $row
	 * @param array<string,mixed> $page
	 * @return array<string,mixed>|null
	 */
	private static function normalize_finding( array $row, array $page, string $page_text ) {
		$quote  = trim( (string) ( $row['quote'] ?? '' ) );
		$word   = trim( (string) ( $row['replacement'] ?? $row['recommendation'] ?? $row['suggestedWording'] ?? '' ) );
		if ( $quote === '' || $word === '' ) {
			return null;
		}
		if ( $page_text !== '' && strpos( $page_text, $quote ) === false ) {
			return null;
		}
		return array(
			'rowKind'          => 'finding',
			'pageId'           => (int) ( $page['id'] ?? 0 ),
			'title'            => (string) ( $page['title'] ?? '' ),
			'url'              => (string) ( $page['url'] ?? '' ),
			'quote'            => $quote,
			'suggestedWording' => $word,
		);
	}

	private static function normalize_review( array $raw, array $page ) {
		$scores = self::normalize_score_block( $raw['scores'] ?? null );
		if ( $scores === null ) {
			return new WP_Error( 'neo-pulse_originality_json', 'OpenRouter reply missing valid scores' );
		}
		$improved = self::normalize_score_block( $raw['improved'] ?? null );
		if ( $improved === null ) {
			return new WP_Error( 'neo-pulse_originality_json', 'OpenRouter reply missing valid improved scores' );
		}
		$weaknesses = self::normalize_five_strings( $raw['weaknesses'] ?? null );
		if ( $weaknesses === null ) {
			return new WP_Error( 'neo-pulse_originality_json', 'OpenRouter reply needs exactly five weaknesses' );
		}
		$opportunities = self::normalize_five_strings( $raw['opportunities'] ?? null );
		if ( $opportunities === null ) {
			return new WP_Error( 'neo-pulse_originality_json', 'OpenRouter reply needs exactly five opportunities' );
		}
		$differentiation = self::normalize_five_strings( $raw['differentiation'] ?? null );
		if ( $differentiation === null ) {
			return new WP_Error( 'neo-pulse_originality_json', 'OpenRouter reply needs exactly five differentiation moves' );
		}
		$repetitive = self::normalize_string_list( $raw['repetitiveSections'] ?? array() );
		$flags      = self::normalize_string_list( $raw['knowledgeFlags'] ?? array() );
		$generic    = self::normalize_generic_passages( $raw['genericPassages'] ?? array() );
		if ( $generic === null ) {
			return new WP_Error( 'neo-pulse_originality_json', 'OpenRouter reply has invalid genericPassages' );
		}
		$revised = trim( (string) ( $raw['revisedArticle'] ?? '' ) );
		if ( $revised === '' ) {
			return new WP_Error( 'neo-pulse_originality_json', 'OpenRouter reply missing revisedArticle' );
		}
		if ( strlen( $revised ) > self::MAX_REVISED_CHARS ) {
			return new WP_Error(
				'neo-pulse_originality_json',
				'Revised article exceeds ' . self::MAX_REVISED_CHARS . ' characters'
			);
		}

		return array(
			'pageId'             => (int) ( $page['id'] ?? 0 ),
			'url'                => (string) ( $page['url'] ?? '' ),
			'title'              => (string) ( $page['title'] ?? '' ),
			'status'             => (string) ( $page['status'] ?? '' ),
			'type'               => (string) ( $page['type'] ?? '' ),
			'failed'             => false,
			'error'              => '',
			'scores'             => $scores,
			'improved'           => $improved,
			'weaknesses'         => $weaknesses,
			'opportunities'      => $opportunities,
			'repetitiveSections' => $repetitive,
			'genericPassages'    => $generic,
			'differentiation'    => $differentiation,
			'knowledgeFlags'     => $flags,
			'revisedArticle'     => $revised,
		);
	}

	/**
	 * @param mixed $block
	 * @return array<string,float>|null
	 */
	private static function normalize_score_block( $block ): ?array {
		if ( ! is_array( $block ) ) {
			return null;
		}
		$out = array();
		foreach ( self::$score_keys as $key ) {
			if ( ! array_key_exists( $key, $block ) || ! is_numeric( $block[ $key ] ) ) {
				return null;
			}
			$value = (float) $block[ $key ];
			if ( $value < 0 || $value > 10 || is_nan( $value ) ) {
				return null;
			}
			$out[ $key ] = $value;
		}
		return $out;
	}

	/**
	 * @param mixed $list
	 * @return array<int,string>|null
	 */
	private static function normalize_five_strings( $list ): ?array {
		if ( ! is_array( $list ) || count( $list ) !== 5 ) {
			return null;
		}
		$out = array();
		foreach ( $list as $item ) {
			$text = trim( (string) $item );
			if ( $text === '' ) {
				return null;
			}
			$out[] = $text;
		}
		return $out;
	}

	/**
	 * @param mixed $list
	 * @return array<int,string>
	 */
	private static function normalize_string_list( $list ): array {
		if ( ! is_array( $list ) ) {
			return array();
		}
		$out = array();
		foreach ( $list as $item ) {
			$text = trim( (string) $item );
			if ( $text !== '' ) {
				$out[] = $text;
			}
		}
		return $out;
	}

	/**
	 * @param mixed $list
	 * @return array<int,array{quote:string,why:string}>|null
	 */
	private static function normalize_generic_passages( $list ): ?array {
		if ( ! is_array( $list ) ) {
			return null;
		}
		$out = array();
		foreach ( $list as $row ) {
			if ( ! is_array( $row ) ) {
				return null;
			}
			$quote = trim( (string) ( $row['quote'] ?? '' ) );
			$why   = trim( (string) ( $row['why'] ?? '' ) );
			if ( $quote === '' || $why === '' ) {
				return null;
			}
			$out[] = array(
				'quote' => $quote,
				'why'   => $why,
			);
		}
		return $out;
	}

	/**
	 * Require every same-site or root-relative href from the source page to remain.
	 */
	public static function missing_internal_links( string $page_text, string $revised, string $site_url ): string {
		$required = self::internal_hrefs( $page_text, $site_url );
		if ( count( $required ) === 0 ) {
			return '';
		}
		$present = self::internal_hrefs( $revised, $site_url );
		$missing = array();
		foreach ( $required as $href ) {
			if ( ! in_array( $href, $present, true ) ) {
				$missing[] = $href;
			}
		}
		if ( count( $missing ) === 0 ) {
			return '';
		}
		return 'Revised article dropped internal links: ' . implode( ', ', array_slice( $missing, 0, 8 ) );
	}

	/**
	 * @return array<int,string>
	 */
	private static function internal_hrefs( string $html, string $site_url ): array {
		$site_host = strtolower( (string) ( wp_parse_url( $site_url, PHP_URL_HOST ) ?: '' ) );
		$site_host = self::bare_host( $site_host );
		$found     = array();
		if ( ! preg_match_all( '/href\s*=\s*(["\'])(.*?)\1/i', $html, $matches ) ) {
			return array();
		}
		foreach ( $matches[2] as $href ) {
			$href = trim( html_entity_decode( (string) $href, ENT_QUOTES | ENT_HTML5, 'UTF-8' ) );
			if ( $href === '' || str_starts_with( $href, '#' ) || stripos( $href, 'mailto:' ) === 0 || stripos( $href, 'tel:' ) === 0 ) {
				continue;
			}
			if ( str_starts_with( $href, '/' ) ) {
				$found[ $href ] = true;
				continue;
			}
			$host = strtolower( (string) ( wp_parse_url( $href, PHP_URL_HOST ) ?: '' ) );
			$host = self::bare_host( $host );
			if ( $site_host !== '' && $host === $site_host ) {
				$found[ $href ] = true;
			}
		}
		return array_keys( $found );
	}

	private static function bare_host( string $host ): string {
		$host = strtolower( trim( $host ) );
		if ( strpos( $host, 'www.' ) === 0 ) {
			$host = substr( $host, 4 );
		}
		return $host;
	}

	/**
	 * @return string|WP_Error
	 */
	private static function system_prompt() {
		$skill = self::read_skill_markdown( 'SKILL.md' );
		if ( is_wp_error( $skill ) ) {
			return $skill;
		}
		$rules = self::read_skill_markdown( 'references/originality-authority-rules.md' );
		if ( is_wp_error( $rules ) ) {
			return $rules;
		}
		$contract = 'PROPERTY SKILLS / AUTO MODE (sheet rows, do not edit the site):'
			. "\nReturn one JSON object and nothing else: "
			. '{"findings":[{"quote":"exact passage from the page","replacement":"the full replacement text, or Cut."}]}.'
			. "\nDo not score the article. Do not explain why. Do not give editing instructions."
			. "\nreplacement is the text that replaces the quote. Write the sentences the editor pastes in. If the passage should be removed, replacement is exactly Cut."
			. "\nAt most six findings. quote is copied from the page. Omit passages that should stay. An empty findings array is correct when nothing should change.";
		return $skill . "\n\n--- ORIGINALITY AUTHORITY RULES ---\n" . $rules . "\n--- END ORIGINALITY AUTHORITY RULES ---\n\n" . $contract;
	}

	/**
	 * @param array<string,mixed> $page
	 * @param array<string,mixed> $macro
	 */
	private static function user_prompt( array $page, array $macro ): string {
		$text = (string) ( $page['text'] ?? '' );
		unset( $macro );
		return "Follow the Originality and Authority skill. For each weak passage, return the passage and the exact replacement text. Do not explain. Do not grade. Do not rewrite the rest of the page.\n\n"
			. "PAGE JSON:\n" . wp_json_encode(
				array(
					'id'     => (int) ( $page['id'] ?? 0 ),
					'url'    => (string) ( $page['url'] ?? '' ),
					'title'  => (string) ( $page['title'] ?? '' ),
					'status' => (string) ( $page['status'] ?? '' ),
					'type'   => (string) ( $page['type'] ?? '' ),
					'meta'   => (string) ( $page['meta'] ?? '' ),
				)
			) . "\n\n"
			. "PAGE TEXT:\n" . $text . "\n\n"
			. 'Return JSON with findings only. Each finding is quote plus replacement. replacement is paste-ready text, or Cut.';
	}

	/**
	 * @return string|WP_Error
	 */
	private static function read_skill_markdown( string $relative ) {
		return Neo_Pulse_App_Skill_Markdown::read(
			'originality-authority',
			$relative,
			'neo-pulse_originality_skill'
		);
	}

	/**
	 * @return array<string,mixed>|WP_Error
	 */
	private static function openrouter_json( string $model, string $system, string $user ) {
		$api_key = class_exists( 'Neo_Pulse_App_Secrets' ) ? Neo_Pulse_App_Secrets::openrouter_api_key() : '';
		if ( $api_key === '' ) {
			return new WP_Error( 'neo-pulse_openrouter', 'OpenRouter API key is not configured on the server' );
		}
		$headers = class_exists( 'Neo_Pulse_App_Openrouter_Attribution' )
			? Neo_Pulse_App_Openrouter_Attribution::request_headers( $api_key )
			: array(
				'Authorization' => 'Bearer ' . $api_key,
				'Content-Type'  => 'application/json',
			);
		$max_tokens   = 200000;
		$prompt_chars = strlen( $system ) + strlen( $user );
		$payload      = array(
			'model'           => $model,
			'max_tokens'      => $max_tokens,
			'response_format' => array( 'type' => 'json_object' ),
			'messages'        => array(
				array(
					'role'    => 'system',
					'content' => $system,
				),
				array(
					'role'    => 'user',
					'content' => $user,
				),
			),
		);
		self::note_api(
			array(
				'kind'        => 'llm_call',
				'model'       => $model,
				'promptChars' => $prompt_chars,
				'maxTokens'   => $max_tokens,
			)
		);
		$started = microtime( true );
		$res     = wp_remote_post(
			'https://openrouter.ai/api/v1/chat/completions',
			array(
				'timeout' => 180,
				'headers' => $headers,
				'body'    => wp_json_encode( $payload ),
			)
		);
		$seconds = round( ( microtime( true ) - $started ), 1 );
		if ( is_wp_error( $res ) ) {
			self::note_api(
				array(
					'kind'    => 'llm_fail',
					'model'   => $model,
					'seconds' => $seconds,
					'status'  => 0,
					'error'   => $res->get_error_message(),
				)
			);
			return $res;
		}
		$code = (int) wp_remote_retrieve_response_code( $res );
		$body = (string) wp_remote_retrieve_body( $res );
		if ( $code < 200 || $code >= 300 ) {
			$snippet = substr( trim( wp_strip_all_tags( $body ) ), 0, 240 );
			self::note_api(
				array(
					'kind'    => 'llm_fail',
					'model'   => $model,
					'seconds' => $seconds,
					'status'  => $code,
					'error'   => $snippet !== '' ? $snippet : ( 'HTTP ' . $code ),
				)
			);
			return new WP_Error(
				'neo-pulse_openrouter_http',
				'OpenRouter HTTP ' . $code . ( $snippet !== '' ? ( ': ' . $snippet ) : '' )
			);
		}
		$decoded = json_decode( $body, true );
		$message = is_array( $decoded ) && isset( $decoded['choices'][0]['message'] ) && is_array( $decoded['choices'][0]['message'] )
			? $decoded['choices'][0]['message']
			: array();
		$content = self::openrouter_message_text( $message );
		$finish  = is_array( $decoded ) ? (string) ( $decoded['choices'][0]['finish_reason'] ?? 'stop' ) : 'stop';
		$served  = is_array( $decoded ) && isset( $decoded['model'] ) ? (string) $decoded['model'] : $model;
		$parsed  = json_decode( $content, true );
		if ( ! is_array( $parsed ) ) {
			$start = strpos( $content, '{' );
			$end   = strrpos( $content, '}' );
			if ( $start !== false && $end !== false && $end > $start ) {
				$parsed = json_decode( substr( $content, $start, $end - $start + 1 ), true );
			}
		}
		if ( ! is_array( $parsed ) ) {
			$why = function_exists( 'json_last_error_msg' ) ? json_last_error_msg() : 'invalid JSON';
			self::note_api(
				array(
					'kind'       => 'llm_fail',
					'model'      => $served,
					'seconds'    => $seconds,
					'status'     => $code,
					'replyChars' => strlen( $content ),
					'finish'     => $finish !== '' ? $finish : '?',
					'error'      => $why,
				)
			);
			return new WP_Error( 'neo-pulse_openrouter_json', 'OpenRouter reply was not JSON (' . $why . ')' );
		}
		self::note_api(
			array(
				'kind'       => 'llm_done',
				'model'      => $served,
				'replyChars' => strlen( $content ),
				'finish'     => $finish !== '' ? $finish : '?',
				'seconds'    => $seconds,
				'status'     => $code,
			)
		);
		return $parsed;
	}

	/**
	 * @param array<string,mixed> $message
	 */
	private static function openrouter_message_text( array $message ): string {
		$content = $message['content'] ?? '';
		if ( is_string( $content ) && trim( $content ) !== '' ) {
			return trim( $content );
		}
		if ( is_array( $content ) ) {
			$parts = array();
			foreach ( $content as $part ) {
				if ( is_array( $part ) && isset( $part['text'] ) && is_string( $part['text'] ) ) {
					$text = trim( $part['text'] );
					if ( $text !== '' ) {
						$parts[] = $text;
					}
				} elseif ( is_string( $part ) && trim( $part ) !== '' ) {
					$parts[] = trim( $part );
				}
			}
			$joined = trim( implode( "\n", $parts ) );
			if ( $joined !== '' ) {
				return $joined;
			}
		}
		return '';
	}
}
