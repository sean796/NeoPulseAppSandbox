/**
 * Sitemap discovery, live HTML JSON-LD extraction, and Neo MCP site-state snapshot.
 */
import { callNeoMcp } from "./lib-env.mjs";

const USER_AGENT = "NeoPulseSchemaAudit/1.0 (+https://neodigital.ca)";

function extractXmlLocs(xml) {
  const out = [];
  const re = /<loc>\s*([^<\s]+)\s*<\/loc>/gi;
  let m;
  while ((m = re.exec(String(xml || ""))) !== null) {
    const loc = m[1].replace(/&amp;/g, "&").trim();
    if (loc) out.push(loc);
  }
  return out;
}

function inferSitemapKind(sitemapUrl) {
  const base = String(sitemapUrl || "").split("/").pop() || "";
  return base.replace(/-sitemap\d*\.xml$/i, "").replace(/\.xml$/i, "") || "unknown";
}

async function fetchText(url, timeoutMs = 20_000) {
  const res = await fetch(url, {
    redirect: "follow",
    headers: { "User-Agent": USER_AGENT, Accept: "text/html,application/xml,text/xml;q=0.9,*/*;q=0.8" },
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await res.text();
  return { ok: res.ok, status: res.status, finalUrl: res.url, text };
}

export function extractJsonLdFromHtml(html) {
  const blocks = [];
  const re = /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(String(html || ""))) !== null) {
    const raw = m[1].trim();
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw);
      blocks.push({ valid: true, data: parsed });
    } catch (err) {
      blocks.push({ valid: false, error: err instanceof Error ? err.message : String(err), raw: raw.slice(0, 400) });
    }
  }
  return blocks;
}

export function collectSchemaTypes(blocks) {
  const types = new Set();
  const visit = (node) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    if (node["@type"]) {
      const list = Array.isArray(node["@type"]) ? node["@type"] : [node["@type"]];
      for (const t of list) {
        if (typeof t === "string" && t.trim()) types.add(t.trim());
      }
    }
    if (Array.isArray(node["@graph"])) visit(node["@graph"]);
    for (const v of Object.values(node)) {
      if (v && typeof v === "object") visit(v);
    }
  };
  for (const b of blocks) {
    if (b.valid && b.data) visit(b.data);
  }
  return [...types];
}

function stripHtmlText(html) {
  return String(html || "")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#039;|&apos;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

export function parsePageSignals(url, sitemapKind, html, status) {
  const blocks = extractJsonLdFromHtml(html);
  const types = collectSchemaTypes(blocks);
  const invalidBlocks = blocks.filter((b) => !b.valid).length;
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const descMatch =
    html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i) ||
    html.match(/<meta[^>]+content=["']([^"']*)["'][^>]+name=["']description["']/i);
  const canonicalMatch =
    html.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']*)["']/i) ||
    html.match(/<link[^>]+href=["']([^"']*)["'][^>]+rel=["']canonical["']/i);
  const h1Match = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i);
  const h2Matches = [...html.matchAll(/<h[23]\b[^>]*>([\s\S]*?)<\/h[23]>/gi)]
    .map((x) => stripHtmlText(x[1]))
    .filter(Boolean)
    .slice(0, 20);
  const hasMicrodata = /\bitemscope\b/i.test(html) && /\bitemtype=/i.test(html);
  const hasFaqHeading = h2Matches.some((h) => /\bfaq\b|frequently asked|\?$/i.test(h));
  const bodyMatch = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i) || html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
  const bodyText = stripHtmlText(bodyMatch ? bodyMatch[1] : html);

  return {
    url,
    sitemapKind,
    httpStatus: status,
    title: stripHtmlText(titleMatch?.[1] || ""),
    metaDescription: stripHtmlText(descMatch?.[1] || ""),
    canonical: (canonicalMatch?.[1] || "").trim(),
    h1: stripHtmlText(h1Match?.[1] || ""),
    headings: h2Matches,
    hasFaqHeading,
    hasMicrodata,
    jsonLdCount: blocks.length,
    invalidJsonLdCount: invalidBlocks,
    detectedTypes: types,
    jsonLdBlocks: blocks.slice(0, 6).map((b) => (b.valid ? b.data : { invalid: true, error: b.error })),
    bodyExcerpt: bodyText.slice(0, 1800),
    wordCount: bodyText ? bodyText.split(/\s+/).length : 0,
  };
}

