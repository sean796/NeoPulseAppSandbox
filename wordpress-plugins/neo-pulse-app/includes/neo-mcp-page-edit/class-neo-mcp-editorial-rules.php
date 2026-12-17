<?php
/**
 * Stored canonical editorial, blacklist, FAQ accordion, SEO, and client-brand rules
 * automatically injected into every relevant Neo MCP OpenRouter execution call.
 *
 * Parity with src/lib/content-word-blocklist-data.ts is enforced by unit test.
 *
 * @package Neo_Pulse_App
 */

defined( 'ABSPATH' ) || exit;

class Neo_Pulse_App_Neo_Mcp_Editorial_Rules {

	/** @var array<int,string> */
	const FORBIDDEN_WORDS = array(
		'delve',
		'leverage',
		'robust',
		'comprehensive',
		'navigate',
		'landscape',
		'tapestry',
		'utilize',
		'seamlessly',
		'cutting-edge',
		'state-of-the-art',
		'ever-evolving',
		'myriad',
		'plethora',
		'paramount',
		'foster',
		'embark',
		'holistic',
		'synergy',
		'elevate',
		'revolutionary',
		'transformative',
		'unlock',
		'crucial',
		'vital',
	);

	/** @var array<int,string> */
	const FORBIDDEN_PHRASES = array(
		'is crucial for',
		'is crucial to',
		'is vital for',
		'is vital to',
		'understanding these',
		'is essential for',
		'is essential to',
		'is key to',
		'plays a crucial role',
		'plays a vital role',
		"it's crucial that",
		'it is crucial that',
		"it's vital that",
		'it is vital that',
		'crucial to note',
		'vital to note',
		"it's important to note",
		'it is important to note',
		'needless to say',
		'dive into',
		'deep dive',
		'at the end of the day',
		"in today's world",
		'in conclusion',
		'game-changer',
		' for more.',
		'fits your SEO plan',
		'See how',
		'this article explores',
		'this article provides',
		'this article covers',
		'this article outlines',
		'this guide explores',
		'this guide provides',
		'this guide outlines',
		'this guide covers',
		'this article also presents',
		'in this article,',
		'in this guide,',
		'we will explore',
		"let's explore",
		'when it comes to',
		"whether you're looking",
		'look no further',
		'rest assured',
		'tailored to your needs',
		'functional and aesthetic',
		'aesthetic appeal and',
		'we often find',
		'we often observe',
		'we frequently recommend that',
		'we find that many',
		'this guide walks',
		'this guide walks through',
		'families can review',
		'readers can explore',
		'our team',
		'our experts',
		'our professionals',
		'it is worth noting',
		"it's worth noting",
		'in the realm of',
		'at the forefront',
		'stands as a testament',
		'peace of mind',
		'Related reading:',
		'related reading:',
	);

	const FLO_FAQ_ACCORDION_MARKER = '/* Blind Magic dropdown accordion style for .flo-faq */';

	/**
	 * True when the job title or description involves FAQs or FAQPage schema.
	 */
	public static function is_faq_job( string $job_title, string $job_description ): bool {
		$haystack = strtolower( $job_title . "\n" . $job_description );
		return (bool) preg_match( '/\b(faq|faqs|faqpage|frequently asked|accordion|q&a)\b/i', $haystack );
	}

	/**
	 * True when the job touches SEO titles, meta descriptions, copy, headings, or HTML structure.
	 */
	public static function is_seo_or_content_job( string $job_title, string $job_description ): bool {
		$haystack = strtolower( $job_title . "\n" . $job_description );
		return (bool) preg_match( '/\b(seo|title|meta|description|copy|content|heading|h1|h2|table|blog|post|page|faq|schema|rewrite|expand|optimize)\b/i', $haystack );
	}

