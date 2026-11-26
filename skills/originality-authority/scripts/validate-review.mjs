#!/usr/bin/env node
/**
 * Validate review JSON against the originality-authority contract.
 *
 * Usage: node skills/originality-authority/scripts/validate-review.mjs --review review.json
 */

import {
  EXIT,
  EXIT_HELP,
  failUsage,
  parseArgs,
  printErr,
  printJson,
  readJsonFileSync,
} from "./lib/cli.mjs";
import { validateReviewDoc } from "./lib/validate-review.mjs";

const USAGE = `Usage: scripts/validate-review.mjs --review review.json

Validate page-review JSON from an originality-authority run.

Options:
  --review  Path to review JSON (required)
  --help    Show this help

Examples:
  node skills/originality-authority/scripts/validate-review.mjs --review review.json

${EXIT_HELP}`;

function main() {
  const { flags } = parseArgs(process.argv.slice(2));
  if (flags.help || flags.h) {
    printErr(USAGE);
    process.exit(EXIT.OK);
  }

  const reviewPath =
    typeof flags.review === "string" ? flags.review.trim() : "";
  if (!reviewPath) {
    failUsage("--review is required.", USAGE);
  }

  let doc;
  try {
    doc = readJsonFileSync(reviewPath);
  } catch (err) {
    printErr(`Error: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(EXIT.USAGE);
  }

  const result = validateReviewDoc(doc);
  if (!result.ok) {
    printJson({ ok: false, errors: result.errors });
    for (const message of result.errors) {
      printErr(`Error: ${message}`);
    }
    process.exit(EXIT.PLAN);
  }

  printJson({ ok: true, reviewCount: result.reviews.length });
  process.exit(EXIT.OK);
}

main();