export async function discoverSiteUrls(site) {
  const childSitemaps = new Set();
  const mainUrl = site.sitemaps?.mainSitemapUrl || `${site.siteUrl}/sitemap_index.xml`;

  try {
    const idx = await fetchText(mainUrl, 20_000);
    if (idx.ok && /<sitemapindex/i.test(idx.text)) {
      for (const loc of extractXmlLocs(idx.text)) childSitemaps.add(loc);
    } else if (idx.ok && /<urlset/i.test(idx.text)) {
      childSitemaps.add(mainUrl);
    }
  } catch {
    // Fall through to seed childSitemaps below if live index timed out
  }

  for (const sm of site.sitemaps?.childSitemaps || []) {
    childSitemaps.add(sm);
  }

  const urlMap = new Map();
  urlMap.set(`${site.siteUrl}/`, "home");

  for (const smUrl of childSitemaps) {
    const kind = inferSitemapKind(smUrl);
    if (/author|tag|video-sitemap|image-sitemap/i.test(kind)) continue;
    try {
      const res = await fetchText(smUrl, 20_000);
      if (!res.ok) continue;
      for (const loc of extractXmlLocs(res.text)) {
        if (/\.(pdf|jpg|jpeg|png|webp|svg|gif|xml)$/i.test(loc)) continue;
        if (!urlMap.has(loc)) urlMap.set(loc, kind);
      }
    } catch {
      // Skip unreachable child sitemap
    }
  }

  return [...urlMap.entries()].map(([url, sitemapKind]) => ({ url, sitemapKind }));
}

export async function mapWithConcurrency(items, limit, worker) {
  const results = new Array(items.length);
  let nextIdx = 0;
  const run = async () => {
    while (nextIdx < items.length) {
      const i = nextIdx++;
      results[i] = await worker(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, Math.max(1, items.length)) }, run));
  return results;
}

export async function crawlSite(site, { concurrency = 6 } = {}) {
  let mcpState = { available: false, reason: site.noNeoMcp ? "forbidden_by_policy" : "unchecked" };

  if (!site.noNeoMcp) {
    try {
      const [settings, business, locations, audit] = await Promise.all([
        callNeoMcp(site, "neo-pulse_read", "get-settings", {}),
        callNeoMcp(site, "neo-pulse_read", "get-business-details", {}),
        callNeoMcp(site, "neo-pulse_read", "list-locations", {}),
        callNeoMcp(site, "neo-pulse_read", "audit", {}),
      ]);
      mcpState = {
        available: true,
        outputActive: Boolean(settings?.output_active ?? settings?.enabled),
        settings,
        business,
        locations,
        audit,
      };
    } catch (err) {
      mcpState = {
        available: false,
        reason: err instanceof Error ? err.message : String(err),
      };
    }
  }

  const urls = await discoverSiteUrls(site);
  const pages = await mapWithConcurrency(urls, concurrency, async ({ url, sitemapKind }) => {
    try {
      const res = await fetchText(url, 20_000);
      if (!res.ok) {
        return {
          url,
          sitemapKind,
          httpStatus: res.status,
          error: `HTTP ${res.status}`,
          detectedTypes: [],
          jsonLdCount: 0,
          invalidJsonLdCount: 0,
        };
      }
      return parsePageSignals(url, sitemapKind, res.text, res.status);
    } catch (err) {
      return {
        url,
        sitemapKind,
        httpStatus: 0,
        error: err instanceof Error ? err.message : String(err),
        detectedTypes: [],
        jsonLdCount: 0,
        invalidJsonLdCount: 0,
      };
    }
  });

  return {
    host: site.host,
    name: site.name,
    siteUrl: site.siteUrl,
    crawledAt: new Date().toISOString(),
    mcpState,
    urlCount: pages.length,
    pages,
  };
}
