import { logger } from "@/lib/logger";
import { loadApiKey } from "@/lib/api";
import { OptimizationFileManager } from "@/lib/optimization-file-manager";
import { BulkFileManager } from "@/lib/bulk-file-manager";
import { type WordPressSite } from "@/components/integrations/types";
import {
  updateOptimizationProgress,
  bindRunProgressReporter,
} from "./optimization-helpers";
import {
  buildOptimizeSelectionsFromStoredBrief,
  mergeStoredSeoResearchBriefIntoContext,
  type PageGscResultLike,
} from "@/lib/content-optimization/seo-research-brief-for-optimize";
import {
  ensureSeoResearchBriefForOptimize,
  resolveOptimizeFocusKeyword,
} from "@/lib/content-optimization/ensure-seo-research-brief-for-optimize";
import { getMuteOptimizationToasts } from "./optimization-toast-mute";
import type {
  PendingOptimization,
  ResolvedTargetLike,
  WpExistingPostLike,
} from "./use-optimization-state";
import { markContentPrepHarnessSection } from "@/lib/overview/overview-content-prep-harness-run";
import type { ContentPrepHarnessSetters } from "@/lib/overview/overview-content-prep-harness-run";
import {
  buildContentOptimizePipelineTitles,
  contentOptimizeHarnessSectionIndex,
  flushUrlGeneratedFilesToBulkState,
} from "@/lib/overview/overview-content-optimize-pipeline";
import type { AIDrivenACFContext } from "@/lib/content-generation/ai-driven-post-fields-reader";
import { extractH2Titles } from "@/lib/content-optimization/optimize-output-verification";
import { mergeOptimizerInstructions } from "@/lib/prompt-builders/system-user";
import { isAgentRunBatchKey } from "@/lib/agent-runs/agent-run-batch-key";
import { generateBlueprintAndContent } from "@/lib/bulk/bulk-row-pipeline";
import type { CSVRow } from "@/lib/bulk/bulk-csv-parser";
import {
  overviewDateModifierTodayIso,
  restCollectionEndpointForSubtype,
} from "@/lib/overview/overview-bulk-seo-payload";
import { generateExtraTextForPage } from "@/lib/content-generation/page-extra-content-generator";
import { updateOverviewSeoItem } from "@/lib/wordpress-api/meta";
import {
  loadContinueOptimizationWordPressPosts,
  saveContinueOptimizationKeywordResearch,
} from "./continue-optimization-try-body-prep";
import { completeContinueOptimizationAfterUpload } from "./continue-optimization-try-body-finalize";

export interface ContinueOptimizationTryBodyInput {
  siteId: string;
  site: WordPressSite;
  url: string;
  updateMode: "update" | "draft";
  gscResult: unknown;
  existingPost: WpExistingPostLike | null;
  resolved: ResolvedTargetLike | null;
  existingTitle: string;
  existingContent: string;
  existingExcerpt: string;
  selectedKeyword: { query: string; clicks: number; impressions: number; ctr: number; position: number };
  clusterKeywords?: string[];
  secondaryKeywords?: string[];
  optimizationOptions: Record<string, unknown>;
  inContentImageRequest?: unknown;
  acfFields: Record<string, unknown>;
  acfContext: unknown;
  pending: PendingOptimization;
  pendingCleanedTitle: string | undefined;
  primaryKeyword: string;
  finalOptimizationOptions: Record<string, unknown>;
  extractedEntity: string | "N/A";
  finalTitle: string;
  optimizationStartTime: number;
  fileManager: OptimizationFileManager;
  optimizationFileManagers: Record<string, OptimizationFileManager>;
  setOptimizationFileManagers: (prev: unknown) => unknown;
  setOptimizationProgress: (prev: unknown) => unknown;
  setPendingOptimization: (prev: unknown) => unknown;
  setBulkOptimizationState: (prev: unknown) => unknown;
}

function slugFromUrlPath(url: string): string {
  try {
    const segs = new URL(url).pathname.split("/").filter(Boolean);
    return segs[segs.length - 1] ?? "";
  } catch {
    return "";
  }
}

