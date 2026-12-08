/**
 * WordPress publish phase for one bulk row (multi-site loop, ACF, harness proofs).
 * Single canonical create/update path: options.updateTargetPostId is the only branch.
 */
import type { CSVRow } from "@/lib/bulk/bulk-csv-parser";
import type { BulkProcessingOptions } from "@/lib/bulk/bulk-auto-generate-types";
import { BulkFileManager, type BulkGeneratedFile } from "@/lib/bulk-file-manager";
import type { KeywordData } from "@/lib/keyword-types";
import {
  resolveFaqEntriesForVisibleTable,
  type PrecomputedAcfSeoBundle,
} from "@/lib/content-generation/bulk-post-fields-seo-bundle";
import type { IntelligentKeywordResearchMergeResult } from "@/lib/bulk/intelligent-keyword-research-merge";
import type { SemrushBulkEnrichmentResult } from "@/lib/wordpress-api/semrush";
import type { AgentConfig } from "@/types/agent-config";
import type { ExternalLinkPair } from "@/lib/content-generation/external-link-placeholders";
import {
  buildSitesToPostFromPosting,
  getBulkPreValidatedUrlsForSite,
} from "@/lib/bulk/bulk-wordpress-link-prefetch";
import { resolveRedirectCsvFromKeywordResearch } from "@/lib/bulk/bulk-keyword-research-artifacts";
import { isGeneratedContentHtml } from "@/lib/content-generation/content-format";
import { prepareHarnessContentForUpload } from "@/lib/content-generation/harness-upload-prep";
import { sanitizeContentForUpload } from "@/lib/content-generation/content-sanitizer";
import { ensureWhatWeOfferTablePageLinks } from "@/lib/content-generation/what-we-offer-table-page-links";
import { promoteFactSourceMarkdownLinks } from "@/lib/content-generation/fact-source-markdown-link";
import {
  appendFaqSectionToPostHtml,
  ensureOpenAccordionFaqDetails,
  FLO_FAQ_CLASS,
  stripTrailingFaqSection,
  upgradeLegacyFloFaqTableHtml,
} from "@/lib/overview/overview-blog-faq-append";
import { insertResearchAndFactCheckingDisclosure } from "@/lib/overview/overview-research-disclosure";
import { resolveResearchReferenceUrls } from "@/lib/content-generation/harness-upload-prep";
import { buildSapSlugFromKeywordEntity } from "@/lib/sap-slug-from-keyword-entity";
import {
  resolveEntityEndpointForRow,
  resolveEntitySitemapUrlForRow,
} from "@/lib/competitor-research/competitor-entity-sitemap";
import { loadApiKey } from "@/lib/api";
import { generateExcerpt } from "@/lib/markdown-to-html";
import {
  formatWordPressDate,
  resolveWordPressPostStatusForSchedule,
} from "@/lib/wordpress-scheduler";
import { createWordPressPost, updateWordPressPost } from "@/lib/wordpress-api";
import { runAiseoAudit } from "@/lib/aiseo-audit/aiseo-audit-api";
import { runHunterDouglasSitemapOptimizer } from "@/lib/hunter-douglas-sitemap/hunter-douglas-sitemap-api";
import { siteUsesHunterDouglas } from "@/lib/content-optimization/hunter-douglas-repo-prompt";
import { validateAndStripInvalidLinksFromContent } from "@/lib/wordpress-api/validate-internal-links";
import {
  ensureBulkSiteFeaturedImageFromMaps,
  resolveBulkSiteFeaturedImage,
  resolveInitialBulkFeaturedImage,
} from "@/lib/bulk/bulk-wordpress-publish-media";
import { syncBulkRowAcfForPost } from "@/lib/bulk/bulk-wordpress-publish-fields-sync";
import {
  addBulkWordPressFailureArtifacts,
  addBulkWordPressPostArtifacts,
  resolveBulkPublishSchedule,
  resolveBulkWordPressSlug,
} from "@/lib/bulk/bulk-wordpress-publish-artifacts";
import { logger } from "@/lib/logger";

