import type { WordPressSite } from "@/components/integrations/types";
import type { OverviewRow } from "@/components/overview/overview-meta-row-types";
import { BulkFileManager } from "@/lib/bulk-file-manager";
import { ensureBulkGenerationWpInventory } from "@/lib/bulk/bulk-generation-wp-inventory";
import { generateBlueprintAndContent } from "@/lib/bulk/bulk-row-pipeline";
import type { CSVRow } from "@/lib/bulk/bulk-csv-parser";
import type { KeywordAIAnalysis, KeywordData } from "@/lib/keyword-types";
import { getSeoResearchFromPostFields } from "@/lib/content-generation/ai-driven-post-fields-reader";
import { hasSubstantiveSeoResearchBrief } from "@/lib/content-optimization/seo-research-brief-for-optimize";
import { logger } from "@/lib/logger";
import { forceAllTitleCase } from "@/lib/prompt-builders/title-rules";
import { pathSlugToFocusHint } from "@/lib/overview/focus-keyword-path-hint";
import { extractH2TextsFromHtml } from "@/lib/overview/overview-blog-headers-extract";
import {
  overviewDateModifierTodayIso,
  restCollectionEndpointForSubtype,
} from "@/lib/overview/overview-bulk-seo-payload";
import { harnessStepProgress } from "@/lib/overview/overview-harness-progress";
import { recordOverviewStudioRevision } from "@/lib/overview/record-overview-studio-revision";
import { clearOverviewStudioRevisions } from "@/lib/overview/studio-doc-revisions-store";
import { runAutoSeoResearchContentPipeline } from "@/lib/overview/overview-auto-seo-research-content-pipeline";
import { resolveAiseoHarnessSourceHtml } from "@/lib/overview/overview-aiseo-source-html";
import { normalizeFocusKeywordPhrase } from "@/lib/seo-redirect-csv";
import type { OverviewSitemapSource } from "@/lib/overview/overview-sitemap-source";
import { getWordPressPostMeta } from "@/lib/wordpress-api/meta";
import { resolveWordPressUrls } from "@/lib/wordpress-api/posts";
import {
  markAutoSeoBatchUrlCompleted,
  markAutoSeoBatchUrlFailed,
  type AutoSeoBatchJobSnapshot,
} from "@/lib/overview/auto-seo-batch-checkpoint";
import {
  runAiseoAudit,
  type AiseoAuditPostInput,
} from "@/lib/aiseo-audit/aiseo-audit-api";

export const AUTO_SEO_STEPS_PER_POST = 2;
export const AUTO_SEO_STEP_OPTIMIZING = "Optimizing content";
export const AUTO_SEO_STEP_UPLOAD = "Uploading to WordPress";

export type AutoSeoInternalLinkCatalogEntry = {
  id: number;
  slug: string;
  title: string;
  excerpt: string;
  link: string;
  date_gmt: string;
};

export type AutoSeoBatchUiHooks = {
  onBatchChrome?: (patch: {
    currentIndex: number;
    currentUrl: string;
    currentStep: string;
    currentProgress: number;
    urlStatus: "optimizing" | "completed" | "error" | "pending";
    stepProgress?: ReturnType<typeof harnessStepProgress>;
  }) => void;
  onRowPublished?: (args: {
    url: string;
    postId: number;
    title: string;
    metaDescription: string;
    htmlContent: string;
    faqSchemaJsonLd?: string;
    seoResearchJson?: string;
    blogH2List?: string[];
  }) => void;
  onRowFailed?: (url: string, message: string) => void;
  onTaskPatch?: (patch: {
    step?: string;
    progress?: number;
    currentUrl?: string;
    currentTitle?: string;
    restore?: {
      sitemapSource?: "pages" | "posts" | "sap";
      autoSeoJobUrls?: string[];
      autoSeoCompletedUrls?: string[];
    };
  }) => void;
};

export type RunAutoSeoBlogBatchArgs = {
  jobs: readonly AutoSeoBatchJobSnapshot[];
  site: Pick<
    WordPressSite,
    "id" | "name" | "siteUrl" | "username" | "appPassword" | "entitySitemapUrl" | "manualEndpoint"
  >;
  sitemapSource: OverviewSitemapSource;
  openRouterKey: string;
  wpInternalCatalog: AutoSeoInternalLinkCatalogEntry[];
  signal?: AbortSignal;
  isCurrent?: () => boolean;
  ui?: AutoSeoBatchUiHooks;
  runId?: string;
};

function slugFromUrlPath(url: string): string {
  try {
    const segs = new URL(url).pathname.split("/").filter(Boolean);
    return segs[segs.length - 1] ?? "";
  } catch {
    return "";
  }
}

