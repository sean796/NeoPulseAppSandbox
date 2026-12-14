import { z } from "zod";
import { fixDuplicateBoldColons } from "@/lib/overview/overview-bullet-bold-labels";
import { upgradeLegacyFloFaqTableHtml } from "@/lib/overview/overview-blog-faq-append";
import { reviewBlogHtmlBeforeUpload } from "@/lib/overview/review-blog-html-before-upload";
import { deduplicateInternalLinksInHtml } from "@/lib/content-generation/sanitizer/link-rules-dedupe";
import { isExcludedBlogPlayLinkUrl } from "@/lib/bulk/bulk-generation-wp-inventory";
import { toStandardTitleCase } from "@/lib/prompt-builders/title-rules";
import {
  DANGLING_SENTENCE_END_RE,
  MID_SENTENCE_COLLISION_RE,
  isCellTextBlankOrPunctuationOnly,
} from "@/lib/content-generation/table-cell-fill";
import { postOpenRouterAppChat } from "@/lib/openrouter-app-api";
import { openRouterMaxOutputTokens } from "@/lib/openrouter-stream-token-limits";
import { parseModelJson } from "@/lib/model-json";
import { getMetaModel } from "@/lib/optimization-settings-storage";
import { logger } from "@/lib/logger";
import { MIN_INTERNAL_LINKS_PER_BODY_H2, TARGET_INTERNAL_LINKS_PER_BODY_H2 } from "@/lib/content-generation/link-anchor-text-case";

const BOLD_MARKDOWN_RE = /\*\*[^*]+\*\*/;
const MARKDOWN_H2_LINE_RE = /(?:^|\n)##\s+/m;
const P_MARKDOWN_BULLET_RE = /<p[^>]*>[\s\S]*?-\s+\*\*[^*]+\*\*/i;

export type HarnessHtmlMarkdownLeakKind =
  | "asterisk_bold"
  | "markdown_h2_line"
  | "paragraph_markdown_bullet";

export type HarnessHtmlContentDefect = {
  kind:
    | "empty_or_punctuation_cell"
    | "ragged_table"
    | "dangling_sentence"
    | "incomplete_recommendation"
    | "empty_label_bullet"
    | "invalid_json_ld"
    | "broken_nap_link"
    | "generic_single_word_anchor"
    | "template_or_code_leak"
    | "raw_markdown_leak"
    | "empty_block"
    | "orphan_div"
    | "repeated_pricing_boilerplate"
    | "truncated_source_url"
    | "date_token_opener"
    | "meta_link_scaffolding";
  snippet: string;
};

/** Evergreen filler that stamps a generation month/year into an opening sentence. */
export const DATE_TOKEN_OPENER_RE =
  /\b(?:In|As of)\s+(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+20\d{2}\b/i;

/** Meta-link wrappers that over-optimize anchor phrasing. */
export const META_LINK_SCAFFOLDING_RE =
  /\b(?:explained|detailed|featured|covered|outlined)\s+on\s+our\s+(?:site|page|website)\b|\bin\s+our\s+guide\b/i;

const GENERIC_SINGLE_WORD_ANCHOR_RE =
  /<a\b[^>]*href=["']https?:\/\/[^"']+["'][^>]*>\s*(window|windows|service|services|repair|repairs|cellular|shade|shades|blind|blinds|product|products|option|options|page|post|link|click|here|more)\s*<\/a>/gi;

const TEMPLATE_OR_CODE_LEAK_RE =
  /\[\[(?:LINK|EXTERNAL|SCROLL):[^\]]*\]\]|\{\{[^}]+\}\}|HARNESSPH\d+END|\[(?:CITY|STATE|BRAND|INSERT[^\]]*)\]|\[object Object\]/i;
const RAW_PIPE_TABLE_ROW_RE = /(?:^|\n)\s*\|[^|\n]+\|[^|\n]+\|\s*(?:\n|$)/;
const BROKEN_NAP_STRAY_CHAR_RE = /data-nap-link="1"[^>]*>[\s\S]*?<\/a>[A-Z]\b/i;
const DUPLICATE_NAP_LINK_RE = /data-nap-link="1"[^>]*>[\s\S]*?<\/a>\s*#?\s*<a\b[^>]*data-nap-link="1"/i;

function isLabelOnlyBullet(liInnerHtml: string): boolean {
  const withoutLeadingBold = liInnerHtml
    .trim()
    .replace(/^<(strong|b)\b[^>]*>[\s\S]*?<\/\1>\s*:?\s*/i, "");
  if (withoutLeadingBold === liInnerHtml.trim()) return false;
  return isCellTextBlankOrPunctuationOnly(withoutLeadingBold);
}

