/**
 * Semrush Analytics + Management API client for the keyword archive harvester.
 * Zero deps. Classic v3 keys use ?key=; v4/MCP keys (semrtkn-) use Authorization: Apikey.
 */

export const API_BASE = "https://api.semrush.com/";
export const BALANCE_URL = "https://www.semrush.com/users/countapiunits.html";
export const MANAGEMENT_PROJECTS = "https://api.semrush.com/management/v1/projects";
export const TRACKING_BASE = "https://api.semrush.com/reports/v1/projects/";

/** Units per row (or per request where noted) for budget estimation. */
export const UNIT_COST = {
  domain_organic: 10,
  domain_organic_organic: 40,
  domain_rank: 10,
  domain_rank_history: 10,
  phrase_fullsearch: 20,
  phrase_questions: 40,
  phrase_these: 10,
  tracking_position_organic: 100, // per keyword returned
  list_projects: 0, // management API; not basic units in practice for our key path
};

export const DOMAIN_ORGANIC_COLUMNS =
  "Ph,Po,Pp,Pd,Nq,Cp,Ur,Tr,Tc,Co,Nr,Td,Kd,In,Fk";
export const PHRASE_FULLSEARCH_COLUMNS = "Ph,Nq,Cp,Co,Nr,Td,Kd,In,Fk";
export const PHRASE_QUESTIONS_COLUMNS = "Ph,Nq,Cp,Co,Nr,Td,Kd,In";
export const COMPETITOR_COLUMNS = "Dn,Cr,Np,Or,Ot,Oc,Ad";
export const DOMAIN_RANK_COLUMNS = "Dn,Rk,Or,Ot,Oc";
export const DOMAIN_RANK_HISTORY_COLUMNS = "Rk,Or,Ot,Oc,Dt";

/** Semrush CSV responses use display headers; map them back to export column codes. */
export const SEMRUSH_HEADER_CODES = {
  Keyword: "Ph",
  Position: "Po",
  "Previous Position": "Pp",
  "Position Difference": "Pd",
  "Search Volume": "Nq",
  CPC: "Cp",
  Url: "Ur",
  "Traffic (%)": "Tr",
  "Traffic Cost (%)": "Tc",
  Competition: "Co",
  "Number of Results": "Nr",
  Trends: "Td",
  "Keyword Difficulty": "Kd",
  "Keyword Difficulty Index": "Kd",
  "Keyword Intents": "In",
  Intent: "In",
  Intents: "In",
  "SERP Features by Keyword": "Fk",
  Domain: "Dn",
  "Competitor Relevance": "Cr",
  "Common Keywords": "Np",
  "Organic Keywords": "Or",
  "Organic Traffic": "Ot",
  "Organic Cost": "Oc",
  "Adwords Keywords": "Ad",
  Rank: "Rk",
  Date: "Dt",
};

/**
 * @param {string} key
 */
export function keyUsesApikeyHeader(key) {
  return String(key || "").startsWith("semrtkn-");
}

/**
 * @param {string} key
 * @param {Record<string, string|number>} params
 * @returns {{ params: Record<string, string|number>, headers: Record<string, string> }}
 */
export function authForGet(key, params) {
  /** @type {Record<string, string>} */
  const headers = { Accept: "text/plain, */*" };
  /** @type {Record<string, string|number>} */
  const out = { ...params };
  if (keyUsesApikeyHeader(key)) {
    headers.Authorization = `Apikey ${key}`;
  } else {
    out.key = key;
  }
  return { params: out, headers };
}

/**
 * @param {Record<string, string|number>} params
 * @returns {string}
 */
export function buildQuery(params) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === "") continue;
    q.set(k, String(v));
  }
  return q.toString();
}

/**
 * @param {string} [envKey]
 * @returns {string}
 */
export function requireApiKey(envKey) {
  const key = String(envKey || process.env.SEMRUSH_API_KEY || "").trim();
  if (!key) {
    throw new Error("SEMRUSH_API_KEY is required");
  }
  return key;
}

/**
 * @param {string} key
 * @returns {Promise<number>}
 */