	/**
	 * Build the complete stored rules section tailored to this site + Neo MCP job.
	 */
	public static function build_rules_for_job( string $site_url, string $job_title, string $job_description ): string {
		$blocks = array(
			self::word_blacklist_and_copy_rules_block(),
		);

		$brand_block = self::client_brand_rules_block( $site_url );
		if ( $brand_block !== '' ) {
			$blocks[] = $brand_block;
		}

		if ( self::is_faq_job( $job_title, $job_description ) ) {
			$blocks[] = self::faq_accordion_rules_block();
		}

		if ( self::is_seo_or_content_job( $job_title, $job_description ) ) {
			$blocks[] = self::similar_item_style_rules_block();
			$blocks[] = self::seo_and_html_rules_block();
		}

		return implode( "\n\n", $blocks );
	}

	/**
	 * Mandatory global word blacklist, punctuation, heading, trademark, and video rules.
	 */
	public static function word_blacklist_and_copy_rules_block(): string {
		return implode(
			"\n",
			array(
				'WORD BLACKLIST & COPY RULES (MANDATORY FOR ALL CLIENT COPY, TITLES, META, HEADINGS, FAQS, AND SCHEMA):',
				'- NEVER use these banned words: ' . implode( ', ', self::FORBIDDEN_WORDS ) . '.',
				'- NEVER use these banned phrases: ' . implode( '; ', self::FORBIDDEN_PHRASES ) . '.',
				'- Punctuation (STRICT): NEVER use em dash (U+2014), en dash (U+2013), &mdash;, or &ndash; anywhere in copy, FAQs, titles, meta, or schema. Use commas, periods, parentheses, or a plain hyphen (-).',
				'- Headings (H2/H3/H4): ZERO tolerance for Understand, Understanding, Navigate, Navigating, or Overview. Use direct, active headings.',
				'- Body copy: Active, direct statements only. No importance-claim openers ("Understanding X is crucial...") or dictionary-definition openers. Limit "understand" forms to at most 1-2 total.',
				'- Trademarks: Include official registered trademark (®), trademark (™), or copyright (©) symbols on manufacturer product lines and automation systems (e.g. Hunter Douglas, Silhouette®, Duette®, Palm Beach™ Polysatin™, PowerView®, LiteRise®).',
				'- Customer-facing language: Never use internal estimator jargon ("Single Opening", "5 Openings", swatch SKU codes). Use plain customer terms ("single window", "5 windows").',
				'- Videos: Only link or embed the client\'s own on-site video archive. Never link or embed external third-party YouTube/Vimeo videos.',
			)
		);
	}

	/**
	 * Mandatory Blind Magic-style dropdown accordion FAQ rules + 1:1 FAQPage schema sync.
	 */
	public static function faq_accordion_rules_block(): string {
		return implode(
			"\n",
			array(
				'FAQ PLACEMENT & STYLE (MANDATORY, READ EXISTING FAQS FIRST):',
				'- Before writing an FAQ, read preflight.existingFaqPlacement. That snapshot is how other FAQ blocks on this site are stored, placed, and styled.',
				'- Match those existing FAQs: same storage field, same page position, same width and alignment, same wrapper class, and the same accordion or table markup.',
				'- If existing FAQs sit in a centered full-width section, place the new FAQ the same way. Do not put it in a side column, and do not leave it beside product cards or offer copy.',
				'- If existing FAQs use an HTML table, keep that table style. If they use a dropdown accordion, keep that accordion style.',
				'- If preflight finds no existing FAQ on the site, use the Blind Magic dropdown accordion below and place it as a full-width section in the main content flow, not inside a side column.',
				'',
				'FAQ DROPDOWN ACCORDION & SCHEMA RULES (MANDATORY DEFAULT WHEN THE SITE HAS NO EXISTING FAQ STYLE):',
				'- When no existing FAQ style is present, render visible on-page FAQs as a collapsible dropdown accordion wrapped in <div class="flo-faq"> using semantic <details> and <summary> elements (matching Blind Magic\'s dropdown accordion style):',
				'  <div class="flo-faq">',
				'    <h2 id="faq">Frequently Asked Questions About [Topic]</h2>',
				'    <details open>',
				'      <summary>Question 1?</summary>',
				'      <p>Direct, concise 2-4 sentence answer in plain customer language.</p>',
				'    </details>',
				'    <details>',
				'      <summary>Question 2?</summary>',
				'      <p>Direct, concise 2-4 sentence answer in plain customer language.</p>',
				'    </details>',
				'  </div>',
				'- First <details open> starts expanded; remaining <details> start collapsed so users click each row to expand/collapse.',
				'- NEVER output flat stacked <h3> + <p> FAQ headings, and NEVER nest <h3> inside <summary> (keep clean <summary>Question?</summary>).',
				'- Do not introduce an HTML <table> for FAQs unless existingFaqPlacement shows this site already uses FAQ tables.',
				'- Write the visible FAQ into the same field existing FAQs use. Exception for .neo-faqx template sites (such as Blind Magic Product Single templates where Elementor converts seo_faq plain text into .neo-faqx <details> dropdowns): write Q: ... / A: ... pairs to seo_faq when the page template renders .neo-faqx. Otherwise, when no existing FAQ placement is known, write the <div class="flo-faq"> accordion HTML into seo_extra_text (product/category pages) or post_content (posts/pages). Never park the FAQ in a side-column description field when other FAQs are full width.',
				'- ALWAYS sync 1:1 FAQPage schema using neo-pulse_write operation "set-page-faqs" with the exact same [{ "question": "...", "answer": "..." }] array shown in the visible accordion.',
				'- NEVER paste <script type="application/ld+json"> inside post_content or WYSIWYG fields.',
				'- If you write the FAQ and live HTML still has no FAQ section, edit the Elementor Theme Builder single template with neo-mcp_elementor so the FAQ actually renders. Do not return ok: false because the template does not render post_content, faq, or seo_extra_text. Finish the job until the FAQ is visible live.',
				'- Write 4 to 6 real buyer questions grounded in the page topic and local service area. Zero banned words, zero em dashes, no "see table below", and never invent unverified pricing or specs.',
			)
		);
	}

