/**
 * Deterministic allowlist sanitizer, JSONL/JSON/Markdown builders,
 * catalog / llms.txt generators, and pre-commit secret validator.
 */

export const PROFILE_ALLOWLIST = [
  "id",
  "slug",
  "name",
  "siteUrl",
  "domain",
  "ga4PropertyId",
  "googleAdsCustomerId",
  "gbpLocationId",
  "industryVertical",
  "benchmarkCustomTag",
  "clientLogoUrl",
  "clientLogoBoxTheme",
  "entitySitemapUrl",
  "sitemaps",
  "locations",
  "enabled",
  "serviceCountry",
  "serviceCity",
  "serviceState",
  "semrushSiteAuditProjectId",
  "semrushPositionTrackingProjectId",
  "semrushPositionTrackingCampaignId",
  "primaryLocalKeyword",
];

export const FORBIDDEN_SECRET_KEYS = [
  "appPassword",
  "pluginAccessToken",
  "promptWatchApiKey",
  "slackIncomingWebhookUrl",
  "SEMRUSH_API_KEY",
  "semrushApiKey",
];

const FORBIDDEN_TOKEN_PREFIXES = ["gho_", "ghp_", "github_pat_", "sk-or-", "Bearer ", "semrtkn-"];

/**
 * @param {unknown} value
 * @returns {unknown}
 */
/** Keys dropped from exported JSON (timestamps + credential hints, never real secrets). */
const STRIP_EXPORT_KEYS = new Set(["fetchedAt", "keyHint"]);

export function stripFetchedAt(value) {
  if (Array.isArray(value)) {
    return value.map(stripFetchedAt);
  }
  if (value && typeof value === "object") {
    /** @type {Record<string, unknown>} */
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (STRIP_EXPORT_KEYS.has(k)) continue;
      out[k] = stripFetchedAt(v);
    }
    return out;
  }
  return value;
}

/**
 * @param {object} site
 * @param {string} [slug]
 * @returns {Record<string, unknown>}
 */
export function sanitizeProfile(site, slug) {
  /** @type {Record<string, unknown>} */
  const out = {};
  for (const key of PROFILE_ALLOWLIST) {
    if (site[key] !== undefined) {
      out[key] = site[key];
    }
  }
  if (slug && !out.slug) out.slug = slug;
  if (!out.domain && typeof out.siteUrl === "string") {
    out.domain = hostFromUrl(out.siteUrl);
  }
  return out;
}

/**
 * @param {string} url
 * @returns {string}
 */
export function hostFromUrl(url) {
  try {
    const u = new URL(url.includes("://") ? url : `https://${url}`);
    return u.hostname.replace(/^www\./, "");
  } catch {
    return String(url || "")
      .replace(/^https?:\/\//, "")
      .replace(/^www\./, "")
      .split("/")[0];
  }
}

/**
 * @param {string} name
 * @returns {string}
 */
export function clientSlugFromName(name) {
  const base = String(name || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return base || "client";
}

/**
 * Stable JSON with sorted object keys (arrays keep order).
 * @param {unknown} value
 * @returns {string}
 */
export function stableStringify(value) {
  return `${JSON.stringify(value, replacerSorted, 2)}\n`;
}

/**
 * @param {string} _key
 * @param {unknown} value
 */
function replacerSorted(_key, value) {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    /** @type {Record<string, unknown>} */
    const sorted = {};
    for (const k of Object.keys(value).sort()) {
      sorted[k] = /** @type {Record<string, unknown>} */ (value)[k];
    }
    return sorted;
  }
  return value;
}

/**
 * @param {Array<object>} rows
 * @param {(row: object) => string} keyFn
 * @returns {string}
 */
export function toJsonl(rows, keyFn) {
  const sorted = [...rows].sort((a, b) => keyFn(a).localeCompare(keyFn(b)));
  return sorted.map((row) => JSON.stringify(row)).join("\n") + (sorted.length ? "\n" : "");
}

/**
 * @param {Array<{ date?: string, [k: string]: unknown }>} daily
 * @returns {Array<object>}
 */
export function rollupGa4Monthly(daily) {
  /** @type {Map<string, { month: string, sessions: number, engagedSessions: number, eventCount: number, keyEvents: number, engagementRateW: number, durationW: number }>} */
  const by = new Map();
  for (const d of daily || []) {
    const date = String(d.date || "");
    const month = date.slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(month)) continue;
    const s = Number(d.sessions) || 0;
    const acc = by.get(month) || {
      month,
      sessions: 0,
      engagedSessions: 0,
      eventCount: 0,
      keyEvents: 0,
      engagementRateW: 0,
      durationW: 0,
    };
    acc.sessions += s;
    acc.engagedSessions += Number(d.engagedSessions) || 0;
    acc.eventCount += Number(d.eventCount) || 0;
    acc.keyEvents += Number(d.keyEvents) || 0;
    acc.engagementRateW += (Number(d.engagementRate) || 0) * s;
    acc.durationW += (Number(d.averageSessionDurationSec) || 0) * s;
    by.set(month, acc);
  }
  return [...by.values()]
    .sort((a, b) => a.month.localeCompare(b.month))
    .map((acc) => {
      const den = Math.max(1, acc.sessions);
      return {
        month: acc.month,
        ga4: {
          sessions: acc.sessions,
          engagedSessions: acc.engagedSessions,
          engagementRate: acc.sessions > 0 ? acc.engagementRateW / den : 0,
          averageSessionDurationSec: Math.round(acc.durationW / den),
          eventCount: acc.eventCount,
          keyEvents: acc.keyEvents,
        },
      };
    });
}

