import type { AgentRun, EditorialAuditConsoleEvent } from "@/lib/agent-runs-types";
import { isAgentRunTerminal } from "@/lib/agent-runs-types";
import { buildAgentRunViewPath } from "@/lib/agent-runs/agent-run-optimizer-url";
import {
  agentRunGeneratorSection,
  resolveAgentRunRecipeKey,
} from "@/lib/agent-runs/agent-run-navigation";
import { agentRunSiteId } from "@/lib/agent-runs/agent-run-batch-key";
import { isAgentRunNodeDiagnosticLabel } from "@/lib/agent-runs/agent-run-display";
import { logger } from "@/lib/logger";
import {
  getWorkspaceTask,
  listWorkspaceTasks,
  patchWorkspaceTask,
  registerWorkspaceTask,
} from "@/lib/task-manager/runtime-store";
import type { WorkspaceTask, WorkspaceTaskStatus, WorkspaceTaskStepEntry } from "@/lib/task-manager/types";

export function taskIdForAgentRun(runId: number): string {
  return `agent-run-${runId}`;
}

const printedConsoleLines = new Map<number, number>();

function sizeOrQ(value: number | null | undefined): string {
  return typeof value === "number" && Number.isFinite(value) ? String(value) : "?";
}

function secondsOrQ(value: number | null | undefined): string {
  return typeof value === "number" && Number.isFinite(value) ? value.toFixed(1) : "?";
}

function printConsoleEvent(event: EditorialAuditConsoleEvent): void {
  const kind = (event.kind ?? "").trim();
  const model = (event.model ?? "").trim() || "?";
  if (kind === "llm_call") {
    logger.llm(
      `[LLM] call -> ${model} | prompt ${sizeOrQ(event.promptChars)} chars | maxTokens ${sizeOrQ(event.maxTokens)} | JSON output`,
    );
    return;
  }
  if (kind === "llm_done") {
    logger.llmSuccess(
      `[LLM] done <- ${model} | reply ${sizeOrQ(event.replyChars)} chars | finish ${event.finish?.trim() || "?"} | ${secondsOrQ(event.seconds)}s`,
    );
    return;
  }
  if (kind === "llm_fail") {
    const err = (event.error ?? "").trim() || "failed";
    const status = typeof event.status === "number" ? event.status : "?";
    logger.llmFail(
      `[LLM] FAILED <- ${model} | HTTP ${status} | ${secondsOrQ(event.seconds)}s | ${err}`,
    );
    return;
  }
  if (kind === "publish" || kind === "publish_fail") {
    const label = (event.label ?? "").trim() || (event.url ?? "").trim() || "request";
    const status = typeof event.status === "number" ? event.status : "?";
    const rows =
      typeof event.rows === "number" ? ` | rows ${event.rows}` : "";
    const err = kind === "publish_fail" && (event.error ?? "").trim()
      ? ` | ${(event.error ?? "").trim()}`
      : "";
    logger.publish(
      `[WP] ${label} | ${status} | ${secondsOrQ(event.seconds)}s${rows}${err}`,
    );
  }
}

function printRunConsoleLog(run: AgentRun): void {
  const lines = run.result?.consoleLog;
  if (!Array.isArray(lines) || lines.length === 0) return;
  const seen = printedConsoleLines.get(run.id) ?? 0;
  for (let i = seen; i < lines.length; i += 1) {
    const line = lines[i];
    if (line && typeof line === "object" && "kind" in line) {
      printConsoleEvent(line as EditorialAuditConsoleEvent);
    }
  }
  printedConsoleLines.set(run.id, lines.length);
}

function statusFromAgentRun(run: AgentRun): WorkspaceTaskStatus {
  if (run.status === "done") return "done";
  if (run.status === "failed") return "error";
  if (run.status === "cancelled") return "cancelled";
  return "running";
}

function titleFromAgentRun(run: AgentRun): string {
  const title = (run.recipeTitle ?? "").trim();
  if (title) return title;
  return resolveAgentRunRecipeKey(run).replace(/_/g, " ");
}

