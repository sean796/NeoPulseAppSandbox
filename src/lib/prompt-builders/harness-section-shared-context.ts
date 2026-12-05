/**
 * Per-article shared harness context appended once to the system prompt so
 * OpenRouter ephemeral caching can reuse it across Answer/Overview/body calls.
 * Section-specific instructions stay in the user prompt.
 */

import type { AIDrivenACFContext } from "@/lib/content-generation/ai-driven-post-fields-reader";
import { formatLlmAuditHarnessPromptBlock } from "@/lib/llm-audit/llm-audit-dataforseo";
import { formatDfsArticleAuditHarnessPromptBlockFromText } from "@/lib/dfs-article-audit/format-dfs-article-audit-harness";
import {
  GSC_CONTENT_INTEGRATION_BLOCK,
  SEMRUSH_KEYWORDS_RAG_BLOCK,
  SEMRUSH_CLUSTER_SCATTER_BLOCK,
  OPTIMIZER_INSTRUCTIONS_LABEL,
} from "./system-user-shared-blocks";
import {
  A_PLUS_HOMEOWNER_ARTICLE_RULE,
  A_PLUS_KEYWORD_AUTHORITY_RULE,
  AISO_AUTHORITY_PHRASING_RULE,
  AISO_DEPTH_RULE,
  AISO_SEMANTIC_BREADTH_RULE,
  BUSINESS_CONTACT_CAP_RULE,
  FIRST_PARTY_AUTHORITY_WRITING_RULE,
  FORBIDDEN_HOLLOW_AUTHORITY_RULE,
  INSTALLER_EXPERTISE_GATE_RULE,
  PHRASE_VARIATION_RULE,
} from "@/lib/content-optimization/first-party-authority-prompt";
import { AUTHENTICITY_WRITER_RULE } from "./core";

export type HarnessSectionSharedContextArgs = {
  outlineBlock?: string;
  acfContext?: AIDrivenACFContext;
  gscKeywordsContext?: string;
  semrushKeywordsContext?: string;
  semrushScatterContext?: string;
  llmAuditSummary?: string;
  dfsArticleAuditBlock?: string;
  firstPartyAuthorityBlock?: string;
  /** neo-pulse-seo-data warehouse ground-truth block. */
  clientSeoWarehouseBlock?: string;
  harnessPageLocalBlock?: string;
  competitorComparisonHarness?: boolean;
  /** Press releases omit blog AISO/authority rule stacks. */
  isPressReleaseHarness?: boolean;
};

/**
 * Stable writing rules that do not change between harness sections.
 * Already mirrored in many system prompts; kept here so the shared system
 * prefix is complete when section user prompts stop repeating them.
 */
export function buildHarnessSharedWritingRulesBlock(
  isPressReleaseHarness = false,
): string {
  if (isPressReleaseHarness) {
    return [
      "=== SHARED HARNESS WRITING RULES (READ ONLY; apply to every section) ===",
      AUTHENTICITY_WRITER_RULE,
      FIRST_PARTY_AUTHORITY_WRITING_RULE,
      PHRASE_VARIATION_RULE,
      "=== END SHARED HARNESS WRITING RULES ===",
    ]
      .filter(Boolean)
      .join("\n");
  }
  return [
    "=== SHARED HARNESS WRITING RULES (READ ONLY; apply to every section) ===",
    INSTALLER_EXPERTISE_GATE_RULE,
    FORBIDDEN_HOLLOW_AUTHORITY_RULE,
    A_PLUS_HOMEOWNER_ARTICLE_RULE,
    A_PLUS_KEYWORD_AUTHORITY_RULE,
    AISO_AUTHORITY_PHRASING_RULE,
    AISO_DEPTH_RULE,
    AISO_SEMANTIC_BREADTH_RULE,
    AUTHENTICITY_WRITER_RULE,
    FIRST_PARTY_AUTHORITY_WRITING_RULE,
    BUSINESS_CONTACT_CAP_RULE,
    PHRASE_VARIATION_RULE,
    "=== END SHARED HARNESS WRITING RULES ===",
  ]
    .filter(Boolean)
    .join("\n");
}

