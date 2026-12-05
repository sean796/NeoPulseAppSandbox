/**
 * Shared helpers for Blind Magic Hunter Douglas asset match/apply scripts.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { basename } from "node:path";

export const HOST = "blindmagic.com";
export const GH_OWNER = "neodigitalca";
export const GH_REPO = "hunter-douglas";
export const GH_BRANCH = "main";

export function loadSite(seedPath, host = HOST) {
  const seed = JSON.parse(readFileSync(seedPath, "utf8"));
  const sites = seed.sites || seed;
  const list = Array.isArray(sites)
    ? sites
    : Object.values(sites).filter((s) => s && typeof s === "object" && s.siteUrl);
  const site = list.find((s) => String(s.siteUrl || "").includes(host));
  if (!site?.username || !site?.appPassword) {
    throw new Error(`Missing credentials for ${host}`);
  }
  return {
    ...site,
    siteUrl: String(site.siteUrl).replace(/\/$/, ""),
    mcpUrl: `${String(site.siteUrl).replace(/\/$/, "")}/wp-json/neo-mcp/v1/mcp`,
  };
}

export function basicAuthHeader(username, appPassword) {
  return `Basic ${Buffer.from(`${username}:${appPassword}`, "utf8").toString("base64")}`;
}

export async function neoMcp(mcpUrl, auth, tool, argumentsObj) {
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
      params: { name: tool, arguments: argumentsObj },
    }),
  });
  const raw = await res.text();
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new Error(`Neo MCP non-JSON ${res.status}: ${raw.slice(0, 300)}`);
  }
  if (data.error) throw new Error(`Neo MCP error: ${JSON.stringify(data.error)}`);
  const text = (data.result?.content || [])
    .filter((c) => c.type === "text")
    .map((c) => c.text)
    .join("\n");
  if (data.result?.isError) throw new Error(`Neo MCP tool error: ${text.slice(0, 800)}`);
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

export function countBmWatch(html) {
  const m = String(html || "").match(/<figure\b[^>]*class=["'][^"']*\bbm-watch\b[^"']*["'][^>]*>/gi);
  return m ? m.length : 0;
}

export function countInContentImgs(html) {
  const withoutWatch = String(html || "").replace(
    /<figure\b[^>]*class=["'][^"']*\bbm-watch\b[^"']*["'][^>]*>[\s\S]*?<\/figure>/gi,
    " ",
  );
  const m = withoutWatch.match(/<img\b[^>]*>/gi);
  return m ? m.length : 0;
}

export function sanitizeUploadName(fileName) {
  const ext = (fileName.match(/\.[^.]+$/) || [""])[0].toLowerCase();
  const stem = fileName
    .replace(/\.[^.]+$/, "")
    .normalize("NFKD")
    .replace(/[^\w]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 120);
  return `${stem || "hd-asset"}${ext}`;
}

export function downloadGithubBlob(path, destFile) {
  const encoded = path
    .split("/")
    .map((p) => encodeURIComponent(p))
    .join("/");
  const raw = execFileSync(
    "gh",
    [
      "api",
      `repos/${GH_OWNER}/${GH_REPO}/contents/${encoded}?ref=${GH_BRANCH}`,
      "-H",
      "Accept: application/vnd.github.raw",
    ],
    { maxBuffer: 64 * 1024 * 1024, encoding: "buffer" },
  );
  writeFileSync(destFile, raw);
  return destFile;
}

export async function findExistingAttachment(mcpUrl, auth, fileName) {
  const phpFile = JSON.stringify(fileName);
  const result = await neoMcp(mcpUrl, auth, "neo-mcp_php", {
    operation: "run",
    arguments: {
      code: `
$needle = ${phpFile};
$q = new WP_Query([
  'post_type' => 'attachment',
  'post_status' => 'inherit',
  'posts_per_page' => 20,
  'meta_query' => [[
    'key' => '_wp_attached_file',
    'value' => $needle,
    'compare' => 'LIKE',
  ]],
]);
$out = [];
foreach ($q->posts as $p) {
  $file = (string) get_post_meta($p->ID, '_wp_attached_file', true);
  $out[] = [
    'id' => (int) $p->ID,
    'file' => $file,
    'url' => wp_get_attachment_url($p->ID),
    'title' => $p->post_title,
  ];
}
return $out;
`,
    },
  });
  const rows = result?.return || result || [];
  if (!Array.isArray(rows) || !rows.length) return null;
  const exact = rows.find(
    (r) => String(r.file || "").endsWith(`/${fileName}`) || String(r.file || "") === fileName,
  );
  return exact || null;
}

export async function uploadAsset(mcpUrl, auth, localPath, title) {
  const originalName = basename(localPath);
  const fileName = sanitizeUploadName(originalName);
  const existing = await findExistingAttachment(mcpUrl, auth, fileName);
  if (existing?.id && existing?.url) {
    const metaResult = await neoMcp(mcpUrl, auth, "neo-mcp_php", {
      operation: "run",
      arguments: {
        code: `return ['id'=>(int)${Number(existing.id)},'url'=>wp_get_attachment_url(${Number(existing.id)}),'meta'=>wp_get_attachment_metadata(${Number(existing.id)})];`,
      },
    });
    const payload = metaResult?.return || metaResult || {};
    return {
      id: Number(existing.id),
      url: payload.url || existing.url,
      meta: payload.meta || {},
      reused: true,
      fileName,
      originalName,
    };
  }

  const b64 = readFileSync(localPath).toString("base64");
  const remoteRel = `wp-content/uploads/neo-mcp-tmp/${fileName}`;
  await neoMcp(mcpUrl, auth, "neo-mcp_files", {
    operation: "write",
    arguments: { path: remoteRel, content: b64, base64: true },
  });

  const phpTitle = JSON.stringify(title || fileName);
  const phpRel = JSON.stringify(remoteRel);
  const phpName = JSON.stringify(fileName);
  const importResult = await neoMcp(mcpUrl, auth, "neo-mcp_php", {
    operation: "run",
    arguments: {
      code: `
require_once ABSPATH . 'wp-admin/includes/file.php';
require_once ABSPATH . 'wp-admin/includes/media.php';
require_once ABSPATH . 'wp-admin/includes/image.php';
$rel = ${phpRel};
$abs = trailingslashit(ABSPATH) . ltrim($rel, '/');
if (!file_exists($abs)) {
  return ['ok' => false, 'error' => 'missing temp file', 'abs' => $abs];
}
$bits = file_get_contents($abs);
if ($bits === false) {
  return ['ok' => false, 'error' => 'cannot read temp file'];
}
$upload = wp_upload_bits(${phpName}, null, $bits);
if (!empty($upload['error'])) {
  return ['ok' => false, 'error' => $upload['error']];
}
$filetype = wp_check_filetype(basename($upload['file']), null);
$attachment_id = wp_insert_attachment([
  'post_mime_type' => $filetype['type'],
  'post_title' => ${phpTitle},
  'post_content' => '',
  'post_status' => 'inherit',
], $upload['file']);
if (is_wp_error($attachment_id)) {
  return ['ok' => false, 'error' => $attachment_id->get_error_message()];
}
$meta = wp_generate_attachment_metadata($attachment_id, $upload['file']);
wp_update_attachment_metadata($attachment_id, $meta);
@unlink($abs);
return [
  'ok' => true,
  'id' => (int) $attachment_id,
  'url' => wp_get_attachment_url($attachment_id),
  'meta' => $meta,
];
`,
    },
  });
  const payload = importResult?.return || importResult;
  if (!payload?.ok || !payload?.id) {
    throw new Error(`wp_upload_bits failed for ${fileName}: ${JSON.stringify(payload).slice(0, 500)}`);
  }
  await neoMcp(mcpUrl, auth, "neo-mcp_files", {
    operation: "delete",
    arguments: { path: remoteRel, confirm: true },
  }).catch(() => null);
  return {
    id: Number(payload.id),
    url: payload.url,
    meta: payload.meta || {},
    reused: false,
    fileName,
    originalName,
  };
}
