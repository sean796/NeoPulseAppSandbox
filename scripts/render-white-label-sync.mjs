#!/usr/bin/env node
/**
 * Nightly White Label pipeline for Render Cron:
 *   1) Sync APIs into MariaDB scratch
 *   2) Export scratch + Local Grid into neodigitalca/neo-pulse-seo-data
 *   3) Wipe MariaDB warehouse + Local Grid / share dirs on the hub
 *
 * Steady state on Render: no durable reporting data. Reports read GitHub only.
 *
 * Usage:
 *   node scripts/render-white-label-sync.mjs --mode=daily
 *   node scripts/render-white-label-sync.mjs --mode=backfill
 *   node scripts/render-white-label-sync.mjs --mode=prune-queries
 *   node scripts/render-white-label-sync.mjs --mode=wipe-only
 *
 * Env:
 *   NEO_PULSE_APP_WHITE_LABEL_SYNC_KEY (required)
 *   NEO_PULSE_WL_HUB_BASE (default https://pulse-host-wp-hub.onrender.com)
 *   For daily/backfill publish: same as export:seo-data (read key, host token, GitHub token)
 */

import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.join(__dirname, "..");

const HUB =
  (process.env.NEO_PULSE_WL_HUB_BASE || "https://pulse-host-wp-hub.onrender.com").replace(/\/$/, "");
const KEY = (process.env.NEO_PULSE_APP_WHITE_LABEL_SYNC_KEY || process.env.WHITE_LABEL_SYNC_KEY || "").trim();
const MODE = (() => {
  const arg = process.argv.find((a) => a.startsWith("--mode="));
  return arg ? arg.slice("--mode=".length) : "daily";
})();

const SOURCES = ["ga4", "gsc", "gsc_queries", "ndus", "promptwatch", "promptwatch_snapshot"];
const WAVE_PAUSE_MS = 400;

if (!KEY) {
  console.error("NEO_PULSE_APP_WHITE_LABEL_SYNC_KEY is required");
  process.exit(1);
}
if (!["daily", "backfill", "prune-queries", "wipe-only"].includes(MODE)) {
  console.error("--mode must be daily, backfill, prune-queries, or wipe-only");
  process.exit(1);
}

