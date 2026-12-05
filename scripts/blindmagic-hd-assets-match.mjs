/**
 * Back up published posts and match each to 1 HD photo + 0-3 PDF guides.
 *
 * Usage:
 *   node scripts/blindmagic-hd-assets-match.mjs
 *   node scripts/blindmagic-hd-assets-match.mjs --host=intheshadeflorida.com
 *   node scripts/blindmagic-hd-assets-match.mjs --host=interiorsbylaura.com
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
const HOST_ARG = process.argv.find((a) => a.startsWith("--host="));
const HOST = (HOST_ARG ? HOST_ARG.slice("--host=".length) : "blindmagic.com")
  .replace(/^https?:\/\//, "")
  .replace(/^www\./, "")
  .split("/")[0];
const SITE_SLUG = HOST.replace(/\./g, "-");
const MODEL =
  process.env.OPENROUTER_MODEL?.trim() ||
  process.env.NEO_PULSE_AGENT_RESEARCH_MODEL?.trim() ||
  "google/gemini-3.8-flash";

function brandForHost(host) {
  if (host.includes("blindmagic")) return "Blind Magic (Edmonton)";
  if (host.includes("intheshade")) return "In the Shade (Stuart / Treasure Coast, Florida)";
  if (host.includes("interiorsbylaura")) return "Interiors by Laura (Jupiter, Florida)";
  return host;
}

function isUsaHost(host) {
  return host.includes("intheshade") || host.includes("interiorsbylaura") || host.includes("lindseyblinds") || host.includes("eliteshadings") || host.includes("shutterspot") || host.includes("superiorblinds") || host.includes("dminteriors");
}

function loadDotEnv() {
  const envPath = join(ROOT, ".env");
  if (!existsSync(envPath)) return {};
  const out = {};
  for (const line of readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const eq = t.indexOf("=");
    if (eq < 1) continue;
    let v = t.slice(eq + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    out[t.slice(0, eq).trim()] = v;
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
  const sites = seed.sites || seed;
  const list = Array.isArray(sites)
    ? sites
    : Object.values(sites).filter((s) => s && typeof s === "object" && s.siteUrl);
  const site = list.find((s) => String(s.siteUrl || "").includes(HOST));
  if (!site?.username || !site?.appPassword) {
    throw new Error(`Missing credentials for ${HOST}`);
  }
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

function countBmWatch(html) {
  const m = String(html || "").match(/<figure\b[^>]*class=["'][^"']*\bbm-watch\b[^"']*["'][^>]*>/gi);
  return m ? m.length : 0;
}

function countInContentImgs(html) {
  const withoutWatch = String(html || "").replace(
    /<figure\b[^>]*class=["'][^"']*\bbm-watch\b[^"']*["'][^>]*>[\s\S]*?<\/figure>/gi,
    " ",
  );
  const m = withoutWatch.match(/<img\b[^>]*>/gi);
  return m ? m.length : 0;
}

function splitSections(html) {
  const parts = String(html || "")
    .split(/(?=<h2\b)/i)
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length === 0) return [String(html || "")];
  return parts;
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
  const result = await neoMcp(mcpUrl, auth, "neo-mcp_php", {
    operation: "run",
    arguments: {
      code: `
$posts = get_posts(['post_type'=>'post','post_status'=>'publish','numberposts'=>-1,'orderby'=>'date','order'=>'DESC']);
$out = [];
foreach ($posts as $p) {
  $out[] = [
    'id' => $p->ID,
    'slug' => $p->post_name,
    'title' => $p->post_title,
    'link' => get_permalink($p),
    'content' => $p->post_content,
    'date' => $p->post_date,
  ];
}
return $out;
`,
    },
  });
  const posts = Array.isArray(result)
    ? result
    : Array.isArray(result?.return)
      ? result.return
      : Array.isArray(result?.posts)
        ? result.posts
        : null;
  if (!Array.isArray(posts) || posts.length === 0) {
    throw new Error(`No published posts returned: ${JSON.stringify(result).slice(0, 300)}`);
  }
  return posts;
}

function systemPrompt(brand) {
  return `You match ${brand} blog posts to Hunter Douglas assets.
Return JSON only with this shape:
{
  "photoId": "C001",
  "photoAlt": "short alt text",
  "photoCaption": "short caption, no links",
  "photoSectionIndex": 0,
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
- photoId must be exactly one id from the photo catalog (C### for Canada Web Compressed, U### for USA Web Compressed). Never invent ids.
- Prefer a photo whose product line or room matches the post topic.
- Avoid photoIds listed in alreadyUsedPhotoIds unless no other fitting photo exists for that product line.
- photoSectionIndex is 0-based against the provided sections array. Prefer the first body section after the intro when possible. Keep 0 if only one section.
- guides: 0 to 3 items. Empty array is correct when no Hunter Douglas PDF helps this post.
- Prefer Product Specifications Guides and Reference Guides. Use Price Guides only for pricing, quote, or cost posts.
- Never dump many guides. Never invent guideId values.
- guide sectionIndex must exist in sections. Put the guide near the related section.
- contextSentence must be plain English, one sentence, and include the exact linkLabel text so code can wrap that phrase in an anchor.
- No em dashes. No synonym padding. No unrelated captions.`;
}

async function matchPost(apiKey, brand, post, photoCatalog, guideCatalog, alreadyUsedPhotoIds) {
  const sections = splitSections(post.content).map((html, index) => ({
    index,
    text: stripHtml(html).slice(0, 900),
  }));
  const user = {
    brand,
    post: {
      id: post.id,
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
      region: p.region,
      label: p.label,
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
      "X-Title": `NEO Pulse ${brand} HD assets`,
    },
    body: JSON.stringify({
      model: MODEL,
      temperature: 0.1,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: systemPrompt(brand) },
        {
          role: "user",
          content: `${JSON.stringify(user)}\n\nReturn only the JSON object.`,
        },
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
  const guideById = new Map(guideCatalog.map((g) => [g.id, g]));
  const photoId = String(raw.photoId || "").trim();
  if (!photoById.has(photoId)) {
    throw new Error(`Post ${post.id}: unknown photoId ${photoId}`);
  }
  const maxSection = Math.max(0, sections.length - 1);
  let photoSectionIndex = Number(raw.photoSectionIndex);
  if (!Number.isFinite(photoSectionIndex) || photoSectionIndex < 0 || photoSectionIndex > maxSection) {
    photoSectionIndex = 0;
  }
  const guidesRaw = Array.isArray(raw.guides) ? raw.guides : [];
  if (guidesRaw.length > 3) {
    throw new Error(`Post ${post.id}: too many guides (${guidesRaw.length})`);
  }
  const guides = [];
  for (const g of guidesRaw) {
    const guideId = String(g.guideId || "").trim();
    if (!guideById.has(guideId)) {
      throw new Error(`Post ${post.id}: unknown guideId ${guideId}`);
    }
    const linkLabel = String(g.linkLabel || "").trim();
    const contextSentence = String(g.contextSentence || "").trim();
    if (!linkLabel || !contextSentence) {
      throw new Error(`Post ${post.id}: guide ${guideId} missing linkLabel/contextSentence`);
    }
    if (!contextSentence.includes(linkLabel)) {
      throw new Error(`Post ${post.id}: guide ${guideId} contextSentence must include linkLabel`);
    }
    let sectionIndex = Number(g.sectionIndex);
    if (!Number.isFinite(sectionIndex) || sectionIndex < 0 || sectionIndex > maxSection) {
      sectionIndex = photoSectionIndex;
    }
    guides.push({
      guideId,
      path: guideById.get(guideId).path,
      file: guideById.get(guideId).file,
      type: guideById.get(guideId).type,
      label: guideById.get(guideId).label,
      linkLabel,
      contextSentence,
      sectionIndex,
    });
  }

  const photo = photoById.get(photoId);
  return {
    postId: post.id,
    slug: post.slug,
    title: post.title,
    link: post.link,
    photoId,
    photoPath: photo.path,
    photoFile: photo.file,
    photoAlt: String(raw.photoAlt || photo.label).trim(),
    photoCaption: String(raw.photoCaption || photo.label).trim(),
    photoSectionIndex,
    guides,
    rationale: String(raw.rationale || "").trim(),
    sectionCount: sections.length,
    bmWatchBefore: countBmWatch(post.content),
    imgBefore: countInContentImgs(post.content),
  };
}

async function main() {
  if (!existsSync(MANIFEST_PATH)) {
    throw new Error(`Missing ${MANIFEST_PATH}. Run scripts/hd-repo-survey-readme.mjs first.`);
  }
  if (!existsSync(OUT_DIR)) mkdirSync(OUT_DIR, { recursive: true });
  const manifest = JSON.parse(readFileSync(MANIFEST_PATH, "utf8"));
  const brand = brandForHost(HOST);
  const usa = isUsaHost(HOST);
  const photoCatalog = usa
    ? manifest.photoCatalogUsa || []
    : manifest.photoCatalogCa || manifest.photoCatalog || [];
  const guideCatalog = usa
    ? manifest.guideCatalogUsa || manifest.guideCatalog || []
    : manifest.guideCatalogCa || manifest.guideCatalog || [];
  if (!photoCatalog.length || !guideCatalog.length) {
    throw new Error("Manifest missing photoCatalog/guideCatalog");
  }

  const site = loadSite();
  const auth = basicAuthHeader(site.username, site.appPassword);
  const apiKey = loadOpenRouterKey();
  console.log(`Host=${HOST} brand=${brand} region=${usa ? "USA" : "CA"} photos=${photoCatalog.length}`);
  console.log(`Fetching posts from ${site.siteUrl}...`);
  const posts = await fetchPosts(site.mcpUrl, auth);
  console.log(`Posts: ${posts.length}`);

  const backupPath = join(OUT_DIR, `${SITE_SLUG}-blogs-backup.json`);
  writeFileSync(
    backupPath,
    `${JSON.stringify(
      {
        backedUpAt: new Date().toISOString(),
        siteUrl: site.siteUrl,
        host: HOST,
        posts: posts.map((p) => ({
          id: p.id,
          slug: p.slug,
          title: p.title,
          link: p.link,
          date: p.date,
          content: p.content,
          bmWatch: countBmWatch(p.content),
          imgs: countInContentImgs(p.content),
        })),
      },
      null,
      2,
    )}\n`,
    "utf8",
  );
  console.log(`Wrote ${backupPath}`);

  const matches = [];
  const used = [];
  for (let i = 0; i < posts.length; i++) {
    const post = posts[i];
    process.stdout.write(`[${i + 1}/${posts.length}] ${post.slug}... `);
    const match = await matchPost(apiKey, brand, post, photoCatalog, guideCatalog, used);
    matches.push(match);
    used.push(match.photoId);
    console.log(`${match.photoId} guides=${match.guides.length}`);
  }

  const uniquePhotos = new Set(matches.map((m) => m.photoId));
  const plan = {
    matchedAt: new Date().toISOString(),
    model: MODEL,
    siteUrl: site.siteUrl,
    host: HOST,
    region: usa ? "USA" : "CA",
    postCount: matches.length,
    uniquePhotoCount: uniquePhotos.size,
    matches,
  };
  const planPath = join(OUT_DIR, `${SITE_SLUG}-match-plan.json`);
  writeFileSync(planPath, `${JSON.stringify(plan, null, 2)}\n`, "utf8");
  console.log(`Wrote ${planPath}`);
  console.log(`Unique photos: ${uniquePhotos.size}/${matches.length}`);
  const overGuides = matches.filter((m) => m.guides.length > 3);
  if (overGuides.length) throw new Error(`Guides over cap on ${overGuides.length} posts`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
