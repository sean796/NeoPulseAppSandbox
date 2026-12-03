/**
 * Insert (or replace) the Research & Fact-Checking H2 immediately before the FAQ.
 * Mirrors the aiseo-blog-review skill disclosure block.
 */

import { findH2OpenPositions } from "@/lib/overview/overview-blog-overview-prepend";
import { plainTextFromH2InnerHtml } from "@/lib/overview/overview-blog-headers-extract";
import {
  findPrecedingFloFaqDivOpen,
  stripTrailingFaqSection,
} from "@/lib/overview/overview-blog-faq-append";
import { normalizePageUrlKey } from "@/lib/sitemap-optimizer/normalize-page-url";
import { extractFactSourceMarkdownUrls } from "@/lib/content-generation/fact-source-markdown-link";
import { toStandardTitleCase } from "@/lib/prompt-builders/title-rules";

export const RESEARCH_DISCLOSURE_ANCHOR_ID = "research-and-fact-checking";

function escapeHtml(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function isResearchDisclosureTitle(title: string): boolean {
  const t = title.trim().toLowerCase();
  return (
    t === "research & fact-checking" ||
    t === "research and fact-checking" ||
    (t.includes("research") && t.includes("fact"))
  );
}

function headingOpenHasId(html: string, openAt: number, id: string): boolean {
  const gt = html.indexOf(">", openAt);
  if (gt < 0) return false;
  const openTag = html.slice(openAt, gt).toLowerCase();
  return openTag.includes(`id="${id}"`) || openTag.includes(`id='${id}'`);
}

/** Remove an existing Research & Fact-Checking H2 block (by id or title). */
export function stripResearchDisclosureSection(html: string): string {
  const src = html ?? "";
  if (!src.trim()) return src;
  const positions = findH2OpenPositions(src);
  const low = src.toLowerCase();
  for (const openAt of positions) {
    const gt = src.indexOf(">", openAt);
    if (gt < 0) continue;
    const closeAt = low.indexOf("</h2>", gt + 1);
    if (closeAt < 0) continue;
    const title = plainTextFromH2InnerHtml(src.slice(gt + 1, closeAt));
    const isDisclosure =
      headingOpenHasId(src, openAt, RESEARCH_DISCLOSURE_ANCHOR_ID) ||
      isResearchDisclosureTitle(title);
    if (!isDisclosure) continue;
    let end = src.length;
    for (const pos of positions) {
      if (pos > openAt) {
        end = pos;
        break;
      }
    }
    // Keep `<div class="flo-faq">` when it sits between disclosure and FAQ H2.
    const floFaqOpen = findPrecedingFloFaqDivOpen(src, end);
    if (floFaqOpen >= 0 && floFaqOpen > openAt) {
      end = floFaqOpen;
    }
    return `${src.slice(0, openAt).trimEnd()}\n${src.slice(end).trimStart()}`.trim();
  }
  return src;
}

function hostFromUrl(url: string): string {
  try {
    return new URL(url.trim()).hostname.replace(/^www\./i, "").toLowerCase();
  } catch {
    return "";
  }
}

function cleanDisplayHost(hostname: string): string {
  return hostname.replace(/^www\d*\./i, "").toLowerCase();
}

function humanizeUrlSlugSegment(rawSegment: string): string {
  let decoded = rawSegment;
  try {
    decoded = decodeURIComponent(rawSegment);
  } catch {
    decoded = rawSegment;
  }
  const stripped = decoded
    .replace(/\.(?:pdf|html?|php|aspx?|jsp)$/i, "")
    .replace(/[_-]+/g, " ")
    .replace(/(\d)([a-zA-Z])/g, "$1 $2")
    .replace(/\s+/g, " ")
    .trim();
  if (!stripped || stripped.length < 3) return "";
  return toStandardTitleCase(stripped);
}

/** Human-readable document/source label for disclosure lists. Never outputs raw truncated URL paths. */
export function displayLabelForSourceUrl(url: string, sourceTitle?: string): string {
  const raw = url.trim();
  if (!raw) return raw;
  try {
    const u = new URL(raw);
    const host = cleanDisplayHost(u.hostname);
    const explicit = (sourceTitle ?? "").replace(/\s+/g, " ").trim();
    if (explicit) {
      return explicit.toLowerCase().includes(host) ? explicit : `${explicit} (${host})`;
    }
    const segments = (u.pathname || "/")
      .split("/")
      .map((s) => s.trim())
      .filter(Boolean);
    const leaf = segments.length > 0 ? segments[segments.length - 1]! : "";
    const docTitle = humanizeUrlSlugSegment(leaf);
    if (docTitle) {
      return `${docTitle} (${host})`;
    }
    return host || raw;
  } catch {
    return (sourceTitle ?? "").trim() || raw;
  }
}

/** Extract map of normalized URL -> data-source-title from HTML evidence links. */
export function collectExternalSourceTitlesFromHtml(html: string): Map<string, string> {
  const map = new Map<string, string>();
  const re = /<a\b([^>]*)>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html ?? "")) !== null) {
    const attrs = m[1] ?? "";
    const hrefMatch = attrs.match(/\bhref\s*=\s*["'](https?:\/\/[^"']+)["']/i);
    const titleMatch = attrs.match(/\bdata-source-title\s*=\s*["']([^"']+)["']/i);
    if (!hrefMatch?.[1] || !titleMatch?.[1]) continue;
    const key = normalizePageUrlKey(hrefMatch[1].trim());
    const title = titleMatch[1].replace(/&amp;/g, "&").replace(/&quot;/g, '"').trim();
    if (key && title && !map.has(key)) {
      map.set(key, title);
    }
  }
  return map;
}

