import { useCallback } from "react";
import type { MutableRefObject } from "react";
import { flushSync } from "react-dom";
import { notify } from "@/lib/app-notifications";
import { logger } from "@/lib/logger";
import { NOTIFY_CONNECT_A_WORDPRESS_SITE_FIRST_IN_THE_IN } from "@/lib/notify-messages";
import { useTaskManagerOptional } from "@/contexts/task-manager-context";
import { buildAutoSeoTaskHref } from "@/lib/task-manager/overview-restore";
import { wordpressSiteMenuDisplayName } from "@/lib/wordpress-site-display-name";
import type { OverviewRow } from "@/components/overview/overview-meta-row-types";
import type { WordPressSite } from "@/components/integrations/types";
import type { OverviewTabBase } from "@/hooks/overview/use-overview-tab-base";
import type { AiseoAfterRowWriteFn } from "@/lib/overview/overview-aiseo-after-upload";
import { elementorSectionHeadersFromCachedRow } from "@/lib/elementor-page-content/elementor-section-headers-from-cache";
import { patchElementorSectionInJson } from "@/lib/elementor-page-content/apply-elementor-section-copy";
import { normalizeSectionProseHtml, prosePlainText } from "@/lib/elementor-page-content/extract-text-editor-prose";
import { overviewDateModifierTodayIso } from "@/lib/overview/overview-bulk-seo-payload";
import { rewriteBlogPassageSection } from "@/lib/overview/overview-blog-passage-sections";
import { setOptimizingState } from "@/hooks/content-optimization/optimization-helpers-a";
import { pathSlugToFocusHint } from "@/lib/overview/focus-keyword-path-hint";
import { normalizeFocusKeywordPhrase } from "@/lib/seo-redirect-csv";
import { clearOverviewStudioRevisions } from "@/lib/overview/studio-doc-revisions-store";
import { harnessStepProgress } from "@/lib/overview/overview-harness-progress";
import { recordOverviewStudioRevision } from "@/lib/overview/record-overview-studio-revision";
import { overviewBulkRowIndices, overviewBulkRowIndicesForDisplayOrder } from "@/lib/overview/overview-bulk-row-scope";
import { rowUrlMatchesWordPressSite } from "@/lib/overview/overview-aiseo-after-upload-types";
import { runAutoSeoResearchContentPipeline } from "@/lib/overview/overview-auto-seo-research-content-pipeline";
import { resolveOpenRouterApiKeyForHarness } from "@/lib/openrouter-api-key-resolve";
import { forceAllTitleCase } from "@/lib/prompt-builders/title-rules";
import { testWordPressConnection } from "@/lib/wordpress-api/connection";
import {
  AUTO_SEO_STEP_OPTIMIZING,
  AUTO_SEO_STEP_UPLOAD,
  AUTO_SEO_STEPS_PER_POST,
  buildWordPressInternalLinkCatalogFromJobs,
  freezeAutoSeoJobsFromRows,
  runAutoSeoBlogBatch,
} from "@/lib/overview/auto-seo-batch-runner";
import {
  clearAutoSeoBatchCheckpoint,
  writeAutoSeoBatchCheckpoint,
} from "@/lib/overview/auto-seo-batch-checkpoint";
import {
  patchWorkspaceTask,
  registerWorkspaceTask,
} from "@/lib/task-manager/runtime-store";
import { taskIdForAgentRun } from "@/lib/task-manager/adapt-agent-run";

type Args = Pick<
  OverviewTabBase,
  | "rowsRef"
  | "displayRowsRef"
  | "updateRow"
  | "opt"
  | "getInventoryMatchForUrl"
  | "sitemapSource"