export type BulkWordPressPublishContext = {
  options: BulkProcessingOptions;
  rowIndex: number;
  row: CSVRow;
  enrichedRow: CSVRow;
  markdownContent: string;
  generatedFiles: BulkGeneratedFile[];
  fileManager: BulkFileManager;
  timestamp: number;
  bulkPrimaryKwResolved: string;
  bulkResolvedPostTitle: string;
  blueprintResult: { agents: AgentConfig[]; title?: string };
  keywordData: KeywordData;
  postsForInternalLinks: Array<{
    id: number;
    slug: string;
    title: string;
    excerpt: string;
    link: string;
    date_gmt: string;
    collection?: string;
    postType?: string;
  }>;
  rowExplicitExternalPairs: ExternalLinkPair[];
  pipelineBlogModel: string;
  precomputedMetaDescription?: string;
  useGoogleMaps: boolean;
  entityForImage?: string;
  useAiImagePath: boolean;
  precomputedAcfSeoBundle: PrecomputedAcfSeoBundle | null;
  semrushCitationForAcf: string | null;
  intelligentMergeForAcf: IntelligentKeywordResearchMergeResult | null;
  semrushSnapshotForAcf: SemrushBulkEnrichmentResult | null;
  semrushKeywordsContext?: string;
  semrushScatterContext?: string;
  rowExternalUrlsForSanitize: string[];
};

export type BulkWordPressPublishResult = {
  /** Caller should return `generatedFiles` immediately (no sites resolved). */
  earlyExit: boolean;
};

function wpPostTypeFromEndpoint(endpoint: string): string {
  const clean = endpoint.trim().toLowerCase();
  if (!clean || clean === "posts") return "post";
  if (clean === "pages") return "page";
  return clean;
}