	/**
	 * For every page action, match a similar live item before writing a new or restyled element.
	 */
	public static function similar_item_style_rules_block(): string {
		return implode(
			"\n",
			array(
				'SIMILAR ITEM STYLE MATCH (MANDATORY FOR EVERY PAGE ACTION):',
				'- Before adding or restyling any page element, find one similar live item on this site: a sibling page of the same post type, or the same section type on another live page (FAQ, table, CTA, heading block, body layout).',
				'- Read that item first: layout, width, alignment, wrapper class, markup, spacing, and page position.',
				'- Write the new or updated element to match that design. Do not invent a new visual style when a similar live item already exists.',
			)
		);
	}

	/**
	 * SEO title, meta description, and semantic HTML structure rules.
	 */
	public static function seo_and_html_rules_block(): string {
		return implode(
			"\n",
			array(
				'SEO & HTML STRUCTURE RULES:',
				'- SEO titles (when requested): 50-60 characters, primary keyword near the front, no unnecessary colons, canonical brand name.',
				'- Meta descriptions (when requested): 135-155 characters, active homeowner/buyer benefit + local relevance, zero em dashes or banned words.',
				'- Data tables: Use semantic HTML <table><thead><tr><th>...</th></tr></thead><tbody><tr><td>...</td></tr></tbody></table>. Never use markdown | pipes | or empty <td> cells.',
				'- Lists: Use <ol><li> for ordered steps/sequences and <ul><li> for features/benefits.',
			)
		);
	}

	/**
	 * Site-specific client brand and market rules.
	 */
	public static function client_brand_rules_block( string $site_url ): string {
		$host = strtolower( (string) parse_url( $site_url, PHP_URL_HOST ) );
		if ( $host === '' ) {
			$host = strtolower( $site_url );
		}

		if ( strpos( $host, 'shutterspot.com' ) !== false ) {
			return implode(
				"\n",
				array(
					'CLIENT BRAND RULE (shutterspot.com — MANDATORY):',
					'- Use ONLY "Blind Spot" (or "Blind Spot Blinds & Shutters") as the public business name in all copy, titles, meta, headings, FAQs, and schema.',
					'- NEVER write "Shutter Spot", "ShutterSpot", or "shutter spot" as the business name.',
					'- Primary market: Rocklin, Folsom, Roseville, and Greater Sacramento, California.',
				)
			);
		}

		if ( strpos( $host, 'customshadesoflondon.ca' ) !== false ) {
			return implode(
				"\n",
				array(
					'CLIENT BRAND RULE (customshadesoflondon.ca — MANDATORY):',
					'- Public business name: "Custom Shades of London". Primary market: London and Exeter, Ontario.',
					'- Local service-area pages use the "service-area" post type (not "location").',
				)
			);
		}

		if ( strpos( $host, 'kwbllp.com' ) !== false ) {
			return implode(
				"\n",
				array(
					'CLIENT VIDEO RULE (kwbllp.com — MANDATORY):',
					'- Only repurpose or embed KWB\'s own videos from https://kwbllp.com/video-library/. Never link external third-party videos.',
				)
			);
		}

		return '';
	}

