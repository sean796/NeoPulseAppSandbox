/**
 * Entities package fill: locations grid, entity CSV for the gap, then create SAP pages.
 * Does not touch the open UI. Uses the client record from the client URL.
 */
import type { WordPressSite } from "@/components/integrations/types";
import { fetchWordPressSitesMirror } from "@/components/integrations/storage-server-sync";
import { wordPressSiteHostKey } from "@/lib/wordpress-site-host-key";
import { resolveOpenRouterApiKeyForHarness } from "@/lib/openrouter-api-key-resolve";
import {
  fetchLocalGridHistory,
  fetchLocalGridScanById,
} from "@/lib/local-grid-studio/local-grid-api";
import { serializeLocalGridScanToCsv } from "@/lib/local-grid-studio/local-grid-csv";
import { resolvePropertyPrimaryLocalKeyword } from "@/lib/local-grid-studio/resolve-property-primary-local-keyword";
import {
  buildEntityBulkCsvContent,
  generateEntityLocationsGrid,
  hydrateEntityPageRows,
} from "@/lib/entity-page-creator/entity-page-creator-pipeline";
import {
  buildEntityPageCreatorWordPressPosting,
  resolveEntityPageCreatorSchedule,
} from "@/lib/entity-page-creator/entity-page-creator-schedule";
import { ensureEntityPageCreatorPayload } from "@/lib/entity-page-creator/entity-page-creator-defaults";
import { runPostCreatorBulkRows } from "@/lib/post-creator/post-creator-bulk-runner";
import type { PostCreatorUploadedPost } from "@/lib/post-creator/post-creator-agent-harness";
import { loadBulkSitemapInventoryForSite } from "@/lib/bulk/bulk-sitemap-inventory-session";
import { resolveEntitySitemapUrlForRow } from "@/lib/competitor-research/competitor-entity-sitemap";
import type { EntityPageCreatorExecutionPayload } from "@/lib/tasks-types";
import { assertConfiguredEntityRowCount } from "@/lib/local-analysis/entity-ad-group-budget";
import { logger } from "@/lib/logger";

function nextMonthStartYmd(now = new Date()): string {
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  const year = m === 12 ? y + 1 : y;
  const month = m === 12 ? 1 : m + 1;
  return `${year}-${String(month).padStart(2, "0")}-01`;
}

export type EntitiesPackageFillResult = {
  created: number;
  failed: number;
  urls: string[];
  uploadedPosts: PostCreatorUploadedPost[];
  entityPageCount: number;
  bulkCsv: string;
};

async function savedSiteForPackageFill(site: WordPressSite): Promise<WordPressSite> {
  const mirror = await fetchWordPressSitesMirror();
  if (!mirror.ok) {
    if (site.entitySitemapUrl?.trim()) return site;
    throw new Error("Could not load the saved site record for this client.");
  }
  const host = wordPressSiteHostKey(site.siteUrl);
  const saved =
    mirror.sites.find((row) => row.id === site.id) ??
    (host ? mirror.sites.find((row) => wordPressSiteHostKey(row.siteUrl) === host) : undefined);
  if (!saved) {
    if (site.entitySitemapUrl?.trim()) return site;
    throw new Error("Could not load the saved site record for this client.");
  }
  return {
    ...site,
    ...saved,
    username: saved.username?.trim() || site.username,
    appPassword: saved.appPassword?.trim() || site.appPassword,
  };
}

