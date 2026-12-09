import type { AgentRun, AgentRunResult } from "@/lib/agent-runs-types";
import type { WordPressSite } from "@/components/IntegrationsTab";
import { createPlanReceiptGoogleDoc } from "@/lib/reporting/reporting-outcomes-api";
import { addTaskNote, fetchTaskDetail, updateTask } from "@/lib/tasks-api";
import type { TaskLink, TeamTask } from "@/lib/tasks-types";

function collectCompletedUrls(result: AgentRunResult): Array<{ url: string; label?: string }> {
  const byUrl = new Map<string, string | undefined>();
  const summaries = result.checkpoint?.completedUrlSummaries ?? [];
  for (const entry of summaries) {
    const url = (entry.url ?? "").trim();
    if (!url) continue;
    const label = (entry.postTitle ?? "").trim() || undefined;
    byUrl.set(url, label);
  }
  const rawLists = [
    result.checkpoint?.uploadedUrls ?? [],
    result.checkpoint?.completedUrls ?? [],
    result.urls ?? [],
  ];
  for (const list of rawLists) {
    for (const raw of list) {
      const url = (raw ?? "").trim();
      if (!url) continue;
      if (!byUrl.has(url)) {
        byUrl.set(url, undefined);
      }
    }
  }
  return Array.from(byUrl.entries()).map(([url, label]) => ({ url, label }));
}

export function buildTaskCompletionGoogleDocMarkdown(args: {
  run: AgentRun;
  result: AgentRunResult;
  task: TeamTask | null;
  siteName: string;
  siteUrl?: string;
  completedAtIso: string;
}): string {
  const { run, result, task, siteName, siteUrl, completedAtIso } = args;
  const title = (task?.title || run.taskTitle || run.title || "Completed Task").trim();
  const urls = collectCompletedUrls(result);
  const steps = (run.steps ?? []).filter((s) => {
    const label = (s.label ?? "").trim();
    return label.length > 0 && label !== "Starting…" && label !== "Starting...";
  });

  const lines: string[] = [
    `# ${title}`,
    "",
    "## Run Summary",
    `- **Client:** ${siteName}`,
    ...(siteUrl ? [`- **Site URL:** ${siteUrl}`] : []),
    `- **Task ID:** #${run.taskId}`,
    `- **Agent Run ID:** #${run.id}`,
    `- **Workflow / Route:** ${run.recipeTitle || run.recipeKey || "Task Execution"}`,
    `- **Completed At:** ${completedAtIso}`,
    ...(task?.status ? [`- **Task Status at Completion:** ${task.status}`] : []),
    "",
    "## What Was Done",
    result.message?.trim() || "Task execution completed.",
  ];

  if (typeof result.updated === "number" && result.updated > 0) {
    lines.push("", `- **Items Updated / Published:** ${result.updated}`);
  }

  if (Array.isArray(result.pageEdits) && result.pageEdits.length > 0) {
    const cell = (v: string) => v.replace(/\|/g, "\\|").replace(/\r?\n/g, " ").trim() || "(empty)";
    lines.push(
      "",
      "## Before / After Changes",
      "",
      "| Page | Field | Before | After | Status |",
      "| --- | --- | --- | --- | --- |",
    );
    for (const edit of result.pageEdits) {
      const status = edit.ok ? "Verified" : `Failed: ${edit.error || "unknown error"}`;
      const diffs: Array<[string, string, string]> = [];
      if (edit.before && edit.after) {
        if (edit.before.title !== edit.after.title) {
          diffs.push(["Post Title", edit.before.title, edit.after.title]);
        }
        if (edit.before.rankMathTitle !== edit.after.rankMathTitle) {
          diffs.push(["SEO Title", edit.before.rankMathTitle, edit.after.rankMathTitle]);
        }
        if (edit.before.rankMathDescription !== edit.after.rankMathDescription) {
          diffs.push(["Meta Description", edit.before.rankMathDescription, edit.after.rankMathDescription]);
        }
        if (edit.before.contentLength !== edit.after.contentLength) {
          diffs.push([
            "Page Content",
            `${edit.before.contentLength} chars`,
            `${edit.after.contentLength} chars`,
          ]);
        }
        const beforeSchemas = edit.before.schemaTypes.join(", ") || "(none)";
        const afterSchemas = edit.after.schemaTypes.join(", ") || "(none)";
        if (beforeSchemas !== afterSchemas) {
          diffs.push(["Schema", beforeSchemas, afterSchemas]);
        }
      }
      if (diffs.length === 0) {
        lines.push(`| ${cell(edit.url)} | Summary | - | ${cell(edit.summary || "No change")} | ${cell(status)} |`);
      } else {
        for (const [field, beforeVal, afterVal] of diffs) {
          lines.push(
            `| ${cell(edit.url)} | ${cell(field)} | ${cell(beforeVal)} | ${cell(afterVal)} | ${cell(status)} |`,
          );
        }
      }
    }
  }

  if (urls.length > 0) {
    lines.push("", "### Published / Updated URLs");
    for (const item of urls) {
      lines.push(item.label ? `- **${item.label}** - ${item.url}` : `- ${item.url}`);
    }
  }

  const summaryText =
    typeof (result as Record<string, unknown>).summaryText === "string"
      ? ((result as Record<string, unknown>).summaryText as string).trim()
      : "";
  if (summaryText) {
    lines.push("", "### Execution Output", summaryText);
  }

  if (steps.length > 0) {
    lines.push("", "## Execution Timeline");
    for (const step of steps) {
      lines.push(`- [${step.status}] ${step.label.trim()}`);
    }
  }

  const description = (task?.description ?? "").trim();
  lines.push("", "## AISEO Reasoning, Plan & Verification");
  if (description) {
    lines.push(description);
  } else {
    lines.push(
      `Executed via NEO Pulse (${run.recipeTitle || run.recipeKey || "agent run"}). No additional task brief was attached prior to execution.`,
    );
  }

  const extraLinks: Array<{ label: string; url: string }> = [];
  if (result.googleDriveWebViewLink) {
    extraLinks.push({ label: "Google Drive Deliverable", url: result.googleDriveWebViewLink });
  }
  if (result.googleDriveSheetWebViewLink) {
    extraLinks.push({ label: "Google Sheet Deliverable", url: result.googleDriveSheetWebViewLink });
  }
  if (result.googleDriveFolderWebViewLink) {
    extraLinks.push({ label: "Google Drive Folder", url: result.googleDriveFolderWebViewLink });
  }
  if (extraLinks.length > 0) {
    lines.push("", "## Related Deliverable Links");
    for (const link of extraLinks) {
      lines.push(`- **${link.label}:** ${link.url}`);
    }
  }

  return lines.join("\n");
}

