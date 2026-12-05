/**
 * Match Blind West (Canada) blogs + service-area posts to 1 CA photo, 1 HD video, 0-3 CA guides.
 *
 * Usage:
 *   node scripts/blindswest-hd-assets-match.mjs
 *   node scripts/blindswest-hd-assets-match.mjs --limit=5
 */
import { createRequire } from "node:module";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { openRouterKey } = require("./load-root-openrouter-env.cjs");

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = join(ROOT, "test-output");
const SEED_PATH = join(ROOT, "src/components/integrations/default-properties-seed.json");
const MANIFEST_PATH = join(OUT_DIR, "hd-asset-manifest.json");
const DATA_ROOT =
  process.env.NEO_PULSE_DATA_DIR ||
  "C:\\Users\\Sean Craig\\wpstaging\\sites\\neopulse.local\\data\\php\\neo-pulse-data";
const MANAGER_SETTINGS_PATH = join(DATA_ROOT, "manager-settings.json");
const EMAIL_KEYS_PATH = join(DATA_ROOT, "email-worker-keys.json");
const HOST = "blindswest.ca";
const SITE_SLUG = "blindswest-ca";
const POST_TYPES = ["post", "service-area"];
const BRAND = "Blinds West (Calgary, Alberta)";
const MODEL =
  process.env.OPENROUTER_MODEL?.trim() ||
  process.env.NEO_PULSE_AGENT_RESEARCH_MODEL?.trim() ||
  "google/gemini-3.8-flash";
const LIMIT_ARG = process.argv.find((a) => a.startsWith("--limit="));
const LIMIT = LIMIT_ARG ? Number(LIMIT_ARG.slice("--limit=".length)) : 0;

