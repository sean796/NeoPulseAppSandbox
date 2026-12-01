import type { WordPressSite } from "@/components/integrations/types";
import {
  generateBlueprintFromTemplate,
  generateChecklistFromSelections,
  type BlogTemplateContext,
} from "@/lib/blog-template-builder";
import type { BulkProcessingOptions } from "@/lib/bulk/bulk-auto-generate-types";
import { generateMarkdownContentHarnessed } from "@/lib/bulk/bulk-content-generator";
import type { CSVRow } from "@/lib/bulk/bulk-csv-parser";
import { getBulkGenerationWpInventoryIfReady } from "@/lib/bulk/bulk-generation-inventory-cache-store";
import {
  inventoryRowsToWordPressLinkables,
  keepBlogPlayLinkTargets,
  type BulkGenerationLinkable,
  type LinkTargetsPlan,
} from "@/lib/bulk/bulk-generation-wp-inventory";
import { bulkPostsToExtraTextLinkRows } from "@/lib/bulk/bulk-harness-progress";
import { stitchedArticleHasAnswerH2 } from "@/lib/bulk/harness-section-validate";
import {
  injectLlmAuditAuthorityLinksIntoBlueprintAgents,
  injectLlmAuditAuthorityLinksIntoChecklist,
} from "@/lib/bulk/modifier-external-links";
import {
  buildFocusedArticlePurpose,
  MAX_CHECKLIST_ITEMS_BLOG,
} from "@/lib/content-generation/article-length-policy";
import { sanitizeContentForUpload } from "@/lib/content-generation/content-sanitizer";
import { prepareHarnessContentForUpload } from "@/lib/content-generation/harness-upload-prep";
import type { SavedFactClaim } from "@/lib/content-generation/product-fact-checker";
import { firstPartyAuthorityBlockFromBrief } from "@/lib/content-optimization/first-party-authority-prompt";
import {
  buildOptimizeSelectionsFromStoredBrief,
  llmAuditGuidanceFromBrief,
  parseSeoResearchBrief,
} from "@/lib/content-optimization/seo-research-brief-for-optimize";
import type { LlmAuditAuthorityLinkLike } from "@/lib/bulk/modifier-external-links";
import {
  enforceForbiddenWordsOnBlueprint,
  prepareChecklistForPipeline,
} from "@/lib/content-word-blocklist";
import type { KeywordData } from "@/lib/keyword-types";
import { logger } from "@/lib/logger";
import { resolveOpenRouterApiKeyForHarness } from "@/lib/openrouter-api-key-resolve";
import { OptimizationFileManager } from "@/lib/optimization-file-manager";
import {
  getBlogModel,
  getResearchModel,
} from "@/lib/optimization-settings-storage";
import {
  isFaqHeadingTitle,
  stripTrailingFaqSection,
} from "@/lib/overview/overview-blog-faq-append";
import { extractH2TextsFromHtml } from "@/lib/overview/overview-blog-headers-extract";
import { resolveSitemapFuzzyLinkPool } from "@/lib/overview/overview-blog-sitemap-fuzzy-links";
import { runContentLinkTargetsHarness } from "@/lib/overview/overview-content-link-targets-harness-run";
import {
  isAnswerHeadingTitle,
  isOverviewHeadingTitle,
  stripLeadingAnswerSection,
  stripLeadingOverviewSection,
} from "@/lib/overview/overview-harness-html-sections";
import type { OverviewSitemapSource } from "@/lib/overview/overview-sitemap-source";
import { recordOverviewStudioRevision } from "@/lib/overview/record-overview-studio-revision";
import { sanitizeWordPressSlugSegment } from "@/lib/pulse-redirect-redirect-csv";

const BODY_H2_MAX = MAX_CHECKLIST_ITEMS_BLOG;

/** Always Answer + Overview + Intro + 5-6 body H2s. */
export function countAutoSeoBlogBodySteps(_sourceHtml?: string): number {
  return 1 + 1 + 1 + BODY_H2_MAX;
}

