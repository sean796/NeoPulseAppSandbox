import { BLOG_TABLE_USAGE_MARKER } from "@/lib/blog-table-usage/blog-table-usage-marker";
import type { CSVRow } from "@/lib/bulk-auto-generate";
import { GEMINI_FLASH_MODEL } from "@/lib/global-agent-models";
import type { BulkSitemapScopeTag } from "@/lib/bulk/bulk-sitemap-mode";
import type { BlogIdeasNonCannibalIdea } from "@/lib/bulk/blog-ideas-non-cannibal-api";
import { postOpenRouterAppChat } from "@/lib/openrouter-app-api";
import { openRouterMaxOutputTokens } from "@/lib/openrouter-stream-token-limits";
import type { PromptBulkKwConnectedSiteContext } from "@/lib/bulk/prompt-bulk-kw-research-agent";
import { appendUniversalContentRulesToSystemPrompt } from "@/lib/content-word-blocklist";
import { GLOBAL_BLOCKED_TOPIC_PROMPT_BLOCK } from "@/lib/content-topic-blocklist";
import { BENCHMARK_SITE_INVENTORY_CANNIBALIZATION } from "@/lib/vertical-benchmark/vertical-benchmark-inventory-cannibal";
import { forceAllTitleCase } from "@/lib/prompt-builders/title-rules";
import { logger } from "@/lib/logger";

const PROMPT_IDEAS_GSC_IN_USER = 500;

const POSTS_SCOPE_IDEAS_HINT = `When contentScope includes "posts":
- keyword must be geography-free (no city, province, state, region, or country names). Put location in title if needed.
- Each idea in the batch must target a different search intent (no overlapping angles).`;

const INVENTORY_EXCLUSION = `SITE_INVENTORY_JSON (mandatory read before any idea):
- Structure: pages.posts[], posts.posts[], sap.posts[] — each entry has slug, title, link.
- **URL slugs are owned keywords.** Hyphenated slugs (e.g. national-seo, digital-marketing, seo-vs-magazine-ads) are live topics. Do not propose keywords or titles that target the same search intent, head terms, or comparison axis as any slug or title.
- Read every slug, title, and link path. Map slug segments to phrases (national-seo → "national seo"). If inventory already covers an topic, pivot to a **distinct** intent (different subtopic, audience, or format) with zero overlap — not a rewrite, subtitle swap, or synonym.
- GSC_TOP_500 is inspiration only. Skip any GSC line whose intent is already owned by inventory. Never copy inventory titles or slug topics into new ideas.
- Prefer net-new gaps that fit the user topic and do not compete with any published URL.
- Output the full requested count in one response. Every row must be distinct from inventory and from every other row in your batch.`;

