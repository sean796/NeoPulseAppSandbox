/**
 * Deduplicating JSONL merge store, cursor checkpointing, competitor index,
 * manifest builder, and JSON schema for neo-pulse-seo-data.
 */

import fs from "node:fs";
import path from "node:path";

export const SCHEMA_VERSION = "1.0.0";

/**
 * @param {string} root
 */
export function semrushPaths(root) {
  const base = path.join(root, "semrush");
  return {
    base,
    manifest: path.join(base, "manifest.json"),
    cursor: path.join(base, "cursor-state.json"),
    ledger: path.join(base, "budget-ledger.jsonl"),
    competitorsIndex: path.join(base, "competitors", "index.json"),
    keywordsUs: path.join(base, "keywords", "us.jsonl"),
    keywordsCa: path.join(base, "keywords", "ca.jsonl"),
    questionsUs: path.join(base, "questions", "us.jsonl"),
    questionsCa: path.join(base, "questions", "ca.jsonl"),
    domainsDir: path.join(base, "domains"),
    schema: path.join(root, "schemas", "semrush-archive-v1.schema.json"),
  };
}

/**
 * @param {string} root
 * @param {string} slug
 */
export function clientSemrushPaths(root, slug) {
  const base = path.join(root, "clients", slug, "semrush");
  return {
    base,
    organic: path.join(base, "organic-keywords.jsonl"),
    positionTracking: path.join(base, "position-tracking.jsonl"),
    competitors: path.join(base, "competitors.json"),
    ranked: path.join(base, "ranked.json"),
  };
}

/**
 * @param {string} filePath
 * @returns {Array<object>}
 */
export function loadJsonl(filePath) {
  if (!fs.existsSync(filePath)) return [];
  const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/).filter(Boolean);
  /** @type {Array<object>} */
  const out = [];
  for (const line of lines) {
    try {
      out.push(JSON.parse(line));
    } catch {
      // skip
    }
  }
  return out;
}

/**
 * @param {string} filePath
 * @param {Array<object>} rows
 * @param {(row: object) => string} keyFn
 */
export function writeJsonl(filePath, rows, keyFn) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const sorted = [...rows].sort((a, b) => keyFn(a).localeCompare(keyFn(b)));
  const body = sorted.map((r) => JSON.stringify(r)).join("\n") + (sorted.length ? "\n" : "");
  fs.writeFileSync(filePath, body, "utf8");
}

/**
 * @param {string} filePath
 * @param {unknown} value
 */
export function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

/**
 * @param {string} filePath
 * @param {unknown} fallback
 */
export function loadJson(filePath, fallback) {
  if (!fs.existsSync(filePath)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return fallback;
  }
}

/**
 * Merge keyword rows into a Map keyed by keywordKey.
 * Newer non-null metrics win; sources are unioned.
 *
 * @param {Map<string, object>} map
 * @param {Array<object|null>} rows
 * @param {string} nowIso
 * @returns {number} newly added keys count
 */
export function mergeKeywordRows(map, rows, nowIso) {
  let added = 0;
  for (const row of rows || []) {
    if (!row || !row.keywordKey) continue;
    const key = String(row.keywordKey);
    const existing = map.get(key);
    if (!existing) {
      map.set(key, {
        ...row,
        sources: Array.isArray(row.sources) ? [...row.sources] : row.source ? [row.source] : [],
        topRankingUrls: row.url ? [row.url] : [],
        firstSeenAt: nowIso,
        lastSeenAt: nowIso,
      });
      added += 1;
      continue;
    }
    const sources = new Set(existing.sources || []);
    if (row.source) sources.add(row.source);
    for (const s of row.sources || []) sources.add(s);
    const urls = new Set(existing.topRankingUrls || []);
    if (row.url) urls.add(row.url);
    map.set(key, {
      ...existing,
      keyword: row.keyword || existing.keyword,
      database: row.database || existing.database,
      volume: preferNumber(row.volume, existing.volume),
      cpc: preferNumber(row.cpc, existing.cpc),
      competition: preferNumber(row.competition, existing.competition),
      kd: preferNumber(row.kd, existing.kd),
      results: preferNumber(row.results, existing.results),
      trend: row.trend || existing.trend,
      intent: row.intent || existing.intent,
      serpFeatures: row.serpFeatures || existing.serpFeatures,
      sources: [...sources].sort(),
      topRankingUrls: [...urls].slice(0, 10),
      lastSeenAt: nowIso,
    });
  }
  return added;
}

/**
 * @param {number|null|undefined} next
 * @param {number|null|undefined} prev
 */
function preferNumber(next, prev) {
  if (next !== null && next !== undefined && Number.isFinite(Number(next))) return Number(next);
  if (prev !== null && prev !== undefined && Number.isFinite(Number(prev))) return Number(prev);
  return null;
}

