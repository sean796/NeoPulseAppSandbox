/**
 * Apply Blind West HD match plan: CA photo + video + 0-3 CA guides on blogs and SAP.
 *
 * Usage:
 *   node scripts/blindswest-hd-assets-apply.mjs --smoke
 *   node scripts/blindswest-hd-assets-apply.mjs
 *   node scripts/blindswest-hd-assets-apply.mjs --verify-only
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
  countInContentImgs,
  downloadGithubBlob,
  uploadAsset,
} from "./blindmagic-hd-assets-lib.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = join(ROOT, "test-output");
const SEED_PATH = join(ROOT, "src/components/integrations/default-properties-seed.json");
const HOST = "blindswest.ca";
const SITE_SLUG = "blindswest-ca";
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

function countVideos(html) {
  const figures = String(html || "").match(/<figure\b[^>]*\bwp-block-video\b[^>]*>[\s\S]*?<\/figure>/gi);
  if (figures?.length) return figures.length;
  const videos = String(html || "").match(/<video\b[\s\S]*?<\/video>/gi);
  return videos ? videos.length : 0;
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

function buildVideoHtml(attachment, label) {
  const url = attachment.url;
  const title = escapeHtml(label || "Hunter Douglas video");
  return `<figure class="wp-block-video aligncenter"><video controls preload="metadata" title="${title}" src="${url}"></video><figcaption>${title}</figcaption></figure>`;
}

function removeExistingContentMedia(html) {
  let out = String(html || "");
  out = out.replace(
    /<figure\b[^>]*class=["'][^"']*\bwp-block-image\b[^"']*["'][^>]*>[\s\S]*?<\/figure>/gi,
    "",
  );
  out = out.replace(
    /<figure\b[^>]*class=["'][^"']*\bwp-block-video\b[^"']*["'][^>]*>[\s\S]*?<\/figure>/gi,
    "",
  );
  out = out.replace(/(?:<p[^>]*>\s*)?<img\b[^>]*>\s*(?:<\/p>)?/gi, "");
  out = out.replace(/(?:<p[^>]*>\s*)?<video\b[\s\S]*?<\/video>\s*(?:<\/p>)?/gi, "");
  return out.replace(/\n{3,}/g, "\n\n").trim();
}

function insertAfterFirstParagraph(html, block) {
  const idx = html.search(/<\/p>/i);
  if (idx >= 0) return `${html.slice(0, idx + 4)}\n\n${block}\n\n${html.slice(idx + 4)}`;
  return `${block}\n\n${html}`;
}

function insertIntoSection(html, sectionIndex, block) {
  const parts = String(html || "")
    .split(/(?=<h2\b)/i)
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length === 0) return `${block}\n\n${html}`;
  const i = Math.min(Math.max(0, sectionIndex), parts.length - 1);
  parts[i] = insertAfterFirstParagraph(parts[i], block);
  return parts.join("\n\n");
}

function wrapLinkLabel(sentence, linkLabel, url) {
  const idx = sentence.indexOf(linkLabel);
  if (idx < 0) throw new Error(`linkLabel not found in sentence: ${linkLabel}`);
  return `${escapeHtml(sentence.slice(0, idx))}<a href="${url}" target="_blank" rel="noopener">${escapeHtml(linkLabel)}</a>${escapeHtml(sentence.slice(idx + linkLabel.length))}`;
}

function applyHtml(originalHtml, match, photoAttachment, videoAttachment, guideAttachments) {
  let html = removeExistingContentMedia(originalHtml);
  html = insertIntoSection(
    html,
    match.photoSectionIndex || 0,
    buildFigureHtml(photoAttachment, match.photoAlt, match.photoCaption),
  );
  html = insertIntoSection(
    html,
    match.videoSectionIndex || 1,
    buildVideoHtml(videoAttachment, match.videoLabel || match.videoFile),
  );

  for (const g of match.guides || []) {
    const att = guideAttachments[g.file] || guideAttachments[g.path];
    if (!att?.url) throw new Error(`Missing uploaded guide for ${g.file}`);
    html = insertIntoSection(
      html,
      g.sectionIndex,
      `<p>${wrapLinkLabel(g.contextSentence, g.linkLabel, att.url)}</p>`,
    );
  }

  const imgs = countInContentImgs(html);
  const videos = countVideos(html);
  if (imgs !== 1) throw new Error(`Expected 1 in-content img, got ${imgs}`);
  if (videos !== 1) throw new Error(`Expected 1 in-content video, got ${videos}`);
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
  if (!payload?.ok) throw new Error(`wp_update_post failed for ${postId}: ${JSON.stringify(payload)}`);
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

async function verify(mcpUrl, auth, backup) {
  const result = await neoMcp(mcpUrl, auth, "neo-mcp_php", {
    operation: "run",
    arguments: {
      code: `
$types = ['post','service-area'];
$out = [];
foreach ($types as $pt) {
  if (!post_type_exists($pt)) continue;
  $posts = get_posts(['post_type'=>$pt,'post_status'=>'publish','numberposts'=>-1]);
  foreach ($posts as $p) {
    $c = $p->post_content;
    preg_match_all('/<img\\\\b[^>]*>/i', $c, $imgs);
    preg_match_all('/<figure\\\\b[^>]*\\\\bwp-block-video\\\\b[^>]*>[\\\\s\\\\S]*?<\\\\/figure>/i', $c, $vids);
    if (!count($vids[0])) {
      preg_match_all('/<video\\\\b[\\\\s\\\\S]*?<\\\\/video>/i', $c, $vids);
    }
    preg_match_all('/href=["\\']([^"\\']*\\\\.pdf[^"\\']*)["\\']/i', $c, $pdfs);
    preg_match_all('/_US_/i', $c, $us);
    $out[] = [
      'id' => $p->ID,
      'postType' => $pt,
      'slug' => $p->post_name,
      'imgs' => count($imgs[0]),
      'videos' => count($vids[0]),
      'pdfs' => $pdfs[1],
      'usMarkers' => count($us[0]),
    ];
  }
}
return $out;
`,
    },
  });
  const rows = Array.isArray(result) ? result : result?.return || [];
  const backupIds = new Set((backup.posts || []).map((p) => p.id));
  const issues = [];
  const pdfUrls = new Set();
  for (const row of rows) {
    if (!backupIds.has(row.id)) continue;
    if (row.imgs !== 1) issues.push(`${row.postType}/${row.slug}: imgs=${row.imgs}`);
    if (row.videos !== 1) issues.push(`${row.postType}/${row.slug}: videos=${row.videos}`);
    if (row.usMarkers > 0) issues.push(`${row.postType}/${row.slug}: has _US_ marker`);
    for (const u of row.pdfs || []) {
      if (String(u).includes(HOST) && /_CA_|Product_Specifications|Reference_Guide|Price_Guide/i.test(u)) {
        pdfUrls.add(u);
      }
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
    host: HOST,
    checked: [...backupIds].length,
    issues,
    pdfUrlChecks: urlChecks,
    rows: rows.filter((r) => backupIds.has(r.id)),
  };
  writeFileSync(VERIFY_PATH, `${JSON.stringify(report, null, 2)}\n`);
  if (issues.length) throw new Error(`Verification failed:\n${issues.slice(0, 30).join("\n")}`);
  console.log(`Verified ${report.checked} posts, ${pdfUrls.size} CA PDF URLs OK`);
  return report;
}

async function main() {
  if (!existsSync(PLAN_PATH)) throw new Error(`Missing ${PLAN_PATH}`);
  if (!existsSync(BACKUP_PATH)) throw new Error(`Missing ${BACKUP_PATH}`);
  const plan = JSON.parse(readFileSync(PLAN_PATH, "utf8"));
  const backup = JSON.parse(readFileSync(BACKUP_PATH, "utf8"));
  const site = loadSite(SEED_PATH, HOST);
  const auth = basicAuthHeader(site.username, site.appPassword);
  console.log(`Host=${HOST} plan posts=${plan.matches?.length || 0}`);

  if (VERIFY_ONLY) {
    await verify(site.mcpUrl, auth, backup);
    return;
  }

  const matches = SMOKE ? plan.matches.slice(0, 1) : plan.matches;
  if (!matches.length) throw new Error("No matches in plan");

  const workDir = join(tmpdir(), "neo-pulse-hd-blindswest");
  if (!existsSync(workDir)) mkdirSync(workDir, { recursive: true });

  const needed = new Map();
  for (const m of matches) {
    needed.set(m.photoPath, { path: m.photoPath, file: m.photoFile, kind: "photo", title: m.photoAlt });
    needed.set(m.videoPath, { path: m.videoPath, file: m.videoFile, kind: "video", title: m.videoLabel || m.videoFile });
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
    const videoAttachment = uploadMap.assets[m.videoPath];
    if (!photoAttachment?.url) throw new Error(`Missing photo upload for ${m.photoPath}`);
    if (!videoAttachment?.url) throw new Error(`Missing video upload for ${m.videoPath}`);
    if (!photoAttachment.meta?.width) {
      const metaResult = await neoMcp(site.mcpUrl, auth, "neo-mcp_php", {
        operation: "run",
        arguments: {
          code: `return wp_get_attachment_metadata(${Number(photoAttachment.id)});`,
        },
      });
      photoAttachment.meta = metaResult?.return || metaResult || {};
      uploadMap.assets[m.photoPath] = photoAttachment;
    }
    const guideAttachments = {};
    for (const g of m.guides || []) {
      const att = uploadMap.assets[g.path];
      if (!att?.url) throw new Error(`Missing guide upload ${g.path}`);
      guideAttachments[g.file] = att;
      guideAttachments[g.path] = att;
    }
    console.log(`update ${m.postType}/${m.slug}`);
    await updatePostContent(
      site.mcpUrl,
      auth,
      m.postId,
      applyHtml(original.content, m, photoAttachment, videoAttachment, guideAttachments),
    );
  }

  writeFileSync(UPLOAD_MAP_PATH, `${JSON.stringify(uploadMap, null, 2)}\n`);
  console.log("Flushing cache...");
  await flushCache(site.mcpUrl, auth);
  if (!SMOKE) await verify(site.mcpUrl, auth, backup);
  else console.log("Smoke complete. Re-run without --smoke for all posts.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
