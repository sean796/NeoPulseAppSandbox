import { backendApiUrl } from "@/lib/wordpress-api/connection";
import { neoPulseApiHeaders } from "@/lib/neo-pulse-api-headers";
import { logger } from "@/lib/logger";
import { fetchAgentRun } from "@/lib/agent-runs-api";
import type { WordPressSite } from "@/components/integrations/types-wordpress-site";

export type AiseoAuditPostInput = {
  postId?: number;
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

export type AiseoAuditPageScore = {
  postId: number;
  url: string;
  title: string;
  beforeScore: number | null;
  afterScore: number | null;
  changes?: string[];
  error: string;
};

const CREATED_POSTS_AUDIT_POLL_MS = 5000;
const CREATED_POSTS_AUDIT_MAX_MS = 45 * 60 * 1000;

/** Audit and fix just-created pages, wait for the run, and return the Doc receipt plus scores out of 100. */
export async function auditCreatedPosts(opts: {
  site: WordPressSite;
  teamId?: number;
  posts: AiseoAuditPostInput[];
  signal?: AbortSignal;
}): Promise<{ docLink: string; scores: AiseoAuditPageScore[]; error: string }> {
  const { site, teamId } = opts;
  if (!teamId) throw new Error("AISEO audit needs an active team.");
  if (opts.posts.length === 0) throw new Error("AISEO audit has no created pages to audit.");
  const started = await runAiseoAudit({
    siteId: site.id,
    siteName: site.name,
    siteUrl: site.siteUrl,
    teamId,
    site,
    posts: opts.posts,
  });
  if (!started.ok || !started.runId) {
    throw new Error(`AISEO audit failed to start: ${started.error || "no run id"}`);
  }
  const deadline = Date.now() + CREATED_POSTS_AUDIT_MAX_MS;
  while (Date.now() < deadline) {
    if (opts.signal?.aborted) throw new Error("Cancelled");
    const run = await fetchAgentRun(teamId, started.runId);
    if (!run) throw new Error(`AISEO audit run ${started.runId} was not found.`);
    const result = (run.result ?? {}) as {
      scores?: AiseoAuditPageScore[];
      googleDriveDocWebViewLink?: string;
    };
    if (run.status === "done" || run.status === "failed") {
      const scores = Array.isArray(result.scores) ? result.scores : [];
      const docLink = result.googleDriveDocWebViewLink?.trim() ?? "";
      const error = run.status === "failed" ? run.errorMessage || "AISEO audit failed" : "";
      if (error && scores.length === 0) throw new Error(`AISEO audit failed: ${error}`);
      return { docLink, scores, error };
    }
    if (run.status === "cancelled") throw new Error("AISEO audit was cancelled.");
    await new Promise((resolve) => window.setTimeout(resolve, CREATED_POSTS_AUDIT_POLL_MS));
  }
  throw new Error(`AISEO audit run ${started.runId} did not finish in 45 minutes.`);
}

export function formatAuditReceiptLines(audit: {
  docLink: string;
  scores: AiseoAuditPageScore[];
  error: string;
}): string[] {
  const score = (n: number | null) => (n == null ? "?" : String(n));
  const lines: string[] = [];
  for (const s of audit.scores) {
    const changes = Array.isArray(s.changes) ? s.changes.filter((c) => c?.trim()) : [];
    const changeTag = changes.length > 0 ? ` (${changes.length} Neo MCP fix${changes.length === 1 ? "" : "es"})` : "";
    lines.push(
      `${s.url || s.title}: AISEO ${score(s.beforeScore)}/100 -> ${score(s.afterScore)}/100${changeTag}${s.error ? ` (error: ${s.error})` : ""}`,
    );
  }
  lines.push(audit.docLink ? `Google Doc fix brief: ${audit.docLink}` : "Google Doc fix brief: not created");
  if (audit.error) lines.push(`Audit error: ${audit.error}`);
  return lines;
}
