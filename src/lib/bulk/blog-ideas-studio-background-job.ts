/**
 * Blog Ideas Studio work as a background job: Ideas, then create posts.
 * Does not touch the open UI. Uses the client record from the client URL.
 */
import type { WordPressSite } from "@/components/integrations/types";
import { resolvePromptBulkIdeasContext } from "@/lib/bulk/prompt-bulk-ideas-context";
import { mapNonCannibalIdeasToRows } from "@/lib/bulk/prompt-bulk-ideas-simple";
import { fetchBlogIdeasNonCannibal } from "@/lib/bulk/blog-ideas-non-cannibal-api";
import type { BlogIdeasStudioRunResult } from "@/lib/bulk/blog-ideas-studio-trigger";
import { defaultSplashStatusForStep } from "@/hooks/bulk/use-bulk-splash-ai-status";
import { runPostCreatorBulkRows } from "@/lib/post-creator/post-creator-bulk-runner";
import {
  buildPostCreatorWordPressPosting,
  resolvePostCreatorSchedule,
} from "@/lib/post-creator/post-creator-schedule";
import type { PostCreatorExecutionPayload } from "@/lib/tasks-types";
import { logger } from "@/lib/logger";

function isApiJargon(label: string): boolean {
  const s = label.toLowerCase();
  return (
    s.includes("[llm]") ||
    s.includes("maxtokens") ||
    s.includes("dataforseo") ||
    s.includes("openrouter") ||
    s.includes("deepseek") ||
    s.includes("prompt ") && s.includes("chars")
  );
}

function nextMonthStartYmd(now = new Date()): string {
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  const year = m === 12 ? y + 1 : y;
  const month = m === 12 ? 1 : m + 1;
  return `${year}-${String(month).padStart(2, "0")}-01`;
}

export async function runBlogIdeasStudioBackgroundJob(args: {
  site: WordPressSite;
  postCount: number;
  signal?: AbortSignal;
  onProgress?: (step: string, progress: number) => void;
  onUploadedPosts?: (posts: NonNullable<BlogIdeasStudioRunResult["uploadedPosts"]>) => void;
}): Promise<BlogIdeasStudioRunResult> {
  const postCount = Math.max(1, Math.floor(Number(args.postCount) || 0));
  const site = args.site;
  if (!site?.id?.trim()) {
    throw new Error("Client from client URL is required.");
  }
  if (args.signal?.aborted) {
    throw new Error("Cancelled");
  }

  // Local splash only. No model call during ideas or upload progress.
  const report = (step: string, progress: number) => {
    const pair = defaultSplashStatusForStep(step);
    const line = pair.status.trim() || step.trim();
    if (line && !isApiJargon(line)) {
      args.onProgress?.(line, progress);
    }
  };

  report("Generating blog ideas", 5);
  logger.start(`[Blog Ideas Studio] Starting background fill for ${site.name} (${postCount} posts)`);
  const ideasContext = await resolvePromptBulkIdeasContext(site);
  if (!ideasContext.isReady) {
    throw new Error(
      "Site sitemap inventory and Data Repo keywords must be loaded before generating ideas.",
    );
  }

  if (args.signal?.aborted) {
    throw new Error("Cancelled");
  }

  report(`Generating ${postCount} blog ideas`, 20);
  const neo = await fetchBlogIdeasNonCannibal({
    siteId: site.id,
    siteName: site.name,
    siteUrl: site.siteUrl,
    count: postCount,
    gscKeywords: ideasContext.gscKeywords,
    contentScope: ["posts"],
  });
  if (!neo.ok || !neo.ideas) {
    throw new Error(neo.error || "Neo MCP blog ideas failed.");
  }
  if (neo.ideas.length !== postCount) {
    throw new Error(`Blog Ideas Studio returned ${neo.ideas.length}/${postCount} ideas.`);
  }
  const rows = mapNonCannibalIdeasToRows({
    ideas: neo.ideas,
    brandName: site.name,
  });
  logger.info(`[Blog Ideas Studio] Generated ${rows.length} ideas`, rows.map((r) => r.title));

  if (args.signal?.aborted) {
    throw new Error("Cancelled");
  }

  const monthStart = nextMonthStartYmd();
  const payload: PostCreatorExecutionPayload = {
    postCount,
    scheduleTimesPerMonth: postCount,
    keywordSource: "gsc",
    sitemapType: "post",
    featuredImage: true,
    postDestination: "wordpress",
    scheduleFrequency: "custom",
    scheduleCustomStartDate: monthStart,
    scheduleStartDay: 1,
    scheduleStartTime: "09:00",
    scheduleStaggerOptimized: true,
    targetBucket: "posts",
    saveLocalArchive: true,
  };
  const schedule = resolvePostCreatorSchedule(payload);
  const wordPressPosting = buildPostCreatorWordPressPosting(site, rows.length, schedule, payload);

  report("Creating posts", 40);
  const bulk = await runPostCreatorBulkRows({
    site,
    rows,
    wordPressPosting,
    schedule,
    skipRowAiseoAudit: true,
    isCancelled: async () => Boolean(args.signal?.aborted),
    onProgress: (p) => {
      const pct = 40 + Math.floor((60 * (p.rowIndex + 1)) / Math.max(1, p.totalRows));
      report(p.message, Math.min(99, pct));
      if (p.uploadedPosts?.length) args.onUploadedPosts?.(p.uploadedPosts);
    },
  });

  logger.done(`[Blog Ideas Studio] Finished ${bulk.created}/${postCount} posts for ${site.name}`, bulk.urls);
  return {
    created: bulk.created,
    failed: bulk.failed,
    urls: bulk.urls,
    uploadedPosts: bulk.uploadedPosts,
  };
}
