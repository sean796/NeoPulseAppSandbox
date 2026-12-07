#!/usr/bin/env node
/**
 * Dry-run or confirm handoff for one Hunter Douglas page plan.
 *
 * Hub Property Skills Run performs the WordPress writes and media uploads.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { applyPlanEdits, validatePlan } from "./lib/validate-plan.mjs";
import {
  EXIT,
  EXIT_HELP,
  failUsage,
  parseArgs,
  printErr,
  printJson,
  readJsonFileSync,
} from "./lib/cli.mjs";

const ASSETS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../assets");

const USAGE = `Usage:
  node skills/hunter-douglas-sitemap-optimizer/scripts/execute.mjs --plan <page-plan.json> --html <page.html> --region <CA|US> (--dry-run | --confirm)

Options:
  --plan     Page plan JSON
  --html     Live page HTML
  --region   CA or US
  --dry-run  Print the edited HTML, photo, video, and PDF placements; do not write
  --confirm  Hand off to hub Property Skills Run
  --help     Show help

${EXIT_HELP}`;

const { flags } = parseArgs(process.argv.slice(2));
if (flags.help === true || flags.h === true) {
  printErr(USAGE);
  process.exit(EXIT.OK);
}

const dryRun = flags["dry-run"] === true || flags["dry-run"] === "true";
const confirm = flags.confirm === true || flags.confirm === "true";
if (!flags.plan || flags.plan === true) failUsage("--plan is required", USAGE);
if (!flags.html || flags.html === true) failUsage("--html is required", USAGE);
if (flags.region !== "CA" && flags.region !== "US") failUsage("--region must be CA or US", USAGE);
if (!dryRun && !confirm) failUsage("Pass --dry-run or --confirm.", USAGE);
if (dryRun && confirm) failUsage("Pass only one of --dry-run or --confirm.", USAGE);

let plan;
let html;
let photoIndex;
let catalog;
try {
  plan = readJsonFileSync(String(flags.plan));
  html = fs.readFileSync(String(flags.html), "utf8");
  photoIndex = readJsonFileSync(path.join(ASSETS, "photo-index.json"));
  catalog = readJsonFileSync(path.join(ASSETS, `catalog-${flags.region.toLowerCase()}.json`));
} catch (err) {
  printErr(err instanceof Error ? err.message : String(err));
  process.exit(EXIT.USAGE);
}

const validated = validatePlan(plan, {
  region: flags.region,
  photoIds: new Set(photoIndex.photos.map((p) => p.id)),
  videoIds: new Set(photoIndex.videos.map((v) => v.id)),
  guideIds: new Set(catalog.guides.map((g) => g.id)),
});
if (!validated.ok) {
  printJson(validated);
  for (const message of validated.errors) printErr(`Error: ${message}`);
  process.exit(EXIT.PLAN);
}

if (dryRun) {
  const photoById = new Map(photoIndex.photos.map((p) => [p.id, p]));
  printJson({
    ok: true,
    dryRun: true,
    editCount: plan.edits.length,
    html: applyPlanEdits(html, plan.edits),
    photoPlacements: plan.photoPlacements.map((p) => ({ ...p, path: photoById.get(p.photoId)?.path })),
    videoPlacements: plan.videoPlacements,
    pdfLinks: plan.pdfLinks,
  });
  process.exit(EXIT.OK);
}

printJson({
  ok: true,
  hubApply: true,
  editCount: plan.edits.length,
  photoCount: plan.photoPlacements.length,
  videoCount: plan.videoPlacements.length,
  pdfCount: plan.pdfLinks.length,
});
process.exit(EXIT.OK);
