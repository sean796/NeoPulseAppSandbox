#!/usr/bin/env node
/** Validate a NAP contact link fix plan. */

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

const USAGE = `Usage:
  node skills/nap-contact-link-check/scripts/validate-plan.mjs --plan <fix-plan.json> [--count <count.json>]

Options:
  --plan   Fix plan JSON
  --count  Optional count JSON (siteId check)
  --help   Show help

${EXIT_HELP}`;

const { flags } = parseArgs(process.argv.slice(2));
if (flags.help === true || flags.h === true) {
  printErr(USAGE);
  process.exit(EXIT.OK);
}
if (!flags.plan || flags.plan === true) {
  failUsage("--plan is required", USAGE);
}

let plan;
let count = null;
try {
  plan = readJsonFileSync(String(flags.plan));
  if (flags.count && flags.count !== true) {
    count = readJsonFileSync(String(flags.count));
  }
} catch (err) {
  printErr(err instanceof Error ? err.message : String(err));
  process.exit(EXIT.USAGE);
}

const validated = validatePlan(plan, count);
printJson(validated);
if (!validated.ok) {
  for (const message of validated.errors) printErr(`Error: ${message}`);
  process.exit(EXIT.PLAN);
}
process.exit(EXIT.OK);
