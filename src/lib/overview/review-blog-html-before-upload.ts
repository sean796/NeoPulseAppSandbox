/**
 * Pre-upload HTML checklist for Auto SEO. No model call.
 * Repairs the simple breaks that have already reached the live blog.
 */

import {
  keepFirstAnswerParagraph,
} from "@/lib/overview/overview-harness-html-sections";
import { stripModelScratchpad } from "@/lib/overview/strip-model-scratchpad";

export const REVIEWING_HTML_STEP_LABEL = "Reviewing HTML";

const WRAPPER_BULLET_RE =
  /<li\b[^>]*>\s*<strong[^>]*>\s*(?:Proper techniques can prevent|Identifying vintage mounts can help|This section|This guide|The following)[\s\S]*?<\/li>\s*/gi;

const BARE_AFTER_UL_RE = /<\/ul>\s+(?![<\s])([^<\n][\s\S]*?)(?=(?:\n\s*<|$))/gi;
const BARE_AFTER_H2_RE = /<\/h2>\s+(?![<\s])([^<\n][\s\S]*?)(?=(?:\n\s*<|$))/gi;
const BARE_A_AFTER_P_RE =
  /<\/p>\s*(<a\b[^>]*>[\s\S]*?<\/a>[^<\n]*(?:[.!?])?)\s*(?:<\/p>)?/gi;

const DRAFT_CLAUSE_RE =
  /(?:\s*;\s*|\s+)(?:(?:[Tt]he|[Tt]his)\s+)?(?:source|evidence)\s+does\s+not[^.]*\./gi;
const DRAFT_DOES_NOT_RE =
  /(?:\s*;\s*|\s+)(?:but\s+|and\s+)?(?:this\s+|its\s+|the\s+|that\s+)?(?:guidance\s+|manufacturer\s+|cited product description\s+|available product information\s+|product information\s+|benefit\s+)?does\s+not\s+(?:establish|quantify|substantiate)[^.]*\./gi;

const DRAFT_PARAS = [
  /<p\b[^>]*>\s*This includes naturally weaving[\s\S]*?<\/p>\s*/gi,
  /<p\b[^>]*>\s*This includes adding the required[\s\S]*?<\/p>\s*/gi,
  /<p\b[^>]*>\s*The goal is to incorporate[\s\S]*?<\/p>\s*/gi,
  /<p\b[^>]*>\s*This (?:breakdown|guide|article) includes a labeled real-world hypothetical[\s\S]*?<\/p>\s*/gi,
  /<p\b[^>]*>\s*My focus is on creating[\s\S]*?<\/p>\s*/gi,
  /<p\b[^>]*>\s*My objective is to construct[\s\S]*?<\/p>\s*/gi,
];

const LOOSE_DRAFT_LINES = [
  /\s*This includes naturally weaving[^.]*\./gi,
  /\s*This includes adding the required[^.]*\./gi,
  /\s*The goal is to incorporate[^.]*\./gi,
  /\s*labeled real-world hypothetical/gi,
  /\s*My focus is on creating[^.`\n]*(?:`?<p[^>]*>)?/gi,
  /\s*My objective is to construct[^.`\n]*(?:`?<p[^>]*>)?/gi,
  /\s*[^.<>]*\bare limited to what those pages\b[^.]*\./gi,
  /\s*[^.<>]*\bthat those pages do not list are (?:left out|omitted)\b[^.]*\./gi,
  /\s*[^.<>]*\bnot listed on (?:the website|those pages) are (?:left out|omitted)\b[^.]*\./gi,
  /\s*Where evidence requires qualification,\s*wording is adjusted[^.]*\./gi,
  /\s*Product-specific statements and technical claims are evaluated against available supporting documentation\./gi,
];

