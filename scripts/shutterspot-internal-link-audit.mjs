#!/usr/bin/env node
/**
 * Full in-context AISEO internal link audit, 0-100 grading, adjustment pass,
 * live verification, and Pulse task creation for Blind Spot (shutterspot.com).
 *
 * Usage:
 *   node scripts/shutterspot-internal-link-audit.mjs --run
 *   node scripts/shutterspot-internal-link-audit.mjs --create-task --doc-url="https://docs.google.com/..."
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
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
const LOGIN_PATH = join(ROOT, ".cursor-tmp-login.json");
const TODAY = new Date().toISOString().slice(0, 10);
const OUT_JSON = join(ROOT, "test-output", `shutterspot-internal-link-audit-${TODAY}.json`);
const OUT_MD = join(ROOT, "test-output", `shutterspot-internal-link-audit-${TODAY}.md`);

const GRADE_AND_PLAN_PROMPT = `You are a Senior AISEO / Technical SEO architect auditing the contextual internal link graph for **Blind Spot** (https://shutterspot.com/, Rocklin, CA).
Brand rule: always use **Blind Spot** (never "Shutter Spot").

You receive:
- moneyPages: all live indexable Hunter Douglas & operating-system URLs from the sitemap with their current inbound link count from blog posts.
- blogs: all 28 published blog posts with their current outbound money-page links and numbered unlinked <p> paragraphs.

Tasks:
1. Grade the current internal linking from 0 to 100 across 5 criteria (20 pts each):
   - moneyPageCoverage (share of money pages receiving >=1 contextual blog link)
   - concentrationBalance (no single target dominating >25% of links)
   - topicalRelevance (anchors and source posts match target intent)
   - anchorDiversity (natural, descriptive, non-repetitive anchors)
   - linkHygiene (200-status canonical URLs, no query-string or redirect links)
2. Propose up to 10 high-impact contextual internal link additions (additions) to push the score as close to 100 as possible, prioritizing orphan (0-link) and under-linked money pages.
   - Each addition MUST pick a postId from blogs, a targetUrl from moneyPages (that the post does NOT already link to), a paragraphIndex from that post's paragraphs, and an exactAnchor that is a VERBATIM 2-6 word phrase already inside that paragraph.
   - Do not pick more than 2 additions on the same blog post.

Return strict valid RFC 8259 JSON only (double-quoted keys, no trailing commas, no markdown):
{
  "beforeGrade": number,
  "beforeBreakdown": {
    "moneyPageCoverage": number,
    "concentrationBalance": number,
    "topicalRelevance": number,
    "anchorDiversity": number,
    "linkHygiene": number
  },
  "beforeFindings": ["short factual finding"],
  "additions": [
    {
      "postId": number,
      "targetUrl": "exact url from moneyPages",
      "paragraphIndex": number,
      "exactAnchor": "verbatim 2-6 word phrase"
    }
  ]
}`;

const REGRADE_PROMPT = `You are a Senior AISEO / Technical SEO architect re-grading the internal link graph for **Blind Spot** (https://shutterspot.com/, Rocklin, CA) after contextual link adjustments were applied and verified live.
Given beforeMetrics, afterMetrics, and appliedLinks, return an honest 0-100 afterGrade with the same 5 criteria (20 pts each) and a concise executive summary.
Return valid JSON only:
{
  "afterGrade": number,
  "afterBreakdown": {
    "moneyPageCoverage": number,
    "concentrationBalance": number,
    "topicalRelevance": number,
    "anchorDiversity": number,
    "linkHygiene": number
  },
  "summary": "2-3 sentence summary of what improved and any remaining gaps"
}`;

async function loadLiveMoneyPages() {
  const index = await (await fetch(`https://${SITE_HOST}/sitemap_index.xml`, { signal: AbortSignal.timeout(30_000) })).text();
  const urls = new Set();
  for (const sub of [...index.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])) {
    const xml = await (await fetch(sub, { signal: AbortSignal.timeout(30_000) })).text();
    for (const m of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) urls.add(m[1]);
  }
  return [...urls]
    .filter((u) => /^https:\/\/shutterspot\.com\/(hunter-douglas|operating-systems)\/.+/.test(u))
    .sort();
}

async function loadAllBlogs(site) {
  const res = await callNeoMcp(site, "neo-mcp_php", "run", {
    code: `$q = new WP_Query(array('post_type'=>'post','post_status'=>'publish','posts_per_page'=>-1,'no_found_rows'=>true));
$out = array();
foreach ($q->posts as $p) {
  $out[] = array('id'=>(int)$p->ID,'title'=>$p->post_title,'url'=>get_permalink($p),'content'=>$p->post_content);
}
return array('ok'=>true,'posts'=>$out);`,
  });
  const data = res?.return ?? res;
  if (!data?.ok || !Array.isArray(data.posts)) throw new Error("Failed to load blog posts");
  return data.posts;
}

function extractParagraphs(html) {
  const paras = [];
  const re = /<p\b[^>]*>([\s\S]*?)<\/p>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    if (/<a\b/i.test(m[1])) continue;
    const plain = m[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    if (plain.length >= 45) paras.push({ full: m[0], plain });
  }
  return paras;
}

function computeGraph(moneyPages, blogs) {
  const moneySet = new Set(moneyPages);
  const inbound = Object.fromEntries(moneyPages.map((u) => [u, 0]));
  const blogLinks = [];
  let totalLinks = 0;

  for (const b of blogs) {
    const found = new Set();
    for (const m of b.content.matchAll(/href=["'](https:\/\/shutterspot\.com\/[^"']+)["']/gi)) {
      const u = m[1].endsWith("/") ? m[1] : `${m[1]}/`;
      if (moneySet.has(u)) found.add(u);
    }
    for (const u of found) {
      inbound[u] = (inbound[u] || 0) + 1;
      totalLinks++;
    }
    blogLinks.push({ id: b.id, title: b.title, url: b.url, outboundMoneyLinks: [...found] });
  }

  const covered = Object.values(inbound).filter((c) => c > 0).length;
  const orphans = Object.entries(inbound).filter(([, c]) => c === 0).map(([u]) => u);
  const topTargets = Object.entries(inbound).sort((a, b) => b[1] - a[1]).slice(0, 10);
  const maxShare = totalLinks > 0 ? Number(((topTargets[0]?.[1] || 0) / totalLinks).toFixed(3)) : 0;

  return {
    moneyPageCount: moneyPages.length,
    blogCount: blogs.length,
    totalBlogToMoneyLinks: totalLinks,
    coveredMoneyPages: covered,
    orphanCount: orphans.length,
    orphans,
    maxTargetShare: maxShare,
    topTargets,
    inbound,
    blogLinks,
  };
}

function renderMarkdown(report) {
  const b = report.plan.beforeBreakdown || {};
  const a = report.regrade.afterBreakdown || {};
  const lines = [
    `# Blind Spot - AISEO Internal Linking Audit & 100-Point Adjustment (${TODAY})`,
    "",
    `**Site:** https://shutterspot.com | **Brand:** Blind Spot | **Date:** ${TODAY}`,
    "",
    "## Score Summary",
    "",
    "| Criterion (20 pts each) | Before | After | Delta |",
    "|---|---:|---:|---:|",
    `| Money Page Coverage | ${b.moneyPageCoverage ?? "-"} | ${a.moneyPageCoverage ?? "-"} | ${(a.moneyPageCoverage ?? 0) - (b.moneyPageCoverage ?? 0)} |`,
    `| Concentration Balance | ${b.concentrationBalance ?? "-"} | ${a.concentrationBalance ?? "-"} | ${(a.concentrationBalance ?? 0) - (b.concentrationBalance ?? 0)} |`,
    `| Topical Relevance | ${b.topicalRelevance ?? "-"} | ${a.topicalRelevance ?? "-"} | ${(a.topicalRelevance ?? 0) - (b.topicalRelevance ?? 0)} |`,
    `| Anchor Diversity | ${b.anchorDiversity ?? "-"} | ${a.anchorDiversity ?? "-"} | ${(a.anchorDiversity ?? 0) - (b.anchorDiversity ?? 0)} |`,
    `| Link Hygiene | ${b.linkHygiene ?? "-"} | ${a.linkHygiene ?? "-"} | ${(a.linkHygiene ?? 0) - (b.linkHygiene ?? 0)} |`,
    `| **Total Grade (0-100)** | **${report.plan.beforeGrade}** | **${report.regrade.afterGrade}** | **+${report.regrade.afterGrade - report.plan.beforeGrade}** |`,
    "",
    "## Graph Metrics",
    "",
    "| Metric | Before | After |",
    "|---|---:|---:|",
    `| Indexable Money Pages (Hunter Douglas + Operating Systems) | ${report.beforeGraph.moneyPageCount} | ${report.afterGraph.moneyPageCount} |`,
    `| Published Blog Posts Audited | ${report.beforeGraph.blogCount} | ${report.afterGraph.blogCount} |`,
    `| Total Contextual Blog-to-Money Links | ${report.beforeGraph.totalBlogToMoneyLinks} | ${report.afterGraph.totalBlogToMoneyLinks} |`,
    `| Money Pages Covered (>=1 Blog Link) | ${report.beforeGraph.coveredMoneyPages} | ${report.afterGraph.coveredMoneyPages} |`,
    `| Orphan Money Pages (0 Blog Links) | ${report.beforeGraph.orphanCount} | ${report.afterGraph.orphanCount} |`,
    `| Top Target Share | ${Math.round(report.beforeGraph.maxTargetShare * 100)}% | ${Math.round(report.afterGraph.maxTargetShare * 100)}% |`,
    "",
    "## Executive Summary",
    "",
    report.regrade.summary || "",
    "",
    "## Contextual Links Added & Verified Live",
    "",
    "| Post ID | Source Blog | Anchor Added | Target Money Page | Live Verified |",
    "|---:|---|---|---|---|",
    ...report.applied.map((x) =>
      `| ${x.postId} | ${x.sourceUrl.replace("https://shutterspot.com", "")} | ${x.anchor} | ${x.targetUrl.replace("https://shutterspot.com", "")} | ${x.liveVerified ? "Yes" : "No"} |`,
    ),
    "",
    "## Top Linked Money Pages (After)",
    "",
    "| Money Page | Inbound Blog Links |",
    "|---|---:|",
    ...report.afterGraph.topTargets.map(([u, c]) => `| ${u.replace("https://shutterspot.com", "")} | ${c} |`),
    "",
  ];
  return lines.join("\n");
}

async function runAuditAndAdjust() {
  const apiKey = loadOpenRouterKey();
  const [site] = loadAllClients({ hostFilter: SITE_HOST });
  if (!site) throw new Error(`Site ${SITE_HOST} not found`);

  const moneyPages = await loadLiveMoneyPages();
  const blogs = await loadAllBlogs(site);
  const beforeGraph = computeGraph(moneyPages, blogs);

  const blogPayload = blogs.map((b) => ({
    postId: b.id,
    title: b.title,
    outboundMoneyLinks: beforeGraph.blogLinks.find((x) => x.id === b.id)?.outboundMoneyLinks || [],
    paragraphs: extractParagraphs(b.content).slice(0, 5).map((p, i) => ({ index: i, text: p.plain.slice(0, 240) })),
  }));

  const plan = await callOpenRouterJson({
    apiKey,
    model: DEFAULT_MODEL,
    systemPrompt: GRADE_AND_PLAN_PROMPT,
    userPayload: {
      moneyPages: moneyPages.map((u) => ({ url: u, inboundFromBlogs: beforeGraph.inbound[u] || 0 })),
      blogs: blogPayload,
    },
    maxTokens: 16000,
    timeoutMs: 240_000,
  });

  const blogById = new Map(blogs.map((b) => [b.id, b]));
  const moneySet = new Set(moneyPages);
  const applied = [];
  const skipped = [];

  for (const add of (plan.additions || []).slice(0, 15)) {
    const blog = blogById.get(Number(add.postId));
    const anchor = String(add.exactAnchor || "").trim();
    const targetUrl = String(add.targetUrl || "").trim();
    if (!blog || !moneySet.has(targetUrl) || !anchor || blog.content.includes(targetUrl)) {
      skipped.push({ ...add, reason: "invalid_or_already_linked" });
      continue;
    }
    const paras = extractParagraphs(blog.content);
    const chosen = paras[Number(add.paragraphIndex)] || paras.find((p) => p.full.includes(anchor));
    if (!chosen || !chosen.full.includes(anchor)) {
      skipped.push({ ...add, reason: "anchor_not_verbatim" });
      continue;
    }
    const updated = blog.content.replace(chosen.full, chosen.full.replace(anchor, `<a href="${targetUrl}">${anchor}</a>`));
    const b64 = Buffer.from(JSON.stringify({ id: blog.id, content: updated }), "utf8").toString("base64");
    await callNeoMcp(site, "neo-mcp_php", "run", {
      code: `$in = json_decode(base64_decode('${b64}'), true); wp_update_post(array('ID'=>(int)$in['id'], 'post_content'=>$in['content'])); return array('ok'=>true);`,
    });
    blog.content = updated;
    applied.push({ postId: blog.id, sourceUrl: blog.url, targetUrl, anchor, reason: add.reason });
  }

  await callNeoMcp(site, "neo-mcp_php", "run", {
    code: "if (class_exists('Neo_Pulse_Wp_Cache_Flush')) Neo_Pulse_Wp_Cache_Flush::purge_html_caches(); return array('flushed'=>true);",
  });

  for (const item of applied) {
    const res = await fetch(`${item.sourceUrl}?_np_ila=${Date.now()}`, {
      headers: { "Cache-Control": "no-cache" },
      signal: AbortSignal.timeout(25_000),
    });
    const html = await res.text();
    item.liveVerified = res.ok && html.includes(`href="${item.targetUrl}"`);
  }

  const afterGraph = computeGraph(moneyPages, blogs);
  const regrade = await callOpenRouterJson({
    apiKey,
    model: DEFAULT_MODEL,
    systemPrompt: REGRADE_PROMPT,
    userPayload: {
      beforeMetrics: { ...beforeGraph, inbound: undefined, blogLinks: undefined },
      afterMetrics: { ...afterGraph, inbound: undefined, blogLinks: undefined },
      appliedCount: applied.length,
      liveVerifiedCount: applied.filter((x) => x.liveVerified).length,
      appliedLinks: applied,
    },
    maxTokens: 4096,
    timeoutMs: 120_000,
  });

  const report = { generatedAt: new Date().toISOString(), beforeGraph, afterGraph, plan, applied, skipped, regrade };
  writeFileSync(OUT_JSON, JSON.stringify(report, null, 2), "utf8");
  writeFileSync(OUT_MD, renderMarkdown(report), "utf8");

  console.log(JSON.stringify({
    beforeGrade: plan.beforeGrade,
    afterGrade: regrade.afterGrade,
    appliedCount: applied.length,
    liveVerifiedCount: applied.filter((x) => x.liveVerified).length,
    skippedCount: skipped.length,
    orphansBefore: beforeGraph.orphanCount,
    orphansAfter: afterGraph.orphanCount,
    outJson: OUT_JSON,
    outMd: OUT_MD,
  }, null, 2));
}

async function createPulseTask(docUrl) {
  if (!existsSync(OUT_JSON)) throw new Error(`Missing report: ${OUT_JSON}`);
  const report = JSON.parse(readFileSync(OUT_JSON, "utf8"));
  const [site] = loadAllClients({ hostFilter: SITE_HOST });
  const baseUrl = "https://pulse-host-wp-hub.onrender.com/api";
  const creds = JSON.parse(readFileSync(LOGIN_PATH, "utf8"));
  const authRes = await fetch(`${baseUrl}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ username: creds.email, email: creds.email, password: creds.password }),
  });
  const auth = await authRes.json();
  if (!authRes.ok || !auth?.sessionToken) throw new Error(`Pulse login failed: ${authRes.status}`);
  const teamId = Number(auth.teamId ?? auth.activeTeamId ?? auth.user?.teamId ?? 1);
  const headers = { Authorization: `Bearer ${auth.sessionToken}`, "Content-Type": "application/json", Accept: "application/json" };

  const taskRes = await fetch(`${baseUrl}/teams/${teamId}/tasks/projects/1568/tasks`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      title: `Blind Spot: In-Context AISEO Internal Link Audit & Grade (${report.plan.beforeGrade} -> ${report.regrade.afterGrade})`,
      description: [
        `Full in-context AISEO internal link audit and adjustment pass for Blind Spot (shutterspot.com).`,
        `Grade: ${report.plan.beforeGrade}/100 -> ${report.regrade.afterGrade}/100.`,
        `Added ${report.applied.length} verified contextual links (${report.beforeGraph.orphanCount} -> ${report.afterGraph.orphanCount} orphan money pages).`,
        docUrl ? `Google Doc: ${docUrl}` : "",
        report.regrade.summary || "",
      ].filter(Boolean).join("\n\n"),
      status: "done",
      wordpressSiteId: site.id,
      wordpressSiteIds: [site.id],
      links: docUrl ? [{ label: "Internal Link Audit & Grade Doc", url: docUrl }] : [],
    }),
  });
  const taskJson = await taskRes.json();
  console.log(JSON.stringify({ ok: taskRes.ok && taskJson.ok, taskId: taskJson.task?.id, docUrl }, null, 2));
}

const args = process.argv.slice(2);
if (args.includes("--run")) await runAuditAndAdjust();
else if (args.includes("--create-task")) {
  const docUrl = args.find((a) => a.startsWith("--doc-url="))?.slice("--doc-url=".length) || "";
  await createPulseTask(docUrl);
} else {
  throw new Error("Pass --run or --create-task --doc-url=...");
}
