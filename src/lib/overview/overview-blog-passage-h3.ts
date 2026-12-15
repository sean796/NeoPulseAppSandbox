import { z } from "zod";
import { parseModelJson } from "@/lib/model-json";
import { callAgentCategoryOpenRouterChat } from "@/lib/openrouter-agent-category-api";
import {
  AISEO_FULL_REWRITE_HEADING_OUTPUT_CONTRACT,
  AISEO_FULL_REWRITE_SYSTEM_RULE,
} from "@/lib/content-optimization/aiseo-full-rewrite-contract";
import {
  normalizeSectionProseHtml,
  prosePlainText,
} from "@/lib/elementor-page-content/extract-text-editor-prose";

function isTagBoundaryChar(ch: string | undefined): boolean {
  if (!ch || ch.length === 0) return true;
  const c = ch.charCodeAt(0);
  if (c <= 32) return true;
  return ch === "/" || ch === ">";
}

function plainInnerFromMarkup(inner: string): string {
  let out = "";
  let inTag = false;
  for (const ch of inner) {
    if (ch === "<") {
      inTag = true;
      continue;
    }
    if (ch === ">") {
      inTag = false;
      continue;
    }
    if (!inTag) out += ch;
  }
  return out.replace(/\s+/g, " ").trim();
}

function escapePlainHeadingText(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export type PassageH3Hit = {
  openAt: number;
  openEnd: number;
  closeAt: number;
  title: string;
};

/** Document-order H3 opens inside one passage body (no outer H2). */
export function extractPassageH3Hits(html: string): PassageH3Hit[] {
  const low = html.toLowerCase();
  const hits: PassageH3Hit[] = [];
  let i = 0;
  while (i < html.length) {
    const lt = html.indexOf("<", i);
    if (lt === -1) break;
    if (low.startsWith("<h3", lt) && isTagBoundaryChar(html[lt + 3])) {
      const gt = html.indexOf(">", lt);
      if (gt < 0) break;
      const close = low.indexOf("</h3>", gt + 1);
      if (close < 0) break;
      const title = plainInnerFromMarkup(html.slice(gt + 1, close));
      hits.push({ openAt: lt, openEnd: gt + 1, closeAt: close, title });
      i = close + 5;
      continue;
    }
    i = lt + 1;
  }
  return hits;
}

/** Replace H3 inner text in order. Same count required. Keeps open-tag attributes. */
export function applyPassageH3Titles(html: string, titles: string[]): string {
  const hits = extractPassageH3Hits(html);
  if (hits.length === 0) {
    throw new Error("No H3 headings in this section.");
  }
  if (titles.length !== hits.length) {
    throw new Error(
      `H3 rewrite expected ${hits.length} headings, got ${titles.length}.`,
    );
  }
  let out = html;
  for (let i = hits.length - 1; i >= 0; i -= 1) {
    const hit = hits[i]!;
    const next = titles[i]?.trim() ?? "";
    if (!next) {
      throw new Error(`H3 rewrite returned an empty heading at index ${i}.`);
    }
    out =
      out.slice(0, hit.openEnd) +
      escapePlainHeadingText(next) +
      out.slice(hit.closeAt);
  }
  return out;
}

const PassageH3ModelSchema = z.object({
  headings: z.array(z.string()),
});

/** Rewrite every H3 in a passage body. Fails fast when the section has none. */
export async function rewritePassageH3Headings(args: {
  sectionTitle: string;
  bodyHtml: string;
  siblingTitles: string[];
  articleTitle: string;
  focusKeyword: string;
  businessName?: string;
  siteId?: string | null;
  apiKey?: string;
}): Promise<{ title: string; bodyHtml: string }> {
  const hits = extractPassageH3Hits(args.bodyHtml);
  if (hits.length === 0) {
    throw new Error("No H3 headings in this section.");
  }
  const legacy = hits.map((h) => h.title);

  const system = [
    "You are a Pulse Engine AISEO Passage Subheading Architect.",
    AISEO_FULL_REWRITE_SYSTEM_RULE,
    "Rewrite every H3 subheading in this one section from scratch.",
    "Keep the same count and the same topical order. Do not add or drop headings.",
    "Each new H3 must be specific, Title Case, plain text, and distinct from the parent H2 and from sibling H2s.",
    "HARD UNIQUENESS: no two returned headings may match each other (case-insensitive).",
    'Return JSON only: {"headings":["..."]}. Array length must equal the legacy H3 count.',
  ].join(" ");

  const user = [
    `Article title: ${args.articleTitle || "(untitled)"}`,
    `Focus keyword: ${args.focusKeyword || "(none)"}`,
    args.businessName ? `Business name: ${args.businessName}` : "",
    `Parent H2 heading (do not reuse): ${args.sectionTitle}`,
    `Sibling H2 headings (MUST NOT reuse): ${args.siblingTitles.filter(Boolean).join(" | ") || "(none)"}`,
    `Legacy H3 headings in order (${legacy.length}):`,
    ...legacy.map((t, i) => `${i + 1}. ${t || "(empty)"}`),
    `Section body reference:\n${args.bodyHtml.slice(0, 1600)}`,
    AISEO_FULL_REWRITE_HEADING_OUTPUT_CONTRACT,
    `Return JSON: {"headings":[...]} with exactly ${legacy.length} strings.`,
  ]
    .filter(Boolean)
    .join("\n\n");

  const { content } = await callAgentCategoryOpenRouterChat({
    category: "blog",
    siteId: args.siteId,
    apiKey: args.apiKey,
    system,
    user,
    temperature: 0.55,
    maxTokens: 1024,
    responseFormat: { type: "json_object" },
    useMasterInstructions: true,
    useWordBlacklist: true,
  });

  const parsed = parseModelJson(content, PassageH3ModelSchema, "passage section");
  const headings = (parsed.headings ?? []).map((h) => h.trim()).filter(Boolean);
  if (headings.length !== legacy.length) {
    throw new Error(
      `H3 rewrite expected ${legacy.length} headings, got ${headings.length}.`,
    );
  }

  const nextBody = normalizeSectionProseHtml(
    applyPassageH3Titles(args.bodyHtml, headings),
  );
  if (!prosePlainText(nextBody).trim()) {
    throw new Error("H3 rewrite bodyHtml was empty after normalize.");
  }
  return {
    title: args.sectionTitle,
    bodyHtml: nextBody,
  };
}
