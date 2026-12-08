import { postOpenRouterAppChat } from "@/lib/openrouter-app-api";
import { clampOpenRouterMaxTokens } from "@/lib/openrouter-stream-chat-core";
import type { AgentConfig } from "@/types/agent-config";
import { TABLE_NO_LINK_ONLY_COLUMN_RULE } from "@/lib/prompt-builders/table-prompt-rules";
import { getResearchModel } from "./optimization-settings-storage";
import {
  formatBlogPlayLinkTargetsPrompt,
  keepBlogPlayLinkTargets,
} from "./bulk/bulk-generation-wp-inventory";
import { formatImportedDraftLinksForPrompt, type ImportedDraftLink } from "./bulk/blog-import-draft-links";
import {
  formatModifierExternalLinksForPrompt,
  formatLlmAuditAuthorityLinksForPrompt,
  type ModifierExternalLink,
  type LlmAuditAuthorityLinkLike,
} from "./bulk/modifier-external-links";
import type { ExternalLinkPair } from "./content-generation/external-link-placeholders";
import { formatMandatoryEntityWikipediaForPrompt } from "./bulk/entity-wikipedia-prompt";
import { isCompetitorCsvKeyword } from "@/lib/competitor-research/competitor-csv-row";
import {
  ARTICLE_MAX_WORDS,
  buildBlueprintArticleLengthBlock,
} from "@/lib/content-generation/article-length-policy";
import { INTERNAL_LINK_PLACEHOLDER_FEATURE_SUFFIX } from "@/lib/content-generation/internal-link-placeholders";
import type { BlogTemplateContext } from "./blog-template-builder-types";
import {
  buildSemrushExactPromptParts,
  LINK_FEATURE_PLACEHOLDER,
} from "./blog-template-checklist-prompts";
import { parseBlueprintModelResponse } from "./blog-template-blueprint-response";

/**
 * Map a finished checklist into a blueprint JSON structure.
 * Lean contract only: checklist rows + title/link rules. Research dumps and
 * Humanizer/Blacklist stay on checklist + section writers, not this call.
 */
