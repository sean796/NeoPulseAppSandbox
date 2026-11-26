<?php
/**
 * Blog Ideas: Neo MCP posts → research-model non-cannibal ideas with notes.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Blog_Ideas_Non_Cannibal {

	/**
	 * @param array<string,mixed> $site
	 * @param array<string,mixed> $args count, topic, gscKeywords, contentScope, slots
	 * @return array{ok:bool,ideas?:array<int,array<string,string>>,postCount?:int,error?:string}|WP_Error
	 */
	public static function generate( array $site, array $args ) {
		$count = max( 1, min( 50, (int) ( $args['count'] ?? 0 ) ) );
		if ( $count < 1 ) {
			return new WP_Error( 'neo-pulse_blog_ideas_count', 'count must be between 1 and 50' );
		}

		$posts = self::ask_neo_mcp_posts( $site );
		if ( is_wp_error( $posts ) ) {
			return $posts;
		}

		$model = class_exists( 'Neo_Pulse_App_Openrouter_Agent_Models' )
			? Neo_Pulse_App_Openrouter_Agent_Models::resolve( Neo_Pulse_App_Openrouter_Agent_Models::CATEGORY_RESEARCH )
			: '';
		if ( $model === '' ) {
			return new WP_Error( 'neo-pulse_blog_ideas_model', 'Research model is not configured' );
		}

		$topic         = trim( (string) ( $args['topic'] ?? '' ) );
		$gsc_keywords  = isset( $args['gscKeywords'] ) && is_array( $args['gscKeywords'] ) ? $args['gscKeywords'] : array();
		$content_scope = isset( $args['contentScope'] ) && is_array( $args['contentScope'] ) ? $args['contentScope'] : array( 'posts' );
		$slots         = isset( $args['slots'] ) && is_array( $args['slots'] ) ? $args['slots'] : array();
		$brand_name    = trim( (string) ( $site['name'] ?? '' ) );

		$promptwatch_prompts = array();
		$pw_key              = trim( (string) ( $args['promptWatchApiKey'] ?? '' ) );
		if ( $pw_key !== '' && class_exists( 'Neo_Pulse_App_Promptwatch_Client' ) ) {
			$pw_packet = Neo_Pulse_App_Promptwatch_Client::fetch_packet( $pw_key );
			if ( ! is_wp_error( $pw_packet ) && ! empty( $pw_packet['prompts'] ) && is_array( $pw_packet['prompts'] ) ) {
				$promptwatch_prompts = array_slice( $pw_packet['prompts'], 0, 30 );
			}
		}

		$system = self::system_prompt( $count, $content_scope, $brand_name, count( $promptwatch_prompts ) > 0 );
		$user   = self::user_payload( $count, $topic, $posts, $gsc_keywords, $content_scope, $slots, $brand_name, $promptwatch_prompts );

		$messages = array(
			array( 'role' => 'system', 'content' => $system ),
			array( 'role' => 'user', 'content' => $user ),
		);
		if ( class_exists( 'Neo_Pulse_App_Google_Seo_Updates_Inject' ) ) {
			$messages = Neo_Pulse_App_Google_Seo_Updates_Inject::maybe_inject( $messages );
		}
		if ( class_exists( 'Neo_Pulse_App_Window_Treatments_Vertical_Inject' ) ) {
			$messages = Neo_Pulse_App_Window_Treatments_Vertical_Inject::maybe_inject(
				$messages,
				array(
					'siteId'  => (string) ( $site['id'] ?? '' ),
					'siteUrl' => (string) ( $site['siteUrl'] ?? '' ),
				)
			);
		}

		try {
			$parsed = Neo_Pulse_App_Chat_Openrouter::json_completion(
				$messages,
				array(
					'model'          => $model,
					'temperature'    => 0.35,
					'maxTokens'      => 16000,
					'responseFormat' => self::response_format( $count ),
				)
			);
		} catch ( Exception $e ) {
			return new WP_Error( 'neo-pulse_blog_ideas_or', $e->getMessage() );
		}

		$ideas = self::validate_ideas( $parsed, $count );
		if ( is_wp_error( $ideas ) ) {
			return $ideas;
		}

		return array(
			'ok'               => true,
			'ideas'            => $ideas,
			'postCount'        => count( $posts ),
			'promptWatchCount' => count( $promptwatch_prompts ),
		);
	}

	/**
	 * @param array<string,mixed> $site
	 * @return array<int,array<string,string>>|WP_Error
	 */
	private static function ask_neo_mcp_posts( array $site ) {
		$site_url     = trim( (string) ( $site['siteUrl'] ?? '' ) );
		$username     = trim( (string) ( $site['username'] ?? '' ) );
		$app_password = (string) ( $site['appPassword'] ?? '' );
		if ( $site_url === '' || $username === '' || $app_password === '' ) {
			return new WP_Error( 'neo-pulse_blog_ideas_auth', 'Site is missing WordPress credentials' );
		}
		if ( ! class_exists( 'Neo_Pulse_App_Neo_Mcp_Client' ) ) {
			return new WP_Error( 'neo-pulse_blog_ideas_mcp', 'Neo MCP client is not loaded' );
		}

		$mcp  = new Neo_Pulse_App_Neo_Mcp_Client( $site_url, $username, $app_password );
		$code = 'return array_values(array_map(function($p){ return array("id"=>(int)$p->ID,"title"=>get_the_title($p),"slug"=>$p->post_name,"url"=>get_permalink($p),"status"=>$p->post_status,"dateGmt"=>get_post_field("post_date_gmt",$p)); }, get_posts(array("post_type"=>"post","post_status"=>array("publish","future"),"numberposts"=>-1,"orderby"=>"date","order"=>"DESC"))));';
		$res  = $mcp->call_tool( 'neo-mcp_php', 'run', array( 'code' => $code ) );
		if ( empty( $res['ok'] ) ) {
			return new WP_Error(
				'neo-pulse_blog_ideas_mcp',
				(string) ( $res['error'] ?? 'Neo MCP did not return blog posts' )
			);
		}

		$rows = isset( $res['data'] ) && is_array( $res['data'] ) ? $res['data'] : array();
		$out  = array();
		foreach ( $rows as $row ) {
			if ( ! is_array( $row ) ) {
				continue;
			}
			$url = trim( (string) ( $row['url'] ?? '' ) );
			if ( $url === '' ) {
				continue;
			}
			$status = trim( (string) ( $row['status'] ?? 'publish' ) );
			if ( $status === 'publish' && stripos( $url, '/blog/' ) === false ) {
				continue;
			}
			$out[] = array(
				'title'  => trim( (string) ( $row['title'] ?? 'Untitled' ) ),
				'slug'   => (string) ( $row['slug'] ?? '' ),
				'url'    => $url,
				'status' => $status !== '' ? $status : 'publish',
			);
		}
		return $out;
	}

	/**
	 * @param array<int,string> $content_scope
	 */
	private static function system_prompt( int $count, array $content_scope, string $brand_name, bool $has_promptwatch = false ): string {
		$posts_scope = in_array( 'posts', $content_scope, true );
		$geo_rule    = $posts_scope
			? '- keyword must be geography-free (no city, province, state, region, or country names). Put location in title if needed.'
			: '';
		$brand_rule  = $brand_name !== ''
			? '- NEVER use, mention, or include the business name "' . $brand_name . '" in keyword, title, meta_description, slug, or notes.'
			: '- NEVER use the business or brand name in keyword, title, meta_description, slug, or notes.';
		$pw_rule     = $has_promptwatch
			? "\nPROMPTWATCH-FIRST & SENTIMENT STRATEGY (PRIMARY PRIORITY):\n"
				. "- PROMPTWATCH_OPPORTUNITIES lists real AI-search prompts tracked for this site, pre-sorted with negative/neutral sentiment prompts FIRST (sentiment < 65), followed by zero/low visibility and lowest content coverage gaps.\n"
				. "- Treat PROMPTWATCH_OPPORTUNITIES as the PRIMARY source of ideas (strictly ahead of GSC_TOP_500, which is secondary fallback only if PromptWatch prompts are exhausted or already owned by NEO_MCP_POSTS).\n"
				. "- Optimize for SENTIMENT SCORE IMPROVEMENT: for prompts with negative/neutral sentiment (or buyer-skepticism/cost/comparison/quality intent), shape the article angle to build objective trust — transparent cost drivers, honest tradeoffs, durability/warranty clarity, and real practitioner decision guidance that AI models cite positively (never hype or self-promotion).\n"
				. "- Shape each idea around answering the exact PromptWatch prompt naturally (not chasing generic SEO keyword permutations), while still avoiding intent overlap with NEO_MCP_POSTS.\n"
				. "- When an idea targets a PromptWatch prompt, begin notes with: Target PromptWatch prompt: \"<exact prompt>\" (sentiment: <score or n/a>, visibility: <score or n/a>, coverage: <score or n/a>) — followed by the sentiment-improvement angle, topical entities, and nearest existing post."
			: '';

		$cluster_rule = $count > 1
			? "\n- Topic cluster cohesion: structure the " . $count . ' ideas as complementary, non-cannibalizing topic-cluster spokes with distinct search intents (informational, commercial, comparison, or local) that naturally cross-link.'
			: '';

		return 'You draft blog post ideas for human approval. No SERP fetch.
Return exactly ' . $count . ' ideas that do not share search intent with any post in NEO_MCP_POSTS (published or scheduled).
NEO_MCP_POSTS is the only inventory. Slugs and titles are owned topics. Do not propose keywords or titles that target the same search intent, head terms, or comparison axis as any slug or title.
If inventory already covers a topic, pivot to a distinct intent (different subtopic, audience, or format) with zero overlap.
GSC_TOP_500 is inspiration only. Skip any GSC line whose intent is already owned.' . $pw_rule . '
Order the ideas array with the clearest content gap first (strongest net-new intent first).
Each idea must include notes: one or two sentences naming the gap, 2–3 concrete topical entities for AEO/semantic completeness, and the nearest existing post it must not overlap.
Rules:
- keyword: short SEO focus phrase (2–5 words), intent-only. Not the full headline. Never include guide, listicle, buying guide, or how-to wrapper words in keyword.
- title: complete headline, Title Case, readable and specific.
- meta_description: one sentence, 120–155 characters, contains the keyword, no brand name, no quotes.
- slug: lowercase URL slug for the title, words joined by hyphens, 3–6 words, ascii letters/digits/hyphens only, contains the keyword words, no stop words like "the", "a", "and", no dates, no brand name.
- When a slot already has a keyword, keep that keyword and write a title and notes for it that still avoid inventory overlap.
- When a slot has a modifier (user-typed idea for that specific post), build that exact row\'s keyword, title, meta_description, and slug around that slot\'s idea while still avoiding overlap with NEO_MCP_POSTS.
- Every row must be distinct from inventory and from every other row in the batch.' . $cluster_rule . '
' . $geo_rule . '
' . $brand_rule . '
Do not explain your work. Output the JSON object only.';
	}

	/**
	 * @param array<int,array<string,string>> $posts
	 * @param array<int,mixed>                $gsc_keywords
	 * @param array<int,string>               $content_scope
	 * @param array<int,mixed>                $slots
	 */
	private static function user_payload(
		int $count,
		string $topic,
		array $posts,
		array $gsc_keywords,
		array $content_scope,
		array $slots,
		string $brand_name,
		array $promptwatch_prompts = array()
	): string {
		$gsc = array();
		foreach ( $gsc_keywords as $kw ) {
			if ( ! is_string( $kw ) ) {
				continue;
			}
			$t = trim( $kw );
			if ( $t !== '' ) {
				$gsc[] = $t;
			}
			if ( count( $gsc ) >= 500 ) {
				break;
			}
		}

		$slot_rows = array();
		for ( $i = 0; $i < $count; $i++ ) {
			$raw = isset( $slots[ $i ] ) && is_array( $slots[ $i ] ) ? $slots[ $i ] : array();
			$slot_rows[] = array(
				'keyword'  => trim( (string) ( $raw['keyword'] ?? '' ) ),
				'modifier' => trim( (string) ( $raw['modifier'] ?? '' ) ),
			);
		}

		$payload = array(
			'count'         => $count,
			'topic'         => $topic,
			'contentScope'  => array_values( $content_scope ),
			'slots'         => $slot_rows,
			'NEO_MCP_POSTS' => $posts,
		);
		if ( $brand_name !== '' ) {
			$payload['CONNECTED_SITE'] = array( 'name' => $brand_name );
		}
		if ( $gsc !== array() ) {
			$payload['GSC_TOP_500'] = $gsc;
		}
		if ( $promptwatch_prompts !== array() ) {
			$payload['PROMPTWATCH_OPPORTUNITIES'] = array_values( $promptwatch_prompts );
		}
		return (string) wp_json_encode( $payload );
	}

	/**
	 * @return array{type:string,json_schema:array<string,mixed>}
	 */
	private static function response_format( int $count ): array {
		return array(
			'type'        => 'json_schema',
			'json_schema' => array(
				'name'   => 'blog_ideas_non_cannibal',
				'strict' => true,
				'schema' => array(
					'type'                 => 'object',
					'additionalProperties' => false,
					'required'             => array( 'ideas' ),
					'properties'           => array(
						'ideas' => array(
							'type'     => 'array',
							'minItems' => $count,
							'maxItems' => $count,
							'items'    => array(
								'type'                 => 'object',
								'additionalProperties' => false,
								'required'             => array( 'keyword', 'title', 'meta_description', 'slug', 'notes' ),
								'properties'           => array(
									'keyword'          => array( 'type' => 'string', 'minLength' => 1 ),
									'title'            => array( 'type' => 'string', 'minLength' => 1 ),
									'meta_description' => array( 'type' => 'string', 'minLength' => 1 ),
									'slug'             => array( 'type' => 'string', 'minLength' => 1 ),
									'notes'            => array( 'type' => 'string', 'minLength' => 1 ),
								),
							),
						),
					),
				),
			),
		);
	}

	/**
	 * @param array<string,mixed> $parsed
	 * @return array<int,array<string,string>>|WP_Error
	 */
	private static function validate_ideas( array $parsed, int $count ) {
		$raw = isset( $parsed['ideas'] ) && is_array( $parsed['ideas'] ) ? $parsed['ideas'] : array();
		if ( count( $raw ) !== $count ) {
			return new WP_Error(
				'neo-pulse_blog_ideas_shape',
				'Ideas agent returned ' . count( $raw ) . '/' . $count . ' rows.'
			);
		}
		$out = array();
		foreach ( $raw as $i => $item ) {
			if ( ! is_array( $item ) ) {
				return new WP_Error( 'neo-pulse_blog_ideas_shape', 'Ideas row ' . ( $i + 1 ) . ' is invalid.' );
			}
			$keyword = self::clean_field( $item['keyword'] ?? '' );
			$title   = self::clean_field( $item['title'] ?? '' );
			$meta    = self::clean_field( $item['meta_description'] ?? '' );
			$slug    = self::clean_field( $item['slug'] ?? '' );
			$notes   = self::clean_field( $item['notes'] ?? '' );
			if ( $keyword === '' || $title === '' || $meta === '' || $slug === '' || $notes === '' ) {
				return new WP_Error(
					'neo-pulse_blog_ideas_shape',
					'Ideas row ' . ( $i + 1 ) . ' is missing keyword, title, meta_description, slug, or notes.'
				);
			}
			$out[] = array(
				'keyword'          => $keyword,
				'title'            => $title,
				'meta_description' => $meta,
				'slug'             => $slug,
				'notes'            => $notes,
			);
		}
		return $out;
	}

	/**
	 * @param mixed $value
	 */
	private static function clean_field( $value ): string {
		if ( ! is_string( $value ) ) {
			return '';
		}
		return trim( preg_replace( '/\s+/', ' ', $value ) );
	}
}
