/**
 * Grade live In The Shade WordPress blog posts out of 10 via OpenRouter (google/gemini-4-neon)
 * and write a CSV report to exports/.
 *
 * Usage:
 *   node scripts/grade-intheshade-posts-neon.mjs
 *   node scripts/grade-intheshade-posts-neon.mjs --posts=4766,5467,4758
 *   node scripts/grade-intheshade-posts-neon.mjs --posts=4766,5467,4758 --out=exports/custom.csv
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SEED_PATH = join(ROOT, "src/components/integrations/default-properties-seed.json");
const APP_SECRETS_PHP = join(
  ROOT,
  "wordpress-plugins/neo-pulse-app/includes/neo-pulse-app-secrets.php",
);
const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";
const MODEL = process.env.OPENROUTER_MODEL?.trim() || "google/gemini-4-neon";
const DEFAULT_POST_IDS = [6176, 6171, 4777, 4766, 5467, 4758];
const SITE_HOST = "intheshadeflorida.com";

const SYSTEM_PROMPT = `Give this HTML article an AISEO grade out of 10 (1 decimal, e.g. 8.8) for AI search engines (ChatGPT Search, Perplexity, Google AI Overviews) and local SEO.

Return valid JSON only:
{
  "overall_score": number (0 to 10, 1 decimal),
  "summary": "1-2 short sentences on its AISEO strength"
}`;

function parseArgs(argv) {
  let postIds = DEFAULT_POST_IDS;
  let outFile = "";
  for (const arg of argv) {
    if (arg.startsWith("--posts=")) {
      const parsed = arg
        .slice("--posts=".length)
        .split(",")
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isInteger(n) && n > 0);
      if (parsed.length === 0) throw new Error("No valid numeric post IDs in --posts=");
      postIds = parsed;
    } else if (arg.startsWith("--out=")) {
      outFile = arg.slice("--out=".length).trim();
    }
  }
  const today = new Date().toISOString().slice(0, 10);
  const outPath = outFile
    ? resolve(ROOT, outFile)
    : join(ROOT, "exports", `in-the-shade-gemini-4-neon-grades-${today}.csv`);
  return { postIds, outPath };
}

function loadOpenRouterKey() {
  const fromEnv =
    process.env.OPENROUTER_API_KEY?.trim() ||
    process.env.OPEN_ROUTER_API_KEY?.trim() ||
    process.env.VITE_OPENROUTER_API_KEY?.trim();
  if (fromEnv) return fromEnv;

  if (existsSync(APP_SECRETS_PHP)) {
    const src = readFileSync(APP_SECRETS_PHP, "utf8");
    const m = src.match(/define\(\s*'NEO_PULSE_APP_OPENROUTER_API_KEY',\s*'((?:\\'|[^'])*)'/);
    if (m?.[1]) return m[1].replace(/\\'/g, "'").trim();
  }
  throw new Error("OPENROUTER_API_KEY not found in env or neo-pulse-app-secrets.php");
}

function loadInTheShadeSite() {
  const seed = JSON.parse(readFileSync(SEED_PATH, "utf8"));
  const list = Array.isArray(seed)
    ? seed
    : Array.isArray(seed.sites)
      ? seed.sites
      : Object.values(seed).filter((s) => s && typeof s === "object" && s.siteUrl);
  const site = list.find((s) => String(s.siteUrl || "").includes(SITE_HOST));
  if (!site?.siteUrl || !site?.username || !site?.appPassword) {
    throw new Error(`Missing In The Shade credentials in ${SEED_PATH}`);
  }
  return {
    siteUrl: String(site.siteUrl).replace(/\/+$/, ""),
    username: String(site.username),
    appPassword: String(site.appPassword),
  };
}

async function fetchLivePost(site, postId) {
  const auth = Buffer.from(`${site.username}:${site.appPassword}`).toString("base64");
  const url = `${site.siteUrl}/wp-json/wp/v2/posts/${postId}?context=edit`;
  const res = await fetch(url, {
    headers: { Authorization: `Basic ${auth}`, Accept: "application/json" },
  });
  if (!res.ok) {
    throw new Error(`WordPress GET post ${postId} failed: HTTP ${res.status}`);
  }
  const post = await res.json();
  const title = post.title?.raw || post.title?.rendered || "";
  const excerpt = post.excerpt?.raw || post.excerpt?.rendered || "";
  const html = post.content?.raw || post.content?.rendered || "";
  const plainText = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  const wordCount = plainText ? plainText.split(" ").length : 0;
  return {
    postId,
    title: title.trim(),
    url: String(post.link || "").trim(),
    slug: String(post.slug || "").trim(),
    modifiedGmt: String(post.modified_gmt || "").trim(),
    excerpt: excerpt.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(),
    wordCount,
    html,
  };
}

function parseGradeJson(rawContent, postId) {
  const trimmed = String(rawContent || "").trim();
  const jsonText = trimmed.startsWith("```")
    ? trimmed.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim()
    : trimmed;
  let data;
  try {
    data = JSON.parse(jsonText);
  } catch (err) {
    throw new Error(`Invalid JSON from ${MODEL} for post ${postId}: ${err.message}`);
  }
  const score = Number(data.overall_score);
  if (!Number.isFinite(score) || score < 0 || score > 10) {
    throw new Error(`Invalid overall_score (${data.overall_score}) for post ${postId}`);
  }
  const summary = typeof data.summary === "string" ? data.summary.replace(/\u2014/g, " - ").replace(/\s+/g, " ").trim() : "";
  if (!summary) {
    throw new Error(`Missing summary for post ${postId}`);
  }
  return {
    overall_score: Number(score.toFixed(1)),
    summary,
  };
}

async function gradePostWithNeon(apiKey, post) {
  const userMessage = [
    `Post ID: ${post.postId}`,
    `Title: ${post.title}`,
    `URL: ${post.url}`,
    `Last Modified (GMT): ${post.modifiedGmt}`,
    `Word Count: ${post.wordCount}`,
    `Excerpt: ${post.excerpt}`,
    "",
    "LIVE PUBLISHED HTML:",
    post.html,
  ].join("\n");

  const res = await fetch(OPENROUTER_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "HTTP-Referer": "https://neodigital.ca",
      "X-Title": "Neo Pulse Blog Grader",
    },
    body: JSON.stringify({
      model: MODEL,
      temperature: 0.2,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: userMessage },
      ],
    }),
  });

  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`OpenRouter ${MODEL} failed for post ${post.postId} (HTTP ${res.status}): ${errBody}`);
  }
  const payload = await res.json();
  const content = payload?.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error(`OpenRouter ${MODEL} returned empty content for post ${post.postId}`);
  }
  return {
    modelReturned: payload?.model || MODEL,
    grade: parseGradeJson(content, post.postId),
  };
}

function csvCell(value) {
  const s = String(value ?? "");
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function writeCsvReport(outPath, rows) {
  const headers = [
    "post_id",
    "title",
    "url",
    "modified_gmt",
    "word_count",
    "model",
    "aiseo_grade_out_of_10",
    "summary",
  ];
  const lines = [headers.join(",")];
  for (const r of rows) {
    lines.push(
      [
        r.postId,
        r.title,
        r.url,
        r.modifiedGmt,
        r.wordCount,
        r.modelReturned,
        r.grade.overall_score,
        r.grade.summary,
      ]
        .map(csvCell)
        .join(","),
    );
  }
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, lines.join("\r\n") + "\r\n", "utf8");
}

async function main() {
  const { postIds, outPath } = parseArgs(process.argv.slice(2));
  const apiKey = loadOpenRouterKey();
  const site = loadInTheShadeSite();

  console.log(`Grading ${postIds.length} In The Shade post(s) with ${MODEL}...`);
  const posts = await Promise.all(postIds.map((id) => fetchLivePost(site, id)));
  const results = await Promise.all(
    posts.map(async (post) => {
      const { modelReturned, grade } = await gradePostWithNeon(apiKey, post);
      return { ...post, modelReturned, grade };
    }),
  );

  writeCsvReport(outPath, results);
  console.log(`Wrote CSV: ${outPath}`);
  for (const r of results) {
    console.log(
      `#${r.postId} | ${r.grade.overall_score}/10 | ${r.title} | ${r.grade.summary}`,
    );
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
