/**
 * Hunter Douglas public region product lineup (no PDFs or product-guide specifications)
 * prompt block for new content on blinds clients that carry Hunter Douglas.
 */
import type { WordPressSite } from "@/components/integrations/types";
import { neoPulseApiHeaders } from "@/lib/neo-pulse-api-headers";
import { backendApiUrl } from "@/lib/wordpress-api/connection";
import { readSiteServiceCountry } from "@/lib/wordpress-api/site-service-area";

const HUNTER_DOUGLAS_SITEMAP_FILE = "hunter-douglas-sitemap.xml";

/** Hunter Douglas dealers publish the Hunter Douglas CPT sitemap (`hunter-douglas-sitemap.xml`). */
export function siteUsesHunterDouglas(site: Pick<WordPressSite, "sitemaps"> | null | undefined): boolean {
  const children = site?.sitemaps?.childSitemaps ?? [];
  return children.some((url) => {
    try {
      return new URL(url).pathname.split("/").pop()?.toLowerCase() === HUNTER_DOUGLAS_SITEMAP_FILE;
    } catch {
      return false;
    }
  });
}

/** Returns the Hunter Douglas product repo prompt block when available, or "" otherwise. */
export async function loadHunterDouglasRepoPromptBlock(site: WordPressSite | null | undefined): Promise<string> {
  if (!site || !siteUsesHunterDouglas(site)) return "";
  const country = readSiteServiceCountry(site);
  try {
    const res = await fetch(
      backendApiUrl(`/hunter-douglas-sitemap-optimizer/catalog?country=${encodeURIComponent(country)}`),
      { method: "GET", credentials: "include", headers: neoPulseApiHeaders({ Accept: "application/json" }) },
    );
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; block?: string };
    if (!res.ok || !data.ok || !data.block?.trim()) return "";
    return data.block.trim();
  } catch {
    return "";
  }
}
