import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Circle, Pencil, Trash2 } from "lucide-react";
import { Field } from "@/ui";
import { GoogleDocBrandIcon } from "@/components/shared/GoogleDocBrandIcon";
import {
  CLIENT_SCROLL_ROW_CLASS,
  OpenSidebarMark,
} from "@/components/integrations/wordpress/PropertyClientLowerPanels";
import type { WordPressSite } from "@/components/integrations/types";
import {
  readCustomPriorityFixesBySite,
  dismissOnePriorityFixTitle,
  readDismissedPriorityFixTitles,
  takeUndismissedPriorityFixes,
  readDonePriorityFixesBySite,
  readLatestCachedReportingOverviewBrief,
  readPriorityFixTitleOverrides,
  writeCustomPriorityFixesBySite,
  writeDismissedPriorityFixTitles,
  writeDonePriorityFixesBySite,
  writePriorityFixTitleOverrides,
  computeReportingMetricsFingerprint,
  type PriorityFix,
} from "@/lib/reporting/reporting-overview-brief";
import { getOrGenerateDetailedFixPlan } from "@/lib/reporting/reporting-fix-plan";
import {
  baselineClientCards,
  type WeeklySummaryMetrics,
} from "@/lib/task-summary-email/task-summary-email-metrics";
import { deleteTask, updateTask } from "@/lib/tasks-api-projects";
import { legacyConnectedSiteTaskTitle, stripConnectedSiteTaskTitle } from "@/lib/tasks-connected-site-title";
import type { TeamTask } from "@/lib/tasks-types";

export type PortfolioTodoRow =
  | {
      kind: "fix";
      key: string;
      done: boolean;
      title: string;
      sourceTitle: string;
      custom: boolean;
      fix: PriorityFix;
    }
  | {
      kind: "task";
      key: string;
      done: boolean;
      title: string;
      task: TeamTask;
    };

type AgentRunDoc = {
  taskId: number;
  result?: {
    completionDocWebViewLink?: string;
    googleDriveWebViewLink?: string;
  } | null;
};

function titleKey(title: string): string {
  return title.trim().toLowerCase();
}

function displayTitle(site: WordPressSite, siteName: string, title: string): string {
  const strippedDisplay = stripConnectedSiteTaskTitle(siteName, title.trim());
  return stripConnectedSiteTaskTitle(site.name ?? "", strippedDisplay);
}

function siteOwnsTask(siteId: string, task: TeamTask): boolean {
  return task.wordpressSiteId === siteId || (task.wordpressSiteIds ?? []).includes(siteId);
}

function titledFix(site: WordPressSite, siteName: string, fix: PriorityFix): string {
  const override = (readPriorityFixTitleOverrides()[site.id] ?? []).find(
    (row) => titleKey(row.from) === titleKey(fix.title),
  );
  const titled = override?.title.trim() || fix.title.trim();
  return displayTitle(site, siteName, titled);
}

function docUrlFromRun(run: AgentRunDoc): string {
  const dedicated = run.result?.completionDocWebViewLink?.trim() ?? "";
  const web = run.result?.googleDriveWebViewLink?.trim() ?? "";
  if (dedicated.includes("docs.google.com")) return dedicated;
  if (web.includes("docs.google.com/document")) return web;
  return "";
}

export function docUrlForPortfolioRow(
  row: PortfolioTodoRow,
  siteName: string,
  teamTasks: TeamTask[],
  runs: AgentRunDoc[],
): string {
  const byTaskId = new Map<number, string>();
  for (const task of teamTasks) {
    const fromLinks = task.links?.find((entry) => entry.url.includes("docs.google.com"))?.url;
    if (fromLinks) byTaskId.set(task.id, fromLinks);
  }
  for (const run of runs) {
    if (!(run.taskId > 0) || byTaskId.has(run.taskId)) continue;
    const url = docUrlFromRun(run);
    if (url) byTaskId.set(run.taskId, url);
  }
  if (row.kind === "task") return byTaskId.get(row.task.id) ?? "";
  const plain = stripConnectedSiteTaskTitle(siteName, row.title);
  const full = legacyConnectedSiteTaskTitle(siteName, plain);
  const task = teamTasks.find(
    (entry) =>
      entry.title === full ||
      entry.title === plain ||
      stripConnectedSiteTaskTitle(siteName, entry.title) === plain,
  );
  if (!task) return "";
  return byTaskId.get(task.id) ?? "";
}