/**
 * @param {Array<{ date?: string, clicks?: number, impressions?: number, avgPosition?: number }>} series
 * @returns {Array<object>}
 */
export function rollupGscMonthly(series) {
  /** @type {Map<string, { month: string, clicks: number, impressions: number, positionSum: number }>} */
  const by = new Map();
  for (const d of series || []) {
    const date = String(d.date || "");
    const month = date.slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(month)) continue;
    const impr = Number(d.impressions) || 0;
    const acc = by.get(month) || { month, clicks: 0, impressions: 0, positionSum: 0 };
    acc.clicks += Number(d.clicks) || 0;
    acc.impressions += impr;
    acc.positionSum += (Number(d.avgPosition) || 0) * impr;
    by.set(month, acc);
  }
  return [...by.values()]
    .sort((a, b) => a.month.localeCompare(b.month))
    .map((acc) => ({
      month: acc.month,
      gsc: {
        clicks: acc.clicks,
        impressions: acc.impressions,
        ctr: acc.impressions > 0 ? acc.clicks / acc.impressions : 0,
        avgPosition: acc.impressions > 0 ? acc.positionSum / acc.impressions : 0,
      },
    }));
}

/**
 * Merge GA4, GSC, and NDUS month maps into one sorted list of records.
 * @param {Array<object>} ga4Months
 * @param {Array<object>} gscMonths
 * @param {Array<{ month: string, ndus: object }>} ndusMonths
 * @returns {Array<object>}
 */
export function mergeMonthlySummaries(ga4Months, gscMonths, ndusMonths) {
  /** @type {Map<string, Record<string, unknown>>} */
  const by = new Map();
  for (const row of ga4Months || []) {
    const month = String(/** @type {{ month?: string }} */ (row).month || "");
    if (!month) continue;
    by.set(month, { ...(by.get(month) || { month }), ...row });
  }
  for (const row of gscMonths || []) {
    const month = String(/** @type {{ month?: string }} */ (row).month || "");
    if (!month) continue;
    by.set(month, { ...(by.get(month) || { month }), ...row });
  }
  for (const row of ndusMonths || []) {
    const month = String(row.month || "");
    if (!month) continue;
    by.set(month, { ...(by.get(month) || { month }), ...row });
  }
  return [...by.values()].sort((a, b) => String(a.month).localeCompare(String(b.month)));
}

/**
 * Strip data-URL image blobs from Local Grid scan documents.
 * @param {unknown} value
 * @returns {unknown}
 */
export function stripDataImageUrls(value) {
  if (typeof value === "string") {
    if (value.startsWith("data:image/")) return null;
    return value;
  }
  if (Array.isArray(value)) {
    return value.map(stripDataImageUrls);
  }
  if (value && typeof value === "object") {
    /** @type {Record<string, unknown>} */
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = stripDataImageUrls(v);
    }
    return out;
  }
  return value;
}

/**
 * @param {object} input
 * @returns {string}
 */
