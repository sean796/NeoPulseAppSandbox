/**
 * Content Optimizer + bulk upload: append a visible FAQ H2 + Q&A table from schema entries.
 * Stages on the grid / post HTML; WordPress write happens via Upload.
 */

import { stitchHarnessSections } from "@/lib/bulk/bulk-harness-outline";
import { isFaqStyleHeadingTitle } from "@/lib/content-generation/faq-heading-policy";
import { repairFaqEntriesFromSchema, type FaqEntry } from "@/lib/faq-entries";
import { plainTextFromH2InnerHtml } from "@/lib/overview/overview-blog-headers-extract";

export const HARNESS_FAQ_ANCHOR_ID = "faq";
export const FLO_FAQ_CLASS = "flo-faq";

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function isTagBoundaryChar(ch: string | undefined): boolean {
  if (!ch || ch.length === 0) return true;
  const c = ch.charCodeAt(0);
  if (c <= 32) return true;
  return ch === "/" || ch === ">";
}

function findH2OpenPositions(html: string): number[] {
  const low = html.toLowerCase();
  const out: number[] = [];
  let i = 0;
  while (i < html.length) {
    const lt = html.indexOf("<", i);
    if (lt === -1) break;
    if (low.startsWith("<h2", lt) && isTagBoundaryChar(html[lt + 3])) {
      out.push(lt);
      i = lt + 1;
      continue;
    }
    i = lt + 1;
  }
  return out;
}

function headingOpenHasFaqId(html: string, openAt: number): boolean {
  const gt = html.indexOf(">", openAt);
  if (gt < 0) return false;
  const openTag = html.slice(openAt, gt).toLowerCase();
  const needle = `id="${HARNESS_FAQ_ANCHOR_ID}"`;
  const needle2 = `id='${HARNESS_FAQ_ANCHOR_ID}'`;
  return openTag.includes(needle) || openTag.includes(needle2);
}

export function isFaqHeadingTitle(title: string): boolean {
  return isFaqStyleHeadingTitle(title);
}

function faqSectionEndAt(html: string, openAt: number): number {
  const positions = findH2OpenPositions(html);
  for (const pos of positions) {
    if (pos <= openAt) continue;
    return pos;
  }
  return html.length;
}

function openTagHasFloFaqClass(openTagLower: string): boolean {
  const cls = FLO_FAQ_CLASS.toLowerCase();
  if (openTagLower.includes(`class="${cls}"`) || openTagLower.includes(`class='${cls}'`)) {
    return true;
  }
  if (openTagLower.includes(`class="${cls} `) || openTagLower.includes(`class='${cls} `)) {
    return true;
  }
  if (openTagLower.includes(` ${cls}"`) || openTagLower.includes(` ${cls}'`)) {
    return true;
  }
  return openTagLower.includes(` ${cls} `);
}

/** Start index of `<div class="flo-faq">` immediately before the FAQ H2, or -1. */
function findPrecedingFloFaqDivOpen(html: string, h2OpenAt: number): number {
  const low = html.toLowerCase();
  let searchEnd = h2OpenAt;
  for (let guard = 0; guard < 8; guard += 1) {
    const div = low.lastIndexOf("<div", searchEnd - 1);
    if (div < 0) return -1;
    const gt = html.indexOf(">", div);
    if (gt < 0 || gt >= h2OpenAt) {
      searchEnd = div;
      continue;
    }
    const openTag = low.slice(div, gt + 1);
    if (openTagHasFloFaqClass(openTag)) {
      const between = html.slice(gt + 1, h2OpenAt).trim();
      if (!between) return div;
    }
    searchEnd = div;
  }
  return -1;
}