/** Validate every JSON-LD <script> block; rebuild broken FAQPage JSON-LD from the rendered FAQ table or strip invalid JSON. */
export function repairInvalidFaqJsonLd(html: string): string {
  const src = html ?? "";
  if (!src.includes("application/ld+json")) return src;
  return src.replace(
    /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
    (full, body: string) => {
      try {
        const parsed = JSON.parse(body.trim());
        if (parsed && typeof parsed === "object") {
          if (parsed["@type"] === "FAQPage" && (!Array.isArray(parsed.mainEntity) || parsed.mainEntity.length === 0)) {
            // Fall through to rebuild from rendered FAQ table below.
          } else {
            return full;
          }
        }
      } catch {
        // Invalid JSON — rebuild if FAQPage, else drop corrupted script.
      }
      if (!/FAQPage/i.test(body)) return "";
      const faqMatch = src.match(/<div\b[^>]*class=["'][^"']*flo-faq[^"']*["'][^>]*>[\s\S]*?<\/div>/i);
      const faqSource = faqMatch ? faqMatch[0] : src;
      const detailsRows = Array.from(
        faqSource.matchAll(/<details\b[^>]*>\s*<summary\b[^>]*>([\s\S]*?)<\/summary>([\s\S]*?)<\/details>/gi),
      )
        .map((m) => ({
          question: plainHtmlText(m[1] ?? ""),
          answer: plainHtmlText(m[2] ?? ""),
        }))
        .filter((e) => e.question.length > 0 && e.answer.length > 0);
      const rows =
        detailsRows.length > 0
          ? detailsRows
          : Array.from(
              faqSource.matchAll(/<tr\b[^>]*>\s*<td\b[^>]*>([\s\S]*?)<\/td>\s*<td\b[^>]*>([\s\S]*?)<\/td>\s*<\/tr>/gi),
            )
              .map((m) => ({
                question: plainHtmlText(m[1] ?? ""),
                answer: plainHtmlText(m[2] ?? ""),
              }))
              .filter((e) => e.question.length > 0 && e.answer.length > 0);
      if (rows.length === 0) return "";
      const rebuilt = {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        mainEntity: rows.map((r) => ({
          "@type": "Question",
          name: r.question,
          acceptedAnswer: {
            "@type": "Answer",
            text: r.answer,
          },
        })),
      };
      const safeJson = JSON.stringify(rebuilt).replace(/</g, "\\u003c").replace(/>/g, "\\u003e");
      return `<script type="application/ld+json">${safeJson}</script>`;
    },
  );
}

export function detectHarnessHtmlMarkdownLeaks(html: string): HarnessHtmlMarkdownLeakKind[] {
  const src = html ?? "";
  if (!src.trim()) return [];
  const leaks: HarnessHtmlMarkdownLeakKind[] = [];
  if (BOLD_MARKDOWN_RE.test(src)) leaks.push("asterisk_bold");
  if (MARKDOWN_H2_LINE_RE.test(src)) leaks.push("markdown_h2_line");
  if (P_MARKDOWN_BULLET_RE.test(src)) leaks.push("paragraph_markdown_bullet");
  return leaks;
}

function convertMarkdownBoldSpansInText(text: string): string {
  return text.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
}

/** Repair **bold** inside each <p>...</p> inner HTML (preserve tags and placeholders). */
function repairMarkdownBoldInParagraphs(html: string): string {
  return html.replace(/<p([^>]*)>([\s\S]*?)<\/p>/gi, (_full, attrs, inner) => {
    if (!BOLD_MARKDOWN_RE.test(inner)) return _full;
    return `<p${attrs}>${convertMarkdownBoldSpansInText(inner)}</p>`;
  });
}

function plainHtmlText(html: string): string {
  return html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/gi, " ").replace(/\s+/g, " ").trim();
}

function endsSentence(text: string): boolean {
  return /[.!?]["']?\s*$/.test(text);
}

/** `window</a>s` → `windows</a>`. The extra letters belong inside the anchor. */
export function repairSplitAnchorWords(html: string): string {
  const src = html ?? "";
  if (!src) return src;
  return src.replace(
    />([^<]*[A-Za-z])<\/a>([a-z]{1,6})(?![A-Za-z])/g,
    (_full, inner: string, suffix: string) => `>${inner}${suffix}</a>`,
  );
}

/**
 * Pull trailing capitalized brand/product word(s) back into an anchor when they match the href slug.
 * Example: `<a href=".../hunter-douglas/">Hunter</a> Douglas` -> `<a href=".../hunter-douglas/">Hunter Douglas</a>`.
 */
export function repairSplitBrandAnchors(html: string): string {
  const src = html ?? "";
  if (!src || !src.includes("<a")) return src;
  return src.replace(
    /(<a\b[^>]*href=["']([^"']+)["'][^>]*>)([^<]+)<\/a>(\s+[A-Z][A-Za-z0-9®™'-]+(?:\s+[A-Z][A-Za-z0-9®™'-]+)?)/g,
    (full, openTag: string, href: string, anchorText: string, trailing: string) => {
      if (/data-nap-link="1"/i.test(openTag)) return full;
      const hrefLower = href.toLowerCase();
      const trailingWords = trailing.trim().split(/\s+/);
      let pullCount = 0;
      for (const word of trailingWords) {
        const clean = word.toLowerCase().replace(/[^a-z0-9]/g, "");
        if (clean.length >= 3 && hrefLower.includes(clean)) {
          pullCount += 1;
        } else {
          break;
        }
      }
      if (pullCount === 0) return full;
      const pulled = trailingWords.slice(0, pullCount).join(" ");
      const rest = trailingWords.slice(pullCount).join(" ");
      return `${openTag}${anchorText} ${pulled}</a>${rest ? ` ${rest}` : ""}`;
    },
  );
}

/** Strip unnecessary trailing periods on `<th>` headers and short 1-3 word non-sentence `<td>` label cells. */
export function stripTrailingPeriodsOnShortTableLabels(html: string): string {
  const src = html ?? "";
  if (!src.includes("<th") && !src.includes("<td")) return src;
  let out = src.replace(/<th(\b[^>]*)>([\s\S]*?)<\/th>/gi, (full, attrs: string, inner: string) => {
    const plain = plainHtmlText(inner);
    if (!plain || !plain.endsWith(".") || plain.endsWith("...")) return full;
    if (plain.split(/\s+/).length > 6) return full;
    return `<th${attrs}>${inner.replace(/\.\s*$/, "")}</th>`;
  });
  out = out.replace(/<td(\b[^>]*)>([\s\S]*?)<\/td>/gi, (full, attrs: string, inner: string) => {
    const plain = plainHtmlText(inner);
    if (!plain || plain.length <= 1 || !plain.endsWith(".") || plain.endsWith("...")) return full;
    const words = plain.replace(/\.$/, "").trim().split(/\s+/).filter(Boolean);
    if (words.length < 1 || words.length > 3) return full;
    // Keep abbreviations (e.g. "Inc.", "St.", "vs.") or cells with internal punctuation.
    if (/[!?]/.test(plain) || /\b(?:inc|ltd|corp|st|vs|etc|approx)\.?$/i.test(plain)) return full;
    // Only strip when inner has no nested block elements and ends cleanly with a plain period.
    if (!/[A-Za-z0-9)]\.\s*$/.test(inner)) return full;
    return `<td${attrs}>${inner.replace(/\.\s*$/, "")}</td>`;
  });
  return out;
}

