#!/usr/bin/env node
/** Count blog and service-area sitemap pages for one site inventory. */

import { buildCount } from "./lib/build-count.mjs";
import {
  EXIT,
  EXIT_HELP,
  failUsage,
  parseArgs,
  printErr,
  printJson,
  readJsonFileSync,
} from "./lib/cli.mjs";

const USAGE = `Usage:
  node skills/hunter-douglas-sitemap-optimizer/scripts/count.mjs --inventory <inventory.json>

Options:
  --inventory  {siteId, region: "CA"|"US", pages:[{postId, postType, url, title}]}
  --help       Show help

${EXIT_HELP}`;

const { flags } = parseArgs(process.argv.slice(2));
if (flags.help === true || flags.h === true) {
  printErr(USAGE);
  process.exit(EXIT.OK);
}
if (!flags.inventory || flags.inventory === true) failUsage("--inventory is required", USAGE);

let inventory;
try {
  inventory = readJsonFileSync(String(flags.inventory));
} catch (err) {
  printErr(err instanceof Error ? err.message : String(err));
  process.exit(EXIT.USAGE);
}

try {
  printJson(buildCount(inventory));
  process.exit(EXIT.OK);
} catch (err) {
  printErr(`Error: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(EXIT.SITE);
}
