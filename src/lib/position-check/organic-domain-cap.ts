import type { NormalizedSerpItem } from "@/components/position-check/position-check-types";
import { normalizeHost } from "@/lib/position-check/match-client-domain";

/** Multi-label public suffixes where the registrable domain includes three labels. */
const MULTI_PART_TLDS = new Set([
  "co.uk",
  "org.uk",
  "me.uk",
  "ac.uk",
  "gov.uk",
  "com.au",
  "net.au",
  "org.au",
  "co.nz",
  "co.jp",
  "com.br",
  "co.in",
]);

function isGoogleCapKey(key: string): boolean {
  return (
    key === "google" ||
    key === "google.com" ||
    key.endsWith(".google.com") ||
    key === "https" ||
    key === "https:" ||
    key === "site:google"
  );
}

/**
 * Registrable apex host (eTLD+1 style).
 * edmonton.yellowpages.ca → yellowpages.ca
 */
export function organicDomainKey(urlOrHost: string): string {
  const host = normalizeHost(urlOrHost);
  if (!host) return "";
  const parts = host.split(".").filter(Boolean);
  if (parts.length < 2) return host;

  const lastTwo = parts.slice(-2).join(".");
  if (MULTI_PART_TLDS.has(lastTwo)) {
    return parts.length >= 3 ? parts.slice(-3).join(".") : host;
  }

  return lastTwo;
}

/** Google site-chip identity: "Yelp" / "YellowPages.ca" / "Home Depot". */
function organicSiteNameKey(websiteName: string): string {
  const slug = websiteName.trim().toLowerCase().replace(/[^a-z0-9]+/g, "");
  if (slug.length < 2) return "";
  return `site:${slug}`;
}

/**
 * Google-style unique key: one organic card per site.
 * Prefers website_name (what Google shows beside the favicon), then apex host,
 * then breadcrumb host. Unresolved google.com/goto rows without a name keep item.id.
 */
export function organicItemDomainKey(item: NormalizedSerpItem): string {
  const fromName = organicSiteNameKey(item.websiteName || "");
  if (fromName && !isGoogleCapKey(fromName)) return fromName;

  const fromDomain = organicDomainKey(item.domain || "");
  if (fromDomain && !isGoogleCapKey(fromDomain)) return fromDomain;

  const fromUrl = organicDomainKey(item.url || "");
  if (fromUrl && !isGoogleCapKey(fromUrl)) return fromUrl;

  const crumbParts = (item.breadcrumb || "").split(/\s*[›»>]\s*|\s+\|\s+/);
  for (const part of crumbParts) {
    const fromCrumb = organicDomainKey(part.trim());
    if (fromCrumb && !isGoogleCapKey(fromCrumb) && fromCrumb.includes(".")) {
      return fromCrumb;
    }
  }

  return item.id;
}

/**
 * Keep the first organic / featured_snippet per site key (DFS / rank order).
 * Non-organic types pass through unchanged.
 */
export function capOrganicByDomain(items: NormalizedSerpItem[]): NormalizedSerpItem[] {
  const out: NormalizedSerpItem[] = [];
  const seen = new Set<string>();

  for (const item of items) {
    if (item.type !== "organic" && item.type !== "featured_snippet") {
      out.push(item);
      continue;
    }
    const key = organicItemDomainKey(item);
    if (key && seen.has(key)) continue;
    if (key) seen.add(key);
    out.push(item);
  }

  return out;
}