function buildMinimalKeywordData(keyword: string): KeywordData {
  return {
    keyword,
    difficulty: 0,
    searchVolume: 0,
    cpc: 0,
    competition: "LOW",
    intent: "informational",
    relatedKeywords: [],
    serpFeatures: [],
  };
}

function buildMinimalKeywordAnalysis(keyword: string): KeywordAIAnalysis {
  return {
    keywordSuggestions: {
      primary: keyword,
      variations: [],
      longTail: [],
      semantic: [],
    },
    h2Suggestions: [],
    contentGaps: [],
    peopleAlsoAsk: [],
    researchLinks: [],
  };
}

async function pullExistingWordPressSeoResearch(args: {
  site: RunAutoSeoBlogBatchArgs["site"];
  job: AutoSeoBatchJobSnapshot;
}): Promise<{ seoResearch?: string; dateModifier?: string; focusKeyword?: string; faq?: string }> {
  const { site, job } = args;
  const postId = typeof job.postId === "number" && job.postId > 0 ? job.postId : undefined;
  if (!postId) return {};
  try {
    const metaRes = await getWordPressPostMeta(
      site.siteUrl,
      site.username,
      site.appPassword,
      postId,
      job.postType?.trim() || "post",
    );
    if (!metaRes.success) return {};
    const acf = (metaRes.acf && typeof metaRes.acf === "object" ? metaRes.acf : {}) as Record<
      string,
      unknown
    >;
    const seoResearch = getSeoResearchFromPostFields(acf).trim();
    const dateModifier =
      (typeof acf.date_modifier === "string" && acf.date_modifier.trim()) ||
      (typeof acf.seo_date_modifier === "string" && acf.seo_date_modifier.trim()) ||
      "";
    const focusKeyword =
      (typeof acf.keyword_focus === "string" && acf.keyword_focus.trim()) ||
      (typeof acf.focus_keyword === "string" && acf.focus_keyword.trim()) ||
      "";
    const faq = typeof acf.faq === "string" ? acf.faq.trim() : "";
    return {
      ...(hasSubstantiveSeoResearchBrief(seoResearch) ? { seoResearch } : {}),
      ...(dateModifier ? { dateModifier } : {}),
      ...(focusKeyword ? { focusKeyword } : {}),
      ...(faq ? { faq } : {}),
    };
  } catch {
    return {};
  }
}

export function freezeAutoSeoJobsFromRows(
  rows: OverviewRow[],
  indices: number[],
): AutoSeoBatchJobSnapshot[] {
  const jobs: AutoSeoBatchJobSnapshot[] = [];
  indices.forEach((idx, pos) => {
    const row = rows[idx];
    if (!row?.url?.trim()) return;
    jobs.push({
      url: row.url.trim(),
      pos,
      postId: typeof row.postId === "number" && row.postId > 0 ? row.postId : undefined,
      postType: row.postType?.trim() || undefined,
      focusKeyword: row.focusKeyword?.trim() || undefined,
      title: row.title?.trim() || undefined,
      aiTitle: row.aiTitle?.trim() || undefined,
      aiMeta: row.aiMeta?.trim() || undefined,
      metaDescription: row.metaDescription?.trim() || undefined,
      seoResearch: row.seoResearch?.trim() || undefined,
      contentFormat: row.contentFormat,
      elementorDataJson: row.elementorDataJson?.trim() || undefined,
    });
  });
  return jobs;
}

export function buildWordPressInternalLinkCatalogFromJobs(
  jobs: readonly AutoSeoBatchJobSnapshot[],
): AutoSeoInternalLinkCatalogEntry[] {
  return jobs.map((job, i) => ({
    id: typeof job.postId === "number" && job.postId > 0 ? job.postId : i + 1,
    slug: slugFromUrlPath(job.url),
    title: job.aiTitle?.trim() || job.title?.trim() || job.url,
    excerpt: job.metaDescription?.trim() || "",
    link: job.url.trim(),
    date_gmt: "",
  }));
}

/**
 * Detached blog/SAP Auto Optimize loop. Survives OverviewTab unmount.
 * Never stops on a single post failure; only AbortSignal / isCurrent stops the batch.
 */