/** Remove empty inline, anchor, heading, and list tags left behind by link or claim stripping. */
export function stripEmptyInlineAndHeadingTags(html: string): string {
  let out = html ?? "";
  if (!out.trim()) return out;
  for (let pass = 0; pass < 3; pass += 1) {
    const before = out;
    out = out.replace(/<(strong|b|em|i|span|a)\b[^>]*>(?:\s|&nbsp;)*<\/\1>/gi, "");
    out = out.replace(/<(p|li|h[2-6])\b[^>]*>(?:\s|&nbsp;|<br\s*\/?>)*<\/\1>/gi, "");
    if (out === before) break;
  }
  return out;
}

/** Fix stray punctuation artifacts (double periods outside ellipses, spaces before punctuation, double colons). */
export function fixStrayPunctuationArtifacts(html: string): string {
  let out = html ?? "";
  if (!out.trim()) return out;
  // Operate only on text outside HTML tags and JSON-LD <script> blocks.
  const scriptBlocks: string[] = [];
  out = out.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, (m) => {
    scriptBlocks.push(m);
    return `__JSONLD_KEEP_${scriptBlocks.length - 1}__`;
  });
  out = out.replace(/(^|>)([^<]+)(?=<|$)/g, (_m, lead: string, text: string) => {
    let t = text;
    t = t.replace(/&#0*39;|&#x0*27;|&apos;/gi, "'");
    t = t.replace(/(?<!\.)\.\.(?!\.)/g, ".");
    t = t.replace(/,,+/g, ",");
    t = t.replace(/::+/g, ":");
    t = t.replace(/([A-Za-z0-9)])\s+([,.;:!?])(?=\s|$)/g, "$1$2");
    t = t.replace(/[ \t]{2,}/g, " ");
    return `${lead}${t}`;
  });
  for (let i = 0; i < scriptBlocks.length; i += 1) {
    out = out.replace(`__JSONLD_KEEP_${i}__`, scriptBlocks[i]!);
  }
  return out;
}

/** Normalize spacing between block elements, unwrap `<p><script>...</script></p>`, and trim stray leading/trailing whitespace inside tags. */
export function normalizeHarnessHtmlSpacing(html: string): string {
  let out = html ?? "";
  if (!out.trim()) return out;
  out = out.replace(/<p\b[^>]*>\s*(<script\b[^>]*>[\s\S]*?<\/script>)\s*<\/p>/gi, "$1");
  out = stripEmptyInlineAndHeadingTags(out);
  out = out.replace(/<(p|li|td|th|h[1-6])(\b[^>]*)>[ \t]+/gi, "<$1$2>");
  out = out.replace(/[ \t]+<\/(p|li|td|th|h[1-6])>/gi, "</$1>");
  out = out.replace(/(?:<br\s*\/?>\s*){2,}/gi, "<br>");
  out = out.replace(/(<\/(?:p|h[1-6]|ul|ol|table|blockquote|div)>)\s*\n?\s*(<(?:p|h[1-6]|ul|ol|table|blockquote|div)\b)/gi, "$1\n$2");
  out = out.replace(/\n{3,}/g, "\n\n");
  return out.trim();
}

/**
 * Scan final HTML for real content defects that require meaningful LLM repair:
 * - Empty or punctuation-only `<td>` / `<th>` cells (e.g. `<td>.</td>`, `<td>-</td>`)
 * - Ragged HTML tables (0 data rows or `<td>` count mismatch vs `<thead>` `<th>` count)
 * - Truncated/dangling sentences ending on articles/prepositions/conjunctions (e.g. `"starts with a."`)
 * - Unresolved template/placeholder/code leaks (`[[LINK:...]]`, `{{...}}`, `[CITY]`, `HARNESSPH0END`, `[object Object]`)
 * - Surviving raw markdown (`**bold**`, `## Heading`, raw pipe tables)
 */
