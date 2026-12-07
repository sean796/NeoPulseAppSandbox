import { backendApiUrl } from "@/lib/wordpress-api/connection";
import { neoPulseApiHeaders } from "@/lib/neo-pulse-api-headers";
import { logger } from "@/lib/logger";
import { readSiteServiceCountry } from "@/lib/wordpress-api/site-service-area";
import type { WordPressSite } from "@/components/integrations/types-wordpress-site";

export type HunterDouglasSitemapRunResult = {
  ok?: boolean;
  started?: boolean;
  alreadyRunning?: boolean;
  error?: string;
  runId?: number;
  runIds?: number[];
};

export async function runHunterDouglasSitemapOptimizer(opts: {
  site: WordPressSite;
  teamId?: number;
}): Promise<HunterDouglasSitemapRunResult> {
  const { site } = opts;
  const started = performance.now();
  logger.start(`POST /api/hunter-douglas-sitemap-optimizer/run | ${site.name}`);
  const res = await fetch(backendApiUrl("/hunter-douglas-sitemap-optimizer/run"), {
    method: "POST",
    credentials: "include",
    headers: neoPulseApiHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({
      siteId: site.id,
      siteName: site.name,
      siteUrl: site.siteUrl,
      username: site.username,
      appPassword: site.appPassword,
      serviceCountry: readSiteServiceCountry(site),
      entitySitemapUrl: site.entitySitemapUrl,
      locations: site.locations,
      teamId: opts.teamId,
    }),
  });
  const data = (await res.json().catch(() => ({}))) as HunterDouglasSitemapRunResult;
  logger.success(
    `POST /api/hunter-douglas-sitemap-optimizer/run | ${res.status} | ${((performance.now() - started) / 1000).toFixed(1)}s | ${data.runId ?? data.error ?? ""}`,
  );
  const runId =
    typeof data.runId === "number" && data.runId > 0
      ? data.runId
      : Array.isArray(data.runIds) && typeof data.runIds[0] === "number"
        ? data.runIds[0]
        : undefined;
  if (res.ok || res.status === 202) {
    return { ...data, ok: true, started: true, runId };
  }
  return { ...data, ok: false, runId, error: data.error || `HTTP ${res.status}` };
}
