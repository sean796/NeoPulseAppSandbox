import type { WordPressSite } from "@/components/integrations/types";
import { fetchUrlTextViaApi } from "@/lib/proxy-fetch-text";

export type ClientLogoSource =
  | "og:image"
  | "twitter:image"
  | "apple-touch-icon"
  | "icon"
  | "json-ld"
  | "manual";

export type ClientSiteLogoResult = {
  logoUrl: string;
  source: ClientLogoSource;
  /** Square site icon (largest apple-touch-icon or rel=icon). Empty when the page has none. */
  iconUrl: string;
};

export type ClientLogoPrefer = "logo" | "icon";

const META_CONTENT_RE =
  /<meta[^>]+(?:property|name)=["'](og:image|twitter:image)["'][^>]*content=["']([^"']+)["'][^>]*>/gi;
const META_CONTENT_RE_ALT =
  /<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["'](og:image|twitter:image)["'][^>]*>/gi;
const LINK_TAG_RE = /<link\b[^>]*>/gi;
const UPLOADS_PATH = "/wp-content/uploads/";

function resolveAbsoluteUrl(raw: string, pageUrl: string): string {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.startsWith("data:")) return "";
  try {
    return new URL(trimmed, pageUrl).href;
  } catch {
    return "";
  }
}

function pickMetaImage(html: string, pageUrl: string, name: "og:image" | "twitter:image"): string {
  for (const re of [META_CONTENT_RE, META_CONTENT_RE_ALT]) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(html)) !== null) {
      const prop = (m[1] === name || m[2] === name ? name : null) as typeof name | null;
      if (!prop) continue;
      const content = m[1] === name ? m[2] : m[1];
      const abs = resolveAbsoluteUrl(content, pageUrl);
      if (abs) return abs;
    }
  }
  return "";
}

function linkAttr(tag: string, name: string): string {
  const match = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i").exec(tag);
  return (match?.[1] ?? match?.[2] ?? "").trim();
}

/** Largest declared pixel size. `any` is a scalable icon, so it ranks above a raster. */
function iconPixelSize(sizes: string): number {
  if (sizes.toLowerCase() === "any") return 1024;
  let max = 0;
  for (const part of sizes.toLowerCase().split(/\s+/)) {
    if (!part) continue;
    for (const piece of part.split("x")) {
      const n = Number.parseInt(piece, 10);
      if (Number.isFinite(n) && n > max) max = n;
    }
  }
  return max;
}

function pickLinkIcon(html: string, pageUrl: string): { url: string; source: ClientLogoSource } | null {
  const candidates: { url: string; size: number; apple: boolean }[] = [];
  LINK_TAG_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = LINK_TAG_RE.exec(html)) !== null) {
    const tag = m[0] ?? "";
    const rel = linkAttr(tag, "rel").toLowerCase();
    const href = linkAttr(tag, "href");
    if (!rel || !href || rel.includes("mask-icon")) continue;
    const apple = rel.includes("apple-touch-icon");
    if (!apple && !rel.includes("icon")) continue;
    const abs = resolveAbsoluteUrl(href, pageUrl);
    if (!abs) continue;
    const declared = iconPixelSize(linkAttr(tag, "sizes"));
    candidates.push({ url: abs, size: declared > 0 ? declared : apple ? 180 : 32, apple });
  }
  candidates.sort((a, b) => b.size - a.size || Number(b.apple) - Number(a.apple));
  const best = candidates[0];
  if (!best) return null;
  return { url: best.url, source: best.apple ? "apple-touch-icon" : "icon" };
}

/**
 * Cache and optimizer URLs often embed the real file under a revisioned path.
 * When that file also lives at /wp-content/uploads/ on the site, keep that URL.
 */
export function preferPlainUploadsIconUrl(rawUrl: string, pageUrl: string): string {
  const idx = rawUrl.indexOf(UPLOADS_PATH);
  if (idx < 0) return rawUrl;
  try {
    const origin = new URL(pageUrl).origin;
    const parsed = new URL(rawUrl);
    if (parsed.origin === origin && parsed.pathname.startsWith(UPLOADS_PATH)) return rawUrl;
    const path = rawUrl.slice(idx).split("?")[0]?.split("#")[0] ?? "";
    if (!path.startsWith(UPLOADS_PATH)) return rawUrl;
    return `${origin}${path}`;
  } catch {
    return rawUrl;
  }
}

function pickJsonLdLogo(html: string, pageUrl: string): string {
  const scriptRe = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m: RegExpExecArray | null;
  while ((m = scriptRe.exec(html)) !== null) {
    const raw = m[1]?.trim();
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw) as unknown;
      const url = findLogoInJsonLd(parsed);
      if (url) {
        const abs = resolveAbsoluteUrl(url, pageUrl);
        if (abs) return abs;
      }
    } catch {
      continue;
    }
  }
  return "";
}

function findLogoInJsonLd(node: unknown): string {
  if (!node || typeof node !== "object") return "";
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findLogoInJsonLd(item);
      if (found) return found;
    }
    return "";
  }
  const o = node as Record<string, unknown>;
  const logo = o.logo;
  if (typeof logo === "string" && logo.trim()) return logo.trim();
  if (logo && typeof logo === "object" && !Array.isArray(logo)) {
    const url = (logo as Record<string, unknown>).url;
    if (typeof url === "string" && url.trim()) return url.trim();
  }
  if (typeof o["@graph"] !== "undefined") {
    return findLogoInJsonLd(o["@graph"]);
  }
  return "";
}