export function scanHarnessHtmlContentDefects(html: string): HarnessHtmlContentDefect[] {
  const src = html ?? "";
  if (!src.trim()) return [];
  const defects: HarnessHtmlContentDefect[] = [];
  const withoutScripts = src.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");

  const cellRe = /<(td|th)\b[^>]*>[\s\S]*?<\/\1>/gi;
  let m: RegExpExecArray | null;
  while ((m = cellRe.exec(withoutScripts)) !== null) {
    const inner = m[0].replace(/^<(?:td|th)\b[^>]*>/i, "").replace(/<\/(?:td|th)>$/i, "");
    if (isCellTextBlankOrPunctuationOnly(inner)) {
      defects.push({ kind: "empty_or_punctuation_cell", snippet: m[0] });
    }
  }

  const tableRe = /<table\b[^>]*>[\s\S]*?<\/table>/gi;
  while ((m = tableRe.exec(withoutScripts)) !== null) {
    const tableHtml = m[0];
    const thMatches = tableHtml.match(/<thead\b[^>]*>[\s\S]*?<\/thead>/i)?.[0]?.match(/<th\b/gi);
    const headerCols = thMatches?.length ?? 0;
    const bodyHtml = tableHtml.match(/<tbody\b[^>]*>[\s\S]*?<\/tbody>/i)?.[0] ?? tableHtml;
    const bodyRows = bodyHtml.match(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi) ?? [];
    const dataRows = bodyRows.filter((r) => /<td\b/i.test(r));
    if (dataRows.length === 0) {
      defects.push({ kind: "ragged_table", snippet: tableHtml.slice(0, 240) });
    } else if (headerCols > 0) {
      for (const row of dataRows) {
        const tdCount = (row.match(/<td\b/gi) ?? []).length;
        if (tdCount !== headerCols) {
          defects.push({ kind: "ragged_table", snippet: row.slice(0, 240) });
        }
      }
    }
  }

  const blockRe = /<(p|li|td)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  while ((m = blockRe.exec(withoutScripts)) !== null) {
    const tag = m[1]!.toLowerCase();
    const inner = m[2] ?? "";
    const plain = plainHtmlText(inner);
    if (!plain) continue;
    if (tag === "li" && isLabelOnlyBullet(inner)) {
      defects.push({ kind: "empty_label_bullet", snippet: m[0] });
    }
    if (
      DANGLING_SENTENCE_END_RE.test(plain) ||
      MID_SENTENCE_COLLISION_RE.test(plain)
    ) {
      defects.push({ kind: "dangling_sentence", snippet: m[0] });
    } else if (tag === "p" && plain.split(/\s+/).length >= 4 && /[,;:-]\s*$/.test(plain)) {
      defects.push({ kind: "dangling_sentence", snippet: m[0] });
    }
    if (TEMPLATE_OR_CODE_LEAK_RE.test(plain)) {
      defects.push({ kind: "template_or_code_leak", snippet: m[0] });
    }
  }

  const openDivs = (withoutScripts.match(/<div\b/gi) ?? []).length;
  const closeDivs = (withoutScripts.match(/<\/div\b/gi) ?? []).length;
  if (closeDivs > openDivs) {
    defects.push({
      kind: "orphan_div",
      snippet: withoutScripts.slice(Math.max(0, withoutScripts.length - 240)),
    });
  }

  const pricingSectionRe = /<h2\b[^>]*>[\s\S]*?<\/h2>([\s\S]*?)(?=<h2\b|$)/gi;
  const pricingMatches: string[] = [];
  while ((m = pricingSectionRe.exec(withoutScripts)) !== null) {
    const sectionPlain = plainHtmlText(m[1] ?? "");
    if (/\bpricing\s+for\b[\s\S]{0,80}\$\s?\d|\btypically\s+ranges\s+from\s+\$\s?\d/i.test(sectionPlain)) {
      pricingMatches.push(m[0].slice(0, 280));
    }
  }
  if (pricingMatches.length >= 2) {
    for (const dup of pricingMatches.slice(1)) {
      defects.push({ kind: "repeated_pricing_boilerplate", snippet: dup });
    }
  }

  const truncatedSourceLinkRe = /<a\b[^>]*data-fact-source=["']1["'][^>]*>([^<]*(?:\u2026|\.\.\.)\s*)<\/a>/gi;
  while ((m = truncatedSourceLinkRe.exec(withoutScripts)) !== null) {
    defects.push({ kind: "truncated_source_url", snippet: m[0].slice(0, 220) });
  }

  const scriptRe = /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  while ((m = scriptRe.exec(src)) !== null) {
    try {
      const parsed = JSON.parse((m[1] ?? "").trim());
      if (parsed?.["@type"] === "FAQPage" && (!Array.isArray(parsed.mainEntity) || parsed.mainEntity.length === 0)) {
        defects.push({ kind: "invalid_json_ld", snippet: m[0].slice(0, 200) });
      }
    } catch {
      defects.push({ kind: "invalid_json_ld", snippet: m[0].slice(0, 200) });
    }
  }

  const brokenNap = withoutScripts.match(BROKEN_NAP_STRAY_CHAR_RE) ?? withoutScripts.match(DUPLICATE_NAP_LINK_RE);
  if (brokenNap) {
    defects.push({ kind: "broken_nap_link", snippet: brokenNap[0].slice(0, 240) });
  }

  GENERIC_SINGLE_WORD_ANCHOR_RE.lastIndex = 0;
  let anchorMatch: RegExpExecArray | null;
  while ((anchorMatch = GENERIC_SINGLE_WORD_ANCHOR_RE.exec(withoutScripts)) !== null) {
    if (/data-nap-link="1"/i.test(anchorMatch[0])) continue;
    defects.push({ kind: "generic_single_word_anchor", snippet: anchorMatch[0].slice(0, 200) });
  }

  // Flag unfinished Recommendation blocks (<h3>Our Recommendation: ...</h3> or <h3>Recommendation: ...</h3> followed by a stub <p> of < 12 words or no <p>).
  const recRe = /<h3\b[^>]*>\s*(?:Our\s+)?Recommendation\b[\s\S]*?<\/h3>\s*(?:(<p\b[^>]*>[\s\S]*?<\/p>))?/gi;
  while ((m = recRe.exec(withoutScripts)) !== null) {
    const pHtml = m[1] ?? "";
    const pWords = plainHtmlText(pHtml).split(/\s+/).filter(Boolean).length;
    if (pWords < 12) {
      defects.push({ kind: "incomplete_recommendation", snippet: m[0].slice(0, 260) });
    }
  }

  if (
    BOLD_MARKDOWN_RE.test(withoutScripts) ||
    MARKDOWN_H2_LINE_RE.test(withoutScripts) ||
    RAW_PIPE_TABLE_ROW_RE.test(withoutScripts)
  ) {
    defects.push({ kind: "raw_markdown_leak", snippet: withoutScripts.slice(0, 200) });
  }

  const paragraphRe = /<p\b[^>]*>([\s\S]*?)<\/p>/gi;
  while ((m = paragraphRe.exec(withoutScripts)) !== null) {
    const plain = plainHtmlText(m[1] ?? "");
    if (!plain) continue;
    if (DATE_TOKEN_OPENER_RE.test(plain)) {
      defects.push({ kind: "date_token_opener", snippet: m[0].slice(0, 240) });
    }
    if (META_LINK_SCAFFOLDING_RE.test(plain)) {
      defects.push({ kind: "meta_link_scaffolding", snippet: m[0].slice(0, 240) });
    }
  }

  return defects;
}

/**
 * A loose fragment after a block is either the rest of a cut-off paragraph or a repeat of one.
 * Cut-off paragraphs get the missing tail appended. A repeat of a finished paragraph is the broken copy.
 */
export function removeOrphanDuplicateHtmlFragments(html: string): string {
  const src = html ?? "";
  if (!src.trim()) return src;
  const re =
    /(<\/(?:p|ul|ol|h[1-6]|table|div)>)\s*((?:(?!<(?:p|ul|ol|h[1-6]|table|div|li)\b)[\s\S])+?)(?=<(?:p|ul|ol|h[1-6]|table|div|li)\b)/gi;
  let out = "";
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(src)) !== null) {
    const close = match[1] ?? "";
    const stray = match[2] ?? "";
    const text = plainHtmlText(stray);
    out += src.slice(last, match.index);
    const paragraphOpen = out.toLowerCase().lastIndexOf("<p");
    const paragraphPlain =
      paragraphOpen >= 0 ? plainHtmlText(out.slice(paragraphOpen)) : "";
    const cutOffParagraph = /^<\/p>$/i.test(close) && paragraphPlain && !endsSentence(paragraphPlain);
    if (text.length >= 20 && cutOffParagraph) {
      const body = stray.replace(/<\/p>\s*$/i, "").replace(/^\s+/, "");
      const gap = body.startsWith("<") || /\s$/.test(out) ? " " : "";
      out += `${gap}${body}</p>`;
    } else if (text.length >= 40 && plainHtmlText(out).includes(text.slice(0, 80))) {
      out += close;
    } else {
      out += match[0];
    }
    last = match.index + match[0].length;
  }
  out += src.slice(last);
  return out;
}

