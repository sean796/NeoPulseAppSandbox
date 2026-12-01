import {
  buildPostMarkdownAcfSeoFaqBundle,
  resolveFaqEntriesForVisibleTable,
} from "@/lib/content-generation/bulk-post-fields-seo-bundle";
import type { PrecomputedAcfSeoBundle } from "@/lib/content-generation/bulk-post-fields-seo-bundle";
import {
  appendFaqSectionToPostHtml,
  ensureOpenAccordionFaqDetails,
  upgradeLegacyFloFaqTableHtml,
} from "@/lib/overview/overview-blog-faq-append";
import { generateMarkdownContentHarnessed, addEntityLinksToContent } from "./bulk-content-generator";
import type { HarnessPromptEnv } from "./bulk-content-generator";
import {
  applyProductFactCheckResearchAndHtmlAudit,
  prepareHarnessContentForUpload,
} from "@/lib/content-generation/harness-upload-prep";
import { collectMaterialClaimsFromArticleHtml } from "@/lib/content-generation/product-fact-checker";
import { sanitizeContentForUpload } from "@/lib/content-generation/content-sanitizer";
import { generateMetaDescription } from "@/lib/content-generation/content-generator";
import { hasCsvFilledMeta } from "@/lib/bulk/prefilled-bulk-row-contract";
import type { KeywordData } from "../keyword-types";
import { BulkFileManager, type BulkGeneratedFile } from "../bulk-file-manager";
import { emitEntitySapPipelineHarnessDone } from "@/lib/bulk/bulk-harness-progress";
import { loadApiKey } from "../api";
import type { BulkProcessingOptions } from "./bulk-auto-generate-types";
import type { CSVRow } from "./bulk-csv-parser";
import { buildSitesToPostFromPosting } from "@/lib/bulk/bulk-wordpress-link-prefetch";
import { resolveRedirectCsvFromKeywordResearch } from "@/lib/bulk/bulk-keyword-research-artifacts";
import { runBulkRowFeaturedImageTask } from "@/lib/bulk/bulk-row-content-image-phase";
import { logger } from "@/lib/logger";
import type { ExternalLinkPair } from "../content-generation/external-link-placeholders";
import type { LlmAuditAuthorityLinkLike } from "./modifier-external-links";
import type { IntelligentKeywordResearchMergeResult } from "./intelligent-keyword-research-merge";
import type { SemrushBulkEnrichmentResult } from "../wordpress-api/semrush";
import type { BulkRowChecklistBlueprintPhaseResult } from "./bulk-row-checklist-blueprint-phase";

export type BulkRowContentMediaPhaseResult = {
  markdownContent: string;
  precomputedAcfSeoBundle: PrecomputedAcfSeoBundle | null;
  /** CSV meta or one AI meta call after the blueprint (parallel with FAQ / image). */
  precomputedMetaDescription: string;
};