export async function runContinueOptimizationTryBody(input: ContinueOptimizationTryBodyInput): Promise<void> {
  const {
    siteId,
    url,
    pending,
    setOptimizationProgress,
    setBulkOptimizationState,
  } = input;

  const openRouterApiKey = loadApiKey();
  if (!openRouterApiKey?.trim()) {
    throw new Error("OpenRouter API key not found. Please set it in settings.");
  }

  const report = bindRunProgressReporter(setOptimizationProgress, siteId);
  const batchKey = String((pending as { batchKey?: string }).batchKey ?? "").trim();
  const contentPrepHarnessSetters: ContentPrepHarnessSetters | null = batchKey
    ? {
        siteId,
        batchKey,
        setBulkOptimizationState,
        setOptimizationProgress,
      }
    : null;

  const flushGeneratedFiles = () => {
    if (!batchKey) return;
    flushUrlGeneratedFilesToBulkState({
      batchKey,
      url,
      fileManager: input.fileManager,
      setBulkOptimizationState,
    });
  };

  try {
    await runContinueOptimizationTryBodyInner({
      ...input,
      report,
      contentPrepHarnessSetters,
      openRouterApiKey,
      flushGeneratedFiles,
    });
  } catch (err) {
    if (contentPrepHarnessSetters) {
      const errIndex = contentOptimizeHarnessSectionIndex("Blueprint");
      markContentPrepHarnessSection(url, errIndex, "done", contentPrepHarnessSetters);
    }
    throw err;
  }
}