/**
 * @param {string} root
 * @param {"us"|"ca"} database
 * @returns {Map<string, object>}
 */
export function loadKeywordMap(root, database) {
  const p = semrushPaths(root);
  const file = database === "ca" ? p.keywordsCa : p.keywordsUs;
  const map = new Map();
  for (const row of loadJsonl(file)) {
    if (row?.keywordKey) map.set(String(row.keywordKey), row);
  }
  return map;
}

/**
 * @param {string} root
 * @param {"us"|"ca"} database
 * @param {Map<string, object>} map
 */
export function saveKeywordMap(root, database, map) {
  const p = semrushPaths(root);
  const file = database === "ca" ? p.keywordsCa : p.keywordsUs;
  writeJsonl(file, [...map.values()], (r) => String(r.keywordKey || ""));
}

/**
 * @param {string} root
 * @param {"us"|"ca"} database
 * @returns {Map<string, object>}
 */
export function loadQuestionMap(root, database) {
  const p = semrushPaths(root);
  const file = database === "ca" ? p.questionsCa : p.questionsUs;
  const map = new Map();
  for (const row of loadJsonl(file)) {
    if (row?.keywordKey) map.set(String(row.keywordKey), row);
  }
  return map;
}

/**
 * @param {string} root
 * @param {"us"|"ca"} database
 * @param {Map<string, object>} map
 */
export function saveQuestionMap(root, database, map) {
  const p = semrushPaths(root);
  const file = database === "ca" ? p.questionsCa : p.questionsUs;
  writeJsonl(file, [...map.values()], (r) => String(r.keywordKey || ""));
}

/**
 * Append/replace domain organic snapshot for a competitor domain.
 * @param {string} root
 * @param {"us"|"ca"} database
 * @param {string} domain
 * @param {Array<object>} rows
 */
export function writeDomainSnapshot(root, database, domain, rows) {
  const p = semrushPaths(root);
  const safe = String(domain).replace(/[^a-z0-9.-]/gi, "_").toLowerCase();
  const file = path.join(p.domainsDir, database, `${safe}.jsonl`);
  writeJsonl(file, rows, (r) => String(r.keywordKey || r.keyword || ""));
}

/**
 * @param {string} root
 * @returns {Record<string, { nextOffset: number, exhausted: boolean, lastFetchedAt: string|null, meta?: object }>}
 */
export function loadCursorState(root) {
  const p = semrushPaths(root);
  const doc = loadJson(p.cursor, { version: 1, cursors: {} });
  return doc?.cursors && typeof doc.cursors === "object" ? doc.cursors : {};
}

/**
 * @param {string} root
 * @param {Record<string, object>} cursors
 */
export function saveCursorState(root, cursors) {
  const p = semrushPaths(root);
  writeJson(p.cursor, {
    version: 1,
    updatedAt: new Date().toISOString(),
    cursors,
  });
}

/**
 * Cursor key helper.
 * @param {string} wave
 * @param {string} database
 * @param {string} target
 */
export function cursorKey(wave, database, target) {
  return `${wave}|${database}|${target}`;
}

/**
 * @param {Record<string, object>} cursors
 * @param {string} key
 * @returns {{ nextOffset: number, exhausted: boolean, lastFetchedAt: string|null }}
 */
export function getCursor(cursors, key) {
  const cur = cursors[key];
  if (!cur || typeof cur !== "object") {
    return { nextOffset: 0, exhausted: false, lastFetchedAt: null };
  }
  return {
    nextOffset: Number(cur.nextOffset) || 0,
    exhausted: Boolean(cur.exhausted),
    lastFetchedAt: cur.lastFetchedAt || null,
  };
}

/**
 * @param {Record<string, object>} cursors
 * @param {string} key
 * @param {{ nextOffset: number, exhausted: boolean, lastFetchedAt?: string|null, meta?: object }} patch
 */
export function setCursor(cursors, key, patch) {
  cursors[key] = {
    nextOffset: patch.nextOffset,
    exhausted: Boolean(patch.exhausted),
    lastFetchedAt: patch.lastFetchedAt || new Date().toISOString(),
    ...(patch.meta ? { meta: patch.meta } : {}),
  };
}

/**
 * @param {string} root
 * @returns {object}
 */
export function loadCompetitorIndex(root) {
  const p = semrushPaths(root);
  return loadJson(p.competitorsIndex, { us: [], ca: [], updatedAt: null });
}

/**
 * @param {string} root
 * @param {{ us: string[], ca: string[] }} index
 */
