const viteRawSkillFiles: Record<string, string> =
  typeof process === "undefined"
    ? (import.meta.glob(
        ["../../../skills/fact-checker/SKILL.md", "../../../skills/fact-checker/references/fact-check-rules.md"],
        { query: "?raw", import: "default", eager: true },
      ) as Record<string, string>)
    : {};

function readSkillMarkdown(relativePath: string): string {
  const fromVite = viteRawSkillFiles[relativePath];
  if (typeof fromVite === "string" && fromVite.length > 0) {
    return fromVite;
  }
  if (typeof process !== "undefined") {
    const getBuiltin = (process as unknown as { getBuiltinModule?: (id: string) => unknown }).getBuiltinModule;
    if (typeof getBuiltin === "function") {
      const fs = getBuiltin("node:fs") as { readFileSync: (p: URL, enc: "utf8") => string } | undefined;
      if (fs) {
        return fs.readFileSync(new URL(relativePath, import.meta.url), "utf8");
      }
    }
  }
  return "";
}

const skillMdRaw = readSkillMarkdown("../../../skills/fact-checker/SKILL.md");
const factCheckRulesRaw = readSkillMarkdown("../../../skills/fact-checker/references/fact-check-rules.md");

/** Calendar year appended to every fact-checker web search query. */
export function getFactCheckerLatestYear(now: Date = new Date()): number {
  return now.getFullYear();
}

/** Strip YAML frontmatter so the model sees skill body only. */
export function stripSkillFrontmatter(md: string): string {
  const text = String(md ?? "").replace(/^\uFEFF/, "");
  if (!text.startsWith("---")) return text.trim();
  const end = text.indexOf("\n---", 3);
  if (end < 0) return text.trim();
  const after = text.slice(end + 4);
  return after.replace(/^\r?\n/, "").trim();
}

export function getFactCheckerSkillBody(): string {
  return stripSkillFrontmatter(skillMdRaw);
}

export function getFactCheckerRulesBody(): string {
  return String(factCheckRulesRaw ?? "")
    .replace(/^\uFEFF/, "")
    .trim();
}

export function buildFactCheckerLatestYearBlock(year: number = getFactCheckerLatestYear()): string {
  return [
    `LATEST_YEAR=${year}`,
    "DataForSEO Google Organic SERP queries already end with LATEST_YEAR. Prefer current-year primary sources from the injected evidence block.",
  ].join("\n");
}

/** Research model: save exact material quotes from one section. No web. No sources. */
export function buildFactCheckerExtractSystemPrompt(): string {
  return [
    "You extract material product and service claims from one article section.",
    "Return JSON only: {\"quotes\":[\"...\"]}.",
    "At most two quotes. Each quote MUST be one complete standalone sentence copied exactly from the section text (starts at a sentence boundary and ends with . ! or ?).",
    "Never quote a partial clause, mid-sentence fragment, or words that leave a dangling and/or/cause/with behind.",
    "Keep only specs, prices, safety, energy, warranty, lifespan, and named products.",
    "Skip lifestyle, NAP, streets, phones, and thin marketing lines.",
    "No sources. No rewrites. No verdicts. Empty quotes array when nothing material.",
  ].join(" ");
}

export function buildFactCheckerExtractUserPrompt(sectionPlain: string, sectionTitle?: string): string {
  const title = (sectionTitle ?? "").trim() || "(section)";
  return [
    `Section title: ${title}`,
    "",
    "SECTION TEXT:",
    sectionPlain.slice(0, 24000),
    "",
    'Return {"quotes":[...]} with at most two complete standalone sentences copied exactly from the section. Never partial clauses.',
  ].join("\n");
}

/**
 * System prompt for in-article fact checking: skill + rules, then the article edit contract.
 * Model validates saved quotes against injected DataForSEO search evidence only. Never receives the article body.
 */
