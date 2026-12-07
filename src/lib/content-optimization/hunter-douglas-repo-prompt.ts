/**
 * Hunter Douglas product repo (neodigitalca/hunter-douglas, synced catalog) prompt block
 * for new content on blinds clients that carry Hunter Douglas.
 */
import type { WordPressSite } from "@/components/integrations/types";
import { logger } from "@/lib/logger";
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

/** Empty string for non Hunter Douglas clients or when the catalog cannot load (never aborts generation). */
export async function loadHunterDouglasRepoPromptBlock(site: WordPressSite | null | undefined): Promise<string> {
  if (!site || !siteUsesHunterDouglas(site)) return "";
  const country = readSiteServiceCountry(site);
  try {
    const res = await fetch(
      backendApiUrl(`/hunter-douglas-sitemap-optimizer/catalog?country=${encodeURIComponent(country)}`),
      { method: "GET", credentials: "include", headers: neoPulseApiHeaders({ Accept: "application/json" }) },
    );
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; block?: string; error?: string };
    if (!res.ok || !data.ok || !data.block?.trim()) {
      logger.warn(
        `[Hunter Douglas] Catalog prompt skipped for ${site.name}: ${data.error || `HTTP ${res.status}`}`,
      );
      return "";
    }
    return data.block.trim();
  } catch (err) {
    logger.warn(
      `[Hunter Douglas] Catalog prompt skipped for ${site.name}:`,
      err instanceof Error ? err.message : String(err),
    );
    return "";
  }
}
