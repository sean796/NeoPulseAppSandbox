#!/usr/bin/env node
/**
 * Pull full-history Google Ads exports for every MCC client (+ direct-login accounts).
 * One API call per client per calendar year (merged locally) to avoid huge single responses.
 *
 * Usage: node scripts/pull-google-ads-historical-export.mjs [--base URL] [--start YYYY-MM-DD] [--end YYYY-MM-DD]
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { NON_MCC_GOOGLE_ADS_CLIENTS } from "./google-ads-client-aliases.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.join(__dirname, "..");
const SNAPSHOT_PATH = path.join(REPO_ROOT, "src", "lib", "google-ads", "mcc-clients.snapshot.json");
const DEFAULT_START = "2010-01-01";

const MERGE_KEYS = [
  "accountDaily",
  "accountMonthly",
  "campaignMonthly",
  "keywordMonthly",
  "searchTermMonthly",
];

function parseArgv(argv) {
  let base = "http://127.0.0.1:8080";
  let startDate = DEFAULT_START;
  let endDate = new Date().toISOString().slice(0, 10);
  /** @type {Set<string>} */
  const onlyIds = new Set();
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === "--base" && argv[i + 1]) base = argv[++i].replace(/\/$/, "");
    else if (argv[i] === "--start" && argv[i + 1]) startDate = argv[++i];
    else if (argv[i] === "--end" && argv[i + 1]) endDate = argv[++i];
    else if (argv[i] === "--customer-id" && argv[i + 1]) {
      onlyIds.add(String(argv[++i]).replace(/\D/g, ""));
    }
  }
  return { base, startDate, endDate, onlyIds };
}

function yearWindows(startDate, endDate) {
  const startYear = Number(startDate.slice(0, 4));
  const endYear = Number(endDate.slice(0, 4));
  /** @type {Array<{ startDate: string, endDate: string }>} */
  const out = [];
  for (let y = startYear; y <= endYear; y++) {
    const winStart = y === startYear ? startDate : `${y}-01-01`;
    const winEnd = y === endYear ? endDate : `${y}-12-31`;
    out.push({ startDate: winStart, endDate: winEnd });
  }
  return out;
}

function slugify(name) {
  return String(name)
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

function loadClientRows() {
  if (!fs.existsSync(SNAPSHOT_PATH)) {
    throw new Error(`Missing ${SNAPSHOT_PATH}; run npm run pull:google-ads-clients first.`);
  }
  const snap = JSON.parse(fs.readFileSync(SNAPSHOT_PATH, "utf8"));
  /** @type {Array<{ name: string, customerId: string }>} */
  const rows = [];
  for (const row of snap.clients ?? []) {
    rows.push({
      name: String(row.name ?? "").trim(),
      customerId: String(row.customerId ?? "").replace(/\D/g, ""),
    });
  }
  for (const row of snap.nonMccClients ?? NON_MCC_GOOGLE_ADS_CLIENTS) {
    rows.push({
      name: String(row.name ?? "").trim(),
      customerId: String(row.customerId ?? "").replace(/\D/g, ""),
    });
  }
  /** @type {Map<string, { customerId: string, names: string[] }>} */
  const byId = new Map();
  for (const { name, customerId } of rows) {
    if (!name || customerId.length !== 10) continue;
    const hit = byId.get(customerId);
    if (hit) {
      if (!hit.names.includes(name)) hit.names.push(name);
    } else {
      byId.set(customerId, { customerId, names: [name] });
    }
  }
  return [...byId.values()].sort((a, b) => a.names[0].localeCompare(b.names[0]));
}

async function fetchHistoricalYear(base, customerId, startDate, endDate) {
  const token = (process.env.PULSE_HOST_API_TOKEN || "").trim();
  const res = await fetch(`${base}/api/google-ads/fetch-historical-export`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { "X-Pulse-Host-Api-Token": token } : {}),
    },
    body: JSON.stringify({ customerId, startDate, endDate }),
  });
  const text = await res.text();
  let json;
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(`non-JSON HTTP ${res.status}: ${text.slice(0, 200)}`);
  }
  if (!res.ok || json.success !== true) {
    throw new Error(json.error || `fetch-historical-export HTTP ${res.status}`);
  }
  return json;
}