export async function runAutoSeoBlogBatch(args: RunAutoSeoBlogBatchArgs): Promise<{
  publishedCount: number;
  failedCount: number;
  auditedPosts: AiseoAuditPostInput[];
  auditRunId?: number;
  auditError?: string;
}> {
  const {
    jobs,
    site,
    sitemapSource,
    openRouterKey,
    wpInternalCatalog,
    signal,
    isCurrent = () => true,
    ui,
    runId = "auto-seo",
  } = args;

  const username = site.username?.trim() || "";
  const appPassword = site.appPassword?.trim() || "";
  let publishedCount = 0;
  let failedCount = 0;
  const auditedPosts: AiseoAuditPostInput[] = [];
  const workingJobs = jobs.map((job) => ({ ...job }));

  const stillCurrent = () => {
    if (signal?.aborted) return false;
    return isCurrent();
  };

  const markFailed = (url: string, message: string) => {
    failedCount += 1;
    markAutoSeoBatchUrlFailed(url, message);
    ui?.onRowFailed?.(url, message);
    ui?.onBatchChrome?.({
      currentIndex: workingJobs.find((j) => j.url === url)?.pos ?? 0,
      currentUrl: url,
      currentStep: message,
      currentProgress: 0,
      urlStatus: "error",
    });
    logger.error(`[Auto SEO] ${message}`);
  };

  logger.start(
    `[Auto SEO] Starting Creator Studio single-path batch on ${workingJobs.length} item(s) for ${site.name || site.siteUrl}`,
  );

  // Warm full site inventory (pages + posts) once per batch so internal linking & QC have commercial pages + all blog posts.
  await ensureBulkGenerationWpInventory(site as WordPressSite).catch((invErr: unknown) => {
    logger.warn("[Auto SEO] Site inventory warm-up skipped (non-fatal):", invErr);
  });

  await runAutoSeoResearchContentPipeline({
    posts: workingJobs.map((job) => ({ idx: job.pos, pos: job.pos })),
    isCurrent: stillCurrent,
    runResearch: async ({ pos }) => {
      if (!stillCurrent()) return null;
      const job = workingJobs.find((item) => item.pos === pos);
      if (!job?.url) return null;
      clearOverviewStudioRevisions(job.url);
      try {
        if (!hasSubstantiveSeoResearchBrief(job.seoResearch)) {
          const pulled = await pullExistingWordPressSeoResearch({ site, job });
          if (pulled.seoResearch) job.seoResearch = pulled.seoResearch;
          if (pulled.focusKeyword) job.focusKeyword = pulled.focusKeyword;
        }
        if (!job.focusKeyword?.trim()) {
          const slugHint = normalizeFocusKeywordPhrase(pathSlugToFocusHint(job.url) || "");
          if (slugHint) job.focusKeyword = slugHint;
        }
        return job.seoResearch?.trim() || "";
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        markFailed(job.url, msg);
        return null;
      }
    },
    runContent: async ({ pos, digest: researchReadingDigestText }) => {
      if (!stillCurrent()) return;
      const job = workingJobs.find((item) => item.pos === pos);
      if (!job?.url) return;
      const url = job.url;
      const revisionRunId = String(runId);

      try {
        logger.start(`[Auto SEO] [${pos + 1}/${workingJobs.length}] Optimizing ${url}`);
        ui?.onBatchChrome?.({
          currentIndex: pos,
          currentUrl: url,
          currentStep: AUTO_SEO_STEP_OPTIMIZING,
          currentProgress: Math.min(
            100,
            Math.max(5, Math.round((1 / AUTO_SEO_STEPS_PER_POST) * 100)),
          ),
          urlStatus: "optimizing",
          stepProgress: harnessStepProgress(undefined, {
            step: `1/${AUTO_SEO_STEPS_PER_POST}`,
            progress: Math.round((1 / AUTO_SEO_STEPS_PER_POST) * 100),
            message: AUTO_SEO_STEP_OPTIMIZING,
            harnessPlannedSectionCount: AUTO_SEO_STEPS_PER_POST,
          }),
        });
        ui?.onTaskPatch?.({
          step: AUTO_SEO_STEP_OPTIMIZING,
          progress: Math.round((1 / AUTO_SEO_STEPS_PER_POST) * 100),
          currentUrl: url,
          currentTitle: job.aiTitle?.trim() || job.title?.trim() || url,
        });

        let resolvedHtml = "";
        let targetPostId =
          typeof job.postId === "number" && job.postId > 0 ? job.postId : undefined;
        let resolvedPostType = job.postType?.trim() || undefined;

        try {
          const sourceRes = await resolveAiseoHarnessSourceHtml({
            row: {
              url,
              postId: targetPostId ?? null,
              postType: resolvedPostType ?? null,
              title: job.title ?? "",
              aiTitle: job.aiTitle ?? "",
              aiMeta: job.aiMeta ?? "",
              metaDescription: job.metaDescription ?? "",
              focusKeyword: job.focusKeyword ?? "",
              seoResearch: job.seoResearch ?? "",
              status: "optimizing",
              postContent: "",
              postContentOptimized: "",
            } as OverviewRow,
            site: site as WordPressSite,
            sitemapSource,
            getInventoryMatchForUrl: () => undefined,
          });
          if (!stillCurrent()) return;
          if (sourceRes.html?.trim()) resolvedHtml = sourceRes.html;
          if (sourceRes.postId && sourceRes.postId > 0) targetPostId = sourceRes.postId;
          if (sourceRes.postType) resolvedPostType = sourceRes.postType;
        } catch (err) {
          logger.warn("[Auto SEO] Source HTML resolve warning for", url, err);
        }

        if (!targetPostId) {
          const resolvedUrls = await resolveWordPressUrls(
            site.siteUrl,
            username,
            appPassword,
            [url],
            site.entitySitemapUrl || undefined,
            site.manualEndpoint || undefined,
          );
          const hit = resolvedUrls.resolved?.[0];
          if (hit?.id && hit.id > 0) {
            targetPostId = hit.id;
            if (hit.subtype) resolvedPostType = hit.subtype;
          }
        }

        if (!targetPostId || targetPostId <= 0) {
          throw new Error(
            `Could not resolve existing WordPress post ID for ${url}. Refusing to create a duplicate post.`,
          );
        }

        job.postId = targetPostId;
        if (resolvedPostType) job.postType = resolvedPostType;

        const focusKeyword =
          job.focusKeyword?.trim() ||
          normalizeFocusKeywordPhrase(pathSlugToFocusHint(url) || "") ||
          job.title?.trim() ||
          "";
        const preservedSlug = slugFromUrlPath(url);
        const forbiddenLiveH2s = extractH2TextsFromHtml(resolvedHtml).filter((h) => {
          const low = h.trim().toLowerCase();
          return (
            low !== "answer" &&
            low !== "overview" &&
            low !== "faq" &&
            low !== "frequently asked questions" &&
            !low.includes("research & fact")
          );
        });

        const isEntityMode = sitemapSource === "sap";
        const restEndpoint = restCollectionEndpointForSubtype(resolvedPostType);
        const csvRow: CSVRow = {
          keyword: focusKeyword,
          title: job.aiTitle?.trim() || job.title?.trim() || focusKeyword,
          featuredImage: "n",
          sitemap_type: isEntityMode ? "entity" : "post",
          destination_url: url,
          target_slug: preservedSlug,
          meta_description: job.aiMeta?.trim() || "",
          keyword_focus: focusKeyword,
          date_modifier: overviewDateModifierTodayIso(),
          ...(job.seoResearch?.trim() ? { seo_research: job.seoResearch.trim() } : {}),
          ...(researchReadingDigestText
            ? {}
            : {}),
          ...(isEntityMode && job.title?.trim() ? { entity: job.title.trim() } : {}),
        };

        let publishedThisRow = false;
        const fileManager = new BulkFileManager();
        const keywordData = buildMinimalKeywordData(focusKeyword);
        const aiAnalysis = buildMinimalKeywordAnalysis(focusKeyword);

        await generateBlueprintAndContent(
          pos,
          csvRow,
          keywordData,
          aiAnalysis,
          [keywordData],
          null,
          {
            apiKey: openRouterKey,
            openRouterApiKey: openRouterKey,
            sequentialHarnessSections: false,
            updateTargetPostId: targetPostId,
            optimizePreserveSlug: preservedSlug,
            forbiddenLiveH2s,
            useEntitySitemapTemplate: isEntityMode,
            wordPressPosting: {
              enabled: true,
              site: site as WordPressSite,
              sitemapType: isEntityMode ? "entity" : "post",
              frequency: "immediately",
              startDate: new Date(),
              startTime: "00:00",
              totalRows: workingJobs.length,
              wordpressRestEndpoint: restEndpoint,
            },
            onProgress: (_rowIdx, _total, status) => {
              if (publishedThisRow) return;
              const lower = status.toLowerCase();
              const isFinishedConfirm =
                lower.includes("post updated") ||
                lower.includes("post created") ||
                lower.includes("neo pulse saved");
              const isUploadStep =
                !isFinishedConfirm &&
                (lower.includes("uploading") ||
                  lower.includes("publishing") ||
                  lower.includes("syncing neo pulse"));
              const stepNumber = isUploadStep ? 2 : 1;
              const pct = Math.min(
                100,
                Math.max(5, Math.round((stepNumber / AUTO_SEO_STEPS_PER_POST) * 100)),
              );
              ui?.onBatchChrome?.({
                currentIndex: pos,
                currentUrl: url,
                currentStep: status || AUTO_SEO_STEP_OPTIMIZING,
                currentProgress: pct,
                urlStatus: "optimizing",
                stepProgress: harnessStepProgress(undefined, {
                  step: `${stepNumber}/${AUTO_SEO_STEPS_PER_POST}`,
                  progress: pct,
                  message: status || AUTO_SEO_STEP_OPTIMIZING,
                  harnessPlannedSectionCount: AUTO_SEO_STEPS_PER_POST,
                }),
              });
              ui?.onTaskPatch?.({
                step: status || AUTO_SEO_STEP_OPTIMIZING,
                progress: pct,
                currentUrl: url,
                currentTitle: job.aiTitle?.trim() || job.title?.trim() || url,
              });
            },
            onRowPublished: (published) => {
              publishedThisRow = true;
              publishedCount += 1;
              if (published.postId > 0) {
                auditedPosts.push({
                  postId: published.postId,
                  url,
                  title: forceAllTitleCase(published.title) || job.title || "",
                  beforeHtml: resolvedHtml,
                });
              }
              recordOverviewStudioRevision({
                pageUrl: url,
                stepLabel: "Creator Studio Rewrite",
                runId: revisionRunId,
                beforeHtml: resolvedHtml,
                afterHtml: published.htmlContent,
              });
              const h2Titles = extractH2TextsFromHtml(published.htmlContent);
              const checkpointAfter = markAutoSeoBatchUrlCompleted(url);
              ui?.onRowPublished?.({
                url,
                postId: published.postId,
                title: forceAllTitleCase(published.title) || job.title || "",
                metaDescription:
                  published.metaDescription?.trim() ||
                  published.excerpt?.trim() ||
                  job.metaDescription ||
                  "",
                htmlContent: published.htmlContent,
                faqSchemaJsonLd: published.faqSchemaJsonLd,
                seoResearchJson: published.seoResearchJson,
                blogH2List: h2Titles.length > 0 ? h2Titles : undefined,
              });
              const publishedStep = `Published ${pos + 1}/${workingJobs.length}`;
              const publishedPct = Math.min(
                100,
                Math.round(((pos + 1) / Math.max(workingJobs.length, 1)) * 100),
              );
              ui?.onBatchChrome?.({
                currentIndex: pos,
                currentUrl: url,
                currentStep: publishedStep,
                currentProgress: publishedPct,
                urlStatus: "completed",
                stepProgress: harnessStepProgress(undefined, {
                  step: `2/${AUTO_SEO_STEPS_PER_POST}`,
                  progress: 100,
                  message: publishedStep,
                  harnessPlannedSectionCount: AUTO_SEO_STEPS_PER_POST,
                }),
              });
              ui?.onTaskPatch?.({
                step: publishedStep,
                progress: publishedPct,
                currentUrl: url,
                restore: checkpointAfter
                  ? {
                      sitemapSource: checkpointAfter.sitemapSource,
                      autoSeoJobUrls: checkpointAfter.jobs.map((row) => row.url),
                      autoSeoCompletedUrls: checkpointAfter.completedUrls,
                    }
                  : undefined,
              });
            },
          },
          fileManager,
          [],
          "",
          { name: site.name, siteUrl: site.siteUrl },
          wpInternalCatalog,
        );

        if (!stillCurrent()) return;
        if (!publishedThisRow) {
          throw new Error(`WordPress publish did not complete for ${url}`);
        }
      } catch (postErr) {
        const msg = postErr instanceof Error ? postErr.message : String(postErr);
        markFailed(url, msg);
      }
    },
  });

  let auditRunId: number | undefined;
  let auditError: string | undefined;

  if (stillCurrent()) {
    logger.done(
      `[Auto SEO] Batch finished: ${workingJobs.length} item(s) processed, ${publishedCount} published to WordPress for ${site.name || site.siteUrl}`,
    );
    if (auditedPosts.length > 0 && username && appPassword) {
      const audit = await runAiseoAudit({
        siteId: site.id,
        siteName: site.name,
        siteUrl: site.siteUrl,
        username,
        appPassword,
        posts: auditedPosts,
      });
      if (!audit.ok || !audit.runId) {
        auditError = audit.error || "AISEO Blog Audit failed to start.";
        logger.error(`[Auto SEO] ${auditError}`);
      } else {
        auditRunId = audit.runId;
        logger.success(
          `[Auto SEO] AISEO Blog Audit started run ${auditRunId} for ${auditedPosts.length} post(s)`,
        );
      }
    }
  }

  return { publishedCount, failedCount, auditedPosts, auditRunId, auditError };
}