export function buildPromptBulkIdeasSystemPrompt(): string {
  const base = `You draft blog post ideas for human approval. No SERP fetch. Output keyword, title, meta_description, and slug per idea in one pass.
${BLOG_TABLE_USAGE_MARKER}

Rules:
- Return exactly the requested count.
- keyword: short SEO focus phrase (2–5 words), intent-only. Not the full headline. Never include guide, listicle, buying guide, or how-to wrapper words in keyword (those belong in title only).
- title: complete headline, Title Case, readable and specific.
- meta_description: one complete English sentence, 120–155 characters, no brand name, no quotes. Weave the topic in proper grammar. Never paste the raw keyword, and never open with a stuffed query such as "Need {keyword}?" or "Looking for {keyword}?".
- slug: lowercase URL slug for the title, words joined by hyphens, 3–6 words, ascii letters/digits/hyphens only, contains the keyword words, no stop words like "the", "a", "and", no dates, no brand name.
- search_intent: one of "informational", "commercial", "comparison", or "local" matching the primary search intent for the query.
- primary_entities: 2–4 concrete topical entities (materials, methods, standards, or sub-concepts — never the brand name) that establish semantic completeness for AI search engines (AEO/GEO).
- Topic cluster cohesion: when count > 1, structure the batch as complementary non-cannibalizing spokes (distinct intents/angles) that naturally cross-link without overlapping target keywords.
- When a topic is given, every idea must fit that topic without re-covering inventory topics.
- When a slot already has a keyword, keep that keyword and write a title for it.
- When CONNECTED_SITE is present, SITE_INVENTORY_JSON in the user message is mandatory input. Read the entire object before writing ideas.
- GSC_TOP_500 in the user message is optional secondary context; inventory exclusion and PROMPTWATCH_OPPORTUNITIES always win over GSC.
- When PROMPTWATCH_OPPORTUNITIES is present in the user message, prioritize net-new ideas that directly answer those tracked AI prompts — starting with negative/neutral sentiment prompts (< 65) to lift PromptWatch sentiment score through transparent, objective buyer guidance (cost drivers, honest tradeoffs, warranty/service clarity), followed by zero/low visibility and low content-coverage prompts.
- Read CONNECTED_SITE for context only. NEVER use, mention, or include the business name, company name, or brand name in any blog title or keyword. Blog titles must be strictly editorial, educational, topical, or informational for general readers searching Google (e.g. 'How to Choose the Right Living Room Window Blinds', NOT 'Transform Your Home with [Brand]'). Never write self-promotional brand headlines or reviews of the business.
- Do not explain your work. Do not use chain-of-thought. The assistant message must be the JSON object only.

${INVENTORY_EXCLUSION}

${BENCHMARK_SITE_INVENTORY_CANNIBALIZATION}

${POSTS_SCOPE_IDEAS_HINT}

${GLOBAL_BLOCKED_TOPIC_PROMPT_BLOCK}

JSON contract (mandatory, last): output one object only. Double-quoted keys. No markdown fences. No extra keys. Exact shape:
{"ideas":[{"keyword":"...","title":"...","meta_description":"...","slug":"...","search_intent":"informational","primary_entities":["...","..."]}]}`;

  return appendUniversalContentRulesToSystemPrompt(base);
}

export function buildPromptBulkIdeasResponseFormat(count: number): {
  type: "json_schema";
  json_schema: {
    name: string;
    strict: boolean;
    schema: Record<string, unknown>;
  };
} {
  const n = Math.max(1, Math.min(50, Math.floor(count) || 1));
  return {
    type: "json_schema",
    json_schema: {
      name: "prompt_bulk_blog_ideas",
      strict: true,
      schema: {
        type: "object",
        additionalProperties: false,
        required: ["ideas"],
        properties: {
          ideas: {
            type: "array",
            minItems: n,
            maxItems: n,
            items: {
              type: "object",
              additionalProperties: false,
              required: [
                "keyword",
                "title",
                "meta_description",
                "slug",
                "search_intent",
                "primary_entities",
              ],
              properties: {
                keyword: { type: "string", minLength: 1 },
                title: { type: "string", minLength: 1 },
                meta_description: { type: "string", minLength: 1 },
                slug: { type: "string", minLength: 1 },
                search_intent: {
                  type: "string",
                  enum: ["informational", "commercial", "comparison", "local"],
                },
                primary_entities: {
                  type: "array",
                  minItems: 2,
                  maxItems: 4,
                  items: { type: "string", minLength: 1 },
                },
              },
            },
          },
        },
      },
    },
  };
}

type IdeasPayload = {
  ideas?: Array<{
    keyword?: unknown;
    title?: unknown;
    meta_description?: unknown;
    slug?: unknown;
    search_intent?: unknown;
    primary_entities?: unknown;
  }>;
};

function cleanField(value: unknown): string {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
}

