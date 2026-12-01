#!/usr/bin/env node
/**
 * Import per-site OpenRouter keys into private neo-pulse-data/site-openrouter-keys.json.
 * Reads API Keys.txt ("Neo Pulse - Name: sk-or-v1-...") and/or a Bitwarden org export JSON.
 * Never prints full keys; never commits the store file.
 *
 * Usage:
 *   node scripts/import-site-openrouter-keys.mjs --keys "C:/Users/.../API Keys.txt" --bitwarden "C:/Users/.../bitwarden.json"
 *   node scripts/import-site-openrouter-keys.mjs --keys "..." --bitwarden "..." --data-dir "C:/.../neo-pulse-data"
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

function argValue(flag) {
  const idx = process.argv.indexOf(flag);
  if (idx < 0 || idx + 1 >= process.argv.length) return "";
  return process.argv[idx + 1];
}

function mask(key) {
  const k = String(key || "").trim();
  if (!k) return "";
  if (k.length <= 16) return `${k.slice(0, 4)}...`;
  return `${k.slice(0, 12)}...${k.slice(-4)}`;
}

function normalizeName(name) {
  return String(name || "")
    .toLowerCase()
    .replace(/[…]/g, "...")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function hostFromUrl(url) {
  try {
    const u = new URL(String(url || "").includes("://") ? url : `https://${url}`);
    return u.hostname.replace(/^www\./i, "").toLowerCase();
  } catch {
    return "";
  }
}

function loadSites() {
  const seedPath = path.join(repoRoot, "src/components/integrations/default-properties-seed.json");
  const seed = JSON.parse(fs.readFileSync(seedPath, "utf8"));
  const sites = Array.isArray(seed.sites) ? seed.sites : [];
  return sites.map((s) => ({
    id: String(s.id || ""),
    name: String(s.name || ""),
    siteUrl: String(s.siteUrl || ""),
    host: hostFromUrl(s.siteUrl),
    nameKey: normalizeName(s.name),
  }));
}

function parseKeysTxt(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return [];
  const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);
  const out = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const idx = trimmed.indexOf(":");
    if (idx < 0) continue;
    const label = trimmed.slice(0, idx).trim();
    const key = trimmed.slice(idx + 1).trim();
    if (!key.startsWith("sk-or-")) continue;
    const name = label.replace(/^Neo\s*Pulse\s*[-–—]\s*/i, "").trim();
    out.push({ name, key, source: "keys-txt" });
  }
  return out;
}

function parseBitwarden(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return [];
  const bw = JSON.parse(fs.readFileSync(filePath, "utf8"));
  const items = Array.isArray(bw.items) ? bw.items : [];
  const out = [];
  for (const item of items) {
    const notes = String(item.notes || "");
    const match = notes.match(/sk-or-v1-[A-Za-z0-9]+/);
    if (!match) continue;
    const name = String(item.name || "").replace(/\s*-\s*WordPress\s*$/i, "").trim();
    out.push({ name, key: match[0], source: "bitwarden" });
  }
  return out;
}

function matchSite(entry, sites) {
  const key = normalizeName(entry.name);
  const aliases = {
    "blind spot": "shutter spot",
    "in the shade": "in the shade",
  };
  const want = aliases[key] || key;
  let hit = sites.find((s) => s.nameKey === want || s.nameKey === key);
  if (hit) return hit;
  hit = sites.find((s) => s.nameKey.includes(want) || want.includes(s.nameKey));
  return hit || null;
}

function defaultDataDir() {
  const fromEnv = process.env.NEO_PULSE_DATA_DIR;
  if (fromEnv && String(fromEnv).trim()) return path.resolve(String(fromEnv).trim());
  const local = path.join(
    "C:",
    "Users",
    "Sean Craig",
    "wpstaging",
    "sites",
    "neopulse.local",
    "data",
    "php",
    "neo-pulse-data",
  );
  if (fs.existsSync(local)) return local;
  return path.join(repoRoot, "neo-pulse-data");
}

function main() {
  const keysPath = argValue("--keys") || "C:\\Users\\Sean Craig\\Downloads\\API Keys.txt";
  const bwPath =
    argValue("--bitwarden") ||
    "C:\\Users\\Sean Craig\\Downloads\\bitwarden_org_export_20261201094233 (1).json";
  const dataDir = argValue("--data-dir") || defaultDataDir();
  const outPath = path.join(dataDir, "site-openrouter-keys.json");

  const sites = loadSites();
  const entries = [...parseKeysTxt(keysPath), ...parseBitwarden(bwPath)];
  const bySiteId = new Map();
  const unmatched = [];

  for (const entry of entries) {
    const site = matchSite(entry, sites);
    if (!site) {
      unmatched.push(`${entry.name} (${entry.source})`);
      continue;
    }
    const prev = bySiteId.get(site.id);
    if (prev && prev.source === "keys-txt" && entry.source === "bitwarden") {
      continue;
    }
    bySiteId.set(site.id, {
      siteId: site.id,
      name: site.name,
      apiKey: entry.key,
      source: entry.source,
      keyHint: mask(entry.key),
      updatedAt: new Date().toISOString(),
    });
  }

  const existing = fs.existsSync(outPath)
    ? JSON.parse(fs.readFileSync(outPath, "utf8"))
    : { keys: {} };
  const keys = existing.keys && typeof existing.keys === "object" ? { ...existing.keys } : {};

  for (const row of bySiteId.values()) {
    keys[row.siteId] = {
      apiKey: row.apiKey,
      updatedAt: row.updatedAt,
      keyHint: row.keyHint,
    };
  }

  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(
    outPath,
    `${JSON.stringify({ keys, updatedAt: new Date().toISOString() }, null, 2)}\n`,
    "utf8",
  );

  console.log(`Wrote ${bySiteId.size} site keys -> ${outPath}`);
  for (const row of [...bySiteId.values()].sort((a, b) => a.name.localeCompare(b.name))) {
    console.log(`  ${row.name} [${row.siteId}] ${row.keyHint} (${row.source})`);
  }
  const covered = new Set(bySiteId.keys());
  const missing = sites.filter((s) => s.id && !covered.has(s.id));
  if (missing.length) {
    console.log(`Missing ${missing.length} sites:`);
    for (const s of missing) console.log(`  ${s.name} [${s.id}]`);
  }
  if (unmatched.length) {
    console.log("Unmatched entries:");
    for (const u of unmatched) console.log(`  ${u}`);
  }
}

main();