function escapeAttr(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function closeUnclosedStrongInListItems(html: string): { html: string; count: number } {
  let count = 0;
  const next = html.replace(/<li\b[^>]*>[\s\S]*?<\/li>/gi, (li) => {
    const opens = (li.match(/<strong\b/gi) ?? []).length;
    const closes = (li.match(/<\/strong>/gi) ?? []).length;
    if (opens <= closes) return li;
    count += opens - closes;
    return li.replace(/<\/li>$/i, `${"</strong>".repeat(opens - closes)}</li>`);
  });
  return { html: next, count };
}

function wrapBareBlocks(html: string): { html: string; count: number } {
  let count = 0;
  let next = html.replace(BARE_AFTER_UL_RE, (_m, body: string) => {
    count += 1;
    const text = String(body).trim();
    return `</ul>\n<p>${text}</p>`;
  });
  next = next.replace(BARE_AFTER_H2_RE, (_m, body: string) => {
    count += 1;
    const text = String(body).trim();
    return `</h2>\n<p>${text}</p>`;
  });
  next = next.replace(BARE_A_AFTER_P_RE, (_m, body: string) => {
    count += 1;
    let inner = String(body).trim();
    if (!/[.!?]$/.test(inner)) inner = `${inner}.`;
    return `</p>\n<p>${inner}</p>`;
  });
  return { html: next, count };
}

function convertMarkdownLinks(html: string): { html: string; count: number } {
  let count = 0;
  let out = "";
  let i = 0;
  const len = html.length;
  while (i < len) {
    const open = html.indexOf("[", i);
    if (open < 0) {
      out += html.slice(i);
      break;
    }
    const mid = html.indexOf("](", open);
    if (mid < 0 || mid > open + 120) {
      out += html.slice(i, open + 1);
      i = open + 1;
      continue;
    }
    const close = html.indexOf(")", mid);
    if (close < 0) {
      out += html.slice(i);
      break;
    }
    const text = html.slice(open + 1, mid);
    if (text.includes("<") || text.includes("\n")) {
      out += html.slice(i, open + 1);
      i = open + 1;
      continue;
    }
    let inside = html.slice(mid + 2, close);
    inside = inside.replace(/<a\b[^>]*>|<\/a>/gi, "");
    inside = inside.replace(/\s+"fact-source"/gi, "").trim();
    if (!/^https?:\/\//i.test(inside)) {
      out += html.slice(i, open + 1);
      i = open + 1;
      continue;
    }
    out += html.slice(i, open);
    out += `<a href="${escapeAttr(inside)}" target="_blank" rel="nofollow noopener noreferrer">${escapeHtml(text)}</a>`;
    count += 1;
    i = close + 1;
  }
  return { html: out, count };
}

function removeDrafting(html: string): { html: string; count: number } {
  let count = 0;
  let next = html;
  for (const re of DRAFT_PARAS) {
    next = next.replace(re, () => {
      count += 1;
      return "";
    });
  }
  for (const re of LOOSE_DRAFT_LINES) {
    next = next.replace(re, () => {
      count += 1;
      return "";
    });
  }
  next = next.replace(DRAFT_CLAUSE_RE, () => {
    count += 1;
    return "";
  });
  next = next.replace(DRAFT_DOES_NOT_RE, () => {
    count += 1;
    return "";
  });
  next = next.replace(/\ba a real example\b/gi, () => {
    count += 1;
    return "a real example";
  });
  return { html: next, count };
}

export type ReviewBlogHtmlResult = {
  html: string;
  repairs: number;
};

/** Run the pre-upload HTML checklist. Deterministic; no LLM. */
export function reviewBlogHtmlBeforeUpload(html: string): ReviewBlogHtmlResult {
  let next = stripModelScratchpad(html ?? "");
  let repairs = 0;

  const strong = closeUnclosedStrongInListItems(next);
  next = strong.html;
  repairs += strong.count;

  next = next.replace(WRAPPER_BULLET_RE, () => {
    repairs += 1;
    return "";
  });

  const wrapped = wrapBareBlocks(next);
  next = wrapped.html;
  repairs += wrapped.count;

  const beforeAnswer = next;
  next = keepFirstAnswerParagraph(next);
  if (next !== beforeAnswer) repairs += 1;

  const drafting = removeDrafting(next);
  next = drafting.html;
  repairs += drafting.count;

  const md = convertMarkdownLinks(next);
  next = md.html;
  repairs += md.count;

  next = next.replace(/\n{3,}/g, "\n\n").trim();
  return { html: next, repairs };
}
