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
    key === "https:"
  );
}

/**
 * Registrable apex host for organic uniqueness (eTLD+1 style).
 * yellowpages.ca and edmonton.yellowpages.ca share one slot;
 * yelp.com and yelp.ca stay separate so a SERP is not hollowed to a few brand SLDs.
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

/**
 * Real site host for capping when DFS returns google.com/goto redirect URLs.
 * Prefers domain, then URL, then breadcrumb origin.
 * Unresolved google.com rows keep their own id so they are not collapsed into one slot.
 */
export function organicItemDomainKey(item: NormalizedSerpItem): string {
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

  // Never return "google" / "https" as a shared key — that wiped most DFS organics.
  return item.id;
}

/**
 * Keep the first organic / featured_snippet per apex host (DFS order).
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
