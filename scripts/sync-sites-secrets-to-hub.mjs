#!/usr/bin/env node
/**
 * Seed server-only WordPress app passwords from gitignored default-properties-seed.json
 * into neo-pulse-data/sites-secrets.json, and optionally import to a hub via hub-data-import.
 *
 * Never prints passwords. Never commits sites-secrets.json.
 *
 * Usage:
 *   node scripts/sync-sites-secrets-to-hub.mjs
 *   node scripts/sync-sites-secrets-to-hub.mjs --hub https://pulse-host-wp-hub.onrender.com
 *   node scripts/sync-sites-secrets-to-hub.mjs --data-dir "C:/.../neo-pulse-data" --local-only
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SEED_PATH = path.join(REPO_ROOT, "src/components/integrations/default-properties-seed.json");

function argValue(flag) {
  const idx = process.argv.indexOf(flag);
  if (idx < 0 || idx + 1 >= process.argv.length) return "";
  return process.argv[idx + 1];
}

function loadDotEnv(filePath) {
  const out = {};
  if (!fs.existsSync(filePath)) return out;
  for (const line of fs.readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const eq = t.indexOf("=");
    if (eq < 1) continue;
    const k = t.slice(0, eq).trim();
    let v = t.slice(eq + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    out[k] = v;
  }
  return out;
}

function defaultDataDir() {
  const fromEnv = (process.env.NEO_PULSE_DATA_DIR || "").trim();
  if (fromEnv) return path.resolve(fromEnv);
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
  return path.join(REPO_ROOT, "neo-pulse-data");
}

function buildSecretsPayload() {
  if (!fs.existsSync(SEED_PATH)) {
    throw new Error(`Missing seed file: ${SEED_PATH}`);
  }
  const seed = JSON.parse(fs.readFileSync(SEED_PATH, "utf8"));
  const sites = Array.isArray(seed.sites) ? seed.sites : [];
  const rows = [];
  for (const site of sites) {
    if (!site || typeof site !== "object") continue;
    const id = String(site.id || "").trim();
    const appPassword = String(site.appPassword || "").trim();
    if (!id || !appPassword) continue;
    const row = { id, appPassword };
    const username = String(site.username || "").trim();
    const siteUrl = String(site.siteUrl || "").trim();
    if (username) row.username = username;
    if (siteUrl) row.siteUrl = siteUrl;
    rows.push(row);
  }
  return {
    sites: rows,
    updatedAt: new Date().toISOString(),
  };
}

async function importToHub(hubBase, token, data) {
  const url = `${hubBase.replace(/\/$/, "")}/api/integrations/hub-data-import`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-Pulse-Host-Api-Token": token,
    },
    body: JSON.stringify({ key: "sites-secrets", data }),
  });
  const text = await res.text();
  let body = {};
  try {
    body = JSON.parse(text);
  } catch {
    body = {};
  }
  if (!res.ok || body.ok === false) {
    throw new Error(`hub-data-import failed (${res.status}): ${body.error || text.slice(0, 200)}`);
  }
  return body;
}

async function main() {
  const dataDir = argValue("--data-dir") || defaultDataDir();
  const localOnly = process.argv.includes("--local-only");
  const hubArg = argValue("--hub");
  const payload = buildSecretsPayload();
  const outPath = path.join(dataDir, "sites-secrets.json");

  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  console.log(`Wrote ${payload.sites.length} site secrets to ${outPath}`);

  if (localOnly) {
    console.log("Local only; skipped hub import.");
    return;
  }

  const hub =
    hubArg ||
    (process.env.PULSE_HOST_API_BASE || "").trim() ||
    "https://pulse-host-wp-hub.onrender.com";
  const token =
    (process.env.PULSE_HOST_API_TOKEN || "").trim() ||
    (loadDotEnv(path.join(REPO_ROOT, ".env.local")).PULSE_HOST_API_TOKEN ||
      loadDotEnv(path.join(REPO_ROOT, ".env")).PULSE_HOST_API_TOKEN ||
      "").trim();

  if (!token) {
    console.log("PULSE_HOST_API_TOKEN not set; local write done, hub import skipped.");
    return;
  }

  await importToHub(hub, token, payload);
  console.log(`Imported sites-secrets to ${hub} (${payload.sites.length} sites)`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