/** Trailing FAQ replacement: exact FAQ titles and h2#faq only (not mid-article question headings). */
function isTrailingFaqReplaceHeading(title: string): boolean {
  const key = (title ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
  return key === "faq" || key === "frequently asked questions";
}

function h2TitleAt(html: string, openAt: number): string {
  const gt = html.indexOf(">", openAt);
  if (gt < 0) return "";
  const low = html.toLowerCase();
  const close = low.indexOf("</h2>", gt + 1);
  const inner = close === -1 ? html.slice(gt + 1) : html.slice(gt + 1, close);
  return plainTextFromH2InnerHtml(inner).trim();
}

/** Include Gutenberg `<!-- wp:heading -->` wrapper when it opens the FAQ section. */
function faqBlockStartBeforeH2(html: string, h2OpenAt: number): number {
  const slice = html.slice(0, h2OpenAt);
  const wpHeading = slice.lastIndexOf("<!-- wp:heading");
  if (wpHeading < 0) return h2OpenAt;
  const between = slice.slice(wpHeading, h2OpenAt);
  if (between.includes("<h2") || between.includes("<H2")) return wpHeading;
  return h2OpenAt;
}

/** End index right after the matching `</div>` for a `<div ...>` starting at `divOpenAt`, or -1. */
function findMatchingDivCloseEnd(html: string, divOpenAt: number): number {
  const low = html.toLowerCase();
  const firstGt = html.indexOf(">", divOpenAt);
  if (firstGt < 0) return -1;
  let depth = 1;
  let i = firstGt + 1;
  while (i < html.length && depth > 0) {
    const lt = html.indexOf("<", i);
    if (lt < 0) break;
    if (low.startsWith("<div", lt) && isTagBoundaryChar(html[lt + 4])) {
      depth += 1;
      i = lt + 4;
      continue;
    }
    if (low.startsWith("</div", lt) && isTagBoundaryChar(html[lt + 5])) {
      depth -= 1;
      const gt = html.indexOf(">", lt);
      if (gt < 0) return -1;
      i = gt + 1;
      if (depth === 0) return i;
      continue;
    }
    i = lt + 1;
  }
  return -1;
}

/** End index after a trailing `</div>` that closes flo-faq, else `from`. */
function endAfterClosingDiv(html: string, from: number): number {
  const low = html.toLowerCase();
  let i = from;
  while (i < html.length) {
    const c = html.charCodeAt(i);
    if (c <= 32) {
      i += 1;
      continue;
    }
    break;
  }
  if (low.startsWith("</div>", i)) return i + 6;
  return from;
}

function buildEmbeddedFaqPageJsonLd(
  entries: Array<{ question: string; answer: string }>,
): string {
  if (!entries.length) return "";
  const schema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: entries.map((e) => ({
      "@type": "Question",
      name: e.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: e.answer,
      },
    })),
  };
  const json = JSON.stringify(schema).replace(/</g, "\\u003c").replace(/>/g, "\\u003e");
  return `<script type="application/ld+json">${json}</script>`;
}

/** Build visible FAQ section HTML from backend Q/A entries + optional intro using semantic <details>/<summary><h3> markup. */
export function buildFaqSectionHtml(
  entries: FaqEntry[],
  introParagraph: string,
  opts?: { includeSchemaJsonLd?: boolean },
): string {
  const intro = (introParagraph ?? "").trim();

  const cleaned = repairFaqEntriesFromSchema(entries ?? [])
    .map((e) => ({
      question: String(e.question ?? "").trim(),
      answer: String(e.answer ?? "").trim(),
    }))
    .filter((e) => e.question.length > 0 && e.answer.length > 0);
  if (!cleaned.length) return "";

  const itemsHtml = cleaned
    .map(
      (e) =>
        `<details open>\n<summary><h3>${escapeHtml(e.question)}</h3></summary>\n<p>${escapeHtml(e.answer)}</p>\n</details>`,
    )
    .join("\n");

  // Do NOT embed <script type="application/ld+json"> inside WordPress post_content by default:
  // WP wpautop wraps <script> in <p><script>...</script></p> and WP shortcode/kses filters strip [...] arrays.
  // FAQPage JSON-LD is written cleanly to the ACF `faq` field via bulk-post-fields-seo-bundle.ts.
  const schemaScript =
    opts?.includeSchemaJsonLd === true ? buildEmbeddedFaqPageJsonLd(cleaned) : "";

  const inner = [
    `<h2 id="${HARNESS_FAQ_ANCHOR_ID}">FAQ</h2>`,
    ...(intro ? [`<p>${escapeHtml(intro)}</p>`] : []),
    itemsHtml,
    ...(schemaScript ? [schemaScript] : []),
  ].join("\n");

  return `<div class="${FLO_FAQ_CLASS}">\n${inner}\n</div>`;
}