export function buildProductFactCheckerSystemPrompt(): string {
  const skill = getFactCheckerSkillBody();
  const rules = getFactCheckerRulesBody();
  if (!skill || !rules) {
    throw new Error(
      "Fact checker failed: skills/fact-checker SKILL.md or fact-check-rules.md is empty.",
    );
  }

  const articleContract = `IN-ARTICLE MODE (optimization and Blog Ideas Studio, before upload):
You validate SAVED QUOTES only. The research model already extracted them. You do not receive the article body. Do not invent extra quotes.
Return one JSON object only: {"edits":[...],"unhandledQuotes":[...]}.

edits[] fields:
- quote: one of the saved quotes (non-empty). Must occur exactly once in the article when applied. If the same sentence appears again, extend the quote with the nearest unique neighboring words so it matches one place only, and return one edit per copy. A quote that appears more than once is rejected. Rewrite those edits until every quote is unique. Do not fail the post because a sentence was repeated.
- verdict: supported | partially_supported | contradicted | omit | improve
- replacement: plain sentence that stays, or "" to delete the claim
- anchor, sourceUrl, sourceTitle, qualification

Apply the skill and rules above. Competitive-neutral sources only. Exact claim match. Never cite the client site. Never invent URLs or figures. No em dashes.

replacement and anchor are plain text. Do not write HTML, <a> tags, href, rel, markdown links, or the token fact-source. You never write []("fact-source"). The app builds the visible link from sourceUrl plus anchor. Nofollow is applied when the post is uploaded.

A sentence that stays and states a product, material, climate, energy, or performance fact includes both on this first reply:
- sourceUrl: a full http(s) URL of the competitive-neutral page that states that fact. Not empty. Not a homepage. Not the client site. Not invented.
- anchor: two or more visible words copied exactly from replacement. Not empty. Never return an empty citation anchor.
Do not return sourceUrl "" or anchor "" for that sentence.

Editorial voice for every replacement:
- Sound like a careful trade editor, not a compliance bot.
- Fold limits into natural prose. Prefer "can help" / scope naming / one integrated caveat over a claim plus a bolted-on disclaimer.
- Vary wording. Do not reuse "the source does not establish", "does not quantify", or "the evidence does not show" as a default. At most one such stock phrase in the whole article, and only when no clearer wording exists.
- Supported claims stay confident. Do not hedge for show. When several nearby sentences share one limit, rewrite once with the nuance built in.

Article edit mapping:
- supported or partially_supported: non-empty plain-text replacement, a real http(s) sourceUrl, and a non-empty anchor phrase that appears verbatim in replacement.
- partially_supported: the full qualification must appear inside replacement as natural prose (not only in the qualification field). If you cannot put that qualification in the replacement honestly, use verdict omit with empty replacement, sourceUrl, and anchor. Never return partially_supported with qualification only in the separate field.
- contradicted: non-empty replacement only when a competitive-neutral source supports the corrected wording (same sourceUrl + anchor rules). Otherwise replacement "".
- omit: ONLY when the quote is an entire standalone sentence that must leave the article because no competitive-neutral page exists. replacement "", sourceUrl "", anchor "". If the unsourced claim sits inside a multi-part sentence, do NOT blank a clause: rewrite the whole sentence with a non-empty replacement (supported, partially_supported, contradicted, or improve). Forbidden: omit that leaves "and cause, so", "and before recommending", "here,.", "with, corroded", or any truncated thought. Do not use omit to dodge a missing link when a real source page exists.
- improve: originality and authority only, and only when the sentence states no product or performance fact. replacement is a clearer sentence using knowledge already in the quote. sourceUrl "", anchor "". If the clearer sentence names a product, material, or performance fact, it is not improve: use supported or partially_supported and include the real sourceUrl and anchor. Cap improve edits at six. Leave good sentences alone.
- TABLE CELLS: never delete the only text in a <td>. Omit and empty replacement are forbidden when the quote is table-cell text (comparison, pricing, installation, or FAQ answer). Write a non-empty qualified replacement that keeps the cell filled. State the limit in plain buyer language. Do not leave the cell blank.

Every saved quote must appear in edits. unhandledQuotes lists any saved quote you could not finish; it must be [] to pass.
Do not leave a material claim without an external evidence link.
Never stop the post: rewrite rejected edits, or omit the claim.`;

  return [
    skill,
    "",
    "--- FACT CHECK RULES ---",
    rules,
    "--- END FACT CHECK RULES ---",
    "",
    articleContract,
    "",
    buildFactCheckerLatestYearBlock(),
  ].join("\n");
}

/** Fact-checker user prompt: saved quotes grounded on injected DataForSEO SERP evidence. Never the article body. */
export function buildProductFactCheckerClaimsUser(args: {
  quotes: string[];
  macro: { name: string; siteUrl: string; city: string; state: string; country: string };
  keyword?: string;
  title?: string;
  rejection?: string;
  searchEvidence?: string;
}): string {
  const quotes = args.quotes.map((q) => String(q ?? "").trim()).filter(Boolean);
  const lines = [
    "Follow the Fact Checker skill and fact-check-rules in the system prompt.",
    "Validate only the SAVED QUOTES below. Do not invent extra quotes. You do not have the article body.",
    "Ground every material claim using ONLY the DATAFORSEO GOOGLE SEARCH EVIDENCE block below (competitive-neutral manufacturers, government agencies, standards bodies). sourceUrl must be copied exactly from that evidence. Never invent URLs. Never cite google.com/goto, google.com/url, or google.com/search redirect URLs. If no supplied evidence URL supports a quote, use verdict omit.",
    "Every saved quote must be in edits. unhandledQuotes must be [].",
    "Each quote must occur exactly once when applied. If a sentence is repeated, extend it with unique neighboring words and return one edit per copy.",
    "",
    `MACRO_LOCATION JSON:\n${JSON.stringify(args.macro)}`,
    `Keyword: ${(args.keyword ?? "").trim() || "(none)"}`,
    `Title: ${(args.title ?? "").trim() || "(none)"}`,
    "",
    "SAVED QUOTES:",
    ...quotes.map((q, i) => `${i + 1}. ${q}`),
  ];
  if (args.searchEvidence?.trim()) {
    lines.push("", args.searchEvidence.trim());
  } else {
    lines.push(
      "",
      "DATAFORSEO GOOGLE SEARCH EVIDENCE:",
      "(none returned — omit every material claim that needs an external sourceUrl)",
    );
  }
  if (args.rejection?.trim()) {
    lines.push(
      "",
      "PREVIOUS ATTEMPT REJECTED. Rewrite the edits. Do not repeat a rejected quote unchanged.",
      args.rejection.trim(),
      "Each quote must be an exact substring that occurs exactly once. If a sentence is repeated, include the nearest unique neighboring words so each quote matches one place only. One edit per copy. unhandledQuotes must be [].",
      "For partially_supported, put the full qualification string verbatim inside replacement. If you cannot, use omit with empty replacement, sourceUrl, and anchor.",
      "Never use omit or an empty replacement when the quote is the text of a table cell. Rewrite that edit with a non-empty replacement so the cell stays filled.",
      "If the rejection mentions a broken or truncated sentence, do NOT omit a partial clause. Rewrite the FULL sentence with a non-empty replacement (supported, partially_supported, contradicted, or improve), or omit only when the quote is already one complete standalone sentence ending in . ! or ?",
      "Never fail the post: rewrite the rejected edit or omit that claim.",
    );
  }
  return lines.join("\n");
}