export async function runEntitiesPackageFillJob(args: {
  site: WordPressSite;
  entityPageCount: number;
  publishTime?: string;
  signal?: AbortSignal;
  onProgress?: (step: string, progress: number) => void;
  onUploadedPosts?: (posts: PostCreatorUploadedPost[]) => void;
}): Promise<EntitiesPackageFillResult> {
  const entityPageCount = Math.max(1, Math.floor(Number(args.entityPageCount) || 0));
  if (!args.site?.id?.trim()) {
    throw new Error("Client from client URL is required.");
  }
  const savedSite = await savedSiteForPackageFill(args.site);
  const entitySitemapUrl = resolveEntitySitemapUrlForRow(savedSite, {})?.trim() || "";
  if (!entitySitemapUrl) {
    throw new Error("SAP sitemap is not configured for this site.");
  }
  const site = { ...savedSite, entitySitemapUrl };
  if (args.signal?.aborted) {
    throw new Error("Cancelled");
  }

  const keyword = resolvePropertyPrimaryLocalKeyword(site, site.primaryLocalKeyword);
  if (!keyword.trim()) {
    throw new Error(
      "Set Primary keyword on the property profile before running the entities package fill.",
    );
  }

  const report = (step: string, progress: number) => {
    args.onProgress?.(step.trim(), progress);
  };

  report("Loading last saved grid scan", 10);
  logger.start(
    `[Entities package fill] Starting for ${site.name} (${entityPageCount} service-area pages)`,
  );
  const history = await fetchLocalGridHistory(site.id);
  const latestEntry = [...history].sort((a, b) =>
    (b.scanDateIso || "").localeCompare(a.scanDateIso || ""),
  )[0];
  if (!latestEntry?.scanId) {
    throw new Error("No saved Local Grid scan found for this site. Run a Local Grid scan first.");
  }
  const savedScan = await fetchLocalGridScanById(site.id, latestEntry.scanId);
  if (!savedScan) {
    throw new Error("Could not load the last saved Local Grid scan for this site.");
  }
  const gridCsvContent = serializeLocalGridScanToCsv(savedScan);
  if (!gridCsvContent.trim()) {
    throw new Error("Last saved Local Grid scan CSV is empty.");
  }
  logger.info(
    `[Entities package fill] Loaded grid scan ${latestEntry.scanId} (${latestEntry.scanDateIso || "unknown date"}) for "${keyword.trim()}"`,
  );
  report("Using last saved grid scan", 25);

  if (args.signal?.aborted) {
    throw new Error("Cancelled");
  }

  const monthStart = nextMonthStartYmd();
  const publishTime =
    typeof args.publishTime === "string" && /^\d{2}:\d{2}$/.test(args.publishTime.trim())
      ? args.publishTime.trim()
      : "09:00";

  const payload = ensureEntityPageCreatorPayload({
    locationSource: "grid",
    entityUseEditorialPackage: false,
    entityPageCount,
    postCount: entityPageCount,
    focusKeyword: keyword.trim(),
    sitemapType: "entity",
    featuredImage: false,
    postDestination: "wordpress",
    scheduleFrequency: "custom",
    scheduleStartDateOption: "custom",
    scheduleCustomStartDate: monthStart,
    scheduleStartDay: 1,
    scheduleStartTime: publishTime,
    scheduleTimesPerMonth: entityPageCount,
    scheduleCustomInterval: entityPageCount,
    scheduleStaggerOptimized: true,
    targetBucket: "sap",
    saveLocalArchive: true,
  } satisfies EntityPageCreatorExecutionPayload);

  report("Building entity CSV from grid", 30);
  const apiKey = await resolveOpenRouterApiKeyForHarness();
  const locationResult = await generateEntityLocationsGrid({
    site,
    payload,
    apiKey,
    gridCsvText: gridCsvContent,
    gridKeyword: keyword.trim(),
    onProgress: (p) => {
      report(
        p.phase,
        p.completed != null && p.total
          ? 30 + Math.floor((p.completed / p.total) * 20)
          : 35,
      );
    },
  });
  assertConfiguredEntityRowCount(locationResult.rows.length, entityPageCount, "Entity generator");

  if (args.signal?.aborted) {
    throw new Error("Cancelled");
  }

  report("Hydrating entity rows", 55);
  const hydratedRows = await hydrateEntityPageRows({
    site,
    payload,
    apiKey,
    rows: locationResult.rows,
    clusterWikipedia: locationResult.clusterWikipedia,
    gridLocations: locationResult.gridLocations,
    onProgress: (p) => {
      report(
        p.phase,
        p.completed != null && p.total
          ? 55 + Math.floor((p.completed / p.total) * 15)
          : 60,
      );
    },
  });
  assertConfiguredEntityRowCount(hydratedRows.length, entityPageCount, "Entity page creator");

  const bulkCsv = buildEntityBulkCsvContent(hydratedRows);
  const schedule = resolveEntityPageCreatorSchedule(payload);
  const wordPressPosting = buildEntityPageCreatorWordPressPosting(site, hydratedRows.length, payload);

  let inventoryContext;
  try {
    inventoryContext = await loadBulkSitemapInventoryForSite(site);
  } catch {
    inventoryContext = undefined;
  }

  if (args.signal?.aborted) {
    throw new Error("Cancelled");
  }

  report("Creating service-area pages", 75);
  logger.info(`[Entities package fill] Creating ${hydratedRows.length} service-area pages`, hydratedRows.map((r) => r.entity || r.title));
  const bulk = await runPostCreatorBulkRows({
    site,
    rows: hydratedRows,
    wordPressPosting,
    schedule,
    inventoryContext,
    skipRowAiseoAudit: true,
    isCancelled: async () => Boolean(args.signal?.aborted),
    onProgress: (p) => {
      const pct = 75 + Math.floor((24 * (p.rowIndex + 1)) / Math.max(1, p.totalRows));
      report(p.message || `Entity page ${p.rowIndex + 1}/${p.totalRows}`, Math.min(99, pct));
      if (p.uploadedPosts?.length) args.onUploadedPosts?.(p.uploadedPosts);
    },
  });

  if (bulk.created < entityPageCount) {
    throw new Error(
      `Entities package fill created ${bulk.created}/${entityPageCount} service-area pages.`,
    );
  }

  logger.done(`[Entities package fill] Finished ${bulk.created}/${entityPageCount} pages for ${site.name}`, bulk.urls);
  return {
    created: bulk.created,
    failed: bulk.failed,
    urls: bulk.urls,
    uploadedPosts: bulk.uploadedPosts,
    entityPageCount,
    bulkCsv,
  };
}