export function saveCompetitorIndex(root, index) {
  const p = semrushPaths(root);
  writeJson(p.competitorsIndex, {
    us: [...new Set(index.us || [])].sort(),
    ca: [...new Set(index.ca || [])].sort(),
    updatedAt: new Date().toISOString(),
  });
}

/**
 * Build / update manifest.json from on-disk archive.
 * @param {string} root
 * @param {{ lastRunId?: string, lastUnitsSpent?: number, clientsArchived?: string[] }} [extra]
 */
export function writeManifest(root, extra = {}) {
  const p = semrushPaths(root);
  const kwUs = loadJsonl(p.keywordsUs);
  const kwCa = loadJsonl(p.keywordsCa);
  const qUs = loadJsonl(p.questionsUs);
  const qCa = loadJsonl(p.questionsCa);
  const competitors = loadCompetitorIndex(root);
  const domainUs = countDomainFiles(path.join(p.domainsDir, "us"));
  const domainCa = countDomainFiles(path.join(p.domainsDir, "ca"));

  const prev = loadJson(p.manifest, {});
  const cumulative =
    (Number(prev.cumulativeUnitsSpent) || 0) + (Number(extra.lastUnitsSpent) || 0);

  const manifest = {
    schemaVersion: SCHEMA_VERSION,
    generatedAt: new Date().toISOString(),
    lastRunId: extra.lastRunId || prev.lastRunId || null,
    cumulativeUnitsSpent: cumulative,
    totals: {
      keywordsUs: kwUs.length,
      keywordsCa: kwCa.length,
      questionsUs: qUs.length,
      questionsCa: qCa.length,
      competitorDomainsUs: (competitors.us || []).length,
      competitorDomainsCa: (competitors.ca || []).length,
      domainSnapshotsUs: domainUs,
      domainSnapshotsCa: domainCa,
      clientsArchived: (extra.clientsArchived || prev.totals?.clientsArchived || []).length,
    },
    clientsArchived: extra.clientsArchived || prev.clientsArchived || [],
    databases: ["us", "ca"],
  };
  writeJson(p.manifest, manifest);
  return manifest;
}

/**
 * @param {string} dir
 */
function countDomainFiles(dir) {
  if (!fs.existsSync(dir)) return 0;
  return fs.readdirSync(dir).filter((n) => n.endsWith(".jsonl")).length;
}

/**
 * JSON schema document for the archive.
 */
export function buildArchiveSchema() {
  return {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    title: "Neo Pulse Semrush Keyword Archive v1",
    type: "object",
    required: ["schemaVersion", "generatedAt", "totals"],
    properties: {
      schemaVersion: { type: "string" },
      generatedAt: { type: "string" },
      lastRunId: { type: ["string", "null"] },
      cumulativeUnitsSpent: { type: "number" },
      totals: {
        type: "object",
        properties: {
          keywordsUs: { type: "number" },
          keywordsCa: { type: "number" },
          questionsUs: { type: "number" },
          questionsCa: { type: "number" },
          competitorDomainsUs: { type: "number" },
          competitorDomainsCa: { type: "number" },
          domainSnapshotsUs: { type: "number" },
          domainSnapshotsCa: { type: "number" },
          clientsArchived: { type: "number" },
        },
      },
      clientsArchived: { type: "array", items: { type: "string" } },
      databases: { type: "array", items: { type: "string" } },
    },
    definitions: {
      keywordRow: {
        type: "object",
        required: ["keyword", "keywordKey", "database"],
        properties: {
          keyword: { type: "string" },
          keywordKey: { type: "string" },
          database: { type: "string" },
          volume: { type: ["number", "null"] },
          cpc: { type: ["number", "null"] },
          competition: { type: ["number", "null"] },
          kd: { type: ["number", "null"] },
          results: { type: ["number", "null"] },
          trend: { type: ["string", "null"] },
          intent: { type: ["string", "null"] },
          serpFeatures: { type: ["string", "null"] },
          sources: { type: "array", items: { type: "string" } },
          topRankingUrls: { type: "array", items: { type: "string" } },
          firstSeenAt: { type: "string" },
          lastSeenAt: { type: "string" },
        },
      },
    },
  };
}

/**
 * Write schemas/semrush-archive-v1.schema.json into the data repo.
 * @param {string} root
 */
export function writeArchiveSchema(root) {
  const p = semrushPaths(root);
  writeJson(p.schema, buildArchiveSchema());
}

/**
 * Filter organic rows by min volume when volume is present.
 * @param {Array<object|null>} rows
 * @param {number} minVolume
 */
export function filterByMinVolume(rows, minVolume) {
  return (rows || []).filter((r) => {
    if (!r) return false;
    if (r.volume === null || r.volume === undefined) return true;
    return Number(r.volume) >= minVolume;
  });
}