export function buildClientSummaryMd(input) {
  const {
    profile,
    snap30,
    snap90,
    snap12,
    localGridIndex,
    calendarBounds,
  } = input;
  const name = profile?.name || profile?.slug || "Client";
  const lines = [
    `# ${name}`,
    "",
    `- Slug: \`${profile?.slug || ""}\``,
    `- Site: ${profile?.siteUrl || ""}`,
    `- Domain: ${profile?.domain || ""}`,
    `- Warehouse: ${calendarBounds?.minDate || "?"} → ${calendarBounds?.maxDate || "?"}`,
    "",
    "## Periods",
    "",
  ];

  for (const [label, snap] of [
    ["Last 30 days", snap30],
    ["Last 90 days", snap90],
    ["Last 12 months", snap12],
  ]) {
    lines.push(`### ${label}`);
    lines.push("");
    lines.push(...periodBulletLines(snap));
    lines.push("");
  }

  const scans = Array.isArray(localGridIndex?.scans) ? localGridIndex.scans : [];
  const latest = scans[0];
  lines.push("## Local Grid");
  lines.push("");
  if (!latest) {
    lines.push("- No saved scans.");
  } else {
    lines.push(
      `- Latest: ${latest.scanDateLabel || latest.scanDateIso || latest.scanId} · keyword \`${latest.keyword || ""}\` · avgRank ${fmtNum(latest.avgRank)} · TARP ${fmtNum(latest.tarp)} · points ${latest.pointCount ?? 0}`,
    );
    lines.push(`- Saved scans: ${scans.length}`);
  }
  lines.push("");
  const archiveManifest = input.archiveManifest;
  lines.push("## Site archive");
  lines.push("");
  if (!archiveManifest || typeof archiveManifest !== "object") {
    lines.push("- No Wayback site archive yet.");
  } else {
    lines.push(
      `- Last pull: ${archiveManifest.lastPulledAt || "?"} (${archiveManifest.lastPullStatus || "?"}) · items ${fmtNum(archiveManifest.totalItems)} · blobs ${fmtNum(archiveManifest.totalBlobs)} · changes ${fmtNum(archiveManifest.totalChanges)}`,
    );
    lines.push(`- Path: clients/${profile?.slug || ""}/archive/`);
  }
  lines.push("");
  return lines.join("\n");
}

/**
 * @param {object|null|undefined} snap
 * @returns {string[]}
 */
function periodBulletLines(snap) {
  if (!snap || typeof snap !== "object") {
    return ["- No warehouse snapshot."];
  }
  const ga4 = snap.ga4?.totals || snap.ga4;
  const gsc = snap.gsc?.stats?.currentPeriod || snap.gsc?.stats;
  const ndus = snap.ndusLeads?.primary || snap.ndusLeads;
  const pw = snap.promptwatch;
  const lines = [];
  if (ga4 && !ga4.skipped) {
    lines.push(
      `- GA4 organic: sessions ${fmtNum(ga4.sessions)} · engaged ${fmtNum(ga4.engagedSessions)} · key events ${fmtNum(ga4.keyEvents)}`,
    );
  } else {
    lines.push(`- GA4 organic: ${ga4?.error || "empty"}`);
  }
  if (gsc && !snap.gsc?.skipped) {
    lines.push(
      `- GSC: clicks ${fmtNum(gsc.clicks)} · impressions ${fmtNum(gsc.impressions)} · avg position ${fmtNum(gsc.avgPosition)} · keywords ${fmtNum(gsc.searchTermsCount)}`,
    );
  } else {
    lines.push(`- GSC: ${snap.gsc?.error || "empty"}`);
  }
  if (ndus && !snap.ndusLeads?.skipped) {
    const by = ndus.by_source || {};
    lines.push(
      `- SEO leads: organic ${fmtNum(by.google_organic ?? ndus.organicLeads)} · GBP ${fmtNum(by.google_business ?? ndus.gbpLeads)} · total ${fmtNum(ndus.leads)}`,
    );
  } else {
    lines.push(`- SEO leads: ${snap.ndusLeads?.error || "empty"}`);
  }
  if (pw && !pw.skipped) {
    lines.push(
      `- PromptWatch: visibility ${fmtNum(pw.visibilityPct)}% (Δ ${fmtNum(pw.visibilityDelta)}) · SoV ${fmtNum(pw.shareOfVoicePct)}% · sentiment ${fmtNum(pw.sentimentScore)}`,
    );
    const brands = Array.isArray(pw.topBrands) ? pw.topBrands.slice(0, 5) : [];
    if (brands.length) {
      lines.push(
        `- Top brands: ${brands.map((b) => `${b.name} (${fmtNum(b.visibilityPct)}%)`).join(", ")}`,
      );
    }
    const cited = Array.isArray(pw.citedUrls) ? pw.citedUrls.length : 0;
    const prompts = Array.isArray(pw.trackedPrompts) ? pw.trackedPrompts.length : 0;
    lines.push(`- Citations / tracked prompts: ${cited} / ${prompts}`);
  } else {
    lines.push(`- PromptWatch: ${pw?.error || "empty"}`);
  }
  return lines;
}