function decodeHtmlToPlainText(raw: string): string {
  return (raw ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#(\d+);/g, (_m, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    })
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    })
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&reg;/gi, "®")
    .replace(/&trade;/gi, "™")
    .replace(/&ndash;/gi, "–")
    .replace(/&mdash;/gi, "—")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Upgrade any legacy `.flo-faq` / `#faq` `<table>` FAQ block in place to semantic
 * `<details open><summary><h3>Question</h3></summary><p>Answer</p></details>` markup.
 * Preserves content before and after the FAQ block (e.g. Research & Fact-Checking) and leaves
 * non-FAQ body comparison tables untouched.
 */
export function upgradeLegacyFloFaqTableHtml(html: string): string {
  const src = (html ?? "").trim();
  if (!src || !/<table\b/i.test(src)) return html ?? "";

  const positions = findH2OpenPositions(src);
  if (!positions.length) return html ?? "";

  let out = src;
  for (let i = positions.length - 1; i >= 0; i -= 1) {
    const openAt = positions[i]!;
    const divStart = findPrecedingFloFaqDivOpen(out, openAt);
    const title = h2TitleAt(out, openAt);
    const isFaqBlock =
      divStart >= 0 ||
      headingOpenHasFaqId(out, openAt) ||
      (i === positions.length - 1 && isTrailingFaqReplaceHeading(title));
    if (!isFaqBlock) continue;

    const start = divStart >= 0 ? divStart : faqBlockStartBeforeH2(out, openAt);
    const matchedDivEnd = divStart >= 0 ? findMatchingDivCloseEnd(out, divStart) : -1;
    let endAt = matchedDivEnd >= 0 ? matchedDivEnd : faqSectionEndAt(out, openAt);
    if (divStart >= 0 && matchedDivEnd < 0) {
      endAt = endAfterClosingDiv(out, endAt);
    }

    const block = out.slice(start, endAt);
    if (/<details\b/i.test(block) || !/<table\b/i.test(block)) continue;

    const entries: FaqEntry[] = [];
    const rowRe = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
    let rowMatch: RegExpExecArray | null;
    while ((rowMatch = rowRe.exec(block)) !== null) {
      const cells = Array.from((rowMatch[1] ?? "").matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)).map(
        (m) => decodeHtmlToPlainText(m[1] ?? ""),
      );
      if (cells.length < 2) continue;
      const question = cells[0]!;
      const answer = cells[1]!;
      if (!question || !answer) continue;
      if (question.toLowerCase() === "question" && answer.toLowerCase() === "answer") continue;
      entries.push({ question, answer });
    }
    if (!entries.length) continue;

    const introMatch = block.match(/<\/h2>\s*<p\b[^>]*>([\s\S]*?)<\/p>\s*<table\b/i);
    const rawIntro = introMatch?.[1] ? decodeHtmlToPlainText(introMatch[1]) : "";
    // Drop legacy intros that explicitly refer to "the table below" now that markup is <details>.
    const safeIntro = /\btable\b/i.test(rawIntro) ? "" : rawIntro;

    const rebuilt = buildFaqSectionHtml(entries, safeIntro, {
      includeSchemaJsonLd: false,
    });
    if (!rebuilt) continue;

    out = `${out.slice(0, start)}${rebuilt}${out.slice(endAt)}`;
  }

  return out;
}

