#!/usr/bin/env node
/**
 * Pull all client SEO data from the Render hub and publish to
 * neodigitalca/neo-pulse-seo-data (private, agent-optimized).
 *
 * Usage:
 *   node scripts/export-seo-data-to-github.mjs
 *   node scripts/export-seo-data-to-github.mjs --dry-run
 *   node scripts/export-seo-data-to-github.mjs --skip-push
 *   node scripts/export-seo-data-to-github.mjs --site=blind-magic
 *   node scripts/export-seo-data-to-github.mjs --repo=neodigitalca/neo-pulse-seo-data
 *   node scripts/export-seo-data-to-github.mjs --out=tmp/seo-data-preview
 *   node scripts/export-seo-data-to-github.mjs --full-months
 *
 * Env (required):
 *   NEO_PULSE_APP_WHITE_LABEL_READ_API_KEY
 *   NEO_PULSE_APP_WHITE_LABEL_SYNC_KEY
 *   PULSE_HOST_API_TOKEN
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildSeoDataFiles, writeFileMap } from "./seo-data-export/build-seo-files.mjs";
import { ensureRepoClone, publishFileMap, writeFileMapToDisk } from "./seo-data-export/git-publish.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.join(__dirname, "..");
const DEFAULT_REPO = "neodigitalca/neo-pulse-seo-data";

function loadDotEnv(filePath) {
  /** @type {Record<string, string>} */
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

function mergeEnvFromFiles() {
  const dotenv = loadDotEnv(path.join(REPO_ROOT, ".env"));
  const dotenvLocal = loadDotEnv(path.join(REPO_ROOT, ".env.local"));
  const merged = { ...dotenv, ...dotenvLocal };
  for (const key of [
    "NEO_PULSE_APP_WHITE_LABEL_READ_API_KEY",
    "NEO_PULSE_APP_WHITE_LABEL_SYNC_KEY",
    "WHITE_LABEL_SYNC_KEY",
    "PULSE_HOST_API_TOKEN",
    "NEO_PULSE_WL_HUB_BASE",
    "NEO_PULSE_HUB_API_BASE",
  ]) {
    if (!process.env[key] && merged[key]) {
      process.env[key] = merged[key];
    }
  }
}

function parseArgs(argv) {
  /** @type {{ dryRun: boolean, skipPush: boolean, fullMonths: boolean, site: string|null, repo: string, out: string|null }} */
  const opts = {
    dryRun: false,
    skipPush: false,
    fullMonths: false,
    site: null,
    repo: DEFAULT_REPO,
    out: null,
  };
  for (const arg of argv) {
    if (arg === "--dry-run") opts.dryRun = true;
    else if (arg === "--skip-push") opts.skipPush = true;
    else if (arg === "--full-months") opts.fullMonths = true;
    else if (arg.startsWith("--site=")) opts.site = arg.slice("--site=".length).trim() || null;
    else if (arg.startsWith("--repo=")) opts.repo = arg.slice("--repo=".length).trim() || DEFAULT_REPO;
    else if (arg.startsWith("--out=")) opts.out = arg.slice("--out=".length).trim() || null;
  }
  return opts;
}

async function main() {
  mergeEnvFromFiles();
  const opts = parseArgs(process.argv.slice(2));

  let existingRoot = null;
  let publishRoot = null;

  if (opts.out) {
    publishRoot = path.resolve(opts.out);
    fs.mkdirSync(publishRoot, { recursive: true });
    existingRoot = publishRoot;
  } else if (!opts.dryRun) {
    const workParent = path.join(REPO_ROOT, "tmp", "seo-data-repos");
    publishRoot = ensureRepoClone(opts.repo, workParent);
    existingRoot = publishRoot;
  } else {
    publishRoot = path.join(REPO_ROOT, "tmp", "seo-data-dry-run");
    fs.mkdirSync(publishRoot, { recursive: true });
    existingRoot = fs.existsSync(path.join(REPO_ROOT, "tmp", "seo-data-repos", "neo-pulse-seo-data"))
      ? path.join(REPO_ROOT, "tmp", "seo-data-repos", "neo-pulse-seo-data")
      : null;
  }

  const { files, catalog, clientCount } = await buildSeoDataFiles({
    env: process.env,
    existingRoot,
    fullMonths: opts.fullMonths,
    siteFilter: opts.site,
  });

  console.log(`\nBuilt ${files.size} files for ${clientCount} clients (schema ${catalog.schemaVersion})`);

  if (opts.dryRun) {
    writeFileMap(publishRoot, files);
    console.log(`Dry-run wrote preview to ${publishRoot} (no git commit/push)`);
    return;
  }

  if (opts.out) {
    writeFileMapToDisk(publishRoot, files);
    console.log(`Wrote ${files.size} files to ${publishRoot} (no git commit/push for --out)`);
    return;
  }

  const result = publishFileMap(publishRoot, files, {
    skipPush: opts.skipPush,
    message: `chore: SEO data sync ${new Date().toISOString().slice(0, 10)} (${clientCount} clients)`,
  });
  console.log(
    `Publish ${opts.repo}: committed=${result.committed} pushed=${result.pushed} changed=${result.changed}`,
  );
}

main().catch((err) => {
  console.error(err?.stack || String(err));
  process.exit(1);
});