export interface RunAutoSeoBlogBodyRewriteArgs {
  sourceHtml: string;
  articleTitle: string;
  focusKeyword: string;
  seoResearchBrief?: string;
  researchReadingDigest?: string;
  site?: WordPressSite | null;
  pageUrl: string;
  sitemapSource?: OverviewSitemapSource;
  entity?: string;
  revisionRunId?: string;
  signal?: AbortSignal;
  shouldContinue?: () => boolean;
  onStepProgress?: (stepIndex: number, totalBodySteps: number, stepLabel: string) => void;
  onCommitHtml: (html: string, h2Titles: string[]) => void;
}

async function resolveCreatorStudioInternalLinks(args: {
  site?: WordPressSite | null;
  pageUrl: string;
}): Promise<BulkGenerationLinkable[]> {
  const { site, pageUrl } = args;
  if (site?.id) {
    const invRows = getBulkGenerationWpInventoryIfReady(site.id);
    if (invRows?.length) {
      const linkables = keepBlogPlayLinkTargets(inventoryRowsToWordPressLinkables(invRows));
      if (linkables.length > 0) return linkables;
    }
  }
  const fuzzyPool = await resolveSitemapFuzzyLinkPool({
    site: site ?? undefined,
    siteId: site?.id ?? null,
    pageUrl,
  });
  return keepBlogPlayLinkTargets(
    fuzzyPool.map((item, i) => ({
      id: i + 1,
      slug: item.url.split("/").filter(Boolean).pop() ?? "",
      title: item.title,
      excerpt: "",
      link: item.url,
      date_gmt: "",
      collection: item.bucket === "page" ? "pages" : "posts",
    })),
  );
}

/**
 * Auto SEO blog body rewrite: runs the exact Creator Studio pipeline
 * (Checklist -> Link Targets + Blueprint -> generateMarkdownContentHarnessed -> prepareHarnessContentForUpload).
 * Rewrites the entire article from scratch: Answer paragraph, Overview with scroll links,
 * full body H2 sections including [ILLUSTRATIVE] blockquote + Recommendation H3.
 */