/**
 * @param {unknown} n
 * @returns {string}
 */
function fmtNum(n) {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return "—";
  const v = Number(n);
  if (Number.isInteger(v)) return String(v);
  return String(Math.round(v * 10) / 10);
}

/**
 * @param {object} catalog
 * @returns {string}
 */
export function buildLlmsTxt(catalog) {
  const clients = Array.isArray(catalog.clients) ? catalog.clients : [];
  const lines = [
    "# Neo Pulse SEO Data (agent map)",
    "",
    "Private warehouse mirror of client SEO + AI visibility from pulse-host-wp-hub.",
    "Prefer SUMMARY.md and catalog.json for discovery. Use snapshots for Read API-shaped JSON.",
    "Use timeseries/*.jsonl for full daily history. Use monthly/*.jsonl for month rollups.",
    "",
    `GeneratedAt: ${catalog.generatedAt || ""}`,
    `SchemaVersion: ${catalog.schemaVersion || ""}`,
    `ClientCount: ${clients.length}`,
    "",
    "## Root",
    "",
    "- catalog.json — client directory, bounds, file paths",
    "- portfolio/latest.json — agency rollups (last_30 / last_90 / last_12_months)",
    "- portfolio/summary.md — compact agency overview",
    "- schemas/white-label-v1.schema.json — hub schema document",
    "- schemas/catalog.schema.json — catalog contract",
    "- schemas/semrush-archive-v1.schema.json — Semrush keyword archive contract",
    "- schemas/site-archive-v1.schema.json — Wayback site archive contract (Pulse SEO only, zero ACF)",
    "- semrush/manifest.json — Semrush keyword archive totals + spend",
    "- semrush/keywords/us.jsonl | ca.jsonl — deduped keyword warehouse",
    "- semrush/questions/us.jsonl | ca.jsonl — FAQ / question keywords",
    "- semrush/competitors/index.json — blinds-niche competitor directory",
    "",
    "## Clients",
    "",
  ];
  for (const c of clients) {
    lines.push(`### ${c.name || c.slug}`);
    lines.push(`- Path: clients/${c.slug}/`);
    lines.push(`- Summary: clients/${c.slug}/SUMMARY.md`);
    lines.push(`- Profile: clients/${c.slug}/profile.json`);
    lines.push(
      `- Snapshots: clients/${c.slug}/snapshots/last_7.json | last_30.json | last_90.json | last_12_months.json`,
    );
    lines.push(
      `- Timeseries: clients/${c.slug}/timeseries/ga4-daily.jsonl | gsc-daily.jsonl | promptwatch-daily.jsonl`,
    );
    lines.push(
      `- Monthly: clients/${c.slug}/monthly/summary.jsonl | gsc-top-keywords.jsonl`,
    );
    lines.push(`- PromptWatch snapshot: clients/${c.slug}/promptwatch/snapshot.json`);
    lines.push(`- Local Grid: clients/${c.slug}/local-grid/index.json`);
    lines.push(
      `- Semrush: clients/${c.slug}/semrush/organic-keywords.jsonl | position-tracking.jsonl | competitors.json`,
    );
    lines.push(
      `- Site archive: clients/${c.slug}/archive/manifest.json | index.jsonl | items/ | blobs/ | revisions/ | changes.jsonl`,
    );
    lines.push("");
  }
  return lines.join("\n");
}

/**
 * @param {object} portfolio
 * @returns {string}
 */
