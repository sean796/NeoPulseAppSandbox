/**
 * Per-client SEO data file builder with history-preserving merges.
 */

import {
  boundsFromDailyRows,
  loadExistingJson,
  loadExistingJsonl,
  mergeDailyRows,
  mergeLocalGridIndex,
  mergeMonthlySummaryRows,
  preferPromptwatchSnapshot,
  omitUnusableSnapshotSections,
  preferWiderSnapshot,
} from "./daily-sync-merge.mjs";
import {
  boundsFromSyncSources,
  buildClientSummaryMd,
  clientPaths,
  extractPromptwatchSnapshot,
  ga4DailyRows,
  gscDailyRows,
  hostFromUrl,
  listMonthsInclusive,
  mergeMonthlySummaries,
  promptwatchDailyRows,
  resolvePresetRange,
  rollupGa4Monthly,
  rollupGscMonthly,
  sanitizeProfile,
  stableStringify,
  stripDataImageUrls,
  stripFetchedAt,
  toJsonl,
} from "./transform.mjs";

/**
 * @param {object} hub
 * @param {{ siteId: string, name: string, slug: string, sources: object, prop: object }} site
 * @param {{ existingRoot: string|null, fullMonths: boolean, log: (m: string) => void }} opts
 */
export async function buildOneClient(hub, site, opts) {
  const paths = clientPaths(site.slug);
  const syncBounds = boundsFromSyncSources(site.sources);

  const range7 = resolvePresetRange("last_7");
  const range30 = resolvePresetRange("last_30");
  const range90 = resolvePresetRange("last_90");
  const range12 = resolvePresetRange("last_12_months");
  const [snap7Raw, snap30Raw, snap90Raw, snap12Raw] = await Promise.all([
    hub.getClient({
      siteId: site.siteId,
      preset: "custom",
      startDate: range7.startDate,
      endDate: range7.endDate,
      tab: "all",
    }),
    hub.getClient({
      siteId: site.siteId,
      preset: "custom",
      startDate: range30.startDate,
      endDate: range30.endDate,
      tab: "all",
    }),
    hub.getClient({
      siteId: site.siteId,
      preset: "custom",
      startDate: range90.startDate,
      endDate: range90.endDate,
      tab: "all",
    }),
    hub.getClient({
      siteId: site.siteId,
      preset: "custom",
      startDate: range12.startDate,
      endDate: range12.endDate,
      tab: "all",
    }),
  ]);

  const snap7 = omitUnusableSnapshotSections(
    preferWiderSnapshot(loadExistingJson(opts.existingRoot, paths.snapshots.last_7), snap7Raw, 7),
  );
  const snap30 = omitUnusableSnapshotSections(
    preferWiderSnapshot(loadExistingJson(opts.existingRoot, paths.snapshots.last_30), snap30Raw, 30),
  );
  const snap90 = omitUnusableSnapshotSections(
    preferWiderSnapshot(loadExistingJson(opts.existingRoot, paths.snapshots.last_90), snap90Raw, 90),
  );
  const snap12 = omitUnusableSnapshotSections(
    preferWiderSnapshot(
      loadExistingJson(opts.existingRoot, paths.snapshots.last_12_months),
      snap12Raw,
      365,
    ),
  );

  let historySnap = snap12Raw;
  if (syncBounds.minDate && syncBounds.maxDate) {
    const spanDays =
      (Date.parse(`${syncBounds.maxDate}T00:00:00Z`) -
        Date.parse(`${syncBounds.minDate}T00:00:00Z`)) /
      86400000;
    if (spanDays > 400) {
      opts.log(`  full-range timeseries ${syncBounds.minDate}..${syncBounds.maxDate}`);
      historySnap = await hub.getClient({
        siteId: site.siteId,
        preset: "custom",
        startDate: syncBounds.minDate,
        endDate: syncBounds.maxDate,
        tab: "all",
      });
    }
  }

  const ga4Rows = mergeDailyRows(
    loadExistingJsonl(opts.existingRoot, paths.timeseries.ga4),
    ga4DailyRows(historySnap),
  );
  const gscRows = mergeDailyRows(
    loadExistingJsonl(opts.existingRoot, paths.timeseries.gsc),
    gscDailyRows(historySnap),
  );
  const pwRows = mergeDailyRows(
    loadExistingJsonl(opts.existingRoot, paths.timeseries.promptwatch),
    promptwatchDailyRows(historySnap),
  );

  const dailyBounds = boundsFromDailyRows(ga4Rows, gscRows, pwRows);
  const calendarBounds = {
    minDate: minDate(syncBounds.minDate, dailyBounds.minDate),
    maxDate: maxDate(syncBounds.maxDate, dailyBounds.maxDate),
    bySource: syncBounds.bySource,
  };

  const months = listMonthsInclusive(
    calendarBounds.minDate || snap12?.period?.startDate || "",
    calendarBounds.maxDate || snap12?.period?.endDate || "",
  );

  const { ndusMonths, keywordMonths, existingSummary } = await loadMonthlySlices(
    hub,
    site,
    opts,
    paths,
    months,
  );

  const monthlySummary = mergeMonthlySummaryRows(
    existingSummary,
    mergeMonthlySummaries(
      rollupGa4Monthly(ga4Rows),
      rollupGscMonthly(gscRows),
      ndusMonths,
    ),
  );

  const { localGridIndex, scanDocs } = await loadLocalGrid(hub, site, opts, paths);

  const pwSnapshot = preferPromptwatchSnapshot(
    loadExistingJson(opts.existingRoot, paths.promptwatchSnapshot),
    extractPromptwatchSnapshot(snap30),
  );

  const profile = {
    ...sanitizeProfile(
      {
        ...site.prop,
        id: site.siteId,
        name: site.name,
        slug: site.slug,
        siteUrl: site.prop.siteUrl || snap30?.site?.siteUrl || "",
        domain: hostFromUrl(site.prop.siteUrl || snap30?.site?.siteUrl || ""),
      },
      site.slug,
    ),
    calendarBounds,
    syncStatus: site.sources,
  };

  /** @type {Map<string, string>} */
  const files = new Map();
  files.set(paths.profile, stableStringify(profile));
  files.set(paths.snapshots.last_7, stableStringify(stripFetchedAt(snap7)));
  files.set(paths.snapshots.last_30, stableStringify(stripFetchedAt(snap30)));
  files.set(paths.snapshots.last_90, stableStringify(stripFetchedAt(snap90)));
  files.set(paths.snapshots.last_12_months, stableStringify(stripFetchedAt(snap12)));
  files.set(paths.timeseries.ga4, toJsonl(ga4Rows, (r) => String(r.date || "")));
  files.set(paths.timeseries.gsc, toJsonl(gscRows, (r) => String(r.date || "")));
  files.set(paths.timeseries.promptwatch, toJsonl(pwRows, (r) => String(r.date || "")));
  files.set(paths.monthly.summary, toJsonl(monthlySummary, (r) => String(r.month || "")));
  files.set(
    paths.monthly.gscTopKeywords,
    toJsonl(
      keywordMonths.filter(Boolean),
      (r) => String(r.month || ""),
    ),
  );
  files.set(paths.promptwatchSnapshot, stableStringify(pwSnapshot));
  files.set(paths.localGridIndex, stableStringify(localGridIndex));
  for (const [scanId, doc] of scanDocs) {
    files.set(`${paths.localGridScansDir}/${scanId}.json`, stableStringify(doc));
  }
  const archiveManifest = opts.existingRoot
    ? loadExistingJson(opts.existingRoot, paths.archive.manifest)
    : null;

  files.set(
    paths.summary,
    buildClientSummaryMd({
      profile,
      snap30,
      snap90,
      snap12,
      localGridIndex,
      calendarBounds,
      archiveManifest,
    }),
  );

  return {
    files,
    catalogEntry: {
      slug: site.slug,
      name: site.name,
      siteId: site.siteId,
      domain: profile.domain || "",
      calendarBounds,
      syncStatus: site.sources,
      paths,
      siteArchive: archiveManifest
        ? {
            manifestPath: paths.archive.manifest,
            lastPulledAt: archiveManifest.lastPulledAt || null,
            lastPullStatus: archiveManifest.lastPullStatus || null,
            totalItems: archiveManifest.totalItems ?? null,
          }
        : null,
    },
  };
}