export function buildPortfolioTodoRows(
  site: WordPressSite,
  siteName: string,
  teamTasks: TeamTask[],
  keptDoneKeys: ReadonlySet<string>,
): PortfolioTodoRow[] {
  const dismissedTitles = readDismissedPriorityFixTitles()[site.id] ?? [];
  const doneFixes = new Set(
    (readDonePriorityFixesBySite()[site.id] ?? []).map((fix) => titleKey(displayTitle(site, siteName, fix.title))),
  );
  const generated =
    readLatestCachedReportingOverviewBrief()?.brief.siteCallouts.find((row) => row.siteId === site.id)
      ?.fixes ?? [];
  const custom = readCustomPriorityFixesBySite()[site.id] ?? [];
  const seen = new Set<string>();
  const rows: PortfolioTodoRow[] = [];
  const visibleFixes = takeUndismissedPriorityFixes(
    [...generated, ...custom],
    dismissedTitles,
    (fix) => fix.title,
  );
  for (const fix of visibleFixes) {
    const title = titledFix(site, siteName, fix);
    const key = `fix:${site.id}:${titleKey(title)}`;
    const done = doneFixes.has(titleKey(title)) || doneFixes.has(titleKey(fix.title));
    if (!titleKey(title) || seen.has(titleKey(title))) {
      continue;
    }
    if (done && !keptDoneKeys.has(key)) continue;
    seen.add(titleKey(title));
    rows.push({
      kind: "fix",
      key,
      done,
      title,
      sourceTitle: fix.title,
      custom: custom.some((row) => titleKey(row.title) === titleKey(fix.title)),
      fix: { ...fix, title },
    });
  }
  for (const task of teamTasks) {
    if (task.archivedAt || !siteOwnsTask(site.id, task)) continue;
    const title = displayTitle(site, siteName, task.title);
    const key = `task:${task.id}`;
    const done = task.status === "done";
    if (!titleKey(title) || seen.has(titleKey(title))) continue;
    if (done && !keptDoneKeys.has(key)) continue;
    seen.add(titleKey(title));
    rows.push({ kind: "task", key, done, title, task });
  }
  return rows;
}

const ACTION_WELL =
  "inline-flex h-7 w-7 items-center justify-center rounded-md bg-zinc-900 text-zinc-300 hover:bg-zinc-800";

