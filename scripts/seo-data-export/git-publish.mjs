/**
 * Clone/sync target GitHub repo, write files, generate nightly workflow + .sync/
 * runner, run secret check, commit and push on diff.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { assertNoSecretsInFiles } from "./transform.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MODULE_DIR = __dirname;

/**
 * @param {string} repoDir
 * @param {string[]} args
 * @param {{ allowFail?: boolean }} [opts]
 */
function git(repoDir, args, opts = {}) {
  const res = spawnSync("git", args, {
    cwd: repoDir,
    encoding: "utf8",
    windowsHide: true,
  });
  if (!opts.allowFail && res.status !== 0) {
    throw new Error(`git ${args.join(" ")} failed: ${(res.stderr || res.stdout || "").slice(0, 500)}`);
  }
  return res;
}

/**
 * @param {string} ownerRepo e.g. neodigitalca/neo-pulse-seo-data
 * @param {string} workDir parent directory for clone
 * @returns {string} absolute path to repo
 */
export function ensureRepoClone(ownerRepo, workDir) {
  fs.mkdirSync(workDir, { recursive: true });
  const repoName = ownerRepo.split("/").pop();
  const repoDir = path.join(workDir, repoName);
  if (fs.existsSync(path.join(repoDir, ".git"))) {
    git(repoDir, ["fetch", "origin"], { allowFail: true });
    git(repoDir, ["checkout", "main"], { allowFail: true });
    git(repoDir, ["pull", "--ff-only", "origin", "main"], { allowFail: true });
    return repoDir;
  }
  if (fs.existsSync(repoDir)) {
    fs.rmSync(repoDir, { recursive: true, force: true });
  }
  const res = spawnSync(
    "gh",
    ["repo", "clone", ownerRepo, repoDir],
    { encoding: "utf8", windowsHide: true },
  );
  if (res.status !== 0) {
    // Empty remote with no commits: init locally and set origin.
    fs.mkdirSync(repoDir, { recursive: true });
    git(repoDir, ["init", "-b", "main"]);
    git(repoDir, ["remote", "add", "origin", `https://github.com/${ownerRepo}.git`]);
    return repoDir;
  }
  return repoDir;
}

/**
 * Nightly GitHub Actions workflow YAML (00:45 UTC + workflow_dispatch).
 * Sync → merge-export → rebase/push → wipe hub scratch (wipe only after push).
 * @returns {string}
 */
export function nightlyWorkflowYaml() {
  return `name: Nightly SEO Sync

on:
  schedule:
    - cron: "45 0 * * *"
  workflow_dispatch:

concurrency:
  group: nightly-seo-sync
  cancel-in-progress: false

permissions:
  contents: write

jobs:
  sync:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout
        uses: actions/checkout@v4

      - name: Setup Node
        uses: actions/setup-node@v4
        with:
          node-version: "22"

      - name: Daily sync then export SEO data
        env:
          NEO_PULSE_APP_WHITE_LABEL_READ_API_KEY: \${{ secrets.NEO_PULSE_APP_WHITE_LABEL_READ_API_KEY }}
          NEO_PULSE_APP_WHITE_LABEL_SYNC_KEY: \${{ secrets.NEO_PULSE_APP_WHITE_LABEL_SYNC_KEY }}
          PULSE_HOST_API_TOKEN: \${{ secrets.PULSE_HOST_API_TOKEN }}
          SEO_DATA_OUT: \${{ github.workspace }}
          SEO_DATA_IN_PLACE: "1"
        run: node .sync/export.mjs

      - name: Commit and push if changed
        run: |
          git config user.name "neo-pulse-seo-data-bot"
          git config user.email "pulse@neodigital.ca"
          git add -A
          if git diff --staged --quiet; then
            echo "No SEO data changes"
          else
            git commit -m "chore: nightly SEO data sync $(date -u +%Y-%m-%d)"
          fi
          git pull --rebase origin main
          git push

      - name: Wipe hub warehouse scratch
        env:
          NEO_PULSE_APP_WHITE_LABEL_READ_API_KEY: \${{ secrets.NEO_PULSE_APP_WHITE_LABEL_READ_API_KEY }}
          NEO_PULSE_APP_WHITE_LABEL_SYNC_KEY: \${{ secrets.NEO_PULSE_APP_WHITE_LABEL_SYNC_KEY }}
          PULSE_HOST_API_TOKEN: \${{ secrets.PULSE_HOST_API_TOKEN }}
        run: node .sync/wipe.mjs
`;
}

