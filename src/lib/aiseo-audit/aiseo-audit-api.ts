import { backendApiUrl } from "@/lib/wordpress-api/connection";
import { neoPulseApiHeaders } from "@/lib/neo-pulse-api-headers";
import { logger } from "@/lib/logger";
import type { WordPressSite } from "@/components/integrations/types-wordpress-site";

export type AiseoAuditPostInput = {
  postId: number;
  url?: string;
  title?: string;
  beforeHtml?: string;
};

export type AiseoAuditRunResult = {
  ok?: boolean;
  started?: boolean;
  error?: string;
  runId?: number;
  runIds?: number[];
};

export async function runAiseoAudit(opts: {
  siteId: string;
  siteName?: string;
  siteUrl: string;
  username: string;
  appPassword: string;
  teamId?: number;
  to?: string;
  site?: WordPressSite;
  posts?: AiseoAuditPostInput[];
}): Promise<AiseoAuditRunResult> {
  const site = opts.site;
  const started = performance.now();
  const postCount = opts.posts?.length ?? 0;
  logger.start(
    `POST /api/aiseo-audit/run | ${opts.siteName ?? opts.siteId}${postCount > 0 ? ` (${postCount} posts)` : ""}`,
  );
  const res = await fetch(backendApiUrl("/aiseo-audit/run"), {
    method: "POST",
    credentials: "include",
    headers: neoPulseApiHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({
      siteId: opts.siteId,
      siteName: opts.siteName ?? site?.name,
      siteUrl: opts.siteUrl,
      username: opts.username,
      appPassword: opts.appPassword,
      teamId: opts.teamId,
      to: opts.to,
      locations: site?.locations,
      napInfo: site?.napInfo,
      ...(opts.posts && opts.posts.length > 0 ? { posts: opts.posts } : {}),
    }),
  });
  const data = (await res.json().catch(() => ({}))) as AiseoAuditRunResult;
  logger.success(
    `POST /api/aiseo-audit/run | ${res.status} | ${((performance.now() - started) / 1000).toFixed(1)}s | ${data.runId ?? data.error ?? ""}`,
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

  return {
    ...data,
    ok: false,
    runId,
    error: data.error || `HTTP ${res.status}`,
  };
}
