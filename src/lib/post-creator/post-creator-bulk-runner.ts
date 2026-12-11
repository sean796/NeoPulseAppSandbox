import type { WordPressSite } from "@/components/integrations/types";
import { getStoredSites } from "@/components/integrations/storage";
import { loadDataForSEOApiKey } from "@/lib/api";
import { resolveOpenRouterApiKeyForHarness } from "@/lib/openrouter-api-key-resolve";
import type { LoadBulkSitemapInventoryResult } from "@/lib/bulk/bulk-sitemap-inventory-session";
import type { ExtraTextInventoryLinkRow } from "@/lib/content-generation/extra-text-inventory-links";
import {
  ensureBulkGenerationWpInventory,
  getBulkGenerationWpInventoryIfReady,
  loadBlogPlayLinkablesForSite,
  inventoryRowsToWordPressPagesForOffer,
  type BulkGenerationLinkable,
} from "@/lib/bulk/bulk-generation-wp-inventory";
import {
  buildSitesToPostFromPosting,
  prefetchBulkWordPressLinkValidationForRun,
  type BulkHarnessSectionPayload,
  type BulkProcessingOptions,
  type WordPressPostingOptions,
} from "@/lib/bulk-auto-generate";
import type { CSVRow } from "@/lib/bulk/bulk-csv-parser";
import { BulkFileManager } from "@/lib/bulk-file-manager";
import { loadKnowledgeBaseForBulkIdeas } from "@/lib/kb-for-bulk-ideas";
import { buildPortfolioBlockedHosts } from "@/lib/portfolio-link-blocklist";
import { getResearchModel } from "@/lib/optimization-settings-storage";
import type { PostCreatorUploadedPost } from "@/lib/post-creator/post-creator-agent-harness";
import type { ResolvedPostCreatorSchedule } from "@/lib/post-creator/post-creator-schedule";
import { clearGoogleMapsImageSessionCache } from "@/lib/content-generation/google-maps-image-api";
import {
  countSapMapsRowsByEntity,
  createSapMapsMediaBank,
} from "@/lib/bulk/sap-maps-media-bank";
import { runUnifiedBulkRowCreation } from "@/lib/bulk/bulk-unified-row-runner";
import { runBulkRowsInParallel } from "@/lib/bulk/bulk-row-concurrency";
import type { IntelligentKeywordResearchMergeResult } from "@/lib/bulk/intelligent-keyword-research-merge";
import { logger } from "@/lib/logger";

export type PostCreatorBulkProgress = {
  rowIndex: number;
  totalRows: number;
  message: string;
  intraRowPhase: IntraRowPhase;
  progress?: number;
  uploadedPosts?: PostCreatorUploadedPost[];
  harnessSectionIndex?: number;
};

type PostCreatorBulkOptions = BulkProcessingOptions & {
  postCreatorPhase: { current: IntraRowPhase };
  harnessSectionIndex?: number;
};

export type PostCreatorBulkRunResult = {
  created: number;
  failed: number;
  urls: string[];
  scheduledDates: string[];
  uploadedPosts: PostCreatorUploadedPost[];
};

type IntraRowPhase = "keyword" | "checklist" | "blueprint" | "content" | "upload" | "done";

export type PostCreatorIntraRowPhase = IntraRowPhase;

const INTRA_ROW_PHASE_ORDER: IntraRowPhase[] = ["keyword", "checklist", "blueprint", "content", "upload", "done"];

function phaseIndex(phase: IntraRowPhase): number {
  return INTRA_ROW_PHASE_ORDER.indexOf(phase);
}

function normalizePeerSiteUrl(url: string): string {
  return url.replace(/\/+$/, "").toLowerCase();
}

function shouldSkipPhase(resumePhase: IntraRowPhase | undefined, target: IntraRowPhase): boolean {
  if (!resumePhase) return false;
  return phaseIndex(resumePhase) > phaseIndex(target);
}

function reportPostPhaseProgress(
  options: BulkProcessingOptions,
  rowIndex: number,
  totalRows: number,
  phase: IntraRowPhase,
): void {
  const ext = options as PostCreatorBulkOptions;
  ext.postCreatorPhase.current = phase;
  ext.harnessSectionIndex = undefined;
  const labels: Record<IntraRowPhase, string> = {
    keyword: "keyword research",
    checklist: "checklist",
    blueprint: "blueprint",
    content: "content",
    upload: "WordPress upload",
    done: "complete",
  };
  options.onProgress?.(
    rowIndex,
    totalRows,
    `Post ${rowIndex + 1}/${totalRows}: ${labels[phase]}`,
  );
}

