/**
 * Insert (or replace) a compact editorial note + references block immediately before the FAQ.
 * Replaces the prior robotic "Research & Fact-Checking" H2 boilerplate.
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
import { isUnusableGoogleCitationUrl } from "@/lib/position-check/google-host";

/** Legacy H2 id kept for strip/idempotency of older posts. */
export const RESEARCH_DISCLOSURE_ANCHOR_ID = "research-and-fact-checking";

/** Stable id for the compact editorial note aside. */
export const EDITORIAL_NOTE_ANCHOR_ID = "editorial-note";

export const PULSE_EDITORIAL_NOTE_CLASS = "pulse-editorial-note";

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

/** Specialist editorial byline: "{Brand} Product & Installation Specialists". */
export function formatSpecialistEditorialAttribution(author: string): string {
  const brand = author.trim() || "the author";
  if (/\bspecialists?\b/i.test(brand) || /\beditor\b/i.test(brand) || /\bteam\b/i.test(brand)) {
    return brand;
  }
  return `${brand} Product & Installation Specialists`;
}

function stripPulseEditorialNoteAside(html: string): string {
  const src = html ?? "";
  if (!src.trim()) return src;
  const re = new RegExp(
    `<aside\\b[^>]*class=["'][^"']*${PULSE_EDITORIAL_NOTE_CLASS}[^"']*["'][^>]*>[\\s\\S]*?<\\/aside>`,
    "gi",
  );
  return src.replace(re, "").replace(/\n{3,}/g, "\n\n").trim();
}

/**
 * Remove a prior References list that was injected under the harness Research H2
 * (idempotent re-insert must not stack duplicate lists).
 */