function taskNameFromAgentRun(run: AgentRun): string | undefined {
  const explicit = (run.taskTitle ?? "").trim() || (run.context?.taskTitle ?? "").trim();
  if (explicit) return explicit;
  const runTitle = (run.title ?? "").trim();
  const recipeTitle = titleFromAgentRun(run).trim();
  if (runTitle && runTitle.toLowerCase() !== recipeTitle.toLowerCase()) {
    return runTitle;
  }
  return undefined;
}

function hrefFromAgentRun(run: AgentRun): string {
  const section = agentRunGeneratorSection(resolveAgentRunRecipeKey(run));
  return buildAgentRunViewPath(run.id, section);
}

function progressFromAgentRun(run: AgentRun): number | undefined {
  const index = run.result?.checkpoint?.currentIndex;
  const total = run.result?.checkpoint?.totalCount;
  if (typeof index === "number" && typeof total === "number" && total > 0) {
    return Math.max(0, Math.min(100, Math.round((index / total) * 100)));
  }
  const steps = run.steps;
  if (!steps?.length) return undefined;
  const done = steps.filter((step) => step.status === "done").length;
  return Math.max(0, Math.min(100, Math.round((done / steps.length) * 100)));
}

function stepFromAgentRun(run: AgentRun): string | undefined {
  const steps = (run.steps ?? []).filter((step) => !isAgentRunNodeDiagnosticLabel(step.label));
  if (!steps.length) return undefined;
  const latest = steps[steps.length - 1];
  const active =
    [...steps].reverse().find((step) => step.status === "running" && step.stepKey !== "worker")
    ?? [...steps].reverse().find((step) => step.status === "running")
    ?? latest;
  const label = (active?.label ?? "").trim();
  return label || undefined;
}

function isGoogleDocUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.hostname === "docs.google.com" && parsed.pathname.includes("/document/");
  } catch {
    return false;
  }
}

function completionDocUrlFromRun(run: AgentRun): string {
  const dedicated = run.result?.completionDocWebViewLink?.trim() || "";
  if (isGoogleDocUrl(dedicated)) return dedicated;
  const web = run.result?.googleDriveWebViewLink?.trim() || "";
  if (isGoogleDocUrl(web)) return web;
  return "";
}

function stepStatusForEntry(status: string | undefined): "running" | "done" | "error" {
  if (status === "running") return "running";
  if (status === "error" || status === "failed") return "error";
  return "done";
}

function stepEntriesFromAgentRun(run: AgentRun): WorkspaceTaskStepEntry[] {
  const entries: WorkspaceTaskStepEntry[] = [];
  for (const step of run.steps ?? []) {
    const label = (step.label ?? "").trim();
    if (!label || isAgentRunNodeDiagnosticLabel(label)) continue;
    entries.push({
      key: `${run.id}-step-${step.id || step.stepIndex}-${step.stepKey ?? ""}`,
      label,
      status: stepStatusForEntry(step.status),
      at: step.updatedAt || step.createdAt || undefined,
    });
  }
  const docUrl = completionDocUrlFromRun(run);
  if (docUrl && !entries.some((entry) => entry.label.includes(docUrl))) {
    entries.push({
      key: `${run.id}-completion-doc`,
      label: `Completion Google Doc: ${docUrl}`,
      status: "done",
      at: run.finishedAt || run.updatedAt || undefined,
    });
  }
  return entries;
}

