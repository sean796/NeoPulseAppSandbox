import { backendApiUrl } from "@/lib/wordpress-api/connection";
import { neoPulseApiHeaders } from "@/lib/neo-pulse-api-headers";
import { logger } from "@/lib/logger";
import type { WordPressSite } from "@/components/integrations/types-wordpress-site";

export type HtmlProofRunResult = {
  ok?: boolean;
  started?: boolean;
  error?: string;
  runId?: number;
  runIds?: number[];
  postId?: number;
  edited?: boolean;
  open?: number;
};

export async function runHtmlProof(opts: {
  siteId: string;
  siteName?: string;
  siteUrl: string;
  username: string;
  appPassword: string;
  teamId?: number;
  to?: string;
  site?: WordPressSite;
  postId?: number;
  title?: string;
  url?: string;
}): Promise<HtmlProofRunResult> {
  const site = opts.site;
  const started = performance.now();
  logger.start(
    `POST /api/html-proof/run | ${opts.siteName ?? opts.siteId}${opts.postId ? ` #${opts.postId}` : ""}`,
  );
  const res = await fetch(backendApiUrl("/html-proof/run"), {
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
      ...(opts.postId ? { postId: opts.postId, title: opts.title ?? "", url: opts.url ?? "" } : {}),
    }),
  });
  const data = (await res.json().catch(() => ({}))) as HtmlProofRunResult;
  logger.success(
    `POST /api/html-proof/run | ${res.status} | ${((performance.now() - started) / 1000).toFixed(1)}s | ${data.postId ?? data.runId ?? data.error ?? ""}`,
  );
  const runId =
    typeof data.runId === "number" && data.runId > 0
      ? data.runId
      : Array.isArray(data.runIds) && typeof data.runIds[0] === "number"
        ? data.runIds[0]
        : undefined;

  // Single-post post-publish audits must finish inline (HTTP 200).
  // Never silently accept a 202 whole-site background scan when postId is set.
  if (opts.postId && opts.postId > 0) {
    if (res.ok && res.status !== 202) {
      return { ...data, ok: true, started: false, runId, postId: opts.postId };
    }
    return {
      ...data,
      ok: false,
      runId,
      postId: opts.postId,
      error:
        data.error ||
        (res.status === 202
          ? `Single-post HTML Proof returned HTTP 202 (whole-site scan). Expected inline HTTP 200 for post #${opts.postId}.`
          : `HTTP ${res.status}`),
    };
  }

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
