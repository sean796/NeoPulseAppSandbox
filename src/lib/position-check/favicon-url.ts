import { isGoogleHost } from "@/lib/position-check/google-host";
import { normalizeHost } from "@/lib/position-check/match-client-domain";

/** Google-hosted favicon for a site host (same source desktop Google uses). */
export function faviconUrlForHost(urlOrHost: string): string {
  const host = normalizeHost(urlOrHost);
  if (!host || isGoogleHost(host)) return "";
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=64`;
}