/** Keyword merge outputs passed into blueprint generation (hoisted out of block scope). */
export function postCreatorBlueprintMergeFields(
  mergeResult?: {
    merge: IntelligentKeywordResearchMergeResult;
    primaryExternalCitationUrl: string | null;
  } | null,
): {
  primaryExternalCitationUrl: string | null;
  intelligentMerge: IntelligentKeywordResearchMergeResult | null;
} {
  return {
    primaryExternalCitationUrl: mergeResult?.primaryExternalCitationUrl ?? null,
    intelligentMerge: mergeResult?.merge ?? null,
  };
}

async function processPostCreatorRow(
  rowIndex: number,
  totalRows: number,
  row: CSVRow,
  options: BulkProcessingOptions,
  fileManager: BulkFileManager,
  connectedSite: { name: string; siteUrl: string; id?: string },
  wordPressPosts: BulkGenerationLinkable[],
  resumeFromPhase?: IntraRowPhase,
  onArtifact?: (input: {
    stepKey: string;
    stepLabel: string;
    name: string;
    mime: string;
    content: string;
    resumePayload?: Record<string, unknown>;
  }) => Promise<void>,
): Promise<void> {
  if (shouldSkipPhase(resumeFromPhase, "upload")) {
    return;
  }
  if (shouldSkipPhase(resumeFromPhase, "content")) {
    return;
  }

  reportPostPhaseProgress(options, rowIndex, totalRows, "blueprint");

  const { activeKnowledgeBaseText } = loadKnowledgeBaseForBulkIdeas();
  const knowledgeFiles: Array<{ name: string; content: string }> = [];

  const optionsWithHarness: BulkProcessingOptions = {
    ...options,
    onHarnessSection: (payload: BulkHarnessSectionPayload) => {
      options.onHarnessSection?.(payload);
      if (payload.phase === "start") {
        const ext = options as PostCreatorBulkOptions;
        ext.postCreatorPhase.current = "content";
      }
    },
  };

  await runUnifiedBulkRowCreation({
    rowIndex,
    row,
    options: optionsWithHarness,
    fileManager,
    connectedSite,
    wordPressPosts,
    knowledgeFiles,
    activeKnowledgeBaseText,
    openRouterOnlyKeywordStub: false,
  });

  const keywordJson = fileManager
    .getAllFiles()
    .find((f) => f.rowIndex === rowIndex && f.fileName.includes("keyword"));
  if (keywordJson && onArtifact) {
    await onArtifact({
      stepKey: `post.${rowIndex}.keyword`,
      stepLabel: "Keyword research ready",
      name: keywordJson.fileName,
      mime: "application/json",
      content: keywordJson.content,
      resumePayload: { phase: "bulk", rowIndex, intraRowPhase: "checklist" },
    });
  }
}

function parseWordPressArtifact(content: string): PostCreatorUploadedPost | null {
  try {
    const parsed = JSON.parse(content) as {
      link?: string;
      post_url?: string;
      postId?: number;
      title?: string;
      scheduledDate?: string;
      date_gmt?: string;
      scheduled_date_gmt?: string;
    };
    const url = parsed.link?.trim() || parsed.post_url?.trim();
    if (!url) return null;
    return {
      url,
      postId: typeof parsed.postId === "number" ? parsed.postId : undefined,
      title: parsed.title?.trim() || undefined,
      scheduledFor:
        parsed.scheduledDate?.trim() ||
        parsed.date_gmt?.trim() ||
        parsed.scheduled_date_gmt?.trim() ||
        undefined,
    };
  } catch {
    return null;
  }
}

