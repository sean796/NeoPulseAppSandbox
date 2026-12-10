#!/usr/bin/env node
/**
 * Senior AISEO / GEO Audit for Blind Spot (https://shutterspot.com).
 * Pulls live WordPress inventory, SEO/schema state, llms.txt/robots.txt, and
 * generates a full AISEO audit + Wave 1-3 implementation plan via OpenRouter.
 *
 * Usage: node scripts/shutterspot-aiseo-audit.mjs
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  callNeoMcp,
  callOpenRouterJson,
  DEFAULT_MODEL,
  loadAllClients,
  loadOpenRouterKey,
  ROOT,
} from "./schema-audit/lib-env.mjs";

const SITE_HOST = "shutterspot.com";

const AUDIT_SYSTEM_PROMPT = `You are a Senior AISEO (AI Search Engine Optimization) and GEO (Generative Engine Optimization) Auditor for Neo Digital.
You are auditing **Blind Spot** (https://shutterspot.com/, Rocklin, CA — Hunter Douglas & custom window treatments dealer) which has seen a recent organic traffic decline (Nov sessions 108, down 56% vs Oct 247; AI Visibility 32.8%; off season).

Analyze the supplied live WordPress inventory, SEO settings, business details, robots.txt/llms.txt status, and per-page AISEO signals (word count, answer-first <p id="answer">, HTML comparison tables, FAQPage schema, meta titles/descriptions, internal links).

STRICT RULES:
1. Canonical public brand name MUST be exactly **Blind Spot**. NEVER use "Shutter Spot", "ShutterSpot", or "shutter spot" as the business name. The domain remains shutterspot.com.
2. Ground every finding and wave target in the EXACT post IDs and URLs provided in the payload. Never invent post IDs, URLs, prices, warranties, or stats.
3. Do not assume operating-system posts are Alta unless the post title in the payload explicitly says so.
4. Wave 1 targets: technical/AISEO foundations (homepage meta description for Blind Spot in Rocklin, CA, llms.txt if missing, and up to 8 highest-impact pages/posts — including blogs and money pages like hunter-douglas or operating-system — needing sharper CTR SEO titles and meta descriptions).
5. Wave 2 targets: up to 5 published blog posts ("post") that currently lack an answer-first <p id="answer">, structured comparison <table>, or FAQPage schema.
6. Wave 3 targets: up to 5 published blog posts ("post") that should link contextually to high-value money/product pages (hunter-douglas or operating-system) to strengthen topical authority.

Return valid JSON only:
{
  "executiveSummary": "3-4 sentence executive summary of Blind Spot's AISEO posture and recovery plan",
  "declineDiagnosis": [
    { "area": "string", "finding": "concrete, evidence-backed cause of ranking softness or AI visibility gap" }
  ],
  "aiseoTactics": [
    { "pillar": "string", "priority": "P0" | "P1" | "P2", "tactic": "string", "impact": "string" }
  ],
  "wave1": {
    "summary": "string",
    "homepageDescription": "140-158 char compelling meta description for Blind Spot in Rocklin, CA",
    "createLlmsTxt": false,
    "metaRefreshes": [
      { "postId": number, "url": "string", "newTitle": "50-60 char SEO title using Blind Spot", "newDescription": "140-158 char meta description using Blind Spot", "reason": "short reason" }
    ]
  },
  "wave2": {
    "summary": "string",
    "postUpgrades": [
      { "postId": number, "url": "string", "title": "string", "focus": "what AISEO elements to add (answer block, table, FAQ)" }
    ]
  },
  "wave3": {
    "summary": "string",
    "internalLinks": [
      { "sourcePostId": number, "sourceUrl": "string", "targetUrl": "string", "reason": "short reason" }
    ]
  }
}`;

async function fetchLiveAuditInventory(site) {
  const code = `
$types = array('page', 'post', 'hunter-douglas', 'operating-system', 'location', 'service-area', 'shop-by-room', 'window-shape', 'promotion');
$counts = array();
foreach ($types as $t) {
  $c = wp_count_posts($t);
  $counts[$t] = isset($c->publish) ? (int)$c->publish : 0;
}
$posts = get_posts(array(
  'post_type' => array('page', 'post', 'hunter-douglas', 'operating-system'),
  'post_status' => 'publish',
  'posts_per_page' => 50,
  'orderby' => 'modified',
  'order' => 'DESC',
));
$items = array();
foreach ($posts as $p) {
  $html = (string)$p->post_content;
  if ($html === '' && in_array($p->post_type, array('hunter-douglas', 'operating-system'), true)) {
    $et = (string)get_post_meta($p->ID, 'extra_text', true);
    if ($et !== '') $html = $et;
  }
  $plain = trim(wp_strip_all_tags($html));
  $seo_title = (string)get_post_meta($p->ID, 'neo_pulse_seo_title', true);
  $seo_desc = (string)get_post_meta($p->ID, 'neo_pulse_seo_description', true);
  $faq_meta = get_post_meta($p->ID, 'neo_pulse_seo_schema_FAQPage', true);
  $int_links = substr_count($html, 'href="https://shutterspot.com') + substr_count($html, 'href="/');
  $items[] = array(
    'id' => (int)$p->ID,
    'type' => (string)$p->post_type,
    'title' => html_entity_decode(get_the_title($p), ENT_QUOTES, 'UTF-8'),
    'url' => (string)get_permalink($p),
    'wordCount' => $plain ? count(explode(' ', $plain)) : 0,
    'hasAnswerBlock' => strpos($html, 'id="answer"') !== false || strpos($html, "id='answer'") !== false,
    'hasTable' => stripos($html, '<table') !== false,
    'hasFaqSchema' => !empty($faq_meta),
    'internalLinks' => $int_links,
    'seoTitle' => $seo_title,
    'seoDesc' => $seo_desc,
  );
}
return array('counts' => $counts, 'items' => $items);
`;
  const res = await callNeoMcp(site, "neo-mcp_php", "run", { code }, 60_000);
  return res?.return ?? res;
}

async function checkTextEndpoint(url) {
  try {
    const r = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(10_000) });
    const text = await r.text();
    return { ok: r.ok, status: r.status, length: text.length, preview: text.slice(0, 300) };
  } catch (err) {
    return { ok: false, status: 0, error: err instanceof Error ? err.message : String(err) };
  }
}

function esc(val) {
  return String(val ?? "").replace(/\|/g, "\\|").replace(/\r?\n/g, " ").trim();
}

function renderMarkdown(audit, inventory, llmsCheck, robotsCheck) {
  const today = new Date().toISOString().slice(0, 10);
  const totalUrls = Object.values(inventory.counts || {}).reduce((a, b) => a + Number(b || 0), 0);
  const countBreakdown = Object.entries(inventory.counts || {})
    .filter(([, v]) => Number(v) > 0)
    .map(([k, v]) => `${k}: ${v}`)
    .join(", ");

  const lines = [
    "# Blind Spot - AISEO Audit & Recovery Plan",
    "",
    `**Site:** https://shutterspot.com | **Location:** Rocklin, CA | **Date:** ${today}`,
    "",
    "## At a Glance",
    "",
    "| Metric | Status |",
    "|---|---|",
    `| Total Published URLs | ${totalUrls} (${esc(countBreakdown)}) |`,
    `| Crawl & AI Readiness | robots.txt: HTTP ${robotsCheck.status}, llms.txt: HTTP ${llmsCheck.status} |`,
    `| Executive Summary | ${esc(audit.executiveSummary)} |`,
    `| Wave 1 (Meta & CTR) | Homepage meta + ${(audit.wave1?.metaRefreshes || []).length} targeted title/meta refreshes |`,
    `| Wave 2 (Answer Block, Tables & FAQ Schema) | ${(audit.wave2?.postUpgrades || []).length} blog posts queued for AISEO upgrade |`,
    `| Wave 3 (Internal Linking) | ${(audit.wave3?.internalLinks || []).length} contextual product/money-page links queued |`,
    "",
    "## Decline Diagnosis & AISEO Gaps",
    "",
    "| Area | Evidence-Backed Finding |",
    "|---|---|",
    ...(audit.declineDiagnosis || []).map((d) =>
      typeof d === "string" ? `| Gap | ${esc(d)} |` : `| ${esc(d.area)} | ${esc(d.finding)} |`,
    ),
    "",
    "## Prioritized AISEO / GEO Tactics",
    "",
    "| Priority | Pillar | Tactic | Expected Impact |",
    "|---|---|---|---|",
    ...(audit.aiseoTactics || []).map(
      (t) => `| ${esc(t.priority)} | ${esc(t.pillar)} | ${esc(t.tactic)} | ${esc(t.impact)} |`,
    ),
    "",
    "## Wave 1: Technical SEO & CTR Meta Refresh",
    "",
    "| Target | Post ID | New SEO Title | New Meta Description | Reason |",
    "|---|---|---|---|---|",
    `| Homepage (https://shutterspot.com/) | Front | Existing / Brand | ${esc(audit.wave1?.homepageDescription)} | Fill missing homepage meta description |`,
    ...(audit.wave1?.metaRefreshes || []).map(
      (m) => `| ${esc(m.url)} | #${m.postId} | ${esc(m.newTitle)} | ${esc(m.newDescription)} | ${esc(m.reason)} |`,
    ),
    "",
    "## Wave 2: Answer-First Extractability, Tables & FAQPage Schema",
    "",
    "| Post ID | Title | URL | AISEO Upgrade Focus |",
    "|---|---|---|---|",
    ...(audit.wave2?.postUpgrades || []).map(
      (p) => `| #${p.postId} | ${esc(p.title)} | ${esc(p.url)} | ${esc(p.focus)} |`,
    ),
    "",
    "## Wave 3: Topical Authority Internal Linking",
    "",
    "| Source Post ID | Source URL | Target Money Page | Rationale |",
    "|---|---|---|---|",
    ...(audit.wave3?.internalLinks || []).map(
      (l) => `| #${l.sourcePostId} | ${esc(l.sourceUrl)} | ${esc(l.targetUrl)} | ${esc(l.reason)} |`,
    ),
    "",
  ];
  return lines.join("\n");
}

async function main() {
  const apiKey = loadOpenRouterKey();
  const [site] = loadAllClients({ hostFilter: SITE_HOST });
  if (!site) throw new Error(`Site ${SITE_HOST} not found`);

  const [inventory, settings, business, robotsCheck, llmsCheck] = await Promise.all([
    fetchLiveAuditInventory(site),
    callNeoMcp(site, "neo-pulse_read", "get-settings", {}),
    callNeoMcp(site, "neo-pulse_read", "get-business-details", {}),
    checkTextEndpoint(`${site.siteUrl}/robots.txt`),
    checkTextEndpoint(`${site.siteUrl}/llms.txt`),
  ]);

  const audit = await callOpenRouterJson({
    apiKey,
    model: DEFAULT_MODEL,
    systemPrompt: AUDIT_SYSTEM_PROMPT,
    userPayload: {
      site: { name: "Blind Spot", url: site.siteUrl, city: "Rocklin", state: "CA" },
      robotsCheck,
      llmsCheck,
      settings: {
        outputActive: settings?.output_active,
        homepageTitle: settings?.titles?.homepage_title,
        homepageDescription: settings?.titles?.homepage_description,
      },
      business: {
        name: "Blind Spot",
        businessType: business?.business_type,
        locations: business?.locations,
        reviewCount: business?.review_count,
      },
      inventoryCounts: inventory.counts,
      sampledItems: inventory.items,
    },
    maxTokens: 16000,
    timeoutMs: 240_000,
  });

  const today = new Date().toISOString().slice(0, 10);
  mkdirSync(join(ROOT, "test-output"), { recursive: true });
  const jsonPath = join(ROOT, "test-output", `shutterspot-aiseo-audit-${today}.json`);
  const mdPath = join(ROOT, "test-output", `shutterspot-aiseo-audit-${today}.md`);
  const md = renderMarkdown(audit, inventory, llmsCheck, robotsCheck);

  writeFileSync(
    jsonPath,
    JSON.stringify({ generatedAt: new Date().toISOString(), inventory, robotsCheck, llmsCheck, audit }, null, 2),
    "utf8",
  );
  writeFileSync(mdPath, md, "utf8");

  console.log(
    JSON.stringify(
      {
        ok: true,
        jsonPath,
        mdPath,
        counts: inventory.counts,
        wave1Meta: audit.wave1?.metaRefreshes?.length || 0,
        wave2Posts: audit.wave2?.postUpgrades?.length || 0,
        wave3Links: audit.wave3?.internalLinks?.length || 0,
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error(err instanceof Error ? err.stack || err.message : err);
  process.exit(1);
});
