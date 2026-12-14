const KNOWN_TITLE_ACRONYMS = new Set([
  "ai", "aeo", "alta", "api", "cad", "cpp", "cra", "css", "diy", "faq", "gbp",
  "geo", "gst", "hst", "html", "hvac", "irs", "led", "nap", "oas", "pdf", "pvc",
  "resp", "roi", "rrif", "rrsp", "seo", "tfsa", "uk", "url", "us", "usa", "usb",
  "usd", "uv", "nw", "ne", "sw", "se",
]);

function titleCaseSubWord(raw: string): string {
  if (!raw) return raw;
  const match = raw.match(/^([^A-Za-z0-9]*)([A-Za-z0-9'’]+)([^A-Za-z0-9]*)$/);
  if (!match) return raw;
  const [, lead, core, trail] = match;

  // Handle possessive/contraction apostrophe (e.g. "edmonton's" -> "Edmonton's", not "Edmonton'S").
  const apoMatch = core.match(/^([A-Za-z0-9]+)(['’][A-Za-z]+)$/);
  if (apoMatch) {
    const [, stem, suffix] = apoMatch;
    return `${lead}${titleCaseSubWord(stem)}${suffix.toLowerCase()}${trail}`;
  }

  const lettersOnly = core.replace(/[^A-Za-z]/g, "");
  if (!lettersOnly) return raw;

  // Keep already-ALL-CAPS acronyms (2+ letters, e.g. SEO, ALTA, NW, UV, PVC, CRA).
  if (lettersOnly.length >= 2 && lettersOnly === lettersOnly.toUpperCase()) {
    return `${lead}${core}${trail}`;
  }

  // Promote well-known lowercase acronyms (e.g. "seo" -> "SEO", "hvac" -> "HVAC").
  if (KNOWN_TITLE_ACRONYMS.has(core.toLowerCase())) {
    return `${lead}${core.toUpperCase()}${trail}`;
  }

  // Preserve intentional mixed-case / CamelCase brands (e.g. PowerView, WordPress, QuickBooks, iPhone).
  const hasInternalUpper = /[A-Z]/.test(core.slice(1));
  if (hasInternalUpper) {
    // Ensure leading letter is uppercase unless it's a famous leading-i trademark (iPhone, iPad, iOS).
    if (/^i[A-Z]/.test(core)) return `${lead}${core}${trail}`;
    return `${lead}${core.charAt(0).toUpperCase()}${core.slice(1)}${trail}`;
  }

  return `${lead}${core.charAt(0).toUpperCase()}${core.slice(1).toLowerCase()}${trail}`;
}

const MINOR_TITLE_CASE_WORDS = new Set([
  "a", "an", "the", "and", "or", "but", "nor", "for", "in", "on", "at",
  "to", "of", "with", "by", "as", "per", "via", "vs", "vs.",
]);

/**
 * Deterministic All Title Case for post titles:
 * Capitalizes the first letter of every word (including hyphen/slash parts and short words like At, The, For, In),
 * while preserving ALL-CAPS acronyms (SEO, ALTA, HVAC, UV, NW), well-known initialisms, possessives, and CamelCase brands (PowerView).
 */
export function forceAllTitleCase(title: string): string {
  const trimmed = (title ?? "").trim();
  if (!trimmed) return trimmed;
  return trimmed
    .split(/\s+/)
    .map((token) =>
      token
        .split(/([-–/])/)
        .map((part, idx) => (idx % 2 === 1 ? part : titleCaseSubWord(part)))
        .join(""),
    )
    .join(" ");
}

/**
 * Deterministic Standard English Title Case for body H2 and H3 headings:
 * Capitalizes major words (preserving acronyms like UV/HVAC/FAQ and CamelCase brands like PowerView),
 * while keeping short articles, conjunctions, and prepositions lowercase unless first, last, or immediately after a colon.
 */
export function toStandardTitleCase(heading: string): string {
  const trimmed = (heading ?? "").trim();
  if (!trimmed) return trimmed;
  const tokens = trimmed.split(/\s+/);
  return tokens
    .map((token, tokenIdx) => {
      const isFirst = tokenIdx === 0;
      const isLast = tokenIdx === tokens.length - 1;
      const prevEndsColon = tokenIdx > 0 && /[:?!]$/.test(tokens[tokenIdx - 1] ?? "");
      const parts = token.split(/([-–/])/);
      return parts
        .map((part, partIdx) => {
          if (partIdx % 2 === 1) return part;
          const lowerCore = part.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9.]+$/g, "").toLowerCase();
          const mustCapitalize =
            (isFirst && partIdx === 0) ||
            (isLast && partIdx === parts.length - 1) ||
            (prevEndsColon && partIdx === 0);
          if (!mustCapitalize && MINOR_TITLE_CASE_WORDS.has(lowerCore)) {
            return part.toLowerCase();
          }
          return titleCaseSubWord(part);
        })
        .join("");
    })
    .join(" ");
}

/** Well-known acronyms in titles. */
export const TITLE_WELL_KNOWN_ACRONYMS_RULE = `**Well-known acronyms (mandatory)**:
- Spell recognized initialisms in **ALL CAPS**, even when every other title word uses Title Case.
- Examples: CRA, RRSP, TFSA, RESP, CPP, OAS, RRIF, HST, GST, IRS, SEO.
- Forbidden: Cra, Rrsp, rrsp, or other mixed/lowercase forms when the term is a standard acronym in the article's domain.`;

export const TITLE_CASE_RULE = `**Title Case (mandatory - blog headline style)**:
- Capitalize the **first letter of every word** in the headline, including articles, conjunctions, and short prepositions (A, An, The, And, Or, But, For, In, On, At, To, Of, With, Near, Vs).
- Apply the same rule **after** a question mark or exclamation point (every word in that segment too).
- The focus keyword input is often all-lowercase. That is input only. In the title, rewrite every keyword word in Title Case. Never leave the keyword span lowercase inside an otherwise Title Case headline.
- Good: "Best Hunter Douglas Blinds Near Edmonton City Centre" (keyword was "hunter douglas blinds").
- Forbidden: "Best hunter douglas blinds Near Edmonton City Centre" (keyword left lowercase).
- Examples: "Need A Holding Company? Benefits And Considerations", "Canada Arctic Investment And Security Infrastructure", "When CRA Tax Instalments Are Required And How To Pay".
- Forbidden: "Need a Holding Company? …", "Canada arctic investment: …", "when CRA tax instalments are required", or any headline that leaves **any** word starting with a lowercase letter (except mixed-case brand names like QuickBooks when already correct).`;

/** One formatting contract for SAP, blog, titles, meta, Answer, body, FAQ, and keyword mentions. */
export const UNIFIED_COPY_FORMATTING_RULE = `**UNIFIED COPY FORMATTING & NATURAL GRAMMAR (SAP + blog - mandatory)**:
- **Standard Title Case in headings and titles**: Capitalize major words in post titles, Overview heading, body H2/H3, FAQ headings, and table headers. Keep short articles, conjunctions, and prepositions (a, an, the, and, or, but, for, in, on, at, to, of, with) lowercase unless they are the first or last word. The opening answer is a paragraph, not a heading.
- **Body prose, bullet labels, and meta descriptions (proper English grammar + sentence case)**: **Grammar and natural human flow ALWAYS come first.** Use normal sentence case everywhere in prose and bold bullet labels (e.g. **Warped or curled edges:** — NEVER **Warped Or Curled Edges:**). Capitalize only the first word of a sentence and proper nouns/trademarks. Never Title Case generic keyword words mid-sentence (write "ordering vertical blind replacement slats", NEVER "Ordering Vertical Blinds Replacement Slats"). Always add natural articles and prepositions (write "blind repairs in Denver" and "the service and parts price list", NEVER "blinds repairs Denver" or "checking service and parts price list").
- **No robotic search-query quoting**: NEVER write meta-commentary quoting raw search queries (FORBIDDEN: 'homeowners usually search questions like "..."', 'people often search "..."', 'readers look up "..."'). Answer the reader's question directly in plain prose.
- **Link anchor text**: [[LINK:...|anchor]], same-site <a> anchor text, and Overview # scroll link phrases use **natural grammatical English in sentence case** (lowercase generic words; capitalize only brand names and proper nouns such as Hunter Douglas and PowerView®).
- **Body H2/H3**: 3-10 words, standard Title Case, **zero colons** (no \`Topic: subtitle\`). Use the exact blueprint <h2> title in harness output - do not paraphrase.
- **No colons** in post titles or body headings. One flowing phrase only.`;

/** Body harness H2/H3 in section writer output (not post title). */
export const HARNESS_HEADING_TITLE_CASE_RULE = `**Body H2/H3 Title Case (mandatory)**:
- Every body section <h2> and <h3> MUST use standard English Title Case (capitalize major words; keep short articles/conjunctions/prepositions like a, an, the, and, or, for, in, on, at, to, of, with lowercase unless first or last word).
- Apply to every body heading the writer produces for this connected site's trade.
- Forbidden: colon subtitles or Title Case inside body paragraphs/bullet labels.`;

/** Natural front-load and single-mention keyword discipline for all title agents. */
export const TITLE_KEYWORD_WEAVING_RULE = `**Keyword weaving (mandatory)**:
- **Grammar first (NON-NEGOTIABLE)**: the title must be one coherent English headline a human editor would publish. Every word must fit a natural grammatical role. If forcing the focus keyword as a contiguous block makes a nonsense subject or broken phrase, rewrite until it reads cleanly.
- Focus keyword is a **topic signal**, not a paste block. Cover the same decision/product/place intent. You may reorder words and add natural glue ("How To", "Vs", "For", "In", "When To", "And") so the headline parses as English.
- **Forbidden**: treating a jammed keyword or URL-slug phrase as a person/company subject (e.g. never "How Repair Or Replace Custom Shades Of London Solves…"). Separate the topic (repair vs replace window coverings) from the business name; do not mash them into one ungrammatical noun phrase.
- **Forbidden**: pasting a long slug or raw query as the title spine. Never bolt "Solves / Has / Covers / Dilemma" onto a keyword dump.
- Prefer a short decision headline (how to choose / vs / when to repair or replace) that a searcher can read aloud without stumbling.
- Casing in the title MUST be full Title Case.
- **No colons**: colons are **forbidden**. Never \`[keyword/topic]: [subtitle]\`. One flowing headline only.
- **Synthesis, not concatenation**: write one fresh headline from intent; do not stitch keyword + subtitle + business name together.
- **Good**: "When To Repair Or Replace Window Coverings", "Repair Vs Replace Window Coverings For London Homes", "How To Choose Between Roman Shades And Curtains"
- **Bad**: "How Repair Or Replace Custom Shades Of London Solves Window Dilemmas", "Repair Or Replace Custom Shades Of London Has Your Window Covering Dilemma Covered", "Solar Panel Costs: What To Expect For Your Home"`;

/** Editorial judgment for accurate, neutral, non-clickbait SEO titles. */
export const TITLE_ANTI_CLICKBAIT_RULE = `**SEO editorial standard (mandatory)**:
- Act as a senior SEO content title specialist. Use editorial judgment to write an accurate, specific, **neutral** title aligned with the page content and real search intent.
- Prefer plain, factual wording. Reject clickbait, sensationalism, manufactured urgency, exaggerated importance, empty promotional claims, and sales-driven calls to action.
- Avoid promotional hype verbs and marketing stock language such as boost, maximize, unlock, and similar. Prefer calm, descriptive phrasing over salesy intensity.
- Treat the title as a neutral page label, not an advertisement. Do not use imperative, second-person, ownership, immediate-action, or acquisition framing.
- Make the title useful on its own and proportionate to what the page actually delivers.`;

/** Editorial judgment for accurate, neutral, non-clickbait meta descriptions. */
export const META_DESCRIPTION_ANTI_CLICKBAIT_RULE = `**SEO editorial standard (mandatory)**:
- Act as a senior SEO content specialist. Use editorial judgment to summarize the page accurately in **neutral**, factual language and communicate its concrete value to the searcher.
- **Grammar and natural flow come first**: Write complete, fluent sentences in standard sentence case. Never front-load or shove a raw keyword phrase at the start with a colon, dash, or comma (e.g. never write "keyword phrase: How X works..."). Never paste the focus keyword as a search query, including openers like "Need {focus keyword}?" or "Looking for {focus keyword}?". Reorder keyword tokens, capitalize place names, and add prepositions or articles so the sentence reads naturally.
- Prefer plain, restrained wording. Reject clickbait, sensationalism, manufactured urgency, exaggerated importance, empty promotional claims, and sales-driven calls to action.
- Avoid promotional hype verbs and marketing stock language such as boost, maximize, unlock, and similar. Prefer calm, descriptive phrasing over salesy intensity.
- Keep every claim proportionate to what the page actually supports.`;

/** WordPress post title + SEO title (bulk publish, blueprint, merge, meta). */
export const BULK_WORDPRESS_POST_TITLE_RULE = `**WORDPRESS POST TITLE (mandatory)**:
- Output **one** title string for the live post H1 and the SEO title field when used as the post title.
- **NO COLONS** in the title. Never topic-then-subtitle. Rewrite any colon in candidate titles into one flowing phrase.
- Never stitch the primary keyword and a second title with a colon (forbidden: "Hunter Douglas Vs Alta: Hunter Douglas vs. Alta Shades"). One headline only.
- Never double-state the same keyword and place (forbidden: "Blackout Blinds Mediterra Naples Florida: Blackout Blinds For Homes In Mediterra Naples Florida"). Keyword once. Place once.
- **Keyword is the topic signal, not the title.** Write a fresh editorial headline about that decision. Forbidden: pasting the writing keyword as the whole title. Forbidden: pasting it as a prefix or colon-block. Do not require the keyword as the first words. A natural phrase about the same choice is the title (example: How To Choose Between Hunter Douglas And Alta Shades).
${TITLE_CASE_RULE}
${TITLE_ANTI_CLICKBAIT_RULE}
- **Length**: Prefer a complete natural headline. **Never truncate, never cut mid-word, never strip trailing words.** Upload/return the full title.
- **No** site name, brand prefix, or pipe suffix (no "Brand | …"). Topic-focused title only.
${TITLE_WELL_KNOWN_ACRONYMS_RULE}`;