export async function runAutoSeoBlogBodyRewrite(
  args: RunAutoSeoBlogBodyRewriteArgs,
): Promise<{ html: string; h2Titles: string[]; trailingFaq: string; savedClaims: SavedFactClaim[] }> {
  const {
    sourceHtml,
    articleTitle,
    focusKeyword,
    seoResearchBrief,
    researchReadingDigest,
    site,
    pageUrl,
    sitemapSource,
    entity,
    revisionRunId,
    signal,
    shouldContinue = () => true,
    onStepProgress,
    onCommitHtml,
  } = args;

  const savedClaims: SavedFactClaim[] = [];
  const withoutLead = stripLeadingOverviewSection(stripLeadingAnswerSection(sourceHtml));
  const coreOnly = stripTrailingFaqSection(withoutLead);
  const trailingFaq =
    withoutLead.length > coreOnly.length
      ? withoutLead.slice(coreOnly.length).trim()
      : "";

  const apiKey = (await resolveOpenRouterApiKeyForHarness()).trim();
  if (!apiKey) {
    throw new Error(`OpenRouter API key required to optimize ${pageUrl}.`);
  }

  const primaryKeyword = focusKeyword.trim() || articleTitle.trim();
  const resolvedTitle = articleTitle.trim() || primaryKeyword;
  if (!resolvedTitle) {
    throw new Error(`Auto SEO requires an article title or focus keyword for ${pageUrl}.`);
  }

  const entityForLocalTemplate =
    entity?.trim() && entity.trim() !== "N/A"
      ? entity.trim()
      : undefined;
  const connectedSite = site
    ? { name: site.name, siteUrl: site.siteUrl, id: site.id }
    : undefined;
  const pipelineResearchModel = getResearchModel(site?.id);
  const pipelineBlogModel = getBlogModel(site?.id);
  const totalBodySteps = countAutoSeoBlogBodySteps();

  const storedBriefRaw = seoResearchBrief?.trim() || "";
  const parsedBrief = parseSeoResearchBrief(storedBriefRaw);
  const llmAuditSummary = llmAuditGuidanceFromBrief(parsedBrief).trim();
  const firstPartyAuthorityBlock = parsedBrief
    ? firstPartyAuthorityBlockFromBrief(parsedBrief, "")
    : "";
  const llmAuditAuthorityLinks: LlmAuditAuthorityLinkLike[] = [];

  const selections = storedBriefRaw
    ? buildOptimizeSelectionsFromStoredBrief({
        primaryKeyword,
        selectedKeyword: { query: primaryKeyword, clicks: 0, impressions: 0 },
        gscResult: null,
        seoResearchBrief: storedBriefRaw,
        sapEntity: entityForLocalTemplate,
      })
    : null;

  const keywordData: KeywordData = selections?.keywordData ?? {
    keyword: primaryKeyword,
    searchVolume: 0,
    difficulty: 0,
    cpc: 0,
    competition: "LOW",
    intent: "informational",
    relatedKeywords: [],
    serpFeatures: [],
  };
  const selectedKeywords = selections?.selectedKeywords ?? [primaryKeyword];
  const selectedH2Sections = selections?.selectedH2Sections ?? [];
  const selectedPeopleAlsoAsk = selections?.selectedPeopleAlsoAsk ?? [];
  const selectedResearchLinks = selections?.selectedResearchLinks ?? [];

  const postsForInternalLinks = await resolveCreatorStudioInternalLinks({ site, pageUrl });
  if (!shouldContinue()) {
    return { html: sourceHtml, h2Titles: [], trailingFaq, savedClaims };
  }

  const userPromptNotes = researchReadingDigest?.trim() || undefined;

  // 1. Creator Studio Checklist
  onStepProgress?.(1, totalBodySteps, "Generating checklist...");
  logger.start(`[Auto SEO] Creator Studio checklist: ${pageUrl}`);
  const checklistResult = await generateChecklistFromSelections(
    selectedKeywords,
    selectedH2Sections,
    resolvedTitle,
    keywordData,
    {
      apiKey,
      model: pipelineResearchModel,
      temperature: 1.0,
      maxTokens: 16000,
      topP: 0.9,
      userPrompt: userPromptNotes,
      entity: entityForLocalTemplate,
      selectedPeopleAlsoAsk,
      selectedResearchLinks,
      connectedSite,
      wordPressPosts: postsForInternalLinks,
      siteId: site?.id,
      primaryKeyword,
      currentPageUrl: pageUrl,
      llmAuditSummary: llmAuditSummary || undefined,
      firstPartyAuthorityBlock: firstPartyAuthorityBlock || undefined,
      ...(llmAuditAuthorityLinks.length ? { llmAuditAuthorityLinks } : {}),
      ...(!entityForLocalTemplate && storedBriefRaw ? { serpResearchBriefJson: storedBriefRaw } : {}),
    },
  );
  if (!shouldContinue()) {
    return { html: sourceHtml, h2Titles: [], trailingFaq, savedClaims };
  }

  let checklist = injectLlmAuditAuthorityLinksIntoChecklist(
    checklistResult.items,
    llmAuditAuthorityLinks,
  );
  const pipelineChecklist = prepareChecklistForPipeline(checklist, {
    sapEntity: entityForLocalTemplate,
  });
  if (pipelineChecklist.length === 0) {
    throw new Error(`Creator Studio checklist returned empty for ${pageUrl}.`);
  }

  // 2. Creator Studio Link Targets + Blueprint (in parallel, identical to bulk-row-checklist-blueprint-phase)
  onStepProgress?.(2, totalBodySteps, "Planning links & blueprint...");
  const bodyTitlesForLinkPlan = checklistResult.h2Outline?.length
    ? checklistResult.h2Outline
    : selectedH2Sections;

  const runLinkTargetsTask = async (): Promise<LinkTargetsPlan | undefined> => {
    if (!site?.id || postsForInternalLinks.length === 0 || bodyTitlesForLinkPlan.length === 0) {
      return undefined;
    }
    try {
      const linkOptFileManager = new OptimizationFileManager();
      const linkFileSlug =
        sanitizeWordPressSlugSegment(primaryKeyword) || "article";
      return await runContentLinkTargetsHarness({
        apiKey,
        siteId: site.id,
        primaryKeyword,
        bodySectionTitles: bodyTitlesForLinkPlan,
        linkPool: bulkPostsToExtraTextLinkRows(postsForInternalLinks),
        fileManager: linkOptFileManager,
        fileSlug: linkFileSlug,
      });
    } catch (e) {
      logger.warn("[Auto SEO] Internal link target planning failed (non-fatal):", e);
      return undefined;
    }
  };

  const flowPurposeStr = buildFocusedArticlePurpose(primaryKeyword);
  const templateContext: BlogTemplateContext = {
    flowTitle: resolvedTitle,
    flowPurpose: flowPurposeStr,
    keywordData,
    userPrompt: userPromptNotes,
  };

  const [linkTargetsPlan, blueprintRaw] = await Promise.all([
    runLinkTargetsTask(),
    generateBlueprintFromTemplate(pipelineChecklist, templateContext, {
      apiKey,
      model: pipelineResearchModel,
      temperature: 1.0,
      maxTokens: 8000,
      topP: 0.9,
      connectedSite,
      entity: entityForLocalTemplate,
      llmAuditSummary: llmAuditSummary || undefined,
      firstPartyAuthorityBlock: firstPartyAuthorityBlock || undefined,
      ...(llmAuditAuthorityLinks.length ? { llmAuditAuthorityLinks } : {}),
    }),
  ]);
  if (!shouldContinue()) {
    return { html: sourceHtml, h2Titles: [], trailingFaq, savedClaims };
  }

  const agentsWithAuthorityLinks = injectLlmAuditAuthorityLinksIntoBlueprintAgents(
    blueprintRaw.agents,
    llmAuditAuthorityLinks,
  );
  const blueprintResult = entityForLocalTemplate
    ? { ...blueprintRaw, agents: agentsWithAuthorityLinks }
    : enforceForbiddenWordsOnBlueprint(
        { ...blueprintRaw, agents: agentsWithAuthorityLinks },
        { sapEntity: undefined },
      );
  if (checklistResult.h2Outline?.length) {
    (blueprintResult as { h2Outline?: string[] }).h2Outline = checklistResult.h2Outline;
  }
  if (blueprintResult.agents.length === 0) {
    throw new Error(`Creator Studio blueprint generated no agents for ${pageUrl}.`);
  }

  // 3. Creator Studio Full Harness Generation (Answer -> Overview -> all body H2s including [ILLUSTRATIVE])
  logger.start(
    `[Auto SEO] Creator Studio full harness (${blueprintResult.agents.length} blueprint agents): ${pageUrl}`,
  );
  const csvRow: CSVRow = {
    keyword: primaryKeyword,
    title: resolvedTitle,
    keyword_focus: primaryKeyword,
    destination_url: pageUrl,
    ...(entityForLocalTemplate ? { entity: entityForLocalTemplate } : {}),
    ...(sitemapSource === "sap" ? { sitemap_type: "entity" } : {}),
  };

  const bulkOptions: BulkProcessingOptions = {
    apiKey: "",
    openRouterApiKey: apiKey,
    selectedModel: pipelineBlogModel,
    temperature: 1.0,
    maxTokens: 16000,
    topP: 0.9,
    sequentialHarnessSections: true,
    useEntitySitemapTemplate: Boolean(entityForLocalTemplate),
    onHarnessSection: (payload) => {
      if (payload.phase === "start") {
        onStepProgress?.(
          Math.min(totalBodySteps, payload.sectionIndex + 1),
          Math.max(payload.totalSections, totalBodySteps),
          payload.title,
        );
      }
    },
  };

  const md = await generateMarkdownContentHarnessed(
    blueprintResult,
    csvRow,
    keywordData,
    [],
    "",
    bulkOptions,
    0,
    connectedSite,
    postsForInternalLinks,
    undefined,
    undefined,
    undefined,
    undefined,
    {
      acfContextOverride: {
        keywordFocus: primaryKeyword,
        seoResearch: storedBriefRaw || undefined,
      },
      primaryKeyword,
      currentPageUrl: pageUrl,
      siteId: site?.id,
      wordpressSite: site ?? undefined,
      harnessEntity: entityForLocalTemplate,
      llmAuditSummary: llmAuditSummary || undefined,
      firstPartyAuthorityBlock: firstPartyAuthorityBlock || undefined,
      llmAuditAuthorityExternalPairs: llmAuditAuthorityLinks.map((link) => ({
        url: link.url,
        anchor: link.anchorText,
      })),
      savedFactClaims: savedClaims,
      ...(checklistResult.h2Outline?.length ? { h2Outline: checklistResult.h2Outline } : {}),
      ...(linkTargetsPlan ? { linkTargetsPlan } : {}),
    },
  );
  if (!shouldContinue()) {
    return { html: sourceHtml, h2Titles: [], trailingFaq, savedClaims };
  }
  if (!md || !md.trim()) {
    throw new Error(`Creator Studio harness returned empty content for ${pageUrl}.`);
  }

  // 4. Creator Studio Upload Prep (scroll links, H2 anchors, [[LINK]] resolution, Overview bold labels, Answer first)
  // Fact-check + Research disclosure + final HTML audit run after FAQ stitch (exact same order as Creator Studio).
  let contentHtml = await prepareHarnessContentForUpload({
    markdownContent: md,
    blueprintAgents: blueprintResult.agents,
    wordPressPosts: postsForInternalLinks,
    postsForInternalLinks,
    siteId: site?.id,
    siteUrl: site?.siteUrl,
    currentPageUrl: pageUrl,
    apiKey,
    keyword: primaryKeyword,
    articleTitle: resolvedTitle,
    model: pipelineBlogModel,
    linkTargetsPlan,
    site: site ?? null,
    skipProductFactCheck: true,
    savedClaims,
    signal,
    onProgress: (message) => onStepProgress?.(totalBodySteps, totalBodySteps, message),
  });
  if (site?.siteUrl) {
    contentHtml = sanitizeContentForUpload(
      contentHtml,
      site.siteUrl,
      postsForInternalLinks,
    );
  }
  if (!stitchedArticleHasAnswerH2(contentHtml)) {
    throw new Error(`Creator Studio rewrite is missing required Answer paragraph for ${pageUrl}.`);
  }

  const h2Titles = extractH2TextsFromHtml(contentHtml).filter(
    (t) =>
      !isAnswerHeadingTitle(t) &&
      !isOverviewHeadingTitle(t) &&
      !isFaqHeadingTitle(t) &&
      !(t.toLowerCase().includes("research") && t.toLowerCase().includes("fact")),
  );

  recordOverviewStudioRevision({
    pageUrl,
    stepLabel: "Full Article (Creator Studio)",
    runId: revisionRunId,
    beforeHtml: sourceHtml,
    afterHtml: contentHtml,
  });

  onCommitHtml(contentHtml, h2Titles);
  logger.success(
    `[Auto SEO] Creator Studio full rewrite complete (${h2Titles.length} body H2s, ${contentHtml.length} chars): ${pageUrl}`,
  );

  return { html: contentHtml, h2Titles, trailingFaq, savedClaims };
}
