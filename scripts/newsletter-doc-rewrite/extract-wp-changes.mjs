/**
 * Pull live WordPress before/after snapshots for the Dec 11 newsletter docs.
 * MCP sites use neo-mcp_php. Non-MCP sites use authenticated WP REST.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  ROOT,
  callNeoMcp,
  callOpenRouterJson,
  callWpRest,
  loadAllClients,
  loadOpenRouterKey,
} from "../schema-audit/lib-env.mjs";
import { MCP_HOSTS, NEWSLETTER_DOCS } from "./catalog.mjs";

const OUT_DIR = join(ROOT, "test-output/newsletter-doc-rewrite");
const CUTOFF = "2026-12-04 00:00:00";

function phpExtractCode(targets, sharedAudit) {
  const payload = Buffer.from(JSON.stringify({ targets, sharedAudit, cutoff: CUTOFF }), "utf8").toString("base64");
  return `
$cfg = json_decode(base64_decode('${payload}'), true);
function neo_nl_plain($html) {
  $text = wp_strip_all_tags((string)$html);
  $text = html_entity_decode($text, ENT_QUOTES, 'UTF-8');
  return trim(preg_replace('/\\s+/', ' ', $text));
}
function neo_nl_headings($html) {
  preg_match_all('/<h[1-3][^>]*>(.*?)<\\/h[1-3]>/is', (string)$html, $m);
  return array_values(array_filter(array_map('neo_nl_plain', $m[1])));
}
function neo_nl_faqs($html) {
  $out = array();
  preg_match_all('/<summary[^>]*>(.*?)<\\/summary>/is', (string)$html, $m);
  foreach ($m[1] as $q) { $t = neo_nl_plain($q); if ($t !== '') $out[] = $t; }
  $extra = (string) get_post_meta(0, 'unused', true);
  return $out;
}
function neo_nl_links($html, $host) {
  preg_match_all('/<a[^>]+href=["\\']([^"\\']+)["\\'][^>]*>(.*?)<\\/a>/is', (string)$html, $m, PREG_SET_ORDER);
  $out = array();
  foreach ($m as $row) {
    $href = $row[1];
    $internal = strpos($href, $host) !== false || (isset($href[0]) && $href[0] === '/');
    $external = (bool) preg_match('#^https?://#i', $href);
    if (!$internal && !$external) continue;
    $out[] = array('href' => $href, 'text' => neo_nl_plain($row[2]), 'kind' => $internal ? 'internal' : 'research');
  }
  return $out;
}
function neo_nl_first_para($html) {
  if (preg_match('/<p[^>]*>(.*?)<\\/p>/is', (string)$html, $m)) return neo_nl_plain($m[1]);
  return neo_nl_plain(substr(wp_strip_all_tags((string)$html), 0, 400));
}
function neo_nl_faq_meta($id) {
  $keys = array('seo_faq', 'seo_extra_text', 'description_area', 'description_area_2', 'rank_math_schema_FAQPage');
  $chunks = array();
  foreach ($keys as $k) {
    $v = get_post_meta($id, $k, true);
    if (is_string($v) && $v !== '') $chunks[] = $v;
  }
  $html = implode("\\n", $chunks);
  $qs = neo_nl_faqs($html);
  if (!$qs) {
    preg_match_all('/<h[2-4][^>]*>(.*?)<\\/h[2-4]>/is', $html, $m);
    foreach ($m[1] as $q) {
      $t = neo_nl_plain($q);
      if ($t !== '' && (stripos($t, '?') !== false || stripos($t, 'faq') !== false)) $qs[] = $t;
    }
  }
  return array('html' => $html, 'questions' => $qs);
}
function neo_nl_snap($post) {
  $id = (int) $post->ID;
  $host = wp_parse_url(home_url(), PHP_URL_HOST);
  $faq = neo_nl_faq_meta($id);
  $html = (string) $post->post_content . "\\n" . $faq['html'];
  $link = get_permalink($post);
  if (!$link || $post->post_status !== 'publish') {
    $link = home_url('/?p=' . $id);
    if ($post->post_type !== 'post' && $post->post_type !== 'page') {
      $link = home_url('/?post_type=' . $post->post_type . '&p=' . $id);
    }
  }
  return array(
    'id' => $id,
    'type' => $post->post_type,
    'status' => $post->post_status,
    'title' => html_entity_decode(get_the_title($post), ENT_QUOTES, 'UTF-8'),
    'url' => $link,
    'date' => $post->post_date,
    'modified' => $post->post_modified,
    'googleTitle' => html_entity_decode((string) get_post_meta($id, 'rank_math_title', true), ENT_QUOTES, 'UTF-8'),
    'metaDescription' => html_entity_decode((string) get_post_meta($id, 'rank_math_description', true), ENT_QUOTES, 'UTF-8'),
    'focusKeyword' => html_entity_decode((string) get_post_meta($id, 'rank_math_focus_keyword', true), ENT_QUOTES, 'UTF-8'),
    'headings' => neo_nl_headings($html),
    'opening' => neo_nl_first_para($post->post_content !== '' ? $post->post_content : $html),
    'faqs' => array_values(array_unique(array_merge(neo_nl_faqs($html), $faq['questions']))),
    'links' => neo_nl_links($html, $host),
    'html' => $html,
  );
}
function neo_nl_before($id, $cutoff) {
  $revs = wp_get_post_revisions($id, array('posts_per_page' => 30));
  $picked = null;
  foreach ($revs as $rev) {
    if ($rev->post_modified < $cutoff) { $picked = $rev; break; }
  }
  $current = get_post($id);
  if (!$picked) {
    foreach ($revs as $rev) {
      if (!$current) break;
      if ($rev->post_content !== $current->post_content || $rev->post_title !== $current->post_title) {
        $picked = $rev;
        break;
      }
    }
  }
  if (!$picked && $revs) {
    $vals = array_values($revs);
    $picked = $vals[count($vals) - 1];
  }
  if (!$picked) return null;
  $snap = neo_nl_snap($picked);
  $snap['googleTitle'] = html_entity_decode((string) get_post_meta($id, 'rank_math_title', true), ENT_QUOTES, 'UTF-8');
  $snap['metaDescription'] = html_entity_decode((string) get_post_meta($id, 'rank_math_description', true), ENT_QUOTES, 'UTF-8');
  $snap['focusKeyword'] = html_entity_decode((string) get_post_meta($id, 'rank_math_focus_keyword', true), ENT_QUOTES, 'UTF-8');
  return $snap;
}
$pages = array();
$targets = isset($cfg['targets']) && is_array($cfg['targets']) ? $cfg['targets'] : array();
if (!empty($cfg['sharedAudit'])) {
  $q = new WP_Query(array(
    'post_type' => 'post',
    'post_status' => 'publish',
    'posts_per_page' => 8,
    'orderby' => 'modified',
    'order' => 'DESC',
    'date_query' => array(array('column' => 'post_modified', 'after' => '2026-12-04', 'inclusive' => true)),
  ));
  foreach ($q->posts as $p) {
    $targets[] = array('id' => (int)$p->ID, 'type' => 'post', 'kind' => 'updated');
  }
}
foreach ($targets as $t) {
  $post = null;
  if (!empty($t['id'])) $post = get_post((int)$t['id']);
  if (!$post && !empty($t['slug'])) {
    $found = get_page_by_path($t['slug'], OBJECT, !empty($t['type']) ? $t['type'] : 'any');
    if ($found) $post = $found;
  }
  if (!$post && !empty($t['pathHint'])) {
    $id = url_to_postid(home_url($t['pathHint']));
    if ($id) $post = get_post($id);
  }
  if (!$post) {
    $pages[] = array('ok' => false, 'error' => 'Post not found', 'target' => $t);
    continue;
  }
  $after = neo_nl_snap($post);
  $kind = !empty($t['kind']) ? $t['kind'] : 'updated';
  $before = $kind === 'new' ? null : neo_nl_before($post->ID, $cfg['cutoff']);
  $pages[] = array('ok' => true, 'kind' => $kind, 'before' => $before, 'after' => $after);
}
return array('ok' => true, 'pages' => $pages);
`;
}

function stripHtml(html) {
  return String(html || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#038;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, " ")
    .trim();
}

function headingsFromHtml(html) {
  const out = [];
  const re = /<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/gi;
  let m;
  while ((m = re.exec(html))) {
    const t = stripHtml(m[1]);
    if (t) out.push(t);
  }
  return out;
}

function faqsFromHtml(html) {
  const out = [];
  const re = /<summary[^>]*>([\s\S]*?)<\/summary>/gi;
  let m;
  while ((m = re.exec(html))) {
    const t = stripHtml(m[1]);
    if (t) out.push(t);
  }
  return out;
}

function linksFromHtml(html, host) {
  const out = [];
  const re = /<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html))) {
    const href = m[1];
    const internal = href.includes(host) || href.startsWith("/");
    const external = /^https?:\/\//i.test(href);
    if (!internal && !external) continue;
    out.push({ href, text: stripHtml(m[2]), kind: internal ? "internal" : "research" });
  }
  return out;
}

function firstPara(html) {
  const m = String(html || "").match(/<p[^>]*>([\s\S]*?)<\/p>/i);
  if (m) return stripHtml(m[1]);
  return stripHtml(html).slice(0, 400);
}

async function restGet(site, path) {
  return callWpRest(site, path, { timeoutMs: 45_000 });
}

async function resolveRestPost(site, target) {
  const type = target.type || "post";
  const restBase = type === "post" ? "posts" : type === "page" ? "pages" : type;
  if (target.id) {
    try {
      return await restGet(site, `/wp/v2/${restBase}/${target.id}?context=edit`);
    } catch {
      return await restGet(site, `/wp/v2/${restBase}/${target.id}`);
    }
  }
  if (target.slug) {
    const rows = await restGet(site, `/wp/v2/${restBase}?slug=${encodeURIComponent(target.slug)}&context=edit&status=publish,future,draft`);
    if (Array.isArray(rows) && rows[0]) return rows[0];
  }
  throw new Error(`Could not resolve REST post for ${site.host} ${JSON.stringify(target)}`);
}

async function fillSnapHtml(site, snap) {
  if (String(snap.html || "").trim()) return snap;
  const url = String(snap.url || "").trim();
  if (!url) return snap;
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  const live = await res.text();
  const article = (live.match(/<article[\s\S]*?<\/article>/i) || [])[0] || live;
  snap.html = article;
  snap.headings = headingsFromHtml(article);
  snap.opening = firstPara(article);
  snap.faqs = faqsFromHtml(article);
  snap.links = linksFromHtml(article, site.host);
  return snap;
}

async function restHead(site, url) {
  try {
    const data = await restGet(site, `/rankmath/v1/getHead?url=${encodeURIComponent(url)}`);
    const html = String(data?.head || data || "");
    const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1];
    const desc = (html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i) || [])[1];
    if (title || desc) return { googleTitle: stripHtml(title || ""), metaDescription: desc || "" };
  } catch {
    // live page title is the published Google title when Rank Math REST is unavailable
  }
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
    const html = await res.text();
    const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1];
    const desc = (html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i) || [])[1];
    return { googleTitle: stripHtml(title || ""), metaDescription: desc || "" };
  } catch {
    return { googleTitle: "", metaDescription: "" };
  }
}

function snapFromRest(post, site, head) {
  const html = String(post?.content?.raw || post?.content?.rendered || "");
  const url =
    post.status === "publish"
      ? post.link
      : `${site.siteUrl}/?${post.type && post.type !== "post" && post.type !== "page" ? `post_type=${post.type}&` : ""}p=${post.id}`;
  return {
    id: post.id,
    type: post.type,
    status: post.status,
    title: stripHtml(post?.title?.raw || post?.title?.rendered || ""),
    url,
    date: post.date,
    modified: post.modified,
    googleTitle: head.googleTitle || String(post?.meta?.rank_math_title || ""),
    metaDescription: head.metaDescription || String(post?.meta?.rank_math_description || ""),
    focusKeyword: String(post?.meta?.rank_math_focus_keyword || ""),
    headings: headingsFromHtml(html),
    opening: firstPara(html),
    faqs: faqsFromHtml(html),
    links: linksFromHtml(html, site.host),
    html,
  };
}

async function extractRest(site, targets, sharedAudit) {
  const list = [...targets];
  if (sharedAudit) {
    const rows = await restGet(
      site,
      "/wp/v2/posts?per_page=8&orderby=modified&order=desc&modified_after=2026-12-04T00:00:00&status=publish",
    );
    for (const row of Array.isArray(rows) ? rows : []) {
      list.push({ id: row.id, type: "post", kind: "updated" });
    }
  }
  const pages = [];
  for (const target of list) {
    try {
      const post = await resolveRestPost(site, target);
      const restBase = (target.type || post.type) === "post" ? "posts" : (target.type || post.type) === "page" ? "pages" : target.type || post.type;
      const afterHead = await restHead(site, post.link || site.siteUrl);
      const after = await fillSnapHtml(site, snapFromRest(post, site, afterHead));
      let before = null;
      if ((target.kind || "updated") !== "new") {
        try {
          const revs = await restGet(site, `/wp/v2/${restBase}/${post.id}/revisions?per_page=20`);
          const currentHtml = String(post?.content?.raw || post?.content?.rendered || "");
          const currentTitle = stripHtml(post?.title?.raw || post?.title?.rendered || "");
          const prior =
            (Array.isArray(revs) ? revs : []).find((r) => String(r.modified || "") < "2026-12-04T00:00:00") ||
            (Array.isArray(revs) ? revs : []).find((r) => {
              const html = String(r?.content?.raw || r?.content?.rendered || "");
              const title = stripHtml(r?.title?.raw || r?.title?.rendered || "");
              return html !== currentHtml || title !== currentTitle;
            }) ||
            (Array.isArray(revs) ? revs[revs.length - 1] : null);
          if (prior) {
            before = await fillSnapHtml(
              site,
              snapFromRest(
                {
                  ...post,
                  id: post.id,
                  title: prior.title,
                  content: prior.content,
                  date: prior.date,
                  modified: prior.modified,
                  status: post.status,
                  link: post.link,
                  type: post.type,
                },
                site,
                afterHead,
              ),
            );
          }
        } catch {
          before = null;
        }
      }
      pages.push({ ok: true, kind: target.kind || "updated", before, after });
    } catch (err) {
      pages.push({ ok: false, error: err instanceof Error ? err.message : String(err), target });
    }
  }
  return { ok: true, pages };
}

async function extractMcp(site, targets, sharedAudit) {
  const res = await callNeoMcp(site, "neo-mcp_php", "run", { code: phpExtractCode(targets, sharedAudit) }, 90_000);
  const data = res?.return ?? res;
  if (!data?.ok) throw new Error(`MCP extract failed for ${site.host}: ${JSON.stringify(res).slice(0, 400)}`);
  return data;
}

async function maybeOpenRouterRows(apiKey, page) {
  if (!page?.ok || !page.before || !page.after) return page;
  const beforeHtml = String(page.before.html || "");
  const afterHtml = String(page.after.html || "");
  if (beforeHtml.length < 800 && afterHtml.length < 800) return page;
  if (page.before.opening === page.after.opening && JSON.stringify(page.before.headings) === JSON.stringify(page.after.headings)) {
    return page;
  }
  try {
    const picked = await callOpenRouterJson({
      apiKey,
      systemPrompt:
        "Copy exact verbatim before and after excerpts from WordPress HTML. Return JSON only: {openingBefore, openingAfter, headingsBefore, headingsAfter}. Copy source text character for character. Do not summarize, shorten, or edit wording. Do not invent copy. If unchanged, repeat the same string.",
      userPayload: {
        beforeOpening: page.before.opening,
        afterOpening: page.after.opening,
        beforeHeadings: page.before.headings,
        afterHeadings: page.after.headings,
        beforeHtml: beforeHtml.slice(0, 12000),
        afterHtml: afterHtml.slice(0, 12000),
      },
      maxTokens: 2500,
    });
    if (typeof picked.openingBefore === "string" && picked.openingBefore.trim()) page.before.opening = picked.openingBefore.trim();
    if (typeof picked.openingAfter === "string" && picked.openingAfter.trim()) page.after.opening = picked.openingAfter.trim();
    if (Array.isArray(picked.headingsBefore) && picked.headingsBefore.length) page.before.headings = picked.headingsBefore.map(String);
    if (Array.isArray(picked.headingsAfter) && picked.headingsAfter.length) page.after.headings = picked.headingsAfter.map(String);
  } catch (err) {
    page.openRouterError = err instanceof Error ? err.message : String(err);
  }
  return page;
}

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  const clients = loadAllClients();
  const byHost = new Map(clients.map((c) => [c.host, c]));
  const apiKey = loadOpenRouterKey();
  const results = [];

  for (const doc of NEWSLETTER_DOCS) {
    if (doc.sharedClients) {
      const pages = [];
      for (const shared of doc.sharedClients) {
        const site = byHost.get(shared.host);
        if (!site) throw new Error(`Missing seed client for ${shared.host}`);
        const extracted = MCP_HOSTS.has(shared.host)
          ? await extractMcp(site, [], true)
          : await extractRest(site, [], true);
        if (!extracted.pages.length) {
          extracted.pages.push({
            ok: true,
            kind: "updated",
            before: null,
            after: {
              title: `${shared.client} blog inventory`,
              url: site.siteUrl,
              status: "publish",
              date: "",
              googleTitle: "",
              metaDescription: "",
              focusKeyword: "",
              headings: [],
              opening: "No published blog posts were modified on this site between December 4 and December 11, 2026.",
              faqs: [],
              links: [],
            },
          });
        }
        for (const page of extracted.pages) {
          page.client = shared.client;
          page.host = shared.host;
          pages.push(await maybeOpenRouterRows(apiKey, page));
        }
      }
      results.push({ ...doc, pages });
      console.log(`extracted shared ${doc.fileId} pages=${pages.length}`);
      continue;
    }
    const site = byHost.get(doc.host);
    if (!site) throw new Error(`Missing seed client for ${doc.host}`);
    const extracted = MCP_HOSTS.has(doc.host)
      ? await extractMcp(site, doc.pages, false)
      : await extractRest(site, doc.pages, false);
    const pages = [];
    for (const page of extracted.pages) {
      page.client = doc.client;
      page.host = doc.host;
      pages.push(await maybeOpenRouterRows(apiKey, page));
    }
    results.push({ ...doc, pages });
    const failed = pages.filter((p) => !p.ok).length;
    console.log(`extracted ${doc.client} ${doc.fileId} pages=${pages.length} failed=${failed}`);
  }

  const outPath = join(OUT_DIR, "extract.json");
  writeFileSync(outPath, JSON.stringify({ cutoff: CUTOFF, docs: results }, null, 2), "utf8");
  console.log(`wrote ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