/** Map Neo MCP non-cannibal ideas onto CSV rows. Notes become Modifier. */
export function mapNonCannibalIdeasToRows(args: {
  ideas: BlogIdeasNonCannibalIdea[];
  slotKeywords?: string[];
  slotModifiers?: string[];
  brandName?: string;
}): CSVRow[] {
  const rows: CSVRow[] = [];
  for (let i = 0; i < args.ideas.length; i++) {
    const item = args.ideas[i]!;
    const slotKw = args.slotKeywords?.[i]?.trim() || "";
    let keyword = slotKw || cleanField(item.keyword);
    let title = forceAllTitleCase(cleanField(item.title));
    if (args.brandName) {
      title = forceAllTitleCase(stripBrandFromBlogTitle(title, args.brandName));
      keyword = stripBrandFromBlogTitle(keyword, args.brandName);
    }
    const meta_description = cleanField(item.meta_description);
    const target_slug = cleanField(item.slug);
    const notes = cleanField(item.notes);
    if (!keyword || !title || !meta_description || !target_slug || !notes) {
      throw new Error(
        `Ideas row ${i + 1} is missing keyword, title, meta_description, slug, or notes.`,
      );
    }
    const existingMod = args.slotModifiers?.[i]?.trim() || "";
    const modifier = existingMod ? `${existingMod}. ${notes}` : notes;
    rows.push({
      keyword,
      title,
      keyword_focus: keyword,
      meta_description,
      target_slug,
      modifier,
    });
  }
  return rows;
}

function payloadFromResponse(
  parsed: Record<string, unknown> | undefined,
  content: string,
  finishReason?: string,
): IdeasPayload {
  if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
    return parsed as IdeasPayload;
  }
  const trimmed = content.trim();
  if (!trimmed) {
    if (import.meta.env.DEV) {
      logger.error("[prompt-bulk-ideas]", { finishReason, content });
    }
    throw new Error("Ideas agent returned empty content.");
  }
  try {
    return JSON.parse(trimmed) as IdeasPayload;
  } catch {
    if (import.meta.env.DEV) {
      logger.error("[prompt-bulk-ideas]", { finishReason, content });
    }
    throw new Error("Ideas agent returned invalid JSON.");
  }
}

export type PromptWatchIdeaOpportunity = {
  prompt: string;
  type?: string;
  intent?: string | null;
  sentiment?: number | null;
  sentimentLabel?: string | null;
  visibility?: number | null;
  coverage?: number | null;
  volume?: number | null;
  priorityReason?: string;
  missingTopics?: string[];
};

export function buildPromptBulkIdeasUserPayload(args: {
  count: number;
  topicLine: string;
  slots: Array<{ keyword: string; modifier: string }>;
  connectedSite?: PromptBulkKwConnectedSiteContext | null;
  siteInventoryJson?: string;
  gscKeywords?: string[];
  contentScope?: BulkSitemapScopeTag[];
  promptWatchPrompts?: PromptWatchIdeaOpportunity[];
}): string {
  const userPayload: Record<string, unknown> = {
    count: args.count,
    topic: args.topicLine,
    slots: args.slots,
  };
  if (args.connectedSite) {
    userPayload.CONNECTED_SITE = args.connectedSite;
  }
  if (args.contentScope?.length) {
    userPayload.contentScope = args.contentScope;
  }
  if (args.siteInventoryJson?.trim()) {
    userPayload.SITE_INVENTORY_JSON = JSON.parse(args.siteInventoryJson) as unknown;
  }
  if (args.gscKeywords?.length) {
    userPayload.GSC_TOP_500 = args.gscKeywords.slice(0, PROMPT_IDEAS_GSC_IN_USER);
  }
  if (args.promptWatchPrompts?.length) {
    userPayload.PROMPTWATCH_OPPORTUNITIES = args.promptWatchPrompts.slice(0, 30);
  }
  return JSON.stringify(userPayload);
}

export function stripBrandFromBlogTitle(title: string, brandName?: string): string {
  if (!title || !brandName?.trim()) return title;
  const brand = brandName.trim();
  const variations = new Set<string>();
  variations.add(brand);
  variations.add(brand.replace(/&/g, "and"));
  variations.add(brand.replace(/and/g, "&"));

  const strippedSuffix = brand
    .replace(/\s*(&|and)?\s*(design|interiors|window coverings|blinds|drapery|painting|tent rentals|shoppers|inc|llc|ltd|co|corp)\b/gi, "")
    .trim();
  if (strippedSuffix.length >= 2) {
    variations.add(strippedSuffix);
  }

  let cleaned = title;
  for (const v of variations) {
    if (v.length < 2) continue;
    const escaped = v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    cleaned = cleaned.replace(new RegExp(`\\s+(?:with|from|by|at)\\s+${escaped}\\b`, "gi"), "");
    cleaned = cleaned.replace(new RegExp(`\\bIs\\s+${escaped}\\s+Right\\s+For\\s+You\\??`, "gi"), "");
    cleaned = cleaned.replace(new RegExp(`\\b${escaped}\\b\\s*[:-]?\\s*`, "gi"), "");
  }
  cleaned = cleaned.replace(/\s{2,}/g, " ").replace(/[:\-–—]\s*$/, "").trim();
  return cleaned.length > 5 ? cleaned : title;
}