/**
 * Copy zero-dep exporter modules into .sync/ for Actions.
 * @param {string} repoDir
 */
export function writeSyncRunner(repoDir) {
  const syncDir = path.join(repoDir, ".sync");
  fs.mkdirSync(syncDir, { recursive: true });
  for (const name of [
    "hub-client.mjs",
    "transform.mjs",
    "daily-sync-merge.mjs",
    "build-one-client.mjs",
    "build-seo-files.mjs",
  ]) {
    fs.copyFileSync(path.join(MODULE_DIR, name), path.join(syncDir, name));
  }
  const exportMjs = `#!/usr/bin/env node
/**
 * In-repo nightly runner:
 *   1) Daily POST /sync for every site/source into hub MariaDB scratch
 *   2) Export + merge with committed JSONL history into SEO_DATA_OUT
 * Commit/push + wipe are separate workflow steps (wipe only after push).
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHubClient, requireHubCredentials } from "./hub-client.mjs";
import { runDailyHubSync } from "./daily-sync-merge.mjs";
import { buildSeoDataFiles, writeFileMap } from "./build-seo-files.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = (process.env.SEO_DATA_OUT || path.join(__dirname, "..")).replace(/\\/$/, "");
const skipSync = process.argv.includes("--skip-sync");

const creds = requireHubCredentials(process.env);
const hub = createHubClient(creds);

if (!skipSync) {
  console.log("=== daily hub sync ===");
  await runDailyHubSync(hub, { log: (m) => console.log(m) });
} else {
  console.log("=== skipping daily hub sync (--skip-sync) ===");
}

console.log("\\n=== export + merge ===");
const { files } = await buildSeoDataFiles({
  env: process.env,
  existingRoot: outDir,
  fullMonths: process.argv.includes("--full-months"),
  siteFilter: null,
});
writeFileMap(outDir, files);
console.log(\`Wrote \${files.size} files to \${outDir}\`);
`;
  fs.writeFileSync(path.join(syncDir, "export.mjs"), exportMjs, "utf8");

  const wipeMjs = `#!/usr/bin/env node
/**
 * Wipe Render hub MariaDB scratch + Local Grid / share dirs.
 * Run only after git push of the SEO data export succeeds.
 */
import { createHubClient, requireHubCredentials } from "./hub-client.mjs";

const creds = requireHubCredentials(process.env);
const hub = createHubClient(creds);
console.log(\`Wiping hub warehouse at \${creds.hubBase}…\`);
const res = await hub.wipeReportingData();
console.log(
  \`tables=\${(res.tables || []).length} localGridDeleted=\${res.disk?.localGridDeleted ?? 0} sharesDeleted=\${res.disk?.sharesDeleted ?? 0}\`,
);
console.log("Wipe finished ok");
`;
  fs.writeFileSync(path.join(syncDir, "wipe.mjs"), wipeMjs, "utf8");
  writeSemrushSyncRunner(repoDir);
  writeSiteArchiveSyncRunner(repoDir);
}

/**
 * Nightly Wayback site archive workflow (02:15 UTC + workflow_dispatch).
 * @returns {string}
 */