/** Shared research / inventory pools used by every harness section. */
export function buildHarnessSharedResearchContextBlock(
  args: HarnessSectionSharedContextArgs,
): string {
  const acfParts: string[] = [];
  const acfContext = args.acfContext;
  if (acfContext?.promptModifier?.trim()) {
    acfParts.push(`${OPTIMIZER_INSTRUCTIONS_LABEL}: ${acfContext.promptModifier.trim()}`);
  }
  if (acfContext?.keywordFocus?.trim()) {
    acfParts.push(`Keyword focus: ${acfContext.keywordFocus.trim()}`);
  }
  if (acfContext?.serviceArea?.trim()) {
    acfParts.push(
      args.competitorComparisonHarness
        ? `Competitor fields: ${acfContext.serviceArea.trim()}`
        : `Service area: ${acfContext.serviceArea.trim()}`,
    );
  }
  if (acfContext?.seoResearch?.trim()) {
    acfParts.push(
      `SEO content brief (JSON text in ACF seo_research - typically merged SERP/GSC/Semrush-style research from Overview; parse for intent - do not paste verbatim or keyword-stuff):\n${acfContext.seoResearch.trim()}`,
    );
  }
  if (acfContext?.contentRelevantFields && typeof acfContext.contentRelevantFields === "object") {
    for (const [k, v] of Object.entries(acfContext.contentRelevantFields)) {
      if (v?.trim()) acfParts.push(`${k}: ${v.trim()}`);
    }
  }
  if (!args.isPressReleaseHarness && acfParts.length) {
    acfParts.push(
      "Optimize for the page topic and primary keyword; the primary keyword is the main subject of the page, not the company name or a place.",
    );
  }
  const acfBlock = acfParts.length
    ? `\n=== ACF ===\n${acfParts.join("\n")}\n=== END ACF ===\n`
    : "";

  const gscBlock =
    args.gscKeywordsContext && args.gscKeywordsContext.trim().length > 0
      ? `\n${GSC_CONTENT_INTEGRATION_BLOCK}\n${args.gscKeywordsContext.trim()}\n`
      : "";

  const semrushKeywordsBlock =
    args.semrushKeywordsContext && args.semrushKeywordsContext.trim().length > 0
      ? `\n${SEMRUSH_KEYWORDS_RAG_BLOCK}\n${args.semrushKeywordsContext.trim()}\n`
      : "";

  const semrushScatterBlock =
    args.semrushScatterContext && args.semrushScatterContext.trim().length > 0
      ? `\n${SEMRUSH_CLUSTER_SCATTER_BLOCK}\n${args.semrushScatterContext.trim()}\n`
      : "";

  const llmAuditBlock = formatLlmAuditHarnessPromptBlock(args.llmAuditSummary ?? "");
  const dfsArticleAuditHarnessBlock = args.dfsArticleAuditBlock?.trim()
    ? formatDfsArticleAuditHarnessPromptBlockFromText(args.dfsArticleAuditBlock)
    : "";
  const firstParty = args.firstPartyAuthorityBlock?.trim()
    ? args.firstPartyAuthorityBlock.trim()
    : "";
  const warehouse = args.clientSeoWarehouseBlock?.trim()
    ? args.clientSeoWarehouseBlock.trim()
    : "";
  const outline =
    args.outlineBlock?.trim()
      ? [
          "=== FULL ARTICLE OUTLINE (shared context; each harness step writes ONE section only) ===",
          args.outlineBlock.trim(),
          "=== END OUTLINE ===",
        ].join("\n")
      : "";
  const pageLocal = args.harnessPageLocalBlock?.trim() ?? "";

  return [
    "=== SHARED ARTICLE CONTEXT (READ ONLY; identical for every harness section) ===",
    outline,
    warehouse,
    acfBlock,
    llmAuditBlock,
    dfsArticleAuditHarnessBlock,
    firstParty,
    gscBlock,
    semrushKeywordsBlock,
    semrushScatterBlock,
    pageLocal,
    "=== END SHARED ARTICLE CONTEXT ===",
  ]
    .filter((part) => part && part.trim().length > 0)
    .join("\n");
}

/** Full shared system suffix: writing rules + research pools. */
export function buildHarnessSharedSystemSuffix(
  args: HarnessSectionSharedContextArgs,
): string {
  return [
    buildHarnessSharedWritingRulesBlock(Boolean(args.isPressReleaseHarness)),
    buildHarnessSharedResearchContextBlock(args),
  ]
    .filter((part) => part.trim().length > 0)
    .join("\n\n");
}
