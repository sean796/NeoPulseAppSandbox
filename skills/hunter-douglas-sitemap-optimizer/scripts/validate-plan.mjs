#!/usr/bin/env node
/** Validate one Hunter Douglas page plan against the region photo, video, and spec guide indexes. */

import path from "node:path";
import { fileURLToPath } from "node:url";
import { validatePlan } from "./lib/validate-plan.mjs";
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
  node skills/hunter-douglas-sitemap-optimizer/scripts/validate-plan.mjs --plan <page-plan.json> --region <CA|US>

Options:
  --plan    Page plan JSON (assets/page-plan.schema.json)
  --region  CA or US
  --help    Show help

${EXIT_HELP}`;

const { flags } = parseArgs(process.argv.slice(2));
if (flags.help === true || flags.h === true) {
  printErr(USAGE);
  process.exit(EXIT.OK);
}
if (!flags.plan || flags.plan === true) failUsage("--plan is required", USAGE);
if (flags.region !== "CA" && flags.region !== "US") failUsage("--region must be CA or US", USAGE);

let plan;
let photoIndex;
let catalog;
try {
  plan = readJsonFileSync(String(flags.plan));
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
printJson(validated);
if (!validated.ok) {
  for (const message of validated.errors) printErr(`Error: ${message}`);
  process.exit(EXIT.PLAN);
}
process.exit(EXIT.OK);