/** Public site origin for branding fetch (production URL when set). */
export function resolveClientSiteOrigin(site: Pick<WordPressSite, "siteUrl" | "productionSiteUrl">): string {
  const raw = (site.productionSiteUrl?.trim() || site.siteUrl?.trim() || "").replace(/\/+$/, "");
  if (!raw) return "";
  if (/^https?:\/\//i.test(raw)) return raw;
  return `https://${raw}`;
}

export function extractLogoUrlFromHtml(html: string, pageUrl: string): ClientSiteLogoResult | null {
  if (!html.trim() || !pageUrl.trim()) return null;

  const icon = pickLinkIcon(html, pageUrl);
  const iconUrl = icon ? preferPlainUploadsIconUrl(icon.url, pageUrl) : "";

  const jsonLd = pickJsonLdLogo(html, pageUrl);
  if (jsonLd && !/thumbnail/i.test(jsonLd)) {
    return { logoUrl: jsonLd, source: "json-ld", iconUrl };
  }

  if (icon) return { logoUrl: icon.url, source: icon.source, iconUrl };

  const og = pickMetaImage(html, pageUrl, "og:image");
  if (og) return { logoUrl: og, source: "og:image", iconUrl };

  const twitter = pickMetaImage(html, pageUrl, "twitter:image");
  if (twitter) return { logoUrl: twitter, source: "twitter:image", iconUrl };

  return null;
}

/** Which image the client report shows. Unset prefer keeps today's logo. A hand-set logo always wins. */
export function resolveClientReportLogoUrl(input: {
  clientLogoUrl?: string | null;
  clientIconUrl?: string | null;
  clientLogoSource?: string | null;
  prefer?: ClientLogoPrefer | null;
}): string {
  const logo = (input.clientLogoUrl ?? "").trim();
  const source = (input.clientLogoSource ?? "").trim();
  if (source === "manual" || source === "upload") return logo;
  const icon = (input.clientIconUrl ?? "").trim();
  if (input.prefer === "icon" && icon) return icon;
  return logo;
}

/** Same-origin /api path works on Render static (proxied to hub) and local dev. */
export function resolvePropertyClientLogoUrl(
  siteId: string,
  clientLogoUrl?: string | null,
): string {
  const id = siteId.trim();
  const raw = (clientLogoUrl ?? "").trim();
  if (!raw) return "";
  if (raw.startsWith("/api/")) return raw;
  const isDevHostedApiLogo =
    /client-logo/i.test(raw) &&
    (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//i.test(raw) ||
      /^https?:\/\/neopulse\.local\//i.test(raw));
  if (isDevHostedApiLogo && id) {
    return `/api/manager-wordpress-properties/client-logo/${encodeURIComponent(id)}`;
  }
  return raw;
}

/** Hub-served logo URL for client reports (SVG cover + static share links). */
export function resolveOrganicClientReportClientLogoUrl(
  siteId: string,
  clientLogoUrl: string | null | undefined,
  appOrigin?: string,
): string {
  const id = siteId.trim();
  if (!id) return clientLogoUrl?.trim() ?? "";
  const origin = (
    appOrigin ??
    (typeof window !== "undefined" ? window.location.origin : "https://neo-pulse-static.onrender.com")
  )
    .trim()
    .replace(/\/+$/, "");
  const hubLogo = `${origin}/api/manager-wordpress-properties/client-logo/${encodeURIComponent(id)}`;
  const raw = clientLogoUrl?.trim() ?? "";
  if (!raw) return hubLogo;
  if (raw.startsWith("/api/manager-wordpress-properties/client-logo/")) {
    return `${origin}${raw}`;
  }
  if (raw.startsWith("/client-logos/")) {
    return `${origin}${raw}`;
  }
  if (/^https?:\/\//i.test(raw)) {
    return hubLogo;
  }
  if (raw.startsWith("/")) {
    return `${origin}${raw}`;
  }
  return hubLogo;
}

/** Homepage branding. Throws when the page cannot be loaded. Null when the HTML has no logo or icon. */
export async function fetchClientSiteBranding(
  site: Pick<WordPressSite, "siteUrl" | "productionSiteUrl">,
): Promise<ClientSiteLogoResult | null> {
  const origin = resolveClientSiteOrigin(site);
  if (!origin) {
    throw new Error("Site URL is missing.");
  }
  const html = await fetchUrlTextViaApi(origin.endsWith("/") ? origin : `${origin}/`);
  if (!html.trim()) {
    throw new Error(`Could not load homepage HTML for ${origin}.`);
  }
  const pageUrl = origin.endsWith("/") ? origin : `${origin}/`;
  return extractLogoUrlFromHtml(html, pageUrl);
}

export async function fetchClientSiteLogoUrl(
  site: Pick<WordPressSite, "siteUrl" | "productionSiteUrl">,
): Promise<ClientSiteLogoResult> {
  const found = await fetchClientSiteBranding(site);
  if (!found) {
    const origin = resolveClientSiteOrigin(site);
    throw new Error(`No logo candidate found on ${origin}.`);
  }
  return found;
}