export function PortfolioClientTodoRows({
  site,
  siteName,
  rows,
  teamId,
  teamTasks,
  runs,
  metrics,
  onTeamTasks,
  onKeptDone,
  onChanged,
  onOpenPlan,
}: {
  site: WordPressSite;
  siteName: string;
  rows: PortfolioTodoRow[];
  teamId: number | undefined;
  teamTasks: TeamTask[];
  runs: AgentRunDoc[];
  metrics: WeeklySummaryMetrics | null;
  onTeamTasks: (update: (prev: TeamTask[]) => TeamTask[]) => void;
  onKeptDone: (key: string, keep: boolean) => void;
  onChanged: () => void;
  onOpenPlan: (title: string) => void;
}) {
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [deleteErrorById, setDeleteErrorById] = useState<Record<number, string>>({});
  const [statusErrorKey, setStatusErrorKey] = useState<string | null>(null);
  const editRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!editingKey) return;
    editRef.current?.focus();
    editRef.current?.select();
  }, [editingKey]);

  const titleTaken = (title: string, exceptKey: string) => {
    const key = titleKey(title);
    return rows.some((row) => row.key !== exceptKey && titleKey(row.title) === key);
  };

  const matchingTasks = (title: string) => {
    const key = titleKey(title);
    const prefix = `${siteName}: `;
    return teamTasks.filter((task) => {
      if (!siteOwnsTask(site.id, task)) return false;
      const taskTitle = task.title.startsWith(prefix) ? task.title.slice(prefix.length) : task.title;
      return titleKey(taskTitle) === key || titleKey(task.title) === key;
    });
  };

  const setTaskStatus = async (task: TeamTask, status: TeamTask["status"], rowKey: string) => {
    if (!teamId) {
      setStatusErrorKey(rowKey);
      return;
    }
    setStatusErrorKey(null);
    onTeamTasks((prev) => prev.map((row) => (row.id === task.id ? { ...row, status } : row)));
    const res = await updateTask(teamId, task.id, { status });
    if (!res.ok || !res.task) {
      onTeamTasks((prev) => prev.map((row) => (row.id === task.id ? task : row)));
      setStatusErrorKey(rowKey);
      return;
    }
    onTeamTasks((prev) => prev.map((row) => (row.id === task.id ? res.task! : row)));
  };

  const toggleDone = (row: PortfolioTodoRow) => {
    const nextDone = !row.done;
    if (row.kind === "fix") {
      const current = readDonePriorityFixesBySite();
      const siteDone = (current[site.id] ?? []).filter((fix) => titleKey(fix.title) !== titleKey(row.title));
      writeDonePriorityFixesBySite({
        ...current,
        [site.id]: nextDone ? [...siteDone, row.fix] : siteDone,
      });
      onKeptDone(row.key, nextDone);
      for (const task of matchingTasks(row.title)) {
        const nextStatus = nextDone ? "done" : "todo";
        if (task.status === nextStatus) continue;
        void setTaskStatus(task, nextStatus, row.key);
      }
      onChanged();
      return;
    }
    onKeptDone(row.key, nextDone);
    void setTaskStatus(row.task, nextDone ? "done" : "todo", row.key);
  };

  const deleteRow = async (row: PortfolioTodoRow) => {
    if (row.kind === "fix") {
      const current = readDismissedPriorityFixTitles();
      const siteTitles = current[site.id] ?? [];
      writeDismissedPriorityFixTitles({
        ...current,
        [site.id]: dismissOnePriorityFixTitle(siteTitles, row.fix.title),
      });
      const custom = readCustomPriorityFixesBySite();
      const siteCustom = custom[site.id] ?? [];
      let removedCustom = false;
      const nextCustom = siteCustom.filter((fix) => {
        if (removedCustom) return true;
        if (titleKey(fix.title) !== titleKey(row.sourceTitle)) return true;
        removedCustom = true;
        return false;
      });
      if (nextCustom.length !== siteCustom.length) {
        writeCustomPriorityFixesBySite({ ...custom, [site.id]: nextCustom });
      }
      onKeptDone(row.key, false);
      onChanged();
      return;
    }
    if (!teamId || deletingId != null) {
      setDeleteErrorById((prev) => ({ ...prev, [row.task.id]: "No active team selected." }));
      return;
    }
    setDeletingId(row.task.id);
    setDeleteErrorById((prev) => {
      const next = { ...prev };
      delete next[row.task.id];
      return next;
    });
    const res = await deleteTask(teamId, row.task.id);
    setDeletingId(null);
    if (!res.ok) {
      setDeleteErrorById((prev) => ({ ...prev, [row.task.id]: res.error ?? "Could not delete task." }));
      return;
    }
    onTeamTasks((prev) => prev.filter((task) => task.id !== row.task.id));
    onKeptDone(row.key, false);
  };

  const regenPlan = (fix: PriorityFix) => {
    if (!metrics) return;
    const card = baselineClientCards(metrics).find((entry) => entry.siteId === site.id);
    const fingerprint = computeReportingMetricsFingerprint(metrics);
    if (!card || !fingerprint) return;
    void getOrGenerateDetailedFixPlan({ fingerprint, card, fix, forceRefresh: true });
  };

  const commitRename = async (row: PortfolioTodoRow) => {
    const limit = row.kind === "fix" ? 100 : 180;
    const title = editTitle.trim().slice(0, limit);
    if (!title || titleTaken(title, row.key)) return;
    if (title === row.title) {
      setEditingKey(null);
      setEditTitle("");
      return;
    }
    if (row.kind === "fix") {
      if (row.custom) {
        const custom = readCustomPriorityFixesBySite();
        writeCustomPriorityFixesBySite({
          ...custom,
          [site.id]: (custom[site.id] ?? []).map((fix) =>
            titleKey(fix.title) === titleKey(row.sourceTitle) ? { ...fix, title } : fix,
          ),
        });
      } else {
        const overrides = readPriorityFixTitleOverrides();
        const siteOverrides = (overrides[site.id] ?? []).filter(
          (entry) => titleKey(entry.from) !== titleKey(row.sourceTitle),
        );
        writePriorityFixTitleOverrides({
          ...overrides,
          [site.id]: [...siteOverrides, { from: row.sourceTitle, title }],
        });
      }
      const nextFix = { ...row.fix, title };
      const done = readDonePriorityFixesBySite();
      const siteDone = done[site.id] ?? [];
      if (siteDone.some((fix) => titleKey(fix.title) === titleKey(row.title))) {
        writeDonePriorityFixesBySite({
          ...done,
          [site.id]: [...siteDone.filter((fix) => titleKey(fix.title) !== titleKey(row.title)), nextFix],
        });
      }
      if (row.done) onKeptDone(`fix:${site.id}:${titleKey(title)}`, true);
      regenPlan(nextFix);
      setEditingKey(null);
      setEditTitle("");
      onChanged();
      return;
    }
    if (!teamId) {
      setStatusErrorKey(row.key);
      return;
    }
    const res = await updateTask(teamId, row.task.id, { title });
    if (!res.ok || !res.task) {
      setStatusErrorKey(row.key);
      return;
    }
    onTeamTasks((prev) => prev.map((task) => (task.id === row.task.id ? res.task! : task)));
    setEditingKey(null);
    setEditTitle("");
  };

  return (
    <ul className="flex flex-col divide-y divide-zinc-800/70">
      {rows.map((row) => {
        const editing = editingKey === row.key;
        const docUrl = docUrlForPortfolioRow(row, siteName, teamTasks, runs);
        const deleteError = row.kind === "task" ? deleteErrorById[row.task.id] : undefined;
        const statusError = statusErrorKey === row.key;
        return (
          <li
            key={row.key}
            className={`grid ${CLIENT_SCROLL_ROW_CLASS} w-full grid-cols-[1.75rem_1.75rem_1.75rem_minmax(0,1fr)_1.75rem_1.75rem] items-center gap-x-2 px-1`}
          >
            <button
              type="button"
              title={statusError ? "No active team selected." : row.done ? "Mark open" : "Mark done"}
              aria-pressed={row.done}
              aria-label={row.done ? `Mark ${row.title} open` : `Mark ${row.title} done`}
              onClick={() => toggleDone(row)}
              className={`${ACTION_WELL} ${statusError ? "text-red-400" : ""}`}
            >
              {row.done ? (
                <CheckCircle2 className="fix-row-done h-4 w-4" aria-hidden />
              ) : (
                <Circle className="h-4 w-4" aria-hidden />
              )}
            </button>
            <button
              type="button"
              title={deleteError ?? "Delete task"}
              aria-label={`Delete ${row.title}`}
              disabled={row.kind === "task" && deletingId === row.task.id}
              onClick={() => void deleteRow(row)}
              className={`inline-flex h-7 w-7 items-center justify-center rounded-md bg-zinc-900 hover:bg-zinc-800 disabled:opacity-50 ${
                deleteError ? "text-red-400" : "text-zinc-400 hover:text-red-400"
              }`}
            >
              <Trash2 className="h-4 w-4" aria-hidden />
            </button>
            <button
              type="button"
              title={editing ? "Save task title" : "Edit task"}
              aria-label={editing ? `Save ${row.title}` : `Edit ${row.title}`}
              onClick={() => {
                if (editing) {
                  void commitRename(row);
                  return;
                }
                setEditingKey(row.key);
                setEditTitle(row.title);
              }}
              className={`${ACTION_WELL} hover:text-white`}
            >
              <Pencil className="h-4 w-4" aria-hidden />
            </button>
            {editing ? (
              <Field
                ref={editRef}
                placeholder="Task title"
                value={editTitle}
                maxLength={row.kind === "fix" ? 100 : 180}
                onChange={(event) => setEditTitle(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    void commitRename(row);
                  }
                  if (event.key === "Escape") {
                    event.preventDefault();
                    setEditingKey(null);
                    setEditTitle("");
                  }
                }}
              />
            ) : (
              <span
                className={`min-w-0 truncate text-base font-normal ${
                  row.done ? "text-zinc-400 line-through" : "text-white"
                }`}
              >
                {row.title}
              </span>
            )}
            {docUrl ? (
              <a
                href={docUrl}
                target="_blank"
                rel="noopener noreferrer"
                title="Google Doc"
                aria-label="Google Doc"
                className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-zinc-900 hover:bg-zinc-800"
              >
                <GoogleDocBrandIcon className="h-5 w-5" />
              </a>
            ) : (
              <span className="h-7 w-7" aria-hidden />
            )}
            <button
              type="button"
              title="Open plan"
              aria-label={`Open plan for ${row.title}`}
              onClick={() => {
                if (!row.title.trim()) return;
                onOpenPlan(row.title);
              }}
              className={`${ACTION_WELL} text-white`}
            >
              <OpenSidebarMark />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