export function buildPortfolioSummaryMd(portfolio) {
  const accounts = Array.isArray(portfolio?.accounts) ? portfolio.accounts : [];
  const lines = [
    "# Agency SEO portfolio",
    "",
    `- Accounts: ${portfolio?.summary?.accountCount ?? accounts.length}`,
    `- Avg visibility: ${fmtNum(portfolio?.summary?.avgVisibilityPct)}%`,
    `- Total organic+GBP leads (period): ${fmtNum(portfolio?.summary?.totalOrganicLeads)}`,
    `- Period: ${portfolio?.period?.startDate || "?"} → ${portfolio?.period?.endDate || "?"}`,
    "",
    "## Clients",
    "",
  ];
  for (const a of accounts) {
    const site = a.site || {};
    lines.push(
      `- **${site.name || site.slug}** (\`${site.slug}\`): visibility ${fmtNum(a.visibilityPct)}% (Δ ${fmtNum(a.visibilityDelta)}) · SoV ${fmtNum(a.shareOfVoicePct)}% · leads ${fmtNum((a.organicLeads || 0) + (a.gbpLeads || 0))}`,
    );
  }
  lines.push("");
  return lines.join("\n");
}

export const CATALOG_SCHEMA = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  title: "Neo Pulse SEO Data Catalog",
  type: "object",
  required: ["schemaVersion", "generatedAt", "hubBase", "clients"],
  properties: {
    schemaVersion: { type: "string" },
    generatedAt: { type: "string" },
    hubBase: { type: "string" },
    presets: { type: "array", items: { type: "string" } },
    clients: {
      type: "array",
      items: {
        type: "object",
        required: ["slug", "name", "siteId", "paths"],
        properties: {
          slug: { type: "string" },
          name: { type: "string" },
          siteId: { type: "string" },
          domain: { type: "string" },
          calendarBounds: { type: "object" },
          syncStatus: { type: "object" },
          paths: { type: "object" },
        },
      },
    },
  },
};

/**
 * Walk generated data files and throw if secrets appear.
 * Skips exporter source under .sync/ (those files name forbidden keys on purpose).
 * @param {Map<string, string>|Record<string, string>} files
 */
export function assertNoSecretsInFiles(files) {
  const entries = files instanceof Map ? [...files.entries()] : Object.entries(files);
  /** @type {string[]} */
  const hits = [];
  for (const [rel, content] of entries) {
    if (rel.startsWith(".sync/") || /\.(mjs|js|cjs|ts)$/i.test(rel)) {
      continue;
    }
    if (/\.json$/i.test(rel)) {
      try {
        walkJsonForSecrets(JSON.parse(content), rel, hits);
      } catch {
        hits.push(`${rel}: invalid JSON during secret scan`);
      }
      continue;
    }
    if (/\.jsonl$/i.test(rel)) {
      for (const [i, line] of content.split(/\r?\n/).entries()) {
        if (!line.trim()) continue;
        try {
          walkJsonForSecrets(JSON.parse(line), `${rel}:${i + 1}`, hits);
        } catch {
          hits.push(`${rel}:${i + 1}: invalid JSONL during secret scan`);
        }
      }
      continue;
    }
    for (const prefix of FORBIDDEN_TOKEN_PREFIXES) {
      if (content.includes(prefix)) {
        hits.push(`${rel}: forbidden token prefix ${prefix.trim()}`);
      }
    }
  }
  if (hits.length) {
    throw new Error(`Secret guard failed:\n${hits.join("\n")}`);
  }
}

/**
 * @param {unknown} value
 * @param {string} pathLabel
 * @param {string[]} hits
 */
function walkJsonForSecrets(value, pathLabel, hits) {
  if (Array.isArray(value)) {
    for (const [i, item] of value.entries()) {
      walkJsonForSecrets(item, `${pathLabel}[${i}]`, hits);
    }
    return;
  }
  if (!value || typeof value !== "object") {
    if (typeof value === "string") {
      for (const prefix of FORBIDDEN_TOKEN_PREFIXES) {
        if (value.includes(prefix)) {
          hits.push(`${pathLabel}: forbidden token prefix ${prefix.trim()}`);
        }
      }
    }
    return;
  }
  for (const [k, v] of Object.entries(value)) {
    if (FORBIDDEN_SECRET_KEYS.includes(k) && v !== null && v !== undefined && v !== "") {
      hits.push(`${pathLabel}: forbidden key ${k}`);
    }
    walkJsonForSecrets(v, `${pathLabel}.${k}`, hits);
  }
}