export async function generateBlueprintFromTemplate(
  checklist: string[],
  context: BlogTemplateContext,
  options: {
    apiKey: string;
    model?: string;
    temperature?: number;
    maxTokens?: number;
    topP?: number;
    connectedSite?: { name: string; siteUrl: string };
    entity?: string;
    wordPressPosts?: Array<{ id: number; slug: string; title: string; excerpt: string; link: string; date_gmt: string }>;
    currentPageUrl?: string;
    semrushKeywordsContext?: string;
    semrushScatterContext?: string;
    semrushApprovedExternalUrls?: string[];
    semrushAnchorPhrases?: string[];
    importedDraftLinks?: ImportedDraftLink[];
    modifierExternalLinks?: ModifierExternalLink[];
    llmAuditAuthorityLinks?: LlmAuditAuthorityLinkLike[];
    userExternalLinks?: ExternalLinkPair[];
    wikipediaUrl?: string;
    wikipediaTitle?: string;
    /** Accepted for API compatibility; already baked into checklist / section writers. */
    llmAuditSummary?: string;
    dfsArticleAuditBlock?: string;
    firstPartyAuthorityBlock?: string;
  },
): Promise<{ title?: string; purpose?: string; agents: AgentConfig[] }> {
  void options.semrushKeywordsContext;
  void options.semrushScatterContext;
  void options.llmAuditSummary;
  void options.dfsArticleAuditBlock;
  void options.firstPartyAuthorityBlock;

  const {
    apiKey,
    model = getResearchModel(),
    maxTokens = 8000,
    topP = 0.9,
  } = options;
  const sapEntity = typeof options.entity === "string" ? options.entity.trim() || undefined : undefined;
  const routeKeyword = context.keywordData?.keyword?.trim() ?? "";
  const competitorComparisonBlueprint = isCompetitorCsvKeyword(routeKeyword) && Boolean(sapEntity);
  const primaryKwForTitle = routeKeyword;
  const isGSCReport =
    (context.flowPurpose?.toLowerCase().includes("seo performance") ||
      context.flowPurpose?.toLowerCase().includes("performance report")) ||
    (context.flowTitle?.toLowerCase().includes("search performance") ||
      context.flowTitle?.toLowerCase().includes("seo performance"));

  const normalizedSiteUrl = options.connectedSite?.siteUrl
    ? options.connectedSite.siteUrl.replace(/\/+$/, "")
    : "";
  const postsToUse = keepBlogPlayLinkTargets(options.wordPressPosts || []);
  const wordPressPostsContext =
    postsToUse.length > 0 ? formatBlogPlayLinkTargetsPrompt(postsToUse) : "";

  const entityWikiSection =
    sapEntity && options.wikipediaUrl?.trim()
      ? formatMandatoryEntityWikipediaForPrompt({
          entity: sapEntity,
          wikipediaUrl: options.wikipediaUrl.trim(),
          wikipediaTitle: options.wikipediaTitle?.trim(),
        })
      : "";

  const entityTitleRule = sapEntity
    ? competitorComparisonBlueprint
      ? `Competitor comparison title for ${sapEntity}: topic + competitor name. No "near", no colons.
${entityWikiSection}`
      : `Local title for ${sapEntity}: pair topic with place naturally (e.g. "Blinds Near ${sapEntity}" when that reads well). No colons.
${entityWikiSection}`
    : "";

  const semrushParts = buildSemrushExactPromptParts({
    semrushApprovedExternalUrls: options.semrushApprovedExternalUrls,
    semrushAnchorPhrases: options.semrushAnchorPhrases,
    userExternalLinks: options.userExternalLinks,
    normalizedSiteUrl,
  });

  const importedLinksSection = formatImportedDraftLinksForPrompt(options.importedDraftLinks ?? []);
  const modifierLinksSection = formatModifierExternalLinksForPrompt(options.modifierExternalLinks ?? []);
  const llmAuditAuthoritySection = formatLlmAuditAuthorityLinksForPrompt(
    options.llmAuditAuthorityLinks ?? [],
  );
  const llmAuditAuthorityPolicy =
    (options.llmAuditAuthorityLinks?.length ?? 0) > 0
      ? `Attach [LLM_AUDIT_AUTHORITY_LINK] features to existing agents only. Never add an agent titled "LLM Audit Authority Link", "Further Links", or "Section".`
      : "";

  const modifierSection =
    context.userPrompt?.trim()
      ? `Prompt modifier (primary focus): ${context.userPrompt.trim()}
Title must reflect this focus. Do not stuff the modifier phrase into every H2.`
      : "";

  const prefilledSection = context.prefilledRowContract?.trim()
    ? context.prefilledRowContract.trim()
    : "";

  const currentPageSection = options.currentPageUrl
    ? `Current page URL (never self-link): ${options.currentPageUrl}
Re-optimize title: shorter, keyword-first, at most 60 characters. Do not copy the existing title verbatim.`
    : "";

  const siteSection = options.connectedSite
    ? `Target site: ${options.connectedSite.name} (${normalizedSiteUrl}). On-brand for this site; do not treat the site name as a geographic entity.`
    : "";

  const checklistBlock = checklist.map((item, index) => `${index + 1}. ${item}`).join("\n");

  const systemPrompt = `You are Blueprint Architect. Map the checklist into blueprint JSON. Output JSON only.

Flow title: ${context.flowTitle || "Untitled Article"}
Purpose: ${context.flowPurpose || "Not specified"}
${primaryKwForTitle ? `Primary keyword: ${primaryKwForTitle}` : ""}
${siteSection}
${wordPressPostsContext}
${currentPageSection}
${modifierSection}
${prefilledSection}
${importedLinksSection}
${modifierLinksSection}
${llmAuditAuthoritySection}
${llmAuditAuthorityPolicy}
${semrushParts.semrushExactBlock}

Forbidden H2 placeholders: Section, Intro, Introduction, Overview (body), Getting Started, FAQ, Understanding…, Navigating…, LLM Audit Authority Link, Further Links.

Checklist (one agent per row, same order; agent count MUST equal ${checklist.length}):
${checklistBlock}

${buildBlueprintArticleLengthBlock()}

Title rules:
- At most 60 characters; primary keyword first; Title Case; one flowing headline (no colons).
- Keyword is the topic signal, not a paste block. Well-known acronyms stay ALL CAPS (CRA, SEO, HST).
${primaryKwForTitle ? `- Primary keyword: "${primaryKwForTitle}"` : ""}
${entityTitleRule}
${competitorComparisonBlueprint ? "- Competitor comparison: follow comparison checklist titles; no SAP near rule." : sapEntity ? '- Entity/SAP: include "near" in the title when the checklist is a local/service-area page.' : ""}
- Purpose: focused guide, max ${ARTICLE_MAX_WORDS} words.

Feature tags (copy from checklist into agent.features as plain strings):
- [LIST], [TABLE]/[CUSTOM] (${TABLE_NO_LINK_ONLY_COLUMN_RULE}), [BLOCKQUOTE] (max 1-2; published as > quote), [IMAGE] only when checklist provides one
- Every agent MUST include exactly: "${LINK_FEATURE_PLACEHOLDER}"
- [EXTERNAL_WIKI], [EXTERNAL_SEMRUSH], [IMPORTED_DRAFT_LINK], [MODIFIER_EXTERNAL_LINK], [LLM_AUDIT_AUTHORITY_LINK] when those blocks appear above (copy href/anchor exactly)
- [DECISION], [TRADEOFF], [ILLUSTRATIVE] (needs [BLOCKQUOTE]), [RECOMMENDATION]
${isGSCReport ? `- GSC report: preserve every [CUSTOM] markdown table character-for-character; one agent per checklist item; FAQ uses <details>/<summary>, never a Q|A table.` : `- No FAQ body agents or FAQ-style titles; FAQ is appended later as flo-faq.`}
- Only add [LIST] when the checklist row has [LIST]. Otherwise say flowing paragraphs only.

Agent object shape:
{"id":"agent-1","step":1,"title":"H2 heading only","description":"section job","features":["${LINK_FEATURE_PLACEHOLDER}"],"h2Count":1,"h3Count":0,"h3Enabled":false,"headingLevel":1,"maxTokens":1000}
- agent.title = checklist phrase before the first [TAG]. headingLevel always 1 for main sections. Max 2 H3s when checklist asks.
- features[] must be plain strings only.
- Internal links: ${INTERNAL_LINK_PLACEHOLDER_FEATURE_SUFFIX}. Commercial terms → PAGES titles; how-to/guide terms → BLOG POSTS titles. Never paste hrefs or invent URLs.
${semrushParts.hasSemrushExactMode ? "- Semrush external: [EXTERNAL_SEMRUSH]: href=<exact URL> | anchor=<exact phrase> from lists above only." : "- No invented external links."}
${options.currentPageUrl ? `- Never link ${options.currentPageUrl} to itself.` : ""}

Output shape:
{"title":"...","purpose":"...","agents":[ ... exactly ${checklist.length} agents ... ]}`;

  let userPrompt = `Return the blueprint JSON with title, purpose, and exactly ${checklist.length} agents (one per checklist row, same order). Every agent needs the [LINK] feature. features[] entries must be plain strings. JSON only.`;
  if ((options.importedDraftLinks?.length ?? 0) > 0) {
    userPrompt += ` Include every [IMPORTED_DRAFT_LINK] markdown [anchor](url) exactly.`;
  }
  if ((options.modifierExternalLinks?.length ?? 0) > 0) {
    userPrompt += ` Include every [MODIFIER_EXTERNAL_LINK] markdown [anchor](url) exactly.`;
  }
  if (semrushParts.hasSemrushExactMode) {
    userPrompt += ` Add [EXTERNAL_SEMRUSH] features only from the Semrush URL and anchor lists.`;
  }
  if (context.userPrompt?.trim()) {
    userPrompt += `\n\nIncorporate: ${context.userPrompt.trim()}. Title must reflect this focus; do not repeat the phrase in every H2.`;
  }

  const jsonResult = await postOpenRouterAppChat({
    apiKey,
    model,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
    temperature: 0.2,
    maxTokens: clampOpenRouterMaxTokens(maxTokens),
    topP,
    responseFormat: { type: "json_object" },
    reasoning: { effort: "none", exclude: true },
  });

  return parseBlueprintModelResponse({
    content: jsonResult.content,
    checklist,
    context,
    sapEntity,
    entity: options.entity,
    isGSCReport,
  });
}
