import type { NormalizedSerpItem } from "@/components/position-check/position-check-types";
import { isGoogleHost } from "@/lib/position-check/google-host";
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
  if (
    key === "google" ||
    key === "https" ||
    key === "https:" ||
    key === "site:google" ||
    key === "brand:google"
  ) {
    return true;
  }
  return isGoogleHost(key);
}

/** Domain-shaped label only (not "Sun Blinds Inc."). */
function looksLikeHostLabel(name: string): boolean {
  if (/^https?:\/\//i.test(name)) return true;
  return /^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}$/i.test(name.trim());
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

/** Google site-chip identity: "Yelp" / "Home Depot" (not raw hosts). */
function organicSiteNameKey(websiteName: string): string {
  const slug = websiteName.trim().toLowerCase().replace(/[^a-z0-9]+/g, "");
  if (slug.length < 2) return "";
  return `site:${slug}`;
}

/** Brand label from apex so yelp.ca and yelp.com share one card. */
export function organicBrandKey(urlOrHost: string): string {
  const apex = organicDomainKey(urlOrHost);
  if (!apex || isGoogleHost(apex) || isGoogleCapKey(apex)) return "";
  const parts = apex.split(".").filter(Boolean);
  if (parts.length < 2) return "";
  const lastTwo = parts.slice(-2).join(".");
  const sld =
    MULTI_PART_TLDS.has(lastTwo) && parts.length >= 3
      ? parts[parts.length - 3]
      : parts[0];
  if (!sld || sld.length < 2) return "";
  return `brand:${sld.toLowerCase()}`;
}

function apexFromItem(item: NormalizedSerpItem): string {
  const fromDomain = organicDomainKey(item.domain || "");
  if (fromDomain && !isGoogleHost(fromDomain) && !isGoogleCapKey(fromDomain)) {
    return fromDomain;
  }

  const fromUrl = organicDomainKey(item.url || "");
  if (fromUrl && !isGoogleHost(fromUrl) && !isGoogleCapKey(fromUrl)) return fromUrl;

  const crumbParts = (item.breadcrumb || "").split(/\s*[›»>]\s*|\s+\|\s+/);
  for (const part of crumbParts) {
    const fromCrumb = organicDomainKey(part.trim());
    if (fromCrumb && !isGoogleCapKey(fromCrumb) && fromCrumb.includes(".")) {
      return fromCrumb;
    }
  }
  return "";
}

/**
 * Google-style unique key: one organic card per site.
 * 1) Brand chip ("Yelp", "Home Depot")
 * 2) Host-like website_name ("YellowPages.ca", "top10edmonton.ca")
 * 3) Apex / brand from real domain or breadcrumb
 * 4) item.id for unresolved google.com/goto rows (never share google/https)
 */
export function organicItemDomainKey(item: NormalizedSerpItem): string {
  const name = (item.websiteName || "").trim();
  const nameLooksLikeHost = looksLikeHostLabel(name);

  if (name && !nameLooksLikeHost) {
    const fromName = organicSiteNameKey(name);
    if (fromName && !isGoogleCapKey(fromName)) return fromName;
  }

  if (name && nameLooksLikeHost) {
    const brandFromName = organicBrandKey(name);
    if (brandFromName && !isGoogleCapKey(brandFromName)) return brandFromName;
    const apexFromName = organicDomainKey(name);
    if (apexFromName && !isGoogleCapKey(apexFromName)) return apexFromName;
  }

  const apex = apexFromItem(item);
  if (apex && !isGoogleCapKey(apex)) {
    const brand = organicBrandKey(apex);
    if (brand && !isGoogleCapKey(brand)) return brand;
    return apex;
  }

  // Never share a google.com / google.ca key across unresolved goto rows.
  return item.id;
}

/**
 * Keep the first organic / featured_snippet per site key (DFS / rank order).
 * Non-organic types pass through unchanged. No count ceiling.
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