async function runContinueOptimizationTryBodyInner(
  input: ContinueOptimizationTryBodyInput & {
    report: ReturnType<typeof bindRunProgressReporter>;
    contentPrepHarnessSetters: ContentPrepHarnessSetters | null;
    openRouterApiKey: string;
    flushGeneratedFiles: () => void;
  },
): Promise<void> {
  const {
    siteId,
    site,
    url,
    updateMode,
    gscResult,
    existingPost,
    resolved,
    existingTitle,
    existingContent,
    selectedKeyword,
    clusterKeywords,
    secondaryKeywords,
    acfFields,
    acfContext,
    pending,
    primaryKeyword,
    finalOptimizationOptions,
    optimizationStartTime,
    fileManager,
    optimizationFileManagers,
    setOptimizationFileManagers,
    setOptimizationProgress,
    setPendingOptimization,
    finalTitle,
    extractedEntity,
    openRouterApiKey,
    contentPrepHarnessSetters,
    flushGeneratedFiles,
  } = input;
  const batchKey = String((pending as { batchKey?: string }).batchKey ?? "").trim();

  if (contentPrepHarnessSetters) {
    markContentPrepHarnessSection(
      url,
      contentOptimizeHarnessSectionIndex("Selected keyword"),
      "done",
      contentPrepHarnessSetters,
    );
    flushGeneratedFiles();
  }

  const mergedContext = mergeStoredSeoResearchBriefIntoContext(
    acfFields as Record<string, unknown>,
    acfContext as AIDrivenACFContext | undefined,
    String((acfContext as { seoResearch?: string } | undefined)?.seoResearch ?? "").trim() || undefined,
  );

  const focusKeyword = resolveOptimizeFocusKeyword({
    url,
    acfFields: acfFields as Record<string, unknown>,
    acfContext: mergedContext,
    selectedKeywordQuery: selectedKeyword.query,
    pendingPrimaryKeyword: primaryKeyword,
  });

  const gscQueries = ((gscResult as PageGscResultLike)?.queries ?? [])
    .map((q) => q.query?.trim())
    .filter(Boolean) as string[];

  const forceNewResearch =
    (finalOptimizationOptions as { forceNewResearch?: boolean } | undefined)?.forceNewResearch === true;

  const ensured = await ensureSeoResearchBriefForOptimize({
    url,
    site,
    acfFields: acfFields as Record<string, unknown>,
    acfContext: mergedContext,
    storedBrief: String(mergedContext?.seoResearch ?? "").trim() || undefined,
    focusKeyword,
    gscQueries,
    muteToasts: getMuteOptimizationToasts(),
    forceNewResearch,
    onProgress: (message) =>
      updateOptimizationProgress(setOptimizationProgress, siteId, "plan", 0.05, message),
  });

  const workingAcfFields = ensured.acfFields;
  const operatorInstructions = String(
    (finalOptimizationOptions as { optionalPrompt?: string } | undefined)?.optionalPrompt ?? "",
  ).trim();
  const workingAcfContext = {
    ...ensured.acfContext,
    promptModifier: mergeOptimizerInstructions(
      operatorInstructions,
      ensured.acfContext?.promptModifier,
    ),
  };
  const seoResearchRaw = ensured.seoResearchRaw;

  if (pending.acfFields && typeof pending.acfFields === "object") {
    Object.assign(pending.acfFields as Record<string, unknown>, workingAcfFields);
  }
  pending.acfContext = workingAcfContext;

  const resolvedPrimaryKeyword =
    resolveOptimizeFocusKeyword({
      url,
      acfFields: workingAcfFields,
      acfContext: workingAcfContext,
      selectedKeywordQuery: selectedKeyword.query,
      pendingPrimaryKeyword: primaryKeyword,
    }) || primaryKeyword;

  const {
    keywordData,
    aiAnalysis,
    relatedKeywords,
    selectedKeywords: finalKwList,
    selectedH2Sections: finalH2,
    selectedPeopleAlsoAsk: finalPaa,
    selectedResearchLinks: finalLinks,
    paaRawResponse,
  } = buildOptimizeSelectionsFromStoredBrief({
    primaryKeyword: resolvedPrimaryKeyword,
    selectedKeyword,
    gscResult: gscResult as PageGscResultLike,
    seoResearchBrief: seoResearchRaw,
    clusterKeywords,
    secondaryKeywords,
    sapEntity: extractedEntity !== "N/A" ? extractedEntity : undefined,
  });

  saveContinueOptimizationKeywordResearch({
    fileManager,
    primaryKeyword,
    selectedKeyword,
    keywordData,
    aiAnalysis,
    relatedKeywords,
    finalKwList,
    finalH2,
    finalPaa,
    finalLinks,
    url,
    contentPrepHarnessSetters,
    flushGeneratedFiles,
    siteId,
    setOptimizationFileManagers,
  });

  const { wordPressPosts, wordPressPagesForOfferTable } =
    await loadContinueOptimizationWordPressPosts({
      site,
      pending,
      setOptimizationProgress,
      siteId,
    });

  const targetPostId =
    (typeof existingPost?.id === "number" && existingPost.id > 0 ? existingPost.id : undefined) ??
    (typeof resolved?.id === "number" && resolved.id > 0 ? resolved.id : undefined);
  const restEndpoint =
    existingPost?.postTypeEndpoint?.trim() ||
    resolved?.endpoint?.trim() ||
    restCollectionEndpointForSubtype(resolved?.subtype || existingPost?.postType || "post");
  const wpPostType =
    restEndpoint === "posts" ? "post" : restEndpoint === "pages" ? "page" : restEndpoint;

  // Narrow page-field-only path: generate seo_extra_text and save via updateOverviewSeoItem.
  const isExtraTextOnly =
    (finalOptimizationOptions as { seoExtraTextFieldOnly?: boolean } | undefined)
      ?.seoExtraTextFieldOnly === true;
  if (isExtraTextOnly) {
    if (!targetPostId) {
      throw new Error(`Missing WordPress post ID for seo_extra_text update on ${url}`);
    }
    updateOptimizationProgress(setOptimizationProgress, siteId, "write", 0.3, "Generating extra text…");
    const extraText = await generateExtraTextForPage({
      existingContent: String(existingContent ?? ""),
      primaryKeyword: resolvedPrimaryKeyword,
      secondaryKeywords: clusterKeywords || [],
      pageUrl: url,
      pageTitle: finalTitle || existingTitle,
      wordPressRAGContext: String(existingContent ?? "").replace(/<[^>]*>/g, " ").trim().slice(0, 4500),
      wordPressPosts,
      site,
      apiKey: openRouterApiKey,
      siteId,
    });
    if (!extraText?.trim()) {
      throw new Error(`Extra text generation returned empty content for ${url}`);
    }
    const pulseRes = await updateOverviewSeoItem(
      site.siteUrl,
      site.username,
      site.appPassword,
      {
        postId: targetPostId,
        postType: wpPostType,
        postTypeEndpoint: restEndpoint,
        acf: {
          seo_extra_text: extraText,
          date_modifier: overviewDateModifierTodayIso(),
          ...(seoResearchRaw ? { seo_research: seoResearchRaw } : {}),
        },
      },
    );
    if (!pulseRes.ok) {
      throw new Error(pulseRes.error || `Failed to save seo_extra_text for post ${targetPostId}`);
    }
    fileManager.addFile(
      `seo-extra-text-${targetPostId}.html`,
      extraText,
      "text/html",
    );
    const pipelineTitles = buildContentOptimizePipelineTitles([]);
    const { fileCount, timeString } = await completeContinueOptimizationAfterUpload({
      contentPrepHarnessSetters,
      url,
      contentHtmlIndex: pipelineTitles.indexOf("Post content"),
      contentMdIndex: pipelineTitles.indexOf("Content Markdown"),
      implReportIndex: pipelineTitles.indexOf("Implementation report"),
      wpUploadIndex: pipelineTitles.indexOf("WordPress upload"),
      pipelineTitlesForContent: pipelineTitles,
      flushGeneratedFiles,
      changes: { seoExtraTextUpdated: true, postId: targetPostId },
      setPendingOptimization,
      siteId,
      setOptimizationFileManagers,
      optimizationFileManagers,
      fileManager,
      optimizationStartTime,
    });
    if (!isAgentRunBatchKey(batchKey)) {
      updateOptimizationProgress(
        setOptimizationProgress,
        siteId,
        "done",
        1,
        `Optimization complete in ${timeString}. ${fileCount} files generated.`,
      );
    }
    return;
  }

  // ONE TRUE PATH: every Content Optimizer blog/SAP run executes Creator Studio's generateBlueprintAndContent.
  if (updateMode === "update" && !targetPostId) {
    throw new Error(
      `Could not resolve existing WordPress post ID for ${url}. Refusing to create a duplicate post.`,
    );
  }

  const preservedSlug = slugFromUrlPath(url);
  const forbiddenLiveH2s = existingContent?.trim() ? extractH2Titles(existingContent) : undefined;
  const isEntityRun = extractedEntity !== "N/A";
  const csvRow: CSVRow = {
    keyword: resolvedPrimaryKeyword,
    title: finalTitle || existingTitle || resolvedPrimaryKeyword,
    featuredImage:
      (finalOptimizationOptions as { optimizeFeaturedImage?: boolean })?.optimizeFeaturedImage === true
        ? "y"
        : "n",
    sitemap_type: isEntityRun ? "entity" : "post",
    ...(isEntityRun ? { entity: extractedEntity } : {}),
    destination_url: url,
    target_slug: preservedSlug,
    keyword_focus: resolvedPrimaryKeyword,
    date_modifier: overviewDateModifierTodayIso(),
    ...(seoResearchRaw ? { seo_research: seoResearchRaw } : {}),
    ...(workingAcfContext?.promptModifier ? { prompt_modifier: workingAcfContext.promptModifier } : {}),
  };

  const bulkFileManager = new BulkFileManager();
  let publishedSummary: Record<string, unknown> | null = null;

  updateOptimizationProgress(setOptimizationProgress, siteId, "write", 0.1, "Running Creator Studio pipeline…");
  await generateBlueprintAndContent(
    0,
    csvRow,
    keywordData,
    aiAnalysis,
    [keywordData],
    paaRawResponse,
    {
      apiKey: openRouterApiKey,
      openRouterApiKey,
      updateTargetPostId: updateMode === "update" ? targetPostId : undefined,
      optimizePreserveSlug: preservedSlug,
      forbiddenLiveH2s,
      optionalPrompt: operatorInstructions || undefined,
      useEntitySitemapTemplate: isEntityRun,
      wordPressPagesForOfferTable: wordPressPagesForOfferTable.length
        ? wordPressPagesForOfferTable
        : undefined,
      wordPressPosting: {
        enabled: true,
        site,
        sitemapType: isEntityRun ? "entity" : "post",
        frequency: "immediately",
        startDate: new Date(),
        startTime: "00:00",
        totalRows: 1,
        draftOnly: updateMode === "draft",
        wordpressRestEndpoint: restEndpoint,
      },
      onProgress: (_rowIdx, _total, status) => {
        updateOptimizationProgress(setOptimizationProgress, siteId, "write", 0.5, status);
      },
      onRowPublished: (published) => {
        publishedSummary = {
          postId: published.postId,
          link: published.link,
          title: published.title,
          excerpt: published.excerpt,
          acfUpdated: published.acfUpdated,
        };
      },
    },
    bulkFileManager,
    [],
    "",
    { name: site.name, siteUrl: site.siteUrl },
    wordPressPosts,
  );

  for (const generated of bulkFileManager.getAllFiles()) {
    fileManager.addFile(generated.fileName, generated.content, generated.mimeType);
  }
  setOptimizationFileManagers((prev: Record<string, OptimizationFileManager>) => ({
    ...prev,
    [siteId]: fileManager,
  }));

  if (!publishedSummary) {
    logger.error(`[Continue optimization] Creator Studio did not publish ${url}`);
    throw new Error(`WordPress publish did not complete for ${url}`);
  }

  const pipelineTitles = buildContentOptimizePipelineTitles([]);
  const { fileCount, timeString } = await completeContinueOptimizationAfterUpload({
    contentPrepHarnessSetters,
    url,
    contentHtmlIndex: pipelineTitles.indexOf("Post content"),
    contentMdIndex: pipelineTitles.indexOf("Content Markdown"),
    implReportIndex: pipelineTitles.indexOf("Implementation report"),
    wpUploadIndex: pipelineTitles.indexOf("WordPress upload"),
    pipelineTitlesForContent: pipelineTitles,
    flushGeneratedFiles,
    changes: publishedSummary,
    setPendingOptimization,
    siteId,
    setOptimizationFileManagers,
    optimizationFileManagers,
    fileManager,
    optimizationStartTime,
  });

  if (!isAgentRunBatchKey(batchKey)) {
    updateOptimizationProgress(
      setOptimizationProgress,
      siteId,
      "done",
      1,
      `Optimization complete in ${timeString}. ${fileCount} files generated.`,
    );
  }
}
