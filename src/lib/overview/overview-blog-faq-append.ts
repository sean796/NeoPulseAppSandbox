/**
 * Content Optimizer + bulk upload: append a visible FAQ H2 + open accordion
 * (`<details open><summary>…</summary><p>…</p></details>`) from schema entries.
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
export function findPrecedingFloFaqDivOpen(html: string, h2OpenAt: number): number {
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

/** Drop prompt-leak / stub FAQ pairs so they never ship as accordion rows. */
function isUsableFaqPair(question: string, answer: string): boolean {
  const q = question.trim();
  const a = answer.trim();
  if (!q || !a) return false;
  if (!q.includes("?") && q.length < 12) return false;
  const leak =
    /finalizing faq|i'?ve completed the faq|format without additional markdown|without additional markdown or numbering|verifying that each question begins/i;
  if (leak.test(q) || leak.test(a)) return false;
  return true;
}

/**
 * Wrap a bare `#faq` / exact FAQ-title H2 + following details accordion in `.flo-faq`
 * when the wrapper is missing (prevents orphan `</div>` and missing FAQ CSS).
 */
export function ensureFloFaqWrapper(html: string): string {
  const src = html ?? "";
  if (!src.trim()) return src;
  if (new RegExp(`class=["'][^"']*\\b${FLO_FAQ_CLASS}\\b`, "i").test(src)) {
    return src;
  }
  const positions = findH2OpenPositions(src);
  for (let i = positions.length - 1; i >= 0; i -= 1) {
    const openAt = positions[i]!;
    const title = h2TitleAt(src, openAt);
    const isHarnessFaq =
      headingOpenHasFaqId(src, openAt) || isTrailingFaqReplaceHeading(title);
    if (!isHarnessFaq) continue;
    if (findPrecedingFloFaqDivOpen(src, openAt) >= 0) continue;
    const start = faqBlockStartBeforeH2(src, openAt);
    let endAt = faqSectionEndAt(src, openAt);
    endAt = endAfterClosingDiv(src, endAt);
    const block = src.slice(start, endAt).replace(/\s*<\/div>\s*$/i, "").trimEnd();
    if (!/<details\b/i.test(block) && !/<table\b/i.test(block)) continue;
    return `${src.slice(0, start)}<div class="${FLO_FAQ_CLASS}">\n${block}\n</div>${src.slice(endAt)}`;
  }
  return src;
}

/** Force FAQ accordion rows to stay expanded (`open`) and unwrap legacy `<summary><h3>`. */
export function ensureOpenAccordionFaqDetails(html: string): string {
  const wrapped = ensureFloFaqWrapper(html ?? "");
  if (!wrapped || !/<details\b/i.test(wrapped)) return wrapped;
  let out = wrapped.replace(
    /<details(?![^>]*\bopen\b)(\s[^>]*)?>\s*<summary\b/gi,
    "<details open$1>\n<summary",
  );
  // Legacy migration: strip nested <h3> inside <summary>…</summary>.
  out = out.replace(
    /<summary(\b[^>]*)>\s*<h3\b[^>]*>([\s\S]*?)<\/h3>\s*<\/summary>/gi,
    "<summary$1>$2</summary>",
  );
  return out;
}

/** Build visible FAQ section HTML from backend Q/A entries + optional intro using open accordion markup. */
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
    .filter((e) => isUsableFaqPair(e.question, e.answer));
  if (!cleaned.length) return "";

  const itemsHtml = cleaned
    .map(
      (e) =>
        `<details open>\n<summary>${escapeHtml(e.question)}</summary>\n<p>${escapeHtml(e.answer)}</p>\n</details>`,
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
 * Upgrade any legacy `.flo-faq` / `#faq` / exact FAQ-title `<table>` block in place to
 * open accordion `<details open><summary>Question</summary><p>Answer</p></details>`.
 * Exact FAQ titles convert even when more H2s follow (quote forms, etc.). Leaves non-FAQ
 * body comparison tables untouched.
 */
export function upgradeLegacyFloFaqTableHtml(html: string): string {
  const src = (html ?? "").trim();
  if (!src) return html ?? "";
  if (!/<table\b/i.test(src)) {
    return ensureOpenAccordionFaqDetails(html ?? "");
  }

  const positions = findH2OpenPositions(src);
  if (!positions.length) return ensureOpenAccordionFaqDetails(html ?? "");

  let out = src;
  for (let i = positions.length - 1; i >= 0; i -= 1) {
    const openAt = positions[i]!;
    const divStart = findPrecedingFloFaqDivOpen(out, openAt);
    const title = h2TitleAt(out, openAt);
    // Exact FAQ / Frequently Asked Questions titles always count (not only the last H2).
    const isFaqBlock =
      divStart >= 0 ||
      headingOpenHasFaqId(out, openAt) ||
      isTrailingFaqReplaceHeading(title);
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

  return ensureOpenAccordionFaqDetails(out);
}

/**
 * Remove previous FAQ blocks (flo-faq, h2#faq, exact FAQ / Frequently Asked Questions H2
 * sections including legacy tables) before re-append. Mid-article question-style H2s that are
 * not exact FAQ titles are kept.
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
      const title = h2TitleAt(src, openAt);
      const isHarnessFaq = headingOpenHasFaqId(src, openAt) || divStart >= 0;
      const isExactFaqTitle = isTrailingFaqReplaceHeading(title);
      if (!isHarnessFaq && !isExactFaqTitle) continue;
      const start = divStart >= 0 ? divStart : faqBlockStartBeforeH2(src, openAt);
      const matchedDivEnd = divStart >= 0 ? findMatchingDivCloseEnd(src, divStart) : -1;
      let endAt = matchedDivEnd >= 0 ? matchedDivEnd : faqSectionEndAt(src, openAt);
      if (divStart >= 0 && matchedDivEnd < 0) {
        endAt = endAfterClosingDiv(src, endAt);
      }
      // Mid-article exact FAQ prose (no table) stays; legacy table FAQs and trailing FAQ go.
      if (!isHarnessFaq && isExactFaqTitle) {
        const block = src.slice(start, endAt);
        const isLast = i === positions.length - 1;
        if (!isLast && !/<table\b/i.test(block)) continue;
      }
      src = `${src.slice(0, start)}${src.slice(endAt)}`.trim();
      removed = true;
      break;
    }
    if (!removed) break;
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
 * Strip existing FAQ section(s), then append a fresh open-accordion FAQ from schema entries.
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