/**
 * Extract PromptWatch snapshot fields from a client payload.
 * @param {object} snap
 * @returns {object}
 */
export function extractPromptwatchSnapshot(snap) {
  const pw = snap?.promptwatch;
  if (!pw || pw.skipped) {
    return { success: false, skipped: true, reason: pw?.reason || "empty", error: pw?.error || "" };
  }
  return {
    success: true,
    projectId: pw.projectId || "",
    projectName: pw.projectName || "",
    citedUrls: pw.citedUrls || [],
    trackedPrompts: pw.trackedPrompts || [],
    topBrands: pw.topBrands || [],
  };
}

/**
 * @param {object} snap
 * @returns {Array<object>}
 */
export function ga4DailyRows(snap) {
  const daily = snap?.ga4?.daily;
  return Array.isArray(daily) ? daily.map((d) => ({ ...d })) : [];
}

/**
 * @param {object} snap
 * @returns {Array<object>}
 */
export function gscDailyRows(snap) {
  const series = snap?.gsc?.timeseries;
  return Array.isArray(series) ? series.map((d) => ({ ...d })) : [];
}

/**
 * @param {object} snap
 * @returns {Array<object>}
 */
export function promptwatchDailyRows(snap) {
  const vis = snap?.promptwatch?.visibilitySeries;
  const sent = snap?.promptwatch?.sentimentSeries;
  const brand = snap?.promptwatch?.brandSeries;
  /** @type {Map<string, Record<string, unknown>>} */
  const by = new Map();
  for (const p of vis || []) {
    by.set(p.date, { date: p.date, visibilityPct: p.value });
  }
  for (const p of sent || []) {
    const row = by.get(p.date) || { date: p.date };
    row.sentimentScore = p.value;
    by.set(p.date, row);
  }
  for (const p of brand || []) {
    const row = by.get(p.date) || { date: p.date };
    row.brands = p.brands;
    by.set(p.date, row);
  }
  return [...by.values()].sort((a, b) => String(a.date).localeCompare(String(b.date)));
}

/**
 * Resolve a White Label calendar preset to UTC start/end (end = yesterday UTC).
 * Mirrors Neo_Pulse_App_Organic_Dashboard_White_Label_Schema presets used by the hub.
 * @param {string} preset
 * @param {string} [yesterdayYmd]
 * @returns {{ startDate: string, endDate: string, preset: string }}
 */
export function resolvePresetRange(preset, yesterdayYmd) {
  const yesterday = yesterdayYmd || utcYesterday();
  const end = yesterday;
  const addDays = (ymd, delta) => {
    const t = Date.parse(`${ymd}T00:00:00Z`) + delta * 86400000;
    return new Date(t).toISOString().slice(0, 10);
  };
  const firstOfMonth = (ymd) => `${ymd.slice(0, 7)}-01`;
  const map = {
    yesterday: { startDate: yesterday, endDate: yesterday },
    last_7: { startDate: addDays(yesterday, -6), endDate: yesterday },
    last_28: { startDate: addDays(yesterday, -27), endDate: yesterday },
    last_30: { startDate: addDays(yesterday, -29), endDate: yesterday },
    last_60: { startDate: addDays(yesterday, -59), endDate: yesterday },
    last_90: { startDate: addDays(yesterday, -89), endDate: yesterday },
    last_12_months: { startDate: addDays(yesterday, -364), endDate: yesterday },
    last_3_months: (() => {
      // Approximate: first day of month 2 months before yesterday's month through yesterday.
      const d = new Date(`${yesterday}T00:00:00Z`);
      d.setUTCMonth(d.getUTCMonth() - 2, 1);
      return { startDate: d.toISOString().slice(0, 10), endDate: yesterday };
    })(),
    last_6_months: (() => {
      const d = new Date(`${yesterday}T00:00:00Z`);
      d.setUTCMonth(d.getUTCMonth() - 5, 1);
      return { startDate: d.toISOString().slice(0, 10), endDate: yesterday };
    })(),
    last_month: (() => {
      const d = new Date(`${yesterday}T00:00:00Z`);
      const firstThis = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
      const lastPrev = new Date(firstThis.getTime() - 86400000);
      const firstPrev = new Date(Date.UTC(lastPrev.getUTCFullYear(), lastPrev.getUTCMonth(), 1));
      return {
        startDate: firstPrev.toISOString().slice(0, 10),
        endDate: lastPrev.toISOString().slice(0, 10),
      };
    })(),
    this_month: { startDate: firstOfMonth(yesterday), endDate: yesterday },
  };
  const range = map[preset];
  if (!range) {
    throw new Error(`Unsupported preset for local resolution: ${preset}`);
  }
  return { ...range, preset };
}

