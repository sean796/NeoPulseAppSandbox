/**
 * Posts gap Creator Studio and Entities package fill.
 * Persists uploaded pages so a reload can finish the remaining posts.
 */
import type { WordPressSite } from "@/components/integrations/types";
import { fetchAgentRun } from "@/lib/agent-runs-api";
import { auditCreatedPosts, formatAuditReceiptLines } from "@/lib/aiseo-audit/aiseo-audit-api";
import { runBlogIdeasStudioBackgroundJob } from "@/lib/bulk/blog-ideas-studio-background-job";
import { runEntitiesContentGapCheck } from "@/lib/entities-content-gap/entities-content-gap-api";
import { runEntitiesPackageFillJob } from "@/lib/entities-content-gap/entities-package-fill-job";
import type { PostCreatorUploadedPost } from "@/lib/post-creator/post-creator-agent-harness";
import { runPostsContentGapCheck } from "@/lib/posts-content-gap/posts-content-gap-api";
import { getWorkspaceTask, patchWorkspaceTask, startWorkspaceTask } from "@/lib/task-manager/runtime-store";
import type { WorkspaceTask, WorkspaceTaskRunContext } from "@/lib/task-manager/types";
import { logger } from "@/lib/logger";

export type ProfileGapFillKind = "posts" | "entities";

export function isProfileGapFillTask(task: WorkspaceTask): boolean {
  if (task.agentRunId) return false;
  if (task.kind === "blog_ideas_studio") return true;
  return task.kind === "entities_content_gap_check" && task.title === "Entities package fill";
}

export function remainingFillCount(target: number, uploaded: PostCreatorUploadedPost[]): number {
  return Math.max(0, Math.floor(target) - uploaded.filter((p) => p.url?.trim()).length);
}

export function mergeUploadedPosts(
  prior: PostCreatorUploadedPost[],
  next: PostCreatorUploadedPost[],
): PostCreatorUploadedPost[] {
  const out: PostCreatorUploadedPost[] = [];
  const seen = new Set<string>();
  for (const post of [...prior, ...next]) {
    const url = post.url?.trim();
    if (!url || seen.has(url)) continue;
    seen.add(url);
    out.push({ ...post, url });
  }
  return out;
}

function patchFillRestore(
  taskId: string,
  patch: {
    fillTargetCount?: number;
    fillUploadedPosts?: PostCreatorUploadedPost[];
    fillPublishTime?: string;
    fillMonth?: string;
    fillTeamId?: number;
  },
): void {
  const current = getWorkspaceTask(taskId);
  if (!current) return;
  patchWorkspaceTask(taskId, {
    restore: { ...current.restore, ...patch },
  });
}

async function pollGapCountRun(teamId: number, runId: number, signal: AbortSignal): Promise<Record<string, unknown>> {
  for (let attempt = 0; attempt < 90; attempt += 1) {
    if (signal.aborted) throw new Error("Cancelled");
    const run = await fetchAgentRun(teamId, runId);
    if (!run) throw new Error(`Gap count run ${runId} was not found.`);
    if (run.status === "done") {
      return (run.result ?? {}) as Record<string, unknown>;
    }
    if (run.status === "failed") {
      throw new Error(run.errorMessage || "Gap count failed.");
    }
    if (run.status === "cancelled") {
      throw new Error("Gap count was cancelled.");
    }
    await new Promise((resolve) => window.setTimeout(resolve, 2000));
  }
  throw new Error(`Gap count run ${runId} did not finish.`);
}

async function recountRemainingGap(args: {
  kind: ProfileGapFillKind;
  site: WordPressSite;
  teamId: number;
  month?: string;
  signal: AbortSignal;
}): Promise<{ remaining: number; publishTime?: string }> {
  const started =
    args.kind === "posts"
      ? await runPostsContentGapCheck({
          siteId: args.site.id,
          siteName: args.site.name,
          siteUrl: args.site.siteUrl,
          teamId: args.teamId,
          month: args.month,
        })
      : await runEntitiesContentGapCheck({
          siteId: args.site.id,
          siteName: args.site.name,
          siteUrl: args.site.siteUrl,
          teamId: args.teamId,
          month: args.month,
        });
  if (!started.ok || !started.runId) {
    throw new Error(started.error?.trim() || "Gap recount failed to start.");
  }
  const result = await pollGapCountRun(args.teamId, started.runId, args.signal);
  if (result.goalMet === true) return { remaining: 0 };
  const remaining = Number(
    args.kind === "posts"
      ? (result.postCount ?? result.gap ?? 0)
      : (result.entityPageCount ?? result.gap ?? 0),
  );
  const count = result.count && typeof result.count === "object"
    ? (result.count as { publishTimeHint?: string })
    : undefined;
  return {
    remaining: Number.isFinite(remaining) ? Math.max(0, Math.floor(remaining)) : 0,
    publishTime: count?.publishTimeHint,
  };
}