export function nightlySiteArchiveWorkflowYaml() {
  return `name: Nightly Site Archive

on:
  schedule:
    - cron: "15 2 * * *"
  workflow_dispatch:
    inputs:
      site:
        description: "Optional site slug filter"
        required: false
        default: ""

permissions:
  contents: write

jobs:
  archive:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout
        uses: actions/checkout@v4

      - name: Setup Node
        uses: actions/setup-node@v4
        with:
          node-version: "22"

      - name: Pull site archives via hub
        env:
          NEO_PULSE_APP_WHITE_LABEL_READ_API_KEY: \${{ secrets.NEO_PULSE_APP_WHITE_LABEL_READ_API_KEY }}
          NEO_PULSE_APP_WHITE_LABEL_SYNC_KEY: \${{ secrets.NEO_PULSE_APP_WHITE_LABEL_SYNC_KEY }}
          PULSE_HOST_API_TOKEN: \${{ secrets.PULSE_HOST_API_TOKEN }}
          SEO_DATA_OUT: \${{ github.workspace }}
        run: |
          SITE="\${{ github.event.inputs.site }}"
          if [ -n "$SITE" ]; then
            node .sync/site-archive/archive.mjs --site="$SITE"
          else
            node .sync/site-archive/archive.mjs
          fi

      - name: Commit and push if changed
        run: |
          git config user.name "neo-pulse-seo-data-bot"
          git config user.email "pulse@neodigital.ca"
          git add -A
          if git diff --staged --quiet; then
            echo "No site archive changes"
            exit 0
          fi
          git commit -m "chore: nightly site archive $(date -u +%Y-%m-%d)"
          git push
`;
}

/**
 * Bundle site-archive modules into .sync/site-archive/ for Actions.
 * @param {string} repoDir
 */
export function writeSiteArchiveSyncRunner(repoDir) {
  const syncDir = path.join(repoDir, ".sync", "site-archive");
  fs.mkdirSync(syncDir, { recursive: true });
  const archiveSrc = path.join(MODULE_DIR, "..", "site-archive");
  for (const name of ["diff-engine.mjs", "store.mjs", "run-archive.mjs"]) {
    const src = path.join(archiveSrc, name);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.join(syncDir, name));
    }
  }
  const hubSrc = path.join(MODULE_DIR, "hub-client.mjs");
  const transformSrc = path.join(MODULE_DIR, "transform.mjs");
  if (fs.existsSync(hubSrc)) {
    fs.copyFileSync(hubSrc, path.join(repoDir, ".sync", "hub-client.mjs"));
  }
  if (fs.existsSync(transformSrc)) {
    fs.copyFileSync(transformSrc, path.join(repoDir, ".sync", "transform.mjs"));
  }

  // Patch imports for Actions layout (.sync/site-archive → sibling hub/transform).
  for (const name of ["store.mjs", "run-archive.mjs"]) {
    const p = path.join(syncDir, name);
    if (!fs.existsSync(p)) continue;
    let src = fs.readFileSync(p, "utf8");
    src = src.replaceAll(
      'from "../seo-data-export/transform.mjs"',
      'from "../transform.mjs"',
    );
    src = src.replaceAll(
      'from "../seo-data-export/hub-client.mjs"',
      'from "../hub-client.mjs"',
    );
    fs.writeFileSync(p, src, "utf8");
  }

  const archiveMjs = `#!/usr/bin/env node
/**
 * In-repo nightly site archive runner.
 * Writes into SEO_DATA_OUT (repo root). Commit/push is handled by the workflow.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHubClient, requireHubCredentials } from "../hub-client.mjs";
import { runSiteArchive } from "./run-archive.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = (process.env.SEO_DATA_OUT || path.join(__dirname, "..", "..")).replace(/\\/$/, "");

function parseArgs(argv) {
  const opts = { site: null };
  for (const arg of argv) {
    if (arg.startsWith("--site=")) opts.site = arg.slice(7).trim() || null;
  }
  return opts;
}

const opts = parseArgs(process.argv.slice(2));
const creds = requireHubCredentials(process.env);
const hub = createHubClient(creds);
const result = await runSiteArchive({
  hub,
  root: outDir,
  siteFilter: opts.site,
  includeRevisions: true,
  dryRun: false,
  log: (m) => console.log(m),
});
console.log(JSON.stringify({ okCount: result.okCount, failCount: result.failCount }, null, 2));
`;
  fs.writeFileSync(path.join(syncDir, "archive.mjs"), archiveMjs, "utf8");
}

/**
 * Monthly Semrush keyword archive workflow (day 2 06:00 UTC + workflow_dispatch).
 * @returns {string}
 */