function loadDotEnv() {
  const envPath = join(ROOT, ".env");
  if (!existsSync(envPath)) return {};
  const out = {};
  for (const line of readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!m) continue;
    out[m[1]] = m[2].replace(/^["']|["']$/g, "").trim();
  }
  return out;
}

function loadOpenRouterKey() {
  const dotenv = loadDotEnv();
  const fromEnv =
    process.env.OPENROUTER_API_KEY?.trim() ||
    process.env.OPEN_ROUTER_API_KEY?.trim() ||
    process.env.VITE_OPENROUTER_API_KEY?.trim() ||
    dotenv.OPENROUTER_API_KEY?.trim() ||
    dotenv.OPEN_ROUTER_API_KEY?.trim() ||
    dotenv.VITE_OPENROUTER_API_KEY?.trim() ||
    (typeof openRouterKey === "string" ? openRouterKey.trim() : "");
  if (fromEnv) return fromEnv;
  if (existsSync(EMAIL_KEYS_PATH)) {
    const keys = JSON.parse(readFileSync(EMAIL_KEYS_PATH, "utf8"));
    const k = String(keys.openRouterApiKey || "").trim();
    if (k) return k;
  }
  if (existsSync(MANAGER_SETTINGS_PATH)) {
    const mgr = JSON.parse(readFileSync(MANAGER_SETTINGS_PATH, "utf8"));
    const k = String(mgr?.snapshot?.keys?.["openrouter-api-key"] || "").trim();
    if (k) return k;
  }
  throw new Error("OPENROUTER_API_KEY is required");
}

function loadSite() {
  const seed = JSON.parse(readFileSync(SEED_PATH, "utf8"));
  const site = (seed.sites || []).find((s) => String(s.siteUrl || "").includes(HOST));
  if (!site?.username || !site?.appPassword) throw new Error(`Missing credentials for ${HOST}`);
  return {
    ...site,
    siteUrl: String(site.siteUrl).replace(/\/$/, ""),
    mcpUrl: `${String(site.siteUrl).replace(/\/$/, "")}/wp-json/neo-mcp/v1/mcp`,
  };
}

function basicAuthHeader(username, appPassword) {
  return `Basic ${Buffer.from(`${username}:${appPassword}`, "utf8").toString("base64")}`;
}

function stripHtml(html) {
  return String(html || "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function countInContentImgs(html) {
  const m = String(html || "").match(/<img\b[^>]*>/gi);
  return m ? m.length : 0;
}

function countVideos(html) {
  const m = String(html || "").match(/<video\b|<figure\b[^>]*\bwp-block-video\b|<iframe\b[^>]*(youtube|vimeo)/gi);
  return m ? m.length : 0;
}

function splitSections(html) {
  const parts = String(html || "")
    .split(/(?=<h2\b)/i)
    .map((s) => s.trim())
    .filter(Boolean);
  return parts.length ? parts : [String(html || "")];
}

async function neoMcp(mcpUrl, auth, tool, argumentsObj) {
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
  if (data.result?.isError) throw new Error(`Neo MCP tool error: ${text.slice(0, 500)}`);
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

async function fetchPosts(mcpUrl, auth) {
  const typesPhp = JSON.stringify(POST_TYPES);
  const result = await neoMcp(mcpUrl, auth, "neo-mcp_php", {
    operation: "run",
    arguments: {
      code: `
$types = ${typesPhp};
$out = [];
foreach ($types as $pt) {
  if (!post_type_exists($pt)) continue;
  $posts = get_posts([
    'post_type' => $pt,
    'post_status' => 'publish',
    'numberposts' => -1,
    'orderby' => 'date',
    'order' => 'DESC',
  ]);
  foreach ($posts as $p) {
    $out[] = [
      'id' => $p->ID,
      'postType' => $pt,
      'slug' => $p->post_name,
      'title' => $p->post_title,
      'link' => get_permalink($p),
      'content' => $p->post_content,
      'date' => $p->post_date,
    ];
  }
}
return $out;
`,
    },
  });
  const posts = Array.isArray(result) ? result : result?.return;
  if (!Array.isArray(posts) || !posts.length) {
    throw new Error(`No posts returned: ${JSON.stringify(result).slice(0, 300)}`);
  }
  return posts;
}

function buildVideoCatalog(manifest) {
  const videos = manifest.videos || [];
  return videos.map((v, i) => ({
    id: `V${String(i + 1).padStart(2, "0")}`,
    path: v.path,
    file: v.file,
    label: String(v.file || "")
      .replace(/\.mp4$/i, "")
      .replace(/\s*-\s*/g, " ")
      .trim(),
    size: v.size,
  }));
}

function systemPrompt() {
  return `You match ${BRAND} WordPress posts (blogs and service-area pages) to Hunter Douglas Canada assets.
Return JSON only:
{
  "photoId": "C001",
  "photoAlt": "short alt text",
  "photoCaption": "short caption, no links",
  "photoSectionIndex": 0,
  "videoId": "V01",
  "videoSectionIndex": 1,
  "guides": [
    {
      "guideId": "G01",
      "linkLabel": "short link label",
      "contextSentence": "one sentence that includes the link label naturally",
      "sectionIndex": 1
    }
  ],
  "rationale": "one short sentence"
}

Rules:
- photoId must be exactly one id from the photo catalog (C### Canada Web Compressed). Never invent ids.
- Prefer a photo whose product line or room matches the post topic. For service-area posts, match the product named in the title when present.
- Avoid photoIds listed in alreadyUsedPhotoIds unless no other fitting photo exists.
- videoId must be exactly one id from the video catalog. Pick the closest product/topic match. Videos may be reused across posts.
- photoSectionIndex / videoSectionIndex are 0-based against sections. Prefer early body sections. Keep video in a different section from the photo when multiple sections exist.
- guides: 0 to 3 items. Empty array is correct when no PDF helps.
- Prefer Product Specifications Guides and Reference Guides. Use Price Guides only for pricing/cost posts.
- Prefer Canada (_CA_) guides only. Never invent guideId values.
- contextSentence must include the exact linkLabel text.
- No em dashes. No unrelated captions.`;
}

async function matchPost(apiKey, post, photoCatalog, videoCatalog, guideCatalog, alreadyUsedPhotoIds) {
  const sections = splitSections(post.content).map((html, index) => ({
    index,
    text: stripHtml(html).slice(0, 900),
  }));
  const user = {
    brand: BRAND,
    post: {
      id: post.id,
      postType: post.postType,
      slug: post.slug,
      title: post.title,
      text: stripHtml(`${post.title}. ${post.content}`).slice(0, 9000),
    },
    sections,
    alreadyUsedPhotoIds,
    photoCatalog: photoCatalog.map((p) => ({
      id: p.id,
      product: p.product,
      category: p.category,
      subcategory: p.subcategory,
      label: p.label,
    })),
    videoCatalog: videoCatalog.map((v) => ({
      id: v.id,
      label: v.label,
      file: v.file,
    })),
    guideCatalog: guideCatalog.map((g) => ({
      id: g.id,
      type: g.type,
      label: g.label,
      file: g.file,
    })),
  };

  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "HTTP-Referer": "https://neodigital.ca/neo-pulse/",
      "X-Title": "NEO Pulse Blinds West HD assets",
    },
    body: JSON.stringify({
      model: MODEL,
      temperature: 0.1,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: systemPrompt() },
        { role: "user", content: `${JSON.stringify(user)}\n\nReturn only the JSON object.` },
      ],
    }),
  });
  const body = await res.text();
  if (!res.ok) throw new Error(`OpenRouter ${res.status}: ${body.slice(0, 400)}`);
  const parsed = JSON.parse(body);
  const content = parsed?.choices?.[0]?.message?.content;
  const raw = typeof content === "string" ? JSON.parse(content) : content;
  if (!raw || typeof raw !== "object") throw new Error(`Empty match for post ${post.id}`);

  const photoById = new Map(photoCatalog.map((p) => [p.id, p]));
  const videoById = new Map(videoCatalog.map((v) => [v.id, v]));
  const guideById = new Map(guideCatalog.map((g) => [g.id, g]));
  const photoId = String(raw.photoId || "").trim();
  const videoId = String(raw.videoId || "").trim();
  if (!photoById.has(photoId)) throw new Error(`Post ${post.id}: unknown photoId ${photoId}`);
  if (!videoById.has(videoId)) throw new Error(`Post ${post.id}: unknown videoId ${videoId}`);

  const maxSection = Math.max(0, sections.length - 1);
  let photoSectionIndex = Number(raw.photoSectionIndex);
  if (!Number.isFinite(photoSectionIndex) || photoSectionIndex < 0 || photoSectionIndex > maxSection) {
    photoSectionIndex = 0;
  }
  let videoSectionIndex = Number(raw.videoSectionIndex);
  if (!Number.isFinite(videoSectionIndex) || videoSectionIndex < 0 || videoSectionIndex > maxSection) {
    videoSectionIndex = Math.min(1, maxSection);
  }
  if (videoSectionIndex === photoSectionIndex && maxSection > 0) {
    videoSectionIndex = photoSectionIndex === 0 ? 1 : 0;
  }

  const guidesRaw = Array.isArray(raw.guides) ? raw.guides : [];
  if (guidesRaw.length > 3) throw new Error(`Post ${post.id}: too many guides`);
  const guides = [];
  for (const g of guidesRaw) {
    const guideId = String(g.guideId || "").trim();
    if (!guideById.has(guideId)) throw new Error(`Post ${post.id}: unknown guideId ${guideId}`);
    const linkLabel = String(g.linkLabel || "").trim();
    const contextSentence = String(g.contextSentence || "").trim();
    if (!linkLabel || !contextSentence) throw new Error(`Post ${post.id}: guide missing label/sentence`);
    if (!contextSentence.includes(linkLabel)) {
      throw new Error(`Post ${post.id}: contextSentence must include linkLabel`);
    }
    let sectionIndex = Number(g.sectionIndex);
    if (!Number.isFinite(sectionIndex) || sectionIndex < 0 || sectionIndex > maxSection) {
      sectionIndex = photoSectionIndex;
    }
    const guide = guideById.get(guideId);
    guides.push({
      guideId,
      path: guide.path,
      file: guide.file,
      type: guide.type,
      label: guide.label,
      linkLabel,
      contextSentence,
      sectionIndex,
    });
  }

  const photo = photoById.get(photoId);
  const video = videoById.get(videoId);
  return {
    postId: post.id,
    postType: post.postType,
    slug: post.slug,
    title: post.title,
    link: post.link,
    photoId,
    photoPath: photo.path,
    photoFile: photo.file,
    photoAlt: String(raw.photoAlt || photo.label).trim(),
    photoCaption: String(raw.photoCaption || photo.label).trim(),
    photoSectionIndex,
    videoId,
    videoPath: video.path,
    videoFile: video.file,
    videoLabel: video.label,
    videoSectionIndex,
    guides,
    rationale: String(raw.rationale || "").trim(),
    sectionCount: sections.length,
    imgBefore: countInContentImgs(post.content),
    videoBefore: countVideos(post.content),
  };
}

