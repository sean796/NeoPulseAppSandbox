#!/usr/bin/env node
/**
 * Evidence-backed Decline Recovery Audit combining:
 * 1. neodigitalca/neo-pulse-seo-data (last_30 & last_90 GA4 + GSC + PromptWatch snapshots)
 * 2. Live PromptWatch MCP declining prompts & content-gap prompts
 * 3. OpenRouter (google/gemini-4-hydrogen) Senior Recovery Strategist
 *
 * Usage: node scripts/decline-recovery-audit.mjs
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { callOpenRouterJson, loadOpenRouterKey, ROOT } from "./schema-audit/lib-env.mjs";

const CLIENTS = [
  {
    slug: "in-the-shade",
    host: "intheshadeflorida.com",
    name: "In the Shade",
    url: "https://intheshadeflorida.com/",
    pwDecliningPath: "C:\\Users\\Sean Craig\\.cursor\\projects\\b-Neo-Pulse\\agent-tools\\3ae9826b-34b1-485e-9c80-b68a12fddeb7.txt",
    pwGapsPath: "C:\\Users\\Sean Craig\\.cursor\\projects\\b-Neo-Pulse\\agent-tools\\07a9cb1b-03e9-4380-96c8-9573f9cb738f.txt",
  },
  {
    slug: "interiors-by-laura",
    host: "interiorsbylaura.com",
    name: "Interiors by Laura",
    url: "https://interiorsbylaura.com/",
    pwDecliningPath: "C:\\Users\\Sean Craig\\.cursor\\projects\\b-Neo-Pulse\\agent-tools\\c63b7b09-9965-4f78-9212-c49cbbb22be5.txt",
    pwGapsPath: "C:\\Users\\Sean Craig\\.cursor\\projects\\b-Neo-Pulse\\agent-tools\\a4ff22b8-cd55-4b7d-9e32-ad168d2f2dbe.txt",
  },
];

function readJsonSmart(filePath) {
  const buf = readFileSync(filePath);
  const txt = buf[0] === 0xff && buf[1] === 0xfe ? buf.slice(2).toString("utf16le") : buf.toString("utf8").replace(/^\uFEFF/, "");
  return JSON.parse(txt);
}

function readPromptWatchFile(filePath) {
  const raw = readFileSync(filePath, "utf8");
  const idx = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (idx < 0 || end < 0) return [];
  try {
    const parsed = JSON.parse(raw.slice(idx, end + 1));
    return parsed.prompts || [];
  } catch {
    // Handle multi-JSON line output (e.g., payload + conversation_id footer)
    const lines = raw.trim().split("\n");
    for (const line of lines) {
      if (line.includes('"prompts"')) {
        try { return JSON.parse(line).prompts || []; } catch {}
      }
    }
    return [];
  }
}

const SYSTEM_PROMPT = `You are a Senior Organic Growth & AISEO Recovery Strategist for Neo Digital.
You are diagnosing a REAL organic traffic & AI visibility decline using:
1. Actual GA4 + GSC + PromptWatch warehouse snapshots (last 30d & last 90d from neodigitalca/neo-pulse-seo-data)
2. Live PromptWatch declining prompts (30d visibility drops) and lowest-coverage content-gap prompts.

STRICT RULES:
- NO generic fluff ("improve content quality", "build backlinks"). Every single recommendation MUST cite real metrics, real URLs, real GSC queries, or real PromptWatch prompt phrases from the supplied packet.
- Prioritize MEANINGFUL changes that actually move rankings and AI citations:
  1. Exact declining URLs / topics and WHY they dropped (impressions vs CTR vs position vs cannibalization vs AI Overview displacement).
  2. Exact PromptWatch commercial/local phrases with low coverage or negative 30d visibility change, mapped to the exact target money page or hub that should answer them.
  3. Concrete P0/P1 recovery actions (consolidation/301s, internal link funnels, FAQ/table answer blocks for PromptWatch phrases, verified rank_math_* title/meta CTR upgrades).

Return valid JSON only:
{
  "executiveDiagnosis": "3 crisp sentences grounded in exact GA4, GSC, and PromptWatch numbers.",
  "declineDrivers": [
    { "priority": "P0" | "P1", "driver": "string", "evidence": "exact numbers/URLs/queries from packet", "recoveryAction": "specific high-impact fix" }
  ],
  "promptWatchPhraseMap": [
    { "promptPhrase": "exact PromptWatch prompt", "visibilityOrCoverage": "exact score/delta", "targetUrl": "exact URL on site", "howToIntegrate": "exact title/H2/FAQ/link change" }
  ],
  "topRecoveryActions": [
    { "priority": "P0" | "P1" | "P2", "targetUrl": "string", "changeType": "Cannibalization | Internal Linking | PromptWatch Answer/FAQ | CTR Meta | Technical/Schema", "exactChange": "concrete action", "expectedImpact": "short outcome" }
  ]
}`;

function buildMarkdown(client, summary, report) {
  const esc = (s) => String(s || "").replace(/\|/g, "\\|").replace(/\n+/g, " ").trim();
  return [
    `# ${client.name} — Decline Recovery & PromptWatch Action Plan`,
    ``,
    `**Site:** ${client.url} | **Date:** 2026-12-09 | **Sources:** \`neodigitalca/neo-pulse-seo-data\` (30d & 90d GA4/GSC) + Live PromptWatch MCP`,
    ``,
    `## Executive Diagnosis`,
    ``,
    report.executiveDiagnosis,
    ``,
    `## Warehouse Performance Snapshot`,
    ``,
    `| Metric | Last 30 Days | Last 90 Days |`,
    `| --- | --- | --- |`,
    `| GA4 Organic Sessions | ${summary.ga4_30d_sessions ?? "n/a"} | ${summary.ga4_90d_sessions ?? "n/a"} |`,
    `| GSC Clicks | ${summary.gsc_30d_clicks ?? "n/a"} | ${summary.gsc_90d_clicks ?? "n/a"} |`,
    `| GSC Impressions | ${summary.gsc_30d_impressions ?? "n/a"} | ${summary.gsc_90d_impressions ?? "n/a"} |`,
    `| PromptWatch AI Visibility | ${summary.pw_visibility_pct ?? "n/a"}% (delta ${summary.pw_visibility_delta ?? "n/a"}) | Share of Voice: ${summary.pw_sov_pct ?? "n/a"}% |`,
    ``,
    `## Root Causes of Decline`,
    ``,
    `| Priority | Driver | Evidence (GA4 / GSC / PromptWatch) | Recovery Action |`,
    `| --- | --- | --- | --- |`,
    ...(report.declineDrivers || []).map((d) => `| ${esc(d.priority)} | ${esc(d.driver)} | ${esc(d.evidence)} | ${esc(d.recoveryAction)} |`),
    ``,
    `## PromptWatch Phrase Integration Map`,
    ``,
    `| PromptWatch Phrase | Visibility / Coverage | Target URL | How to Integrate |`,
    `| --- | --- | --- | --- |`,
    ...(report.promptWatchPhraseMap || []).map((p) => `| ${esc(p.promptPhrase)} | ${esc(p.visibilityOrCoverage)} | ${esc(p.targetUrl)} | ${esc(p.howToIntegrate)} |`),
    ``,
    `## Prioritized Recovery Actions (Meaningful Changes)`,
    ``,
    `| Priority | Target URL | Change Type | Exact Change | Expected Impact |`,
    `| --- | --- | --- | --- | --- |`,
    ...(report.topRecoveryActions || []).map((a) => `| ${esc(a.priority)} | ${esc(a.targetUrl)} | ${esc(a.changeType)} | ${esc(a.exactChange)} | ${esc(a.expectedImpact)} |`),
    ``,
  ].join("\n");
}

async function auditClient(apiKey, client) {
  const s30 = readJsonSmart(join(ROOT, "test-output", "seo-data-cache", `${client.slug}-last_30.json`));
  const s90 = readJsonSmart(join(ROOT, "test-output", "seo-data-cache", `${client.slug}-last_90.json`));
  const pwDeclining = readPromptWatchFile(client.pwDecliningPath).slice(0, 20).map((p) => ({
    prompt: p.prompt,
    intent: p.intent,
    visibility: p.averageVisibilityScore,
    change30d: p.visibilityScore30dChange,
  }));
  const pwGaps = readPromptWatchFile(client.pwGapsPath).slice(0, 20).map((p) => ({
    prompt: p.prompt,
    intent: p.intent,
    coverageScore: p.latestContentGapScore,
  }));

  const summary = {
    ga4_30d_sessions: s30.ga4?.totals?.sessions ?? s30.ga4?.totals?.organicSessions ?? null,
    ga4_90d_sessions: s90.ga4?.totals?.sessions ?? s90.ga4?.totals?.organicSessions ?? null,
    gsc_30d_clicks: s30.gsc?.stats?.clicks ?? null,
    gsc_90d_clicks: s90.gsc?.stats?.clicks ?? null,
    gsc_30d_impressions: s30.gsc?.stats?.impressions ?? null,
    gsc_90d_impressions: s90.gsc?.stats?.impressions ?? null,
    pw_visibility_pct: s30.promptwatch?.latestVisibilityPct ?? s30.promptwatch?.visibilityPct ?? null,
    pw_visibility_delta: s30.promptwatch?.latestVisibilityDelta ?? s30.promptwatch?.visibilityDelta ?? null,
    pw_sov_pct: s30.promptwatch?.shareOfVoicePct ?? null,
  };

  const packet = {
    client: { name: client.name, url: client.url },
    summary,
    ga4Monthly: (s90.ga4?.monthly || []).slice(-6),
    gscMonthly: (s90.gsc?.monthly || []).slice(-6),
    ranked30d: {
      topPages: (s30.ranked?.pages || s30.ranked?.topPages || []).slice(0, 20),
      topQueries: (s30.ranked?.queries || s30.ranked?.topQueries || []).slice(0, 25),
    },
    promptWatchCitedUrls: (s30.promptwatch?.citedUrls || []).slice(0, 15),
    promptWatchTopBrands: (s30.promptwatch?.topBrands || []).slice(0, 8),
    promptWatchDeclining30d: pwDeclining,
    promptWatchContentGaps: pwGaps,
  };

  console.log(`Running OpenRouter decline recovery audit for ${client.name}...`);
  const report = await callOpenRouterJson({
    apiKey,
    model: "google/gemini-4-hydrogen",
    systemPrompt: SYSTEM_PROMPT,
    userPayload: packet,
    maxTokens: 16000,
    timeoutMs: 180_000,
  });

  const outDir = join(ROOT, "test-output");
  mkdirSync(outDir, { recursive: true });
  const jsonPath = join(outDir, `${client.slug}-decline-recovery-2026-12-09.json`);
  const mdPath = join(outDir, `${client.slug}-decline-recovery-2026-12-09.md`);
  writeFileSync(jsonPath, JSON.stringify({ generatedAt: new Date().toISOString(), summary, report }, null, 2), "utf8");
  writeFileSync(mdPath, buildMarkdown(client, summary, report), "utf8");
  console.log(`Saved ${client.name}: ${mdPath}`);
}

async function main() {
  const apiKey = loadOpenRouterKey();
  await Promise.all(CLIENTS.map((c) => auditClient(apiKey, c)));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
