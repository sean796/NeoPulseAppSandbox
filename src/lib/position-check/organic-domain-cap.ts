import type { NormalizedSerpItem } from "@/components/position-check/position-check-types";
import { normalizeHost } from "@/lib/position-check/match-client-domain";

/** Multi-label public suffixes where the brand is the label before the suffix. */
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
  return key === "google" || key === "google.com" || key.endsWith(".google.com");
}

/**
 * One-result-per-site key (Google-style).
 * Uses the brand / SLD label so yelp.com and yelp.ca share one slot,
 * and m.yelp.com / stores.homedepot.ca fold into the same brand.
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

  return parts[parts.length - 2]!;
}

/**
 * Real site host for capping when DFS returns google.com/goto redirect URLs.
 * Prefers domain, then breadcrumb origin (e.g. "https://www.yellowpages.ca › …").
 * Unresolved google.com rows keep their own id so they are not collapsed into one slot.
 */
export function organicItemDomainKey(item: NormalizedSerpItem): string {
  const fromDomain = organicDomainKey(item.domain || "");
  if (fromDomain && !isGoogleCapKey(fromDomain)) return fromDomain;

  const fromUrl = organicDomainKey(item.url || "");
  if (fromUrl && !isGoogleCapKey(fromUrl)) return fromUrl;

  const crumbHead = (item.breadcrumb || "").split(/\s*[›»>]\s*|\s+\|\s+/)[0]?.trim() || "";
  const fromCrumb = organicDomainKey(crumbHead);
  if (fromCrumb && !isGoogleCapKey(fromCrumb)) return fromCrumb;

  // Never return "google" as a shared key — that wiped most DFS organics down to 1–4 rows.
  return item.id;
}

/**
 * Keep the first organic / featured_snippet per brand key (DFS order).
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
