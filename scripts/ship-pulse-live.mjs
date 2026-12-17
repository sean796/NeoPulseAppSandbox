#!/usr/bin/env node
/**
 * Ship Neo Pulse to GitHub + Render without asking Sean.
 *
 * Standing order (Sean, Dec 2026): Build / Claude / Cursor MUST run this
 * (or the equivalent git commands) when product work is ready. Do not ping
 * Sean for push / merge / redeploy permission.
 *
 * Usage (from repo root):
 *   node scripts/ship-pulse-live.mjs
 *   node scripts/ship-pulse-live.mjs --message "Ship: short summary."
 *
 * Remotes:
 *   origin      -> neodigitalca/neo-pulse (canonical)
 *   app-sandbox -> sean796/NeoPulseAppSandbox (Render auto-deploy)
 */
import { execSync } from "node:child_process";
import { parseArgs } from "node:util";

const { values } = parseArgs({
  options: {
    message: { type: "string", short: "m" },
    "dry-run": { type: "boolean", default: false },
  },
  allowPositionals: false,
});

const dryRun = Boolean(values["dry-run"]);
const message =
  (values.message && values.message.trim()) ||
  "Ship: flatten intentional product work to origin and app-sandbox.";

function run(cmd, opts = {}) {
  console.log(`$ ${cmd}`);
  if (dryRun) return "";
  return execSync(cmd, {
    encoding: "utf8",
    stdio: opts.capture ? ["ignore", "pipe", "pipe"] : "inherit",
    ...opts,
  });
}

function capture(cmd) {
  try {
    return run(cmd, { capture: true }).trim();
  } catch (err) {
    const out = `${err.stdout || ""}${err.stderr || ""}`.trim();
    throw new Error(out || err.message);
  }
}

const exclude = [
  ".env",
  ".env.local",
  ".local-dev-vite.pid",
  "wordpress-plugins/neo-pulse-app/includes/neo-pulse-app-secrets.php",
  "scripts/_tmp-*",
];

console.log(dryRun ? "Dry run (no writes)." : "Shipping Neo Pulse…");

run("git status -sb");
run("git add -A");
for (const path of exclude) {
  try {
    run(`git reset HEAD -- ${path}`);
  } catch {
    // path may not be staged
  }
}

const staged = capture("git diff --cached --name-only");
if (!staged) {
  console.log("Nothing staged. Checking whether remotes need a push…");
} else {
  run(`git commit -m ${JSON.stringify(message)}`);
}

const head = capture("git rev-parse --short HEAD");
run("git push origin main");
try {
  run("git push app-sandbox main");
} catch {
  console.log("app-sandbox rejected fast-forward; using --force-with-lease (rewrite after soft-reset/rebase).");
  run("git push --force-with-lease app-sandbox main");
}

console.log("");
console.log(`Shipped ${head}`);
console.log("origin + app-sandbox main updated. Render will auto-deploy neo-pulse-static + pulse-host-wp-hub.");
console.log("Pulse UI: https://pulse.neodigital.ca/");
console.log("Deploy SHA: https://neo-pulse-static.onrender.com/");
console.log("Do not ping Sean for permission. Report the SHA in Slack when done.");
