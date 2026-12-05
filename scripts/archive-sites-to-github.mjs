#!/usr/bin/env node
/**
 * Pull site archives via pulse-host-wp-hub and publish into neo-pulse-seo-data.
 *
 * Usage:
 *   node scripts/archive-sites-to-github.mjs
 *   node scripts/archive-sites-to-github.mjs --dry-run
 *   node scripts/archive-sites-to-github.mjs --skip-push
 *   node scripts/archive-sites-to-github.mjs --site=blind-magic
 *   node scripts/archive-sites-to-github.mjs --repo=neodigitalca/neo-pulse-seo-data
 *   node scripts/archive-sites-to-github.mjs --out=tmp/site-archive-preview
 *
 * Env (required for live pull):
 *   NEO_PULSE_APP_WHITE_LABEL_READ_API_KEY
 *   NEO_PULSE_APP_WHITE_LABEL_SYNC_KEY
 *   PULSE_HOST_API_TOKEN
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHubClient, requireHubCredentials } from "./seo-data-export/hub-client.mjs";
import { ensureRepoClone, publishFileMap, writeFileMapToDisk } from "./seo-data-export/git-publish.mjs";
import { runSiteArchive } from "./site-archive/run-archive.mjs";
import { assertNoSecretsInFiles } from "./seo-data-export/transform.mjs";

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
    "GITHUB_TOKEN",
    "NEO_PULSE_SEO_DATA_GITHUB_TOKEN",
  ]) {
    if (!process.env[key] && merged[key]) {
      process.env[key] = merged[key];
    }
  }
}

function parseArgs(argv) {
  /** @type {{ dryRun: boolean, skipPush: boolean, site: string|null, repo: string, out: string|null }} */
  const opts = {
    dryRun: false,
    skipPush: false,
    site: null,
    repo: DEFAULT_REPO,
    out: null,
  };
  for (const arg of argv) {
    if (arg === "--dry-run") opts.dryRun = true;
    else if (arg === "--skip-push") opts.skipPush = true;
    else if (arg.startsWith("--site=")) opts.site = arg.slice(7).trim() || null;
    else if (arg.startsWith("--repo=")) opts.repo = arg.slice(7).trim() || DEFAULT_REPO;
    else if (arg.startsWith("--out=")) opts.out = arg.slice(6).trim() || null;
  }
  return opts;
}

/**
 * @param {string} root
 * @returns {Map<string, string>}
 */
function collectArchiveTree(root) {
  /** @type {Map<string, string>} */
  const files = new Map();
  const walk = (abs) => {
    if (!fs.existsSync(abs)) return;
    for (const ent of fs.readdirSync(abs, { withFileTypes: true })) {
      const next = path.join(abs, ent.name);
      if (ent.isDirectory()) {
        walk(next);
        continue;
      }
      if (!ent.isFile()) continue;
      if (!/\.(json|jsonl|md|txt|yml|yaml|mjs)$/i.test(ent.name)) continue;
      const rel = path.relative(root, next).split(path.sep).join("/");
      if (!rel.startsWith("clients/") && !rel.startsWith("schemas/") && !rel.startsWith(".sync/") && !rel.startsWith(".github/")) {
        continue;
      }
      if (rel.includes("/archive/") || rel.includes("site-archive") || rel.endsWith("site-archive-v1.schema.json")) {
        files.set(rel, fs.readFileSync(next, "utf8"));
      }
    }
  };
  walk(root);
  return files;
}

async function main() {
  mergeEnvFromFiles();
  const opts = parseArgs(process.argv.slice(2));
  const creds = requireHubCredentials(process.env);
  const hub = createHubClient(creds);

  const outDir = opts.out
    ? path.resolve(opts.out)
    : opts.dryRun
      ? path.join(REPO_ROOT, "tmp", "site-archive-preview")
      : null;

  let repoDir = outDir;
  if (!opts.dryRun && !outDir) {
    repoDir = await ensureRepoClone(opts.repo, process.env);
  } else if (outDir) {
    fs.mkdirSync(outDir, { recursive: true });
    repoDir = outDir;
  }

  const result = await runSiteArchive({
    hub,
    root: /** @type {string} */ (repoDir),
    siteFilter: opts.site,
    includeRevisions: true,
    dryRun: opts.dryRun,
    log: (m) => console.log(m),
  });

  const archiveFiles = collectArchiveTree(/** @type {string} */ (repoDir));
  assertNoSecretsInFiles(archiveFiles);

  if (opts.dryRun) {
    console.log(`Dry-run wrote ${archiveFiles.size} archive files under ${repoDir}`);
    console.log(JSON.stringify({ okCount: result.okCount, failCount: result.failCount, results: result.results }, null, 2));
    return;
  }

  if (outDir) {
    writeFileMapToDisk(outDir, archiveFiles);
    console.log(`Wrote ${archiveFiles.size} files to ${outDir} (skip-push=${opts.skipPush})`);
    return;
  }

  // Publish only archive paths + sync runner / workflow via git-publish helpers.
  const pub = publishFileMap(/** @type {string} */ (repoDir), archiveFiles, {
    skipPush: opts.skipPush,
    message: `chore: site archive ${new Date().toISOString().slice(0, 10)}`,
  });
  console.log(JSON.stringify({ ...pub, okCount: result.okCount, failCount: result.failCount }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
