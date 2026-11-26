import {
  buildPostMarkdownAcfSeoFaqBundle,
  resolveFaqEntriesForVisibleTable,
} from "@/lib/content-generation/bulk-post-fields-seo-bundle";
import type { PrecomputedAcfSeoBundle } from "@/lib/content-generation/bulk-post-fields-seo-bundle";
import { appendFaqSectionToPostHtml } from "@/lib/overview/overview-blog-faq-append";
import { generateMarkdownContentHarnessed, addEntityLinksToContent } from "./bulk-content-generator";
import type { HarnessPromptEnv } from "./bulk-content-generator";
import {
  applyProductFactCheckResearchAndHtmlAudit,
  prepareHarnessContentForUpload,
} from "@/lib/content-generation/harness-upload-prep";
import { sanitizeContentForUpload } from "@/lib/content-generation/content-sanitizer";
import { generateMetaDescription } from "@/lib/content-generation/content-generator";
import { hasCsvFilledMeta } from "@/lib/bulk/prefilled-bulk-row-contract";
import { generateSEOImageFilename } from "../image-filename-generator";
import { buildImagePrompt } from "../image-prompt-builder";
import type { ImageChecklistItem } from "../image-checklist-builder";
import type { KeywordData } from "../keyword-types";
import { BulkFileManager, type BulkGeneratedFile } from "../bulk-file-manager";
import { rowUsesGoogleImageFeatured } from "../overview/overview-content-optimize-pipeline";
import { recordPeerFeaturedImageOutcome } from "./peer-featured-image-report";
import { bulkPostsToExtraTextLinkRows, emitEntitySapPipelineHarnessDone } from "@/lib/bulk/bulk-harness-progress";
import { loadApiKey } from "../api";
import type { BulkProcessingOptions } from "./bulk-auto-generate-types";
import type { CSVRow } from "./bulk-csv-parser";
import { buildSitesToPostFromPosting } from "@/lib/bulk/bulk-wordpress-link-prefetch";
import { resolveRedirectCsvFromKeywordResearch } from "@/lib/bulk/bulk-keyword-research-artifacts";
import { runFeaturedImage } from "@/lib/image-generator/run-featured-image";
import { runImageChecklist } from "@/lib/image-generator/run-image-checklist";
import type { ImageGeneratorOptions, ImageGeneratorRunContext } from "@/lib/image-generator/image-generator-options";
import { DEFAULT_IMAGE_MODEL } from "@/lib/image-model-defaults";
import { GEMINI_FLASH_LITE_MODEL } from "@/lib/global-agent-models";
import { getImageModel } from "@/lib/optimization-settings-storage";
import { logger } from "@/lib/logger";
import type { LinkTargetsPlan } from "./bulk-generation-wp-inventory";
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
  } = draft;

    const siteBundleList = buildSitesToPostFromPosting(options.wordPressPosting, enrichedRow.entity);
    const primarySiteForAcf = siteBundleList[0]?.site;

    let precomputedAcfSeoBundle: PrecomputedAcfSeoBundle | null = null;

    const savedFactClaims: import("@/lib/content-generation/product-fact-checker").SavedFactClaim[] =
      [];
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

    const runMarkdownPipeline = async (): Promise<string> => {
      options.onProgress?.(
        rowIndex,
        0,
        bulkOptions.sequentialHarnessSections
          ? "Generating blog content (harness: one section at a time)..."
          : "Generating blog content (Answer, then Overview + sections in parallel)...",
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
        throw new Error('Markdown content generation returned empty result');
      }

      md = await addEntityLinksToContent(md, enrichedRow, rowIndex, knowledgeFiles, bulkOptions, options.onProgress);

      const resolvedSiteId = serpSite?.id ?? primarySiteForAcf?.id ?? connectedSite?.id;
      const resolvedSiteUrl =
        serpSite?.siteUrl ?? primarySiteForAcf?.siteUrl ?? connectedSite?.siteUrl;
      const siteForFactCheck = serpSite ?? primarySiteForAcf ?? connectedSite ?? null;
      // Structure + HTML audit only here. Fact checker + research block run after FAQ stitch
      // (same order as Blog Ideas Studio: FAQ, then runProductFactChecker).
      let contentHtml = await prepareHarnessContentForUpload({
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
        savedClaims: savedFactClaims,
        onProgress: (message) => options.onProgress?.(rowIndex, 0, message),
      });
      if (resolvedSiteUrl) {
        contentHtml = sanitizeContentForUpload(
          contentHtml,
          resolvedSiteUrl,
          postsForInternalLinks,
          undefined,
          rowExternalUrlsForSanitize,
        );
      }

      const contentFileName = BulkFileManager.generateFileName(row, 'content', timestamp);
      const contentFileId = BulkFileManager.createFileId(rowIndex, 'content', timestamp);

      const contentFile: BulkGeneratedFile = {
        id: contentFileId,
        rowIndex,
        fileName: contentFileName,
        content: contentHtml,
        mimeType: 'text/markdown',
        status: 'completed',
        timestamp,
        rowData: enrichedRow, // Use enriched row with ACF fields
      };

      fileManager.addFile(contentFile);
      generatedFiles.push(contentFile);

      const contentHtmlFileName = contentFileName.replace(/\.md$/i, ".html");
      const contentHtmlFile: BulkGeneratedFile = {
        id: BulkFileManager.createFileId(rowIndex, "content-html", timestamp),
        rowIndex,
        fileName: contentHtmlFileName,
        content: contentHtml,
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

      options.onProgress?.(rowIndex, 0, 'Markdown content generated successfully');
      return contentHtml;
    };

    // CSV meta kept from blueprint; otherwise one AI meta call with FAQ + image.
    let resolvedMetaDescription =
      (hasCsvFilledMeta(enrichedRow) ? enrichedRow.meta_description!.trim() : "") ||
      precomputedMetaDescription?.trim() ||
      "";

    const runMetaTask = async (): Promise<void> => {
      if (resolvedMetaDescription) return;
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

    /** FAQ + meta bundle from blueprint outline (parallel with harness; does not wait on article HTML). */
    const scheduleFaqBundlePromise = (): Promise<PrecomputedAcfSeoBundle | null> => {
      const ph = primarySiteForAcf
        ? `${String(primarySiteForAcf.siteUrl).replace(/\/$/, '')}/`
        : '';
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
      const excerpt =
        resolvedMetaDescription ||
        rankMeta.metaDescription ||
        "";
      const primaryKw = bulkPrimaryKwResolved;
      const postTitle = bulkResolvedPostTitle;
      return buildPostMarkdownAcfSeoFaqBundle({
        preBlogSkeleton: preBlogSeoSkeleton,
        markdownContent: faqBodyContext,
        enrichedRow,
        keywordData,
        blueprintTitle: blueprintResult.title,
        excerpt,
        site: primarySiteForAcf,
        postTitle,
        primaryKw,
        rankMeta,
        openRouterApiKey: options.openRouterApiKey || loadApiKey(),
        placeholderPostUrl: ph,
        onProgress: (msg) => options.onProgress?.(rowIndex, 0, msg),
      }).catch((e: unknown) => {
        logger.warn('[Bulk] Precomputed ACF/FAQ bundle failed:', e);
        return null;
      });
    };

    const peerRowLabel = (enrichedRow.title || keywordData.keyword || '').trim();
    const peerMatchKey = useGoogleMaps
      ? entityForImage!
      : (keywordData.keyword || enrichedRow.keyword || '').trim();

    const persistAiFeaturedImageResult = async (
      imageResult: { imageBase64: string },
      imageChecklistUsed: ImageChecklistItem[],
      pregeneratedImageFileName?: string,
    ) => {
      let imageBase64 = imageResult.imageBase64;
      const mimeType = 'image/png';
      if (imageBase64.includes(',')) {
        imageBase64 = imageBase64.split(',')[1];
      }

      const imageFileName =
        pregeneratedImageFileName ||
        (await generateSEOImageFilename(
          flowTitleForBlueprint,
          options.openRouterApiKey,
          GEMINI_FLASH_LITE_MODEL,
          'featured',
        ));

      const fileNameWithoutExt = imageFileName.replace(/\.(png|jpg|jpeg)$/i, '');
      const extension = 'png';
      const finalImageFileName = `${fileNameWithoutExt}.${extension}`;

      const imageFileId = BulkFileManager.createFileId(rowIndex, 'image', timestamp);
      const imageFile: BulkGeneratedFile = {
        id: imageFileId,
        rowIndex,
        fileName: finalImageFileName,
        content: `data:${mimeType};base64,${imageBase64}`,
        mimeType,
        status: 'completed',
        timestamp,
        rowData: row,
      };

      fileManager.addFile(imageFile);
      generatedFiles.push(imageFile);

      const featuredImageChecklistFileName = BulkFileManager.generateFileName(
        enrichedRow,
        'featured-image-checklist',
        timestamp,
      );
      const featuredImageChecklistFileId = BulkFileManager.createFileId(
        rowIndex,
        'featured-image-checklist',
        timestamp,
      );

      const featuredImageChecklistFile: BulkGeneratedFile = {
        id: featuredImageChecklistFileId,
        rowIndex,
        fileName: featuredImageChecklistFileName,
        content: JSON.stringify(
          {
            title: flowTitleForBlueprint,
            purpose: flowPurposeResolved,
            keyword: keywordData.keyword,
            entity: enrichedRow.entity,
            imageChecklist: imageChecklistUsed.map((item) => ({
              title: item.title,
              description: item.description,
            })),
            imagePrompt:
              buildImagePrompt(
                {
                  flowTitle: flowTitleForBlueprint,
                  flowPurpose: flowPurposeResolved,
                  agents: blueprintResult.agents,
                  finalOutput: outlineTextForImage,
                },
                {
                  includeText: false,
                  includePeople: false,
                  includeAnimals: false,
                  includeCars: false,
                  isInfographic: false,
                  aspectRatio: '16:9',
                  style: 'professional',
                  colorScheme: 'vibrant',
                },
              ) +
              '\n\nImage Generation Checklist:\n' +
              imageChecklistUsed
                .map((item, idx) => `${idx + 1}. ${item.title}\n   ${item.description}`)
                .join('\n'),
            metadata: {
              aspectRatio: '16:9',
              style: 'professional',
              colorScheme: 'vibrant',
              generatedAt: new Date().toISOString(),
            },
          },
          null,
          2,
        ),
        mimeType: 'application/json',
        status: 'completed',
        timestamp,
        rowData: enrichedRow,
      };

      fileManager.addFile(featuredImageChecklistFile);
      generatedFiles.push(featuredImageChecklistFile);
      options.onProgress?.(rowIndex, 0, 'Featured image checklist JSON generated');
    };

    if (row.featuredImage === 'n') {
      if (options.peerFeaturedReport) {
        recordPeerFeaturedImageOutcome(options.peerFeaturedReport, {
          action: 'none',
          rowIndex,
          rowLabel: peerRowLabel,
        });
      }
    }

    options.onProgress?.(
      rowIndex,
      0,
      useAiImagePath
        ? 'Generating blog content + FAQ + featured image (parallel)...'
        : 'Generating blog content + FAQ (parallel)...',
    );

    const openRouterKey = options.openRouterApiKey || loadApiKey();
    const featuredImageModel =
      pipelineImageModel?.trim() || getImageModel(serpSite?.id ?? connectedSite?.id) || DEFAULT_IMAGE_MODEL;
    const bulkFeaturedImageOptions: ImageGeneratorOptions = {
      userPrompt: (enrichedRow.prompt_modifier || enrichedRow.modifier || '').trim(),
      imageSourceMode: 'featured',
      selectedSection: null,
      includeText: false,
      includePeople: false,
      includeAnimals: false,
      includeCars: false,
      isInfographic: false,
      aspectRatio: '16:9',
      style: 'professional',
      colorScheme: 'vibrant',
      colorForeground: '',
      colorBackground: '',
      imageModel: featuredImageModel,
    };
    const bulkFeaturedImageContext: ImageGeneratorRunContext = {
      apiKey: openRouterKey,
      flowTitle: flowTitleForBlueprint,
      flowPurpose: flowPurposeResolved,
      agents: blueprintResult.agents,
      finalOutput: outlineTextForImage,
      selectedModel: pipelineResearchModel,
      temperature: options.temperature ?? 1.0,
      maxTokens: options.maxTokens ?? 4000,
      topP: options.topP ?? 0.9,
      availableSections: [],
    };

    const runImagePipeline = async (): Promise<void> => {
      if (useGoogleMaps || row.featuredImage === 'n') return;

      if (options.peerFeaturedReport) {
        recordPeerFeaturedImageOutcome(options.peerFeaturedReport, {
          action: 'generated',
          rowIndex,
          rowLabel: peerRowLabel,
          matchKey: peerMatchKey,
          mode: useGoogleMaps ? 'entity' : 'blog',
          generator: useGoogleMaps ? 'google-maps' : 'ai',
        });
      }

      if (useAiImagePath) {
        try {
          options.onProgress?.(rowIndex, 0, 'Image Generator: checklist + featured image...');
          const imageChecklistForRun =
            Array.isArray(precomputedImageChecklist) && precomputedImageChecklist.length > 0
              ? precomputedImageChecklist
              : await runImageChecklist(
                  bulkFeaturedImageOptions,
                  bulkFeaturedImageContext,
                );
          if (imageChecklistForRun.length > 0) {
            const [imageResult, pregeneratedImageFileName] = await Promise.all([
              runFeaturedImage(
                bulkFeaturedImageOptions,
                bulkFeaturedImageContext,
                imageChecklistForRun,
              ),
              generateSEOImageFilename(
                flowTitleForBlueprint,
                options.openRouterApiKey,
                GEMINI_FLASH_LITE_MODEL,
                'featured',
              ).catch(() => undefined),
            ]);
            const imageBase64 =
              imageResult.previewUrl?.trim() ||
              imageResult.imageBase64?.trim() ||
              imageResult.imageUrl?.trim();
            if (!imageResult.error?.trim() && imageBase64) {
              await persistAiFeaturedImageResult(
                { imageBase64 },
                imageChecklistForRun,
                pregeneratedImageFileName,
              );
            } else {
              logger.warn('[Bulk Auto-Generate] Featured image generation skipped (non-fatal):', imageResult.error);
            }
          }
        } catch (imgErr) {
          logger.warn('[Bulk Auto-Generate] Featured image pipeline failed (non-fatal):', imgErr);
        }
      }
    };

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

    // Harness, meta + FAQ, and featured image start together after the blueprint.
    // Markdown failure fails the row visibly (caller records Failed). No
    // templated substitute content is generated or uploaded.
    await Promise.all([
      runContentTask(),
      runMetaAndFaqTask(),
      runImagePipeline().catch((imgErr) => {
        logger.warn('[Bulk Auto-Generate] Featured image pipeline failed (non-fatal):', imgErr);
      }),
    ]);

    // Stitch FAQ into the finished HTML here so upload is write-only.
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

    // Same Blog Ideas fact checker, then Auto SEO research block, then HTML audit.
    const siteForFactCheck = serpSite ?? primarySiteForAcf ?? connectedSite ?? null;
    if (siteForFactCheck && markdownContent.trim()) {
      markdownContent = await applyProductFactCheckResearchAndHtmlAudit({
        html: markdownContent,
        site: siteForFactCheck,
        keyword: bulkPrimaryKwResolved,
        articleTitle: bulkResolvedPostTitle,
        savedClaims: savedFactClaims,
        apiKey: options.openRouterApiKey || loadApiKey(),
        model: pipelineBlogModel,
        onProgress: (message) => options.onProgress?.(rowIndex, 0, message),
      });
    }

  return {
    markdownContent,
    precomputedAcfSeoBundle,
    precomputedMetaDescription: resolvedMetaDescription,
  };
}