export async function runBulkRowContentAndMediaPhase(input: {
  rowIndex: number; row: CSVRow; enrichedRow: CSVRow; keywordData: KeywordData;
  options: BulkProcessingOptions; bulkOptions: BulkProcessingOptions;
  fileManager: BulkFileManager; timestamp: number; generatedFiles: BulkGeneratedFile[];
  connectedSite?: { name: string; siteUrl: string; id?: string };
  postsForInternalLinks: Array<{ id: number; slug: string; title: string; excerpt: string; link: string; date_gmt: string }>;
  knowledgeFiles: Array<{ name: string; content: string }>;
  activeKnowledgeBaseText: string; rowExplicitExternalPairs: ExternalLinkPair[];
  pipelineBlogModel: string; pipelineResearchModel: string; pipelineImageModel: string;
  serpSite: import("@/components/integrations/types").WordPressSite | undefined;
  serpLlmBriefJson: string; llmAuditSummaryPrompt: string; dfsArticleAuditBlock: string;
  firstPartyAuthorityBlock: string; llmAuditAuthorityLinks: LlmAuditAuthorityLinkLike[];
  semrushKeywordsContext?: string; semrushScatterContext?: string;
  rowExternalUrlsForSanitize: string[]; semrushCitationForAcf: string | null;
  intelligentMergeForAcf: IntelligentKeywordResearchMergeResult | null;
  semrushSnapshotForAcf?: SemrushBulkEnrichmentResult;
  draft: BulkRowChecklistBlueprintPhaseResult;
}): Promise<BulkRowContentMediaPhaseResult> {
  const {
    rowIndex, row, enrichedRow, keywordData, options, bulkOptions, fileManager, timestamp,
    generatedFiles, connectedSite, postsForInternalLinks, knowledgeFiles, activeKnowledgeBaseText,
    rowExplicitExternalPairs, pipelineBlogModel, pipelineResearchModel, pipelineImageModel,
    serpSite, serpLlmBriefJson, llmAuditSummaryPrompt, dfsArticleAuditBlock,
    firstPartyAuthorityBlock, llmAuditAuthorityLinks, semrushKeywordsContext,
    semrushScatterContext, rowExternalUrlsForSanitize, draft,
  } = input;

  const {
    checklistResult, linkTargetsPlan, outlineTextForImage, entityForImage,
    useGoogleMaps, useAiImagePath, preBlogSeoSkeleton, blueprintResult,
    precomputedImageChecklist, precomputedMetaDescription, flowTitleForBlueprint,
    flowPurposeResolved, bulkPrimaryKwResolved, bulkResolvedPostTitle,
    prestartedFaqBundlePromise, prestartedMetaDescriptionPromise,
  } = draft;

  const siteBundleList = buildSitesToPostFromPosting(options.wordPressPosting, enrichedRow.entity);
  const primarySiteForAcf = siteBundleList[0]?.site;
  let precomputedAcfSeoBundle: PrecomputedAcfSeoBundle | null = null;
  const savedFactClaims: import("@/lib/content-generation/product-fact-checker").SavedFactClaim[] = [];

  const harnessPromptEnv: HarnessPromptEnv = {
    acfContextOverride: {
      promptModifier: enrichedRow.prompt_modifier?.trim() || undefined,
      keywordFocus: enrichedRow.keyword_focus?.trim() || undefined,
      serviceArea: enrichedRow.service_area_fields?.trim() || undefined,
      seoResearch: serpLlmBriefJson,
    },
    primaryKeyword: bulkPrimaryKwResolved,
    siteId: serpSite?.id ?? connectedSite?.id,
    wordpressSite: serpSite,
    llmAuditSummary: llmAuditSummaryPrompt || undefined,
    dfsArticleAuditBlock: dfsArticleAuditBlock || undefined,
    firstPartyAuthorityBlock: firstPartyAuthorityBlock || undefined,
    llmAuditAuthorityExternalPairs: llmAuditAuthorityLinks.map((link) => ({
      url: link.url,
      anchor: link.anchorText,
    })),
    savedFactClaims,
    ...(checklistResult.h2Outline?.length ? { h2Outline: checklistResult.h2Outline } : {}),
    ...(linkTargetsPlan ? { linkTargetsPlan } : {}),
  };

  const resolvedSiteId = serpSite?.id ?? primarySiteForAcf?.id ?? connectedSite?.id;
  const resolvedSiteUrl =
    serpSite?.siteUrl ?? primarySiteForAcf?.siteUrl ?? connectedSite?.siteUrl;
  const siteForFactCheck = serpSite ?? primarySiteForAcf ?? null;

  const runMarkdownPipeline = async (): Promise<string> => {
    options.onProgress?.(
      rowIndex,
      0,
      bulkOptions.sequentialHarnessSections === true
        ? "Generating blog content (harness: one section at a time)..."
        : "Generating Answer, Overview, sections, and FAQ in parallel...",
    );
    let md = await generateMarkdownContentHarnessed(
      blueprintResult,
      enrichedRow,
      keywordData,
      knowledgeFiles,
      activeKnowledgeBaseText,
      bulkOptions,
      rowIndex,
      connectedSite,
      postsForInternalLinks,
      options.siteSummary,
      semrushKeywordsContext,
      semrushScatterContext,
      rowExternalUrlsForSanitize,
      harnessPromptEnv,
    );

    if (!md || md.trim().length === 0) {
      throw new Error("Markdown content generation returned empty result");
    }

    md = await addEntityLinksToContent(
      md,
      enrichedRow,
      rowIndex,
      knowledgeFiles,
      bulkOptions,
      options.onProgress,
    );

    // Run link resolution and claim extraction (when sections did not already extract claims) in parallel.
    const shouldCollectClaimsInParallel = Boolean(
      siteForFactCheck && savedFactClaims.length === 0,
    );
    const [preparedHtml, parallelClaims] = await Promise.all([
      prepareHarnessContentForUpload({
        markdownContent: md,
        blueprintAgents: blueprintResult.agents,
        wordPressPosts: postsForInternalLinks,
        postsForInternalLinks,
        siteId: resolvedSiteId,
        siteUrl: resolvedSiteUrl,
        currentPageUrl: enrichedRow.destination_url?.trim() || undefined,
        externalUrlPairs: rowExplicitExternalPairs,
        apiKey: options.openRouterApiKey || loadApiKey(),
        keyword: bulkPrimaryKwResolved,
        articleTitle: bulkResolvedPostTitle,
        model: pipelineBlogModel,
        linkTargetsPlan,
        site: siteForFactCheck,
        skipProductFactCheck: true,
        skipHtmlQualityControl: true,
        savedClaims: savedFactClaims,
        onProgress: (message) => options.onProgress?.(rowIndex, 0, message),
      }),
      shouldCollectClaimsInParallel
        ? collectMaterialClaimsFromArticleHtml({
            html: md,
            siteId: siteForFactCheck!.id,
            apiKey: options.openRouterApiKey || loadApiKey(),
            onProgress: (message) => options.onProgress?.(rowIndex, 0, message),
          }).catch(() => [])
        : Promise.resolve([]),
    ]);
    if (parallelClaims.length > 0 && savedFactClaims.length === 0) {
      savedFactClaims.push(...parallelClaims);
    }

    let contentHtml = preparedHtml;
    if (resolvedSiteUrl) {
      contentHtml = sanitizeContentForUpload(
        contentHtml,
        resolvedSiteUrl,
        postsForInternalLinks,
        undefined,
        rowExternalUrlsForSanitize,
      );
    }

    options.onProgress?.(rowIndex, 0, "Markdown content generated successfully");
    return contentHtml;
  };

  let resolvedMetaDescription =
    (hasCsvFilledMeta(enrichedRow) ? enrichedRow.meta_description!.trim() : "") ||
    precomputedMetaDescription?.trim() ||
    "";

  const runMetaTask = async (): Promise<void> => {
    if (resolvedMetaDescription) return;
    if (prestartedMetaDescriptionPromise) {
      resolvedMetaDescription = (await prestartedMetaDescriptionPromise).trim();
      return;
    }
    const metaTitleForBulk =
      bulkResolvedPostTitle || enrichedRow.title || bulkPrimaryKwResolved;
    const metaContextBulk = `Blog post title: "${metaTitleForBulk}". Primary keyword: "${bulkPrimaryKwResolved}".`;
    resolvedMetaDescription = await generateMetaDescription(
      metaContextBulk,
      bulkPrimaryKwResolved,
      options.openRouterApiKey || loadApiKey(),
      serpSite?.id ?? connectedSite?.id,
      metaTitleForBulk,
      false,
    ).catch(() => "");
  };

  /** Reuse pre-started FAQ bundle (already launched alongside blueprint) or schedule now if absent. */
  const scheduleFaqBundlePromise = (): Promise<PrecomputedAcfSeoBundle | null> => {
    if (prestartedFaqBundlePromise) {
      return prestartedFaqBundlePromise;
    }
    const ph = primarySiteForAcf
      ? `${String(primarySiteForAcf.siteUrl).replace(/\/$/, "")}/`
      : "";
    const faqBodyContext = [
      outlineTextForImage?.trim() || "",
      flowPurposeResolved?.trim() || "",
      (enrichedRow.title || bulkResolvedPostTitle || "").trim(),
    ]
      .filter(Boolean)
      .join("\n\n");
    if (!options.wordPressPosting?.enabled || !primarySiteForAcf || !faqBodyContext.trim() || !ph) {
      return Promise.resolve(null);
    }
    const rankMeta = resolveRedirectCsvFromKeywordResearch(keywordData);
    const excerpt = resolvedMetaDescription || rankMeta.metaDescription || "";
    return buildPostMarkdownAcfSeoFaqBundle({
      preBlogSkeleton: preBlogSeoSkeleton,
      markdownContent: faqBodyContext,
      enrichedRow,
      keywordData,
      blueprintTitle: blueprintResult.title,
      excerpt,
      site: primarySiteForAcf,
      postTitle: bulkResolvedPostTitle,
      primaryKw: bulkPrimaryKwResolved,
      rankMeta,
      openRouterApiKey: options.openRouterApiKey || loadApiKey(),
      placeholderPostUrl: ph,
      forceRegenerateFaq: Boolean(options.updateTargetPostId),
      onProgress: (msg) => options.onProgress?.(rowIndex, 0, msg),
    }).catch((e: unknown) => {
      logger.warn("[Bulk] Precomputed ACF/FAQ bundle failed:", e);
      return null;
    });
  };

  options.onProgress?.(
    rowIndex,
    0,
    useAiImagePath
      ? "Generating blog content + FAQ + featured image (parallel)..."
      : "Generating blog content + FAQ (parallel)...",
  );

  let markdownContent = "";
  const runContentTask = async (): Promise<void> => {
    markdownContent = await runMarkdownPipeline();
  };
  const runMetaAndFaqTask = async (): Promise<void> => {
    const [, faqBundle] = await Promise.all([
      runMetaTask(),
      scheduleFaqBundlePromise(),
    ]);
    precomputedAcfSeoBundle = faqBundle;
  };

  await Promise.all([
    runContentTask(),
    runMetaAndFaqTask(),
    runBulkRowFeaturedImageTask({
      rowIndex,
      row,
      enrichedRow,
      keywordData,
      options,
      fileManager,
      timestamp,
      generatedFiles,
      siteId: serpSite?.id ?? connectedSite?.id,
      pipelineResearchModel,
      pipelineImageModel,
      flowTitleForBlueprint,
      flowPurposeResolved,
      outlineTextForImage,
      blueprintAgents: blueprintResult.agents,
      entityForImage,
      useGoogleMaps,
      useAiImagePath,
      precomputedImageChecklist,
    }),
  ]);

  // Stitch open-accordion FAQ into the finished HTML before the single final fact-check + QC pass.
  const earlyFaqEntries = resolveFaqEntriesForVisibleTable(precomputedAcfSeoBundle?.faqEntries);
  if (earlyFaqEntries.length && markdownContent.trim()) {
    const stitched = appendFaqSectionToPostHtml({
      sourceHtml: markdownContent,
      entries: earlyFaqEntries,
      introParagraph: "",
    });
    if (stitched?.html) {
      markdownContent = stitched.html;
    }
  }
  markdownContent = ensureOpenAccordionFaqDetails(upgradeLegacyFloFaqTableHtml(markdownContent));

  // Single final pass: fact checker + Research & Fact-Checking disclosure + HTML cleanup (LLM repair only when defects exist on Auto SEO).
  if (markdownContent.trim()) {
    markdownContent = await applyProductFactCheckResearchAndHtmlAudit({
      html: markdownContent,
      site: siteForFactCheck,
      siteUrl: resolvedSiteUrl,
      wordPressPosts: postsForInternalLinks,
      postsForInternalLinks,
      skipProductFactCheck: !siteForFactCheck,
      skipHtmlQualityControl: false,
      alwaysRunEditorialAudit: options.updateTargetPostId == null,
      keyword: bulkPrimaryKwResolved,
      articleTitle: bulkResolvedPostTitle,
      savedClaims: savedFactClaims,
      apiKey: options.openRouterApiKey || loadApiKey(),
      model: pipelineBlogModel,
      onProgress: (message) => options.onProgress?.(rowIndex, 0, message),
    });
    markdownContent = ensureOpenAccordionFaqDetails(upgradeLegacyFloFaqTableHtml(markdownContent));
  }

  const contentFileName = BulkFileManager.generateFileName(row, "content", timestamp);
  const contentFile: BulkGeneratedFile = {
    id: BulkFileManager.createFileId(rowIndex, "content", timestamp),
    rowIndex,
    fileName: contentFileName,
    content: markdownContent,
    mimeType: "text/markdown",
    status: "completed",
    timestamp,
    rowData: enrichedRow,
  };
  fileManager.addFile(contentFile);
  generatedFiles.push(contentFile);

  const contentHtmlFile: BulkGeneratedFile = {
    id: BulkFileManager.createFileId(rowIndex, "content-html", timestamp),
    rowIndex,
    fileName: contentFileName.replace(/\.md$/i, ".html"),
    content: markdownContent,
    mimeType: "text/html",
    status: "completed",
    timestamp,
    rowData: enrichedRow,
  };
  fileManager.addFile(contentHtmlFile);
  generatedFiles.push(contentHtmlFile);

  const bodyTitles = checklistResult.h2Outline ?? [];
  emitEntitySapPipelineHarnessDone(options, rowIndex, enrichedRow, "Post content", bodyTitles);
  emitEntitySapPipelineHarnessDone(options, rowIndex, enrichedRow, "Content Markdown", bodyTitles);

  return {
    markdownContent,
    precomputedAcfSeoBundle,
    precomputedMetaDescription: resolvedMetaDescription,
  };
}
