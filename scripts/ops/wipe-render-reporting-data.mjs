#!/usr/bin/env node
/**
 * One-shot: truncate White Label MariaDB tables and delete Local Grid / share dirs on the hub.
 *
 *   node scripts/ops/wipe-render-reporting-data.mjs
 *
 * Env: NEO_PULSE_APP_WHITE_LABEL_SYNC_KEY, optional NEO_PULSE_WL_HUB_BASE
 */

const HUB =
  (process.env.NEO_PULSE_WL_HUB_BASE || "https://pulse-host-wp-hub.onrender.com").replace(/\/$/, "");
const KEY = (process.env.NEO_PULSE_APP_WHITE_LABEL_SYNC_KEY || process.env.WHITE_LABEL_SYNC_KEY || "").trim();

if (!KEY) {
  console.error("NEO_PULSE_APP_WHITE_LABEL_SYNC_KEY is required");
  process.exit(1);
}

const res = await fetch(`${HUB}/api/organic-dashboard/white-label/wipe-reporting-data`, {
  method: "POST",
  headers: {
    Authorization: `Bearer ${KEY}`,
    "Content-Type": "application/json",
    Accept: "application/json",
  },
  body: JSON.stringify({ confirm: true }),
});
const text = await res.text();
let json;
try {
  json = JSON.parse(text);
} catch {
  console.error(`HTTP ${res.status}: ${text.slice(0, 400)}`);
  process.exit(1);
}
if (!res.ok) {
  console.error(JSON.stringify(json, null, 2));
  process.exit(1);
}
console.log(JSON.stringify(json, null, 2));
