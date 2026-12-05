import { injectImportedLinksIntoChecklist } from "./blog-import-draft-links";
import { loadApiKey } from "@/lib/api";
import {
  buildPostMarkdownAcfSeoFaqBundle,
  buildPreBlogSeoResearchSkeleton,
  type PrecomputedAcfSeoBundle,
} from "@/lib/content-generation/bulk-post-fields-seo-bundle";
import { generateMetaDescription } from "@/lib/content-generation/content-generator";
import { hasCsvFilledMeta } from "@/lib/bulk/prefilled-bulk-row-contract";
import { buildSitesToPostFromPosting } from "@/lib/bulk/bulk-wordpress-link-prefetch";
import { resolveRedirectCsvFromKeywordResearch } from "@/lib/bulk/bulk-keyword-research-artifacts";
import { buildFocusedArticlePurpose } from "@/lib/content-generation/article-length-policy";
import type { ImportedDraftLink } from "./blog-import-draft-links";
import { injectEntityWikipediaIntoChecklist } from "./entity-wikipedia-prompt";
import {
  injectModifierExternalLinksIntoChecklist,
  injectLlmAuditAuthorityLinksIntoChecklist,
} from "./modifier-external-links";
import type { ModifierExternalLink } from "./modifier-external-links";
import {
  formatChecklistFileContent,
  GLOBAL_FORBIDDEN_WORDS_PROMPT_BLOCK,
  prepareChecklistForPipeline,
} from "@/lib/content-word-blocklist";
import { generateChecklistFromSelections, generateBlueprintFromTemplate } from "../blog-template-builder";
import type { ImageChecklistItem } from "../image-checklist-builder";
import type { KeywordData } from "../keyword-types";
import { BulkFileManager, type BulkGeneratedFile } from "../bulk-file-manager";
import { sanitizeWordPressSlugSegment } from "../pulse-redirect-redirect-csv";
import { bulkPostsToExtraTextLinkRows, emitEntitySapPipelineHarnessDone } from "@/lib/bulk/bulk-harness-progress";
import type { BulkInternalLinkRow } from "@/lib/bulk/bulk-harness-progress";
import type { SeoContentBriefV1 } from "@/lib/overview-seo-content-brief";
import { logger } from "@/lib/logger";
import type { BulkProcessingOptions } from "./bulk-auto-generate-types";
import type { CSVRow } from "./bulk-csv-parser";
import { runBulkRowBlueprintDraftPhase } from "./bulk-row-blueprint-draft-phase";
import { keepBlogPlayLinkTargets, inventoryRowsToWordPressLinkables } from "./bulk-generation-wp-inventory";
import type { LinkTargetsPlan } from "./bulk-generation-wp-inventory";
import { getBulkGenerationWpInventoryIfReady } from "./bulk-generation-inventory-cache-store";
import {
  alignLinkTargetsPlanToBlueprintTitles,
  runContentLinkTargetsHarness,
} from "../overview/overview-content-link-targets-harness-run";
import { buildBulkHarnessOutlineFromAgents, agentHasFaqFeature } from "./bulk-harness-outline";
import { OptimizationFileManager } from "../optimization-file-manager";
import { resolveBulkPrimaryKeyword } from "./bulk-primary-keyword";
import { bulkRowSerpLocationName } from "./bulk-row-research-enrichment";
import type { ExternalLinkPair } from "../content-generation/external-link-placeholders";
import type { LlmAuditAuthorityLinkLike } from "./modifier-external-links";
import { openRouterMaxOutputTokens } from "@/lib/openrouter-stream-token-limits";

export type BulkRowChecklistBlueprintPhaseResult = {
  enrichedRow: CSVRow;
  checklistResult: Awaited<ReturnType<typeof generateChecklistFromSelections>>;
  checklist: string[];
  linkTargetsPlan: LinkTargetsPlan | undefined;
  flowPurposeStr: string;
  outlineTextForImage: string;
  entityForImage: string | undefined;
  useGoogleMaps: boolean;
  useAiImagePath: boolean;
  preBlogSeoSkeleton: ReturnType<typeof buildPreBlogSeoResearchSkeleton>;
  blueprintResult: Awaited<ReturnType<typeof generateBlueprintFromTemplate>> & { h2Outline?: string[] };
  precomputedImageChecklist: ImageChecklistItem[];
  precomputedMetaDescription: string | undefined;
  flowTitleForBlueprint: string;
  flowPurposeResolved: string;
  bulkPrimaryKwResolved: string;
  bulkResolvedPostTitle: string;
  /** Pre-started in parallel with blueprint and link targets so FAQ and meta never wait until the end. */
  prestartedFaqBundlePromise?: Promise<PrecomputedAcfSeoBundle | null>;
  prestartedMetaDescriptionPromise?: Promise<string>;
};

