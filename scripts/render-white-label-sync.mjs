#!/usr/bin/env node
/**
 * White Label warehouse sync runner for Render Cron + one-shot historical backfill.
 *
 * Usage:
 *   node scripts/render-white-label-sync.mjs --mode=daily
 *   node scripts/render-white-label-sync.mjs --mode=backfill
 *   node scripts/render-white-label-sync.mjs --mode=prune-queries
 *
 * Env:
 *   NEO_PULSE_APP_WHITE_LABEL_SYNC_KEY (required)
 *   NEO_PULSE_WL_HUB_BASE (default https://pulse-host-wp-hub.onrender.com)
 */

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
if (!["daily", "backfill", "prune-queries"].includes(MODE)) {
  console.error("--mode must be daily, backfill, or prune-queries");
  process.exit(1);
}

async function hub(path, { method = "GET", body } = {}, attempt = 1) {
  const res = await fetch(`${HUB}/api/organic-dashboard/white-label/${path}`, {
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
    // Render gateway HTML during deploy/timeout: one logged retry, then fail.
    if (attempt === 1 && (res.status === 502 || res.status === 503 || res.status === 504)) {
      console.warn(`  hub ${method} ${path} HTTP ${res.status} (non-JSON); waiting 20s then one retry`);
      await sleep(20000);
      return hub(path, { method, body }, 2);
    }
    throw new Error(`${method} ${path} HTTP ${res.status}: ${text.slice(0, 400)}`);
  }
  if (!res.ok) {
    throw new Error(`${method} ${path} HTTP ${res.status}: ${JSON.stringify(json).slice(0, 400)}`);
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
  // Snapshot is a single trailing-window upsert (no historical chunks).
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

async function main() {
  console.log(`White Label sync mode=${MODE} hub=${HUB}`);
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
  console.log("\nWhite Label sync finished ok");
}

main().catch((err) => {
  console.error(err?.stack || String(err));
  process.exit(1);
});
