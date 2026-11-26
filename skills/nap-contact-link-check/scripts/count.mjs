#!/usr/bin/env node
/** Count contact-link issues from posts + NAP JSON. */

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
  node skills/nap-contact-link-check/scripts/count.mjs --posts <posts.json> --nap <nap.json>

Options:
  --posts  JSON with posts[] (id, url, title, content, status, type)
  --nap    JSON with locations[] (phone, email) and optional napInfo.locations
  --help   Show help

${EXIT_HELP}`;

const { flags } = parseArgs(process.argv.slice(2));
if (flags.help === true || flags.h === true) {
  printErr(USAGE);
  process.exit(EXIT.OK);
}
if (!flags.posts || flags.posts === true) {
  failUsage("--posts is required", USAGE);
}
if (!flags.nap || flags.nap === true) {
  failUsage("--nap is required", USAGE);
}

let postsPayload;
let nap;
try {
  postsPayload = readJsonFileSync(String(flags.posts));
  nap = readJsonFileSync(String(flags.nap));
} catch (err) {
  printErr(err instanceof Error ? err.message : String(err));
  process.exit(EXIT.SITE);
}

printJson(buildCount(postsPayload, nap));
process.exit(EXIT.OK);