export function monthlySemrushWorkflowYaml() {
  return `name: Monthly Semrush Archive

on:
  schedule:
    - cron: "0 6 2 * *"
  workflow_dispatch:
    inputs:
      budget:
        description: "Monthly API unit cap"
        required: false
        default: "500000"
      reserve:
        description: "Live Pulse reserve floor"
        required: false
        default: "200000"
      waves:
        description: "Waves to run (comma-separated 1-4)"
        required: false
        default: "1,2,3,4"

permissions:
  contents: write

jobs:
  harvest:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout
        uses: actions/checkout@v4

      - name: Setup Node
        uses: actions/setup-node@v4
        with:
          node-version: "22"

      - name: Harvest Semrush keywords
        env:
          SEMRUSH_API_KEY: \${{ secrets.SEMRUSH_API_KEY }}
          SEO_DATA_OUT: \${{ github.workspace }}
          SEO_DATA_IN_PLACE: "1"
        run: |
          BUDGET="\${{ github.event.inputs.budget }}"
          RESERVE="\${{ github.event.inputs.reserve }}"
          WAVES="\${{ github.event.inputs.waves }}"
          BUDGET="\${BUDGET:-500000}"
          RESERVE="\${RESERVE:-200000}"
          WAVES="\${WAVES:-1,2,3,4}"
          node .sync/semrush/harvest.mjs --budget="$BUDGET" --reserve="$RESERVE" --waves="$WAVES"

      - name: Commit and push if changed
        run: |
          git config user.name "neo-pulse-seo-data-bot"
          git config user.email "pulse@neodigital.ca"
          git add -A
          if git diff --staged --quiet; then
            echo "No Semrush archive changes"
            exit 0
          fi
          git commit -m "chore: monthly Semrush keyword archive $(date -u +%Y-%m-%d)"
          git push
`;
}

/**
 * Bundle Semrush harvest modules into .sync/semrush/ for Actions.
 * @param {string} repoDir
 */
export function writeSemrushSyncRunner(repoDir) {
  const syncDir = path.join(repoDir, ".sync", "semrush");
  fs.mkdirSync(syncDir, { recursive: true });
  const archiveSrc = path.join(MODULE_DIR, "..", "semrush-archive");
  for (const name of [
    "semrush-api.mjs",
    "budget-guard.mjs",
    "blinds-seeds.mjs",
    "merge-store.mjs",
    "harvest-waves.mjs",
    "run-harvest.mjs",
  ]) {
    const src = path.join(archiveSrc, name);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.join(syncDir, name));
    }
  }
  // transform.mjs is needed by run-harvest secret guard; copy from sibling .sync
  const transformSrc = path.join(MODULE_DIR, "transform.mjs");
  if (fs.existsSync(transformSrc)) {
    fs.copyFileSync(transformSrc, path.join(repoDir, ".sync", "transform.mjs"));
  }

  const harvestMjs = `#!/usr/bin/env node
/**
 * In-repo monthly Semrush harvest runner.
 * Writes into SEO_DATA_OUT (repo root). Commit/push is handled by the workflow.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runHarvest } from "./run-harvest.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = (process.env.SEO_DATA_OUT || path.join(__dirname, "..", "..")).replace(/\\/$/, "");

function parseArgs(argv) {
  const opts = { budget: 500000, reserve: 200000, waves: ["1", "2", "3", "4"], dryRun: false };
  for (const arg of argv) {
    if (arg === "--dry-run") opts.dryRun = true;
    else if (arg.startsWith("--budget=")) opts.budget = Number(arg.slice(9)) || 500000;
    else if (arg.startsWith("--reserve=")) opts.reserve = Number(arg.slice(10)) || 200000;
    else if (arg.startsWith("--waves=")) opts.waves = arg.slice(8).split(",").map((s) => s.trim()).filter(Boolean);
  }
  return opts;
}

const opts = parseArgs(process.argv.slice(2));
const result = await runHarvest({
  root: outDir,
  env: process.env,
  monthlyCap: opts.budget,
  reserveFloor: opts.reserve,
  waves: opts.waves,
  dryRun: opts.dryRun,
});
console.log(JSON.stringify({
  runId: result.runId,
  unitsSpent: result.unitsSpent,
  rowsAdded: result.rowsAdded,
  stopReason: result.stopReason,
}, null, 2));
`;
  fs.writeFileSync(path.join(syncDir, "harvest.mjs"), harvestMjs, "utf8");

  // Patch run-harvest import of transform to use sibling ../transform.mjs in Actions
  const runHarvestPath = path.join(syncDir, "run-harvest.mjs");
  if (fs.existsSync(runHarvestPath)) {
    let src = fs.readFileSync(runHarvestPath, "utf8");
    src = src.replace(
      'from "../seo-data-export/transform.mjs"',
      'from "../transform.mjs"',
    );
    fs.writeFileSync(runHarvestPath, src, "utf8");
  }
}

