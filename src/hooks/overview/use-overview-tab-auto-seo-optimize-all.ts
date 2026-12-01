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
import { resolveAiseoHarnessSourceHtml } from "@/lib/overview/overview-aiseo-source-html";
import { extractH2TextsFromHtml } from "@/lib/overview/overview-blog-headers-extract";
import { elementorSectionHeadersFromCachedRow } from "@/lib/elementor-page-content/elementor-section-headers-from-cache";
import { patchElementorSectionInJson } from "@/lib/elementor-page-content/apply-elementor-section-copy";
import { normalizeSectionProseHtml, prosePlainText } from "@/lib/elementor-page-content/extract-text-editor-prose";
import {
  overviewDateModifierTodayIso,
  restCollectionEndpointForSubtype,
} from "@/lib/overview/overview-bulk-seo-payload";
import { rewriteBlogPassageSection } from "@/lib/overview/overview-blog-passage-sections";
import { setOptimizingState } from "@/hooks/content-optimization/optimization-helpers-a";
import { pathSlugToFocusHint } from "@/lib/overview/focus-keyword-path-hint";
import { normalizeFocusKeywordPhrase } from "@/lib/seo-redirect-csv";
import { clearOverviewStudioRevisions } from "@/lib/overview/studio-doc-revisions-store";
import { harnessStepProgress } from "@/lib/overview/overview-harness-progress";
import { recordOverviewStudioRevision } from "@/lib/overview/record-overview-studio-revision";
import { overviewBulkRowIndices, overviewBulkRowIndicesForDisplayOrder } from "@/lib/overview/overview-bulk-row-scope";
import { rowUrlMatchesWordPressSite } from "@/lib/overview/overview-aiseo-after-upload-types";
import { hasSubstantiveSeoResearchBrief } from "@/lib/content-optimization/seo-research-brief-for-optimize";
import { downloadFieldsFromInventoryRow } from "@/lib/overview/overview-inventory-seo-fields";
import { getSeoResearchFromPostFields } from "@/lib/content-generation/ai-driven-post-fields-reader";
import { runAutoSeoResearchContentPipeline } from "@/lib/overview/overview-auto-seo-research-content-pipeline";
import { resolveOpenRouterApiKeyForHarness } from "@/lib/openrouter-api-key-resolve";
import { forceAllTitleCase } from "@/lib/prompt-builders/title-rules";
import { testWordPressConnection } from "@/lib/wordpress-api/connection";
import { resolveWordPressUrls } from "@/lib/wordpress-api/posts";
import { getWordPressPostMeta } from "@/lib/wordpress-api/meta";
import { generateBlueprintAndContent } from "@/lib/bulk/bulk-row-pipeline";
import { BulkFileManager } from "@/lib/bulk-file-manager";
import type { CSVRow } from "@/lib/bulk/bulk-csv-parser";
import type { KeywordAIAnalysis, KeywordData } from "@/lib/keyword-types";
import type { OverviewInventoryUrlMatch } from "@/lib/overview/overview-row-scrape";

const AUTO_SEO_STEPS_PER_POST = 2;
const AUTO_SEO_STEP_OPTIMIZING = "Optimizing content";
const AUTO_SEO_STEP_UPLOAD = "Uploading to WordPress";

const AUTH_HALT_RE =
  /unauthorized|forbidden|session expired|authentication|\b401\b|\b403\b/i;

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

if (typeof window !== "undefined") {
  nextOptimizeAllRunId();
  const clearBusy = (window as WindowWithOptimizeRunId).__neoPulseOptimizeAllBusyClear;
  if (typeof clearBusy === "function") {
    try {
      clearBusy();
    } catch {
      /* ignore */
    }
    (window as WindowWithOptimizeRunId).__neoPulseOptimizeAllBusyClear = undefined;
  }
}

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

