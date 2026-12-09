#!/usr/bin/env node
/**
 * Money Pages Technical, Schema & Linking AISEO Audit for In the Shade
 * (https://intheshadeflorida.com). Focuses strictly on homepage, core pages,
 * showroom/location pages, and Hunter Douglas product pages — NO body copy rewrites.
 *
 * Usage: node scripts/intheshade-money-pages-audit.mjs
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

const HOST_ARG = process.argv.find((a) => a.startsWith("--host="))?.slice(7) || "intheshadeflorida.com";
const SITE_HOST = HOST_ARG.replace(/^https?:\/\//, "").replace(/\/.*$/, "").toLowerCase();
const SLUG = SITE_HOST.split(".")[0];

function buildAuditPrompt(site) {
  return `You are a Senior Technical & AISEO Strategist for Neo Digital.
You are auditing the MAIN MONEY PAGES of **${site.name}** (${site.siteUrl}).

STRICT CONSTRAINTS:
1. MONEY PAGES ONLY: Focus strictly on the homepage, core commercial pages (post_type: "page"), showroom/location/service-area pages, and product/service pages. Do NOT target blog posts.
2. NO BODY COPY REWRITES: Do NOT recommend rewriting main body copy, hero text, or H1/H2 prose.
3. ALLOWED CHANGES ONLY:
   - Wave 1: Technical SEO & CTR Meta Refresh (missing/weak SEO titles & meta descriptions on up to 12 highest-impact money pages; canonical/llms.txt/robots hygiene).
   - Wave 2: Structured Data / JSON-LD Schema (add missing Product, Service, LocalBusiness/HomeGoodsStore, or BreadcrumbList schema via Neo Pulse SEO schema meta on up to 10 money pages).
   - Wave 3: Internal Linking (add clean contextual internal links on up to 8 under-linked money pages pointing to /contact/, showroom/location pages, or core product/service pages — without rewriting existing body prose).
4. Ground every target in the EXACT post IDs and URLs from the supplied inventory. Never invent IDs, URLs, or stats.

Return valid JSON only:
{
  "executiveSummary": "2-3 crisp sentences summarizing money-page technical, schema, and linking posture.",
  "findings": [
    { "area": "string", "severity": "P0" | "P1" | "P2", "finding": "short factual finding", "impact": "short business/SEO impact" }
  ],
  "wave1": {
    "summary": "1 sentence",
    "metaRefreshes": [
      { "postId": number, "postType": "string", "url": "string", "newTitle": "50-60 char SEO title", "newDescription": "140-158 char meta description", "reason": "short reason" }
    ]
  },
  "wave2": {
    "summary": "1 sentence",
    "schemaAdditions": [
      { "postId": number, "postType": "string", "url": "string", "schemaType": "Product" | "Service" | "LocalBusiness" | "HomeGoodsStore", "name": "string", "description": "short grounded description", "reason": "short reason" }
    ]
  },
  "wave3": {
    "summary": "1 sentence",
    "internalLinks": [
      { "sourcePostId": number, "sourcePostType": "string", "sourceUrl": "string", "targetUrl": "string", "anchorText": "short natural anchor", "reason": "short reason" }
    ]
  }
}`;
}

async function fetchMoneyPagesInventory(site) {
  const code = `
$front_id = (int)get_option('page_on_front');
$types = array_values(array_filter(array('page', 'location', 'hunter-douglas', 'service-area', 'product'), 'post_type_exists'));
$posts = get_posts(array(
  'post_type' => $types,
  'post_status' => 'publish',
  'posts_per_page' => 120,
  'orderby' => 'menu_order title',
  'order' => 'ASC',
));
$items = array();
foreach ($posts as $p) {
  $url = get_permalink($p->ID);
  $slug = (string)$p->post_name;
  // Skip utility/thank-you/privacy pages
  if (preg_match('/privacy|terms|thank-you|sitemap|cart|checkout|my-account|accessibility/i', $slug)) continue;
  $html = (string)$p->post_content;
  $content_field = 'post_content';
  if ($p->post_type === 'hunter-douglas') {
    $et = (string)get_post_meta($p->ID, 'extra_text', true);
    if ($et !== '') { $html = $et; $content_field = 'extra_text'; }
  }
  $seo_title = (string)get_post_meta($p->ID, 'rank_math_title', true);
  $seo_desc = (string)get_post_meta($p->ID, 'rank_math_description', true);
  $all_meta = get_post_meta($p->ID);
  $schema_keys = array();
  foreach ($all_meta as $k => $v) {
    if (strpos($k, 'rank_math_schema_') === 0 && !empty($v[0])) {
      $schema_keys[] = substr($k, strlen('rank_math_schema_'));
    }
  }
  $has_elementor = !empty($all_meta['_elementor_data'][0]);
  $int_links = substr_count($html, 'href="https://intheshadeflorida.com') + substr_count($html, 'href="/');
  $has_contact_link = (stripos($html, '/contact') !== false || stripos($html, '/schedule') !== false);
  $items[] = array(
    'id' => (int)$p->ID,
    'isFrontPage' => ($p->ID === $front_id),
    'type' => $p->post_type,
    'title' => html_entity_decode($p->post_title, ENT_QUOTES, 'UTF-8'),
    'url' => $url,
    'contentField' => $content_field,
    'hasElementor' => $has_elementor,
    'seoTitle' => $seo_title,
    'seoDesc' => $seo_desc,
    'schemaKeys' => $schema_keys,
    'internalLinks' => $int_links,
    'hasContactLink' => $has_contact_link,
  );
}
echo wp_json_encode(array('frontPageId' => $front_id, 'totalMoneyPages' => count($items), 'items' => $items));
`;
  const res = await callNeoMcp(site, "neo-mcp/php", "run", { code });
  const raw = res?.output ?? res?.stdout ?? (typeof res === "string" ? res : JSON.stringify(res));
  const parsed = JSON.parse(raw.trim());
  const seoInfo = await callNeoMcp(site, "neo-pulse/read", "seo_overview", {}).catch(() => null);
  return { ...parsed, seoInfo };
}

function buildTableMarkdown(site, audit, inv) {
  const esc = (s) => String(s || "").replace(/\|/g, "\\|").replace(/\n+/g, " ").trim();
  const lines = [
    `# ${site.name} — Money Pages AISEO Audit & Recovery Plan`,
    ``,
    `**Site:** ${site.siteUrl} | **Date:** 2026-12-09 | **Scope:** Homepage, Core Pages, Locations & Product/Service Pages (Technical, Schema, Meta & Linking Only — No Body Copy Rewrites)`,
    ``,
    `## Executive Summary`,
    ``,
    audit.executiveSummary,
    ``,
    `## Key Money-Page Findings`,
    ``,
    `| Priority | Area | Finding | Impact |`,
    `| --- | --- | --- | --- |`,
    ...(audit.findings || []).map((f) => `| ${esc(f.severity)} | ${esc(f.area)} | ${esc(f.finding)} | ${esc(f.impact)} |`),
    ``,
    `## Wave 1: Technical SEO & CTR Meta Refresh`,
    ``,
    audit.wave1?.summary || "",
    ``,
    `| Post ID | Type | URL | New SEO Title | New Meta Description | Reason |`,
    `| --- | --- | --- | --- | --- | --- |`,
    ...(audit.wave1?.metaRefreshes || []).map(
      (m) => `| #${m.postId} | ${esc(m.postType)} | ${esc(m.url)} | ${esc(m.newTitle)} | ${esc(m.newDescription)} | ${esc(m.reason)} |`,
    ),
    ``,
    `## Wave 2: Structured Data (JSON-LD Schema)`,
    ``,
    audit.wave2?.summary || "",
    ``,
    `| Post ID | Type | URL | Schema Type | Name | Reason |`,
    `| --- | --- | --- | --- | --- | --- |`,
    ...(audit.wave2?.schemaAdditions || []).map(
      (s) => `| #${s.postId} | ${esc(s.postType)} | ${esc(s.url)} | ${esc(s.schemaType)} | ${esc(s.name)} | ${esc(s.reason)} |`,
    ),
    ``,
    `## Wave 3: Contextual Internal Linking (No Body Rewrites)`,
    ``,
    audit.wave3?.summary || "",
    ``,
    `| Source ID | Type | Source URL | Target URL | Anchor Text | Reason |`,
    `| --- | --- | --- | --- | --- | --- |`,
    ...(audit.wave3?.internalLinks || []).map(
      (l) => `| #${l.sourcePostId} | ${esc(l.sourcePostType)} | ${esc(l.sourceUrl)} | ${esc(l.targetUrl)} | ${esc(l.anchorText)} | ${esc(l.reason)} |`,
    ),
    ``,
    `## Money-Page Inventory Snapshot`,
    ``,
    `| Metric | Value |`,
    `| --- | --- |`,
    `| Total Money Pages Audited | ${inv.totalMoneyPages} |`,
    `| Front Page ID | #${inv.frontPageId} |`,
    ``,
  ];
  return lines.join("\n");
}

async function main() {
  const apiKey = loadOpenRouterKey();
  const site = loadAllClients().find((c) => c.host === SITE_HOST);
  if (!site) throw new Error(`Site ${SITE_HOST} not found in seed`);

  console.log(`Fetching live money-page inventory from ${site.host} via Neo MCP...`);
  const inv = await fetchMoneyPagesInventory(site);
  console.log(`Found ${inv.totalMoneyPages} money pages (frontPageId=#${inv.frontPageId}).`);

  // Prioritize homepage, all locations, core pages, and product/service pages
  const prioritized = [
    ...inv.items.filter((i) => i.isFrontPage),
    ...inv.items.filter((i) => !i.isFrontPage && i.type === "location"),
    ...inv.items.filter((i) => !i.isFrontPage && i.type === "page").slice(0, 12),
    ...inv.items.filter((i) => i.type === "hunter-douglas" || i.type === "product").slice(0, 15),
    ...inv.items.filter((i) => i.type === "service-area").slice(0, 6),
  ];
  const audit = await callOpenRouterJson({
    apiKey,
    model: "google/gemini-4-hydrogen",
    systemPrompt: buildAuditPrompt(site),
    userPayload: {
      site: { name: site.name, url: site.siteUrl },
      moneyPages: prioritized,
    },
    maxTokens: 16000,
    timeoutMs: 240_000,
  });

  const outDir = join(ROOT, "test-output");
  mkdirSync(outDir, { recursive: true });
  const jsonPath = join(outDir, `${SLUG}-money-pages-aiseo-2026-12-09.json`);
  const mdPath = join(outDir, `${SLUG}-money-pages-aiseo-2026-12-09.md`);
  writeFileSync(jsonPath, JSON.stringify({ generatedAt: new Date().toISOString(), site: { name: site.name, url: site.siteUrl, host: site.host }, inventorySummary: { frontPageId: inv.frontPageId, totalMoneyPages: inv.totalMoneyPages }, audit }, null, 2), "utf8");
  writeFileSync(mdPath, buildTableMarkdown(site, audit, inv), "utf8");

  console.log(`Audit JSON: ${jsonPath}`);
  console.log(`Audit Markdown (table-only): ${mdPath}`);
  console.log(`Wave 1 meta refreshes: ${audit.wave1?.metaRefreshes?.length || 0}`);
  console.log(`Wave 2 schema additions: ${audit.wave2?.schemaAdditions?.length || 0}`);
  console.log(`Wave 3 internal links: ${audit.wave3?.internalLinks?.length || 0}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
