/**
 * Build the full SEO data file map from the Render hub.
 * Shared by the Pulse CLI exporter and the data-repo .sync nightly runner.
 */

import fs from "node:fs";
import path from "node:path";
import { createHubClient, requireHubCredentials } from "./hub-client.mjs";
import { buildOneClient } from "./build-one-client.mjs";
import {
  assertNoSecretsInFiles,
  buildLlmsTxt,
  buildPortfolioSummaryMd,
  CATALOG_SCHEMA,
  clientSlugFromName,
  resolvePresetRange,
  stableStringify,
  stripFetchedAt,
} from "./transform.mjs";

const CONCURRENCY = 2;
const SCHEMA_VERSION = "1.0.0";
const PRESETS = ["last_7", "last_30", "last_90", "last_12_months"];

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

  const clientsWithArchive = catalogClients.filter((c) => c.siteArchive).length;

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
    siteArchive: {
      schemaPath: "schemas/site-archive-v1.schema.json",
      clientsWithArchive,
      pathPattern: "clients/<slug>/archive/",
    },
  };
  files.set("catalog.json", stableStringify(catalog));
  files.set("llms.txt", buildLlmsTxt(catalog));
  files.set("README.md", buildReadme(catalog));

  assertNoSecretsInFiles(files);
  return { files, catalog, clientCount: catalogClients.length };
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

\`clients/<slug>/\` contains \`SUMMARY.md\`, \`profile.json\`, Read API snapshots, daily JSONL timeseries, monthly rollups, PromptWatch snapshot, Local Grid scans, optional \`semrush/\` keyword archives, and optional \`archive/\` Wayback site backups.

## Semrush keyword archive

- \`semrush/manifest.json\` — totals + cumulative API units spent
- \`semrush/keywords/{us,ca}.jsonl\` — deduped keyword warehouse
- \`semrush/questions/{us,ca}.jsonl\` — FAQ / question keywords
- Local: \`npm run harvest:semrush-keywords\` from the Neo Pulse repo
- Monthly: GitHub Actions on day 2 (\`.github/workflows/monthly-semrush-archive.yml\`)

## Site archive (Wayback)

- \`clients/<slug>/archive/manifest.json\` — last pull status + counts
- \`clients/<slug>/archive/index.jsonl\` — compact item index
- \`clients/<slug>/archive/items/\` — latest Pulse-only records (zero ACF)
- \`clients/<slug>/archive/blobs/\` — content-addressed SHA-256 snapshots
- \`clients/<slug>/archive/revisions/\` — append-only per-item timelines
- \`clients/<slug>/archive/changes.jsonl\` — site-wide closed-loop changelog
- Local: \`npm run archive:sites\` from the Neo Pulse repo
- Nightly: GitHub Actions at 02:15 UTC (\`.github/workflows/nightly-site-archive.yml\`)

## Sync

- Local: \`npm run export:seo-data\` from the Neo Pulse repo
- Nightly: GitHub Actions at 00:45 UTC (\`.github/workflows/nightly-seo-sync.yml\`)
  1. Daily \`POST /sync\` for every site and source into hub MariaDB scratch
  2. Export + merge with committed JSONL history
  3. Commit and push
  4. Wipe hub scratch (only after push succeeds)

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