async function auditFillPages(args: {
  ctx: WorkspaceTaskRunContext;
  site: WordPressSite;
  teamId?: number;
  uploaded: PostCreatorUploadedPost[];
  createdLabel: string;
}): Promise<void> {
  args.ctx.patch({
    progress: 99,
    step: `${args.createdLabel}. Running AISEO audit`,
    logLines: args.uploaded.map((p) => p.url),
  });
  const audit = await auditCreatedPosts({
    site: args.site,
    teamId: args.teamId,
    posts: args.uploaded.map((p) => ({ postId: p.postId, url: p.url, title: p.title })),
    signal: args.ctx.signal,
  });
  args.ctx.patch({
    step: `${args.createdLabel}. AISEO audit ${audit.error ? "failed" : "done"}`,
    logLines: formatAuditReceiptLines(audit),
  });
  if (audit.error) throw new Error(audit.error);
}

export async function runProfileGapFillJob(
  ctx: WorkspaceTaskRunContext,
  site: WordPressSite,
  kind: ProfileGapFillKind,
): Promise<void> {
  const task = getWorkspaceTask(ctx.taskId);
  const restore = task?.restore ?? {};
  const teamId = restore.fillTeamId;
  let uploaded = mergeUploadedPosts(restore.fillUploadedPosts ?? [], []);
  let target = Number(restore.fillTargetCount ?? 0);
  let publishTime = restore.fillPublishTime;

  if (!(target > 0)) {
    if (!teamId) throw new Error("Gap fill needs an active team to resume.");
    ctx.patch({ step: "Checking remaining gap", progress: 5 });
    const recounted = await recountRemainingGap({
      kind,
      site,
      teamId,
      month: restore.fillMonth,
      signal: ctx.signal,
    });
    target = uploaded.length + recounted.remaining;
    if (recounted.publishTime) publishTime = recounted.publishTime;
    patchFillRestore(ctx.taskId, {
      fillTargetCount: target,
      fillUploadedPosts: uploaded,
      fillPublishTime: publishTime,
      fillTeamId: teamId,
    });
  }

  const remaining = remainingFillCount(target, uploaded);
  if (remaining < 1) {
    if (uploaded.length === 0) {
      ctx.patch({ step: "Gap already filled", progress: 100 });
      return;
    }
    await auditFillPages({
      ctx,
      site,
      teamId,
      uploaded,
      createdLabel: `Created ${uploaded.length} ${kind === "posts" ? "post" : "service-area page"}${uploaded.length === 1 ? "" : "s"}`,
    });
    return;
  }

  const onUploaded = (posts: PostCreatorUploadedPost[]) => {
    uploaded = mergeUploadedPosts(uploaded, posts);
    patchFillRestore(ctx.taskId, { fillUploadedPosts: uploaded, fillTargetCount: target });
  };

  if (kind === "posts") {
    const result = await runBlogIdeasStudioBackgroundJob({
      site,
      postCount: remaining,
      signal: ctx.signal,
      onProgress: (step, progress) => ctx.patch({ step, progress }),
      onUploadedPosts: onUploaded,
    });
    uploaded = mergeUploadedPosts(uploaded, result.uploadedPosts ?? []);
    patchFillRestore(ctx.taskId, { fillUploadedPosts: uploaded, fillTargetCount: target });
    if (result.created < remaining) {
      throw new Error(`Blog Ideas Studio created ${result.created}/${remaining} posts.`);
    }
  } else {
    const fill = await runEntitiesPackageFillJob({
      site,
      entityPageCount: remaining,
      publishTime,
      signal: ctx.signal,
      onProgress: (step, progress) => ctx.patch({ step, progress }),
      onUploadedPosts: onUploaded,
    });
    uploaded = mergeUploadedPosts(uploaded, fill.uploadedPosts);
    patchFillRestore(ctx.taskId, { fillUploadedPosts: uploaded, fillTargetCount: target });
    if (fill.created < remaining) {
      throw new Error(`Entities package fill created ${fill.created}/${remaining} service-area pages.`);
    }
  }

  await auditFillPages({
    ctx,
    site,
    teamId,
    uploaded,
    createdLabel: `Created ${uploaded.length} ${kind === "posts" ? "post" : "service-area page"}${uploaded.length === 1 ? "" : "s"}`,
  });
}

export async function startProfileGapFillTask(args: {
  kind: ProfileGapFillKind;
  site: WordPressSite;
  href: string;
  targetCount: number;
  teamId?: number;
  month?: string;
  publishTime?: string;
}): Promise<void> {
  const title = args.kind === "posts" ? "Creator Studio" : "Entities package fill";
  const taskKind = args.kind === "posts" ? "blog_ideas_studio" : "entities_content_gap_check";
  logger.start(`[${title}] Creating ${args.targetCount} page(s) for ${args.site.name}`);
  await startWorkspaceTask({
    title,
    kind: taskKind,
    siteId: args.site.id,
    href: args.href,
    restore: {
      fillTargetCount: args.targetCount,
      fillUploadedPosts: [],
      fillPublishTime: args.publishTime,
      fillMonth: args.month,
      fillTeamId: args.teamId,
    },
    run: (ctx) => runProfileGapFillJob(ctx, args.site, args.kind),
  });
}
