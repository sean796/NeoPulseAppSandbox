/**
 * Fetch completed automated Audits and Property Skill runs for the Weekly Summary date range
 * and map them into standard TaskSummarySourceTask entries.
 */

import { backendApiUrl } from "@/lib/wordpress-api/connection";
import { neoPulseApiHeaders } from "@/lib/neo-pulse-api-headers";
import type { AgentRun } from "@/lib/agent-runs-types";
import type { SummaryClient } from "@/lib/task-summary-email/task-summary-email-metrics";
import {
  normalizeTaskSummaryUrl,
  type TaskSummarySourceTask,
} from "@/lib/task-summary-email/task-summary-email-types";
import { extractGoogleDocUrlFromText } from "@/lib/task-summary-email/task-summary-email-sources";

export const AUDIT_AND_SKILL_RECIPE_KEYS: ReadonlySet<string> = new Set([
  "aiseo_blog_audit",
  "cannibalization_audit",
  "editorial_content_audit",
  "fact_checker",
  "html_proof",
  "originality_authority",
  "semrush_safe_fix",
  "posts_content_gap_check",
  "entities_content_gap_check",
  "content_gap_check",
  "money_page_internal_links",
  "nap_contact_link_check",
  "hunter_douglas_sitemap_optimizer",
  "chatgpt_website_audit",
  "dfs_llm_article_audit",
]);

function parseDay(value: string | null | undefined): string | null {
  const raw = (value ?? "").trim();
  if (!raw) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
  const ms = Date.parse(raw);
  if (Number.isNaN(ms)) return null;
  return new Date(ms).toISOString().slice(0, 10);
}

