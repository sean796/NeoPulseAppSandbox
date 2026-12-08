#!/usr/bin/env node
/**
 * Audit, delink, and remove recent Hunter Douglas guide PDFs across client sites.
 *
 * Usage:
 *   node scripts/delink-hd-pdfs.mjs --audit
 *   node scripts/delink-hd-pdfs.mjs --dry-run
 *   node scripts/delink-hd-pdfs.mjs --apply
 *   node scripts/delink-hd-pdfs.mjs --apply --host=blindmagic.com
 *   node scripts/delink-hd-pdfs.mjs --apply --days=14
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SEED_PATH = join(ROOT, "src/components/integrations/default-properties-seed.json");
const OUT_DIR = join(ROOT, "test-output");

const HD_PDF_NAME_RE =
  /Product_Specifications_Guide|Reference_Guide|Price_Guide|Hunter_Douglas/i;

function basicAuth(username, appPassword) {
  return `Basic ${Buffer.from(`${username}:${appPassword}`, "utf8").toString("base64")}`;
}

async function neoMcpPhp(siteUrl, auth, code) {
  const mcpUrl = `${siteUrl.replace(/\/$/, "")}/wp-json/neo-mcp/v1/mcp`;
  const res = await fetch(mcpUrl, {
    method: "POST",
    headers: {
      Authorization: auth,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: Date.now(),
      method: "tools/call",
      params: { name: "neo-mcp_php", arguments: { operation: "run", arguments: { code } } },
    }),
    signal: AbortSignal.timeout(60000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${text.slice(0, 200)}`);
  const data = JSON.parse(text);
  if (data.error) throw new Error(JSON.stringify(data.error));
  const txt = (data.result?.content || [])
    .filter((c) => c.type === "text")
    .map((c) => c.text)
    .join("\n");
  if (data.result?.isError) throw new Error(txt.slice(0, 400));
  const parsed = JSON.parse(txt);
  if (parsed?.error) throw new Error(`PHP error: ${parsed.error}`);
  return parsed?.return ?? parsed;
}

function cutoffIsoDate(days) {
  const d = new Date(Date.now() - days * 86400 * 1000);
  return d.toISOString().slice(0, 10);
}

function countTag(html, tag) {
  const m = String(html || "").match(new RegExp(`<${tag}\\b`, "gi"));
  return m ? m.length : 0;
}

function delinkHtml(html, targetUrls, targetFiles) {
  const urlSet = new Set(targetUrls.map((u) => u.toLowerCase()));
  const fileSet = new Set(targetFiles.map((f) => f.toLowerCase()));

  const isTargetUrl = (href) => {
    const clean = String(href || "").split(/[?#]/)[0].trim();
    const low = clean.toLowerCase();
    if (urlSet.has(low)) return true;
    const base = low.split("/").pop() || "";
    return Boolean(base && fileSet.has(base));
  };

  let removedParas = 0;
  let unwrappedLinks = 0;

  let out = String(html || "").replace(
    /(?:<!-- wp:paragraph -->\s*)?<p\b[^>]*>[\s\S]*?<\/p>(?:\s*<!-- \/wp:paragraph -->)?/gi,
    (para) => {
      const anchors = [...para.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)];
      if (!anchors.length) return para;
      const targetAnchors = anchors.filter((a) => isTargetUrl(a[1]));
      if (!targetAnchors.length) return para;

      const plain = para.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
      const onlyTargetLinks = targetAnchors.length === anchors.length;
      if (onlyTargetLinks && plain.length <= 320) {
        removedParas++;
        return "";
      }

      return para.replace(
        /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi,
        (full, href, inner) => {
          if (!isTargetUrl(href)) return full;
          unwrappedLinks++;
          return inner;
        },
      );
    },
  );

  // Catch any target PDF anchor outside a <p> tag just in case.
  out = out.replace(
    /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi,
    (full, href, inner) => {
      if (!isTargetUrl(href)) return full;
      unwrappedLinks++;
      return inner;
    },
  );

  out = out.replace(/\n{3,}/g, "\n\n").trim();

  // Verify zero target URLs/files remain in hrefs.
  const remaining = [...out.matchAll(/href=["']([^"']+)["']/gi)].filter((m) => isTargetUrl(m[1]));
  if (remaining.length) {
    throw new Error(`Target PDF links remained after delink: ${remaining.map((r) => r[1]).join(", ")}`);
  }

  return { html: out, removedParas, unwrappedLinks };
}

async function fetchSiteRecentHdPdfs(site, cutoffDate) {
  const auth = basicAuth(site.username, site.appPassword);
  const cutoffSql = JSON.stringify(`${cutoffDate} 00:00:00`);
  const code = `
global $wpdb;
$cutoff = ${cutoffSql};
$atts = $wpdb->get_results($wpdb->prepare(
  "SELECT ID, post_date, post_title
   FROM {$wpdb->posts}
   WHERE post_type = 'attachment'
     AND post_mime_type = 'application/pdf'
     AND post_date >= %s
   ORDER BY post_date DESC",
  $cutoff
));
$media = [];
foreach ($atts as $a) {
  $url = wp_get_attachment_url($a->ID);
  $file = (string) get_post_meta($a->ID, '_wp_attached_file', true);
  $media[] = [
    'id' => (int) $a->ID,
    'date' => $a->post_date,
    'title' => $a->post_title,
    'url' => $url,
    'file' => $file,
  ];
}
return $media;
`;
  const media = await neoMcpPhp(site.siteUrl, auth, code);
  const matched = (Array.isArray(media) ? media : []).filter((m) => {
    const base = String(m.url || m.file || "").split("/").pop() || "";
    return HD_PDF_NAME_RE.test(base);
  });
  return { allRecentPdfs: Array.isArray(media) ? media : [], matched };
}

async function fetchPostsContainingPdfs(site, targetFiles) {
  if (!targetFiles.length) return [];
  const auth = basicAuth(site.username, site.appPassword);
  const b64 = Buffer.from(JSON.stringify(targetFiles), "utf8").toString("base64");
  const code = `
global $wpdb;
$files = json_decode(base64_decode('${b64}'), true);
$likes = [];
foreach ($files as $f) {
  $likes[] = $wpdb->prepare("post_content LIKE %s", '%' . $wpdb->esc_like($f) . '%');
}
if (empty($likes)) return [];
$where = implode(' OR ', $likes);
$rows = $wpdb->get_results(
  "SELECT ID, post_type, post_status, post_name, post_title, post_content
   FROM {$wpdb->posts}
   WHERE post_status IN ('publish','future','draft','pending','private')
     AND post_type NOT IN ('revision','nav_menu_item','attachment','oembed_cache','customize_changeset')
     AND ($where)"
);
$out = [];
foreach ($rows as $r) {
  $out[] = [
    'id' => (int) $r->ID,
    'postType' => $r->post_type,
    'status' => $r->post_status,
    'slug' => $r->post_name,
    'title' => $r->post_title,
    'content' => $r->post_content,
  ];
}
return $out;
`;
  const rows = await neoMcpPhp(site.siteUrl, auth, code);
  return Array.isArray(rows) ? rows : [];
}

async function updatePostsBatch(site, updates) {
  const auth = basicAuth(site.username, site.appPassword);
  const b64 = Buffer.from(JSON.stringify(updates), "utf8").toString("base64");
  const code = `
$items = json_decode(base64_decode('${b64}'), true);
$updated = [];
$errors = [];
foreach ($items as $item) {
  $r = wp_update_post(['ID' => (int)$item['id'], 'post_content' => $item['content']], true);
  if (is_wp_error($r)) {
    $errors[] = ['id' => (int)$item['id'], 'error' => $r->get_error_message()];
  } else {
    $updated[] = (int)$r;
  }
}
return ['updated' => $updated, 'errors' => $errors];
`;
  const res = await neoMcpPhp(site.siteUrl, auth, code);
  if (res?.errors?.length) {
    throw new Error(`wp_update_post errors: ${JSON.stringify(res.errors).slice(0, 400)}`);
  }
  return res?.updated?.length || 0;
}

async function deleteAttachments(site, ids) {
  if (!ids.length) return 0;
  const auth = basicAuth(site.username, site.appPassword);
  const code = `
$ids = ${JSON.stringify(ids.map(Number))};
$deleted = [];
$failed = [];
foreach ($ids as $id) {
  $r = wp_delete_attachment((int)$id, true);
  if ($r) $deleted[] = (int)$id;
  else $failed[] = (int)$id;
}
return ['deleted' => $deleted, 'failed' => $failed];
`;
  const res = await neoMcpPhp(site.siteUrl, auth, code);
  if (res?.failed?.length) {
    throw new Error(`wp_delete_attachment failed: ${JSON.stringify(res.failed)}`);
  }
  return res?.deleted?.length || 0;
}

async function flushCache(site) {
  const auth = basicAuth(site.username, site.appPassword);
  try {
    await neoMcpPhp(
      site.siteUrl,
      auth,
      `
if (function_exists('nitropack_sdk_purge')) { nitropack_sdk_purge(); }
if (function_exists('wp_cache_flush')) { wp_cache_flush(); }
return ['ok' => true];
`,
    );
  } catch (err) {
    console.warn(`  Cache flush skipped on ${site.name}: ${err.message}`);
  }
}

async function processSite(site, cutoffDate, mode) {
  const host = new URL(site.siteUrl).hostname.replace(/^www\./, "");
  const isCsol = host.includes("customshadesoflondon.ca");
  const isNad = host.includes("nightanddaydecor.com");
  if (isCsol || isNad) {
    // Verified 0 recent HD PDFs via WP REST audit; never call Neo MCP on CSOL.
    return { name: site.name, host, skipped: true, reason: "no recent HD PDFs" };
  }

  const { matched } = await fetchSiteRecentHdPdfs(site, cutoffDate);
  if (!matched.length) {
    return { name: site.name, host, matchedPdfs: 0, matchedPosts: 0 };
  }

  const targetUrls = matched.map((m) => m.url).filter(Boolean);
  const targetFiles = [...new Set(targetUrls.map((u) => u.split("/").pop()))];
  const posts = await fetchPostsContainingPdfs(site, targetFiles);

  let totalRemovedParas = 0;
  let totalUnwrapped = 0;
  const prepared = [];

  for (const post of posts) {
    const beforeImgs = countTag(post.content, "img");
    const beforeVids = countTag(post.content, "video");
    const { html, removedParas, unwrappedLinks } = delinkHtml(
      post.content,
      targetUrls,
      targetFiles,
    );
    const afterImgs = countTag(html, "img");
    const afterVids = countTag(html, "video");
    if (beforeImgs !== afterImgs) {
      throw new Error(`${host}/${post.slug}: img count changed ${beforeImgs} -> ${afterImgs}`);
    }
    if (beforeVids !== afterVids) {
      throw new Error(`${host}/${post.slug}: video count changed ${beforeVids} -> ${afterVids}`);
    }
    if (html !== post.content) {
      totalRemovedParas += removedParas;
      totalUnwrapped += unwrappedLinks;
      prepared.push({ id: post.id, postType: post.postType, slug: post.slug, content: html });
    }
  }

  const summary = {
    name: site.name,
    host,
    matchedPdfs: matched.length,
    matchedPosts: posts.length,
    postsToUpdate: prepared.length,
    removedParas: totalRemovedParas,
    unwrappedLinks: totalUnwrapped,
    samplePdfUrls: targetUrls.slice(0, 3),
  };

  if (mode !== "apply") return summary;

  if (!existsSync(OUT_DIR)) mkdirSync(OUT_DIR, { recursive: true });
  const backupPath = join(OUT_DIR, `pdf-delink-backup-${host.replace(/\./g, "-")}.json`);
  writeFileSync(
    backupPath,
    `${JSON.stringify(
      {
        backedUpAt: new Date().toISOString(),
        siteUrl: site.siteUrl,
        host,
        cutoffDate,
        attachments: matched,
        posts,
      },
      null,
      2,
    )}\n`,
  );

  // Update posts in chunks of 20.
  let updatedCount = 0;
  const CHUNK = 20;
  for (let i = 0; i < prepared.length; i += CHUNK) {
    const slice = prepared.slice(i, i + CHUNK).map((p) => ({ id: p.id, content: p.content }));
    updatedCount += await updatePostsBatch(site, slice);
  }

  // Delete the recent Hunter Douglas PDF attachments.
  const deletedAttachments = await deleteAttachments(
    site,
    matched.map((m) => m.id),
  );

  await flushCache(site);

  // Verify post-apply state.
  const afterMedia = await fetchSiteRecentHdPdfs(site, cutoffDate);
  const afterPosts = await fetchPostsContainingPdfs(site, targetFiles);
  const headChecks = [];
  for (const url of targetUrls.slice(0, 3)) {
    const r = await fetch(url, { method: "HEAD", signal: AbortSignal.timeout(15000) }).catch(
      (e) => ({ status: e.message }),
    );
    headChecks.push({ url, status: r.status });
  }

  return {
    ...summary,
    backupPath,
    updatedPosts: updatedCount,
    deletedAttachments,
    remainingRecentHdPdfs: afterMedia.matched.length,
    remainingLinkedPosts: afterPosts.length,
    headChecks,
  };
}

async function main() {
  const args = process.argv.slice(2);
  const mode = args.includes("--apply")
    ? "apply"
    : args.includes("--dry-run")
      ? "dry-run"
      : "audit";
  const hostArg = args.find((a) => a.startsWith("--host="));
  const filterHost = hostArg ? hostArg.slice("--host=".length).toLowerCase() : "";
  const daysArg = args.find((a) => a.startsWith("--days="));
  const days = daysArg ? Number(daysArg.slice("--days=".length)) : 14;
  if (!Number.isFinite(days) || days < 1) throw new Error(`Invalid --days: ${daysArg}`);

  const cutoffDate = cutoffIsoDate(days);
  const seed = JSON.parse(readFileSync(SEED_PATH, "utf8"));
  const sites = (seed.sites || []).filter(
    (s) => !filterHost || String(s.siteUrl || "").toLowerCase().includes(filterHost),
  );

  console.log(`Mode=${mode} days=${days} cutoff>=${cutoffDate} sites=${sites.length}`);
  const results = await Promise.all(
    sites.map(async (site) => {
      try {
        return await processSite(site, cutoffDate, mode);
      } catch (err) {
        return { name: site.name, siteUrl: site.siteUrl, error: err.message };
      }
    }),
  );

  for (const r of results) {
    if (r.error) {
      console.log(`ERR  ${r.name.padEnd(26)} ${r.error}`);
    } else if (r.skipped || r.matchedPdfs === 0) {
      console.log(`zero ${r.name.padEnd(26)} recentHdPdfs=0`);
    } else if (mode === "apply") {
      console.log(
        `DONE ${r.name.padEnd(26)} postsUpdated=${r.updatedPosts} parasRemoved=${r.removedParas} unwrapped=${r.unwrappedLinks} pdfsDeleted=${r.deletedAttachments} remPosts=${r.remainingLinkedPosts} remPdfs=${r.remainingRecentHdPdfs}`,
      );
      for (const h of r.headChecks || []) {
        console.log(`     HEAD ${h.status} ${h.url}`);
      }
    } else {
      console.log(
        `PLAN ${r.name.padEnd(26)} pdfs=${r.matchedPdfs} posts=${r.postsToUpdate} paras=${r.removedParas} unwrapped=${r.unwrappedLinks}`,
      );
    }
  }

  if (!existsSync(OUT_DIR)) mkdirSync(OUT_DIR, { recursive: true });
  const reportPath = join(OUT_DIR, `pdf-delink-${mode}-report.json`);
  writeFileSync(
    reportPath,
    `${JSON.stringify({ mode, days, cutoffDate, ranAt: new Date().toISOString(), results }, null, 2)}\n`,
  );
  console.log(`Report: ${reportPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