/**
 * Remove previous FAQ blocks (flo-faq, h2#faq, trailing WordPress FAQ H2 + table) before re-append.
 * Mid-article FAQ-style headings are kept; only trailing FAQ sections at the end are removed.
 */
export function stripTrailingFaqSection(html: string): string {
  let src = (html ?? "").trim();
  if (!src) return src;

  for (let guard = 0; guard < 20; guard += 1) {
    const positions = findH2OpenPositions(src);
    if (!positions.length) break;

    let removed = false;
    for (let i = positions.length - 1; i >= 0; i -= 1) {
      const openAt = positions[i]!;
      const divStart = findPrecedingFloFaqDivOpen(src, openAt);
      const isHarnessFaq = headingOpenHasFaqId(src, openAt) || divStart >= 0;
      if (!isHarnessFaq) continue;
      const start = divStart >= 0 ? divStart : openAt;
      const matchedDivEnd = divStart >= 0 ? findMatchingDivCloseEnd(src, divStart) : -1;
      let endAt = matchedDivEnd >= 0 ? matchedDivEnd : faqSectionEndAt(src, openAt);
      if (divStart >= 0 && matchedDivEnd < 0) {
        endAt = endAfterClosingDiv(src, endAt);
      }
      src = `${src.slice(0, start)}${src.slice(endAt)}`.trim();
      removed = true;
      break;
    }
    if (removed) continue;

    const lastOpen = positions[positions.length - 1]!;
    const lastTitle = h2TitleAt(src, lastOpen);
    const isTrailingFaqHeading =
      isTrailingFaqReplaceHeading(lastTitle) || headingOpenHasFaqId(src, lastOpen);
    if (!isTrailingFaqHeading) break;

    const start = faqBlockStartBeforeH2(src, lastOpen);
    src = src.slice(0, start).trim();
  }
  return src;
}

export function resolveFaqSourceHtml(row: {
  postContentOptimized?: string;
  postContent?: string;
}): string {
  return row.postContent?.trim() || row.postContentOptimized?.trim() || "";
}

export type AppendFaqResult = {
  html: string;
  faqSectionHtml: string;
};

/**
 * Strip existing FAQ section(s), then append a fresh FAQ table from schema entries.
 * Returns null when there is no body HTML or no usable FAQ entries.
 */
export function appendFaqSectionToPostHtml(args: {
  sourceHtml: string;
  entries: FaqEntry[];
  introParagraph: string;
}): AppendFaqResult | null {
  const source = (args.sourceHtml ?? "").trim();
  if (!source) return null;

  const intro = (args.introParagraph ?? "").trim();

  const body = stripTrailingFaqSection(source);
  if (!body.trim()) return null;

  const faqSectionHtml = buildFaqSectionHtml(args.entries, intro, {
    includeSchemaJsonLd: false,
  });
  if (!faqSectionHtml) return null;

  return {
    html: stitchHarnessSections([body, faqSectionHtml]),
    faqSectionHtml,
  };
}

/**
 * Deterministic flo-faq table append for bulk / optimizer uploads.
 * No model call. Table cells are a direct copy of backend FAQ Q/A fields.
 */
export async function appendVisibleFaqTableWithIntro(args: {
  sourceHtml: string;
  entries: FaqEntry[];
  apiKey?: string;
  model?: string;
  focusKeyword?: string;
  pageTitle?: string;
}): Promise<AppendFaqResult | null> {
  const usable = repairFaqEntriesFromSchema(args.entries ?? [])
    .map((e) => ({
      question: String(e.question ?? "").trim(),
      answer: String(e.answer ?? "").trim(),
    }))
    .filter((e) => e.question.length > 0);
  if (!usable.length) return null;

  return appendFaqSectionToPostHtml({
    sourceHtml: args.sourceHtml,
    entries: usable,
    introParagraph: "",
  });
}
