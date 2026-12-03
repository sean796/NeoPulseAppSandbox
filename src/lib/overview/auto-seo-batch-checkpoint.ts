import type { OverviewSitemapSource } from "@/lib/overview/overview-sitemap-source";

const STORAGE_KEY = "neo-pulse-auto-seo-batch-checkpoint-v1";

export type AutoSeoBatchJobSnapshot = {
  url: string;
  pos: number;
  postId?: number;
  postType?: string;
  focusKeyword?: string;
  title?: string;
  aiTitle?: string;
  aiMeta?: string;
  metaDescription?: string;
  seoResearch?: string;
  contentFormat?: string;
  elementorDataJson?: string;
};

export type AutoSeoBatchCheckpoint = {
  taskId: string;
  siteId: string;
  siteUrl: string;
  siteName: string;
  username: string;
  appPassword: string;
  sitemapSource: OverviewSitemapSource;
  openRouterKey: string;
  entitySitemapUrl?: string;
  manualEndpoint?: string;
  jobs: AutoSeoBatchJobSnapshot[];
  completedUrls: string[];
  failedUrls: Record<string, string>;
  updatedAt: number;
};

function canUseStorage(): boolean {
  return typeof localStorage !== "undefined";
}

function isValidJob(value: unknown): value is AutoSeoBatchJobSnapshot {
  if (!value || typeof value !== "object") return false;
  const row = value as Partial<AutoSeoBatchJobSnapshot>;
  return typeof row.url === "string" && row.url.trim().length > 0 && typeof row.pos === "number";
}

function isValidCheckpoint(value: unknown): value is AutoSeoBatchCheckpoint {
  if (!value || typeof value !== "object") return false;
  const row = value as Partial<AutoSeoBatchCheckpoint>;
  return (
    typeof row.taskId === "string" &&
    row.taskId.trim().length > 0 &&
    typeof row.siteId === "string" &&
    row.siteId.trim().length > 0 &&
    typeof row.siteUrl === "string" &&
    row.siteUrl.trim().length > 0 &&
    typeof row.username === "string" &&
    typeof row.appPassword === "string" &&
    (row.sitemapSource === "pages" ||
      row.sitemapSource === "posts" ||
      row.sitemapSource === "sap") &&
    typeof row.openRouterKey === "string" &&
    Array.isArray(row.jobs) &&
    row.jobs.every(isValidJob) &&
    Array.isArray(row.completedUrls) &&
    typeof row.failedUrls === "object" &&
    row.failedUrls != null &&
    typeof row.updatedAt === "number"
  );
}

export function readAutoSeoBatchCheckpoint(): AutoSeoBatchCheckpoint | null {
  if (!canUseStorage()) return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!isValidCheckpoint(parsed)) {
      localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function writeAutoSeoBatchCheckpoint(checkpoint: AutoSeoBatchCheckpoint): void {
  if (!canUseStorage()) return;
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        ...checkpoint,
        updatedAt: Date.now(),
      }),
    );
  } catch {
    /* ignore quota / private mode */
  }
}

export function clearAutoSeoBatchCheckpoint(taskId?: string): void {
  if (!canUseStorage()) return;
  try {
    if (taskId) {
      const current = readAutoSeoBatchCheckpoint();
      if (current && current.taskId !== taskId) return;
    }
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

export function markAutoSeoBatchUrlCompleted(url: string): AutoSeoBatchCheckpoint | null {
  const current = readAutoSeoBatchCheckpoint();
  if (!current) return null;
  const key = url.trim();
  if (!key) return current;
  const completedUrls = current.completedUrls.includes(key)
    ? current.completedUrls
    : [...current.completedUrls, key];
  const failedUrls = { ...current.failedUrls };
  delete failedUrls[key];
  const next: AutoSeoBatchCheckpoint = {
    ...current,
    completedUrls,
    failedUrls,
    updatedAt: Date.now(),
  };
  writeAutoSeoBatchCheckpoint(next);
  return next;
}

export function markAutoSeoBatchUrlFailed(
  url: string,
  message: string,
): AutoSeoBatchCheckpoint | null {
  const current = readAutoSeoBatchCheckpoint();
  if (!current) return null;
  const key = url.trim();
  if (!key) return current;
  const next: AutoSeoBatchCheckpoint = {
    ...current,
    completedUrls: current.completedUrls.filter((item) => item !== key),
    failedUrls: {
      ...current.failedUrls,
      [key]: message.trim() || "Failed",
    },
    updatedAt: Date.now(),
  };
  writeAutoSeoBatchCheckpoint(next);
  return next;
}

export function remainingAutoSeoBatchJobs(
  checkpoint: AutoSeoBatchCheckpoint,
): AutoSeoBatchJobSnapshot[] {
  const done = new Set(checkpoint.completedUrls.map((url) => url.trim()).filter(Boolean));
  return checkpoint.jobs.filter((job) => !done.has(job.url.trim()));
}