> & {
  site: WordPressSite | undefined;
  handleAiTitleRow: (
    index: number,
    rowOverride?: OverviewRow,
    options?: { skipOptimizeTitleLoading?: boolean },
  ) => Promise<{ title: string; aiTitle: string } | null>;
  handleAiMetaRow: (
    index: number,
    rowOverride?: OverviewRow,
    options?: { skipOptimizeMetaLoading?: boolean },
  ) => Promise<{ metaDescription: string; aiMeta: string } | null>;
  handleAiFaqRowAll: (
    rowIndex: number,
    rowOverride?: OverviewRow,
    options?: {
      silentToast?: boolean;
      skipFaqLoading?: boolean;
      onMicroStep?: () => void;
      seedQuestionCount?: number;
      skipUploadAfterRowWrite?: boolean;
      skipBatchProgressMutation?: boolean;
    },
  ) => Promise<void>;
  bulkScopeUrlKeysRef: MutableRefObject<Set<string>>;
  uploadAfterRowWrite?: AiseoAfterRowWriteFn;
};

type WindowWithOptimizeRunId = Window & {
  __neoPulseOptimizeAllRunId?: number;
  __neoPulseOptimizeAllBusyClear?: () => void;
};

function nextOptimizeAllRunId(): number {
  if (typeof window === "undefined") return 1;
  const w = window as WindowWithOptimizeRunId;
  w.__neoPulseOptimizeAllRunId = (w.__neoPulseOptimizeAllRunId ?? 0) + 1;
  return w.__neoPulseOptimizeAllRunId;
}

function isOptimizeAllRunCurrent(runId: number): boolean {
  if (typeof window === "undefined") return true;
  return (window as WindowWithOptimizeRunId).__neoPulseOptimizeAllRunId === runId;
}

function rowIndexForUrl(
  rows: OverviewRow[],
  url: string,
): number {
  const needle = url.trim();
  return rows.findIndex((row) => row.url?.trim() === needle);
}