export async function runBulkRowChecklistAndBlueprintPhase(input: {
  rowIndex: number;
  row: CSVRow;
  enrichedRow: CSVRow;
  keywordData: KeywordData;
  options: BulkProcessingOptions;
  fileManager: BulkFileManager;
  timestamp: number;
  generatedFiles: BulkGeneratedFile[];
  connectedSite?: { name: string; siteUrl: string; id?: string };
  postsForInternalLinks: Array<{ id: number; slug: string; title: string; excerpt: string; link: string; date_gmt: string }>;
  paaRawResponse: unknown;
  selectedKeywords: string[];
  selectedH2Sections: string[];
  selectedPeopleAlsoAsk: string[];
  selectedResearchLinks: string[];
  importedDraftLinks: ImportedDraftLink[];
  modifierExternalLinks: ModifierExternalLink[];
  importedH2Outline: string[];
  rowExplicitExternalPairs: ExternalLinkPair[];
  prefilledRowContract: string;
  pipelineResearchModel: string;
  pipelineBlogModel: string;
  pipelineSiteId: string | undefined;
  entityForLocalTemplate: string | undefined;
  entityWikiUrl: string | undefined;
  entityWikiTitle: string | undefined;
  llmAuditSummaryPrompt: string;
  dfsArticleAuditBlock: string;
  firstPartyAuthorityBlock: string;
  llmAuditAuthorityLinks: LlmAuditAuthorityLinkLike[];
  serpLlmBriefJson: string;
  serpLlmBrief: SeoContentBriefV1;
  serpStoredFile: string | null;
  llmOkCount: number;
  destinationPageUrl: string;
  serpSite: import("@/components/integrations/types").WordPressSite | undefined;
  semrushKeywordsContext?: string;
  semrushScatterContext?: string;
}): Promise<BulkRowChecklistBlueprintPhaseResult> {
  let { enrichedRow } = input;
  const {
    rowIndex,
    row,
    keywordData,
    options,
    fileManager,
    timestamp,
    generatedFiles,
    connectedSite,
    postsForInternalLinks,
    paaRawResponse,
    selectedKeywords,
    selectedH2Sections,
    selectedPeopleAlsoAsk,
    selectedResearchLinks,
    importedDraftLinks,
    modifierExternalLinks,
    importedH2Outline,
    rowExplicitExternalPairs,
    prefilledRowContract,
    pipelineResearchModel,
    pipelineBlogModel,
    pipelineSiteId,
    entityForLocalTemplate,
    entityWikiUrl,
    entityWikiTitle,
    llmAuditSummaryPrompt,
    dfsArticleAuditBlock,
    firstPartyAuthorityBlock,
    llmAuditAuthorityLinks,
    serpLlmBriefJson,
    serpLlmBrief,
    serpStoredFile,
    llmOkCount,
    destinationPageUrl,
    serpSite,
    semrushKeywordsContext,
    semrushScatterContext,
  } = input;

    // Generate checklist (after SERP + LLM brief)
    options.onProgress?.(rowIndex, 0, 'Generating checklist...');
    const prosePrimaryKeyword = resolveBulkPrimaryKeyword(row, enrichedRow, keywordData, enrichedRow.title);

    const modifierText = (enrichedRow.prompt_modifier || enrichedRow.modifier || "").trim();
    const pwPromptMatch = modifierText.match(/Target PromptWatch prompt:\s*"([^"]+)"(?:\s*\(([^)]+)\))?/i);
    const pwTargetPrompt = pwPromptMatch?.[1]?.trim() || "";
    const pwMetricsSummary = pwPromptMatch?.[2]?.trim() || "";
    const promptWatchBlock = pwTargetPrompt
      ? [
          "--- PROMPTWATCH PROMPT-FIRST & SENTIMENT STRATEGY ---",
          `Primary AI-search prompt this article must win: "${pwTargetPrompt}"`,
          ...(pwMetricsSummary ? [`PromptWatch baseline metrics: ${pwMetricsSummary}`] : []),
          "Rules (sentiment score improvement + prompt authority):",
          "- Treat this PromptWatch prompt as the article's north star — ahead of generic SEO keyword variations.",
          "- The opening Answer paragraph must directly, clearly, and objectively answer this exact prompt in plain human English.",
          "- Build H2 headings around the real buyer questions, objections, cost/performance tradeoffs, and verification criteria behind this prompt.",
          "- Lift PromptWatch sentiment score with verifiable, balanced authority: transparent cost/quality drivers, honest when-not-to-buy tradeoffs, clear service/warranty/process expectations, and concrete first-party expertise. Never use hollow sales hype or self-praise (AI models score objective helpfulness highest).",
          "- Name this target prompt in the first checklist item.",
        ].join("\n")
      : "";

    const checklistResult = await generateChecklistFromSelections(
      selectedKeywords,
      selectedH2Sections,
      enrichedRow.title,
      keywordData,
      {
        apiKey: options.openRouterApiKey,
        model: pipelineResearchModel,
        temperature: options.temperature || 1.0,
        maxTokens: openRouterMaxOutputTokens(),
        topP: options.topP || 0.9,
        userPrompt: enrichedRow.prompt_modifier || enrichedRow.modifier, // Use prompt_modifier if available, fallback to modifier
        entity: entityForLocalTemplate,
        serpData: paaRawResponse,
        selectedPeopleAlsoAsk,
        selectedResearchLinks,
        connectedSite,
        wordPressPosts: postsForInternalLinks,
        runExternalResearch: rowExplicitExternalPairs.length > 0,
        locationName: bulkRowSerpLocationName(enrichedRow),
        languageCode: "en",
        importedDraftLinks: importedDraftLinks.length ? importedDraftLinks : undefined,
        modifierExternalLinks: modifierExternalLinks.length ? modifierExternalLinks : undefined,
        userExternalLinks: rowExplicitExternalPairs.length ? rowExplicitExternalPairs : undefined,
        wikipediaUrl: entityWikiUrl,
        wikipediaTitle: entityWikiTitle,
        prefilledRowContract: prefilledRowContract || undefined,
        llmAuditSummary: llmAuditSummaryPrompt || undefined,
        dfsArticleAuditBlock: dfsArticleAuditBlock || undefined,
        firstPartyAuthorityBlock: firstPartyAuthorityBlock || undefined,
        siteId: serpSite?.id ?? connectedSite?.id,
        primaryKeyword: prosePrimaryKeyword,
        currentPageUrl: destinationPageUrl || undefined,
        ...(llmAuditAuthorityLinks.length ? { llmAuditAuthorityLinks } : {}),
        ...(promptWatchBlock ? { promptWatchBlock } : {}),
        ...(importedH2Outline.length ? { importedH2Outline } : {}),
        ...(!entityForLocalTemplate ? { serpResearchBriefJson: serpLlmBriefJson } : {}),
        ...(options.forbiddenLiveH2s?.length ? { forbiddenLiveH2s: options.forbiddenLiveH2s } : {}),
      }
    );
    let checklist = injectImportedLinksIntoChecklist(checklistResult.items, importedDraftLinks);
    checklist = injectModifierExternalLinksIntoChecklist(checklist, modifierExternalLinks);
    checklist = injectLlmAuditAuthorityLinksIntoChecklist(checklist, llmAuditAuthorityLinks);
    if (entityForLocalTemplate && entityWikiUrl) {
      checklist = injectEntityWikipediaIntoChecklist(checklist, {
        entity: entityForLocalTemplate,
        wikipediaUrl: entityWikiUrl,
        wikipediaTitle: entityWikiTitle,
      });
    }
    const pipelineChecklistOpts = {
      sapEntity: entityForLocalTemplate || undefined,
    };
    const pipelineChecklist = prepareChecklistForPipeline(checklist, pipelineChecklistOpts);

    if (pipelineChecklist.length === 0) {
      throw new Error('Failed to generate checklist');
    }

    const checklistFileName = BulkFileManager.generateFileName(enrichedRow, 'blog_checklist', timestamp);
    const checklistFileId = BulkFileManager.createFileId(rowIndex, 'blog-checklist', timestamp);
    const checklistFile: BulkGeneratedFile = {
      id: checklistFileId,
      rowIndex,
      fileName: checklistFileName,
      content: JSON.stringify(
        {
          forbiddenWordsPolicy: GLOBAL_FORBIDDEN_WORDS_PROMPT_BLOCK,
          generatedAt: new Date().toISOString(),
          title: enrichedRow.title,
          serpStoredFile,
          llmAuditPlatformCount: llmOkCount,
          lines: pipelineChecklist,
          downloadText: formatChecklistFileContent(checklist),
        },
        null,
        2
      ),
      mimeType: 'application/json',
      status: 'completed',
      timestamp,
      rowData: row,
    };
    checklist = pipelineChecklist;
    fileManager.addFile(checklistFile);
    generatedFiles.push(checklistFile);
    emitEntitySapPipelineHarnessDone(options, rowIndex, enrichedRow, "Checklist");
    options.onProgress?.(rowIndex, 0, 'Blog checklist ready');

    const linkSiteId = serpSite?.id ?? connectedSite?.id;
    const linkApiKey = options.openRouterApiKey || loadApiKey();
    const normSelfLinkKey = (u: string) => u.trim().toLowerCase().replace(/\/+$/, "");
    const selfUrlKey = destinationPageUrl ? normSelfLinkKey(destinationPageUrl) : "";
    const mergedLinkMap = new Map<string, BulkInternalLinkRow>();
    if (linkSiteId) {
      const invRows = getBulkGenerationWpInventoryIfReady(linkSiteId);
      if (invRows?.length) {
        for (const item of keepBlogPlayLinkTargets(inventoryRowsToWordPressLinkables(invRows))) {
          const key = normSelfLinkKey(item.link || "");
          if (!key || (selfUrlKey && key === selfUrlKey)) continue;
          if (!mergedLinkMap.has(key)) mergedLinkMap.set(key, item);
        }
      }
    }
    for (const item of postsForInternalLinks) {
      const key = normSelfLinkKey(item.link || "");
      if (!key || (selfUrlKey && key === selfUrlKey)) continue;
      if (!mergedLinkMap.has(key)) mergedLinkMap.set(key, item);
    }
    const linkPoolSource: BulkInternalLinkRow[] = Array.from(mergedLinkMap.values());
    const bodyTitlesForLinkPlan = checklistResult.h2Outline?.length
      ? checklistResult.h2Outline
      : selectedH2Sections;

    const runLinkTargetsTask = async (): Promise<LinkTargetsPlan | undefined> => {
      if (
        !linkSiteId ||
        !linkApiKey?.trim() ||
        linkPoolSource.length === 0 ||
        bodyTitlesForLinkPlan.length === 0
      ) {
        return undefined;
      }
      options.onProgress?.(rowIndex, 0, "Planning internal link targets...");
      try {
        const linkOptFileManager = new OptimizationFileManager();
        const linkFileSlug =
          sanitizeWordPressSlugSegment(enrichedRow.target_slug ?? "") ||
          sanitizeWordPressSlugSegment(keywordData.keyword) ||
          "article";
        const plan = await runContentLinkTargetsHarness({
          apiKey: linkApiKey,
          siteId: linkSiteId,
          primaryKeyword: prosePrimaryKeyword,
          bodySectionTitles: bodyTitlesForLinkPlan,
          linkPool: bulkPostsToExtraTextLinkRows(linkPoolSource),
          fileManager: linkOptFileManager,
          fileSlug: linkFileSlug,
        });
        const linkTargetsOptFile = linkOptFileManager
          .getFiles()
          .find((file) => file.name.toLowerCase().startsWith("link-targets-"));
        if (linkTargetsOptFile) {
          const linkTargetsFile: BulkGeneratedFile = {
            id: BulkFileManager.createFileId(rowIndex, "link-targets", timestamp),
            rowIndex,
            fileName: linkTargetsOptFile.name,
            content: linkTargetsOptFile.content,
            mimeType: linkTargetsOptFile.mimeType,
            status: "completed",
            timestamp,
            rowData: enrichedRow,
          };
          fileManager.addFile(linkTargetsFile);
          generatedFiles.push(linkTargetsFile);
          emitEntitySapPipelineHarnessDone(
            options,
            rowIndex,
            enrichedRow,
            "Link targets",
            checklistResult.h2Outline ?? [],
          );
        }
        return plan;
      } catch (e) {
        logger.warn("[Bulk Auto-Generate] Internal link target planning failed (non-fatal):", e);
        return undefined;
      }
    };

    // Start FAQ + SEO meta right now in parallel with blueprint drafting and link targets
    // so FAQ never waits until the end of the article.
    const earlySiteBundleList = buildSitesToPostFromPosting(
      options.wordPressPosting,
      enrichedRow.entity,
    );
    const earlyPrimarySite = earlySiteBundleList[0]?.site;
    const earlyOpenRouterKey = options.openRouterApiKey || loadApiKey();
    const earlyPrimaryKw = prosePrimaryKeyword || keywordData.keyword;
    const earlyTitle = (enrichedRow.title || row.title || earlyPrimaryKw).trim();
    const earlyOutlineText = `Blog checklist outline:\n${pipelineChecklist.join("\n")}`;
    const earlyFlowPurpose =
      options.flowPurpose || buildFocusedArticlePurpose(earlyPrimaryKw);
    const earlyCsvMeta = hasCsvFilledMeta(enrichedRow)
      ? enrichedRow.meta_description!.trim()
      : "";

    const prestartedMetaDescriptionPromise: Promise<string> = earlyCsvMeta
      ? Promise.resolve(earlyCsvMeta)
      : generateMetaDescription(
          `Blog post title: "${earlyTitle}". Primary keyword: "${earlyPrimaryKw}".`,
          earlyPrimaryKw,
          earlyOpenRouterKey,
          serpSite?.id ?? connectedSite?.id,
          earlyTitle,
          false,
        ).catch(() => "");

    const earlyFaqBodyContext = [earlyOutlineText, earlyFlowPurpose, earlyTitle]
      .filter(Boolean)
      .join("\n\n");
    const earlyPlaceholderUrl = earlyPrimarySite
      ? `${String(earlyPrimarySite.siteUrl).replace(/\/$/, "")}/`
      : "";
    const prestartedFaqBundlePromise: Promise<PrecomputedAcfSeoBundle | null> =
      options.wordPressPosting?.enabled &&
      earlyPrimarySite &&
      earlyFaqBodyContext.trim() &&
      earlyPlaceholderUrl
        ? (() => {
            const earlyRankMeta = resolveRedirectCsvFromKeywordResearch(keywordData);
            const earlySkeleton = buildPreBlogSeoResearchSkeleton({
              keywordData: { ...keywordData, keyword: earlyPrimaryKw || keywordData.keyword },
              enrichedRow,
              semrushKeywordsContext,
              semrushScatterContext,
              flowTitle: earlyTitle,
            });
            return buildPostMarkdownAcfSeoFaqBundle({
              preBlogSkeleton: earlySkeleton,
              markdownContent: earlyFaqBodyContext,
              enrichedRow,
              keywordData,
              blueprintTitle: earlyTitle,
              excerpt: earlyCsvMeta || earlyRankMeta.metaDescription || "",
              site: earlyPrimarySite,
              postTitle: earlyTitle,
              primaryKw: earlyPrimaryKw,
              rankMeta: earlyRankMeta,
              openRouterApiKey: earlyOpenRouterKey,
              placeholderPostUrl: earlyPlaceholderUrl,
              forceRegenerateFaq: Boolean(options.updateTargetPostId),
              onProgress: (msg) => options.onProgress?.(rowIndex, 0, msg),
            }).catch((e: unknown) => {
              logger.warn("[Bulk] Prestarted parallel ACF/FAQ bundle failed:", e);
              return null;
            });
          })()
        : Promise.resolve(null);

    const [resolvedLinkTargetsPlan, blueprintDraft] = await Promise.all([
      runLinkTargetsTask(),
      runBulkRowBlueprintDraftPhase({
        rowIndex,
        row,
        enrichedRow,
        keywordData,
        options,
        fileManager,
        timestamp,
        generatedFiles,
        connectedSite,
        checklistResult,
        pipelineChecklist,
        importedDraftLinks,
        modifierExternalLinks,
        rowExplicitExternalPairs,
        prefilledRowContract,
        pipelineResearchModel,
        pipelineBlogModel,
        pipelineSiteId,
        entityForLocalTemplate,
        entityWikiUrl,
        entityWikiTitle,
        llmAuditSummaryPrompt,
        dfsArticleAuditBlock,
        firstPartyAuthorityBlock,
        llmAuditAuthorityLinks,
        serpLlmBrief,
        promptWatchBlock: promptWatchBlock || undefined,
        semrushKeywordsContext,
        semrushScatterContext,
      }),
    ]);
    const blueprintBodyTitles = buildBulkHarnessOutlineFromAgents(
      blueprintDraft.blueprintResult.agents ?? [],
    )
      .filter((o) => !o.isFaq && !agentHasFaqFeature(o.agent))
      .map((o) => o.displayTitle.trim())
      .filter((title) => {
        const key = title.toLowerCase();
        return key && key !== "overview" && key !== "answer" && key !== "faq";
      });
    const linkTargetsPlan =
      resolvedLinkTargetsPlan && blueprintBodyTitles.length > 0
        ? alignLinkTargetsPlanToBlueprintTitles(
            resolvedLinkTargetsPlan,
            bodyTitlesForLinkPlan,
            blueprintBodyTitles,
          )
        : resolvedLinkTargetsPlan;
    enrichedRow = blueprintDraft.enrichedRow;

  return {
    enrichedRow,
    checklistResult,
    checklist,
    linkTargetsPlan,
    ...blueprintDraft,
    prestartedFaqBundlePromise,
    prestartedMetaDescriptionPromise,
  };
}
