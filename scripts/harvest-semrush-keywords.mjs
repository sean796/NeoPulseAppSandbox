#!/usr/bin/env node
/**
 * Harvest Semrush keywords into neodigitalca/neo-pulse-seo-data.
 *
 * Usage:
 *   node scripts/harvest-semrush-keywords.mjs
 *   node scripts/harvest-semrush-keywords.mjs --dry-run
 *   node scripts/harvest-semrush-keywords.mjs --skip-push
 *   node scripts/harvest-semrush-keywords.mjs --budget=500000 --reserve=200000
 *   node scripts/harvest-semrush-keywords.mjs --waves=1,2
 *   node scripts/harvest-semrush-keywords.mjs --site=blind-magic
 *   node scripts/harvest-semrush-keywords.mjs --repo=neodigitalca/neo-pulse-seo-data
 *   node scripts/harvest-semrush-keywords.mjs --out=tmp/semrush-preview
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ensureRepoClone, publishFileMap } from "./seo-data-export/git-publish.mjs";
import { DEFAULT_MONTHLY_CAP, DEFAULT_RESERVE_FLOOR } from "./semrush-archive/budget-guard.mjs";
import { runHarvest } from "./semrush-archive/run-harvest.mjs";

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
  for (const key of ["SEMRUSH_API_KEY", "NEO_PULSE_SEO_DATA_GITHUB_TOKEN", "GITHUB_TOKEN", "GH_TOKEN"]) {
    if (!process.env[key] && merged[key]) {
      process.env[key] = merged[key];
    }
  }
}

/**
 * @param {string[]} argv
 */
function parseArgs(argv) {
  /** @type {{
   *   dryRun: boolean,
   *   skipPush: boolean,
   *   budget: number,
   *   reserve: number,
   *   waves: string[],
   *   site: string|null,
   *   repo: string,
   *   out: string|null,
   * }} */
  const opts = {
    dryRun: false,
    skipPush: false,
    budget: DEFAULT_MONTHLY_CAP,
    reserve: DEFAULT_RESERVE_FLOOR,
    waves: ["1", "2", "3", "4"],
    site: null,
    repo: DEFAULT_REPO,
    out: null,
  };
  for (const arg of argv) {
    if (arg === "--dry-run") opts.dryRun = true;
    else if (arg === "--skip-push") opts.skipPush = true;
    else if (arg.startsWith("--budget=")) opts.budget = Number(arg.slice("--budget=".length)) || DEFAULT_MONTHLY_CAP;
    else if (arg.startsWith("--reserve=")) opts.reserve = Number(arg.slice("--reserve=".length)) || DEFAULT_RESERVE_FLOOR;
    else if (arg.startsWith("--waves=")) {
      opts.waves = arg
        .slice("--waves=".length)
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    } else if (arg.startsWith("--site=")) opts.site = arg.slice("--site=".length).trim() || null;
    else if (arg.startsWith("--repo=")) opts.repo = arg.slice("--repo=".length).trim() || DEFAULT_REPO;
    else if (arg.startsWith("--out=")) opts.out = arg.slice("--out=".length).trim() || null;
  }
  return opts;
}

/**
 * Collect changed archive files under root into a Map for publishFileMap.
 * @param {string} root
 * @returns {Map<string, string>}
 */
function collectArchiveFiles(root) {
  /** @type {Map<string, string>} */
  const files = new Map();
  const walk = (dir, relBase) => {
    if (!fs.existsSync(dir)) return;
    for (const name of fs.readdirSync(dir)) {
      if (name === ".git" || name === "node_modules" || name === ".sync") continue;
      const abs = path.join(dir, name);
      const rel = path.join(relBase, name).replace(/\\/g, "/");
      const st = fs.statSync(abs);
      if (st.isDirectory()) {
        walk(abs, rel);
        continue;
      }
      if (!/\.(json|jsonl|md|yml|yaml|mjs)$/i.test(name)) continue;
      if (st.size > 12 * 1024 * 1024) continue;
      // Only publish semrush-related + workflow + schema paths
      if (
        !rel.startsWith("semrush/") &&
        !rel.startsWith("schemas/semrush-") &&
        !rel.includes("/semrush/") &&
        !rel.startsWith(".github/workflows/monthly-semrush") &&
        !rel.startsWith(".sync/semrush/")
      ) {
        continue;
      }
      files.set(rel, fs.readFileSync(abs, "utf8"));
    }
  };
  walk(root, "");
  return files;
}

async function main() {
  mergeEnvFromFiles();
  const opts = parseArgs(process.argv.slice(2));

  let root;
  if (opts.out) {
    root = path.resolve(opts.out);
    fs.mkdirSync(root, { recursive: true });
  } else if (process.env.SEO_DATA_OUT) {
    root = path.resolve(process.env.SEO_DATA_OUT);
  } else {
    const workParent = path.join(REPO_ROOT, "tmp", "seo-data-repos");
    root = ensureRepoClone(opts.repo, workParent);
  }

  console.log(`root=${root}`);

  const result = await runHarvest({
    root,
    env: process.env,
    monthlyCap: opts.budget,
    reserveFloor: opts.reserve,
    waves: opts.waves,
    dryRun: opts.dryRun,
    siteFilter: opts.site,
  });

  console.log(
    `\nHarvest summary: units=${result.unitsSpent} rows=${result.rowsAdded} stop=${result.stopReason || "ok"}`,
  );
  console.log(
    `Plan estimate (full): wave1=${result.plan.wave1} wave2=${result.plan.wave2} wave3=${result.plan.wave3} wave4=${result.plan.wave4} total=${result.plan.total}`,
  );

  if (opts.dryRun || opts.out || process.env.SEO_DATA_IN_PLACE === "1") {
    console.log("No git commit/push (dry-run, --out, or SEO_DATA_IN_PLACE).");
    return;
  }

  // Ensure monthly workflow + .sync/semrush are present via git-publish helpers
  const { writeSemrushSyncRunner, monthlySemrushWorkflowYaml } = await import(
    "./seo-data-export/git-publish.mjs"
  );
  if (typeof writeSemrushSyncRunner === "function") {
    writeSemrushSyncRunner(root);
  }
  fs.mkdirSync(path.join(root, ".github", "workflows"), { recursive: true });
  if (typeof monthlySemrushWorkflowYaml === "function") {
    fs.writeFileSync(
      path.join(root, ".github", "workflows", "monthly-semrush-archive.yml"),
      monthlySemrushWorkflowYaml(),
      "utf8",
    );
  }

  const files = collectArchiveFiles(root);
  const published = publishFileMap(root, files, {
    skipPush: opts.skipPush,
    message: `chore: Semrush keyword archive ${new Date().toISOString().slice(0, 10)} (${result.rowsAdded} rows, ${result.unitsSpent} units)`,
  });
  console.log(
    `Publish ${opts.repo}: committed=${published.committed} pushed=${published.pushed} changed=${published.changed}`,
  );
}

main().catch((err) => {
  console.error(err?.stack || String(err));
  process.exit(1);
});