function parseServerTimestampMs(raw: string | null | undefined): number | undefined {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return undefined;
  const iso = trimmed.includes("T") ? trimmed : `${trimmed.replace(" ", "T")}Z`;
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function logLinesFromAgentRun(run: AgentRun): string[] {
  const lines = (run.steps ?? [])
    .map((step) => (step.label ?? "").trim())
    .filter((label) => label.length > 0 && !isAgentRunNodeDiagnosticLabel(label));
  const docUrl = completionDocUrlFromRun(run);
  if (docUrl && !lines.some((line) => line.includes(docUrl))) {
    lines.push(`Completion Google Doc: ${docUrl}`);
  }
  return lines;
}

function patchFromAgentRun(run: AgentRun) {
  const patch: ReturnType<typeof patchFields> & {
    logLines?: string[];
    stepEntries?: WorkspaceTaskStepEntry[];
  } = patchFields(run);
  if (Array.isArray(run.steps) && run.steps.length > 0) {
    patch.logLines = logLinesFromAgentRun(run);
    patch.stepEntries = stepEntriesFromAgentRun(run);
  }
  return patch;
}

function patchFields(run: AgentRun) {
  const docUrl = completionDocUrlFromRun(run);
  const sheetLink = run.result?.googleDriveSheetWebViewLink?.trim() || "";
  const webLink = run.result?.googleDriveWebViewLink?.trim() || "";
  const sheet = sheetLink || (webLink && !isGoogleDocUrl(webLink) ? webLink : "");
  const folder = run.result?.googleDriveFolderWebViewLink?.trim() || "";
  const link = docUrl || (sheet && sheet !== folder ? sheet : "") || folder;
  const linkTitle = docUrl
    ? "Open doc"
    : sheet && sheet !== folder
      ? "Open sheet"
      : folder
        ? "Open Drive folder"
        : undefined;
  return {
    title: titleFromAgentRun(run),
    taskName: taskNameFromAgentRun(run),
    sourceTaskId: run.taskId > 0 ? run.taskId : undefined,
    status: statusFromAgentRun(run),
    siteId: agentRunSiteId(run) || undefined,
    href: hrefFromAgentRun(run),
    step: stepFromAgentRun(run),
    progress: progressFromAgentRun(run),
    startedAt: parseServerTimestampMs(run.startedAt || run.createdAt),
    errorMessage: run.errorMessage?.trim() || undefined,
    agentRunId: run.id,
    currentUrl: link || undefined,
    currentTitle: linkTitle,
  };
}

/** Register only a freshly started agent run. Never used for history dumps. */
export function trackStartedAgentRun(run: AgentRun): WorkspaceTask {
  printRunConsoleLog(run);
  const id = taskIdForAgentRun(run.id);
  const patch = patchFromAgentRun(run);
  const existing = getWorkspaceTask(id);
  if (!existing) {
    registerWorkspaceTask({
      id,
      title: patch.title,
      taskName: patch.taskName,
      sourceTaskId: patch.sourceTaskId,
      kind: resolveAgentRunRecipeKey(run),
      siteId: patch.siteId,
      href: patch.href,
      agentRunId: run.id,
    });
  }
  return patchWorkspaceTask(id, patch) ?? getWorkspaceTask(id)!;
}

/**
 * Update Tasks that are already tracked. Does not create entries from history.
 */
export function refreshTrackedAgentRuns(runs: AgentRun[]): void {
  for (const run of runs) {
    if (run.id <= 0) continue;
    const id = taskIdForAgentRun(run.id);
    const existing = getWorkspaceTask(id);
    if (!existing) continue;
    printRunConsoleLog(run);
    patchWorkspaceTask(id, patchFromAgentRun(run));
  }
}

/**
 * Keep Tasks in sync with live server agent runs across refresh.
 * Active runs reappear in Tasks; terminal updates apply only when already tracked.
 */
export function syncActiveAgentRunsToTasks(runs: AgentRun[]): void {
  for (const run of runs) {
    if (run.id <= 0) continue;
    if (agentRunStillActive(run)) {
      trackStartedAgentRun(run);
      continue;
    }
    const existing = getWorkspaceTask(taskIdForAgentRun(run.id));
    if (!existing) continue;
    printRunConsoleLog(run);
    patchWorkspaceTask(existing.id, patchFromAgentRun(run));
  }
}

export function findTaskByAgentRunId(agentRunId: number): WorkspaceTask | undefined {
  return listWorkspaceTasks().find((task) => task.agentRunId === agentRunId);
}

export function agentRunStillActive(run: AgentRun): boolean {
  return !isAgentRunTerminal(run.status);
}
