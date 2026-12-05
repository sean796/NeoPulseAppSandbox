#!/usr/bin/env node
/**
 * Pull enabled MCC sub-accounts from /api/google-ads/list-mcc-clients into the repo.
 * Usage: node scripts/pull-google-ads-clients-into-repo.mjs [--base http://127.0.0.1:8080] [--no-seed]
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import {
  GOOGLE_ADS_DIRECT_LOGIN_CUSTOMER_IDS,
  MCC_NAME_TO_PROPERTY_NAME,
  NON_MCC_GOOGLE_ADS_CLIENTS,
} from "./google-ads-client-aliases.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.join(__dirname, "..");
const SNAPSHOT_PATH = path.join(REPO_ROOT, "src", "lib", "google-ads", "mcc-clients.snapshot.json");
const CUSTOMER_IDS_TS = path.join(REPO_ROOT, "src", "lib", "neo-digital-google-ads-customer-ids.ts");

function parseArgv(argv) {
  let base = "http://127.0.0.1:8080";
  let runSeed = true;
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === "--base" && argv[i + 1]) {
      base = argv[++i].replace(/\/$/, "");
    } else if (argv[i] === "--no-seed") {
      runSeed = false;
    }
  }
  return { base, runSeed };
}

function propertyNamesForMccRow(mccName) {
  const extras = MCC_NAME_TO_PROPERTY_NAME[mccName];
  if (extras?.length) return [mccName, ...extras];
  return [mccName];
}

function buildCustomerIdRecord(mccClients) {
  /** @type {Record<string, string>} */
  const out = {};
  for (const { name, customerId } of NON_MCC_GOOGLE_ADS_CLIENTS) {
    out[name] = customerId;
  }
  for (const row of mccClients) {
    const id = String(row.customerId ?? "").replace(/\D/g, "");
    const mccName = String(row.name ?? "").trim();
    if (id.length !== 10 || !mccName) continue;
    for (const label of propertyNamesForMccRow(mccName)) {
      out[label] = id;
    }
  }
  return out;
}

function formatCustomerIdsTs(record) {
  const keys = Object.keys(record).sort((a, b) => a.localeCompare(b));
  const lines = keys.map((k) => `  "${k.replace(/"/g, '\\"')}": "${record[k]}",`);
  const direct = GOOGLE_ADS_DIRECT_LOGIN_CUSTOMER_IDS.map((id) => `"${id}"`).join(", ");
  return `/**
 * Neo Digital MCC sub-account IDs (reference for Integrations / bulk import).
 * Reporting does not infer IDs from this map; set googleAdsCustomerId on each property.
 * Regenerate: npm run pull:google-ads-clients
 */
export const NEO_DIGITAL_GOOGLE_ADS_CUSTOMER_IDS: Readonly<Record<string, string>> = {
${lines.join("\n")}
};

/** Not linked under Neo Digital MCC; API login-customer-id is the client id itself. */
export const GOOGLE_ADS_DIRECT_LOGIN_CUSTOMER_IDS: Readonly<string[]> = [${direct}];

export const IN_THE_SHADE_GOOGLE_ADS_CUSTOMER_ID = "${record["In the Shade"] ?? record["In The Shade"] ?? "3177712331"}";
`;
}

async function fetchMccClients(base) {
  const token = (process.env.PULSE_HOST_API_TOKEN || "").trim();
  const res = await fetch(`${base}/api/google-ads/list-mcc-clients`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { "X-Pulse-Host-Api-Token": token } : {}),
    },
    body: "{}",
  });
  const json = await res.json();
  if (!res.ok || !json.success) {
    throw new Error(json.error || `list-mcc-clients failed (${res.status})`);
  }
  const clients = Array.isArray(json.clients) ? json.clients : [];
  return clients
    .map((c) => ({
      name: String(c.name ?? "").trim(),
      customerId: String(c.customerId ?? "").replace(/\D/g, ""),
    }))
    .filter((c) => c.name && c.customerId.length === 10);
}

const { base, runSeed } = parseArgv(process.argv);
const pulledAt = new Date().toISOString();
const mccClients = await fetchMccClients(base);

const snapshot = {
  pulledAt,
  source: `${base}/api/google-ads/list-mcc-clients`,
  mccClientCount: mccClients.length,
  clients: mccClients,
  nonMccClients: NON_MCC_GOOGLE_ADS_CLIENTS,
};

fs.mkdirSync(path.dirname(SNAPSHOT_PATH), { recursive: true });
fs.writeFileSync(SNAPSHOT_PATH, `${JSON.stringify(snapshot, null, 2)}\n`, "utf8");

const idRecord = buildCustomerIdRecord(mccClients);
fs.writeFileSync(CUSTOMER_IDS_TS, formatCustomerIdsTs(idRecord), "utf8");

console.log(`Wrote ${mccClients.length} MCC client(s) → ${path.relative(REPO_ROOT, SNAPSHOT_PATH)}`);
console.log(`Updated ${Object.keys(idRecord).length} name→id entries → ${path.relative(REPO_ROOT, CUSTOMER_IDS_TS)}`);

if (runSeed) {
  const seed = spawnSync(
    process.execPath,
    [path.join(__dirname, "seed-google-ads-customer-ids.mjs"), "--base", base],
    { cwd: REPO_ROOT, stdio: "inherit", env: process.env },
  );
  if (seed.status !== 0) {
    process.exit(seed.status ?? 1);
  }
}