/**
 * @param {object} hub
 * @param {{ siteId: string }} site
 * @param {{ existingRoot: string|null, fullMonths: boolean }} opts
 * @param {ReturnType<typeof clientPaths>} paths
 * @param {Array<{ month: string, startDate: string, endDate: string }>} months
 */
async function loadMonthlySlices(hub, site, opts, paths, months) {
  const ndusMonths = [];
  const keywordMonths = [];
  const existingKeywords = loadExistingJsonl(
    opts.existingRoot,
    paths.monthly.gscTopKeywords,
  );
  const existingByMonth = new Map(existingKeywords.map((r) => [r.month, r]));
  const existingSummary = loadExistingJsonl(opts.existingRoot, paths.monthly.summary);
  const existingSummaryByMonth = new Map(existingSummary.map((r) => [r.month, r]));
  const recentMonthKeys = new Set(months.slice(-2).map((m) => m.month));

  for (const m of months) {
    const haveExistingNdus = Boolean(existingSummaryByMonth.get(m.month)?.ndus);
    const needNdus = opts.fullMonths || recentMonthKeys.has(m.month) || !haveExistingNdus;
    const needKeywords =
      opts.fullMonths || recentMonthKeys.has(m.month) || !existingByMonth.has(m.month);

    if (!needNdus && !needKeywords) {
      const prev = existingSummaryByMonth.get(m.month);
      if (prev?.ndus) ndusMonths.push({ month: m.month, ndus: prev.ndus });
      keywordMonths.push(existingByMonth.get(m.month));
      continue;
    }

    const monthSnap = await hub.getClient({
      siteId: site.siteId,
      preset: "custom",
      startDate: m.startDate,
      endDate: m.endDate,
      sections: needKeywords ? "ndusLeads,gsc" : "ndusLeads",
    });
    if (needNdus) {
      const ndus = monthSnap?.ndusLeads;
      const by = ndus?.primary?.by_source || {};
      ndusMonths.push({
        month: m.month,
        ndus: {
          organicLeads: by.google_organic ?? 0,
          gbpLeads: by.google_business ?? 0,
          spam: ndus?.primary?.spam ?? 0,
          leads: ndus?.primary?.leads ?? 0,
          byForm: ndus?.primary?.by_form || {},
          skipped: Boolean(ndus?.skipped),
        },
      });
    } else {
      const prev = existingSummaryByMonth.get(m.month);
      if (prev?.ndus) ndusMonths.push({ month: m.month, ndus: prev.ndus });
    }
    if (needKeywords) {
      keywordMonths.push({
        month: m.month,
        startDate: m.startDate,
        endDate: m.endDate,
        topKeywords: monthSnap?.gsc?.stats?.topKeywords || [],
        skipped: Boolean(monthSnap?.gsc?.skipped),
      });
    } else {
      keywordMonths.push(existingByMonth.get(m.month));
    }
  }

  return { ndusMonths, keywordMonths, existingSummary };
}