/**
 * @param {string} repoDir
 * @param {Map<string, string>} files relative path -> content
 * @param {{ skipPush?: boolean, dryRun?: boolean, message?: string }} [opts]
 */
export function publishFileMap(repoDir, files, opts = {}) {
  assertNoSecretsInFiles(files);

  if (opts.dryRun) {
    return { committed: false, pushed: false, changed: files.size, dryRun: true };
  }

  // Clear previous client trees that are no longer present? Keep simple: overwrite map keys only.
  writeFileMapToDisk(repoDir, files);
  writeSyncRunner(repoDir);
  fs.mkdirSync(path.join(repoDir, ".github", "workflows"), { recursive: true });
  fs.writeFileSync(
    path.join(repoDir, ".github", "workflows", "nightly-seo-sync.yml"),
    nightlyWorkflowYaml(),
    "utf8",
  );
  fs.writeFileSync(
    path.join(repoDir, ".github", "workflows", "monthly-semrush-archive.yml"),
    monthlySemrushWorkflowYaml(),
    "utf8",
  );
  fs.writeFileSync(
    path.join(repoDir, ".github", "workflows", "nightly-site-archive.yml"),
    nightlySiteArchiveWorkflowYaml(),
    "utf8",
  );

  // Re-check after sync runner + workflow written
  const all = new Map(files);
  all.set(".github/workflows/nightly-seo-sync.yml", nightlyWorkflowYaml());
  all.set(".github/workflows/monthly-semrush-archive.yml", monthlySemrushWorkflowYaml());
  all.set(".github/workflows/nightly-site-archive.yml", nightlySiteArchiveWorkflowYaml());
  assertNoSecretsInFiles(collectTextFiles(repoDir));

  git(repoDir, ["add", "-A"]);
  const status = git(repoDir, ["status", "--porcelain"]);
  const porcelain = (status.stdout || "").trim();
  if (!porcelain) {
    return { committed: false, pushed: false, changed: 0 };
  }

  const message = opts.message || `chore: SEO data sync ${new Date().toISOString().slice(0, 10)}`;
  git(repoDir, ["-c", "user.name=neo-pulse-seo-data-bot", "-c", "user.email=pulse@neodigital.ca", "commit", "-m", message]);

  if (opts.skipPush) {
    return { committed: true, pushed: false, changed: porcelain.split(/\r?\n/).length };
  }
  git(repoDir, ["pull", "--rebase", "origin", "main"], { allowFail: true });
  git(repoDir, ["push", "origin", "HEAD"]);
  return { committed: true, pushed: true, changed: porcelain.split(/\r?\n/).length };
}

/**
 * @param {string} root
 * @param {Map<string, string>} files
 */
export function writeFileMapToDisk(root, files) {
  for (const [rel, content] of files) {
    const abs = path.join(root, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content, "utf8");
  }
}

/**
 * Collect text files under root for secret scanning (skip .git).
 * @param {string} root
 * @returns {Map<string, string>}
 */
function collectTextFiles(root) {
  /** @type {Map<string, string>} */
  const out = new Map();
  walk(root, root, out);
  return out;
}

/**
 * @param {string} root
 * @param {string} dir
 * @param {Map<string, string>} out
 */
function walk(root, dir, out) {
  for (const name of fs.readdirSync(dir)) {
    if (name === ".git" || name === "node_modules") continue;
    const abs = path.join(dir, name);
    const st = fs.statSync(abs);
    if (st.isDirectory()) {
      walk(root, abs, out);
      continue;
    }
    if (st.size > 8 * 1024 * 1024) continue;
    const rel = path.relative(root, abs).replace(/\\/g, "/");
    if (!/\.(json|jsonl|md|txt|yml|yaml|mjs|js|ts|csv)$/i.test(rel)) continue;
    out.set(rel, fs.readFileSync(abs, "utf8"));
  }
}
