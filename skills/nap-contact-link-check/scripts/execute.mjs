#!/usr/bin/env node
/**
 * Dry-run or confirm handoff for NAP contact link fixes.
 *
 * Hub Property Skills Run performs the WordPress writes.
 */

import { applyContactLinksToPosts } from "./lib/apply-contact-links.mjs";
import { buildCount } from "./lib/build-count.mjs";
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
  node skills/nap-contact-link-check/scripts/execute.mjs --posts posts.json --nap nap.json (--dry-run | --confirm) [--plan fix-plan.json]

Options:
  --posts    Posts JSON (required)
  --nap      NAP JSON (required)
  --plan     Optional fix plan to validate before handoff
  --dry-run  Preview rewritten posts; do not write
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
if (!flags.posts || flags.posts === true) failUsage("--posts is required", USAGE);
if (!flags.nap || flags.nap === true) failUsage("--nap is required", USAGE);
if (!dryRun && !confirm) failUsage("Pass --dry-run or --confirm.", USAGE);
if (dryRun && confirm) failUsage("Pass only one of --dry-run or --confirm.", USAGE);

let postsPayload;
let nap;
let plan = null;
try {
  postsPayload = readJsonFileSync(String(flags.posts));
  nap = readJsonFileSync(String(flags.nap));
  if (flags.plan && flags.plan !== true) {
    plan = readJsonFileSync(String(flags.plan));
  }
} catch (err) {
  printErr(err instanceof Error ? err.message : String(err));
  process.exit(EXIT.USAGE);
}

const count = buildCount(postsPayload, nap);
if (count.goalMet) {
  printJson({ ok: true, goalMet: true, applied: 0, siteId: count.siteId });
  process.exit(EXIT.OK);
}

if (plan) {
  const validated = validatePlan(plan, count);
  if (!validated.ok) {
    printJson(validated);
    for (const message of validated.errors) printErr(`Error: ${message}`);
    process.exit(EXIT.PLAN);
  }
}

const raw = Array.isArray(postsPayload?.posts)
  ? postsPayload.posts
  : Array.isArray(postsPayload?.pages)
    ? postsPayload.pages
    : Array.isArray(postsPayload)
      ? postsPayload
      : [];

const updated = applyContactLinksToPosts(raw, nap);

if (dryRun) {
  printJson({
    ok: true,
    dryRun: true,
    siteId: count.siteId,
    issueCount: count.issueCount,
    posts: updated.map((row) => ({
      postId: row.postId,
      url: row.url,
      title: row.title,
      issueCount: row.issues.length,
      issues: row.issues,
    })),
  });
  process.exit(EXIT.OK);
}

printJson({
  ok: true,
  hubApply: true,
  siteId: count.siteId,
  issueCount: count.issueCount,
  postsToUpdate: updated.length,
});
process.exit(EXIT.OK);