export function useOverviewTabAutoSeoOptimizeAll({
  bulkScopeUrlKeysRef,
  rowsRef,
  displayRowsRef,
  site,
  opt,
  sitemapSource,
  handleAiTitleRow,
  handleAiMetaRow,
  handleAiFaqRowAll,
  updateRow,
  uploadAfterRowWrite,
}: Args) {
  const taskManager = useTaskManagerOptional();

  const handleOptimizeAll = useCallback(async () => {
    if (!site) {
      notify.error(NOTIFY_CONNECT_A_WORDPRESS_SITE_FIRST_IN_THE_IN);
      return;
    }
    const scopeKeys = bulkScopeUrlKeysRef.current;
    if (scopeKeys.size === 0) {
      notify.error("No posts in the current grid to optimize. Clear filters or load the sitemap.");
      return;
    }
    const orderedDisplayIndices = overviewBulkRowIndicesForDisplayOrder(
      rowsRef.current,
      displayRowsRef.current,
      scopeKeys,
    );
    let scopedIndices =
      orderedDisplayIndices.length > 0
        ? orderedDisplayIndices
        : overviewBulkRowIndices(rowsRef.current, scopeKeys);
    if (scopedIndices.length === 0) {
      notify.error("No posts in the current grid to optimize.");
      return;
    }

    const mismatchedCount = scopedIndices.filter((index) => {
      const rowUrl = rowsRef.current[index]?.url?.trim();
      return Boolean(rowUrl) && !rowUrlMatchesWordPressSite(rowUrl!, site);
    }).length;
    if (mismatchedCount > 0) {
      logger.warn(
        `[Auto SEO] Skipping ${mismatchedCount} row(s) that are not on ${site.name || site.siteUrl} (${site.siteUrl})`,
      );
      scopedIndices = scopedIndices.filter((index) => {
        const rowUrl = rowsRef.current[index]?.url?.trim();
        return Boolean(rowUrl) && rowUrlMatchesWordPressSite(rowUrl!, site);
      });
      if (scopedIndices.length === 0) {
        notify.error(
          `These rows are not on ${site.name || site.siteUrl}. The new client's content has not loaded yet, wait for it to load and try again.`,
        );
        return;
      }
    }

    const username = site.username?.trim() || "";
    const appPassword = site.appPassword?.trim() || "";
    if (!username || !appPassword) {
      notify.error("WordPress credentials are missing. Fix Integrations and run Auto SEO again.");
      return;
    }
    try {
      await testWordPressConnection(site.siteUrl, username, appPassword);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.error(`[Auto SEO] WordPress auth preflight failed: ${msg}`);
      notify.error(`Auto SEO stopped: WordPress session failed (${msg}).`);
      return;
    }
    const openRouterKey = (await resolveOpenRouterApiKeyForHarness()).trim();
    if (!openRouterKey) {
      notify.error("OpenRouter API key is missing. Add it and run Auto SEO again.");
      return;
    }

    for (const idx of scopedIndices) {
      const row = rowsRef.current[idx];
      if (!row?.url) continue;
      if (!row.focusKeyword?.trim()) {
        const slugHint = normalizeFocusKeywordPhrase(pathSlugToFocusHint(row.url) || "");
        if (slugHint) updateRow(idx, { focusKeyword: slugHint });
      }
    }

    const frozenJobs = freezeAutoSeoJobsFromRows(rowsRef.current, scopedIndices);
    const urls = frozenJobs.map((job) => job.url);
    const batchKey = `${site.id}-batch`;
    const siteForRun = site;
    const isElementorBatch =
      sitemapSource === "pages" ||
      frozenJobs.some(
        (job) =>
          job.contentFormat === "elementor" || Boolean(job.elementorDataJson?.trim()),
      );

    const runOptimizeBatch = async (
      taskPatch?: (patch: {
        step?: string;
        progress?: number;
        currentUrl?: string;
        currentTitle?: string;
      }) => void,
      signal?: AbortSignal,
      taskId?: string,
    ) => {
      const runId = nextOptimizeAllRunId();
      const runWindow =
        typeof window !== "undefined" ? (window as WindowWithOptimizeRunId) : undefined;
      const clearAutoSeoChrome = () => {
        setOptimizingState(opt.setIsOptimizingContent, batchKey, false);
        opt.setBulkOptimizationState((prev) => {
          const cur = prev[batchKey];
          if (!cur) return prev;
          const nextStatuses = { ...(cur.urlStatuses || {}) };
          for (const [url, status] of Object.entries(nextStatuses)) {
            if (status === "optimizing" || status === "pending") {
              nextStatuses[url] = "skipped";
            }
          }
          return {
            ...prev,
            [batchKey]: {
              ...cur,
              currentStep: "",
              currentUrl: undefined,
              currentProgress: undefined,
              currentStepProgress: undefined,
              urlStatuses: nextStatuses,
            },
          };
        });
        for (let i = 0; i < rowsRef.current.length; i += 1) {
          const r = rowsRef.current[i];
          if (r && r.status !== "idle" && r.status !== "error") {
            updateRow(i, { status: "idle" });
          }
        }
      };
      if (runWindow) {
        runWindow.__neoPulseOptimizeAllBusyClear = clearAutoSeoChrome;
      }

      const stopForTaskCancel = () => {
        nextOptimizeAllRunId();
        clearAutoSeoChrome();
        if (taskId) clearAutoSeoBatchCheckpoint(taskId);
        if (runWindow) runWindow.__neoPulseOptimizeAllBusyClear = undefined;
      };
      if (signal?.aborted) {
        stopForTaskCancel();
        return;
      }
      if (signal) {
        signal.addEventListener("abort", stopForTaskCancel, { once: true });
      }

      for (let i = 0; i < rowsRef.current.length; i += 1) {
        const r = rowsRef.current[i];
        if (r && r.status !== "idle") {
          updateRow(i, { status: "idle" });
        }
      }

      flushSync(() => {
        setOptimizingState(opt.setIsOptimizingContent, batchKey, true);
        opt.setBulkOptimizationState((prev) => ({
          ...prev,
          [batchKey]: {
            urls,
            currentIndex: 0,
            urlStatuses: Object.fromEntries(
              urls.map((u, uIdx) => [u, uIdx === 0 ? ("optimizing" as const) : ("pending" as const)]),
            ),
            currentStep: AUTO_SEO_STEP_OPTIMIZING,
            currentUrl: urls[0],
            runKind: "content",
          },
        }));
      });

      try {
        if (!isElementorBatch) {
          if (taskId) {
            writeAutoSeoBatchCheckpoint({
              taskId,
              siteId: siteForRun.id,
              siteUrl: siteForRun.siteUrl,
              siteName: siteForRun.name || siteForRun.siteUrl,
              username,
              appPassword,
              sitemapSource,
              openRouterKey,
              entitySitemapUrl: siteForRun.entitySitemapUrl,
              manualEndpoint: siteForRun.manualEndpoint,
              jobs: frozenJobs,
              completedUrls: [],
              failedUrls: {},
              updatedAt: Date.now(),
            });
          }

          const batchResult = await runAutoSeoBlogBatch({
            jobs: frozenJobs,
            site: siteForRun,
            sitemapSource,
            openRouterKey,
            wpInternalCatalog: buildWordPressInternalLinkCatalogFromJobs(frozenJobs),
            signal,
            isCurrent: () => isOptimizeAllRunCurrent(runId) && !signal?.aborted,
            runId: String(runId),
            ui: {
              onTaskPatch: taskPatch,
              onBatchChrome: (patch) => {
                if (!isOptimizeAllRunCurrent(runId)) return;
                opt.setBulkOptimizationState((prev) => {
                  const cur = prev[batchKey];
                  const baseUrls = cur?.urls?.length ? cur.urls : urls;
                  return {
                    ...prev,
                    [batchKey]: {
                      ...(cur || {}),
                      urls: baseUrls,
                      runKind: "content",
                      currentIndex: patch.currentIndex,
                      currentUrl: patch.currentUrl,
                      currentStep: patch.currentStep,
                      currentProgress: patch.currentProgress,
                      urlStatuses: {
                        ...(cur?.urlStatuses || {}),
                        [patch.currentUrl]: patch.urlStatus,
                      },
                      currentStepProgress: patch.stepProgress,
                    },
                  };
                });
              },
              onRowPublished: (published) => {
                if (!isOptimizeAllRunCurrent(runId)) return;
                if (siteForRun.id !== site?.id) return;
                const idx = rowIndexForUrl(rowsRef.current, published.url);
                if (idx < 0) return;
                updateRow(idx, {
                  status: "idle",
                  postId: published.postId,
                  title: published.title,
                  metaDescription: published.metaDescription,
                  aiTitle: "",
                  aiMeta: "",
                  postContentOptimized: published.htmlContent,
                  postContent: published.htmlContent,
                  ...(published.faqSchemaJsonLd ? { faq: published.faqSchemaJsonLd } : {}),
                  ...(published.seoResearchJson ? { seoResearch: published.seoResearchJson } : {}),
                  ...(published.blogH2List?.length ? { blogH2List: published.blogH2List } : {}),
                  dateModifier: overviewDateModifierTodayIso(),
                });
              },
              onRowFailed: (url, message) => {
                if (!isOptimizeAllRunCurrent(runId)) return;
                if (siteForRun.id !== site?.id) return;
                const idx = rowIndexForUrl(rowsRef.current, url);
                if (idx >= 0) updateRow(idx, { status: "error" });
                opt.setBulkOptimizationState((prev) => {
                  const cur = prev[batchKey];
                  if (!cur) return prev;
                  return {
                    ...prev,
                    [batchKey]: {
                      ...cur,
                      currentStep: message,
                      urlStatuses: { ...(cur.urlStatuses || {}), [url]: "error" },
                      urlSkipReasons: { ...(cur.urlSkipReasons || {}), [url]: message },
                    },
                  };
                });
              },
            },
          });
          if (taskId && isOptimizeAllRunCurrent(runId) && !signal?.aborted) {
            clearAutoSeoBatchCheckpoint(taskId);
          }
          if (
            batchResult.auditRunId &&
            isOptimizeAllRunCurrent(runId) &&
            !signal?.aborted
          ) {
            const auditTaskId = taskIdForAgentRun(batchResult.auditRunId);
            registerWorkspaceTask({
              id: auditTaskId,
              title: `AISEO Blog Audit (${batchResult.auditedPosts.length})`,
              kind: "aiseo_blog_audit",
              siteId: siteForRun.id,
              href: buildAutoSeoTaskHref(sitemapSource, wordpressSiteMenuDisplayName(siteForRun)),
              agentRunId: batchResult.auditRunId,
            });
            patchWorkspaceTask(auditTaskId, { status: "running", step: "Auditing" });
          } else if (
            batchResult.auditError &&
            batchResult.auditedPosts.length > 0 &&
            isOptimizeAllRunCurrent(runId) &&
            !signal?.aborted
          ) {
            const failed = registerWorkspaceTask({
              title: `AISEO Blog Audit (${batchResult.auditedPosts.length})`,
              kind: "aiseo_blog_audit",
              siteId: siteForRun.id,
              href: buildAutoSeoTaskHref(sitemapSource, wordpressSiteMenuDisplayName(siteForRun)),
            });
            patchWorkspaceTask(failed.id, {
              status: "error",
              step: "Failed",
              errorMessage: batchResult.auditError,
            });
          }
          return;
        }

        // Elementor / pages path: still never halt on a single post failure.
        logger.start(
          `[Auto SEO] Starting Elementor batch on ${scopedIndices.length} item(s) for ${site.name || site.siteUrl}`,
        );
        let publishedCount = 0;
        const postJobs = scopedIndices.map((idx, pos) => ({ idx, pos }));

        await runAutoSeoResearchContentPipeline({
          posts: postJobs,
          isCurrent: () => isOptimizeAllRunCurrent(runId) && !signal?.aborted,
          onPostError: (post, error) => {
            const row = rowsRef.current[post.idx];
            const url = row?.url?.trim() || `row-${post.idx}`;
            const msg = error instanceof Error ? error.message : String(error);
            logger.error(`[Auto SEO] ${msg}`);
            updateRow(post.idx, { status: "error" });
            opt.setBulkOptimizationState((prev) => {
              const cur = prev[batchKey];
              if (!cur) return prev;
              return {
                ...prev,
                [batchKey]: {
                  ...cur,
                  currentStep: msg,
                  urlStatuses: { ...(cur.urlStatuses || {}), [url]: "error" },
                  urlSkipReasons: { ...(cur.urlSkipReasons || {}), [url]: msg },
                },
              };
            });
          },
          runResearch: async ({ idx }) => {
            if (!isOptimizeAllRunCurrent(runId)) return null;
            const latestRow = rowsRef.current[idx];
            if (!latestRow?.url) return null;
            clearOverviewStudioRevisions(latestRow.url);
            updateRow(idx, { status: "optimizing" });
            return latestRow.seoResearch?.trim() || "";
          },
          runContent: async ({ idx, pos, digest: researchReadingDigestText }) => {
            if (!isOptimizeAllRunCurrent(runId)) return;
            let latestRow = rowsRef.current[idx];
            if (!latestRow?.url) return;
            const url = latestRow.url;
            const revisionRunId = String(runId);

            logger.start(`[Auto SEO] [${pos + 1}/${scopedIndices.length}] Optimizing ${url}`);
            const pageHeaders = elementorSectionHeadersFromCachedRow(latestRow).filter((sec) => {
              const key = (sec.title ?? "").trim().toLowerCase();
              return key !== "faq" && key !== "frequently asked questions";
            });
            opt.setBulkOptimizationState((prev) => {
              const cur = prev[batchKey];
              const baseUrls = cur?.urls?.length ? cur.urls : urls;
              return {
                ...prev,
                [batchKey]: {
                  ...(cur || {}),
                  urls: baseUrls,
                  runKind: "content",
                  currentIndex: pos,
                  currentUrl: url,
                  currentStep: AUTO_SEO_STEP_OPTIMIZING,
                  currentProgress: Math.round((1 / AUTO_SEO_STEPS_PER_POST) * 100),
                  urlStatuses: {
                    ...(cur?.urlStatuses || {}),
                    [url]: "optimizing" as const,
                  },
                  currentStepProgress: harnessStepProgress(cur?.currentStepProgress, {
                    step: `1/${AUTO_SEO_STEPS_PER_POST}`,
                    progress: Math.round((1 / AUTO_SEO_STEPS_PER_POST) * 100),
                    message: AUTO_SEO_STEP_OPTIMIZING,
                    harnessPlannedSectionCount: AUTO_SEO_STEPS_PER_POST,
                  }),
                },
              };
            });
            updateRow(idx, { status: "optimizing" });

            const siblingTitles = pageHeaders.map((s) => s.title);
            const workingHeaders = [...pageHeaders];
            const [sectionResults] = await Promise.all([
              Promise.all(
                workingHeaders.map(async (sec, sIdx) => {
                  if (!isOptimizeAllRunCurrent(runId)) return null;
                  const secBody = (sec.bodyHtml || sec.bodyText || "").trim();
                  if (!secBody) return null;
                  const rewritten = await rewriteBlogPassageSection({
                    mode: "copy",
                    section: {
                      id: sec.id || `sec-${sIdx}`,
                      index: sIdx,
                      h2OpenTag: "<h2>",
                      title: sec.title,
                      bodyHtml: secBody,
                    },
                    siblingTitles: siblingTitles.filter((_, i) => i !== sIdx),
                    articleTitle: latestRow.aiTitle?.trim() || latestRow.title || "",
                    focusKeyword: latestRow.focusKeyword?.trim() || "",
                    seoResearchBrief: latestRow.seoResearch,
                    researchReadingDigest: researchReadingDigestText,
                    siteId: site.id,
                    siteUrl: site.siteUrl,
                    pageUrl: url,
                    businessName: site.name,
                  });
                  if (!isOptimizeAllRunCurrent(runId)) return null;
                  return {
                    sIdx,
                    sec,
                    elBodyBefore: secBody,
                    normalizedHtml: normalizeSectionProseHtml(rewritten.bodyHtml),
                  };
                }),
              ),
              Promise.all([
                handleAiTitleRow(idx, latestRow),
                handleAiMetaRow(idx, latestRow),
                handleAiFaqRowAll(idx, latestRow, {
                  silentToast: true,
                  skipUploadAfterRowWrite: true,
                  skipBatchProgressMutation: true,
                }),
              ]),
            ]);

            if (!isOptimizeAllRunCurrent(runId)) return;
            let workingElementorJson = latestRow.elementorDataJson?.trim() || "";
            for (const res of sectionResults) {
              if (!res) continue;
              const { sIdx, sec, elBodyBefore, normalizedHtml } = res;
              recordOverviewStudioRevision({
                pageUrl: url,
                stepLabel: sec.title?.trim() || `Section ${sIdx + 1}`,
                sectionTitle: sec.title?.trim() || undefined,
                runId: revisionRunId,
                beforeHtml: elBodyBefore,
                afterHtml: normalizedHtml,
              });
              workingHeaders[sIdx] = {
                ...sec,
                bodyHtml: normalizedHtml,
                bodyText: prosePlainText(normalizedHtml),
              };
              if (workingElementorJson && sec.id) {
                workingElementorJson = patchElementorSectionInJson(
                  workingElementorJson,
                  sec.id,
                  { bodyHtml: normalizedHtml },
                );
              }
            }
            updateRow(idx, {
              elementorSectionHeaders: [...workingHeaders],
              ...(workingElementorJson ? { elementorDataJson: workingElementorJson } : {}),
            });

            if (!uploadAfterRowWrite) {
              throw new Error(`WordPress uploader unavailable for Elementor page ${url}`);
            }
            opt.setBulkOptimizationState((prev) => {
              const cur = prev[batchKey];
              const baseUrls = cur?.urls?.length ? cur.urls : urls;
              return {
                ...prev,
                [batchKey]: {
                  ...(cur || {}),
                  urls: baseUrls,
                  runKind: "content",
                  currentIndex: pos,
                  currentUrl: url,
                  currentStep: AUTO_SEO_STEP_UPLOAD,
                  currentProgress: 100,
                  urlStatuses: {
                    ...(cur?.urlStatuses || {}),
                    [url]: "optimizing" as const,
                  },
                },
              };
            });
            updateRow(idx, { status: "uploading" });
            latestRow = rowsRef.current[idx] ?? latestRow;
            const finalHtml =
              latestRow.postContentOptimized?.trim() || latestRow.postContent?.trim() || "";
            const uploadRes = await uploadAfterRowWrite({ index: idx, url, html: finalHtml });
            if (!uploadRes || !uploadRes.ok) {
              throw new Error(
                (uploadRes && "error" in uploadRes ? uploadRes.error?.trim() : "") ||
                  `WordPress upload did not complete for ${url}`,
              );
            }
            publishedCount += 1;
            const curRow = rowsRef.current[idx];
            if (curRow) {
              const resolvedTitle = forceAllTitleCase((curRow.aiTitle || curRow.title || "").trim());
              updateRow(idx, {
                title: resolvedTitle || curRow.title,
                metaDescription:
                  (curRow.aiMeta || curRow.metaDescription || "").trim() || curRow.metaDescription,
                aiTitle: "",
                aiMeta: "",
                dateModifier: overviewDateModifierTodayIso(),
                ...(uploadRes.postId ? { postId: uploadRes.postId } : {}),
                status: "idle",
              });
            }
            const publishedStep = `Published ${pos + 1}/${scopedIndices.length}`;
            opt.setBulkOptimizationState((prev) => {
              const cur = prev[batchKey];
              const baseUrls = cur?.urls?.length ? cur.urls : urls;
              return {
                ...prev,
                [batchKey]: {
                  ...(cur || { urls: baseUrls, currentIndex: pos, currentStep: "Complete" }),
                  urls: baseUrls,
                  runKind: "content",
                  urlStatuses: {
                    ...(cur?.urlStatuses || {}),
                    [url]: "completed" as const,
                  },
                  currentUrl: url,
                  currentIndex: pos,
                  currentProgress: 100,
                  currentStep: publishedStep,
                },
              };
            });
            taskPatch?.({
              step: publishedStep,
              progress: Math.min(
                100,
                Math.round(((pos + 1) / Math.max(scopedIndices.length, 1)) * 100),
              ),
              currentUrl: url,
            });
          },
        });

        if (isOptimizeAllRunCurrent(runId)) {
          logger.done(
            `[Auto SEO] Batch finished: ${scopedIndices.length} item(s) processed, ${publishedCount} published to WordPress for ${site.name || site.siteUrl}`,
          );
        }
      } finally {
        signal?.removeEventListener("abort", stopForTaskCancel);
        if (runWindow?.__neoPulseOptimizeAllBusyClear) {
          runWindow.__neoPulseOptimizeAllBusyClear = undefined;
        }
        if (isOptimizeAllRunCurrent(runId)) {
          setOptimizingState(opt.setIsOptimizingContent, batchKey, false);
        }
      }
    };

    if (taskManager) {
      await taskManager.startTask({
        title: `Auto SEO (${urls.length})`,
        kind: "auto_seo",
        siteId: siteForRun.id,
        href: buildAutoSeoTaskHref(sitemapSource, wordpressSiteMenuDisplayName(siteForRun)),
        restore: {
          sitemapSource,
          autoSeoJobUrls: urls,
          autoSeoCompletedUrls: [],
        },
        run: async (ctx) => {
          await runOptimizeBatch((patch) => ctx.patch(patch), ctx.signal, ctx.taskId);
        },
      });
      return;
    }

    await runOptimizeBatch();
  }, [
    bulkScopeUrlKeysRef,
    rowsRef,
    displayRowsRef,
    site,
    opt,
    sitemapSource,
    handleAiTitleRow,
    handleAiMetaRow,
    handleAiFaqRowAll,
    updateRow,
    uploadAfterRowWrite,
    taskManager,
  ]);

  return { handleOptimizeAll };
}
