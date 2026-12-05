/**
 * Apply HD photo + guide match plan: download, upload, update posts.
 *
 * Usage:
 *   node scripts/blindmagic-hd-assets-apply.mjs --smoke
 *   node scripts/blindmagic-hd-assets-apply.mjs
 *   node scripts/blindmagic-hd-assets-apply.mjs --host=intheshadeflorida.com
 *   node scripts/blindmagic-hd-assets-apply.mjs --host=interiorsbylaura.com --verify-only
 */
import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  existsSync,
  unlinkSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import {
  loadSite,
  basicAuthHeader,
  neoMcp,
  countBmWatch,
  countInContentImgs,
  downloadGithubBlob,
  uploadAsset,
} from "./blindmagic-hd-assets-lib.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = join(ROOT, "test-output");
const SEED_PATH = join(ROOT, "src/components/integrations/default-properties-seed.json");
const HOST_ARG = process.argv.find((a) => a.startsWith("--host="));
const HOST = (HOST_ARG ? HOST_ARG.slice("--host=".length) : "blindmagic.com")
  .replace(/^https?:\/\//, "")
  .replace(/^www\./, "")
  .split("/")[0];
const SITE_SLUG = HOST.replace(/\./g, "-");
const PLAN_PATH = join(OUT_DIR, `${SITE_SLUG}-match-plan.json`);
const BACKUP_PATH = join(OUT_DIR, `${SITE_SLUG}-blogs-backup.json`);
const UPLOAD_MAP_PATH = join(OUT_DIR, `${SITE_SLUG}-hd-upload-map.json`);
const VERIFY_PATH = join(OUT_DIR, `${SITE_SLUG}-hd-verify.json`);
const SMOKE = process.argv.includes("--smoke");
const VERIFY_ONLY = process.argv.includes("--verify-only");

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildFigureHtml(attachment, alt, caption) {
  const url = attachment.url;
  const meta = attachment.meta || {};
  const width = Number(meta.width) || 800;
  const height = Number(meta.height) || 600;
  const sizes = meta.sizes || {};
  const srcsetParts = [];
  for (const size of Object.values(sizes)) {
    if (!size?.file || !size?.width) continue;
    const base = url.replace(/\/[^/]+$/, "/");
    srcsetParts.push(`${base}${size.file} ${size.width}w`);
  }
  if (!srcsetParts.some((p) => p.includes(` ${width}w`))) {
    srcsetParts.push(`${url} ${width}w`);
  }
  return `<figure class="wp-block-image size-large aligncenter"><img loading="lazy" width="${width}" height="${height}" src="${url}" class="aligncenter" alt="${escapeHtml(alt)}" decoding="async" srcset="${srcsetParts.join(", ")}" sizes="(max-width: ${width}px) 100vw, ${width}px"><figcaption>${escapeHtml(caption)}</figcaption></figure>`;
}

function removeExistingContentPhotos(html) {
  let out = String(html || "");
  out = out.replace(
    /<figure\b(?![^>]*\bbm-watch\b)[^>]*class=["'][^"']*\bwp-block-image\b[^"']*["'][^>]*>[\s\S]*?<\/figure>/gi,
    "",
  );
  out = out.replace(
    /(<figure\b[^>]*\bbm-watch\b[^>]*>[\s\S]*?<\/figure>)|((?:<p[^>]*>\s*)?<img\b[^>]*>\s*(?:<\/p>)?)/gi,
    (full, watch) => (watch ? watch : ""),
  );
  return out.replace(/\n{3,}/g, "\n\n").trim();
}

function insertAfterFirstParagraph(html, block) {
  const idx = html.search(/<\/p>/i);
  if (idx >= 0) return `${html.slice(0, idx + 4)}\n\n${block}\n\n${html.slice(idx + 4)}`;
  return `${block}\n\n${html}`;
}

function insertGuideParagraph(html, sectionIndex, sentenceHtml) {
  const parts = String(html || "")
    .split(/(?=<h2\b)/i)
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length === 0) return `${html}\n\n<p>${sentenceHtml}</p>`;
  const i = Math.min(Math.max(0, sectionIndex), parts.length - 1);
  parts[i] = insertAfterFirstParagraph(parts[i], `<p>${sentenceHtml}</p>`);
  return parts.join("\n\n");
}

function wrapLinkLabel(sentence, linkLabel, url) {
  const idx = sentence.indexOf(linkLabel);
  if (idx < 0) throw new Error(`linkLabel not found in sentence: ${linkLabel}`);
  return `${escapeHtml(sentence.slice(0, idx))}<a href="${url}" target="_blank" rel="noopener">${escapeHtml(linkLabel)}</a>${escapeHtml(sentence.slice(idx + linkLabel.length))}`;
}

function applyHtml(originalHtml, match, photoAttachment, guideAttachments) {
  let html = removeExistingContentPhotos(originalHtml);
  const figure = buildFigureHtml(photoAttachment, match.photoAlt, match.photoCaption);
  const parts = html
    .split(/(?=<h2\b)/i)
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length === 0) {
    html = `${figure}\n\n${html}`;
  } else {
    const i = Math.min(Math.max(0, match.photoSectionIndex || 0), parts.length - 1);
    parts[i] = insertAfterFirstParagraph(parts[i], figure);
    html = parts.join("\n\n");
  }

  for (const g of match.guides || []) {
    const att = guideAttachments[g.file] || guideAttachments[g.path];
    if (!att?.url) throw new Error(`Missing uploaded guide for ${g.file}`);
    html = insertGuideParagraph(
      html,
      g.sectionIndex,
      wrapLinkLabel(g.contextSentence, g.linkLabel, att.url),
    );
  }

  html = html.replace(/<a\b[^>]*href=["'][^"']*gicor\.ca[^"']*["'][^>]*>([\s\S]*?)<\/a>/gi, "$1");
  html = html.replace(/<li>\s*[^<]*gicor\.ca[^<]*<\/li>/gi, "");
  html = html.replace(/https?:\/\/(?:www\.)?gicor\.ca\/[^\s<"']+/gi, "");

  const beforeWatch = countBmWatch(originalHtml);
  const afterWatch = countBmWatch(html);
  if (beforeWatch !== afterWatch) {
    throw new Error(`bm-watch count changed ${beforeWatch} -> ${afterWatch}`);
  }
  const imgs = countInContentImgs(html);
  if (imgs !== 1) throw new Error(`Expected 1 in-content img, got ${imgs}`);
  return html;
}

async function updatePostContent(mcpUrl, auth, postId, content) {
  const b64 = Buffer.from(content, "utf8").toString("base64");
  const result = await neoMcp(mcpUrl, auth, "neo-mcp_php", {
    operation: "run",
    arguments: {
      code: `
$post_id = ${Number(postId)};
$content = base64_decode('${b64}');
$r = wp_update_post(['ID' => $post_id, 'post_content' => $content], true);
if (is_wp_error($r)) return ['ok' => false, 'error' => $r->get_error_message()];
return ['ok' => true, 'id' => (int)$r];
`,
    },
  });
  const payload = result?.return || result;
  if (!payload?.ok) {
    throw new Error(`wp_update_post failed for ${postId}: ${JSON.stringify(payload)}`);
  }
  return payload;
}

async function flushCache(mcpUrl, auth) {
  try {
    await neoMcp(mcpUrl, auth, "neo-mcp_php", {
      operation: "run",
      arguments: {
        code: `
$out = [];
if (function_exists('nitropack_sdk_purge')) { nitropack_sdk_purge(); $out[] = 'nitropack purged'; }
else { $out[] = 'no nitropack'; }
if (function_exists('wp_cache_flush')) { wp_cache_flush(); $out[] = 'object cache flushed'; }
return ['ok' => true, 'messages' => $out];
`,
      },
    });
  } catch (err) {
    console.warn(`Cache flush skipped: ${err.message || err}`);
  }
}

async function verify(mcpUrl, auth, backup, host) {
  const result = await neoMcp(mcpUrl, auth, "neo-mcp_php", {
    operation: "run",
    arguments: {
      code: `
$posts = get_posts(['post_type'=>'post','post_status'=>'publish','numberposts'=>-1]);
$out = [];
foreach ($posts as $p) {
  $c = $p->post_content;
  preg_match_all('/<img\\\\b[^>]*>/i', $c, $imgs);
  preg_match_all('/class=["\\'][^"\\']*\\\\bbm-watch\\\\b/i', $c, $watch);
  preg_match_all('/href=["\\']([^"\\']*\\\\.pdf[^"\\']*)["\\']/i', $c, $pdfs);
  preg_match_all('/gicor\\\\.ca/i', $c, $gicor);
  $out[] = [
    'id' => $p->ID,
    'slug' => $p->post_name,
    'imgs' => count($imgs[0]),
    'bmWatch' => count($watch[0]),
    'pdfs' => $pdfs[1],
    'gicor' => count($gicor[0]),
  ];
}
return $out;
`,
    },
  });
  const rows = Array.isArray(result) ? result : result?.return || [];
  if (!Array.isArray(rows)) throw new Error(`Unexpected verify payload: ${JSON.stringify(result).slice(0, 300)}`);
  const backupById = new Map((backup.posts || []).map((p) => [p.id, p]));
  const issues = [];
  const pdfUrls = new Set();
  for (const row of rows) {
    const b = backupById.get(row.id);
    if (row.imgs !== 1) issues.push(`${row.slug}: imgs=${row.imgs}`);
    if (b && row.bmWatch !== b.bmWatch) issues.push(`${row.slug}: bmWatch ${b.bmWatch}->${row.bmWatch}`);
    if (row.gicor > 0) issues.push(`${row.slug}: still has gicor.ca`);
    for (const u of row.pdfs || []) {
      if (String(u).includes(host)) pdfUrls.add(u);
    }
  }
  const urlChecks = [];
  for (const url of pdfUrls) {
    const res = await fetch(url, { method: "HEAD" });
    urlChecks.push({ url, status: res.status });
    if (!res.ok) issues.push(`PDF ${url} -> ${res.status}`);
  }
  const report = {
    verifiedAt: new Date().toISOString(),
    host,
    postCount: rows.length,
    issues,
    pdfUrlChecks: urlChecks,
    rows,
  };
  writeFileSync(VERIFY_PATH, `${JSON.stringify(report, null, 2)}\n`);
  if (issues.length) throw new Error(`Verification failed:\n${issues.slice(0, 20).join("\n")}`);
  console.log(`Verified ${rows.length} posts, ${pdfUrls.size} ${host} PDF URLs OK`);
  return report;
}

async function main() {
  if (!existsSync(PLAN_PATH)) throw new Error(`Missing ${PLAN_PATH}`);
  if (!existsSync(BACKUP_PATH)) throw new Error(`Missing ${BACKUP_PATH}`);
  const plan = JSON.parse(readFileSync(PLAN_PATH, "utf8"));
  const backup = JSON.parse(readFileSync(BACKUP_PATH, "utf8"));
  const site = loadSite(SEED_PATH, HOST);
  const auth = basicAuthHeader(site.username, site.appPassword);
  console.log(`Host=${HOST} plan=${PLAN_PATH}`);

  if (VERIFY_ONLY) {
    await verify(site.mcpUrl, auth, backup, HOST);
    return;
  }

  const matches = SMOKE ? plan.matches.slice(0, 1) : plan.matches;
  if (!matches.length) throw new Error("No matches in plan");

  const workDir = join(tmpdir(), "neo-pulse-hd-assets");
  if (!existsSync(workDir)) mkdirSync(workDir, { recursive: true });

  const needed = new Map();
  for (const m of matches) {
    needed.set(m.photoPath, { path: m.photoPath, file: m.photoFile, kind: "photo", title: m.photoAlt });
    for (const g of m.guides || []) {
      needed.set(g.path, { path: g.path, file: g.file, kind: "pdf", title: g.label || g.file });
    }
  }

  let uploadMap = existsSync(UPLOAD_MAP_PATH)
    ? JSON.parse(readFileSync(UPLOAD_MAP_PATH, "utf8"))
    : { assets: {} };
  if (!uploadMap.assets) uploadMap.assets = {};

  console.log(`Uploading ${needed.size} unique assets...`);
  for (const asset of needed.values()) {
    if (uploadMap.assets[asset.path]?.url) {
      console.log(`reuse ${asset.file}`);
      continue;
    }
    const local = join(workDir, asset.file);
    console.log(`download ${asset.path}`);
    downloadGithubBlob(asset.path, local);
    console.log(`upload ${asset.file}`);
    const uploaded = await uploadAsset(site.mcpUrl, auth, local, asset.title);
    uploadMap.assets[asset.path] = { ...uploaded, path: asset.path, kind: asset.kind };
    writeFileSync(UPLOAD_MAP_PATH, `${JSON.stringify(uploadMap, null, 2)}\n`);
    try {
      unlinkSync(local);
    } catch {
      /* ignore */
    }
  }

  const backupById = new Map((backup.posts || []).map((p) => [p.id, p]));
  console.log(`Updating ${matches.length} posts...`);
  for (const m of matches) {
    const original = backupById.get(m.postId);
    if (!original) throw new Error(`Missing backup for post ${m.postId}`);
    const photoAttachment = uploadMap.assets[m.photoPath];
    if (!photoAttachment?.url) throw new Error(`Missing photo upload for ${m.photoPath}`);
    if (!photoAttachment.meta?.width) {
      const metaResult = await neoMcp(site.mcpUrl, auth, "neo-mcp_wp", {
        operation: "run",
        arguments: {
          command: `eval '$id=${photoAttachment.id}; echo wp_json_encode(wp_get_attachment_metadata($id));'`,
        },
      });
      const metaStdout = typeof metaResult === "string" ? metaResult : metaResult?.stdout || "";
      const start = metaStdout.indexOf("{");
      photoAttachment.meta = start >= 0 ? JSON.parse(metaStdout.slice(start)) : {};
      uploadMap.assets[m.photoPath] = photoAttachment;
    }
    const guideAttachments = {};
    for (const g of m.guides || []) {
      const att = uploadMap.assets[g.path];
      if (!att?.url) throw new Error(`Missing guide upload ${g.path}`);
      guideAttachments[g.file] = att;
      guideAttachments[g.path] = att;
    }
    console.log(`update ${m.slug}`);
    await updatePostContent(
      site.mcpUrl,
      auth,
      m.postId,
      applyHtml(original.content, m, photoAttachment, guideAttachments),
    );
  }

  writeFileSync(UPLOAD_MAP_PATH, `${JSON.stringify(uploadMap, null, 2)}\n`);
  console.log("Flushing cache...");
  await flushCache(site.mcpUrl, auth);
  if (!SMOKE) await verify(site.mcpUrl, auth, backup, HOST);
  else console.log("Smoke complete. Re-run without --smoke for all posts.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