export function repairHarnessHtmlMarkdownLeaks(html: string): string {
  const src = html ?? "";
  if (!src.trim()) return src;
  let out = repairMarkdownBoldInParagraphs(src);
  if (BOLD_MARKDOWN_RE.test(out)) {
    out = convertMarkdownBoldSpansInText(out);
  }
  return out;
}

function normalizeComparableUrl(rawUrl: string): string {
  const trimmed = (rawUrl ?? "").trim();
  if (!trimmed) return "";
  try {
    const u = new URL(trimmed.startsWith("http") ? trimmed : `https://${trimmed}`);
    const host = u.hostname.replace(/^www\./i, "").toLowerCase();
    const path = (u.pathname || "/").replace(/\/+$/, "").toLowerCase() || "/";
    return `${host}${path}`;
  } catch {
    return trimmed.toLowerCase().replace(/\/+$/, "");
  }
}

/** Deterministically unwrap any <a> tag pointing to the current article's own URL. */
export function unwrapSelfLinksInHtml(html: string, currentPageUrl?: string): string {
  const src = html ?? "";
  const selfKey = currentPageUrl ? normalizeComparableUrl(currentPageUrl) : "";
  if (!src.trim() || !selfKey) return src;
  return src.replace(
    /<a\b([^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*)>([\s\S]*?)<\/a>/gi,
    (full, _attrs: string, href: string, inner: string) => {
      if (!/^https?:\/\//i.test(href.trim())) return full;
      if (normalizeComparableUrl(href) === selfKey) return inner;
      return full;
    },
  );
}

/**
 * Standardize plain-text body H2 and H3 headings to consistent Standard English Title Case.
 * Leaves FAQ question H3s inside <div class="flo-faq"> / <summary> untouched.
 */
export function normalizeBodyHeadingTitleCaseInHtml(html: string): string {
  const src = html ?? "";
  if (!src.trim()) return src;
  const faqIdx = src.search(/<div\b[^>]*class=["'][^"']*\bflo-faq\b[^"']*["'][^>]*>|<h2\b[^>]*id=["']faq["'][^>]*>/i);
  const bodyPart = faqIdx >= 0 ? src.slice(0, faqIdx) : src;
  const faqPart = faqIdx >= 0 ? src.slice(faqIdx) : "";
  const normalizedBody = bodyPart.replace(
    /<(h[23])(\b[^>]*)>([^<]+)<\/\1>/gi,
    (full, tag: string, attrs: string, innerText: string) => {
      const trimmed = innerText.trim();
      if (!trimmed || trimmed.endsWith("?")) return full;
      if (/id=["'](?:research|research-and-fact-checking)["']/i.test(attrs)) return full;
      const decoded = trimmed.replace(/&amp;/g, "&");
      const titled = toStandardTitleCase(decoded).replace(/&/g, "&amp;");
      return `<${tag}${attrs}>${titled}</${tag}>`;
    },
  );
  return `${normalizedBody}${faqPart}`;
}

/** Stage A: Deterministic HTML proof & mechanical cleanup (no LLM call). */
export function runDeterministicHarnessHtmlCleanup(
  html: string,
  opts?: { currentPageUrl?: string },
): string {
  const initial = (html ?? "").trim();
  if (!initial) return html ?? "";
  let out = reviewBlogHtmlBeforeUpload(initial).html;
  out = repairHarnessHtmlMarkdownLeaks(out);
  out = removeOrphanDuplicateHtmlFragments(out);
  out = unwrapSelfLinksInHtml(out, opts?.currentPageUrl);
  out = repairSplitAnchorWords(out);
  out = repairSplitBrandAnchors(out);
  out = fixDuplicateBoldColons(out);
  out = stripTrailingPeriodsOnShortTableLabels(out);
  out = stripEmptyInlineAndHeadingTags(out);
  out = fixStrayPunctuationArtifacts(out);
  out = deduplicateInternalLinksInHtml(out);
  out = upgradeLegacyFloFaqTableHtml(out);
  out = repairInvalidFaqJsonLd(out);
  out = normalizeBodyHeadingTitleCaseInHtml(out);
  out = normalizeHarnessHtmlSpacing(out);
  return out;
}

/**
 * Stage C: Final deterministic safety net when defects still survive Stage B LLM repair.
 * Guarantees we never ship empty/punctuation-only table rows, empty tables, template leaks, or broken dangling sentences.
 */
export function applyFinalHtmlDefectSafetyNet(html: string): string {
  let out = html ?? "";
  if (!out.trim()) return out;

  // 1. Strip unresolved template/placeholder/code leaks.
  out = out.replace(/HARNESSPH\d+END/g, "");
  out = out.replace(/\{\{[^}]+\}\}/g, "");
  out = out.replace(/\[(?:CITY|STATE|BRAND|INSERT[^\]]*)\]/gi, "");
  out = out.replace(/\[object Object\]/g, "");

  // 2. Drop any <tr> whose <td> cells are all blank/punctuation-only, or any <table> left with 0 valid data rows.
  out = out.replace(/<table\b[^>]*>[\s\S]*?<\/table>/gi, (tableHtml) => {
    const cleanedTable = tableHtml.replace(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi, (rowHtml) => {
      if (!/<td\b/i.test(rowHtml)) return rowHtml;
      const tdInners = Array.from(rowHtml.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)).map((m) => m[1] ?? "");
      if (tdInners.length === 0) return "";
      const allBlank = tdInners.every((inner) => isCellTextBlankOrPunctuationOnly(inner));
      if (allBlank) return "";
      const anyBlank = tdInners.some((inner) => isCellTextBlankOrPunctuationOnly(inner));
      return anyBlank ? "" : rowHtml;
    });
    const remainingDataRows = (cleanedTable.match(/<tr\b[^>]*>[\s\S]*?<td\b[\s\S]*?<\/tr>/gi) ?? []).length;
    return remainingDataRows === 0 ? "" : cleanedTable;
  });

  // 3. Drop any unfixable label-only <li> (e.g. <li><strong>Best for winter:</strong></li>).
  out = out.replace(/<li\b[^>]*>([\s\S]*?)<\/li>/gi, (full, inner: string) =>
    isLabelOnlyBullet(inner) ? "" : full,
  );

  // 4. Trim unfixable dangling or comma-ended trailing sentence from <p> blocks (preserve prior intact sentences).
  out = out.replace(/<p(\b[^>]*)>([\s\S]*?)<\/p>/gi, (full, attrs: string, inner: string) => {
    const plain = plainHtmlText(inner);
    const isBroken =
      !plain ||
      DANGLING_SENTENCE_END_RE.test(plain) ||
      (plain.split(/\s+/).length >= 4 && /[,;:-]\s*$/.test(plain));
    if (!isBroken) return full;
    const sentences = inner.split(/(?<=[.!?]["']?)\s+(?=[A-Z<])/);
    if (sentences.length > 1) {
      const kept = sentences.slice(0, -1).join(" ").trim();
      const keptPlain = plainHtmlText(kept);
      if (kept && !DANGLING_SENTENCE_END_RE.test(keptPlain) && !/[,;:-]\s*$/.test(keptPlain)) {
        return `<p${attrs}>${kept}</p>`;
      }
    }
    return "";
  });

  // 5. Rebuild or strip any remaining invalid JSON-LD block.
  out = repairInvalidFaqJsonLd(out);

  return runDeterministicHarnessHtmlCleanup(out);
}

const HtmlRepairEditsSchema = z.object({
  edits: z.array(
    z.object({
      brokenHtml: z.string().min(4),
      fixedHtml: z.string().min(4),
    }),
  ),
});

const HTML_REPAIR_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["edits"],
  properties: {
    edits: {
      type: "array",
      maxItems: 20,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["brokenHtml", "fixedHtml"],
        properties: {
          brokenHtml: { type: "string" },
          fixedHtml: { type: "string" },
        },
      },
    },
  },
} as const;

export type AuditInternalLinkTarget = {
  url: string;
  title?: string;
};

export type ExtractedInternalLinkForAudit = {
  anchor: string;
  href: string;
  path: string;
};

function normalizeHost(rawUrl: string): string {
  try {
    return new URL(rawUrl.startsWith("http") ? rawUrl : `https://${rawUrl}`).hostname
      .replace(/^www\./i, "")
      .toLowerCase();
  } catch {
    return "";
  }
}

/**
 * Extract all internal `<a href="...">anchor</a>` pairs from article HTML for topical-relevance auditing.
 * Skips NAP links (`data-nap-link="1"`), external fact sources (`data-fact-source="1"`), hashes, tel:, and mailto:.
 */
export function extractInternalLinksForAudit(
  html: string,
  siteUrl?: string,
): ExtractedInternalLinkForAudit[] {
  const src = (html ?? "").replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
  if (!src.includes("<a")) return [];
  const targetHost = siteUrl ? normalizeHost(siteUrl) : "";
  const results: ExtractedInternalLinkForAudit[] = [];
  const re = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src)) !== null) {
    const attrs = m[1] ?? "";
    if (/data-nap-link="1"/i.test(attrs) || /data-fact-source="1"/i.test(attrs)) continue;
    const hrefMatch = attrs.match(/\bhref=["']([^"']+)["']/i);
    const href = (hrefMatch?.[1] ?? "").trim();
    if (!href || href.startsWith("#") || /^(?:mailto|tel|javascript):/i.test(href)) continue;
    const anchor = plainHtmlText(m[2] ?? "");
    if (!anchor) continue;
    if (href.startsWith("/")) {
      results.push({ anchor, href, path: href });
      continue;
    }
    try {
      const parsed = new URL(href);
      const host = parsed.hostname.replace(/^www\./i, "").toLowerCase();
      if (targetHost && host !== targetHost) continue;
      results.push({ anchor, href, path: `${parsed.pathname}${parsed.search}` || "/" });
    } catch {
      // skip malformed href
    }
  }
  return results;
}

