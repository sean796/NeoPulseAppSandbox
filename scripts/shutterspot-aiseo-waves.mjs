#!/usr/bin/env node
/**
 * Execute Blind Spot (shutterspot.com) AISEO Waves 1, 2, and 3 via Neo MCP + OpenRouter
 * and create the tracked Pulse Task.
 *
 * Usage:
 *   node scripts/shutterspot-aiseo-waves.mjs --wave=1
 *   node scripts/shutterspot-aiseo-waves.mjs --wave=2
 *   node scripts/shutterspot-aiseo-waves.mjs --wave=3
 *   node scripts/shutterspot-aiseo-waves.mjs --create-task --doc-url="https://docs.google.com/..."
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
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
const AUDIT_PATH = join(ROOT, "test-output", `shutterspot-aiseo-audit-${TODAY}.json`);
const BACKUP_DIR = join(ROOT, "test-output", "shutterspot-aiseo-waves");

const WAVE2_SYSTEM_PROMPT = `You are a Senior AISEO / GEO editor upgrading a live blog post for **Blind Spot** (https://shutterspot.com/, Rocklin, CA — Hunter Douglas & custom window treatment dealer).

STRICT BRAND RULE: Always use **Blind Spot** as the business name. NEVER use "Shutter Spot", "ShutterSpot", or "shutter spot" as the business name.

Upgrade the post HTML so it excels in Google Search, Google AI Overviews, ChatGPT Search, and Perplexity:
1. Add a concise, extractable 2-3 sentence <p id="answer">...</p> right at the top answering the core user intent directly.
2. Add a clean HTML comparison/summary <table> (with <thead> and <tbody>) if none exists.
3. Preserve ALL existing valid internal links, images, and core sections.
4. NEVER invent prices, dollar figures, warranties, percentages, or fake customer quotes.
5. Also extract 3-5 grounded FAQ pairs (question + concise answer) directly from the upgraded content for FAQPage schema.

Return valid JSON only:
{
  "updatedHtml": "complete upgraded HTML string",
  "faqs": [{ "question": "string?", "answer": "string" }]
}`;

const WAVE3_SYSTEM_PROMPT = `You are a Senior SEO editor inserting ONE natural contextual internal link into a blog post for Blind Spot (Rocklin, CA).
Given numbered unlinked <p> paragraphs and a target URL, pick the best paragraph and a VERBATIM 2-6 word phrase already inside that paragraph.
Return valid JSON only:
{"paragraphIndex": number, "exactAnchor": "verbatim 2-6 word phrase"}`;

function loadAudit() {
  if (!existsSync(AUDIT_PATH)) throw new Error(`Missing audit file: ${AUDIT_PATH}`);
  return JSON.parse(readFileSync(AUDIT_PATH, "utf8"));
}

async function flushCache(site) {
  await callNeoMcp(site, "neo-mcp_php", "run", {
    code: "if (class_exists('Neo_Pulse_Wp_Cache_Flush')) Neo_Pulse_Wp_Cache_Flush::purge_html_caches(); return array('flushed'=>true);",
  });
}

function decodeHtml(s) {
  return String(s || "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&#8217;/g, "'")
    .replace(/&#8211;/g, "–")
    .trim();
}

async function liveMeta(url) {
  const res = await fetch(`${url}${url.includes("?") ? "&" : "?"}_np_w1=${Date.now()}`, {
    headers: { "Cache-Control": "no-cache" },
    signal: AbortSignal.timeout(25_000),
  });
  const html = await res.text();
  const title = decodeHtml((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1]);
  const desc = decodeHtml(
    (html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i) ||
      html.match(/<meta[^>]+content=["']([^"']*)["'][^>]+name=["']description["']/i) || [])[1],
  );
  return { ok: res.ok, title, desc };
}

async function runWave1(site, auditData) {
  const w1 = auditData.audit?.wave1 || {};
  const log = { wave: 1, homepageUpdated: false, homepageLiveVerified: false, metaUpdates: [] };

  if (w1.homepageDescription) {
    try {
      await callNeoMcp(site, "neo-pulse_write", "update-settings", {
        titles: { homepage_description: w1.homepageDescription },
      });
      const homeB64 = Buffer.from(JSON.stringify({ description: w1.homepageDescription }), "utf8").toString("base64");
      await callNeoMcp(site, "neo-mcp_php", "run", {
        code: `$in = json_decode(base64_decode('${homeB64}'), true); $pid = (int) get_option('page_on_front'); if (!$pid) return array('ok' => false, 'error' => 'no front page'); update_post_meta($pid, 'rank_math_description', sanitize_text_field($in['description'])); return array('ok' => true, 'postId' => $pid);`,
      });
      log.homepageUpdated = true;
    } catch (err) {
      log.homepageError = err instanceof Error ? err.message : String(err);
    }
  }

  for (const m of (w1.metaRefreshes || []).slice(0, 8)) {
    const b64 = Buffer.from(JSON.stringify(m), "utf8").toString("base64");
    const code = `
$in = json_decode(base64_decode('${b64}'), true);
$pid = (int)$in['postId'];
if (!$pid || !get_post($pid)) return array('ok' => false, 'error' => 'post not found');
update_post_meta($pid, 'rank_math_title', sanitize_text_field($in['newTitle']));
update_post_meta($pid, 'rank_math_description', sanitize_text_field($in['newDescription']));
return array('ok' => true, 'postId' => $pid);
`;
    try {
      const r = await callNeoMcp(site, "neo-mcp_php", "run", { code });
      log.metaUpdates.push({ postId: m.postId, url: m.url, newTitle: m.newTitle, ok: Boolean(r?.return?.ok ?? r?.ok) });
    } catch (err) {
      log.metaUpdates.push({ postId: m.postId, url: m.url, ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  }

  await flushCache(site);

  if (log.homepageUpdated && w1.homepageDescription) {
    try {
      const home = await liveMeta(site.siteUrl + "/");
      log.homepageLiveVerified = home.ok && home.desc === w1.homepageDescription;
    } catch (err) {
      log.homepageVerifyError = err instanceof Error ? err.message : String(err);
    }
  }

  const planned = new Map((w1.metaRefreshes || []).map((m) => [m.postId, m]));
  for (const item of log.metaUpdates) {
    if (!item.ok || !item.url) continue;
    try {
      const live = await liveMeta(item.url);
      const plan = planned.get(item.postId);
      item.liveTitle = live.title;
      // The site has capitalize_titles on, so WordPress title-cases words in the rendered <title>.
      item.liveVerified = live.ok && live.title.toLowerCase() === plan.newTitle.toLowerCase() && live.desc === plan.newDescription;
    } catch {
      item.liveVerified = false;
    }
  }

  return log;
}

async function runWave2(site, auditData, apiKey) {
  mkdirSync(BACKUP_DIR, { recursive: true });
  const w2 = auditData.audit?.wave2 || {};
  const log = { wave: 2, upgrades: [] };

  for (const item of (w2.postUpgrades || []).slice(0, 5)) {
    try {
      const fetched = await callNeoMcp(site, "neo-mcp_php", "run", {
        code: `$p = get_post(${Number(item.postId)}); if (!$p) return array('ok'=>false); return array('ok'=>true, 'id'=>$p->ID, 'title'=>$p->post_title, 'url'=>get_permalink($p), 'content'=>$p->post_content);`,
      });
      const post = fetched?.return ?? fetched;
      if (!post?.ok || !post.content) {
        log.upgrades.push({ postId: item.postId, ok: false, error: "post not found or empty" });
        continue;
      }
      writeFileSync(join(BACKUP_DIR, `post-${post.id}-before.html`), post.content, "utf8");

      const res = await callOpenRouterJson({
        apiKey,
        model: DEFAULT_MODEL,
        systemPrompt: WAVE2_SYSTEM_PROMPT,
        userPayload: { postId: post.id, title: post.title, url: post.url, focus: item.focus, html: post.content },
        maxTokens: 16000,
        timeoutMs: 240_000,
      });

      if (!res?.updatedHtml || res.updatedHtml.length < 200) {
        log.upgrades.push({ postId: post.id, ok: false, error: "empty updatedHtml" });
        continue;
      }

      const b64 = Buffer.from(JSON.stringify({ id: post.id, content: res.updatedHtml }), "utf8").toString("base64");
      await callNeoMcp(site, "neo-mcp_php", "run", {
        code: `$in = json_decode(base64_decode('${b64}'), true); wp_update_post(array('ID'=>(int)$in['id'], 'post_content'=>$in['content'])); return array('ok'=>true);`,
      });

      const validFaqs = Array.isArray(res.faqs)
        ? res.faqs.filter((f) => f?.question && f?.answer).slice(0, 5)
        : [];
      if (validFaqs.length > 0) {
        await callNeoMcp(site, "neo-pulse_write", "set-page-faqs", { post_id: post.id, faqs: validFaqs });
      }

      await flushCache(site);
      const live = await fetch(`${post.url}?_np_w2=${Date.now()}`, { signal: AbortSignal.timeout(20_000) });
      const liveHtml = await live.text();
      log.upgrades.push({
        postId: post.id,
        url: post.url,
        ok: live.ok,
        hasAnswerBlock: liveHtml.includes('id="answer"') || liveHtml.includes("id='answer'"),
        faqCount: validFaqs.length,
      });
    } catch (err) {
      log.upgrades.push({ postId: item.postId, ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  }
  return log;
}

async function runWave3(site, auditData, apiKey) {
  const w3 = auditData.audit?.wave3 || {};
  const log = { wave: 3, links: [] };

  for (const item of (w3.internalLinks || []).slice(0, 5)) {
    try {
      const fetched = await callNeoMcp(site, "neo-mcp_php", "run", {
        code: `$p = get_post(${Number(item.sourcePostId)}); if (!$p) return array('ok'=>false); return array('ok'=>true, 'id'=>$p->ID, 'url'=>get_permalink($p), 'content'=>$p->post_content);`,
      });
      const post = fetched?.return ?? fetched;
      if (!post?.ok || !post.content || post.content.includes(item.targetUrl)) {
        log.links.push({ sourcePostId: item.sourcePostId, targetUrl: item.targetUrl, ok: true, skipped: "already_linked_or_missing" });
        continue;
      }

      const paras = [];
      const re = /<p\b[^>]*>([\s\S]*?)<\/p>/gi;
      let m;
      while ((m = re.exec(post.content)) !== null) {
        if (/<a\b/i.test(m[1])) continue;
        const plain = m[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
        if (plain.length >= 45) paras.push({ full: m[0], plain });
      }
      if (paras.length === 0) {
        log.links.push({ sourcePostId: post.id, targetUrl: item.targetUrl, ok: false, error: "no_unlinked_paragraph" });
        continue;
      }

      const pick = await callOpenRouterJson({
        apiKey,
        model: DEFAULT_MODEL,
        systemPrompt: WAVE3_SYSTEM_PROMPT,
        userPayload: {
          targetUrl: item.targetUrl,
          reason: item.reason,
          paragraphs: paras.slice(0, 12).map((p, i) => ({ index: i, text: p.plain })),
        },
        maxTokens: 2048,
      });
      const chosen = paras[Number(pick?.paragraphIndex)];
      const anchor = String(pick?.exactAnchor || "").trim();
      if (!chosen || !anchor || !chosen.full.includes(anchor)) {
        log.links.push({ sourcePostId: post.id, targetUrl: item.targetUrl, ok: false, error: "anchor_not_verbatim" });
        continue;
      }

      const linkedPara = chosen.full.replace(anchor, `<a href="${item.targetUrl}">${anchor}</a>`);
      const updated = post.content.replace(chosen.full, linkedPara);
      const b64 = Buffer.from(JSON.stringify({ id: post.id, content: updated }), "utf8").toString("base64");
      await callNeoMcp(site, "neo-mcp_php", "run", {
        code: `$in = json_decode(base64_decode('${b64}'), true); wp_update_post(array('ID'=>(int)$in['id'], 'post_content'=>$in['content'])); return array('ok'=>true);`,
      });
      await flushCache(site);
      const live = await fetch(`${post.url}?_np_w3=${Date.now()}`, { signal: AbortSignal.timeout(20_000) });
      const liveHtml = await live.text();
      log.links.push({
        sourcePostId: post.id,
        sourceUrl: post.url,
        targetUrl: item.targetUrl,
        anchor,
        ok: live.ok,
        liveVerified: live.ok && liveHtml.includes(item.targetUrl),
      });
    } catch (err) {
      log.links.push({ sourcePostId: item.sourcePostId, targetUrl: item.targetUrl, ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  }
  return log;
}

const WAVE4_SYSTEM_PROMPT = `You are a Senior SEO editor adding ONE natural contextual internal link to a blog post for Blind Spot (Rocklin, CA).
You receive the post title, numbered unlinked <p> paragraphs, and candidate Hunter Douglas or operating-system pages (url and title).
Pick the single candidate that best matches the post's topic and the paragraph where a reader would naturally want it.
Pick a VERBATIM 2-6 word phrase that already appears inside that paragraph. Do not rewrite text. Use only a url from the candidate list.
Return valid JSON only:
{"paragraphIndex": number, "exactAnchor": "verbatim 2-6 word phrase", "targetUrl": "url from candidates"}`;

// Only URLs the live sitemaps list (indexable, 200). Neo permalinks are not usable here:
// get_permalink() returns ?post_type=...&p=ID for operating-system posts, and many pretty
// operating-system URLs redirect (301) instead of resolving.
async function loadLinkCandidates() {
  const index = await (await fetch(`https://${SITE_HOST}/sitemap_index.xml`, { signal: AbortSignal.timeout(30_000) })).text();
  const urls = new Set();
  for (const sub of [...index.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])) {
    const xml = await (await fetch(sub, { signal: AbortSignal.timeout(30_000) })).text();
    for (const m of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) urls.add(m[1]);
  }
  return [...urls]
    .filter((u) => /^https:\/\/shutterspot\.com\/(hunter-douglas|operating-systems)\/.+/.test(u))
    .map((url) => ({ url, title: url.replace(/^https:\/\/shutterspot\.com\//, "").replace(/\/$/, "") }));
}

async function runWave4(site, auditData, apiKey, onlyIds) {
  const candidates = await loadLinkCandidates();
  const posts = (auditData.inventory?.items || []).filter((i) => i.type === "post" && (!onlyIds || onlyIds.has(i.id)));
  const log = { wave: 4, candidateCount: candidates.length, links: [] };

  for (const item of posts) {
    try {
      const fetched = await callNeoMcp(site, "neo-mcp_php", "run", {
        code: `$p = get_post(${Number(item.id)}); if (!$p) return array('ok'=>false); return array('ok'=>true, 'id'=>$p->ID, 'title'=>$p->post_title, 'url'=>get_permalink($p), 'content'=>$p->post_content);`,
      });
      const post = fetched?.return ?? fetched;
      if (!post?.ok || !post.content) {
        log.links.push({ postId: item.id, ok: false, error: "post not found or empty" });
        continue;
      }

      const open = candidates.filter((c) => !post.content.includes(c.url));
      const paras = [];
      const re = /<p\b[^>]*>([\s\S]*?)<\/p>/gi;
      let m;
      while ((m = re.exec(post.content)) !== null) {
        if (/<a\b/i.test(m[1])) continue;
        const plain = m[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
        if (plain.length >= 45) paras.push({ full: m[0], plain });
      }
      const shown = paras.slice(0, 20);
      if (shown.length === 0) {
        log.links.push({ postId: post.id, ok: false, error: "no_unlinked_paragraph" });
        continue;
      }

      const pick = await callOpenRouterJson({
        apiKey,
        model: DEFAULT_MODEL,
        systemPrompt: WAVE4_SYSTEM_PROMPT,
        userPayload: {
          postTitle: post.title,
          paragraphs: shown.map((p, i) => ({ index: i, text: p.plain })),
          candidates: open.map((c) => ({ url: c.url, title: c.title })),
        },
        maxTokens: 8192,
      });
      const chosen = shown[Number(pick?.paragraphIndex)];
      const anchor = String(pick?.exactAnchor || "").trim();
      const target = open.find((c) => c.url === pick?.targetUrl);
      if (!chosen || !anchor || !target || !chosen.full.includes(anchor)) {
        log.links.push({ postId: post.id, ok: false, error: "pick_invalid", pick });
        continue;
      }

      const updated = post.content.replace(chosen.full, chosen.full.replace(anchor, `<a href="${target.url}">${anchor}</a>`));
      const b64 = Buffer.from(JSON.stringify({ id: post.id, content: updated }), "utf8").toString("base64");
      await callNeoMcp(site, "neo-mcp_php", "run", {
        code: `$in = json_decode(base64_decode('${b64}'), true); wp_update_post(array('ID'=>(int)$in['id'], 'post_content'=>$in['content'])); return array('ok'=>true);`,
      });
      log.links.push({ postId: post.id, sourceUrl: post.url, targetUrl: target.url, anchor, ok: true });
    } catch (err) {
      log.links.push({ postId: item.id, ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  }

  await flushCache(site);
  for (const link of log.links.filter((l) => l.ok)) {
    const live = await fetch(`${link.sourceUrl}?_np_w4=${Date.now()}`, {
      headers: { "Cache-Control": "no-cache" },
      signal: AbortSignal.timeout(25_000),
    });
    const html = await live.text();
    link.liveVerified = live.ok && html.includes(`href="${link.targetUrl}"`) && html.includes(link.anchor);
  }
  return log;
}

async function createPulseTask({ siteId, docUrl, auditData }) {
  const baseUrl = "https://pulse-host-wp-hub.onrender.com/api";
  const creds = JSON.parse(readFileSync(LOGIN_PATH, "utf8"));
  const authRes = await fetch(`${baseUrl}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ username: creds.email, email: creds.email, password: creds.password }),
  });
  const auth = await authRes.json();
  if (!authRes.ok || !auth?.sessionToken) {
    throw new Error(`Pulse login failed (${authRes.status}): ${JSON.stringify(auth)}`);
  }
  const token = auth.sessionToken;
  const teamId = Number(auth.teamId ?? auth.activeTeamId ?? auth.user?.teamId ?? 1);
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" };

  const projRes = await fetch(`${baseUrl}/teams/${teamId}/tasks/projects`, { headers });
  const projects = (await projRes.json())?.projects || [];
  const project = projects.find((p) => /seo|technical|blind spot|general|neo/i.test(String(p.title || ""))) || projects[0];
  if (!project?.id) throw new Error("No Pulse task project found");

  const taskRes = await fetch(`${baseUrl}/teams/${teamId}/tasks/projects/${project.id}/tasks`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      title: `Blind Spot: Senior AISEO Audit & Wave 1-3 Implementation (${TODAY})`,
      description: [
        `Senior AISEO / GEO Audit for Blind Spot (shutterspot.com).`,
        docUrl ? `Google Doc: ${docUrl}` : "",
        `Summary: ${auditData.audit?.executiveSummary || ""}`,
      ].filter(Boolean).join("\n\n"),
      status: "done",
      wordpressSiteId: siteId,
      wordpressSiteIds: [siteId],
    }),
  });
  const taskJson = await taskRes.json();
  const taskId = taskJson?.task?.id;
  if (!taskId) throw new Error(`Failed to create Pulse task: ${JSON.stringify(taskJson)}`);

  for (const label of [
    "Wave 1: Technical SEO, Homepage Meta Description & CTR Meta Refresh",
    "Wave 2: Answer-First Extractability (<p id='answer'>), Tables & FAQPage Schema",
    "Wave 3: Topical Authority Internal Linking & Live Verification",
  ]) {
    await fetch(`${baseUrl}/teams/${teamId}/tasks/tasks/${taskId}/subtasks`, {
      method: "POST",
      headers,
      body: JSON.stringify({ title: label, status: "done" }),
    });
  }
  return { teamId, projectId: project.id, taskId };
}

async function main() {
  const args = process.argv.slice(2);
  const waveArg = args.find((a) => a.startsWith("--wave="))?.split("=")[1];
  const createTaskFlag = args.includes("--create-task");
  const docUrl = args.find((a) => a.startsWith("--doc-url="))?.slice("--doc-url=".length) || "";

  const apiKey = loadOpenRouterKey();
  const [site] = loadAllClients({ hostFilter: SITE_HOST });
  if (!site) throw new Error(`Site ${SITE_HOST} not found`);
  const auditData = loadAudit();

  if (waveArg === "1") console.log(JSON.stringify(await runWave1(site, auditData), null, 2));
  else if (waveArg === "2") console.log(JSON.stringify(await runWave2(site, auditData, apiKey), null, 2));
  else if (waveArg === "3") console.log(JSON.stringify(await runWave3(site, auditData, apiKey), null, 2));
  else if (waveArg === "4") {
    const onlyArg = args.find((a) => a.startsWith("--post-ids="))?.slice("--post-ids=".length);
    const onlyIds = onlyArg ? new Set(onlyArg.split(",").map(Number)) : null;
    console.log(JSON.stringify(await runWave4(site, auditData, apiKey, onlyIds), null, 2));
  }
  else if (createTaskFlag) console.log(JSON.stringify(await createPulseTask({ siteId: site.id, docUrl, auditData }), null, 2));
  else throw new Error("Pass --wave=1|2|3|4 or --create-task --doc-url=...");
}

main().catch((err) => {
  console.error(err instanceof Error ? err.stack || err.message : err);
  process.exit(1);
});