async function main() {
  if (!existsSync(MANIFEST_PATH)) {
    throw new Error(`Missing ${MANIFEST_PATH}. Run scripts/hd-repo-survey-readme.mjs first.`);
  }
  if (!existsSync(OUT_DIR)) mkdirSync(OUT_DIR, { recursive: true });
  const manifest = JSON.parse(readFileSync(MANIFEST_PATH, "utf8"));
  const photoCatalog = manifest.photoCatalogCa || [];
  const guideCatalog = manifest.guideCatalogCa || manifest.guideCatalog || [];
  const videoCatalog = buildVideoCatalog(manifest);
  if (!photoCatalog.length || !guideCatalog.length || !videoCatalog.length) {
    throw new Error("Manifest missing photoCatalogCa/guideCatalogCa/videos");
  }

  const site = loadSite();
  const auth = basicAuthHeader(site.username, site.appPassword);
  const apiKey = loadOpenRouterKey();
  console.log(
    `Host=${HOST} brand=${BRAND} photos=${photoCatalog.length} videos=${videoCatalog.length} guides=${guideCatalog.length}`,
  );
  let posts = await fetchPosts(site.mcpUrl, auth);
  if (LIMIT > 0) posts = posts.slice(0, LIMIT);
  console.log(`Posts: ${posts.length} (types=${POST_TYPES.join(",")})`);

  const backupPath = join(OUT_DIR, `${SITE_SLUG}-blogs-backup.json`);
  writeFileSync(
    backupPath,
    `${JSON.stringify(
      {
        backedUpAt: new Date().toISOString(),
        siteUrl: site.siteUrl,
        host: HOST,
        postTypes: POST_TYPES,
        posts: posts.map((p) => ({
          id: p.id,
          postType: p.postType,
          slug: p.slug,
          title: p.title,
          link: p.link,
          date: p.date,
          content: p.content,
          imgs: countInContentImgs(p.content),
          videos: countVideos(p.content),
        })),
      },
      null,
      2,
    )}\n`,
  );
  console.log(`Wrote ${backupPath}`);

  const matches = [];
  const usedPhotos = [];
  for (let i = 0; i < posts.length; i++) {
    const post = posts[i];
    process.stdout.write(`[${i + 1}/${posts.length}] ${post.postType}/${post.slug}... `);
    const match = await matchPost(apiKey, post, photoCatalog, videoCatalog, guideCatalog, usedPhotos);
    matches.push(match);
    usedPhotos.push(match.photoId);
    console.log(`${match.photoId} ${match.videoId} guides=${match.guides.length}`);
  }

  const plan = {
    matchedAt: new Date().toISOString(),
    model: MODEL,
    siteUrl: site.siteUrl,
    host: HOST,
    region: "CA",
    postTypes: POST_TYPES,
    postCount: matches.length,
    uniquePhotoCount: new Set(matches.map((m) => m.photoId)).size,
    uniqueVideoCount: new Set(matches.map((m) => m.videoId)).size,
    matches,
  };
  const planPath = join(OUT_DIR, `${SITE_SLUG}-match-plan.json`);
  writeFileSync(planPath, `${JSON.stringify(plan, null, 2)}\n`);
  console.log(`Wrote ${planPath}`);
  console.log(`Unique photos: ${plan.uniquePhotoCount}/${matches.length}; unique videos: ${plan.uniqueVideoCount}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
