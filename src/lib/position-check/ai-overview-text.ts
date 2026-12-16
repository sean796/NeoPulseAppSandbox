/**
 * Clean DataForSEO AI Overview markdown for Google-desktop display.
 * Strips highlight markers, links, map crumbs, and orphan bold markers.
 */
export function cleanAiOverviewText(raw: string): string {
  let text = raw.replace(/\r\n/g, "\n");

  // DFS query-highlight wrappers (often wrapped in backticks)
  text = text.replace(/`+\s*\[Highlight start\]\s*/gi, "");
  text = text.replace(/\s*\[Highlight end\]\s*`+/gi, "");
  text = text.replace(/\[Highlight start\]/gi, "");
  text = text.replace(/\[Highlight end\]/gi, "");

  text = text.replace(/^#{1,6}\s+/gm, "");
  text = text.replace(/^\s*[-*]\s+/gm, "");

  // Markdown links / images (complete or truncated, including // protocol-relative)
  text = text.replace(/!\[[^\]]*\]\([^)]*\)/g, "");
  text = text.replace(/!\[[^\]]*\]\([^)\s]*/g, "");
  text = text.replace(/\[([^\]]*)\]\((?:https?:)?\/\/[^)]*\)/gi, "$1");
  text = text.replace(/\[([^\]]*)\]\((https?:\/\/[^)]+)\)/g, "$1");
  text = text.replace(/\(\s*(?:https?:)?\/\/[^)]+\)/gi, "");
  text = text.replace(/https?:\/\/\S+/gi, "");
  text = text.replace(/\/\/[^\s)"']+/g, "");
  text = text.replace(/\bwww\.\S+/gi, "");

  // Citation chips / expand crumbs that leak from DFS packs
  text = text.replace(/\[\[(\d+)\]\]/g, "");
  text = text.replace(/\[(\d+)\]/g, "");
  text = text.replace(/\bExpand map\b/gi, "");
  text = text.replace(/\+\d+(?=\*\*|\s|$)/g, "");

  // Stray backticks
  text = text.replace(/`+/g, "");

  // Drop orphan trailing ** (odd marker count)
  const boldParts = text.split("**");
  if (boldParts.length > 1 && (boldParts.length - 1) % 2 === 1) {
    text = boldParts.slice(0, -1).join("**") + boldParts[boldParts.length - 1];
  }

  text = text.replace(/[ \t]{2,}/g, " ");
  text = text.replace(/\n{3,}/g, "\n\n");
  return text.trim();
}
