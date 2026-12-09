#!/usr/bin/env node
/**
 * Mass one-way internal linking from In the Shade product pages (hunter-douglas)
 * to the Blog archive page (https://intheshadeflorida.com/blog/).
 *
 * Usage:
 *   node scripts/intheshade-product-to-blog-archive-links.mjs --dry-run
 *   node scripts/intheshade-product-to-blog-archive-links.mjs --apply
 *   node scripts/intheshade-product-to-blog-archive-links.mjs --apply --skip-task
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import {
  callNeoMcp,
  callOpenRouterJson,
  DEFAULT_MODEL,
  loadAllClients,
  loadOpenRouterKey,
  ROOT,
} from "./schema-audit/lib-env.mjs";

export const BLOG_ARCHIVE_URL = "https://intheshadeflorida.com/blog/";
const SITE_HOST = "intheshadeflorida.com";
const LOGIN_PATH = join(ROOT, ".cursor-tmp-login.json");

const ANCHOR_SYSTEM_PROMPT = `You are a senior SEO editor adding ONE natural, one-way contextual internal link from an In the Shade (Florida) Hunter Douglas product page to the In the Shade Blog archive page (https://intheshadeflorida.com/blog/).

You will receive numbered plain-text paragraphs already on the product page.
Pick the single best paragraph and a VERBATIM 2-to-6 word phrase already inside that paragraph that naturally fits linking to our window treatment blog/guides hub (for example: "window treatment ideas", "design inspiration", "custom shades", "energy efficiency", "motorized shades", "light control").

STRICT RULES:
1. "exactAnchor" MUST be a verbatim, case-exact substring of the chosen paragraph text.
2. "exactAnchor" must be 2 to 6 words, natural editorial text, no leading/trailing punctuation.
3. Never invent new text. Never pick a phone number or address.
4. Return valid JSON only:
{"paragraphIndex": number, "exactAnchor": "verbatim 2-6 word phrase", "rationale": "one short sentence"}`;

export function hasBlogArchiveLink(html) {
  return /<a\b[^>]*href=["'](?:https?:\/\/(?:www\.)?intheshadeflorida\.com)?\/blog\/?(?:[?#][^"']*)?["']/i.test(
    String(html || ""),
  );
}

export function extractUnlinkedParagraphs(html) {
  const out = [];
  const re = /<p\b[^>]*>([\s\S]*?)<\/p>/gi;
  let m;
  while ((m = re.exec(String(html || ""))) !== null) {
    const inner = m[1];
    if (/<a\b/i.test(inner)) continue;
    const plain = inner
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/gi, " ")
      .replace(/&amp;/g, "&")
      .replace(/\s+/g, " ")
      .trim();
    if (plain.length >= 45) {
      out.push({ fullMatch: m[0], inner, plain, index: m.index });
    }
  }
  return out;
}

export function wrapExactAnchorInHtml(html, paragraphMatch, exactAnchor, targetUrl = BLOG_ARCHIVE_URL) {
  const anchor = String(exactAnchor || "").trim();
  const words = anchor.split(/\s+/).filter(Boolean);
  if (words.length < 2 || words.length > 6) return null;
  if (/<|>|"|'/.test(anchor)) return null;
  if (/<a\b/i.test(paragraphMatch.inner)) return null;
  const pos = paragraphMatch.fullMatch.indexOf(anchor);
  if (pos === -1) return null;
  const linkedPara =
    paragraphMatch.fullMatch.slice(0, pos) +
    `<a href="${targetUrl}">${anchor}</a>` +
    paragraphMatch.fullMatch.slice(pos + anchor.length);
  const fullPos = html.indexOf(paragraphMatch.fullMatch);
  if (fullPos === -1) return null;
  return html.slice(0, fullPos) + linkedPara + html.slice(fullPos + paragraphMatch.fullMatch.length);
}

async function fetchProductPages(site) {
  const code = `
$posts = get_posts(array(
  'post_type' => 'hunter-douglas',
  'post_status' => 'publish',
  'posts_per_page' => -1,
  'orderby' => 'ID',
  'order' => 'ASC',
));
$out = array();
foreach ($posts as $p) {
  $is_el = get_post_meta($p->ID, '_elementor_edit_mode', true) === 'builder';
  $widgets = array();
  if ($is_el) {
    $raw = get_post_meta($p->ID, '_elementor_data', true);
    $tree = is_string($raw) ? json_decode($raw, true) : (is_array($raw) ? $raw : array());
    $walk = function($nodes) use (&$walk, &$widgets) {
      if (!is_array($nodes)) return;
      foreach ($nodes as $n) {
        if (!is_array($n)) continue;
        if (($n['widgetType'] ?? '') === 'text-editor' && !empty($n['settings']['editor'])) {
          $widgets[] = array('id' => (string)($n['id'] ?? ''), 'html' => (string)$n['settings']['editor']);
        }
        if (!empty($n['elements'])) $walk($n['elements']);
      }
    };
    $walk($tree);
  }
  $extra_text = (string)get_post_meta($p->ID, 'extra_text', true);
  $seo_extra_text = (string)get_post_meta($p->ID, 'seo_extra_text', true);
  $out[] = array(
    'id' => (int)$p->ID,
    'title' => html_entity_decode(get_the_title($p), ENT_QUOTES, 'UTF-8'),
    'url' => (string)get_permalink($p),
    'is_elementor' => $is_el,
    'post_content' => (string)$p->post_content,
    'extra_text' => $extra_text,
    'seo_extra_text' => $seo_extra_text,
    'widgets' => $widgets,
  );
}
return $out;
`;
  const res = await callNeoMcp(site, "neo-mcp_php", "run", { code }, 60_000);
  return Array.isArray(res?.return) ? res.return : Array.isArray(res) ? res : [];
}

async function updateProductMetaHtml(site, postId, metaKey, newHtml, syncSeoExtraText = false) {
  const b64 = Buffer.from(
    JSON.stringify({ post_id: postId, meta_key: metaKey, html: newHtml, sync_seo_extra_text: syncSeoExtraText }),
    "utf8",
  ).toString("base64");
  const code = `
$in = json_decode(base64_decode('${b64}'), true);
update_post_meta((int)$in['post_id'], $in['meta_key'], $in['html']);
if (!empty($in['sync_seo_extra_text'])) {
  update_post_meta((int)$in['post_id'], 'seo_extra_text', $in['html']);
}
if (class_exists('Neo_Pulse_Wp_Cache_Flush')) Neo_Pulse_Wp_Cache_Flush::purge_html_caches();
return array('ok' => true, 'post_id' => (int)$in['post_id'], 'meta_key' => $in['meta_key']);
`;
  return callNeoMcp(site, "neo-mcp_php", "run", { code });
}

async function updateWpPostContent(site, postId, newContent) {
  const b64 = Buffer.from(JSON.stringify({ post_id: postId, post_content: newContent }), "utf8").toString("base64");
  const code = `
$in = json_decode(base64_decode('${b64}'), true);
$r = wp_update_post(array('ID' => (int)$in['post_id'], 'post_content' => $in['post_content']), true);
if (is_wp_error($r)) return array('ok' => false, 'error' => $r->get_error_message());
if (class_exists('Neo_Pulse_Wp_Cache_Flush')) Neo_Pulse_Wp_Cache_Flush::purge_html_caches();
return array('ok' => true, 'post_id' => (int)$r);
`;
  return callNeoMcp(site, "neo-mcp_php", "run", { code });
}

async function createPulseTask({ siteId, csvPath, summary }) {
  const candidates = [
    process.env.PULSE_API_URL?.trim(),
    "http://127.0.0.1:8080/api",
    "https://pulse-host-wp-hub.onrender.com/api",
  ].filter(Boolean);
  let baseUrl = "";
  for (const base of candidates) {
    try {
      const r = await fetch(`${base}/auth/session`, { signal: AbortSignal.timeout(5000) });
      if (r.status < 500 && r.status !== 404) { baseUrl = base; break; }
    } catch {}
  }
  if (!baseUrl) throw new Error("No reachable Pulse API found");
  const creds = JSON.parse(readFileSync(LOGIN_PATH, "utf8"));
  const authRes = await fetch(`${baseUrl}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ username: creds.email, email: creds.email, password: creds.password }),
  });
  const auth = await authRes.json();
  if (!auth?.sessionToken) throw new Error("Pulse login failed");
  const token = auth.sessionToken;
  const teamId = Number(auth.teamId ?? auth.activeTeamId ?? auth.user?.teamId ?? 1);
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" };

  const projRes = await fetch(`${baseUrl}/teams/${teamId}/tasks/projects`, { headers });
  const projData = await projRes.json();
  const projects = Array.isArray(projData?.projects) ? projData.projects : [];
  let project = projects.find((p) => /seo|technical|in the shade|general|neo/i.test(String(p.title || ""))) || projects[0];
  if (!project) {
    const cr = await fetch(`${baseUrl}/teams/${teamId}/tasks/projects`, {
      method: "POST",
      headers,
      body: JSON.stringify({ title: "Technical SEO Audits" }),
    });
    project = (await cr.json())?.project;
  }

  const today = new Date().toISOString().slice(0, 10);
  const taskRes = await fetch(`${baseUrl}/teams/${teamId}/tasks/projects/${project.id}/tasks`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      title: `In the Shade: Mass One-Way Product Pages to Blog Archive Links (${today})`,
      description: [
        `One-way internal linking from In the Shade product pages (hunter-douglas) to ${BLOG_ARCHIVE_URL} to bolster rankings and refresh crawl signals.`,
        `- Total product pages checked: ${summary.total}`,
        `- Already linked to /blog/: ${summary.alreadyLinked}`,
        `- Newly linked & verified live: ${summary.linked}`,
        `- Skipped (no eligible unlinked paragraph): ${summary.skipped}`,
      ].join("\n"),
      status: "done",
      wordpressSiteId: siteId,
      wordpressSiteIds: [siteId],
    }),
  });
  const taskData = await taskRes.json();
  const taskId = taskData?.task?.id;
  if (!taskId) throw new Error(`Failed to create Pulse Task: ${JSON.stringify(taskData)}`);

  if (csvPath && existsSync(csvPath)) {
    const csvText = readFileSync(csvPath, "utf8");
    await fetch(`${baseUrl}/teams/${teamId}/tasks/tasks/${taskId}/files`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        filename: basename(csvPath),
        mimeType: "text/csv",
        contentBase64: Buffer.from(csvText, "utf8").toString("base64"),
      }),
    });
  }
  return { baseUrl, teamId, projectId: project.id, taskId };
}

function csvCell(v) {
  const s = String(v ?? "");
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

async function main() {
  const args = process.argv.slice(2);
  const apply = args.includes("--apply");
  const skipTask = args.includes("--skip-task");
  const apiKey = loadOpenRouterKey();
  const [site] = loadAllClients({ hostFilter: SITE_HOST });
  if (!site) throw new Error(`Site ${SITE_HOST} not found in seed`);

  const blogCheck = await fetch(BLOG_ARCHIVE_URL, { redirect: "follow", signal: AbortSignal.timeout(15_000) });
  if (!blogCheck.ok) throw new Error(`Blog archive ${BLOG_ARCHIVE_URL} returned HTTP ${blogCheck.status}`);

  const pages = await fetchProductPages(site);
  console.log(`In the Shade product pages: ${pages.length} (mode=${apply ? "apply" : "dry-run"})`);

  const rows = [];
  for (const page of pages) {
    const allHtml = [
      page.extra_text || "",
      page.seo_extra_text || "",
      page.post_content || "",
      ...page.widgets.map((w) => w.html || ""),
    ].join("\n");

    if (hasBlogArchiveLink(allHtml)) {
      rows.push({ id: page.id, title: page.title, url: page.url, status: "already_linked", anchor: "", verified: true });
      continue;
    }

    const candidates = [];
    if (page.extra_text) {
      for (const p of extractUnlinkedParagraphs(page.extra_text)) {
        candidates.push({
          source: "meta",
          metaKey: "extra_text",
          syncSeoExtraText: page.seo_extra_text === page.extra_text,
          widgetId: "",
          widgetHtml: page.extra_text,
          para: p,
        });
      }
    } else if (page.seo_extra_text) {
      for (const p of extractUnlinkedParagraphs(page.seo_extra_text)) {
        candidates.push({
          source: "meta",
          metaKey: "seo_extra_text",
          syncSeoExtraText: false,
          widgetId: "",
          widgetHtml: page.seo_extra_text,
          para: p,
        });
      }
    }
    if (candidates.length === 0 && page.is_elementor) {
      for (const w of page.widgets) {
        for (const p of extractUnlinkedParagraphs(w.html)) {
          candidates.push({ source: "elementor", widgetId: w.id, widgetHtml: w.html, para: p });
        }
      }
    }
    if (candidates.length === 0 && page.post_content) {
      for (const p of extractUnlinkedParagraphs(page.post_content)) {
        candidates.push({ source: "post_content", widgetId: "", widgetHtml: page.post_content, para: p });
      }
    }

    if (candidates.length === 0) {
      rows.push({ id: page.id, title: page.title, url: page.url, status: "skipped_no_eligible_paragraph", anchor: "", verified: false });
      continue;
    }

    let pick;
    try {
      pick = await callOpenRouterJson({
        apiKey,
        model: DEFAULT_MODEL,
        systemPrompt: ANCHOR_SYSTEM_PROMPT,
        userPayload: {
          productTitle: page.title,
          productUrl: page.url,
          targetUrl: BLOG_ARCHIVE_URL,
          paragraphs: candidates.slice(0, 12).map((c, idx) => ({ index: idx, text: c.para.plain })),
        },
        maxTokens: 4096,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      rows.push({ id: page.id, title: page.title, url: page.url, status: `skipped_error: ${msg}`, anchor: "", verified: false });
      console.log(`  [ERR] #${page.id} ${page.title}: ${msg}`);
      continue;
    }

    const chosen = candidates[Number(pick?.paragraphIndex)];
    const anchor = String(pick?.exactAnchor || "").trim();
    if (!chosen || !anchor) {
      rows.push({ id: page.id, title: page.title, url: page.url, status: "skipped_invalid_pick", anchor, verified: false });
      continue;
    }

    const updatedHtml = wrapExactAnchorInHtml(chosen.widgetHtml, chosen.para, anchor, BLOG_ARCHIVE_URL);
    if (!updatedHtml) {
      rows.push({ id: page.id, title: page.title, url: page.url, status: "skipped_anchor_not_verbatim", anchor, verified: false });
      continue;
    }

    let verified = false;
    if (apply) {
      if (chosen.source === "meta") {
        await updateProductMetaHtml(site, page.id, chosen.metaKey, updatedHtml, chosen.syncSeoExtraText);
      } else if (chosen.source === "elementor") {
        await callNeoMcp(site, "neo-mcp_elementor", "update-widget", {
          post_id: page.id,
          element_id: chosen.widgetId,
          settings: { editor: updatedHtml },
        });
      } else {
        await updateWpPostContent(site, page.id, updatedHtml);
      }
      const liveRes = await fetch(`${page.url}?_np_link_verify=${Date.now()}`, {
        redirect: "follow",
        headers: { "Cache-Control": "no-cache" },
        signal: AbortSignal.timeout(20_000),
      });
      const liveHtml = await liveRes.text();
      verified = liveRes.ok && hasBlogArchiveLink(liveHtml);
    }

    rows.push({
      id: page.id,
      title: page.title,
      url: page.url,
      status: apply ? (verified ? "linked_verified" : "linked_unverified") : "dry_run_ready",
      anchor,
      rationale: String(pick?.rationale || ""),
      verified,
    });
    console.log(`  [${apply ? (verified ? "OK" : "WARN") : "DRY"}] #${page.id} ${page.title} -> "${anchor}"`);
  }

  const today = new Date().toISOString().slice(0, 10);
  mkdirSync(join(ROOT, "exports"), { recursive: true });
  mkdirSync(join(ROOT, "test-output"), { recursive: true });
  const csvPath = join(ROOT, "exports", `intheshade-product-to-blog-archive-links-${today}.csv`);
  const jsonPath = join(ROOT, "test-output", `intheshade-product-to-blog-archive-links-${today}.json`);

  const csvLines = [
    "post_id,title,url,status,anchor,verified",
    ...rows.map((r) => [r.id, r.title, r.url, r.status, r.anchor, r.verified].map(csvCell).join(",")),
  ];
  writeFileSync(csvPath, csvLines.join("\n"), "utf8");
  writeFileSync(jsonPath, JSON.stringify({ generatedAt: new Date().toISOString(), apply, targetUrl: BLOG_ARCHIVE_URL, rows }, null, 2), "utf8");

  const summary = {
    total: rows.length,
    alreadyLinked: rows.filter((r) => r.status === "already_linked").length,
    linked: rows.filter((r) => r.status === "linked_verified" || r.status === "dry_run_ready").length,
    skipped: rows.filter((r) => r.status.startsWith("skipped_")).length,
    csvPath,
    jsonPath,
  };
  console.log("\nSUMMARY:", JSON.stringify(summary, null, 2));

  if (apply && !skipTask) {
    const taskInfo = await createPulseTask({ siteId: site.id, csvPath, summary });
    console.log("Pulse Task created:", JSON.stringify(taskInfo));
  }
}

const isMain = process.argv[1] && process.argv[1].replace(/\\/g, "/").endsWith("intheshade-product-to-blog-archive-links.mjs");
if (isMain) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.stack || err.message : err);
    process.exit(1);
  });
}
