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
  postId?: number;
  restBase?: string;
  postType?: string;
  url?: string;
  title?: string;
}): Promise<HunterDouglasSitemapRunResult> {
  const { site } = opts;
  const started = performance.now();
  logger.start(
    `POST /api/hunter-douglas-sitemap-optimizer/run | ${site.name}${opts.postId ? ` (#${opts.postId})` : ""}`,
  );
  const res = await fetch(backendApiUrl("/hunter-douglas-sitemap-optimizer/run"), {
    method: "POST",
    credentials: "include",
    headers: neoPulseApiHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({
      siteId: site.id,
      siteName: site.name,
      siteUrl: site.siteUrl,
      serviceCountry: readSiteServiceCountry(site),
      entitySitemapUrl: site.entitySitemapUrl,
      locations: site.locations,
      teamId: opts.teamId,
      ...(opts.postId && opts.postId > 0
        ? {
            postId: opts.postId,
            restBase: opts.restBase,
            postType: opts.postType,
            url: opts.url,
            title: opts.title,
          }
        : {}),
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

export type PlaceSectionMediaKind = "photo" | "video";

export type PlaceSectionMediaResult = {
  ok: boolean;
  kind?: PlaceSectionMediaKind;
  source?: "hunter-douglas" | "site-library" | string;
  mediaId?: number;
  mediaUrl?: string;
  catalogId?: string;
  label?: string;
  markup?: string;
  error?: string;
};

/** Pick one internal photo/video (Hunter Douglas repo when available, else site library) and return WP markup. */
export async function placeHunterDouglasSectionMedia(opts: {
  site: WordPressSite;
  kind: PlaceSectionMediaKind;
  sectionTitle: string;
  sectionHtml: string;
  focusKeyword?: string;
  articleTitle?: string;
}): Promise<PlaceSectionMediaResult> {
  const { site, kind } = opts;
  const started = performance.now();
  logger.start(
    `POST /api/hunter-douglas-sitemap-optimizer/place-section-media | ${site.name} | ${kind} | ${opts.sectionTitle.slice(0, 48)}`,
  );
  const res = await fetch(backendApiUrl("/hunter-douglas-sitemap-optimizer/place-section-media"), {
    method: "POST",
    credentials: "include",
    headers: neoPulseApiHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({
      kind,
      siteId: site.id,
      siteName: site.name,
      siteUrl: site.siteUrl,
      serviceCountry: readSiteServiceCountry(site),
      locations: site.locations,
      sectionTitle: opts.sectionTitle,
      sectionHtml: opts.sectionHtml,
      focusKeyword: opts.focusKeyword ?? "",
      articleTitle: opts.articleTitle ?? "",
    }),
  });
  const data = (await res.json().catch(() => ({}))) as PlaceSectionMediaResult;
  logger.success(
    `POST /api/hunter-douglas-sitemap-optimizer/place-section-media | ${res.status} | ${((performance.now() - started) / 1000).toFixed(1)}s | ${data.mediaId ?? data.error ?? ""}`,
  );
  if (!res.ok || !data.ok || !data.markup?.trim()) {
    return { ...data, ok: false, error: data.error || `HTTP ${res.status}` };
  }
  return { ...data, ok: true, markup: data.markup.trim() };
}

/** Prepend media block markup to a section body (H2 lives outside body). Skips if same src already present. */
export function prependSectionMediaMarkup(bodyHtml: string, markup: string): string {
  const block = markup.trim();
  if (!block) return bodyHtml;
  const src = block.match(/\bsrc=["']([^"']+)["']/i)?.[1];
  if (src && bodyHtml.includes(src)) return bodyHtml;
  const rest = bodyHtml.trim();
  return rest ? `${block}\n${rest}` : block;
}