export function stripHarnessResearchReferencesBlock(html: string): string {
  const src = html ?? "";
  if (!src.trim()) return src;
  const researchEnd = findHarnessResearchSectionEnd(src);
  if (researchEnd == null) return src;
  const researchOpen =
    src.search(/<h2\b[^>]*\bid\s*=\s*["']research["'][^>]*>/i) >= 0
      ? src.search(/<h2\b[^>]*\bid\s*=\s*["']research["'][^>]*>/i)
      : src.search(/<h2\b[^>]*>\s*research\s*<\/h2>/i);
  if (researchOpen < 0) return src;
  const afterH2 = src.indexOf("</h2>", researchOpen);
  const bodyStart = afterH2 >= 0 ? afterH2 + "</h2>".length : researchOpen;
  const body = src.slice(bodyStart, researchEnd);
  const refsAt = body.search(/<p>\s*<strong>\s*References\s*<\/strong>\s*<\/p>\s*<ul\b/i);
  if (refsAt < 0) return src;
  const fromRefs = body.slice(refsAt);
  const ulClose = fromRefs.search(/<\/ul>/i);
  if (ulClose < 0) return src;
  const refsEnd = refsAt + ulClose + "</ul>".length;
  const cleanedBody = `${body.slice(0, refsAt).trimEnd()}\n${body.slice(refsEnd).trimStart()}`.trim();
  return `${src.slice(0, bodyStart)}${cleanedBody ? `\n${cleanedBody}\n` : "\n"}${src.slice(researchEnd)}`;
}

/** Remove an existing Research & Fact-Checking H2 block (by id or title) and pulse-editorial-note asides. */
export function stripResearchDisclosureSection(html: string): string {
  const src = stripHarnessResearchReferencesBlock(stripPulseEditorialNoteAside(html ?? ""));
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
      headingOpenHasId(src, openAt, EDITORIAL_NOTE_ANCHOR_ID) ||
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
    if (isUnusableGoogleCitationUrl(href)) return;
    const key = normalizePageUrlKey(href);
    if (!key || seen.has(key)) return;
    const hrefHost = hostFromUrl(href);
    if (clientHost && hrefHost && hrefHost === clientHost) return;
    seen.add(key);
    out.push(href);
  };
  // Prefer verified fact-checker evidence links first (data-fact-source="1").
  const factSourceRe =
    /<a\b([^>]*\bdata-fact-source\s*=\s*["']1["'][^>]*)>/gi;
  let factMatch: RegExpExecArray | null;
  while ((factMatch = factSourceRe.exec(html ?? "")) !== null) {
    const hrefMatch = (factMatch[1] ?? "").match(
      /\bhref\s*=\s*["'](https?:\/\/[^"']+)["']/i,
    );
    if (hrefMatch?.[1]) push(hrefMatch[1].trim());
  }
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

/** Merge caller-supplied verified URLs with HTML-collected primary sources (deduped, client host excluded). */
export function mergeVerifiedPrimarySourceUrls(args: {
  html: string;
  clientSiteUrl?: string | null;
  verifiedSourceUrls?: string[];
}): string[] {
  const clientHost = args.clientSiteUrl ? hostFromUrl(args.clientSiteUrl) : "";
  const seen = new Set<string>();
  const out: string[] = [];
  const push = (href: string) => {
    const raw = href.trim();
    if (!raw || out.length >= 12) return;
    if (!/^https?:\/\//i.test(raw)) return;
    if (raw.includes("\u2026") || raw.endsWith("...") || /%e2%80%a6/i.test(raw)) return;
    if (isUnusableGoogleCitationUrl(raw)) return;
    const key = normalizePageUrlKey(raw);
    if (!key || seen.has(key)) return;
    const hrefHost = hostFromUrl(raw);
    if (clientHost && hrefHost && hrefHost === clientHost) return;
    seen.add(key);
    out.push(raw);
  };
  for (const href of args.verifiedSourceUrls ?? []) push(href);
  for (const href of collectExternalSourceUrlsFromHtml(args.html, args.clientSiteUrl)) {
    push(href);
  }
  return out;
}

function isClientHostUrl(url: string, clientSiteUrl?: string | null): boolean {
  const clientHost = clientSiteUrl ? hostFromUrl(clientSiteUrl) : "";
  const hrefHost = hostFromUrl(url);
  return Boolean(clientHost && hrefHost && hrefHost === clientHost);
}

/** Build the References list HTML (empty string when no source URLs). Own-site URLs are never references. */
export function buildResearchReferencesHtml(args: {
  sourceUrls: string[];
  sourceTitlesByUrl?: Map<string, string>;
  clientSiteUrl?: string | null;
}): string {
  const sourceItems = args.sourceUrls
    .map((u) => u.trim())
    .filter(Boolean)
    .filter((u) => !isClientHostUrl(u, args.clientSiteUrl))
    .filter((u) => !isUnusableGoogleCitationUrl(u))
    .map((u) => {
      const safeHref = escapeHtml(u);
      const key = normalizePageUrlKey(u);
      const explicitTitle = key ? args.sourceTitlesByUrl?.get(key) : undefined;
      const safeLabel = escapeHtml(displayLabelForSourceUrl(u, explicitTitle));
      return `<li><a href="${safeHref}" data-fact-source="1" rel="nofollow noopener noreferrer" target="_blank">${safeLabel}</a></li>`;
    });
  if (sourceItems.length === 0) return "";
  return `<p><strong>References</strong></p>\n<ul>\n${sourceItems.join("\n")}\n</ul>`;
}

export function buildResearchAndFactCheckingHtml(args: {
  topic: string;
  author: string;
  reviewedLabel: string;
  sourceUrls: string[];
  sourceTitlesByUrl?: Map<string, string>;
  clientSiteUrl?: string | null;
  /** Omit static boilerplate sentence when the article already includes the mandatory harness <h2 id="research"> section. */
  hasHarnessResearchSection?: boolean;
  /** When true, omit the References list from the aside (caller places it under Research). */
  omitReferences?: boolean;
}): string {
  const safeTopic = escapeHtml(args.topic.trim() || "this topic");
  const attribution = escapeHtml(formatSpecialistEditorialAttribution(args.author));
  const reviewed = escapeHtml(args.reviewedLabel.trim() || "this month");
  const sourcesBlock = args.omitReferences
    ? ""
    : buildResearchReferencesHtml({
        sourceUrls: args.sourceUrls,
        sourceTitlesByUrl: args.sourceTitlesByUrl,
        clientSiteUrl: args.clientSiteUrl,
      });
  const reviewedLine = `<p>${attribution}. Reviewed ${reviewed}.</p>`;
  const researchParagraph = args.hasHarnessResearchSection
    ? ""
    : `<p>This guide on ${safeTopic} was researched and verified against current manufacturer specifications, local installation standards, and field experience by ${attribution}.</p>`;

  // References first so they sit directly under the Research paragraph, then attribution.
  return [
    `<aside class="${PULSE_EDITORIAL_NOTE_CLASS}" id="${EDITORIAL_NOTE_ANCHOR_ID}">`,
    sourcesBlock,
    researchParagraph,
    reviewedLine,
    `</aside>`,
  ]
    .filter(Boolean)
    .join("\n");
}

/** End index after the Research H2 body (before the next H2 / flo-faq / end). */
export function findHarnessResearchSectionEnd(html: string): number | null {
  const src = html ?? "";
  const researchOpen = src.search(/<h2\b[^>]*\bid\s*=\s*["']research["'][^>]*>/i);
  if (researchOpen < 0) {
    const titleOpen = src.search(/<h2\b[^>]*>\s*research\s*<\/h2>/i);
    if (titleOpen < 0) return null;
    return findHarnessResearchSectionEndFromOpen(src, titleOpen);
  }
  return findHarnessResearchSectionEndFromOpen(src, researchOpen);
}

function findHarnessResearchSectionEndFromOpen(src: string, openAt: number): number {
  const afterH2 = src.indexOf("</h2>", openAt);
  const start = afterH2 >= 0 ? afterH2 + "</h2>".length : openAt;
  const nextH2 = src.slice(start).search(/<h2\b/i);
  const floFaq = src.slice(start).search(/<div\b[^>]*class=["'][^"']*flo-faq/i);
  const asideNote = src.slice(start).search(
    new RegExp(`<aside\\b[^>]*class=["'][^"']*${PULSE_EDITORIAL_NOTE_CLASS}`, "i"),
  );
  let end = src.length;
  for (const rel of [nextH2, floFaq, asideNote]) {
    if (rel >= 0 && start + rel < end) end = start + rel;
  }
  return end;
}

/**
 * Place the editorial note immediately before FAQ (or append when FAQ is absent).
 * Replaces any prior disclosure / pulse-editorial-note block. Always emits specialist
 * attribution + review date, and lists verified external citation links.
 */
export function insertResearchAndFactCheckingDisclosure(args: {
  html: string;
  topic: string;
  author: string;
  reviewedLabel?: string;
  sourceUrls?: string[];
  /** Extra verified primary-source URLs (research citations, Semrush, fact-check) merged before scrape. */
  verifiedSourceUrls?: string[];
  sourceTitlesByUrl?: Map<string, string>;
  clientSiteUrl?: string | null;
}): string {
  const raw = (args.html ?? "").trim();
  if (!raw) return raw;

  // Collect URLs/titles from the incoming HTML before stripping prior References/aside,
  // so a re-insert still keeps previously verified research links.
  // Always drop the connected site host: own pages are never References.
  const sourceUrls = mergeVerifiedPrimarySourceUrls({
    html: raw,
    clientSiteUrl: args.clientSiteUrl,
    verifiedSourceUrls: [...(args.sourceUrls ?? []), ...(args.verifiedSourceUrls ?? [])],
  });
  const sourceTitlesByUrl =
    args.sourceTitlesByUrl ?? collectExternalSourceTitlesFromHtml(raw);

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

  const hasHarnessResearchSection =
    /<h2\b[^>]*\bid\s*=\s*["']research["'][^>]*>/i.test(withoutFaq) ||
    /<h2\b[^>]*>\s*research\s*<\/h2>/i.test(withoutFaq);

  const referencesHtml = buildResearchReferencesHtml({
    sourceUrls,
    sourceTitlesByUrl,
    clientSiteUrl: args.clientSiteUrl,
  });
  const disclosure = buildResearchAndFactCheckingHtml({
    topic: args.topic,
    author: args.author,
    reviewedLabel,
    sourceUrls,
    sourceTitlesByUrl,
    clientSiteUrl: args.clientSiteUrl,
    hasHarnessResearchSection,
    // Place References under Research H2 (not only inside the aside) so the mandatory section keeps paragraph + links.
    omitReferences: hasHarnessResearchSection && referencesHtml !== "",
  });

  if (hasHarnessResearchSection && referencesHtml !== "") {
    const researchEnd = findHarnessResearchSectionEnd(withoutFaq);
    if (researchEnd != null) {
      const before = withoutFaq.slice(0, researchEnd).trimEnd();
      const after = withoutFaq.slice(researchEnd).trimStart();
      const parts = [before, referencesHtml.trim(), disclosure.trim()];
      if (after) parts.push(after);
      if (faqBlock) parts.push(faqBlock);
      return parts.filter(Boolean).join("\n\n").trim();
    }
  }

  const parts = [withoutFaq.trim(), disclosure.trim()];
  if (faqBlock) parts.push(faqBlock);
  return parts.filter(Boolean).join("\n\n").trim();
}