export async function runPostCreatorBulkRows(args: {
  site: WordPressSite;
  rows: CSVRow[];
  wordPressPosting: WordPressPostingOptions | undefined;
  schedule: ResolvedPostCreatorSchedule;
  inventoryContext?: LoadBulkSitemapInventoryResult;
  startRowIndex?: number;
  priorUploadedPosts?: PostCreatorUploadedPost[];
  resumeIntraRowPhase?: string;
  clearMapsCache?: boolean;
  onProgress?: (p: PostCreatorBulkProgress) => void;
  onFilesChanged?: (files: import("@/lib/bulk-file-manager").BulkGeneratedFile[]) => void;
  onHarnessSection?: (payload: BulkHarnessSectionPayload) => void;
  isCancelled?: () => Promise<boolean>;
  skipRowAiseoAudit?: boolean;
  workflowSerpResearch?: BulkProcessingOptions["workflowSerpResearch"];
  workflowDfsArticleAudit?: BulkProcessingOptions["workflowDfsArticleAudit"];
  onArtifact?: (input: {
    stepKey: string;
    stepLabel: string;
    name: string;
    mime: string;
    content: string;
    resumePayload?: Record<string, unknown>;
  }) => Promise<void>;
}): Promise<PostCreatorBulkRunResult> {
  const {
    site,
    rows,
    wordPressPosting,
    schedule,
    startRowIndex = 0,
    priorUploadedPosts = [],
    resumeIntraRowPhase,
    clearMapsCache = true,
    onProgress,
    onFilesChanged,
    onHarnessSection,
    isCancelled,
    skipRowAiseoAudit,
    workflowSerpResearch,
    workflowDfsArticleAudit,
    onArtifact,
  } = args;
  const featuredImageType = schedule.featuredImage ? "ai-generated" : "google-maps";
  if (clearMapsCache) {
    clearGoogleMapsImageSessionCache();
  }
  const dataForSeoKey = loadDataForSEOApiKey()?.trim() || "";
  const openRouterKey = await resolveOpenRouterApiKeyForHarness();
  if (!dataForSeoKey) throw new Error("Add a DataForSEO API key in Settings.");

  const fileManager = new BulkFileManager();
  fileManager.setOnMutation(() => {
    onFilesChanged?.(fileManager.getAllFiles());
  });
  const connectedSite = { name: site.name, siteUrl: site.siteUrl, id: site.id };

  let wpInventoryRows = getBulkGenerationWpInventoryIfReady(site.id);
  if (!wpInventoryRows?.length) {
    const inv = await ensureBulkGenerationWpInventory(site);
    wpInventoryRows = inv.rows ?? [];
  }
  const wordPressPosts = await loadBlogPlayLinkablesForSite(site, wpInventoryRows ?? []);
  const wordPressPagesForOfferTable: ExtraTextInventoryLinkRow[] = wpInventoryRows?.length
    ? inventoryRowsToWordPressPagesForOffer(wpInventoryRows).map((row) => ({
        ...row,
        postType: "page" as const,
      }))
    : [];

  const storedSites = getStoredSites();
  const portfolioBlockedHosts = buildPortfolioBlockedHosts(storedSites, {
    excludeSiteId: site.id,
    excludeSiteUrl: site.siteUrl,
  });

  let linkPrefetchPromise: Promise<void> | undefined;
  const sitesToPost = buildSitesToPostFromPosting(wordPressPosting);
  if (wordPressPosting?.enabled && sitesToPost.length > 0) {
    linkPrefetchPromise = prefetchBulkWordPressLinkValidationForRun(sitesToPost);
  }

  const sapMapsMediaBank = createSapMapsMediaBank();
  const sapMapsEntityRowCounts = countSapMapsRowsByEntity(rows);

  const peerExcludedIds = new Set<string>();
  const peerExcludedUrls = new Set<string>();
  for (const entry of sitesToPost) {
    if (entry.site?.id) peerExcludedIds.add(entry.site.id);
    const url = entry.site?.siteUrl?.trim();
    if (url) peerExcludedUrls.add(normalizePeerSiteUrl(url));
  }
  if (site.id) peerExcludedIds.add(site.id);
  if (site.siteUrl) peerExcludedUrls.add(normalizePeerSiteUrl(site.siteUrl));
  const peerSitesForRun = storedSites.filter(
    (s) => !peerExcludedIds.has(s.id) && !peerExcludedUrls.has(normalizePeerSiteUrl(s.siteUrl)),
  );

  const postCreatorPhase = { current: "keyword" as IntraRowPhase };
  const uploadedPosts: PostCreatorUploadedPost[] = [...priorUploadedPosts];
  let lastEmittedProgress = "";
  const formatRowProgressMessage = (rowIndex: number, raw: string): string | null => {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const lower = trimmed.toLowerCase();
    if (lower.startsWith("harness ")) return null;
    const prefix = `Post ${rowIndex + 1}/${rows.length}: `;
    if (lower.startsWith(`post ${rowIndex + 1}/${rows.length}:`)) {
      return trimmed;
    }
    if (
      lower.includes("generating blog content") ||
      lower.includes("generating answer, overview") ||
      lower.includes("(parallel)")
    ) {
      return `${prefix}writing content`;
    }
    return `${prefix}${trimmed}`;
  };
  const bulkOptions: PostCreatorBulkOptions = {
    apiKey: dataForSeoKey,
    openRouterApiKey: openRouterKey,
    selectedModel: getResearchModel(site.id),
    featuredImageType,
    wordPressPosting,
    linkPrefetchPromise,
    reservedUploadSlugsBySite: new Map(),
    portfolioBlockedHosts: portfolioBlockedHosts.length > 0 ? portfolioBlockedHosts : undefined,
    sapMapsMediaBank,
    sapMapsEntityRowCounts,
    peerSites: peerSitesForRun.length > 0 ? peerSitesForRun : undefined,
    wordPressPagesForOfferTable:
      wordPressPagesForOfferTable.length > 0 ? wordPressPagesForOfferTable : undefined,
    workflowSerpResearch,
    workflowDfsArticleAudit,
    skipWikipediaLookup: true,
    skipRowAiseoAudit,
    postCreatorPhase,
    onProgress: (rowIndex, _total, status) => {
      const formatted = formatRowProgressMessage(rowIndex, status ?? "");
      if (!formatted || formatted === lastEmittedProgress) return;
      lastEmittedProgress = formatted;
      onProgress?.({
        rowIndex,
        totalRows: rows.length,
        message: formatted,
        progress: rows.length > 0 ? (rowIndex + 0.5) / rows.length : undefined,
        intraRowPhase: postCreatorPhase.current,
        harnessSectionIndex: bulkOptions.harnessSectionIndex,
        uploadedPosts,
      });
    },
    onError: (rowIndex, error) => {
      onProgress?.({
        rowIndex,
        totalRows: rows.length,
        message: error.message,
        intraRowPhase: postCreatorPhase.current,
        uploadedPosts,
      });
    },
    onHarnessSection: (payload) => {
      onHarnessSection?.(payload);
    },
  };

  let created = priorUploadedPosts.length;
  const urls: string[] = priorUploadedPosts.map((p) => p.url);
  const scheduledDates: string[] = priorUploadedPosts
    .map((p) => p.scheduledFor)
    .filter((d): d is string => Boolean(d));

  const controller = new AbortController();
  const rowCount = rows.length - startRowIndex;
  if (rowCount < 1) {
    return { created, failed: 0, urls, scheduledDates, uploadedPosts };
  }

  logger.start(
    `[Post Creator] Processing ${rowCount} row(s) for ${site.name} (start index ${startRowIndex})`,
    rows.slice(startRowIndex).map((r) => r.entity || r.title || r.keyword),
  );

  await runBulkRowsInParallel({
    rowCount,
    signal: controller.signal,
    runRow: async (offset) => {
      if (await isCancelled?.()) {
        controller.abort();
        throw new Error("Cancelled");
      }
      const i = startRowIndex + offset;
      const rowLabel = rows[i]?.entity?.trim() || rows[i]?.title?.trim() || rows[i]?.keyword?.trim() || `Row ${i + 1}`;
      logger.start(`[Post Creator] [${i + 1}/${rows.length}] Starting "${rowLabel}"`);
      const rowResumePhase =
        i === startRowIndex && resumeIntraRowPhase
          ? (resumeIntraRowPhase as IntraRowPhase)
          : undefined;
      if (i === startRowIndex && resumeIntraRowPhase && !INTRA_ROW_PHASE_ORDER.includes(rowResumePhase!)) {
        throw new Error(`Invalid resume intraRowPhase: ${resumeIntraRowPhase}`);
      }
      if (rowResumePhase) {
        postCreatorPhase.current = rowResumePhase;
        onProgress?.({
          rowIndex: i,
          totalRows: rows.length,
          message: `Post ${i + 1}/${rows.length}: resuming`,
          progress: i / rows.length,
          uploadedPosts,
          intraRowPhase: rowResumePhase,
        });
      }
      try {
        await processPostCreatorRow(
          i,
          rows.length,
          rows[i]!,
          bulkOptions,
          fileManager,
          connectedSite,
          wordPressPosts,
          rowResumePhase,
          onArtifact,
        );
        created += 1;
        const rowFiles = fileManager.getAllFiles().filter((f) => f.rowIndex === i);
        const wpFile = rowFiles.find(
          (f) => f.fileName.includes("wordpress") || f.content.includes('"link"') || f.content.includes('"post_url"'),
        );
        if (wpFile?.content) {
          const parsed = parseWordPressArtifact(wpFile.content);
          if (parsed) {
            const alreadyUploaded = uploadedPosts.some(
              (p) => p.url === parsed.url || (parsed.postId && p.postId === parsed.postId),
            );
            if (!alreadyUploaded) {
              uploadedPosts.push(parsed);
              urls.push(parsed.url);
              if (parsed.scheduledFor) scheduledDates.push(parsed.scheduledFor);
            }
            logger.success(`[Post Creator] [${i + 1}/${rows.length}] Published "${rowLabel}"`, parsed.url);
          } else {
            logger.success(`[Post Creator] [${i + 1}/${rows.length}] Completed "${rowLabel}"`);
          }
        } else {
          logger.success(`[Post Creator] [${i + 1}/${rows.length}] Completed "${rowLabel}"`);
        }
      } catch (err) {
        if (await isCancelled?.()) throw new Error("Cancelled");
        const message = err instanceof Error ? err.message : "Post failed";
        logger.error(`[Post Creator] [${i + 1}/${rows.length}] Failed "${rowLabel}": ${message}`, err);
        throw err instanceof Error ? err : new Error(`Post ${i + 1}/${rows.length}: ${message}`);
      }
      onFilesChanged?.(fileManager.getAllFiles());
    },
  });

  logger.done(`[Post Creator] Finished ${created}/${rows.length} row(s) for ${site.name}`, urls);
  return { created, failed: 0, urls, scheduledDates, uploadedPosts };
}
