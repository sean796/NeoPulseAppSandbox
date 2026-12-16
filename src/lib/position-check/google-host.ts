import { normalizeHost } from "@/lib/position-check/match-client-domain";

/** True for google.com / google.ca / google.co.uk and their subdomains. */
export function isGoogleHost(urlOrHost: string): boolean {
  const host = normalizeHost(urlOrHost);
  if (!host) return false;
  if (host === "google.com" || host.endsWith(".google.com")) return true;
  if (host === "google.ca" || host.endsWith(".google.ca")) return true;
  // google.co.uk, google.com.au, www.google.de, …
  if (/^google\.[a-z0-9.]+$/.test(host)) return true;
  if (host.startsWith("google.") || /\.google\.[a-z0-9.]+$/.test(host)) return true;
  return false;
}

/** True when a URL is a DFS Google /goto redirect. */
export function isGoogleGotoUrl(url: string): boolean {
  const raw = url.trim();
  if (!/^https?:\/\//i.test(raw)) return false;
  try {
    const u = new URL(raw);
    return isGoogleHost(u.hostname) && /\/goto/i.test(u.pathname);
  } catch {
    return false;
  }
}

/**
 * True when a URL must never appear as a Research / fact-check citation.
 * Covers Google /goto and /url redirects, Google search result pages, and bare Google hosts.
 */
export function isUnusableGoogleCitationUrl(url: string): boolean {
  const raw = url.trim();
  if (!/^https?:\/\//i.test(raw)) return false;
  try {
    const u = new URL(raw);
    if (!isGoogleHost(u.hostname)) return false;
    const path = u.pathname || "/";
    if (/^\/?(goto|url|search|imgres)\b/i.test(path)) return true;
    // Bare google.com / www.google.ca with no real destination page.
    if (path === "/" || path === "") return true;
    return false;
  } catch {
    return false;
  }
}

/** First non-Google http(s) URL embedded in a DFS breadcrumb string. */
export function firstRealUrlFromBreadcrumb(breadcrumb: string): string {
  const parts = breadcrumb.split(/\s*[›»>]\s*|\s+\|\s+/);
  for (const part of parts) {
    const bit = part.trim();
    if (!/^https?:\/\//i.test(bit)) continue;
    try {
      const host = new URL(bit).hostname;
      if (host && !isGoogleHost(host)) return bit.split(/\s/)[0] || bit;
    } catch {
      /* skip */
    }
  }
  return "";
}

/**
 * Prefer a real destination URL when DFS returns google.com/goto (or /url).
 * Returns "" when only a Google redirect remains (never cite Google itself).
 */
export function resolveCitationUrlFromSerpFields(args: {
  url: string;
  breadcrumb?: string;
  domain?: string;
  websiteName?: string;
}): string {
  const raw = (args.url ?? "").trim();
  if (raw && !isUnusableGoogleCitationUrl(raw)) return raw;

  const fromCrumb = firstRealUrlFromBreadcrumb(args.breadcrumb ?? "");
  if (fromCrumb && !isUnusableGoogleCitationUrl(fromCrumb)) return fromCrumb;

  for (const candidate of [args.domain, args.websiteName]) {
    const bit = (candidate ?? "").trim();
    if (!bit) continue;
    if (/^https?:\/\//i.test(bit) && !isUnusableGoogleCitationUrl(bit)) return bit;
  }
  return "";
}