export async function fetchApiUnitsBalance(key) {
  const usesHeader = keyUsesApikeyHeader(key);
  const url = usesHeader ? BALANCE_URL : `${BALANCE_URL}?key=${encodeURIComponent(key)}`;
  /** @type {Record<string, string>} */
  const headers = usesHeader ? { Authorization: `Apikey ${key}` } : {};
  const res = await fetch(url, { headers });
  const text = (await res.text()).trim();
  if (!res.ok) {
    throw new Error(`Semrush balance HTTP ${res.status}: ${text.slice(0, 200)}`);
  }
  const n = Number(text);
  if (!Number.isFinite(n)) {
    throw new Error(`Semrush balance response was not a number: ${text.slice(0, 80)}`);
  }
  return n;
}

/**
 * @param {string} key
 * @param {Record<string, string|number>} params
 * @param {{ timeoutMs?: number }} [opts]
 * @returns {Promise<string>}
 */
export async function requestReport(key, params, opts = {}) {
  const timeoutMs = opts.timeoutMs ?? 90000;
  const auth = authForGet(key, withDisplayOffset(params));
  const url = `${API_BASE}?${buildQuery(auth.params)}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: auth.headers,
      signal: controller.signal,
    });
    const raw = await res.text();
    if (!res.ok) {
      throw new Error(`Semrush report HTTP ${res.status}: ${raw.slice(0, 300)}`);
    }
    if (raw.toUpperCase().startsWith("ERROR")) {
      throw new Error(`Semrush API: ${raw.trim().slice(0, 300)}`);
    }
    return raw;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Position Tracking organic report (Management reports API).
 * @param {string} key
 * @param {string} campaignPath projectId_campaignId
 * @param {Record<string, string|number>} params
 * @param {{ timeoutMs?: number }} [opts]
 * @returns {Promise<string>}
 */
export async function requestTrackingReport(key, campaignPath, params, opts = {}) {
  const timeoutMs = opts.timeoutMs ?? 90000;
  // Semrush requires competitors[] (empty string = tracked domain only).
  const auth = authForGet(key, {
    action: "report",
    type: "tracking_position_organic",
    "competitors[]": "",
    ...params,
  });
  // Official path matches Pulse PHP: .../projects/{campaignPath}/tracking/
  const url = `${TRACKING_BASE}${encodeURIComponent(campaignPath)}/tracking/?${buildQuery(auth.params)}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: auth.headers,
      signal: controller.signal,
    });
    const raw = await res.text();
    if (!res.ok) {
      throw new Error(`Semrush tracking HTTP ${res.status}: ${raw.slice(0, 300)}`);
    }
    if (raw.toUpperCase().startsWith("ERROR")) {
      throw new Error(`Semrush tracking API: ${raw.trim().slice(0, 300)}`);
    }
    return raw;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Parse Position Tracking report body (JSON envelope or classic CSV).
 * @param {string} body
 * @returns {Array<Record<string, string>>}
 */
export function parseTrackingReport(body) {
  const text = String(body || "").trim();
  if (!text) return [];
  if (text.startsWith("{")) {
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      throw new Error(`Semrush tracking JSON parse failed: ${text.slice(0, 120)}`);
    }
    const bag = data?.data && typeof data.data === "object" ? data.data : data;
    /** @type {Array<Record<string, string>>} */
    const rows = [];
    for (const value of Object.values(bag)) {
      if (!value || typeof value !== "object") continue;
      /** @type {Record<string, string>} */
      const row = {};
      for (const [k, v] of Object.entries(value)) {
        if (v == null) {
          row[k] = "";
        } else if (typeof v === "object") {
          row[k] = Object.values(v)
            .map((x) => String(x))
            .filter(Boolean)
            .join(",");
        } else {
          row[k] = String(v);
        }
      }
      rows.push(row);
    }
    return rows;
  }
  return parseSemrushCsv(text);
}

/**
 * Semrush Analytics pagination: display_limit is an exclusive end index, not page size.
 * display_offset=0 must be omitted (ERROR 605). Example: offset=500,limit=1000 returns rows 500-999.
 * @param {number} offset zero-based start
 * @param {number} pageSize row count for this page
 * @returns {{ display_limit: number, display_offset?: number }}
 */
export function paginationParams(offset, pageSize) {
  const start = Math.max(0, Number(offset) || 0);
  const size = Math.max(1, Number(pageSize) || 1);
  /** @type {{ display_limit: number, display_offset?: number }} */
  const out = { display_limit: start + size };
  if (start > 0) out.display_offset = start;
  return out;
}

