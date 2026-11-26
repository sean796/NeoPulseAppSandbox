#!/usr/bin/env node
/**
 * Validate edits JSON against the html-proof contract.
 *
 * Usage: node skills/html-proof/scripts/validate-edits.mjs --edits edits.json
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
import { validateEditsDoc } from "./lib/validate-edits.mjs";

const USAGE = `Usage: scripts/validate-edits.mjs --edits edits.json

Validate page-edits JSON from an html-proof run.

Options:
  --edits  Path to edits JSON (required)
  --help   Show this help

Examples:
  node skills/html-proof/scripts/validate-edits.mjs --edits edits.json

${EXIT_HELP}`;

function main() {
  const { flags } = parseArgs(process.argv.slice(2));
  if (flags.help || flags.h) {
    printErr(USAGE);
    process.exit(EXIT.OK);
  }

  const editsPath = typeof flags.edits === "string" ? flags.edits.trim() : "";
  if (!editsPath) {
    failUsage("--edits is required.", USAGE);
  }

  let doc;
  try {
    doc = readJsonFileSync(editsPath);
  } catch (err) {
    printErr(`Error: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(EXIT.USAGE);
  }

  const result = validateEditsDoc(doc);
  if (!result.ok) {
    printJson({ ok: false, errors: result.errors });
    for (const message of result.errors) {
      printErr(`Error: ${message}`);
    }
    process.exit(EXIT.PLAN);
  }

  printJson({
    ok: true,
    gapEditCount: result.edits.gapEdits.length,
    sectionRewriteCount: result.edits.sectionRewrites.length,
  });
  process.exit(EXIT.OK);
}

main();
