/**
 * Merge Manager Tasks + right-rail WorkspaceTask sources, dedupe, and build a baseline draft.
 */

import type { TeamTask } from "@/lib/tasks-types";
import type { WorkspaceTask } from "@/lib/task-manager/types";
import {
  emptyTaskSummaryDraft,
  makeListItem,
  type TaskSummaryDeliveryDefaults,
  type TaskSummaryEmailDraft,
  type TaskSummarySiteCard,
  type TaskSummarySourcePacket,
  type TaskSummarySourceTask,
} from "@/lib/task-summary-email/task-summary-email-types";

function isoDay(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

function parseDay(value: string | null | undefined): string | null {
  const raw = (value ?? "").trim();
  if (!raw) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
  const ms = Date.parse(raw);
  if (Number.isNaN(ms)) return null;
  return isoDay(ms);
}

function inRange(day: string | null, startIso: string, endIso: string): boolean {
  if (!day) return false;
  return day >= startIso && day <= endIso;
}

function formatRangeLabel(startIso: string, endIso: string): string {
  const start = new Date(`${startIso}T00:00:00Z`);
  const end = new Date(`${endIso}T00:00:00Z`);
  const opts: Intl.DateTimeFormatOptions = {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  };
  return `${start.toLocaleDateString("en-US", opts)} – ${end.toLocaleDateString("en-US", opts)}`;
}

export function defaultSummaryRange(now = new Date()): {
  rangeStartIso: string;
  rangeEndIso: string;
  dateRangeLabel: string;
} {
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - 6);
  const rangeStartIso = start.toISOString().slice(0, 10);
  const rangeEndIso = end.toISOString().slice(0, 10);
  return {
    rangeStartIso,
    rangeEndIso,
    dateRangeLabel: formatRangeLabel(rangeStartIso, rangeEndIso),
  };
}

function siteNameFor(
  siteId: string | undefined,
  siteNameById?: Map<string, string>,
): string {
  const id = (siteId ?? "").trim();
  if (!id) return "Across accounts";
  return siteNameById?.get(id) ?? id;
}

function fromManagerTask(
  task: TeamTask,
  siteNameById?: Map<string, string>,
): TaskSummarySourceTask {
  return {
    id: `manager-${task.id}`,
    source: "manager",
    title: task.title?.trim() || `Task #${task.id}`,
    description: task.description?.trim() || "",
    status: task.status,
    siteId: (task.wordpressSiteId ?? "").trim(),
    siteName: siteNameFor(task.wordpressSiteId, siteNameById),
    completedAt: parseDay(task.completedAt),
    dueDate: parseDay(task.dueDate),
  };
}

function fromWorkspaceTask(
  task: WorkspaceTask,
  siteNameById?: Map<string, string>,
): TaskSummarySourceTask {
  const completedAt =
    typeof task.completedAt === "number" && Number.isFinite(task.completedAt)
      ? isoDay(task.completedAt)
      : task.status === "done"
        ? isoDay(task.updatedAt)
        : null;
  const stepParts: string[] = [];
  if (task.step?.trim()) stepParts.push(task.step.trim());
  if (task.logLines?.length) {
    for (const line of task.logLines.slice(-4)) {
      const trimmed = line.trim();
      if (trimmed) stepParts.push(trimmed);
    }
  }
  return {
    id: `workspace-${task.id}`,
    source: "workspace",
    title: task.title?.trim() || task.kind,
    description: "",
    status: task.status,
    siteId: (task.siteId ?? "").trim(),
    siteName: siteNameFor(task.siteId, siteNameById),
    completedAt,
    dueDate: null,
    syncedTeamTaskId: task.syncedTeamTaskId,
    stepSummary: stepParts.join(" · "),
  };
}

/**
 * Prefer Manager rows when a workspace task already synced into Manager Tasks.
 */
export function mergeSummarySourceTasks(
  managerTasks: TeamTask[],
  workspaceTasks: WorkspaceTask[],
  siteNameById?: Map<string, string>,
): TaskSummarySourceTask[] {
  const syncedIds = new Set<number>();
  const workspaceKeywords = new Set<string>();

  for (const task of workspaceTasks) {
    if (typeof task.syncedTeamTaskId === "number" && task.syncedTeamTaskId > 0) {
      syncedIds.add(task.syncedTeamTaskId);
    }
    workspaceKeywords.add(task.id.trim());
  }

  const out: TaskSummarySourceTask[] = [];
  for (const task of managerTasks) {
    out.push(fromManagerTask(task, siteNameById));
  }

  for (const task of workspaceTasks) {
    if (
      typeof task.syncedTeamTaskId === "number" &&
      task.syncedTeamTaskId > 0 &&
      syncedIds.has(task.syncedTeamTaskId)
    ) {
      continue;
    }
    const keyword = task.id.trim();
    if (
      keyword &&
      managerTasks.some((row) => (row.keyword ?? "").trim() === keyword)
    ) {
      continue;
    }
    if (workspaceKeywords.has(keyword)) {
      out.push(fromWorkspaceTask(task, siteNameById));
    }
  }

  return out;
}

export function buildTaskSummarySourcePacket(args: {
  managerTasks: TeamTask[];
  workspaceTasks: WorkspaceTask[];
  rangeStartIso: string;
  rangeEndIso: string;
  siteNameById?: Map<string, string>;
}): TaskSummarySourcePacket {
  const merged = mergeSummarySourceTasks(
    args.managerTasks,
    args.workspaceTasks,
    args.siteNameById,
  );

  const completedInPeriod = merged.filter(
    (task) =>
      task.status === "done" &&
      inRange(task.completedAt, args.rangeStartIso, args.rangeEndIso),
  );

  const activeInHand = merged.filter((task) => {
    if (task.source === "manager") {
      return task.status === "todo" || task.status === "in_progress";
    }
    return task.status === "running";
  });

  return packetFromBuckets({
    rangeStartIso: args.rangeStartIso,
    rangeEndIso: args.rangeEndIso,
    completedInPeriod,
    activeInHand,
  });
}