/** Collect unique external http(s) hrefs from HTML, excluding the client host. */
export function collectExternalSourceUrlsFromHtml(
  html: string,
  clientSiteUrl?: string | null,
): string[] {
  const clientHost = clientSiteUrl ? hostFromUrl(clientSiteUrl) : "";
  const seen = new Set<string>();
  const out: string[] = [];
  const push = (href: string) => {
    if (!href || out.length >= 12) return;
    if (href.includes("\u2026") || href.endsWith("...") || /%e2%80%a6/i.test(href)) return;
    const key = normalizePageUrlKey(href);
    if (!key || seen.has(key)) return;
    const hrefHost = hostFromUrl(href);
    if (clientHost && hrefHost && hrefHost === clientHost) return;
    seen.add(key);
    out.push(href);
  };
  const re = /href\s*=\s*["'](https?:\/\/[^"']+)["']/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html ?? "")) !== null) {
    push((m[1] || "").trim());
  }
  for (const href of extractFactSourceMarkdownUrls(html ?? "")) {
    push(href);
  }
  return out;
}

export function buildResearchAndFactCheckingHtml(args: {
  topic: string;
  author: string;
  reviewedLabel: string;
  sourceUrls: string[];
  sourceTitlesByUrl?: Map<string, string>;
}): string {
  const topic = escapeHtml(args.topic.trim() || "this topic");
  const author = escapeHtml(args.author.trim() || "the author");
  const reviewed = escapeHtml(args.reviewedLabel.trim() || "this month");
  const sourceItems = args.sourceUrls
    .map((u) => u.trim())
    .filter(Boolean)
    .map((u) => {
      const safeHref = escapeHtml(u);
      const key = normalizePageUrlKey(u);
      const explicitTitle = key ? args.sourceTitlesByUrl?.get(key) : undefined;
      const safeLabel = escapeHtml(displayLabelForSourceUrl(u, explicitTitle));
      return `<li><a href="${safeHref}" data-fact-source="1" rel="nofollow noopener noreferrer" target="_blank">${safeLabel}</a></li>`;
    });
  const hasSources = sourceItems.length > 0;
  const sourceWord = sourceItems.length === 1 ? "source" : "sources";
  const sourcesBlock = hasSources
    ? `<p>Primary ${sourceWord} linked in this article:</p>\n<ul>\n${sourceItems.join("\n")}\n</ul>`
    : "";
  const reviewedLine = hasSources
    ? `<p>Written by ${author}. Technical claims relating to ${topic} were checked against the primary ${sourceWord} linked below. Research reviewed: ${reviewed}.</p>`
    : `<p>Written by ${author}. Research reviewed: ${reviewed}.</p>`;

  return [
    `<h2 id="${RESEARCH_DISCLOSURE_ANCHOR_ID}">Research &amp; Fact-Checking</h2>`,
    reviewedLine,
    sourcesBlock,
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * Place Research & Fact-Checking immediately before FAQ (or append when FAQ is absent).
 * Replaces any prior disclosure block. Always emits author + review date, and lists all
 * clickable external manufacturer/government citation links found anywhere in the post (including FAQ).
 */
export function insertResearchAndFactCheckingDisclosure(args: {
  html: string;
  topic: string;
  author: string;
  reviewedLabel?: string;
  sourceUrls?: string[];
  sourceTitlesByUrl?: Map<string, string>;
  clientSiteUrl?: string | null;
}): string {
  const raw = (args.html ?? "").trim();
  if (!raw) return raw;

  const withoutOld = stripResearchDisclosureSection(raw);
  const withoutFaq = stripTrailingFaqSection(withoutOld);
  const faqBlock =
    withoutOld.length > withoutFaq.length
      ? withoutOld.slice(withoutFaq.length).trim()
      : "";

  const now = new Date();
  const reviewedLabel =
    args.reviewedLabel?.trim() ||
    now.toLocaleString("en-US", { month: "long", year: "numeric" });
  const sourceUrls =
    args.sourceUrls ??
    collectExternalSourceUrlsFromHtml(withoutOld, args.clientSiteUrl);
  const sourceTitlesByUrl =
    args.sourceTitlesByUrl ?? collectExternalSourceTitlesFromHtml(withoutOld);

  const disclosure = buildResearchAndFactCheckingHtml({
    topic: args.topic,
    author: args.author,
    reviewedLabel,
    sourceUrls,
    sourceTitlesByUrl,
  });

  const parts = [withoutFaq.trim(), disclosure.trim()];
  if (faqBlock) parts.push(faqBlock);
  return parts.filter(Boolean).join("\n\n").trim();
}