function runTimestamp(run: AgentRun): string {
  return run.finishedAt || run.updatedAt || run.createdAt || "";
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function numField(obj: Record<string, unknown> | null, key: string): number | null {
  if (!obj) return null;
  const v = obj[key];
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function strField(obj: Record<string, unknown> | null, key: string): string {
  if (!obj) return "";
  const v = obj[key];
  return typeof v === "string" ? v.trim() : "";
}

function cleanBaseTitle(run: AgentRun, siteName: string): string {
  const raw = (run.title || run.recipeTitle || run.recipeKey).trim();
  if (!siteName) return raw;
  const lower = raw.toLowerCase();
  const suffix = `: ${siteName.toLowerCase()}`;
  if (lower.endsWith(suffix) && raw.length > suffix.length) {
    return raw.slice(0, raw.length - suffix.length).trim();
  }
  const prefix = `${siteName.toLowerCase()}: `;
  if (lower.startsWith(prefix) && raw.length > prefix.length) {
    return raw.slice(prefix.length).trim();
  }
  return raw;
}

function formatResultTag(run: AgentRun): string {
  const res = asRecord(run.result);
  if (!res) return "";
  const parts: string[] = [];
  const pageCount = numField(res, "pageCount");
  const findingCount = numField(res, "findingCount");
  const claimCount = numField(res, "claimCount");
  const redirectCount = numField(res, "redirectCount");
  const applied = numField(res, "applied");
  const fixed = numField(res, "fixed");
  const gap = numField(res, "gap");

  if (pageCount !== null && pageCount > 0) parts.push(`${pageCount} pages`);
  if (findingCount !== null && findingCount > 0) parts.push(`${findingCount} findings`);
  if (claimCount !== null && claimCount > 0) parts.push(`${claimCount} claims`);
  if (redirectCount !== null && redirectCount > 0) parts.push(`${redirectCount} redirects`);
  if (applied !== null && applied > 0) parts.push(`${applied} applied`);
  if (fixed !== null && fixed > 0) parts.push(`${fixed} fixed`);
  if (gap !== null && gap > 0) parts.push(`${gap} gap`);
  return parts.slice(0, 2).join(", ");
}

function extractRunDocUrl(run: AgentRun): string | undefined {
  const res = asRecord(run.result);
  if (!res) return undefined;
  const nestedDrive = asRecord(res.googleDrive);
  const nestedCompletion = asRecord(res.completionDoc);
  const nestedReport = asRecord(res.report);
  const link =
    strField(res, "completionDocWebViewLink") ||
    strField(res, "googleDriveWebViewLink") ||
    strField(res, "googleDriveDocWebViewLink") ||
    strField(res, "googleDriveSheetWebViewLink") ||
    strField(res, "googleDocUrl") ||
    strField(res, "auditDocUrl") ||
    strField(res, "docUrl") ||
    strField(res, "reportUrl") ||
    strField(nestedCompletion, "webViewLink") ||
    strField(nestedDrive, "webViewLink") ||
    strField(nestedReport, "webViewLink");
  return (
    normalizeTaskSummaryUrl(link) ??
    extractGoogleDocUrlFromText(strField(res, "summary")) ??
    extractGoogleDocUrlFromText(strField(res, "message"))
  );
}

function formatResultDescription(run: AgentRun): string {
  const res = asRecord(run.result);
  if (!res) return "";
  const lines: string[] = [];
  const summary = strField(res, "summary") || strField(res, "message");
  if (summary) lines.push(summary);
  const rollup = asRecord(res.rollup);
  const rollupSummary = strField(rollup, "summary");
  if (rollupSummary && rollupSummary !== summary) lines.push(rollupSummary);
  const tag = formatResultTag(run);
  if (tag) lines.push(`Metrics: ${tag}`);
  const link = extractRunDocUrl(run);
  if (link) lines.push(`Report: ${link}`);
  return lines.join("\n");
}

/** Attach completion/Drive doc links from done AgentRuns onto matching Manager tasks missing a docUrl. */
export function enrichManagerTasksWithRunDocs(
  tasks: TaskSummarySourceTask[],
  runs: AgentRun[],
): TaskSummarySourceTask[] {
  const docByTaskId = new Map<string, string>();
  for (const run of runs) {
    if (run.status !== "done" || !(run.taskId > 0)) continue;
    const key = `manager-${run.taskId}`;
    if (docByTaskId.has(key)) continue;
    const docUrl = extractRunDocUrl(run);
    if (docUrl) docByTaskId.set(key, docUrl);
  }
  if (docByTaskId.size === 0) return tasks;
  return tasks.map((task) => {
    if (task.docUrl) return task;
    const fromRun = docByTaskId.get(task.id);
    return fromRun ? { ...task, docUrl: fromRun } : task;
  });
}

/**
 * Fetch completed runs from /api/agent-runs bounded to [rangeStartIso, rangeEndIso].
 * Fails fast on non-OK HTTP responses or { ok: false }.
 */
export async function fetchCompletedAuditRunsForSummary(args: {
  teamId: number;
  rangeStartIso: string;
  rangeEndIso: string;
  signal?: AbortSignal;
}): Promise<AgentRun[]> {
  const params = new URLSearchParams({
    teamId: String(args.teamId),
    status: "done",
    since: args.rangeStartIso,
    until: args.rangeEndIso,
    limit: "500",
  });
  const res = await fetch(backendApiUrl(`/agent-runs?${params.toString()}`), {
    method: "GET",
    credentials: "include",
    cache: "no-store",
    headers: neoPulseApiHeaders({ Accept: "application/json" }),
    signal: args.signal,
  });
  const data = (await res.json().catch(() => null)) as
    | { ok?: boolean; runs?: AgentRun[]; error?: string }
    | null;
  if (!res.ok || !data?.ok || !Array.isArray(data.runs)) {
    throw new Error(data?.error || `Audit runs failed to load (HTTP ${res.status}).`);
  }
  return data.runs;
}

/**
 * Convert completed audit & property skill AgentRuns into standard TaskSummarySourceTask items.
 * - Filters to AUDIT_AND_SKILL_RECIPE_KEYS with status === "done".
 * - Skips any run whose taskId is already present in existingTasks (manager-${taskId}).
 * - Collapses repeated runs of the same (siteId, recipeKey) to the newest run in the period.
 */
export function auditRunsToSummaryTasks(args: {
  runs: AgentRun[];
  existingTasks: TaskSummarySourceTask[];
  siteNameById?: Map<string, string>;
}): TaskSummarySourceTask[] {
  const existingTaskIds = new Set(args.existingTasks.map((t) => t.id));
  const grouped = new Map<string, { latest: AgentRun; count: number }>();

  for (const run of args.runs) {
    if (run.status !== "done") continue;
    if (!AUDIT_AND_SKILL_RECIPE_KEYS.has(run.recipeKey)) continue;
    if (run.taskId > 0 && existingTaskIds.has(`manager-${run.taskId}`)) continue;

    const siteId = (run.context?.siteId ?? "").trim();
    const key = `${siteId || "__none__"}::${run.recipeKey}`;
    const prev = grouped.get(key);
    if (!prev) {
      grouped.set(key, { latest: run, count: 1 });
      continue;
    }
    const isNewer = runTimestamp(run).localeCompare(runTimestamp(prev.latest)) > 0;
    grouped.set(key, {
      latest: isNewer ? run : prev.latest,
      count: prev.count + 1,
    });
  }

  const out: TaskSummarySourceTask[] = [];
  for (const { latest, count } of grouped.values()) {
    const siteId = (latest.context?.siteId ?? "").trim();
    const siteName = siteId
      ? (args.siteNameById?.get(siteId) ?? siteId)
      : "Across accounts";
    const baseTitle = cleanBaseTitle(latest, siteId ? siteName : "");
    const tag = formatResultTag(latest);
    const repeatSuffix = count > 1 ? `${count} runs` : "";
    const detailParts = [tag, repeatSuffix].filter(Boolean);
    const title = detailParts.length > 0 ? `${baseTitle} (${detailParts.join(", ")})` : baseTitle;

    const docUrl = extractRunDocUrl(latest);
    out.push({
      id: `agent-run-${latest.id}`,
      source: "agent_run",
      title,
      description: formatResultDescription(latest),
      status: "done",
      siteId,
      siteName,
      siteIds: siteId ? [siteId] : [],
      siteNames: siteId ? [siteName] : [],
      completedAt: parseDay(runTimestamp(latest)),
      dueDate: null,
      ...(docUrl ? { docUrl } : {}),
    });
  }

  return out;
}

function formatMonthLabel(monthYm: string): string {
  if (!/^\d{4}-\d{2}$/.test(monthYm)) return monthYm;
  const parsed = new Date(`${monthYm}-01T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return monthYm;
  return parsed.toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
}

/**
 * Convert next month's created/scheduled blog posts and entity (SAP) pages from
 * White Label summary metrics into standard completed TaskSummarySourceTask entries.
 */
export function nextMonthEditorialToSummaryTasks(args: {
  clients: SummaryClient[];
  completedAt: string;
}): TaskSummarySourceTask[] {
  const out: TaskSummarySourceTask[] = [];
  for (const client of args.clients) {
    const editorial = client.nextMonthEditorial;
    if (!editorial) continue;
    const siteId = (client.site.id ?? "").trim();
    const siteName = (client.site.name ?? siteId).trim();
    if (!siteId) continue;
    const monthLabel = formatMonthLabel(editorial.month);

    for (const post of editorial.posts ?? []) {
      const title = (post.title || "").trim();
      if (!title) continue;
      const prefix = post.status === "future" ? `Scheduled blog post (${monthLabel})` : `Blog post (${monthLabel})`;
      const postUrl = normalizeTaskSummaryUrl(post.url);
      out.push({
        id: `editorial-post-${siteId}-${post.id}`,
        source: "agent_run",
        title: `${prefix}: ${title}`,
        description: [post.date ? `Date: ${post.date}` : "", post.url ? `URL: ${post.url}` : ""]
          .filter(Boolean)
          .join("\n"),
        status: "done",
        siteId,
        siteName,
        siteIds: [siteId],
        siteNames: [siteName],
        completedAt: args.completedAt,
        dueDate: null,
        ...(postUrl ? { docUrl: postUrl } : {}),
      });
    }

    for (const sap of editorial.sap ?? []) {
      const title = (sap.title || "").trim();
      if (!title) continue;
      const prefix = sap.status === "future" ? `Scheduled entity page (${monthLabel})` : `Entity page (${monthLabel})`;
      const sapUrl = normalizeTaskSummaryUrl(sap.url);
      out.push({
        id: `editorial-sap-${siteId}-${sap.id}`,
        source: "agent_run",
        title: `${prefix}: ${title}`,
        description: [sap.date ? `Date: ${sap.date}` : "", sap.url ? `URL: ${sap.url}` : ""]
          .filter(Boolean)
          .join("\n"),
        status: "done",
        siteId,
        siteName,
        siteIds: [siteId],
        siteNames: [siteName],
        completedAt: args.completedAt,
        dueDate: null,
        ...(sapUrl ? { docUrl: sapUrl } : {}),
      });
    }
  }
  return out;
}