async function hub(pathName, { method = "GET", body } = {}, attempt = 1) {
  const res = await fetch(`${HUB}/api/organic-dashboard/white-label/${pathName}`, {
    method,
    headers: {
      Authorization: `Bearer ${KEY}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    if (attempt === 1 && (res.status === 502 || res.status === 503 || res.status === 504)) {
      console.warn(`  hub ${method} ${pathName} HTTP ${res.status} (non-JSON); waiting 20s then one retry`);
      await sleep(20000);
      return hub(pathName, { method, body }, 2);
    }
    throw new Error(`${method} ${pathName} HTTP ${res.status}: ${text.slice(0, 400)}`);
  }
  if (!res.ok) {
    throw new Error(`${method} ${pathName} HTTP ${res.status}: ${JSON.stringify(json).slice(0, 400)}`);
  }
  return json;
}

async function sleep(ms) {
  await new Promise((r) => setTimeout(r, ms));
}

async function syncOnce(siteId, source, mode, chunk) {
  const body = { siteId, source, mode };
  if (chunk?.startDate) body.chunkStart = chunk.startDate;
  if (chunk?.endDate) body.chunkEnd = chunk.endDate;
  return hub("sync", { method: "POST", body });
}

async function backfillSiteSource(siteId, source) {
  if (source === "promptwatch_snapshot") {
    const res = await syncOnce(siteId, source, "daily");
    console.log(`  ${source}: ${res.status} rows=${res.rows ?? 0}`);
    if (res.status === "error") {
      throw new Error(res.message || `${source} sync error`);
    }
    return;
  }

  let guard = 0;
  let lastChunkKey = "";
  while (guard++ < 200) {
    const suggest = await syncOnce(siteId, source, "backfill");
    if (suggest.status === "suggest") {
      if (suggest.done) {
        console.log(`  ${source}: done`);
        return;
      }
      const chunk = suggest.nextChunk;
      if (!chunk?.startDate || !chunk?.endDate) {
        throw new Error(`suggest missing nextChunk for ${siteId}/${source}`);
      }
      const chunkKey = `${chunk.startDate}|${chunk.endDate}`;
      if (chunkKey === lastChunkKey) {
        throw new Error(`backfill stuck repeating ${chunkKey} for ${siteId}/${source}`);
      }
      lastChunkKey = chunkKey;
      const res = await syncOnce(siteId, source, "backfill", chunk);
      console.log(
        `  ${source}: ${chunk.startDate}..${chunk.endDate} -> ${res.status} rows=${res.rows ?? 0}${
          res.truncated ? " truncated" : ""
        }`,
      );
      if (res.status === "error") {
        throw new Error(res.message || `${source} sync error`);
      }
      await sleep(WAVE_PAUSE_MS);
      continue;
    }
    console.log(`  ${source}: ${suggest.status} rows=${suggest.rows ?? 0}`);
    if (suggest.status === "error") {
      throw new Error(suggest.message || `${source} sync error`);
    }
    return;
  }
  throw new Error(`backfill guard exceeded for ${siteId}/${source}`);
}

async function dailySite(siteId) {
  for (const source of SOURCES) {
    const res = await syncOnce(siteId, source, "daily");
    console.log(`  ${source}: ${res.status} rows=${res.rows ?? 0}`);
    if (res.status === "error") {
      throw new Error(res.message || `${source} daily sync error`);
    }
    await sleep(WAVE_PAUSE_MS);
  }
}

function runExportToGithub() {
  console.log("\nPublishing neo-pulse-seo-data from warehouse scratch…");
  const result = spawnSync(process.execPath, [path.join(REPO_ROOT, "scripts", "export-seo-data-to-github.mjs")], {
    cwd: REPO_ROOT,
    env: process.env,
    stdio: "inherit",
  });
  if (result.status !== 0) {
    throw new Error(`export-seo-data-to-github exited ${result.status}`);
  }
}

async function wipeHubReportingData() {
  console.log("\nWiping Render warehouse + reporting disk…");
  const res = await hub("wipe-reporting-data", { method: "POST", body: { confirm: true } });
  console.log(
    `  tables=${(res.tables || []).length} localGridDeleted=${res.disk?.localGridDeleted ?? 0} sharesDeleted=${res.disk?.sharesDeleted ?? 0}`,
  );
}

async function main() {
  console.log(`White Label pipeline mode=${MODE} hub=${HUB}`);

  if (MODE === "wipe-only") {
    await wipeHubReportingData();
    console.log("\nWipe finished ok");
    return;
  }

  const status = await hub("sync-status");
  const sites = Array.isArray(status.sites) ? status.sites : [];
  if (!sites.length) {
    throw new Error("sync-status returned zero sites");
  }
  console.log(`sites=${sites.length}`);

  for (const site of sites) {
    const siteId = site.siteId;
    console.log(`\n${site.name || site.slug || siteId}`);
    if (MODE === "prune-queries") {
      const res = await hub("prune-queries", { method: "POST", body: { siteId, keep: 50 } });
      console.log(`  prune-queries: deleted=${res.deleted ?? 0} days=${res.days ?? 0}`);
    } else if (MODE === "daily") {
      await dailySite(siteId);
    } else {
      for (const source of SOURCES) {
        await backfillSiteSource(siteId, source);
      }
    }
  }

  if (MODE === "daily" || MODE === "backfill") {
    runExportToGithub();
    await wipeHubReportingData();
  }

  console.log("\nWhite Label pipeline finished ok");
}

main().catch((err) => {
  console.error(err?.stack || String(err));
  process.exit(1);
});
