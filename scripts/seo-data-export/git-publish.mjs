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
    git(repoDir, ["fetch", "origin"]);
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
 * @returns {string}
 */
export function nightlyWorkflowYaml() {
  return `name: Nightly SEO Sync

on:
  schedule:
    - cron: "45 0 * * *"
  workflow_dispatch:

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

      - name: Export SEO data into working tree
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
            exit 0
          fi
          git commit -m "chore: nightly SEO data sync $(date -u +%Y-%m-%d)"
          git push
`;
}

/**
 * Copy zero-dep exporter modules into .sync/ for Actions.
 * @param {string} repoDir
 */
export function writeSyncRunner(repoDir) {
  const syncDir = path.join(repoDir, ".sync");
  fs.mkdirSync(syncDir, { recursive: true });
  for (const name of ["hub-client.mjs", "transform.mjs", "build-seo-files.mjs"]) {
    fs.copyFileSync(path.join(MODULE_DIR, name), path.join(syncDir, name));
  }
  const exportMjs = `#!/usr/bin/env node
/**
 * In-repo nightly runner. Writes SEO data into SEO_DATA_OUT (repo root).
 * Commit/push is handled by the workflow.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildSeoDataFiles, writeFileMap } from "./build-seo-files.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = (process.env.SEO_DATA_OUT || path.join(__dirname, "..")).replace(/\\/$/, "");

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

  // Re-check after sync runner + workflow written
  const all = new Map(files);
  all.set(".github/workflows/nightly-seo-sync.yml", nightlyWorkflowYaml());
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
