/** HTML marker so upload sanitizer keeps the evidence link. */
export const FACT_SOURCE_ATTR = "data-fact-source";
export const FACT_SOURCE_TITLE_ATTR = "data-source-title";

/** Markdown link title the upload step turns into a real evidence anchor. */
export const FACT_SOURCE_MARKDOWN_TITLE = "fact-source";

const FACT_SOURCE_MARKDOWN_RE =
  /\[([^\]]+)\]\((https?:\/\/[^\s)"]+)\s+"fact-source(?:\|([^"]*))?"\)/gi;

/** Broken leftovers: empty anchor and/or missing URL, e.g. []("fact-source"). */
const BROKEN_FACT_SOURCE_MARKDOWN_RE =
  /\[\s*\]\(\s*(?:https?:\/\/[^\s)"]+\s+)?["']?fact-source(?:\|[^"']*)?["']?\s*\)/gi;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function sanitizeMarkdownTitlePart(title?: string): string {
  return (title ?? "")
    .replace(/["\r\n|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function evidenceLinkHtml(args: { href: string; anchor: string; sourceTitle?: string }): string {
  const anchor = args.anchor.trim();
  const href = args.href.trim();
  if (!anchor || !href) {
    throw new Error("Evidence link needs a non-empty anchor and href.");
  }
  const safeHref = href.replace(/"/g, "&quot;").replace(/&/g, "&amp;");
  const cleanTitle = sanitizeMarkdownTitlePart(args.sourceTitle);
  const titleAttr = cleanTitle ? ` ${FACT_SOURCE_TITLE_ATTR}="${escapeHtml(cleanTitle)}"` : "";
  return `<a href="${safeHref}" ${FACT_SOURCE_ATTR}="1"${titleAttr} target="_blank" rel="nofollow noopener noreferrer">${escapeHtml(anchor)}</a>`;
}

/** Citation while the article is still markdown, before upload. */
export function evidenceLinkMarkdown(args: { href: string; anchor: string; sourceTitle?: string }): string {
  const anchor = args.anchor.trim();
  const href = args.href.trim().replace(/\)/g, "%29");
  if (!anchor || !href) {
    throw new Error("Evidence link needs a non-empty anchor and href.");
  }
  const cleanTitle = sanitizeMarkdownTitlePart(args.sourceTitle);
  const titlePayload = cleanTitle
    ? `${FACT_SOURCE_MARKDOWN_TITLE}|${cleanTitle}`
    : FACT_SOURCE_MARKDOWN_TITLE;
  return `[${anchor}](${href} "${titlePayload}")`;
}

export function extractFactSourceMarkdownUrls(content: string): string[] {
  const urls: string[] = [];
  const seen = new Set<string>();
  const re = new RegExp(FACT_SOURCE_MARKDOWN_RE.source, "gi");
  let match: RegExpExecArray | null;
  while ((match = re.exec(content ?? "")) !== null) {
    const href = (match[2] || "").trim();
    if (!href || seen.has(href)) continue;
    seen.add(href);
    urls.push(href);
  }
  return urls;
}

/** Turn fact-checker markdown citations into HTML anchors at upload. */
export function promoteFactSourceMarkdownLinks(content: string): string {
  if (!content) return content;
  const promoted = content.replace(
    FACT_SOURCE_MARKDOWN_RE,
    (_full, anchor: string, href: string, sourceTitle?: string) => {
      const a = String(anchor ?? "").trim();
      const h = String(href ?? "").trim();
      if (!a || !h) return "";
      return evidenceLinkHtml({ href: h, anchor: a, sourceTitle });
    },
  );
  return promoted.replace(BROKEN_FACT_SOURCE_MARKDOWN_RE, "");
}