/** Pull existing WordPress seo_research (and date_modifier when present) before creating a new brief. */
async function pullExistingWordPressSeoResearch(args: {
  site: WordPressSite;
  row: OverviewRow;
  invMatch?: OverviewInventoryUrlMatch;
}): Promise<{ seoResearch?: string; dateModifier?: string; focusKeyword?: string; faq?: string }> {
  const { site, row, invMatch } = args;
  if (invMatch?.row) {
    const invFields = downloadFieldsFromInventoryRow(invMatch.row);
    if (hasSubstantiveSeoResearchBrief(invFields.seoResearch)) {
      return {
        seoResearch: invFields.seoResearch?.trim(),
        dateModifier: invFields.dateModifier?.trim(),
        focusKeyword: invFields.focusKeyword?.trim(),
        faq: invFields.faq?.trim(),
      };
    }
  }

  const postId =
    (typeof row.postId === "number" && row.postId > 0 ? row.postId : undefined) ||
    (invMatch?.row?.id && invMatch.row.id > 0 ? invMatch.row.id : undefined);
  if (!postId) return {};

  try {
    const metaRes = await getWordPressPostMeta(
      site.siteUrl,
      site.username,
      site.appPassword,
      postId,
      row.postType?.trim() || invMatch?.subtype || "post",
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

function buildWordPressInternalLinkCatalog(
  rows: OverviewRow[],
  site: WordPressSite,
): Array<{ id: number; slug: string; title: string; excerpt: string; link: string; date_gmt: string }> {
  const out: Array<{ id: number; slug: string; title: string; excerpt: string; link: string; date_gmt: string }> = [];
  for (let i = 0; i < rows.length; i += 1) {
    const r = rows[i];
    if (!r?.url || !rowUrlMatchesWordPressSite(r.url, site)) continue;
    out.push({
      id: typeof r.postId === "number" && r.postId > 0 ? r.postId : i + 1,
      slug: slugFromUrlPath(r.url),
      title: r.aiTitle?.trim() || r.title?.trim() || r.url,
      excerpt: r.metaDescription?.trim() || "",
      link: r.url.trim(),
      date_gmt: r.wpDateGmt || "",
    });
  }
  return out;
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
  getInventoryMatchForUrl,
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

    const urls = scopedIndices.map((index) => rowsRef.current[index]!.url);
    const batchKey = `${site.id}-batch`;
    const siteForRun = site;
    const urlsForRun = urls;

    const runOptimizeBatch = async (
      taskPatch?: (patch: {
        step?: string;
        progress?: number;
        currentUrl?: string;
        currentTitle?: string;
      }) => void,
      signal?: AbortSignal,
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

      const setStepTelemetry = (
        url: string,
        pos: number,
        stepNumber: number,
        totalSteps: number,
        stepTitle: string,
      ) => {
        if (!isOptimizeAllRunCurrent(runId)) return;
        const pct = Math.min(100, Math.max(5, Math.round((stepNumber / Math.max(totalSteps, 1)) * 100)));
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
              currentStep: stepTitle,
              currentProgress: pct,
              urlStatuses: {
                ...(cur?.urlStatuses || {}),
                [url]: "optimizing" as const,
              },
              currentStepProgress: harnessStepProgress(cur?.currentStepProgress, {
                step: `${stepNumber}/${totalSteps}`,
                progress: pct,
                message: stepTitle,
                harnessPlannedSectionCount: totalSteps,
              }),
            },
          };
        });
        const row = rowsRef.current.find((r) => r.url === url);
        const currentTitle =
          row?.aiTitle?.trim() || row?.title?.trim() || row?.url?.trim() || undefined;
        taskPatch?.({
          step: stepTitle,
          progress: pct,
          currentUrl: url,
          currentTitle,
        });
      };

      const failedReadingUrls = new Set<string>();
      const haltIfUnauthorized = (msg: string): boolean => {
        if (!AUTH_HALT_RE.test(msg)) return false;
        logger.error("[Auto SEO] Stopped the batch: the app session was rejected.");
        nextOptimizeAllRunId();
        clearAutoSeoChrome();
        if (runWindow) runWindow.__neoPulseOptimizeAllBusyClear = undefined;
        notify.error("Auto SEO stopped because the app session was rejected. Reload and run it again.");
        return true;
      };
      const markUrlFailed = (url: string, msg: string) => {
        if (haltIfUnauthorized(msg)) return;
        failedReadingUrls.add(url);
        logger.error(`[Auto SEO] ${msg}`);
        const failIdx = scopedIndices.find((i) => rowsRef.current[i]?.url === url);
        if (failIdx != null) updateRow(failIdx, { status: "error" });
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
      };

      try {
        logger.start(`[Auto SEO] Starting Creator Studio single-path batch on ${scopedIndices.length} item(s) for ${site.name || site.siteUrl}`);

        for (const idx of scopedIndices) {
          const row = rowsRef.current[idx];
          if (!row?.url) continue;
          if (!row.focusKeyword?.trim()) {
            const slugHint = normalizeFocusKeywordPhrase(pathSlugToFocusHint(row.url) || "");
            if (slugHint) updateRow(idx, { focusKeyword: slugHint });
          }
        }

        let publishedCount = 0;
        const postJobs = scopedIndices.map((idx, pos) => ({ idx, pos }));
        const wpInternalCatalog = buildWordPressInternalLinkCatalog(rowsRef.current, site);

        await runAutoSeoResearchContentPipeline({
          posts: postJobs,
          isCurrent: () => isOptimizeAllRunCurrent(runId),
          runResearch: async ({ idx }) => {
            if (!isOptimizeAllRunCurrent(runId)) return null;
            let latestRow = rowsRef.current[idx];
            if (!latestRow?.url) return null;
            const url = latestRow.url;
            if (failedReadingUrls.has(url)) return null;

            clearOverviewStudioRevisions(url);
            updateRow(idx, { status: "optimizing" });

            if (!hasSubstantiveSeoResearchBrief(latestRow.seoResearch)) {
              const invMatch = getInventoryMatchForUrl(site, url);
              const pulled = await pullExistingWordPressSeoResearch({
                site,
                row: latestRow,
                invMatch,
              });
              if (
                pulled.seoResearch ||
                pulled.dateModifier ||
                pulled.focusKeyword ||
                pulled.faq
              ) {
                updateRow(idx, {
                  ...(pulled.seoResearch ? { seoResearch: pulled.seoResearch } : {}),
                  ...(pulled.dateModifier ? { dateModifier: pulled.dateModifier } : {}),
                  ...(pulled.focusKeyword ? { focusKeyword: pulled.focusKeyword } : {}),
                  ...(pulled.faq ? { faq: pulled.faq } : {}),
                });
                latestRow = rowsRef.current[idx] ?? latestRow;
              }
            }
            return latestRow.seoResearch?.trim() || "";
          },
          runContent: async ({ idx, pos, digest: researchReadingDigestText }) => {
            if (!isOptimizeAllRunCurrent(runId)) return;
            let latestRow = rowsRef.current[idx];
            if (!latestRow?.url) return;
            const url = latestRow.url;
            if (failedReadingUrls.has(url)) return;

            const revisionRunId = String(runId);

            try {
              logger.start(`[Auto SEO] [${pos + 1}/${scopedIndices.length}] Optimizing ${url}`);
              latestRow = rowsRef.current[idx] ?? latestRow;

              const isElementorPage =
                sitemapSource === "pages" ||
                latestRow.contentFormat === "elementor" ||
                Boolean(latestRow.elementorDataJson?.trim());

              if (isElementorPage) {
                const pageHeaders = elementorSectionHeadersFromCachedRow(latestRow).filter((sec) => {
                  const key = (sec.title ?? "").trim().toLowerCase();
                  return key !== "faq" && key !== "frequently asked questions";
                });
                setStepTelemetry(url, pos, 1, AUTO_SEO_STEPS_PER_POST, AUTO_SEO_STEP_OPTIMIZING);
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
                      return { sIdx, sec, elBodyBefore: secBody, normalizedHtml: normalizeSectionProseHtml(rewritten.bodyHtml) };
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
                setStepTelemetry(url, pos, 2, AUTO_SEO_STEPS_PER_POST, AUTO_SEO_STEP_UPLOAD);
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
                  });
                }
              } else {
                // ONE TRUE PATH: route all blog & entity/SAP posts straight into Creator Studio with updateTargetPostId.
                let resolvedHtml =
                  latestRow.postContentOptimized?.trim() || latestRow.postContent?.trim() || "";
                let targetPostId =
                  typeof latestRow.postId === "number" && latestRow.postId > 0
                    ? latestRow.postId
                    : undefined;
                let resolvedPostType = latestRow.postType?.trim() || undefined;

                const invMatch = getInventoryMatchForUrl(site, url);
                if (!targetPostId && invMatch?.row?.id && invMatch.row.id > 0) {
                  targetPostId = invMatch.row.id;
                }
                if (!resolvedPostType && invMatch?.subtype) {
                  resolvedPostType = invMatch.subtype;
                }

                try {
                  const sourceRes = await resolveAiseoHarnessSourceHtml({
                    row: latestRow,
                    site,
                    sitemapSource,
                    getInventoryMatchForUrl,
                  });
                  if (!isOptimizeAllRunCurrent(runId)) return;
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

                updateRow(idx, {
                  postId: targetPostId,
                  ...(resolvedPostType ? { postType: resolvedPostType } : {}),
                });
                latestRow = rowsRef.current[idx] ?? latestRow;

                const focusKeyword =
                  latestRow.focusKeyword?.trim() ||
                  normalizeFocusKeywordPhrase(pathSlugToFocusHint(url) || "") ||
                  latestRow.title?.trim() ||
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
                  title: latestRow.aiTitle?.trim() || latestRow.title?.trim() || focusKeyword,
                  featuredImage: "n",
                  sitemap_type: isEntityMode ? "entity" : "post",
                  destination_url: url,
                  target_slug: preservedSlug,
                  meta_description: latestRow.aiMeta?.trim() || "",
                  keyword_focus: focusKeyword,
                  date_modifier: overviewDateModifierTodayIso(),
                  ...(latestRow.seoResearch?.trim() ? { seo_research: latestRow.seoResearch.trim() } : {}),
                  ...(isEntityMode && latestRow.title?.trim() ? { entity: latestRow.title.trim() } : {}),
                };

                setStepTelemetry(url, pos, 1, AUTO_SEO_STEPS_PER_POST, AUTO_SEO_STEP_OPTIMIZING);
                updateRow(idx, { status: "optimizing" });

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
                      site,
                      sitemapType: isEntityMode ? "entity" : "post",
                      frequency: "immediately",
                      startDate: new Date(),
                      startTime: "00:00",
                      totalRows: scopedIndices.length,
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
                      if (isUploadStep) updateRow(idx, { status: "uploading" });
                      setStepTelemetry(
                        url,
                        pos,
                        isUploadStep ? 2 : 1,
                        AUTO_SEO_STEPS_PER_POST,
                        status || AUTO_SEO_STEP_OPTIMIZING,
                      );
                    },
                    onRowPublished: (published) => {
                      publishedThisRow = true;
                      publishedCount += 1;
                      recordOverviewStudioRevision({
                        pageUrl: url,
                        stepLabel: "Creator Studio Rewrite",
                        runId: revisionRunId,
                        beforeHtml: resolvedHtml,
                        afterHtml: published.htmlContent,
                      });
                      const h2Titles = extractH2TextsFromHtml(published.htmlContent);
                      updateRow(idx, {
                        status: "idle",
                        postId: published.postId,
                        title: forceAllTitleCase(published.title) || latestRow.title,
                        metaDescription:
                          published.metaDescription?.trim() ||
                          published.excerpt?.trim() ||
                          latestRow.metaDescription,
                        aiTitle: "",
                        aiMeta: "",
                        postContentOptimized: published.htmlContent,
                        postContent: published.htmlContent,
                        ...(published.faqSchemaJsonLd ? { faq: published.faqSchemaJsonLd } : {}),
                        ...(published.seoResearchJson ? { seoResearch: published.seoResearchJson } : {}),
                        ...(h2Titles.length > 0 ? { blogH2List: h2Titles } : {}),
                        dateModifier: overviewDateModifierTodayIso(),
                      });
                      const publishedStep = `Published ${pos + 1}/${scopedIndices.length}`;
                      opt.setBulkOptimizationState((prev) => {
                        const cur = prev[batchKey];
                        const baseUrls = cur?.urls?.length ? cur.urls : urls;
                        const nextStatuses = {
                          ...(cur?.urlStatuses || {}),
                          [url]: "completed" as const,
                        };
                        return {
                          ...prev,
                          [batchKey]: {
                            ...(cur || { urls: baseUrls, currentIndex: pos, currentStep: "Complete" }),
                            urls: baseUrls,
                            runKind: "content",
                            urlStatuses: nextStatuses,
                            currentStep: publishedStep,
                          },
                        };
                      });
                    },
                  },
                  fileManager,
                  [],
                  "",
                  { name: site.name, siteUrl: site.siteUrl },
                  wpInternalCatalog,
                );

                if (!isOptimizeAllRunCurrent(runId)) return;
                if (!publishedThisRow) {
                  throw new Error(`WordPress publish did not complete for ${url}`);
                }
              }
            } catch (postErr) {
              const msg = postErr instanceof Error ? postErr.message : String(postErr);
              if (haltIfUnauthorized(msg)) return;
              markUrlFailed(url, msg);
              return;
            }

            if (!isOptimizeAllRunCurrent(runId)) return;
            if (!failedReadingUrls.has(url)) {
              const publishedStep = `Published ${pos + 1}/${scopedIndices.length}`;
              const publishedPct = Math.min(
                100,
                Math.round(((pos + 1) / Math.max(scopedIndices.length, 1)) * 100),
              );
              opt.setBulkOptimizationState((prev) => {
                const cur = prev[batchKey];
                const baseUrls = cur?.urls?.length ? cur.urls : urls;
                const nextStatuses = {
                  ...(cur?.urlStatuses || {}),
                  [url]: "completed" as const,
                };
                const wasChrome = !cur?.currentUrl || cur.currentUrl === url;
                return {
                  ...prev,
                  [batchKey]: {
                    ...(cur || { urls: baseUrls, currentIndex: pos, currentStep: "Complete" }),
                    urls: baseUrls,
                    runKind: "content",
                    urlStatuses: nextStatuses,
                    ...(wasChrome
                      ? {
                          currentUrl: url,
                          currentIndex: pos,
                          currentProgress: 100,
                          currentStep: publishedStep,
                          currentStepProgress: harnessStepProgress(cur?.currentStepProgress, {
                            step: `2/${AUTO_SEO_STEPS_PER_POST}`,
                            progress: 100,
                            message: publishedStep,
                            harnessPlannedSectionCount: AUTO_SEO_STEPS_PER_POST,
                          }),
                        }
                      : {}),
                  },
                };
              });
              updateRow(idx, { status: "idle" });
              taskPatch?.({
                step: publishedStep,
                progress: publishedPct,
                currentUrl: url,
              });
            }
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
        title: `Auto SEO (${urlsForRun.length})`,
        kind: "auto_seo",
        siteId: siteForRun.id,
        href: buildAutoSeoTaskHref(sitemapSource, wordpressSiteMenuDisplayName(siteForRun)),
        restore: { sitemapSource },
        run: async (ctx) => {
          await runOptimizeBatch((patch) => ctx.patch(patch), ctx.signal);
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
    getInventoryMatchForUrl,
    taskManager,
  ]);

  return { handleOptimizeAll };
}