export type RunHarnessHtmlQualityControlArgs = {
  html: string;
  apiKey?: string;
  model?: string;
  siteId?: string | null;
  /** Site origin (e.g. https://neodigital.ca) used to identify internal links for topical relevance auditing. */
  siteUrl?: string;
  /** Current post URL (stripped deterministically so the page never self-links). */
  currentPageUrl?: string;
  /** Optional verified site URLs so the AISEO editor can repoint mismatched internal links to relevant destinations. */
  validInternalLinks?: AuditInternalLinkTarget[];
  /** Default true when apiKey is present: always run 1 full surgical HTML & editorial audit pass. */
  alwaysRunEditorialAudit?: boolean;
  signal?: AbortSignal;
};

/**
 * 3-stage pre-upload & live-audit HTML Proof & Content Repair gate:
 * - Stage A: deterministic mechanical proof (self-links, split brands, dedupe links, bold colons, short table labels, empty tags, spacing, heading casing, &#39;).
 * - Stage B: unconditional 1-pass Full HTML & Editorial Proofreader Audit (when apiKey is present), plus 1 retry pass if structural defects remain.
 * - Stage C: final deterministic safety net so no unfixable empty cell, ragged table, template leak, or dangling sentence ships.
 * Never rejects the article.
 */
export async function runHarnessHtmlQualityControl(
  args: RunHarnessHtmlQualityControlArgs,
): Promise<string> {
  const initial = (args.html ?? "").trim();
  if (!initial) return args.html ?? "";

  const cleanupOpts = args.currentPageUrl ? { currentPageUrl: args.currentPageUrl } : undefined;
  let out = runDeterministicHarnessHtmlCleanup(initial, cleanupOpts);
  let defects = scanHarnessHtmlContentDefects(out);
  const runFullAudit = Boolean(args.apiKey?.trim()) && args.alwaysRunEditorialAudit !== false;
  if (defects.length === 0 && !runFullAudit) {
    return out;
  }

  if (args.apiKey?.trim()) {
    // Single pass max so HTML QC never triggers a second sequential full-article LLM wait.
    try {
      const defectList =
        defects.length > 0
          ? defects
              .slice(0, 10)
              .map((d, i) => `${i + 1}. [${d.kind}] ${d.snippet}`)
              .join("\n")
          : "(None flagged by regex — audit the full article yourself as a senior AISEO/GEO & HTML editor for any incomplete/stub sentences, repeated pricing boilerplate, mismatched or self internal links, unlinked awkward anchor-title phrases, date-token evergreen openers, meta-link scaffolding, third-person voice switches, misplaced whole-article summary bullet lists, truncated source URL labels, FAQ Q/A mismatches, geo/city drift, repetitive keyword/SEO phrasing, split brand anchors, generic single-word anchors, broken NAP links, empty cells/bullets, multi-brand product parity gaps, or exposed AI guardrails. Return {\"edits\":[]} only if the article is genuinely 95+ publication-ready.)";
      const internalLinks = extractInternalLinksForAudit(out, args.siteUrl);
      const internalLinkList =
        internalLinks.length > 0
          ? internalLinks
              .slice(0, 35)
              .map((l, i) => `${i + 1}. "${l.anchor}" -> ${l.path} (${l.href})`)
              .join("\n")
          : "(None found)";
      const selfKey = args.currentPageUrl ? normalizeComparableUrl(args.currentPageUrl) : "";
      const pagePool: string[] = [];
      const blogPool: string[] = [];
      for (const t of args.validInternalLinks ?? []) {
        const url = t?.url?.trim();
        if (!url) continue;
        if (selfKey && normalizeComparableUrl(url) === selfKey) continue;
        if (isExcludedBlogPlayLinkUrl(url)) continue;
        const label = t.title?.trim() ? ` — ${t.title.trim()}` : "";
        const line = `- ${url}${label}`;
        if (/\/blog\//i.test(url)) blogPool.push(line);
        else pagePool.push(line);
      }
      const validTargetPool = [...pagePool, ...blogPool].slice(0, 100).join("\n");
      const { content } = await postOpenRouterAppChat({
        apiKey: args.apiKey.trim(),
        model: args.model?.trim() || getMetaModel(args.siteId ?? undefined),
        siteId: args.siteId ?? undefined,
        temperature: 0.2,
        maxTokens: openRouterMaxOutputTokens(),
        reasoning: { effort: "minimal", exclude: true },
        signal: args.signal,
        system: [
          "You are a senior AISEO/GEO and HTML editor auditing and fixing a finished WordPress article to publication-ready quality.",
          "Audit the ENTIRE article HTML (plus any pre-flagged items and the full internal links list) and surgically fix EVERY real AISEO/GEO or HTML defect:",
          "(1) Incomplete/stub/truncated sentences and mid-sentence collisions (e.g. 'and cause, so', 'and before recommending', 'here,.', 'complex,.', 'dealing with, corroded', '<p>Brand recommends.</p>', comma-ended paragraphs). Complete them with concrete hardware, repair/install method, why full replacement is or isn't needed, and practical outcome grounded strictly in the article;",
          "(2) AISEO/GEO quality & voice consistency: FAQ answers that do not match the exact room/orientation/subject asked in their question, geo/city drift inside examples or blockquotes (keep aligned to the page's target city), repetitive exact-match keyword stuffing, consecutive-section repetition that adds no new information, third-person voice switches inside recommendation subheadings/paragraphs (use consistent first-person 'Our Recommendation: ...' and 'We recommend ...' when the article speaks as 'we'), misplaced whole-article 'Best for ...' summary bullet lists sitting at the bottom of an unrelated process/measuring/installing section (remove or relocate cleanly), and synthetic prompt-question blockquotes;",
          "(3) Pricing discipline (CRITICAL): NEVER invent dollar ranges or inject pricing boilerplate into sections. If repetitive pricing boilerplate (e.g. 'Pricing for ... typically ranges from $...') appears across multiple sections, REMOVE the redundant copies so pricing appears at most once in a single dedicated cost/pricing section (or remove unsourced pricing boilerplate entirely);",
          `(4) Internal link topical relevance & natural anchors (CRITICAL): Inspect EVERY internal link in INTERNAL LINKS TO AUDIT FOR TOPICAL RELEVANCE. Compare each anchor text and its surrounding sentence against the destination URL slug/path. Whenever an internal link points to an unrelated/mismatched page or the article's own URL, ALWAYS repoint its href to a genuinely relevant unused URL from VERIFIED SITE URLS AVAILABLE FOR REPOINTING (never invent URLs) — unwrap to plain text ONLY for true self-links (href matches the current page) or broken/placeholder hrefs when no verified unused URL exists. Every eligible body H2 (not Overview, not FAQ, not Answer, not Research) must retain at least ${MIN_INTERNAL_LINKS_PER_BODY_H2} relevant internal links when verified URLs exist (target ${TARGET_INTERNAL_LINKS_PER_BODY_H2}); never strip a body H2 down to 0 links. Never strip valid on-topic internal links. Smooth meta-link scaffolding ('explained on our site', 'detailed on our page', 'featured on our website', 'in our guide') and stiff exact-match keyword wrappers into concise natural 2-4 word noun-phrase anchors woven mid-sentence. Also scan prose for awkward unlinked link-phrase leftovers where a stripped or missing link left a raw post-title clause in plain text (e.g. 'during what happens at a consultation') and rewrite those phrases into natural grammatical English (or link them to an unused matching URL from VERIFIED SITE URLS). Also fix split brand/product anchors, generic single-word anchors, broken/duplicated NAP links, or stray characters after </a>;`,
          "(5) HTML & structural defects: orphan closing </div> with no matching open (especially around FAQ), missing <div class=\"flo-faq\"> around <h2 id=\"faq\"> + <details>, nested <h3> inside <summary> (unwrap to clean <summary>Question</summary>), empty or punctuation-only <td> cells, ragged tables, redundant summary tables above matching <h3> subsections, empty label bullets, invalid JSON-LD, exposed AI editorial guardrails, or raw markdown/template leaks;",
          "(6) Research section & editorial note E-E-A-T + date-token cleanup: preserve the mandatory <h2 id=\"research\">Research</h2> section and its research paragraph intact (never delete it); ensure aside.pulse-editorial-note (or legacy Research & Fact-Checking) source bullets display clean human-readable document/source titles rather than raw truncated URL strings (never 'example.gov/path/to/file...'); References may list only third-party external URLs (manufacturer, government, industry). Never list the connected client's own pages, blogs, or service URLs as References. Internal links belong in the body, never in the References list. Polish thin attribution lines with concrete local credentials already supported by the article without inventing fake certifications, prices, or URLs, and strip date-token evergreen openers ('In December 2026, many shoppers…', 'As of [Month Year], homeowners…') into timeless prose;",
          "(7) Factual Consistency, Multi-Brand Parity, Recommendation Alignment & Spec Grounding (CRITICAL): Overview, [ILLUSTRATIVE]/Answer, body H2s, tables, and FAQ must agree on the product/method recommendation for the same room/job. When Answer, FAQ, or site context names two or more carried partner brands (for example Hunter Douglas and ALTA), ensure eligible body H2s give balanced coverage across those verified brands using only product lines already present in the article or inventory — never invent SKUs or drop a secondary carried brand from the body after naming it in Answer/FAQ. Fix Overview or body copy that names a different product or brand SKU than the Real-World Example / Our Recommendation pick for that scenario. Prose and tables must agree on physical specs (mounting depth, clearance, casing size, ratings): never leave a sentence that warns against an assumption then asserts that exact unverified measurement in the next sentence or table cell. Prefer removing or softening invented exact measurements over inventing new numbers. Keep grounded figures that already match across the article;",
          "Rules: brokenHtml must be an exact contiguous substring of the article HTML (include surrounding <p>...</p>, <li>...</li>, <table>...</table>, <div class=\"flo-faq\">...</div>, or <tr>...</tr> context so it matches uniquely). fixedHtml must be complete, natural, human-sounding grammatical English in valid HTML, keeping genuinely relevant <a> hrefs, headings, and structure intact while repointing mismatched internal links (prefer repoint over unwrap) and removing redundant boilerplate. Never invent URLs or dollar ranges. Return {\"edits\":[]} ONLY when zero AISEO, internal-link-relevance, or HTML defects exist.",
        ].join(" "),
        user: [
          `PRE-FLAGGED DEFECTS:\n${defectList}`,
          `INTERNAL LINKS TO AUDIT FOR TOPICAL RELEVANCE (anchor -> destination):\n${internalLinkList}`,
          validTargetPool
            ? `VERIFIED SITE URLS AVAILABLE FOR REPOINTING (use ONLY these when fixing a mismatched internal link; prefer repointing over unwrapping; never leave a body H2 with 0 internal links when this list is non-empty):\n${validTargetPool}`
            : "",
          `ARTICLE HTML:\n${out.slice(0, 48000)}`,
        ]
          .filter(Boolean)
          .join("\n\n"),
        responseFormat: {
          type: "json_schema",
          json_schema: {
            name: "harness_html_defect_repairs",
            strict: false,
            schema: HTML_REPAIR_JSON_SCHEMA,
          },
        },
      });
      const parsed = parseModelJson(content, HtmlRepairEditsSchema, "harness html defect repairs");
      for (const edit of parsed.edits) {
        const broken = edit.brokenHtml.trim();
        const fixed = edit.fixedHtml.trim();
        if (!broken || !fixed || broken === fixed) continue;
        if (!out.includes(broken)) continue;
        out = out.replace(broken, fixed);
      }
      out = runDeterministicHarnessHtmlCleanup(out, cleanupOpts);
      defects = scanHarnessHtmlContentDefects(out);
    } catch (err) {
      if (args.signal?.aborted) throw err;
      logger.warn("[Harness HTML QC] Full audit pass skipped (non-fatal):", err);
    }
  }

  if (defects.length > 0) {
    out = applyFinalHtmlDefectSafetyNet(out);
    out = unwrapSelfLinksInHtml(out, args.currentPageUrl);
  }

  return out;
}
