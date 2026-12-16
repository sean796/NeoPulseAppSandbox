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
