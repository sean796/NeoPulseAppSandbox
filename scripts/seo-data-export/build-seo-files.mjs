/**
 * Build the full SEO data file map from the Render hub.
 * Shared by the Pulse CLI exporter and the data-repo .sync nightly runner.
 */

import fs from "node:fs";
import path from "node:path";
import { createHubClient, requireHubCredentials } from "./hub-client.mjs";
import {
  assertNoSecretsInFiles,
  boundsFromSyncSources,
  buildClientSummaryMd,
  buildLlmsTxt,
  buildPortfolioSummaryMd,
  CATALOG_SCHEMA,
  clientPaths,
  clientSlugFromName,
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

const CONCURRENCY = 2;
const SCHEMA_VERSION = "1.0.0";
const PRESETS = ["last_30", "last_90", "last_12_months"];

/**
 * @param {{
 *   env?: NodeJS.ProcessEnv,
 *   existingRoot?: string|null,
 *   fullMonths?: boolean,
 *   siteFilter?: string|null,
 *   onProgress?: (msg: string) => void,
 * }} [opts]
 * @returns {Promise<{ files: Map<string, string>, catalog: object, clientCount: number }>}
 */
export async function buildSeoDataFiles(opts = {}) {
  const env = opts.env || process.env;
  const log = opts.onProgress || ((msg) => console.log(msg));
  const creds = requireHubCredentials(env);
  const hub = createHubClient(creds);

  log(`hub=${creds.hubBase}`);
  const range30 = resolvePresetRange("last_30");
  const range90 = resolvePresetRange("last_90");
  const range12 = resolvePresetRange("last_12_months");
  const [schemaDoc, syncStatus, properties, accounts30] = await Promise.all([
    hub.getSchema(),
    hub.getSyncStatus(),
    hub.getProperties(),
    hub.getAccounts({
      preset: "custom",
      startDate: range30.startDate,
      endDate: range30.endDate,
    }),
  ]);

  const syncSites = Array.isArray(syncStatus.sites) ? syncStatus.sites : [];
  if (!syncSites.length) {
    throw new Error("sync-status returned zero sites; aborting before write");
  }
  const accountList = Array.isArray(accounts30.accounts) ? accounts30.accounts : [];
  if (!accountList.length) {
    throw new Error("v1/accounts returned zero accounts; aborting before write");
  }

  const propsById = new Map();
  for (const site of properties.sites || []) {
    if (site?.id) propsById.set(String(site.id), site);
  }

  let sites = syncSites.map((s) => {
    const prop = propsById.get(String(s.siteId)) || {};
    const slug = s.slug || clientSlugFromName(s.name || prop.name || "");
    return {
      siteId: String(s.siteId),
      name: s.name || prop.name || slug,
      slug,
      sources: s.sources || {},
      prop,
    };
  });

  if (opts.siteFilter) {
    const f = opts.siteFilter.toLowerCase();
    sites = sites.filter((s) => s.slug === f || s.siteId === f || s.name.toLowerCase() === f);
    if (!sites.length) {
      throw new Error(`No site matched --site=${opts.siteFilter}`);
    }
  }

  log(`sites=${sites.length}`);

  const [accounts90, accounts12] = await Promise.all([
    hub.getAccounts({
      preset: "custom",
      startDate: range90.startDate,
      endDate: range90.endDate,
    }),
    hub.getAccounts({
      preset: "custom",
      startDate: range12.startDate,
      endDate: range12.endDate,
    }),
  ]);

  /** @type {Map<string, string>} */
  const files = new Map();
  if (schemaDoc) {
    files.set(
      "schemas/white-label-v1.schema.json",
      stableStringify(stripFetchedAt(schemaDoc)),
    );
  } else {
    log("warn: hub /v1/schema returned 404; writing catalog schema only");
    files.set(
      "schemas/white-label-v1.schema.json",
      stableStringify({
        ok: false,
        error: "Hub GET /api/organic-dashboard/white-label/v1/schema returned 404 on export.",
        hubBase: creds.hubBase,
        notedAt: new Date().toISOString(),
      }),
    );
  }
  files.set("schemas/catalog.schema.json", stableStringify(CATALOG_SCHEMA));
  files.set(
    "portfolio/latest.json",
    stableStringify(
      stripFetchedAt({
        last_30: accounts30,
        last_90: accounts90,
        last_12_months: accounts12,
      }),
    ),
  );
  files.set("portfolio/summary.md", buildPortfolioSummaryMd(accounts30));

  /** @type {Array<object>} */
  const catalogClients = [];

  await mapPool(sites, CONCURRENCY, async (site) => {
    log(`\n${site.name} (${site.slug})`);
    const built = await buildOneClient(hub, site, {
      existingRoot: opts.existingRoot || null,
      fullMonths: Boolean(opts.fullMonths),
      log,
    });
    for (const [rel, content] of built.files) {
      files.set(rel, content);
    }
    catalogClients.push(built.catalogEntry);
  });

  catalogClients.sort((a, b) => String(a.slug).localeCompare(String(b.slug)));

  /** Preserve existing Semrush archive pointer in catalog when present on disk. */
  let semrushManifest = null;
  if (opts.existingRoot) {
    const semPath = path.join(opts.existingRoot, "semrush", "manifest.json");
    if (fs.existsSync(semPath)) {
      try {
        semrushManifest = JSON.parse(fs.readFileSync(semPath, "utf8"));
      } catch {
        semrushManifest = null;
      }
    }
  }

  const catalog = {
    schemaVersion: SCHEMA_VERSION,
    generatedAt: new Date().toISOString(),
    hubBase: creds.hubBase,
    presets: PRESETS,
    clients: catalogClients,
    semrushArchive: semrushManifest
      ? {
          manifestPath: "semrush/manifest.json",
          schemaPath: "schemas/semrush-archive-v1.schema.json",
          generatedAt: semrushManifest.generatedAt || null,
          totals: semrushManifest.totals || null,
        }
      : null,
  };
  files.set("catalog.json", stableStringify(catalog));
  files.set("llms.txt", buildLlmsTxt(catalog));
  files.set("README.md", buildReadme(catalog));

  // Do not overwrite existing semrush/ trees from the hub exporter.
  assertNoSecretsInFiles(files);
  return { files, catalog, clientCount: catalogClients.length };
}

/**
 * @param {ReturnType<typeof createHubClient>} hub
 * @param {{ siteId: string, name: string, slug: string, sources: object, prop: object }} site
 * @param {{ existingRoot: string|null, fullMonths: boolean, log: (m: string) => void }} opts
 */
async function buildOneClient(hub, site, opts) {
  const paths = clientPaths(site.slug);
  const calendarBounds = boundsFromSyncSources(site.sources);

  // Resolve preset windows locally and request custom ranges. Live hub has been
  // observed ignoring preset=last_* query params (always returning last_7).
  const range30 = resolvePresetRange("last_30");
  const range90 = resolvePresetRange("last_90");
  const range12 = resolvePresetRange("last_12_months");
  const [snap30, snap90, snap12] = await Promise.all([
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

  let historySnap = snap12;
  if (calendarBounds.minDate && calendarBounds.maxDate) {
    const spanDays =
      (Date.parse(`${calendarBounds.maxDate}T00:00:00Z`) -
        Date.parse(`${calendarBounds.minDate}T00:00:00Z`)) /
      86400000;
    // Prefer an explicit full-range pull when history exceeds the 12-month preset.
    if (spanDays > 400) {
      opts.log(`  full-range timeseries ${calendarBounds.minDate}..${calendarBounds.maxDate}`);
      historySnap = await hub.getClient({
        siteId: site.siteId,
        preset: "custom",
        startDate: calendarBounds.minDate,
        endDate: calendarBounds.maxDate,
        tab: "all",
      });
    }
  }

  const ga4Rows = ga4DailyRows(historySnap);
  const gscRows = gscDailyRows(historySnap);
  const pwRows = promptwatchDailyRows(historySnap);

  const months = listMonthsInclusive(
    calendarBounds.minDate || snap12?.period?.startDate || "",
    calendarBounds.maxDate || snap12?.period?.endDate || "",
  );

  const ndusMonths = [];
  const keywordMonths = [];
  const existingKeywords = loadExistingJsonl(
    opts.existingRoot,
    paths.monthly.gscTopKeywords,
  );
  const existingByMonth = new Map(existingKeywords.map((r) => [r.month, r]));

  const recentMonthKeys = new Set(months.slice(-2).map((m) => m.month));
  for (const m of months) {
    const needKeywords = opts.fullMonths || recentMonthKeys.has(m.month) || !existingByMonth.has(m.month);
    const monthSnap = await hub.getClient({
      siteId: site.siteId,
      preset: "custom",
      startDate: m.startDate,
      endDate: m.endDate,
      sections: needKeywords ? "ndusLeads,gsc" : "ndusLeads",
    });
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

  const monthlySummary = mergeMonthlySummaries(
    rollupGa4Monthly(ga4Rows),
    rollupGscMonthly(gscRows),
    ndusMonths,
  );

  let localGridIndex = { scans: [] };
  /** @type {Map<string, object>} */
  const scanDocs = new Map();
  try {
    const hist = await hub.getLocalGridHistory(site.siteId);
    const scans = Array.isArray(hist.scans) ? hist.scans : [];
    localGridIndex = { scans };
    for (const summary of scans) {
      const scanId = String(summary.scanId || "");
      if (!scanId) continue;
      try {
        const loaded = await hub.getLocalGridScan(site.siteId, scanId);
        if (loaded.scan) {
          scanDocs.set(scanId, /** @type {object} */ (stripDataImageUrls(loaded.scan)));
        }
      } catch (err) {
        opts.log(`  local-grid scan ${scanId}: ${err.message || err}`);
      }
    }
  } catch (err) {
    opts.log(`  local-grid history: ${err.message || err}`);
  }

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
  files.set(
    paths.promptwatchSnapshot,
    stableStringify(extractPromptwatchSnapshot(snap30)),
  );
  files.set(paths.localGridIndex, stableStringify(localGridIndex));
  for (const [scanId, doc] of scanDocs) {
    files.set(`${paths.localGridScansDir}/${scanId}.json`, stableStringify(doc));
  }
  files.set(
    paths.summary,
    buildClientSummaryMd({
      profile,
      snap30,
      snap90,
      snap12,
      localGridIndex,
      calendarBounds,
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
    },
  };
}

/**
 * @param {string|null} root
 * @param {string} rel
 * @returns {Array<object>}
 */
function loadExistingJsonl(root, rel) {
  if (!root) return [];
  const abs = path.join(root, rel);
  if (!fs.existsSync(abs)) return [];
  const lines = fs.readFileSync(abs, "utf8").split(/\r?\n/).filter(Boolean);
  /** @type {Array<object>} */
  const out = [];
  for (const line of lines) {
    try {
      out.push(JSON.parse(line));
    } catch {
      // skip bad line
    }
  }
  return out;
}

/**
 * @param {object} catalog
 * @returns {string}
 */
function buildReadme(catalog) {
  return `# Neo Pulse SEO Data

Private, agent-optimized mirror of client SEO and AI visibility data from \`pulse-host-wp-hub\`.

## Start here

- [\`llms.txt\`](llms.txt) — agent file map
- [\`catalog.json\`](catalog.json) — client directory + paths
- [\`portfolio/summary.md\`](portfolio/summary.md) — agency overview
- [\`schemas/white-label-v1.schema.json\`](schemas/white-label-v1.schema.json) — Read API schema

## Per client

\`clients/<slug>/\` contains \`SUMMARY.md\`, \`profile.json\`, Read API snapshots, daily JSONL timeseries, monthly rollups, PromptWatch snapshot, Local Grid scans, and optional \`semrush/\` keyword archives.

## Semrush keyword archive

- \`semrush/manifest.json\` — totals + cumulative API units spent
- \`semrush/keywords/{us,ca}.jsonl\` — deduped keyword warehouse
- \`semrush/questions/{us,ca}.jsonl\` — FAQ / question keywords
- Local: \`npm run harvest:semrush-keywords\` from the Neo Pulse repo
- Monthly: GitHub Actions on day 2 (\`.github/workflows/monthly-semrush-archive.yml\`)

## Sync

- Local: \`npm run export:seo-data\` from the Neo Pulse repo
- Nightly: GitHub Actions at 00:45 UTC (\`.github/workflows/nightly-seo-sync.yml\`)

Schema version: ${catalog.schemaVersion}
Generated: ${catalog.generatedAt}
Clients: ${catalog.clients?.length ?? 0}
`;
}

/**
 * @param {Array<T>} items
 * @param {number} concurrency
 * @param {(item: T, index: number) => Promise<void>} fn
 * @template T
 */
async function mapPool(items, concurrency, fn) {
  let i = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++;
      await fn(items[idx], idx);
    }
  });
  await Promise.all(workers);
}

/**
 * @param {string} root
 * @param {Map<string, string>} files
 */
export function writeFileMap(root, files) {
  for (const [rel, content] of files) {
    const abs = path.join(root, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content, "utf8");
  }
}