function packetFromBuckets(args: {
  rangeStartIso: string;
  rangeEndIso: string;
  completedInPeriod: TaskSummarySourceTask[];
  activeInHand: TaskSummarySourceTask[];
}): TaskSummarySourcePacket {
  const siteKeys = new Map<string, { siteId: string; siteName: string }>();
  for (const task of [...args.completedInPeriod, ...args.activeInHand]) {
    const key = task.siteId || "__none__";
    if (!siteKeys.has(key)) {
      siteKeys.set(key, { siteId: task.siteId, siteName: task.siteName });
    }
  }

  const bySite = [...siteKeys.entries()]
    .filter(([key]) => key !== "__none__")
    .map(([key, meta]) => ({
      siteId: meta.siteId,
      siteName: meta.siteName,
      completedInPeriod: args.completedInPeriod.filter((t) => (t.siteId || "__none__") === key),
      activeInHand: args.activeInHand.filter((t) => (t.siteId || "__none__") === key),
    }))
    .sort((a, b) => a.siteName.localeCompare(b.siteName));

  return {
    rangeStartIso: args.rangeStartIso,
    rangeEndIso: args.rangeEndIso,
    dateRangeLabel: formatRangeLabel(args.rangeStartIso, args.rangeEndIso),
    completedInPeriod: args.completedInPeriod,
    activeInHand: args.activeInHand,
    bySite,
    crossAccount: {
      completedInPeriod: args.completedInPeriod.filter((t) => !t.siteId),
      activeInHand: args.activeInHand.filter((t) => !t.siteId),
    },
  };
}

/**
 * Build a summary packet from explicitly checked tasks.
 * Done tasks always count as completed (even without completedAt).
 */
export function buildTaskSummaryPacketFromSelection(args: {
  selectedTasks: TaskSummarySourceTask[];
  rangeStartIso: string;
  rangeEndIso: string;
}): TaskSummarySourcePacket {
  const completedInPeriod = args.selectedTasks.filter((task) => task.status === "done");
  const activeInHand = args.selectedTasks.filter((task) => task.status !== "done");
  return packetFromBuckets({
    rangeStartIso: args.rangeStartIso,
    rangeEndIso: args.rangeEndIso,
    completedInPeriod,
    activeInHand,
  });
}

function formatTaskLine(task: TaskSummarySourceTask): string {
  const title = task.title.trim();
  const context = (task.description || task.stepSummary || "").replace(/\s+/g, " ").trim();
  if (!context || context.toLowerCase() === title.toLowerCase()) return title;
  const lead = title.endsWith(":") ? title : `${title}:`;
  return `${lead} ${context}`;
}

function cardFromSite(group: TaskSummarySourcePacket["bySite"][number]): TaskSummarySiteCard {
  return {
    id: `site-${group.siteId || "none"}`,
    siteId: group.siteId,
    siteName: group.siteName,
    enabled: true,
    tone: "unclear",
    statusLabel: "Update",
    subtitle: "",
    metricLines: [],
    callout: "",
    inHand: group.activeInHand.map((task) =>
      makeListItem(formatTaskLine(task), `inhand-${task.id}`),
    ),
    doneThisWeek: group.completedInPeriod.map((task) =>
      makeListItem(formatTaskLine(task), `done-${task.id}`),
    ),
  };
}

/** Deterministic baseline draft before OpenRouter enrichment. */
export function buildBaselineTaskSummaryDraft(args: {
  packet: TaskSummarySourcePacket;
  delivery?: Partial<TaskSummaryDeliveryDefaults>;
}): TaskSummaryEmailDraft {
  const { packet } = args;
  const draft = emptyTaskSummaryDraft(
    packet.rangeStartIso,
    packet.rangeEndIso,
    packet.dateRangeLabel,
    args.delivery,
  );

  draft.subject = "Neo Digital Weekly";
  draft.reportHeading = "Neo Digital Weekly";
  draft.rollupLine = `${packet.completedInPeriod.length} completed · ${packet.activeInHand.length} in hand`;
  draft.executiveHeadline =
    packet.completedInPeriod.length + packet.activeInHand.length > 0
      ? "Weekly progress across tracked work"
      : "No tasks in this date range yet";
  draft.executiveSummary =
    packet.completedInPeriod.length + packet.activeInHand.length > 0
      ? packet.bySite
          .filter((site) => site.completedInPeriod.length > 0)
          .map((site) =>
            makeListItem(
              `${site.siteName}: ${site.completedInPeriod.length} completed.`,
              `exec-base-${site.siteId}`,
            ),
          )
      : [makeListItem("Add completed or in-progress work, then auto-generate.", "exec-empty")];

  draft.lookingAtNext = packet.activeInHand
    .slice(0, 8)
    .map((task) => makeListItem(task.title, `next-${task.id}`));
  draft.waitingOnYou = [];
  draft.siteCards = packet.bySite.map(cardFromSite);
  draft.acrossAllAccounts = [
    ...packet.crossAccount.activeInHand.map((task) =>
      makeListItem(`In hand: ${formatTaskLine(task)}`, `x-in-${task.id}`),
    ),
    ...packet.crossAccount.completedInPeriod.map((task) =>
      makeListItem(`Done: ${formatTaskLine(task)}`, `x-done-${task.id}`),
    ),
  ];

  return draft;
}
