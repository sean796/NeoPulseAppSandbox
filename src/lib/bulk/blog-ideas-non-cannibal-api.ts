import { backendApiUrl } from "@/lib/wordpress-api/connection";
import { neoPulseApiHeaders } from "@/lib/neo-pulse-api-headers";
import { logger } from "@/lib/logger";
import type { BulkSitemapScopeTag } from "@/lib/bulk/bulk-sitemap-mode";

export type BlogIdeasNonCannibalIdea = {
  keyword: string;
  title: string;
  meta_description: string;
  slug: string;
  notes: string;
};

export type BlogIdeasNonCannibalResult = {
  ok: boolean;
  ideas?: BlogIdeasNonCannibalIdea[];
  postCount?: number;
  promptWatchCount?: number;
  error?: string;
};

export async function fetchBlogIdeasNonCannibal(opts: {
  siteId: string;
  siteName?: string;
  siteUrl: string;
  username: string;
  appPassword: string;
  count: number;
  topic?: string;
  gscKeywords?: string[];
  contentScope?: BulkSitemapScopeTag[];
  slots?: Array<{ keyword: string; modifier: string }>;
  promptWatchApiKey?: string;
}): Promise<BlogIdeasNonCannibalResult> {
  const started = performance.now();
  logger.start(`POST /api/blog-ideas/non-cannibal | ${opts.siteName ?? opts.siteId}`);
  const res = await fetch(backendApiUrl("/blog-ideas/non-cannibal"), {
    method: "POST",
    credentials: "include",
    headers: neoPulseApiHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({
      siteId: opts.siteId,
      siteName: opts.siteName,
      siteUrl: opts.siteUrl,
      username: opts.username,
      appPassword: opts.appPassword,
      count: opts.count,
      topic: opts.topic ?? "",
      gscKeywords: opts.gscKeywords ?? [],
      contentScope: opts.contentScope ?? ["posts"],
      slots: opts.slots ?? [],
      ...(opts.promptWatchApiKey?.trim()
        ? { promptWatchApiKey: opts.promptWatchApiKey.trim() }
        : {}),
    }),
  });
  const data = (await res.json().catch(() => ({}))) as BlogIdeasNonCannibalResult;
  logger.success(
    `POST /api/blog-ideas/non-cannibal | ${res.status} | ${((performance.now() - started) / 1000).toFixed(1)}s | ${data.ideas?.length ?? data.error ?? ""}${data.promptWatchCount ? ` | pw:${data.promptWatchCount}` : ""}`,
  );

  if (!res.ok || data.ok === false) {
    return {
      ok: false,
      error: data.error || `HTTP ${res.status}`,
      ideas: data.ideas,
      postCount: data.postCount,
      promptWatchCount: data.promptWatchCount,
    };
  }

  return {
    ok: true,
    ideas: data.ideas,
    postCount: data.postCount,
    promptWatchCount: data.promptWatchCount,
  };
}
