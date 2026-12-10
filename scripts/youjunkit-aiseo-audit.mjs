#!/usr/bin/env node
/**
 * Full Senior AISEO Audit + /blog/ URL & Layout Audit for You Junk It... I Dump It (youjunkit.ca).
 *
 * Usage:
 *   node scripts/youjunkit-aiseo-audit.mjs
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

const SITE_HOST = "youjunkit.ca";
const TODAY = new Date().toISOString().slice(0, 10);
const OUT_DIR = join(ROOT, "test-output");
const OUT_JSON = join(OUT_DIR, `youjunkit-aiseo-audit-${TODAY}.json`);
const OUT_MD = join(OUT_DIR, `youjunkit-aiseo-audit-${TODAY}.md`);

const AUDIT_SYSTEM_PROMPT = `You are a Senior AISEO / GEO & Technical SEO Architect auditing **You Junk It... I Dump It** (https://youjunkit.ca/, Edmonton, AB — roll-off bin rentals 12 to 30 yards, junk removal, family owned since 2006).

STRICT BRAND RULE: Always use **You Junk It... I Dump It** (or **You Junk It** in tight title tags) as the business name.
STRICT DATA RULE: Only cite post IDs and URLs present in the provided inventory payload. Never invent IDs, URLs, prices, or dumpster sizes not in the payload.

Return strict RFC 8259 JSON only (double-quoted keys, no trailing commas):
{
  "executiveSummary": "2-3 sentence summary of site health, /blog/ status, and recovery priorities",
  "wave1": {
    "metaRefreshes": [
      {
        "postId": number,
        "url": "exact url from inventory",
        "newTitle": "50-60 char Edmonton/AISEO title with You Junk It",
        "newDescription": "135-155 char action-oriented meta description"
      }
    ]
  },
  "wave2": {
    "postUpgrades": [
      {
        "postId": number,
        "url": "exact url from inventory",
        "focus": "short description of what to add (<p id='answer'>, table, FAQs)"
      }
    ]
  },
  "wave3": {
    "internalLinks": [
      {
        "sourcePostId": number,
        "sourceUrl": "exact blog url from inventory",
        "targetUrl": "exact money page url from inventory",
        "reason": "short topical reason"
      }
    ]
  }
}

Constraints:
- wave1.metaRefreshes: up to 8 highest-impact pages/blogs missing or having weak SEO titles/descriptions.
- wave2.postUpgrades: up to 5 blog posts missing <p id="answer">, comparison table, or FAQ schema.
- wave3.internalLinks: up to 5 contextual links from blog posts to core money pages (pages or service-area).`;

async function pullInventory(site) {
  const code = `
$types = array('page', 'post', 'service-area');
$counts = array();
foreach (get_post_types(array('public' => true), 'names') as $t) {
  $c = wp_count_posts($t);
  $n = isset($c->publish) ? (int)$c->publish : 0;
  if ($n > 0) $counts[$t] = $n;
}
$items = array();
$blogSlugs = array();
$nonBlogPermalinks = array();

$qPosts = new WP_Query(array('post_type' => 'post', 'post_status' => 'publish', 'posts_per_page' => -1, 'no_found_rows' => true));
foreach ($qPosts->posts as $p) {
  $url = get_permalink($p);
  $blogSlugs[$p->post_name] = $url;
  if (strpos($url, '/blog/') === false) $nonBlogPermalinks[] = array('id' => $p->ID, 'url' => $url);
  $html = (string)$p->post_content;
  $plain = trim(preg_replace('/\\s+/', ' ', wp_strip_all_tags($html)));
  $items[] = array(
    'id' => (int)$p->ID,
    'type' => 'post',
    'title' => $p->post_title,
    'url' => $url,
    'wordCount' => str_word_count($plain),
    'hasAnswerBlock' => (stripos($html, 'id="answer"') !== false || stripos($html, "id='answer'") !== false),
    'hasTable' => (stripos($html, '<table') !== false),
    'hasFaqSchema' => !empty(get_post_meta($p->ID, '_neo_pulse_faqs', true)),
    'seoTitle' => (string)get_post_meta($p->ID, 'rank_math_title', true),
    'seoDesc' => (string)get_post_meta($p->ID, 'rank_math_description', true),
  );
}

$qPages = new WP_Query(array('post_type' => 'page', 'post_status' => 'publish', 'posts_per_page' => -1, 'no_found_rows' => true));
foreach ($qPages->posts as $p) {
  $html = (string)$p->post_content;
  $plain = trim(preg_replace('/\\s+/', ' ', wp_strip_all_tags($html)));
  $items[] = array(
    'id' => (int)$p->ID,
    'type' => 'page',
    'title' => $p->post_title,
    'url' => get_permalink($p),
    'wordCount' => str_word_count($plain),
    'hasAnswerBlock' => (stripos($html, 'id="answer"') !== false || stripos($html, "id='answer'") !== false),
    'hasTable' => (stripos($html, '<table') !== false),
    'hasFaqSchema' => !empty(get_post_meta($p->ID, '_neo_pulse_faqs', true)),
    'seoTitle' => (string)get_post_meta($p->ID, 'rank_math_title', true),
    'seoDesc' => (string)get_post_meta($p->ID, 'rank_math_description', true),
  );
}

$staleLinks = array();
$allScan = array_merge($qPosts->posts, $qPages->posts);
foreach ($allScan as $p) {
  $html = (string)$p->post_content;
  if (preg_match_all('#href=["\\\'](https?://youjunkit\\.ca/([^"\\\'/?#]+)/?)["\\\']#i', $html, $m, PREG_SET_ORDER)) {
    foreach ($m as $hit) {
      $slug = $hit[2];
      if (isset($blogSlugs[$slug])) {
        $staleLinks[] = array('postId' => (int)$p->ID, 'type' => $p->post_type, 'oldHref' => $hit[1], 'canonicalHref' => $blogSlugs[$slug]);
      }
    }
  }
}

$bcn = get_option('bcn_options', array());
return array(
  'ok' => true,
  'permalinkStructure' => get_option('permalink_structure'),
  'pageOnFront' => (int)get_option('page_on_front'),
  'pageForPosts' => (int)get_option('page_for_posts'),
  'bcnPostDisplay' => isset($bcn['bpost_post_root']) ? (int)$bcn['bpost_post_root'] : null,
  'counts' => $counts,
  'nonBlogPermalinks' => $nonBlogPermalinks,
  'staleNonBlogLinks' => $staleLinks,
  'items' => $items,
);
`;
  const r = await callNeoMcp(site, "neo-mcp_php", "run", { code });
  const data = r?.return ?? r;
  if (!data?.ok) throw new Error(`Inventory failed: ${JSON.stringify(r)}`);
  return data;
}

function renderMarkdown(out) {
  const w1 = out.audit?.wave1?.metaRefreshes || [];
  const w2 = out.audit?.wave2?.postUpgrades || [];
  const w3 = out.audit?.wave3?.internalLinks || [];
  const lines = [
    `# You Junk It... I Dump It - AISEO Audit & Recovery Plan (${TODAY})`,
    "",
    `**Site:** https://youjunkit.ca | **Brand:** You Junk It... I Dump It | **Date:** ${TODAY}`,
    "",
    "## Executive Summary",
    "",
    out.audit?.executiveSummary || "",
    "",
    "## /blog/ URL & Layout Audit",
    "",
    "| Check | Result |",
    "|---|---|",
    `| Permalink structure | \`${out.inventory.permalinkStructure}\` |`,
    `| Published blog posts | ${out.inventory.counts.post || 0} |`,
    `| Blog posts missing /blog/ in permalink | ${out.inventory.nonBlogPermalinks.length} |`,
    `| Stale internal links missing /blog/ | ${out.inventory.staleNonBlogLinks.length} |`,
    `| Breadcrumb NavXT blog root ID | ${out.inventory.bcnPostDisplay ?? "unset"} (page_for_posts=${out.inventory.pageForPosts}) |`,
    "",
    "## Wave 1: Meta Title & Description Refreshes",
    "",
    "| Post ID | URL | New Title | New Description |",
    "|---:|---|---|---|",
    ...w1.map((m) => `| ${m.postId} | ${m.url} | ${m.newTitle} | ${m.newDescription} |`),
    "",
    "## Wave 2: Blog Upgrades (Answer Block, Table, FAQs)",
    "",
    "| Post ID | URL | Focus |",
    "|---:|---|---|",
    ...w2.map((p) => `| ${p.postId} | ${p.url} | ${p.focus} |`),
    "",
    "## Wave 3: Initial Contextual Internal Links",
    "",
    "| Source ID | Source URL | Target URL | Reason |",
    "|---:|---|---|---|",
    ...w3.map((l) => `| ${l.sourcePostId} | ${l.sourceUrl} | ${l.targetUrl} | ${l.reason} |`),
    "",
  ];
  return lines.join("\n");
}

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  const apiKey = loadOpenRouterKey();
  const [site] = loadAllClients({ hostFilter: SITE_HOST });
  if (!site) throw new Error(`Site ${SITE_HOST} not found in seed`);

  const inventory = await pullInventory(site);
  const compactItems = inventory.items.map((i) => ({
    id: i.id,
    type: i.type,
    title: i.title,
    url: i.url,
    wordCount: i.wordCount,
    hasAnswerBlock: i.hasAnswerBlock,
    hasTable: i.hasTable,
    hasFaqSchema: i.hasFaqSchema,
    hasSeoTitle: Boolean(i.seoTitle),
    hasSeoDesc: Boolean(i.seoDesc),
  }));

  const audit = await callOpenRouterJson({
    apiKey,
    model: DEFAULT_MODEL,
    systemPrompt: AUDIT_SYSTEM_PROMPT,
    userPayload: {
      counts: inventory.counts,
      permalinkStructure: inventory.permalinkStructure,
      staleNonBlogLinksCount: inventory.staleNonBlogLinks.length,
      items: compactItems,
    },
    maxTokens: 12000,
    timeoutMs: 180_000,
  });

  const out = { generatedAt: new Date().toISOString(), inventory, audit };
  writeFileSync(OUT_JSON, JSON.stringify(out, null, 2), "utf8");
  writeFileSync(OUT_MD, renderMarkdown(out), "utf8");

  console.log(JSON.stringify({
    counts: inventory.counts,
    permalinkStructure: inventory.permalinkStructure,
    nonBlogPermalinks: inventory.nonBlogPermalinks.length,
    staleNonBlogLinks: inventory.staleNonBlogLinks.length,
    blogsMissingAnswer: inventory.items.filter((i) => i.type === "post" && !i.hasAnswerBlock).length,
    blogsMissingTable: inventory.items.filter((i) => i.type === "post" && !i.hasTable).length,
    blogsMissingFaq: inventory.items.filter((i) => i.type === "post" && !i.hasFaqSchema).length,
    wave1Count: audit.wave1?.metaRefreshes?.length || 0,
    wave2Count: audit.wave2?.postUpgrades?.length || 0,
    wave3Count: audit.wave3?.internalLinks?.length || 0,
    outJson: OUT_JSON,
    outMd: OUT_MD,
  }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
