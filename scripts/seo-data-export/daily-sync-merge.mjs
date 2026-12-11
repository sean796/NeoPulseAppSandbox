/**
 * Daily hub sync orchestrator + history-preserving merge helpers for SEO data export.
 * Keeps build-seo-files.mjs under the ~500 line budget.
 */

import fs from "node:fs";
import path from "node:path";

export const DAILY_SYNC_SOURCES = [
  "ga4",
  "gsc",
  "gsc_queries",
  "ndus",
  "promptwatch",
  "promptwatch_snapshot",
];

const WAVE_PAUSE_MS = 400;

/**
 * Pull all sites/sources in daily mode into MariaDB scratch.
 * Throws if any source returns status === "error".
 *
 * @param {{ getSyncStatus: () => Promise<{ sites?: Array<object> }>, syncSiteSource: (p: object) => Promise<object> }} hub
 * @param {{ siteFilter?: string|null, log?: (msg: string) => void }} [opts]
 * @returns {Promise<{ siteCount: number, results: Array<object> }>}
 */
export async function runDailyHubSync(hub, opts = {}) {
  const log = opts.log || ((msg) => console.log(msg));
  const status = await hub.getSyncStatus();
  let sites = Array.isArray(status.sites) ? status.sites : [];
  if (!sites.length) {
    throw new Error("sync-status returned zero sites; aborting daily sync");
  }
  if (opts.siteFilter) {
    const f = String(opts.siteFilter).toLowerCase();
    sites = sites.filter((s) => {
      const slug = String(s.slug || "").toLowerCase();
      const id = String(s.siteId || "").toLowerCase();
      const name = String(s.name || "").toLowerCase();
      return slug === f || id === f || name === f;
    });
    if (!sites.length) {
      throw new Error(`No site matched --site=${opts.siteFilter}`);
    }
  }

  log(`daily sync sites=${sites.length}`);
  /** @type {Array<object>} */
  const results = [];
  for (const site of sites) {
    const siteId = String(site.siteId || "");
    const label = site.name || site.slug || siteId;
    log(`\n${label}`);
    for (const source of DAILY_SYNC_SOURCES) {
      const res = await hub.syncSiteSource({ siteId, source, mode: "daily" });
      const statusLabel = String(res.status || "");
      const rows = res.rows ?? 0;
      log(`  ${source}: ${statusLabel} rows=${rows}`);
      results.push({ siteId, source, status: statusLabel, rows, ok: res.ok !== false && statusLabel !== "error" });
      if (statusLabel === "error" || res.ok === false) {
        throw new Error(res.message || `${label}/${source} daily sync error`);
      }
      await sleep(WAVE_PAUSE_MS);
    }
  }
  return { siteCount: sites.length, results };
}

/**
 * Upsert rows by key. Fresh rows win on matching keys; older keys stay.
 * @param {Array<object>} existing
 * @param {Array<object>} fresh
 * @param {(row: object) => string} keyFn
 * @returns {Array<object>}
 */
export function mergeRowsByKey(existing, fresh, keyFn) {
  /** @type {Map<string, object>} */
  const by = new Map();
  for (const row of existing || []) {
    const key = keyFn(row);
    if (!key) continue;
    by.set(key, row);
  }
  for (const row of fresh || []) {
    const key = keyFn(row);
    if (!key) continue;
    by.set(key, row);
  }
  return [...by.values()].sort((a, b) => keyFn(a).localeCompare(keyFn(b)));
}

/**
 * Merge daily timeseries: fresh warehouse upserts matching dates; older dates stay.
 * @param {Array<object>} existing
 * @param {Array<object>} fresh
 * @returns {Array<object>}
 */
export function mergeDailyRows(existing, fresh) {
  return mergeRowsByKey(existing, fresh, (r) => String(r.date || ""));
}

/**
 * Merge monthly summary rows by month. Fresh GA4/GSC/NDUS fields overwrite;
 * months only present in existing stay intact.
 * @param {Array<object>} existing
 * @param {Array<object>} fresh
 * @returns {Array<object>}
 */
export function mergeMonthlySummaryRows(existing, fresh) {
  /** @type {Map<string, object>} */
  const by = new Map();
  for (const row of existing || []) {
    const month = String(row.month || "");
    if (!month) continue;
    by.set(month, { ...row });
  }
  for (const row of fresh || []) {
    const month = String(row.month || "");
    if (!month) continue;
    by.set(month, { ...(by.get(month) || { month }), ...row });
  }
  return [...by.values()].sort((a, b) => String(a.month).localeCompare(String(b.month)));
}