/**
 * Drop invalid display_offset=0; leave callers free to pass raw params.
 * @param {Record<string, string|number|undefined|null>} params
 * @returns {Record<string, string|number>}
 */
export function withDisplayOffset(params) {
  /** @type {Record<string, string|number>} */
  const out = {};
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === "") continue;
    if (k === "display_offset") {
      const n = Number(v);
      if (!Number.isFinite(n) || n <= 0) continue;
      out[k] = n;
      continue;
    }
    out[k] = /** @type {string|number} */ (v);
  }
  return out;
}

/**
 * @param {string} key
 * @returns {Promise<Array<object>>}
 */
export async function listProjects(key) {
  const auth = authForGet(key, { filter: "all" });
  const url = `${MANAGEMENT_PROJECTS}?${buildQuery(auth.params)}`;
  const res = await fetch(url, {
    headers: { ...auth.headers, Accept: "application/json" },
  });
  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : [];
  } catch {
    throw new Error(`Semrush projects non-JSON HTTP ${res.status}: ${text.slice(0, 200)}`);
  }
  if (!res.ok) {
    throw new Error(`Semrush projects HTTP ${res.status}: ${JSON.stringify(data).slice(0, 200)}`);
  }
  return Array.isArray(data) ? data : [];
}

/**
 * @param {string} key
 * @param {string} projectId
 * @returns {Promise<Array<object>>}
 */
export async function listTrackingCampaigns(key, projectId) {
  const auth = authForGet(key, {});
  const url = `${MANAGEMENT_PROJECTS}/${encodeURIComponent(projectId)}/tracking/campaigns/?${buildQuery(auth.params)}`;
  const res = await fetch(url, {
    headers: { ...auth.headers, Accept: "application/json" },
  });
  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(`Semrush campaigns non-JSON HTTP ${res.status}: ${text.slice(0, 200)}`);
  }
  if (!res.ok) {
    throw new Error(`Semrush campaigns HTTP ${res.status}: ${JSON.stringify(data).slice(0, 200)}`);
  }
  return Array.isArray(data?.campaigns) ? data.campaigns : [];
}

/**
 * Split a Semrush CSV/TSV line (semicolon or comma).
 * @param {string} line
 * @returns {string[]}
 */
export function splitCsvLine(line) {
  if (line.includes(";")) return line.split(";").map((c) => c.trim());
  return line.split(",").map((c) => c.trim());
}

/**
 * Parse Semrush semicolon/comma CSV into row objects keyed by header.
 * @param {string} csv
 * @returns {Array<Record<string, string>>}
 */
export function parseSemrushCsv(csv) {
  const text = String(csv || "").trim();
  if (!text) return [];
  const lines = text.split(/\r?\n/).filter((l) => l.trim() !== "");
  if (lines.length < 2) return [];
  const headers = splitCsvLine(lines[0]).map((h) => SEMRUSH_HEADER_CODES[h] || h);
  /** @type {Array<Record<string, string>>} */
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const cells = splitCsvLine(lines[i]);
    /** @type {Record<string, string>} */
    const row = {};
    for (let c = 0; c < headers.length; c++) {
      row[headers[c]] = cells[c] ?? "";
    }
    rows.push(row);
  }
  return rows;
}

/**
 * Map a domain_organic / phrase_* row into a normalized keyword record.
 * @param {Record<string, string>} row
 * @param {{ database: string, source: string, domain?: string }} meta
 */
export function normalizeKeywordRow(row, meta) {
  const keyword = String(row.Ph || row.Keyword || row.keyword || "").trim();
  if (!keyword) return null;
  const volume = numOrNull(row.Nq ?? row.volume);
  const cpc = numOrNull(row.Cp ?? row.cpc);
  const competition = numOrNull(row.Co ?? row.competition);
  const kd = numOrNull(row.Kd ?? row.keyword_difficulty);
  const results = numOrNull(row.Nr ?? row.results);
  const position = numOrNull(row.Po ?? row.position);
  const previousPosition = numOrNull(row.Pp ?? row.previous_position);
  const traffic = numOrNull(row.Tr ?? row.traffic);
  const trafficCost = numOrNull(row.Tc ?? row.traffic_cost);
  const url = String(row.Ur || row.url || "").trim() || null;
  const trend = String(row.Td || row.trend || "").trim() || null;
  const intent = String(row.In || row.intent || "").trim() || null;
  const serpFeatures = String(row.Fk || row.serp_features || "").trim() || null;
  return {
    keyword,
    keywordKey: keyword.toLowerCase(),
    database: meta.database,
    volume,
    cpc,
    competition,
    kd,
    results,
    trend,
    intent,
    serpFeatures,
    position,
    previousPosition,
    traffic,
    trafficCost,
    url,
    domain: meta.domain || null,
    source: meta.source,
  };
}