async function fetchHistoricalMerged(base, customerId, startDate, endDate) {
  const windows = yearWindows(startDate, endDate);
  /** @type {Record<string, unknown>} */
  let merged = null;
  /** @type {Array<{ startDate: string, endDate: string, error: string }>} */
  const yearErrors = [];
  for (const win of windows) {
    try {
      const part = await fetchHistoricalYear(base, customerId, win.startDate, win.endDate);
      if (!merged) {
        merged = {
          success: true,
          customerId: part.customerId,
          currencyCode: part.currencyCode,
          startDate,
          endDate,
          accountDaily: [],
          accountMonthly: [],
          campaignMonthly: [],
          keywordMonthly: [],
          searchTermMonthly: [],
          yearErrors: [],
        };
      }
      for (const key of MERGE_KEYS) {
        const rows = Array.isArray(part[key]) ? part[key] : [];
        merged[key].push(...rows);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      yearErrors.push({ startDate: win.startDate, endDate: win.endDate, error: msg });
      process.stdout.write(`\n    ! ${win.startDate}–${win.endDate}: ${msg} `);
    }
  }
  if (!merged) {
    throw new Error(yearErrors[0]?.error || "No year windows succeeded");
  }
  if (yearErrors.length > 0) {
    merged.yearErrors = yearErrors;
  }
  return merged;
}

const { base, startDate, endDate, onlyIds } = parseArgv(process.argv);
const outRoot = path.join(REPO_ROOT, "data", "google-ads", "historical", `${startDate}_to_${endDate}`);
let clients = loadClientRows();
if (onlyIds.size > 0) {
  clients = clients.filter((c) => onlyIds.has(c.customerId));
}

fs.mkdirSync(outRoot, { recursive: true });

/** @type {Array<Record<string, unknown>>} */
const manifestRows = [];

for (const client of clients) {
  const folder = `${client.customerId}-${slugify(client.names[0])}`;
  const dir = path.join(outRoot, folder);
  const jsonPath = path.join(dir, "historical-export.json");
  process.stdout.write(`Historical ${client.names[0]} (${client.customerId})… `);
  try {
    const payload = await fetchHistoricalMerged(base, client.customerId, startDate, endDate);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(jsonPath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
    manifestRows.push({
      customerId: client.customerId,
      names: client.names,
      ok: true,
      path: path.relative(REPO_ROOT, jsonPath).replace(/\\/g, "/"),
      accountDailyRows: payload.accountDaily?.length ?? 0,
      accountMonthlyRows: payload.accountMonthly?.length ?? 0,
      campaignMonthlyRows: payload.campaignMonthly?.length ?? 0,
      keywordMonthlyRows: payload.keywordMonthly?.length ?? 0,
      searchTermMonthlyRows: payload.searchTermMonthly?.length ?? 0,
    });
    console.log(
      `ok (daily ${payload.accountDaily?.length ?? 0}, kw ${payload.keywordMonthly?.length ?? 0}, terms ${payload.searchTermMonthly?.length ?? 0})`,
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    manifestRows.push({
      customerId: client.customerId,
      names: client.names,
      ok: false,
      error: msg,
    });
    console.log(`fail: ${msg}`);
  }
}

const manifest = {
  pulledAt: new Date().toISOString(),
  source: `${base}/api/google-ads/fetch-historical-export`,
  startDate,
  endDate,
  clientCount: clients.length,
  yearChunked: true,
  results: manifestRows,
};

fs.writeFileSync(path.join(outRoot, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`, "utf8");

const failed = manifestRows.filter((r) => !r.ok).length;
console.log(`\nWrote ${manifestRows.length - failed}/${manifestRows.length} exports → data/google-ads/historical/${startDate}_to_${endDate}/`);
if (failed > 0) process.exit(1);