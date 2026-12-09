import { backendApiUrl } from "@/lib/wordpress-api/connection";
import { neoPulseApiHeaders } from "@/lib/neo-pulse-api-headers";
import type { ReportingOverviewBrief } from "@/lib/reporting/reporting-overview-brief";
import type { DetailedFixPlan } from "@/lib/reporting/reporting-fix-plan";
import type { WeeklySummaryMetrics } from "@/lib/task-summary-email/task-summary-email-metrics";
import type { GoogleSeoArchiveState } from "@/lib/google-seo-updates/google-seo-live-prompt";
import type { ChangelogEntry } from "@/lib/changelog/changelog-api";

export type ReportingOverviewShareIssueResult = {
  ok: boolean;
  shareUrl?: string;
  token?: string;
  error?: string;
};

export type MonthlyEditorialItem = {
  id: number;
  title: string;
  url: string;
  date: string;
  status: string;
};

export type MonthlyEditorialSummary = {
  month: string;
  posts: MonthlyEditorialItem[];
  sap: MonthlyEditorialItem[];
};

export type ReportingOverviewSharePayload = {
  ok: boolean;
  error?: string;
  metrics?: WeeklySummaryMetrics | null;
  briefSnapshot?: {
    brief: ReportingOverviewBrief;
    generatedAt?: string;
    fingerprint?: string;
    plansByKey?: Record<string, DetailedFixPlan>;
    taskStatusByTitle?: Record<string, string>;
  } | null;
  googleSeoArchive?: GoogleSeoArchiveState | null;
  changelogEntries?: ChangelogEntry[];
  siteShareUrls?: Record<string, string>;
  monthlyEditorialBySite?: Record<string, MonthlyEditorialSummary>;
  taskStatusByTitle?: Record<string, string>;
  taskDocUrlByTitle?: Record<string, string>;
};

export async function issueReportingOverviewShareLink(args?: {
  brief?: ReportingOverviewBrief;
  generatedAt?: string;
  fingerprint?: string;
  plansByKey?: Record<string, DetailedFixPlan>;
  taskStatusByTitle?: Record<string, string>;
}): Promise<ReportingOverviewShareIssueResult> {
  const res = await fetch(backendApiUrl("/organic-dashboard/white-label/issue-overview-share"), {
    method: "POST",
    credentials: "include",
    headers: neoPulseApiHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(args ?? {}),
  });
  const data = (await res.json().catch(() => ({}))) as ReportingOverviewShareIssueResult;
  if (!res.ok || !data.ok) {
    return { ok: false, error: data.error || `HTTP ${res.status}` };
  }
  return data;
}

export async function fetchReportingOverviewShare(
  token?: string,
  signal?: AbortSignal,
): Promise<ReportingOverviewSharePayload> {
  const params = new URLSearchParams();
  if (token?.trim()) params.set("wlk", token.trim());
  const qs = params.toString();
  const res = await fetch(
    backendApiUrl(`/organic-dashboard/white-label/overview-share${qs ? `?${qs}` : ""}`),
    {
      method: "GET",
      credentials: "include",
      headers: neoPulseApiHeaders(),
      signal,
    },
  );
  const data = (await res.json().catch(() => ({}))) as ReportingOverviewSharePayload;
  if (!res.ok || !data.ok) {
    throw new Error(data.error || `Overview share failed (${res.status})`);
  }
  return data;
}