/**
 * @param {Record<string, string>} row
 */
export function normalizeCompetitorRow(row) {
  const domain = String(row.Dn || row.domain || "")
    .trim()
    .toLowerCase()
    .replace(/^www\./, "");
  if (!domain) return null;
  return {
    domain,
    competitionLevel: numOrNull(row.Cr ?? row.competition_level),
    commonKeywords: numOrNull(row.Np ?? row.common_keywords),
    organicKeywords: numOrNull(row.Or ?? row.organic_keywords),
    organicTraffic: numOrNull(row.Ot ?? row.organic_traffic),
    organicCost: numOrNull(row.Oc ?? row.organic_traffic_cost),
    paidKeywords: numOrNull(row.Ad ?? row.paid_keywords),
  };
}

export const RANKED_POSITIONS_LIMIT = 20;
const INTENT_LABELS = { 0: "commercial", 1: "informational", 2: "navigational", 3: "transactional" };

/**
 * Reporting "Ranked" tab document: domain overview, monthly history, and the top keywords by traffic share.
 * @param {{ domain: string, database: string, rankCsv: string, historyCsv: string, organicRows: Array<object>, nowIso: string }} input
 */
export function buildRankedDoc({ domain, database, rankCsv, historyCsv, organicRows, nowIso }) {
  const rank = parseSemrushCsv(rankCsv)[0];
  if (!rank) throw new Error(`Semrush returned no domain overview for ${domain}`);
  const metrics = {
    organicKeywords: numOrNull(rank.Or) ?? 0,
    organicTraffic: numOrNull(rank.Ot) ?? 0,
    trafficCost: numOrNull(rank.Oc) ?? 0,
  };
  const history = parseSemrushCsv(historyCsv)
    .filter((r) => /^\d{8}$/.test(String(r.Dt || "")))
    .map((r) => ({
      date: `${r.Dt.slice(0, 4)}-${r.Dt.slice(4, 6)}-${r.Dt.slice(6, 8)}`,
      organicKeywords: numOrNull(r.Or) ?? 0,
      organicTraffic: numOrNull(r.Ot) ?? 0,
      trafficCost: numOrNull(r.Oc) ?? 0,
    }))
    .sort((a, b) => a.date.localeCompare(b.date));
  const positions = organicRows
    .filter((r) => r.position !== null)
    .sort((a, b) => (b.traffic ?? 0) - (a.traffic ?? 0) || (b.volume ?? 0) - (a.volume ?? 0))
    .slice(0, RANKED_POSITIONS_LIMIT)
    .map((r) => ({
      keyword: r.keyword,
      position: r.position,
      previousPosition: r.previousPosition ?? null,
      volume: r.volume,
      url: r.url || "",
      trafficPct: r.traffic,
      traffic: Math.round(((r.traffic ?? 0) * metrics.organicTraffic) / 100),
      kd: r.kd,
      intents: String(r.intent || "")
        .split(",")
        .map((c) => c.trim())
        .filter((c) => c !== "")
        .map((c) => INTENT_LABELS[/** @type {0|1|2|3} */ (Number(c))])
        .filter(Boolean),
    }));
  return { domain, database, metrics, history, positions, fetchedAt: nowIso };
}

/**
 * @param {unknown} v
 * @returns {number|null}
 */
function numOrNull(v) {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/**
 * Estimate units for a report call before issuing it.
 * @param {string} type
 * @param {number} displayLimit
 * @param {number} [keywordCount] for tracking_position_organic
 */
export function estimateUnits(type, displayLimit, keywordCount) {
  if (type === "tracking_position_organic") {
    return UNIT_COST.tracking_position_organic * Math.max(1, keywordCount || displayLimit || 1);
  }
  const per = UNIT_COST[/** @type {keyof typeof UNIT_COST} */ (type)];
  if (!per) return displayLimit * 10;
  return per * Math.max(1, displayLimit);
}