function resolveSiteMeta(
  run: AgentRun,
  task: TeamTask | null,
  sites: WordPressSite[],
): { siteName: string; siteUrl?: string } {
  const siteId = (task?.wordpressSiteId || run.context?.siteId || "").trim();
  const matched = siteId ? sites.find((s) => s.id === siteId) : undefined;
  if (matched) {
    return { siteName: matched.name || "Client", siteUrl: matched.siteUrl || undefined };
  }
  const titlePrefix = (task?.title || run.taskTitle || "").split(":")[0]?.trim();
  if (titlePrefix && titlePrefix.length <= 48 && (task?.title || run.taskTitle || "").includes(":")) {
    return { siteName: titlePrefix };
  }
  return { siteName: "Client" };
}

export async function attachCompletionGoogleDocToTask(args: {
  run: AgentRun;
  result: AgentRunResult;
  sites?: WordPressSite[];
}): Promise<{ ok: boolean; webViewLink?: string; error?: string }> {
  const { run, result, sites = [] } = args;
  if (!(run.teamId > 0) || !(run.taskId > 0)) {
    return { ok: false, error: "Run is not linked to a task" };
  }

  const detail = await fetchTaskDetail(run.teamId, run.taskId);
  const task = detail.task;
  const { siteName, siteUrl } = resolveSiteMeta(run, task, sites);
  const completedAtIso = new Date().toISOString();

  const markdownContent = buildTaskCompletionGoogleDocMarkdown({
    run,
    result,
    task,
    siteName,
    siteUrl,
    completedAtIso,
  });

  const docTitle = `${(task?.title || run.taskTitle || run.title || "Task").trim()} - Completion Report`;
  const created = await createPlanReceiptGoogleDoc({
    siteName,
    title: docTitle,
    markdownContent,
  });

  if (!created.ok || !created.webViewLink) {
    return { ok: false, error: created.error ?? "Failed to create completion Google Doc" };
  }

  const docUrl = created.webViewLink;
  const existingLinks: TaskLink[] = Array.isArray(task?.links) ? task.links : [];
  const alreadyLinked = existingLinks.some((l) => l.url.trim() === docUrl);
  const nextLinks: TaskLink[] = alreadyLinked
    ? existingLinks
    : [...existingLinks, { url: docUrl, label: "Completion Report (Google Doc)" }];

  await updateTask(run.teamId, run.taskId, { links: nextLinks });

  const urls = collectCompletedUrls(result);
  const noteLines = [
    `Completion Report (Google Doc): ${docUrl}`,
    result.message?.trim() ? `Summary: ${result.message.trim()}` : "",
    urls.length > 0
      ? `Completed URLs (${urls.length}): ${urls.slice(0, 5).map((u) => u.url).join(", ")}${urls.length > 5 ? " ..." : ""}`
      : "",
  ].filter(Boolean);

  await addTaskNote(run.teamId, run.taskId, noteLines.join("\n"));

  return { ok: true, webViewLink: docUrl };
}
