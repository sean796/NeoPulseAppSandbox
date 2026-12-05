/**
 * One-shot Ranked baseline: picks 20 tracked keywords per client (OpenRouter, from stored GSC + Semrush
 * keyword pools in neo-pulse-seo-data), then pulls volume/KD/intent, local Google position, domain
 * metrics, and monthly history from DataForSEO. Writes clients/{slug}/semrush/ranked.json in a local clone.
 *
 *   node scripts/ranked-baseline/dfs-ranked-baseline.mjs --data-dir=<clone> [--only=slug,slug] [--location="City,State,Country"]
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const DFS = "https://api.dataforseo.com/v3";
const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";
const MODEL = process.env.OPENROUTER_MODEL?.trim() || "google/gemini-4-neon";
const KEYWORD_COUNT = 20;
const CANDIDATE_LIMIT = 200;
const SERP_DEPTH = 100;
const CTR_BY_POSITION = [0.28, 0.15, 0.11, 0.08, 0.07, 0.05, 0.04, 0.03, 0.03, 0.02];
const INTENTS = new Set(["commercial", "informational", "navigational", "transactional"]);

function readEnvFile(path) {
  if (!existsSync(path)) return {};
  const out = {};
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const i = line.indexOf("=");
    if (i < 1 || line.trimStart().startsWith("#")) continue;
    out[line.slice(0, i).trim()] = line.slice(i + 1).trim().replace(/^["']|["']$/g, "");
  }
  return out;
}

const ENV = { ...readEnvFile(join(ROOT, ".env")), ...readEnvFile(join(ROOT, ".env.local")), ...process.env };

function dfsAuth() {
  const login = String(ENV.DATAFORSEO_API_LOGIN ?? ENV.DATAFORSEO_LOGIN ?? "").trim();
  const pass = String(ENV.DATAFORSEO_API_PASSWORD ?? ENV.DATAFORSEO_PASSWORD ?? "").trim();
  if (!login || !pass) throw new Error("Missing DATAFORSEO_LOGIN / DATAFORSEO_PASSWORD.");
  return Buffer.from(`${login}:${pass}`).toString("base64");
}

function openRouterKey() {
  const fromEnv = String(ENV.OPENROUTER_API_KEY ?? ENV.OPEN_ROUTER_API_KEY ?? "").trim();
  if (fromEnv) return fromEnv;
  const php = join(ROOT, "wordpress-plugins/neo-pulse-app/includes/neo-pulse-app-secrets.php");
  const m = existsSync(php)
    ? readFileSync(php, "utf8").match(/define\(\s*'NEO_PULSE_APP_OPENROUTER_API_KEY',\s*'((?:\\'|[^'])*)'/)
    : null;
  if (!m?.[1]) throw new Error("OPENROUTER_API_KEY not found in env or neo-pulse-app-secrets.php");
  return m[1].replace(/\\'/g, "'").trim();
}

const AUTH = dfsAuth();
const OR_KEY = openRouterKey();

async function dfs(path, task) {
  const res = await fetch(`${DFS}/${path}`, {
    method: "POST",
    headers: { Authorization: `Basic ${AUTH}`, "Content-Type": "application/json" },
    body: JSON.stringify([task]),
  });
  if (!res.ok) throw new Error(`DFS ${path} HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const t = (await res.json())?.tasks?.[0];
  // 40106 = SERP returned fewer pages than requested depth; the returned items are complete.
  if (t?.status_code !== 20000 && !(t?.status_code === 40106 && t.result?.[0])) throw new Error(`DFS ${path} ${t?.status_code}: ${t?.status_message}`);
  return { result: t.result?.[0] ?? null, cost: Number(t.cost ?? 0) };
}

function readJsonl(path) {
  if (!existsSync(path)) return [];
  return readFileSync(path, "utf8").split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l));
}

function candidatePool(clientDir) {
  const gsc = new Map();
  for (const month of readJsonl(join(clientDir, "monthly/gsc-top-keywords.jsonl"))) {
    for (const k of month.topKeywords ?? []) {
      const q = String(k.query ?? "").trim().toLowerCase();
      if (!q) continue;
      const row = gsc.get(q) ?? { keyword: q, impressions: 0, clicks: 0 };
      row.impressions += Number(k.currentImpressions ?? 0);
      row.clicks += Number(k.currentClicks ?? 0);
      gsc.set(q, row);
    }
  }
  const pool = [...gsc.values()].sort((a, b) => b.impressions - a.impressions);
  const seen = new Set(pool.map((r) => r.keyword));
  for (const r of readJsonl(join(clientDir, "semrush/organic-keywords.jsonl"))) {
    const q = String(r.keyword ?? "").trim().toLowerCase().replace(/\+/g, " ");
    if (q && !seen.has(q)) {
      seen.add(q);
      pool.push({ keyword: q, impressions: 0, clicks: 0 });
    }
  }
  return pool.slice(0, CANDIDATE_LIMIT);
}

const PICK_SYSTEM = `You choose the keywords a local business should track for organic Google rankings.
Return JSON only: {"keywords": string[]} with exactly ${KEYWORD_COUNT} distinct lowercase keywords.
Copy keywords verbatim from the candidate list first. Only when fewer than ${KEYWORD_COUNT} candidates fit the rules, write the remaining keywords yourself as plain service + market searches for this business.
Pick terms a real prospective customer would search to buy this business's services in its market:
- Prefer service + city/region terms and high-intent service terms ("near me" allowed).
- At most 2 terms containing the business's own brand name.
- Never pick competitor brand names, job/careers, DIY/how-to unrelated to buying, or off-market cities.
- Favor candidates with Search Console impressions when they fit the rules.`;

async function pickKeywords(profile, pool) {
  const user = [
    `Business: ${profile.name}`,
    `Domain: ${profile.domain}`,
    `Market: ${[profile.serviceCity, profile.serviceState, profile.serviceCountry].filter(Boolean).join(", ")}`,
    `Locations: ${(profile.locations ?? []).map((l) => [l.city, l.state].filter(Boolean).join(", ")).join(" | ")}`,
    "",
    "Candidates (keyword | GSC impressions | GSC clicks):",
    ...pool.map((r) => `${r.keyword} | ${r.impressions} | ${r.clicks}`),
    "",
    `Return exactly ${KEYWORD_COUNT} keywords.`,
  ].join("\n");
  const res = await fetch(OPENROUTER_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${OR_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: MODEL,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: PICK_SYSTEM },
        { role: "user", content: user },
      ],
    }),
  });
  if (!res.ok) throw new Error(`OpenRouter HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const content = (await res.json())?.choices?.[0]?.message?.content ?? "";
  const parsed = JSON.parse(content);
  const keywords = [...new Set((parsed.keywords ?? []).map((k) => String(k).trim().toLowerCase()).filter(Boolean))];
  if (keywords.length !== KEYWORD_COUNT) throw new Error(`Keyword pick invalid: ${keywords.length} returned`);
  return keywords;
}

function bareHost(url) {
  try {
    return new URL(url.includes("://") ? url : `https://${url}`).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}

async function serpPosition(keyword, locationName, host) {
  const { result, cost } = await dfs("serp/google/organic/live/advanced", {
    keyword,
    location_name: locationName,
    language_code: "en",
    depth: SERP_DEPTH,
  });
  // Live SERP urls are google.com/goto redirects; the breadcrumb still carries the real site.
  const hit = (result?.items ?? []).find(
    (i) => i?.type === "organic" && bareHost(String(i.breadcrumb ?? "").split(" ")[0]) === host,
  );
  return { position: hit ? Number(hit.rank_group) : null, url: hit ? `https://${host}/` : "", cost };
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}

function estTraffic(volume, position) {
  if (!volume || !position || position > 20) return 0;
  return Math.round(volume * (position <= 10 ? CTR_BY_POSITION[position - 1] : 0.01));
}

async function buildClient(dataDir, slug) {
  const clientDir = join(dataDir, "clients", slug);
  const profile = JSON.parse(readFileSync(join(clientDir, "profile.json"), "utf8"));
  const host = bareHost(profile.domain || profile.siteUrl || "");
  const loc = (profile.locations ?? []).find((l) => l?.isDefault) ?? {};
  const country = String(loc.country || "").trim();
  const city = String(loc.city || "").trim();
  const state = String(loc.state || "").trim();
  if (!host || !country || !city || !state) throw new Error(`profile missing domain or default location city/state/country`);
  const serpLocation = args.location || `${city},${state},${country}`;
  let cost = 0;

  const pool = candidatePool(clientDir);
  const keywords = await pickKeywords({ ...profile, serviceCity: city, serviceState: state, serviceCountry: country }, pool);

  const [overview, rank, history] = await Promise.all([
    dfs("dataforseo_labs/google/keyword_overview/live", { keywords, location_name: country, language_code: "en" }),
    dfs("dataforseo_labs/google/domain_rank_overview/live", { target: host, location_name: country, language_code: "en" }),
    dfs("dataforseo_labs/google/historical_rank_overview/live", { target: host, location_name: country, language_code: "en" }),
  ]);
  cost += overview.cost + rank.cost + history.cost;

  const kwInfo = new Map(
    (overview.result?.items ?? []).map((it) => [
      String(it.keyword).toLowerCase(),
      {
        volume: it.keyword_info?.search_volume ?? null,
        kd: it.keyword_properties?.keyword_difficulty ?? null,
        intent: it.search_intent_info?.main_intent ?? null,
      },
    ]),
  );

  const serps = await mapLimit(keywords, 5, (k) => serpPosition(k, serpLocation, host));
  cost += serps.reduce((s, r) => s + r.cost, 0);

  const organic = rank.result?.items?.[0]?.metrics?.organic ?? {};
  const metrics = {
    organicKeywords: Number(organic.count ?? 0),
    organicTraffic: Math.round(Number(organic.etv ?? 0)),
    trafficCost: Math.round(Number(organic.estimated_paid_traffic_cost ?? 0)),
  };

  const positions = keywords
    .map((keyword, i) => {
      const info = kwInfo.get(keyword) ?? { volume: null, kd: null, intent: null };
      const { position, url } = serps[i];
      const traffic = estTraffic(info.volume, position);
      return {
        keyword,
        position,
        previousPosition: null,
        volume: info.volume,
        url,
        trafficPct: metrics.organicTraffic > 0 ? Number(((traffic / metrics.organicTraffic) * 100).toFixed(2)) : 0,
        traffic,
        kd: info.kd,
        intents: INTENTS.has(info.intent) ? [info.intent] : [],
      };
    })
    .sort((a, b) => b.traffic - a.traffic || (a.position ?? 999) - (b.position ?? 999) || (b.volume ?? 0) - (a.volume ?? 0));

  const historyRows = (history.result?.items ?? [])
    .map((it) => ({
      date: `${it.year}-${String(it.month).padStart(2, "0")}-01`,
      organicKeywords: Number(it.metrics?.organic?.count ?? 0),
      organicTraffic: Math.round(Number(it.metrics?.organic?.etv ?? 0)),
      trafficCost: Math.round(Number(it.metrics?.organic?.estimated_paid_traffic_cost ?? 0)),
    }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const doc = {
    domain: host,
    database: country === "Canada" ? "ca" : "us",
    source: "dataforseo",
    serpLocation,
    metrics,
    history: historyRows,
    positions,
    fetchedAt: new Date().toISOString(),
  };
  mkdirSync(join(clientDir, "semrush"), { recursive: true });
  writeFileSync(join(clientDir, "semrush/ranked.json"), `${JSON.stringify(doc, null, 2)}\n`);
  const ranked = positions.filter((p) => p.position != null).length;
  return { slug, ranked, history: historyRows.length, cost };
}

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => a.replace(/^--/, "").split("=")).map(([k, v]) => [k, v ?? ""]),
);
if (!args["data-dir"]) throw new Error("--data-dir is required");
const slugs = args.only
  ? args.only.split(",").map((s) => s.trim()).filter(Boolean)
  : readdirSync(join(args["data-dir"], "clients"), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);

let total = 0;
const failures = [];
for (const slug of slugs) {
  try {
    const r = await buildClient(args["data-dir"], slug);
    total += r.cost;
    console.log(`${slug}: ${r.ranked}/${KEYWORD_COUNT} ranking, ${r.history} history months, $${r.cost.toFixed(4)}`);
  } catch (err) {
    failures.push(slug);
    console.error(`${slug}: FAILED ${err instanceof Error ? err.message : err}`);
  }
}
console.log(`Total DFS cost $${total.toFixed(4)}${failures.length ? `; failed: ${failures.join(", ")}` : ""}`);
if (failures.length) process.exitCode = 1;