/** @returns {string} */
export function utcYesterday() {
  return new Date(Date.now() - 86400000).toISOString().slice(0, 10);
}

/**
 * Calendar month list between inclusive YYYY-MM-DD bounds.
 * @param {string} minDate
 * @param {string} maxDate
 * @returns {Array<{ month: string, startDate: string, endDate: string }>}
 */
export function listMonthsInclusive(minDate, maxDate) {
  if (!minDate || !maxDate || minDate > maxDate) return [];
  const out = [];
  let y = Number(minDate.slice(0, 4));
  let m = Number(minDate.slice(5, 7));
  const endY = Number(maxDate.slice(0, 4));
  const endM = Number(maxDate.slice(5, 7));
  while (y < endY || (y === endY && m <= endM)) {
    const month = `${y}-${String(m).padStart(2, "0")}`;
    const startDate = `${month}-01`;
    const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    let endDate = `${month}-${String(lastDay).padStart(2, "0")}`;
    if (endDate > maxDate) endDate = maxDate;
    let clippedStart = startDate;
    if (clippedStart < minDate) clippedStart = minDate;
    if (clippedStart <= endDate) {
      out.push({ month, startDate: clippedStart, endDate });
    }
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}

/**
 * Derive overall calendar bounds from sync-status site sources.
 * @param {object|null} sources
 * @returns {{ minDate: string|null, maxDate: string|null, bySource: Record<string, { minDate: string|null, maxDate: string|null }> }}
 */
export function boundsFromSyncSources(sources) {
  /** @type {Record<string, { minDate: string|null, maxDate: string|null }>} */
  const bySource = {};
  let minDate = null;
  let maxDate = null;
  for (const [source, row] of Object.entries(sources || {})) {
    if (!row || typeof row !== "object") continue;
    const earliest = row.earliestDate || null;
    const latest = row.latestDate || null;
    bySource[source] = { minDate: earliest, maxDate: latest };
    if (earliest && (!minDate || earliest < minDate)) minDate = earliest;
    if (latest && (!maxDate || latest > maxDate)) maxDate = latest;
  }
  return { minDate, maxDate, bySource };
}

/**
 * Client file path map for catalog.json.
 * @param {string} slug
 */
export function clientPaths(slug) {
  const base = `clients/${slug}`;
  return {
    summary: `${base}/SUMMARY.md`,
    profile: `${base}/profile.json`,
    snapshots: {
      last_7: `${base}/snapshots/last_7.json`,
      last_30: `${base}/snapshots/last_30.json`,
      last_90: `${base}/snapshots/last_90.json`,
      last_12_months: `${base}/snapshots/last_12_months.json`,
    },
    timeseries: {
      ga4: `${base}/timeseries/ga4-daily.jsonl`,
      gsc: `${base}/timeseries/gsc-daily.jsonl`,
      promptwatch: `${base}/timeseries/promptwatch-daily.jsonl`,
    },
    monthly: {
      summary: `${base}/monthly/summary.jsonl`,
      gscTopKeywords: `${base}/monthly/gsc-top-keywords.jsonl`,
    },
    promptwatchSnapshot: `${base}/promptwatch/snapshot.json`,
    localGridIndex: `${base}/local-grid/index.json`,
    localGridScansDir: `${base}/local-grid/scans`,
    semrush: {
      organic: `${base}/semrush/organic-keywords.jsonl`,
      positionTracking: `${base}/semrush/position-tracking.jsonl`,
      competitors: `${base}/semrush/competitors.json`,
      ranked: `${base}/semrush/ranked.json`,
    },
    archive: {
      manifest: `${base}/archive/manifest.json`,
      index: `${base}/archive/index.jsonl`,
      itemsDir: `${base}/archive/items`,
      blobsDir: `${base}/archive/blobs`,
      revisionsDir: `${base}/archive/revisions`,
      changes: `${base}/archive/changes.jsonl`,
    },
  };
}
