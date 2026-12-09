/**
 * Shared config, client policy guards, Neo MCP JSON-RPC, WP REST, and OpenRouter helpers.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
export const SEED_PATH = join(ROOT, "src/components/integrations/default-properties-seed.json");
export const APP_SECRETS_PHP = join(
  ROOT,
  "wordpress-plugins/neo-pulse-app/includes/neo-pulse-app-secrets.php",
);
export const STATE_DIR = join(ROOT, "test-output/schema-audit-state");
export const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";
export const DEFAULT_MODEL = process.env.OPENROUTER_MODEL?.trim() || "google/gemini-4-neon";

export function normalizeHost(siteUrl) {
  try {
    return new URL(String(siteUrl || "")).hostname.replace(/^www\./i, "").toLowerCase();
  } catch {
    return String(siteUrl || "").replace(/^https?:\/\/(www\.)?/i, "").split("/")[0].toLowerCase();
  }
}

export function applyClientPolicies(rawSite) {
  const siteUrl = String(rawSite.siteUrl || "").replace(/\/+$/, "");
  const host = normalizeHost(siteUrl);
  let canonicalName = String(rawSite.name || host).trim();
  let noNeoMcp = false;
  let extraNotes = [];

  if (host === "shutterspot.com") {
    canonicalName = "Blind Spot";
    extraNotes.push(
      'Canonical public brand name MUST be exactly "Blind Spot". Never use "Shutter Spot" or "ShutterSpot".',
    );
  }
  if (host === "customshadesoflondon.ca") {
    canonicalName = "Custom Shades of London";
    noNeoMcp = true;
    extraNotes.push(
      'Primary market is London and Exeter, Ontario. Local landing pages use post type "service-area". Do not use Neo MCP.',
    );
  }

  return {
    id: String(rawSite.id || host),
    name: canonicalName,
    seedName: String(rawSite.name || canonicalName),
    host,
    siteUrl,
    username: String(rawSite.username || ""),
    appPassword: String(rawSite.appPassword || ""),
    noNeoMcp,
    extraNotes,
    entitySitemapUrl: rawSite.entitySitemapUrl || "",
    manualEndpoint: rawSite.manualEndpoint || "",
    serviceCity: rawSite.serviceCity || "",
    serviceState: rawSite.serviceState || "",
    serviceCountry: rawSite.serviceCountry || "",
    sitemaps: rawSite.sitemaps || {},
    locations: Array.isArray(rawSite.locations) ? rawSite.locations : [],
    napInfo: rawSite.napInfo || null,
  };
}

export function loadAllClients({ hostFilter = "" } = {}) {
  const seed = JSON.parse(readFileSync(SEED_PATH, "utf8"));
  const rawSites = Array.isArray(seed.sites) ? seed.sites : [];
  const clients = rawSites.filter((s) => s && s.siteUrl).map(applyClientPolicies);
  if (!hostFilter) return clients;
  const wanted = hostFilter
    .split(",")
    .map((h) => h.trim().toLowerCase().replace(/^www\./, ""))
    .filter(Boolean);
  return clients.filter((c) => wanted.some((w) => c.host === w || c.host.includes(w)));
}

export function loadOpenRouterKey() {
  const fromEnv =
    process.env.OPENROUTER_API_KEY?.trim() ||
    process.env.OPEN_ROUTER_API_KEY?.trim() ||
    process.env.VITE_OPENROUTER_API_KEY?.trim();
  if (fromEnv) return fromEnv;

  if (existsSync(APP_SECRETS_PHP)) {
    const src = readFileSync(APP_SECRETS_PHP, "utf8");
    const m = src.match(/define\(\s*'NEO_PULSE_APP_OPENROUTER_API_KEY',\s*'((?:\\'|[^'])*)'/);
    if (m?.[1]) return m[1].replace(/\\'/g, "'").trim();
  }
  throw new Error("OPENROUTER_API_KEY not found in env or neo-pulse-app-secrets.php");
}

export function basicAuthHeader(username, appPassword) {
  return `Basic ${Buffer.from(`${username}:${appPassword}`, "utf8").toString("base64")}`;
}

export async function callNeoMcp(site, toolName, operation, args = {}, timeoutMs = 45_000) {
  if (site.noNeoMcp) {
    throw new Error(`Neo MCP is forbidden for ${site.host} by client policy.`);
  }
  if (!site.username || !site.appPassword) {
    throw new Error(`Missing WordPress credentials for ${site.host}`);
  }
  const mcpUrl = `${site.siteUrl}/wp-json/neo-mcp/v1/mcp`;
  const res = await fetch(mcpUrl, {
    method: "POST",
    headers: {
      Authorization: basicAuthHeader(site.username, site.appPassword),
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: Date.now() + Math.floor(Math.random() * 1000),
      method: "tools/call",
      params: {
        name: toolName,
        arguments: operation ? { operation, arguments: args } : {},
      },
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Neo MCP HTTP ${res.status}: ${text.slice(0, 240)}`);
  const rpc = JSON.parse(text);
  if (rpc.error) throw new Error(`Neo MCP RPC error: ${JSON.stringify(rpc.error)}`);
  const outText = (rpc.result?.content || [])
    .filter((c) => c.type === "text")
    .map((c) => c.text)
    .join("\n");
  if (rpc.result?.isError) throw new Error(`Neo MCP tool error: ${outText.slice(0, 320)}`);
  return outText ? JSON.parse(outText) : {};
}

export async function callWpRest(site, endpointPath, { method = "GET", body, timeoutMs = 30_000 } = {}) {
  const url = `${site.siteUrl}/wp-json${endpointPath.startsWith("/") ? endpointPath : `/${endpointPath}`}`;
  const res = await fetch(url, {
    method,
    headers: {
      Authorization: basicAuthHeader(site.username, site.appPassword),
      Accept: "application/json",
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`WP REST ${method} ${endpointPath} HTTP ${res.status}: ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : {};
}

export async function callOpenRouterJson({
  apiKey,
  model = DEFAULT_MODEL,
  systemPrompt,
  userPayload,
  maxTokens = 8192,
  timeoutMs = 120_000,
}) {
  const res = await fetch(OPENROUTER_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "HTTP-Referer": "https://neodigital.ca",
      "X-Title": "Neo Pulse Mass Schema Audit",
    },
    body: JSON.stringify({
      model,
      temperature: 0.1,
      max_tokens: maxTokens,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: typeof userPayload === "string" ? userPayload : JSON.stringify(userPayload) },
      ],
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`OpenRouter HTTP ${res.status}: ${text.slice(0, 300)}`);
  const data = JSON.parse(text);
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) {
    throw new Error("OpenRouter returned empty content");
  }
  const cleaned = content.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  return JSON.parse(cleaned);
}

export function readCheckpoint(host) {
  const p = join(STATE_DIR, `${host}.json`);
  if (!existsSync(p)) return null;
  return JSON.parse(readFileSync(p, "utf8"));
}

export function writeCheckpoint(host, data) {
  mkdirSync(STATE_DIR, { recursive: true });
  const p = join(STATE_DIR, `${host}.json`);
  writeFileSync(p, JSON.stringify(data, null, 2), "utf8");
  return p;
}