export async function generateSimplePromptIdeas(args: {
  apiKey: string;
  model: string;
  count: number;
  topic?: string;
  modifier?: string;
  slotKeywords?: string[];
  slotModifiers?: string[];
  temperature?: number;
  maxTokens?: number;
  connectedSite?: PromptBulkKwConnectedSiteContext | null;
  siteInventoryJson?: string;
  gscKeywords?: string[];
  contentScope?: BulkSitemapScopeTag[];
}): Promise<CSVRow[]> {
  const count = Math.max(1, Math.min(50, Math.floor(args.count) || 1));
  const apiKey = args.apiKey.trim();

  const slots = Array.from({ length: count }, (_, i) => ({
    keyword: args.slotKeywords?.[i]?.trim() || "",
    modifier: args.slotModifiers?.[i]?.trim() || "",
  }));

  const topicLine = [args.topic?.trim(), args.modifier?.trim()].filter(Boolean).join(". ");
  const model = args.model?.trim() || GEMINI_FLASH_MODEL;

  const user = buildPromptBulkIdeasUserPayload({
    count,
    topicLine,
    slots,
    connectedSite: args.connectedSite,
    siteInventoryJson: args.siteInventoryJson,
    gscKeywords: args.gscKeywords,
    contentScope: args.contentScope,
  });

  const { content, parsed, finishReason } = await postOpenRouterAppChat({
    apiKey,
    model,
    system: buildPromptBulkIdeasSystemPrompt(),
    user,
    temperature: args.temperature ?? 0.35,
    maxTokens: args.maxTokens ?? openRouterMaxOutputTokens(),
    responseFormat: buildPromptBulkIdeasResponseFormat(count),
  });

  const payload = payloadFromResponse(parsed, content, finishReason);
  const rawIdeas = Array.isArray(payload.ideas) ? payload.ideas : [];
  if (rawIdeas.length !== count) {
    throw new Error(`Ideas agent returned ${rawIdeas.length}/${count} rows.`);
  }

  const rows: CSVRow[] = [];
  for (let i = 0; i < count; i++) {
    const item = rawIdeas[i] ?? {};
    const slotKw = slots[i]?.keyword ?? "";
    let keyword = slotKw || cleanField(item.keyword);
    let title = cleanField(item.title);
    if (args.connectedSite?.name) {
      title = stripBrandFromBlogTitle(title, args.connectedSite.name);
      keyword = stripBrandFromBlogTitle(keyword, args.connectedSite.name);
    }
    const meta_description = cleanField(item.meta_description);
    const target_slug = cleanField(item.slug);
    if (!keyword || !title || !meta_description || !target_slug) {
      throw new Error(`Ideas row ${i + 1} is missing keyword, title, meta_description, or slug.`);
    }
    const row: CSVRow = { keyword, title, keyword_focus: keyword, meta_description, target_slug };
    const intent = cleanField(item.search_intent);
    const entities = Array.isArray(item.primary_entities)
      ? item.primary_entities.map((e) => cleanField(e)).filter(Boolean)
      : [];
    const aiseoNotes = [
      intent ? `Search intent: ${intent}` : "",
      entities.length > 0 ? `Key entities: ${entities.join(", ")}` : "",
    ]
      .filter(Boolean)
      .join(". ");
    const mod = [slots[i]?.modifier?.trim(), aiseoNotes].filter(Boolean).join(". ");
    if (mod) row.modifier = mod;
    rows.push(row);
  }

  return rows;
}