/**
 * @param {object} hub
 * @param {{ siteId: string }} site
 * @param {{ existingRoot: string|null, log: (m: string) => void }} opts
 * @param {ReturnType<typeof clientPaths>} paths
 */
async function loadLocalGrid(hub, site, opts, paths) {
  /** @type {Map<string, object>} */
  const scanDocs = new Map();
  const existingGrid = loadExistingJson(opts.existingRoot, paths.localGridIndex) || { scans: [] };
  let localGridIndex = { scans: [] };

  try {
    const hist = await hub.getLocalGridHistory(site.siteId);
    const fresh = { scans: Array.isArray(hist.scans) ? hist.scans : [] };
    localGridIndex = mergeLocalGridIndex(existingGrid, fresh);
    for (const summary of localGridIndex.scans) {
      const scanId = String(summary.scanId || "");
      if (!scanId) continue;
      const existingScan = loadExistingJson(
        opts.existingRoot,
        `${paths.localGridScansDir}/${scanId}.json`,
      );
      if (existingScan && !fresh.scans.some((s) => String(s.scanId) === scanId)) {
        scanDocs.set(scanId, existingScan);
        continue;
      }
      try {
        const loaded = await hub.getLocalGridScan(site.siteId, scanId);
        if (loaded.scan) {
          scanDocs.set(scanId, /** @type {object} */ (stripDataImageUrls(loaded.scan)));
        } else if (existingScan) {
          scanDocs.set(scanId, existingScan);
        }
      } catch (err) {
        if (existingScan) scanDocs.set(scanId, existingScan);
        else opts.log(`  local-grid scan ${scanId}: ${err.message || err}`);
      }
    }
  } catch (err) {
    localGridIndex = mergeLocalGridIndex(existingGrid, { scans: [] });
    for (const summary of localGridIndex.scans || []) {
      const scanId = String(summary.scanId || "");
      if (!scanId) continue;
      const existingScan = loadExistingJson(
        opts.existingRoot,
        `${paths.localGridScansDir}/${scanId}.json`,
      );
      if (existingScan) scanDocs.set(scanId, existingScan);
    }
    opts.log(`  local-grid history: ${err.message || err}`);
  }

  return { localGridIndex, scanDocs };
}

/** @param {string|null} a @param {string|null} b */
function minDate(a, b) {
  if (!a) return b;
  if (!b) return a;
  return a < b ? a : b;
}

/** @param {string|null} a @param {string|null} b */
function maxDate(a, b) {
  if (!a) return b;
  if (!b) return a;
  return a > b ? a : b;
}