	/**
	 * Blind Magic-style dropdown accordion CSS for .flo-faq blocks.
	 */
	public static function flo_faq_accordion_css(): string {
		return self::FLO_FAQ_ACCORDION_MARKER . "\n"
			. ".flo-faq { margin-top: 2rem; }\n"
			. ".flo-faq > details:first-of-type { border-top: 1px solid rgba(35,31,32,.14); margin-top: 1.25rem; }\n"
			. ".flo-faq details { border-bottom: 1px solid rgba(35,31,32,.14); }\n"
			. ".flo-faq summary {\n"
			. "  display: flex;\n"
			. "  align-items: center;\n"
			. "  justify-content: space-between;\n"
			. "  gap: 1.25rem;\n"
			. "  padding: 1.15rem 0;\n"
			. "  cursor: pointer;\n"
			. "  list-style: none;\n"
			. "  font-size: 1.2rem;\n"
			. "  font-weight: 600;\n"
			. "  line-height: 1.35;\n"
			. "}\n"
			. ".flo-faq summary::-webkit-details-marker { display: none; }\n"
			. ".flo-faq summary::before { content: none !important; display: none !important; }\n"
			. ".flo-faq summary::after {\n"
			. "  content: \"+\";\n"
			. "  flex: none;\n"
			. "  font-size: 1.5rem;\n"
			. "  font-weight: 400;\n"
			. "  line-height: 1;\n"
			. "  opacity: 0.75;\n"
			. "}\n"
			. ".flo-faq details[open] summary::after { content: \"-\"; }\n"
			. ".flo-faq details p { margin: 0; padding: 0 2rem 1.25rem 0; line-height: 1.65; }\n"
			. "@media (max-width: 767px) {\n"
			. "  .flo-faq summary { font-size: 1.05rem; padding: 1rem 0; }\n"
			. "  .flo-faq details p { padding-right: 0; }\n"
			. "}";
	}

	/**
	 * Ensure the client site has Blind Magic-style dropdown accordion CSS for .flo-faq.
	 * Runs once deterministically on FAQ jobs (zero extra LLM turns).
	 */
	public static function ensure_flo_faq_accordion_css( Neo_Pulse_App_Neo_Mcp_Client $mcp ): bool {
		$marker  = var_export( self::FLO_FAQ_ACCORDION_MARKER, true );
		$css_lit = var_export( self::flo_faq_accordion_css(), true );
		$code    = 'if (!function_exists("wp_get_custom_css") || !function_exists("wp_update_custom_css_post")) { echo wp_json_encode(["ok"=>false]); return; }'
			. ' $existing = (string) wp_get_custom_css();'
			. ' if (strpos($existing, ' . $marker . ') !== false) { echo wp_json_encode(["ok"=>true,"changed"=>false]); return; }'
			. ' $next = trim($existing) !== "" ? (rtrim($existing) . "\n\n" . ' . $css_lit . ') : ' . $css_lit . ';'
			. ' $r = wp_update_custom_css_post($next);'
			. ' echo wp_json_encode(["ok"=>!is_wp_error($r),"changed"=>!is_wp_error($r)]);';
		$res = $mcp->call_tool( 'neo-mcp_php', 'run', array( 'code' => $code ) );
		return ! empty( $res['ok'] );
	}
}