/**
 * Prefer a non-skipped PromptWatch snapshot. Keep existing when fresh is empty/skipped.
 * @param {object|null} existing
 * @param {object} fresh
 * @returns {object}
 */
export function preferPromptwatchSnapshot(existing, fresh) {
  if (fresh && fresh.success === true && !fresh.skipped) {
    return fresh;
  }
  if (existing && existing.success === true && !existing.skipped) {
    return existing;
  }
  return fresh || existing || { success: false, skipped: true, reason: "empty", error: "" };
}

/**
 * Merge Local Grid index scans by scanId (fresh wins).
 * @param {{ scans?: Array<object> }} existing
 * @param {{ scans?: Array<object> }} fresh
 * @returns {{ scans: Array<object> }}
 */
export function mergeLocalGridIndex(existing, fresh) {
  /** @type {Map<string, object>} */
  const by = new Map();
  for (const scan of existing?.scans || []) {
    const id = String(scan.scanId || "");
    if (!id) continue;
    by.set(id, scan);
  }
  for (const scan of fresh?.scans || []) {
    const id = String(scan.scanId || "");
    if (!id) continue;
    by.set(id, scan);
  }
  return { scans: [...by.values()] };
}

/**
 * Calendar bounds from merged daily rows (union across series).
 * @param {Array<Array<object>>} seriesList
 * @returns {{ minDate: string|null, maxDate: string|null }}
 */
export function boundsFromDailyRows(...seriesList) {
  let minDate = null;
  let maxDate = null;
  for (const series of seriesList) {
    for (const row of series || []) {
      const d = String(row.date || "");
      if (!d) continue;
      if (!minDate || d < minDate) minDate = d;
      if (!maxDate || d > maxDate) maxDate = d;
    }
  }
  return { minDate, maxDate };
}

const SERIES_SECTION_KEYS = ["ga4", "gsc", "ndusLeads", "promptwatch"];

/**
 * Drop warehouse-empty series sections so report reads fall through to JSONL history.
 * A skipped section with success !== true is not a real payload.
 * @param {object|null|undefined} snap
 * @returns {object|null|undefined}
 */
export function omitUnusableSnapshotSections(snap) {
  if (!snap || typeof snap !== "object") return snap;
  const next = { ...snap, sources: { ...(snap.sources || {}) } };
  for (const key of SERIES_SECTION_KEYS) {
    const section = next[key];
    if (!section || typeof section !== "object") continue;
    if (section.skipped || section.success !== true) {
      delete next[key];
      delete next.sources[key];
    }
  }
  return next;
}

/**
 * Prefer existing snapshot JSON when the fresh warehouse window is shorter
 * than the snapshot's own period (scratch only holds a few days after daily sync).
 * @param {object|null} existing
 * @param {object} fresh
 * @param {number} expectedDays
 * @returns {object}
 */
export function preferWiderSnapshot(existing, fresh, expectedDays) {
  if (!existing || typeof existing !== "object") return fresh;
  if (!fresh || typeof fresh !== "object") return existing;
  const freshSpan = snapshotSpanDays(fresh);
  const existingSpan = snapshotSpanDays(existing);
  if (freshSpan >= expectedDays * 0.8) return fresh;
  if (existingSpan > freshSpan) return existing;
  return fresh;
}

/**
 * @param {object} snap
 * @returns {number}
 */
function snapshotSpanDays(snap) {
  const start = snap?.period?.startDate || "";
  const end = snap?.period?.endDate || "";
  if (!start || !end) return 0;
  const a = Date.parse(`${start}T00:00:00Z`);
  const b = Date.parse(`${end}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return 0;
  return Math.round((b - a) / 86400000) + 1;
}

/**
 * Load JSONL rows from disk (missing file → []).
 * @param {string|null} root
 * @param {string} rel
 * @returns {Array<object>}
 */
export function loadExistingJsonl(root, rel) {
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
 * Load a JSON object from disk (missing/invalid → null).
 * @param {string|null} root
 * @param {string} rel
 * @returns {object|null}
 */
export function loadExistingJson(root, rel) {
  if (!root) return null;
  const abs = path.join(root, rel);
  if (!fs.existsSync(abs)) return null;
  try {
    return JSON.parse(fs.readFileSync(abs, "utf8"));
  } catch {
    return null;
  }
}

/** @param {number} ms */
function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}