export async function publishBulkRowToWordPressSites(
  ctx: BulkWordPressPublishContext,
): Promise<BulkWordPressPublishResult> {
  const {
    options,
    rowIndex,
    row,
    enrichedRow,
    markdownContent,
    generatedFiles,
    fileManager,
    timestamp,
    bulkPrimaryKwResolved,
    bulkResolvedPostTitle,
    blueprintResult,
    keywordData,
    postsForInternalLinks,
    rowExplicitExternalPairs,
    pipelineBlogModel,
    precomputedMetaDescription,
    useGoogleMaps,
    entityForImage,
    useAiImagePath,
    precomputedAcfSeoBundle,
    semrushCitationForAcf,
    intelligentMergeForAcf,
    semrushSnapshotForAcf,
    semrushKeywordsContext,
    semrushScatterContext,
    rowExternalUrlsForSanitize,
  } = ctx;

  const sitesToPost = buildSitesToPostFromPosting(
    options.wordPressPosting,
    enrichedRow.entity,
  );

  if (sitesToPost.length === 0) {
    const msg =
      "WordPress upload skipped: posting was enabled but no target sites were resolved. Check Integrations (saved site + app password) and bulk WordPress settings.";
    logger.warn("[WordPress]", msg);
    options.onError?.(rowIndex, new Error(msg));
    return { earlyExit: true };
  }

  const scheduleSlotIndex = options.bulkScheduleSlotIndex ?? rowIndex;
  const { scheduledDate, bulkPublishDateSource } = resolveBulkPublishSchedule({
    options,
    scheduleSlotIndex,
    enrichedRow,
    row,
  });
  const firstSite = sitesToPost[0]?.site;
  const uploadBaseUrl = firstSite?.siteUrl?.replace(/\/+$/, "") ?? "";
  let uploadPageUrl = enrichedRow.destination_url?.trim() ?? "";
  if (!uploadPageUrl && uploadBaseUrl && options.useEntitySitemapTemplate) {
    const kw = (bulkPrimaryKwResolved || enrichedRow.keyword || "").trim();
    const ent =
      enrichedRow.entity?.trim() && enrichedRow.entity.trim() !== "N/A"
        ? enrichedRow.entity.trim()
        : "";
    const slugEarly = buildSapSlugFromKeywordEntity(kw, ent);
    if (slugEarly) uploadPageUrl = `${uploadBaseUrl}/${slugEarly}`;
  }

  const alreadyPreparedHtml =
    isGeneratedContentHtml(markdownContent) &&
    !markdownContent.includes("[[LINK:") &&
    !markdownContent.includes("[[EXTERNAL:");
  let htmlContent: string;
  if (alreadyPreparedHtml) {
    htmlContent = markdownContent;
  } else {
    options.onProgress?.(rowIndex, 0, "Preparing harness content for upload...");
    htmlContent = await prepareHarnessContentForUpload({
      markdownContent,
      blueprintAgents: blueprintResult.agents,
      wordPressPosts: postsForInternalLinks,
      postsForInternalLinks,
      siteId: firstSite?.id,
      siteUrl: firstSite?.siteUrl,
      currentPageUrl: uploadPageUrl || undefined,
      externalUrlPairs: rowExplicitExternalPairs,
      apiKey: options.openRouterApiKey || loadApiKey(),
      keyword: bulkPrimaryKwResolved,
      articleTitle: bulkResolvedPostTitle,
      model: pipelineBlogModel,
      site: firstSite ?? null,
      onProgress: (message) => options.onProgress?.(rowIndex, 0, message),
    });
  }

  if (options.wordPressPagesForOfferTable?.length && firstSite?.siteUrl) {
    htmlContent = ensureWhatWeOfferTablePageLinks(
      htmlContent,
      options.wordPressPagesForOfferTable,
      uploadPageUrl || firstSite.siteUrl,
      firstSite.siteUrl,
    );
  }

  const rankMeta = resolveRedirectCsvFromKeywordResearch(keywordData);
  const csvMeta = enrichedRow.meta_description?.trim() || "";
  const excerpt =
    csvMeta ||
    precomputedMetaDescription?.trim() ||
    rankMeta.metaDescription ||
    generateExcerpt(markdownContent);

  const bulkPrimaryKw = bulkPrimaryKwResolved;
  const preparedFeatured = await resolveInitialBulkFeaturedImage({
    options,
    rowIndex,
    sitesToPost,
    useGoogleMaps,
    entityForImage,
    enrichedRow,
    blueprintResult,
    bulkPrimaryKw,
    generatedFiles,
    useAiImagePath,
  });
  let featuredImageId = preparedFeatured.featuredImageId;
  let featuredImageLink = preparedFeatured.featuredImageLink;
  const directFeaturedPayload = preparedFeatured.directFeaturedPayload;
  const imageFile = preparedFeatured.imageFile;

  const needsEntityWiki = sitesToPost.some((s) => s.sitemapType === "entity");
  let entityWikiForSanitize: { url: string; label: string } | undefined;
  if (
    needsEntityWiki &&
    enrichedRow.entity?.trim() &&
    enrichedRow.entity.trim() !== "N/A"
  ) {
    const url = enrichedRow.wikipedia_url?.trim();
    if (url) {
      entityWikiForSanitize = { url, label: enrichedRow.entity.trim() };
    }
  }

  for (let siteIndex = 0; siteIndex < sitesToPost.length; siteIndex++) {
    const { site, sitemapType } = sitesToPost[siteIndex];

    try {
      options.onProgress?.(rowIndex, 0, `Uploading to WordPress (${site.name})...`);

      const explicitEndpoint = options.wordPressPosting?.wordpressRestEndpoint?.trim();
      const explicitEntityEndpoint =
        explicitEndpoint && explicitEndpoint !== "posts" && explicitEndpoint !== "pages"
          ? explicitEndpoint
          : undefined;
      const entityEndpoint =
        sitemapType === "entity"
          ? explicitEntityEndpoint || resolveEntityEndpointForRow(site, enrichedRow, sitemapType)
          : explicitEndpoint || "posts";
      const wpPostType = wpPostTypeFromEndpoint(entityEndpoint);

      const postTitle = bulkResolvedPostTitle;
      const slug = resolveBulkWordPressSlug({
        options,
        enrichedRow,
        sitemapType,
        bulkPrimaryKw,
      });
      const wpPostStatus = options.wordPressPosting.draftOnly
        ? ("draft" as const)
        : resolveWordPressPostStatusForSchedule(scheduledDate);
      const contractDestination = enrichedRow.destination_url?.trim();

      const isEntityUpload =
        sitemapType === "entity" && !!resolveEntitySitemapUrlForRow(site, enrichedRow);
      const sanitizedHtmlContent = sanitizeContentForUpload(
        htmlContent,
        site.siteUrl,
        postsForInternalLinks,
        isEntityUpload && entityWikiForSanitize ? entityWikiForSanitize.url : undefined,
        rowExternalUrlsForSanitize,
        isEntityUpload && entityWikiForSanitize ? entityWikiForSanitize.label : undefined,
      );

      const preValidatedUrls = getBulkPreValidatedUrlsForSite(site.id);
      const { html: validatedHtml } = await validateAndStripInvalidLinksFromContent(
        sanitizedHtmlContent,
        undefined,
        site.siteUrl,
        (msg) => options.onProgress?.(rowIndex, 0, msg),
        undefined,
        preValidatedUrls ?? undefined,
      );

      let contentForUpload = validatedHtml;
      const hasFloFaq = contentForUpload.toLowerCase().includes(`class="${FLO_FAQ_CLASS}"`);
      if (!hasFloFaq) {
        const earlyEntries = resolveFaqEntriesForVisibleTable(precomputedAcfSeoBundle?.faqEntries);
        if (earlyEntries.length && contentForUpload.trim()) {
          const appended = appendFaqSectionToPostHtml({
            sourceHtml: stripTrailingFaqSection(contentForUpload),
            entries: earlyEntries,
            introParagraph: "",
          });
          if (appended?.html) contentForUpload = appended.html;
        }
      }
      contentForUpload = promoteFactSourceMarkdownLinks(contentForUpload);
      {
        const researchTopic =
          bulkPrimaryKw?.trim() || postTitle?.trim() || "this topic";
        const researchSourceUrls = await resolveResearchReferenceUrls({
          html: contentForUpload,
          site,
          topic: researchTopic,
          verifiedSourceUrls: [],
        });
        contentForUpload = insertResearchAndFactCheckingDisclosure({
          html: contentForUpload,
          topic: researchTopic,
          author: site.name?.trim() || "the author",
          clientSiteUrl: site.siteUrl,
          verifiedSourceUrls: researchSourceUrls,
        });
      }
      contentForUpload = ensureOpenAccordionFaqDetails(
        upgradeLegacyFloFaqTableHtml(contentForUpload),
      );

      const isExistingPostUpdate =
        options.updateTargetPostId != null && options.updateTargetPostId > 0;
      let postResult: {
        success: boolean;
        postId?: number;
        link?: string;
        status?: string;
        error?: string;
      } = { success: false };
      let siteFeaturedImageId: number | undefined;
      let acfUpdatedList: string[] | undefined;
      let acfSync: Awaited<ReturnType<typeof syncBulkRowAcfForPost>> | undefined;

      if (isExistingPostUpdate) {
        const targetId = options.updateTargetPostId!;
        const wpUpdateStatus: "draft" | "publish" =
          wpPostStatus === "draft" ? "draft" : "publish";
        const expectedExistingPostResult = {
          success: true,
          postId: targetId,
          link: contractDestination || uploadPageUrl || undefined,
          status: wpUpdateStatus,
        };
        const hasNewFeaturedImageToAttach = Boolean(
          directFeaturedPayload || imageFile || useGoogleMaps,
        );

        // Existing post ID is already known: run WordPress body update and NEO Pulse SEO/ACF sync in parallel.
        const [updateResult, parallelAcfSync] = await Promise.all([
          updateWordPressPost(
            site.siteUrl,
            site.username,
            site.appPassword,
            targetId,
            postTitle,
            contentForUpload,
            excerpt,
            wpUpdateStatus,
            wpPostType,
            undefined,
            undefined,
            undefined,
            slug,
            entityEndpoint,
          ),
          syncBulkRowAcfForPost({
            options,
            rowIndex,
            enrichedRow,
            row,
            markdownContent,
            generatedFiles,
            fileManager,
            timestamp,
            bulkPrimaryKw,
            postTitle,
            keywordData,
            excerpt,
            rankMeta,
            precomputedAcfSeoBundle,
            semrushCitationForAcf,
            intelligentMergeForAcf,
            semrushSnapshotForAcf,
            semrushKeywordsContext,
            semrushScatterContext,
            site,
            sitemapType,
            entityEndpoint,
            postResult: expectedExistingPostResult,
            contractDestination,
            contentForUpload,
            slug,
            siteFeaturedImageId,
            siteIndex,
            blueprintResult,
            skipBodyFaqUpdate: true,
          }),
        ]);
        if (!updateResult?.success) {
          const detail =
            updateResult?.error?.trim() ||
            updateResult?.details?.message?.trim() ||
            `WordPress update failed for post ${targetId} on ${site.name}`;
          throw new Error(detail);
        }
        if (updateResult.contentSaveWarning?.trim()) {
          throw new Error(
            `WordPress post ${targetId} on ${site.name} did not persist body content: ${updateResult.contentSaveWarning.trim()}`,
          );
        }
        postResult = {
          success: true,
          postId: updateResult.postId ?? targetId,
          link: updateResult.link,
          status: updateResult.status,
        };
        acfSync = parallelAcfSync;
        acfUpdatedList = parallelAcfSync.acfUpdatedList;
        contentForUpload = parallelAcfSync.contentForUpload;

        if (hasNewFeaturedImageToAttach && postResult.postId) {
          options.onProgress?.(rowIndex, 0, `Attaching featured image on ${site.name}...`);
          const siteFeatured = await resolveBulkSiteFeaturedImage({
            options,
            site,
            siteIndex,
            useGoogleMaps,
            entityForImage,
            featuredImageId,
            featuredImageLink,
            directFeaturedPayload,
            imageFile,
            enrichedRow,
            blueprintResult,
            bulkPrimaryKw,
          });
          siteFeaturedImageId = siteFeatured.siteFeaturedImageId;
          featuredImageLink = siteFeatured.featuredImageLink;
          const ensuredFeatured = await ensureBulkSiteFeaturedImageFromMaps({
            options,
            site,
            useGoogleMaps,
            entityForImage,
            siteFeaturedImageId,
            featuredImageLink,
            enrichedRow,
            blueprintResult,
            bulkPrimaryKw,
          });
          siteFeaturedImageId = ensuredFeatured.siteFeaturedImageId;
          featuredImageLink = ensuredFeatured.featuredImageLink;
          if (siteFeaturedImageId != null) {
            featuredImageId = siteFeaturedImageId;
            const imgUpdateRes = await updateWordPressPost(
              site.siteUrl,
              site.username,
              site.appPassword,
              postResult.postId,
              postTitle,
              contentForUpload,
              excerpt,
              wpUpdateStatus,
              wpPostType,
              siteFeaturedImageId,
              undefined,
              undefined,
              slug,
              entityEndpoint,
            );
            if (!imgUpdateRes?.success) {
              throw new Error(
                imgUpdateRes?.error?.trim() ||
                  `Failed to attach featured image ${siteFeaturedImageId} to post ${postResult.postId}`,
              );
            }
            options.onProgress?.(
              rowIndex,
              0,
              `Featured image attached on ${site.name}: Media ID ${siteFeaturedImageId}`,
            );
          }
        }
      } else {
        // Content first. No featured_media on create; attach after create succeeds.
        postResult = await createWordPressPost(
          site.siteUrl,
          site.username,
          site.appPassword,
          postTitle,
          contentForUpload,
          excerpt,
          wpPostStatus,
          options.wordPressPosting.draftOnly ? undefined : formatWordPressDate(scheduledDate),
          undefined,
          undefined,
          undefined,
          undefined,
          entityEndpoint,
          slug,
        );
      }

      if (postResult.success && postResult.postId) {
        if (!isExistingPostUpdate) {
          options.onProgress?.(
            rowIndex,
            0,
            `Featured media upload + SEO fields (parallel) on ${site.name}...`,
          );
          const uploadFeaturedMediaTask = async (): Promise<{
            siteFeaturedImageId: number | undefined;
            featuredImageLink: string | null;
          }> => {
            const siteFeatured = await resolveBulkSiteFeaturedImage({
              options,
              site,
              siteIndex,
              useGoogleMaps,
              entityForImage,
              featuredImageId,
              featuredImageLink,
              directFeaturedPayload,
              imageFile,
              enrichedRow,
              blueprintResult,
              bulkPrimaryKw,
            });
            return ensureBulkSiteFeaturedImageFromMaps({
              options,
              site,
              useGoogleMaps,
              entityForImage,
              siteFeaturedImageId: siteFeatured.siteFeaturedImageId,
              featuredImageLink: siteFeatured.featuredImageLink,
              enrichedRow,
              blueprintResult,
              bulkPrimaryKw,
            });
          };

          const [mediaResult, parallelAcfSync] = await Promise.all([
            uploadFeaturedMediaTask(),
            syncBulkRowAcfForPost({
              options,
              rowIndex,
              enrichedRow,
              row,
              markdownContent,
              generatedFiles,
              fileManager,
              timestamp,
              bulkPrimaryKw,
              postTitle,
              keywordData,
              excerpt,
              rankMeta,
              precomputedAcfSeoBundle,
              semrushCitationForAcf,
              intelligentMergeForAcf,
              semrushSnapshotForAcf,
              semrushKeywordsContext,
              semrushScatterContext,
              site,
              sitemapType,
              entityEndpoint,
              postResult,
              contractDestination,
              contentForUpload,
              slug,
              siteFeaturedImageId: undefined,
              siteIndex,
              blueprintResult,
              skipBodyFaqUpdate: true,
            }),
          ]);

          siteFeaturedImageId = mediaResult.siteFeaturedImageId;
          featuredImageLink = mediaResult.featuredImageLink;
          acfSync = parallelAcfSync;
          acfUpdatedList = parallelAcfSync.acfUpdatedList;
          contentForUpload = parallelAcfSync.contentForUpload;

          if (siteFeaturedImageId != null) {
            featuredImageId = siteFeaturedImageId;
            const wpUpdateStatus: "draft" | "publish" =
              wpPostStatus === "draft" ? "draft" : "publish";
            const imgUpdateRes = await updateWordPressPost(
              site.siteUrl,
              site.username,
              site.appPassword,
              postResult.postId,
              postTitle,
              contentForUpload,
              excerpt,
              wpUpdateStatus,
              wpPostType,
              siteFeaturedImageId,
              undefined,
              undefined,
              slug,
              entityEndpoint,
            );
            if (!imgUpdateRes?.success) {
              throw new Error(
                imgUpdateRes?.error?.trim() ||
                  `Failed to attach featured image ${siteFeaturedImageId} to post ${postResult.postId}`,
              );
            }
            options.onProgress?.(
              rowIndex,
              0,
              `Featured image attached on ${site.name}: Media ID ${siteFeaturedImageId}`,
            );
          }
        }

        const skillSummaries: string[] = [];
        if (siteUsesHunterDouglas(site)) {
          options.onProgress?.(
            rowIndex,
            0,
            `Adding Hunter Douglas photo & video on ${site.name} (#${postResult.postId})...`,
          );
          const hdMedia = await runHunterDouglasSitemapOptimizer({
            site,
            postId: postResult.postId,
            restBase: entityEndpoint,
            postType: wpPostType,
            url: postResult.link,
            title: postTitle,
          }).catch((hdErr: unknown) => ({
            ok: false,
            error: hdErr instanceof Error ? hdErr.message : String(hdErr),
          }));
          if (hdMedia.ok) {
            skillSummaries.push("Hunter Douglas photo & video added");
          } else {
            const msg = `Hunter Douglas media warning: ${hdMedia.error || "failed"}`;
            skillSummaries.push(msg);
            logger.warn(`[WordPress] ${msg} for #${postResult.postId}`);
          }
        }

        if (!options.skipRowAiseoAudit) {
          options.onProgress?.(
            rowIndex,
            0,
            `Running Neo MCP AISEO audit on ${site.name} (#${postResult.postId})...`,
          );
          const aiseoAudit = await runAiseoAudit({
            siteId: site.id,
            siteName: site.name,
            siteUrl: site.siteUrl,
            username: site.username,
            appPassword: site.appPassword,
            site,
            posts: [
              {
                postId: postResult.postId,
                url: postResult.link,
                title: postTitle,
              },
            ],
          }).catch((auditErr: unknown) => ({
            ok: false,
            error: auditErr instanceof Error ? auditErr.message : String(auditErr),
          }));
          if (aiseoAudit.ok) {
            skillSummaries.push("Neo MCP AISEO audit started");
          } else {
            const msg = `Neo MCP AISEO audit warning: ${aiseoAudit.error || "failed"}`;
            skillSummaries.push(msg);
            logger.warn(`[WordPress] ${msg} for #${postResult.postId}`);
          }
        }
        const proofSummary = skillSummaries.join("; ");

        addBulkWordPressPostArtifacts({
          site,
          siteIndex,
          enrichedRow,
          row,
          generatedFiles,
          fileManager,
          timestamp,
          postResult,
          postTitle,
          scheduledDate,
          bulkPublishDateSource,
          entityEndpoint,
          sitemapType,
          contentForUpload,
          excerpt,
          siteFeaturedImageId,
          featuredImageLink,
          options,
          rowIndex,
        });

        const verb = isExistingPostUpdate ? "updated" : "created";
        options.onProgress?.(
          rowIndex,
          0,
          `WordPress post ${verb} on ${site.name}: ${postResult.link || postResult.postId} (ID ${postResult.postId}, ${proofSummary})`,
        );
        options.onAppendHistory?.({
          ts: Date.now(),
          entityOrTitle: enrichedRow.entity?.trim() || enrichedRow.title || undefined,
          site: site.name,
          step: "upload",
          message: `Post ${verb} on ${site.name}: ID ${postResult.postId}${acfUpdatedList?.length ? `, ACF updated: ${acfUpdatedList.join(", ")}` : ""} (${proofSummary})`,
          outcome: "ok",
          postId: postResult.postId,
          permalink: postResult.link,
          acfUpdated: acfUpdatedList,
          mode: sitemapType,
        });

        // Fire onRowPublished last so UI callers immediately clear splash/uploading state with no trailing upload progress overwrite.
        options.onRowPublished?.({
          rowIndex,
          site,
          postId: postResult.postId,
          link: postResult.link,
          title: postTitle,
          excerpt,
          htmlContent: contentForUpload,
          seoTitle: acfSync?.seoTitle,
          metaDescription: acfSync?.metaDescription,
          focusKeyword: acfSync?.focusKeyword,
          faqEntries: acfSync?.faqEntries,
          faqSchemaJsonLd: acfSync?.faqForAcf || undefined,
          seoResearchJson: acfSync?.seoResearchJson || undefined,
          acfUpdated: acfUpdatedList,
        });
      } else {
        const detail =
          typeof postResult.error === "string" && postResult.error.trim()
            ? postResult.error.trim()
            : `WordPress upload did not create a post on ${site.name} for "${postTitle}"`;
        throw new Error(detail);
      }
    } catch (uploadError) {
      const errMsg =
        uploadError instanceof Error ? uploadError.message : String(uploadError);
      logger.error(`[WordPress] Upload failed for ${site.name}:`, uploadError);
      options.onProgress?.(rowIndex, 0, `WordPress upload failed: ${errMsg}`);
      options.onError?.(
        rowIndex,
        uploadError instanceof Error ? uploadError : new Error(errMsg),
      );
      addBulkWordPressFailureArtifacts({
        siteIndex,
        site,
        featuredImageId,
        featuredImageLink,
        uploadPageUrl,
        bulkResolvedPostTitle,
        excerpt,
        sitemapType,
        enrichedRow,
        generatedFiles,
        fileManager,
        timestamp,
        row,
        options,
        errMsg,
        rowIndex,
      });
      throw uploadError instanceof Error ? uploadError : new Error(errMsg);
    }
  }
  return { earlyExit: false };
}
