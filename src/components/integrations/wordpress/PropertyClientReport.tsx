import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  ChartColumn,
  Check,
  CheckCircle2,
  Circle,
  Link2,
  Trash2,
  MessageSquare,
  Archive,
  NotebookPen,
  Pencil,
  Plus,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { Field } from "@/ui";
import { useTeam } from "@/contexts/TeamContext";
import { pulseAssigneeIds } from "@/lib/chat-neo-pulse";
import { useAgentRunsContext } from "@/contexts/use-agent-runs-context";
import { ClientMeetingNotesDrawer } from "@/components/white-label-report/ClientMeetingNotesDrawer";
import {
  formatDetailedPlanForTask,
  PriorityFixPlanModal,
  type SelectedFixModalTarget,
} from "@/components/white-label-report/PriorityFixPlanModal";
import { GoogleDocBrandIcon } from "@/components/shared/GoogleDocBrandIcon";
import { AiVisibilitySentimentTile, CLIENT_METRIC_TILE_GRID, SessionCompareTile } from "@/components/white-label-report/SessionCompareTile";
import { AgentWidgetCanvas } from "@/components/design-surface/AgentWidgetCanvas";
import { CLIENT_SCROLL_LIST_CLASS, CLIENT_SCROLL_ROW_CLASS, CLIENT_WIDGET_TITLE_PILL_CLASS, OpenSidebarMark, PropertyClientHighlights, PropertyClientKpiRow } from "./PropertyClientLowerPanels";
import {
  ClientWidgetPagination,
  clampClientWidgetPage,
  useClientWidgetPageSize,
} from "./ClientWidgetPagination";
import {
  ClientHighlightDetailDrawer,
  type SelectedHighlightTarget,
} from "./ClientHighlightDetailDrawer";
import {
  hasCachedHighlightFocusNotesForSite,
  highlightCategoryFocusKey,
  readCachedHighlightFocusNotes,
  readHighlightCategoryFocus,
  readPinnedHighlightLines,
  refreshSiteHighlights,
  writeHighlightCategoryFocus,
  writePinnedHighlightLines,
} from "@/lib/reporting/reporting-site-highlights";
import { openOrganicReporting } from "@/lib/reporting-nav";
import {
  createProjectTask,
  createTaskProject,
  deleteTask,
  fetchAllTeamTasks,
  fetchTaskProjects,
  updateTask,
} from "@/lib/tasks-api-projects";
import { archiveTask, archiveTasks } from "@/lib/tasks-api-archive";
import type { TaskStatus, TeamTask } from "@/lib/tasks-types";
import {
  computeReportingMetricsFingerprint,
  readCachedReportingOverviewBrief,
  readCachedReportingOverviewSnapshot,
  REPORTING_OVERVIEW_SNAPSHOT_VERSION,
  readCustomPriorityFixesBySite,
  readDismissedPriorityFixTitles,
  readDonePriorityFixesBySite,
  readLatestCachedReportingOverviewBrief,
  readPriorityFixTitleOverrides,
  updateCachedSiteMeetingNotes,
  writeCachedReportingOverviewSnapshot,
  writeCustomPriorityFixesBySite,
  writeDismissedPriorityFixTitles,
  writeDonePriorityFixesBySite,
  writePriorityFixTitleOverrides,
  type PriorityFix,
} from "@/lib/reporting/reporting-overview-brief";
import {
  getOrGenerateDetailedFixPlan,
  readCachedFixPlan,
  type DetailedFixPlan,
} from "@/lib/reporting/reporting-fix-plan";
import { buildPriorityFixExecution } from "@/lib/reporting/build-priority-fix-execution";
import { fetchWeeklySummaryMetrics } from "@/lib/task-summary-email/task-summary-email-metrics";
import type { WeeklySummaryMetrics } from "@/lib/task-summary-email/task-summary-email-types";
import {
  aiDeltaPill,
  formatAddedMonth,
  seasonLabelPill,
  sessionsDeltaPill,
  weekDeltaPill,
  weekGrowthPill,
  type DeltaPill,
} from "@/lib/task-summary-email/task-summary-email-card-html";
import { baselineClientCards } from "@/lib/task-summary-email/task-summary-email-metrics";
import { toneMeta } from "@/lib/task-summary-email/task-summary-email-types";
import { isWhiteLabelOk, issueWhiteLabelShareLink } from "@/lib/white-label-report/white-label-report-api";
import { readScopedStorage, writeScopedStorage } from "@/lib/reporting/user-cache-scope";

const ROUTE_META: Record<PriorityFix["route"], { label: string; color: string; Icon: LucideIcon }> = {
  neo_mcp: { label: "Neo MCP edit", color: "#22d3ee", Icon: Wrench },
  creator_studio: { label: "Creator Studio", color: "#f59e0b", Icon: MessageSquare },
};

const CARD_ACTION_PILL =
  "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-zinc-900 pl-1 pr-2.5 text-base font-medium text-zinc-100 transition-colors hover:bg-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50";

const CARD_ACTION_DISC = "inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full";

const PRIORITY_ROW_FADE_MS = 180;

function sortOpenThenDone<T extends { done: boolean }>(rows: T[]): T[] {
  const open: T[] = [];
  const done: T[] = [];
  for (const row of rows) {
    (row.done ? done : open).push(row);
  }
  return [...open, ...done];
}

const TEAM_TASKS_CACHE_KEY = "neo-pulse-client-report-team-tasks:v1";

function teamTasksCacheKey(teamId: number): string {
  return `${TEAM_TASKS_CACHE_KEY}:${teamId}`;
}

function readCachedTeamTasks(teamId: number): TeamTask[] | null {
  try {
    const raw = readScopedStorage(teamTasksCacheKey(teamId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return null;
    return parsed.filter(
      (row): row is TeamTask =>
        Boolean(row) &&
        typeof row === "object" &&
        typeof (row as TeamTask).id === "number" &&
        typeof (row as TeamTask).title === "string" &&
        typeof (row as TeamTask).status === "string",
    );
  } catch {
    return null;
  }
}

function writeCachedTeamTasks(teamId: number, tasks: TeamTask[]): void {
  writeScopedStorage(teamTasksCacheKey(teamId), JSON.stringify(tasks));
}

function MetricPill({ pill }: { pill: DeltaPill | null }) {
  if (!pill) return null;
  return (
    <span
      className="shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-base font-bold tabular-nums"
      style={{ background: pill.bg, color: pill.fg }}
    >
      {pill.label}
    </span>
  );
}

export function PropertyClientReport({
  siteId,
  siteName,
  siteUrl,
  logoUrl,
  logoTheme,
  packageLabel,
  keyword,
  locationLabel,
  onPackageClick,
  onKeywordClick,
  onLocationClick,
  editing,
  editPanel,
  actionButtons,
}: {
  siteId: string;
  siteName: string;
  siteUrl: string;
  logoUrl?: string | null;
  logoTheme?: "black" | "white";
  packageLabel?: string | null;
  keyword?: string;
  locationLabel?: string;
  onPackageClick?: () => void;
  onKeywordClick?: () => void;
  onLocationClick?: () => void;
  editing?: boolean;
  editPanel?: ReactNode;
  actionButtons?: ReactNode;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const { activeTeam, members } = useTeam();
  const teamId = activeTeam?.id;
  const { startRunFromTask, runs } = useAgentRunsContext();
  const [teamTasks, setTeamTasks] = useState<TeamTask[]>([]);
  const [teamTasksReady, setTeamTasksReady] = useState(false);
  const [shareState, setShareState] = useState<"idle" | "busy" | "copied" | "error">("idle");
  const [notesOpen, setNotesOpen] = useState(false);
  const [selectedFixTarget, setSelectedFixTarget] = useState<SelectedFixModalTarget | null>(null);
  const [selectedHighlightTarget, setSelectedHighlightTarget] =
    useState<SelectedHighlightTarget | null>(null);

  useEffect(() => {
    const onOtherSidebar = (e: Event) => {
      const source = (e as CustomEvent<{ source?: string }>).detail?.source;
      if (source !== "notes") setNotesOpen(false);
      if (source !== "plan") setSelectedFixTarget(null);
      if (source !== "highlight") setSelectedHighlightTarget(null);
    };
    window.addEventListener("neo-pulse:left-sidebar-open", onOtherSidebar);
    return () => window.removeEventListener("neo-pulse:left-sidebar-open", onOtherSidebar);
  }, []);
  const [taskStateByKey, setTaskStateByKey] = useState<Record<string, "idle" | "saving" | "saved" | "error">>({});
  const [taskErrorByKey, setTaskErrorByKey] = useState<Record<string, string | null>>({});
  const [deletingTaskId, setDeletingTaskId] = useState<number | null>(null);
  const [deleteErrorById, setDeleteErrorById] = useState<Record<number, string>>({});

  useEffect(() => {
    if (!teamId) {
      setTeamTasks([]);
      setTeamTasksReady(true);
      return;
    }
    let cancelled = false;
    const cached = readCachedTeamTasks(teamId);
    if (cached) {
      setTeamTasks(cached);
      setTeamTasksReady(true);
    } else {
      setTeamTasks([]);
      setTeamTasksReady(false);
    }
    fetchAllTeamTasks(teamId)
      .then((all) => {
        if (cancelled) return;
        setTeamTasks(all);
      })
      .catch(() => {
        if (!cancelled && !cached) setTeamTasks([]);
      })
      .finally(() => {
        if (!cancelled) setTeamTasksReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [teamId]);

  useEffect(() => {
    if (!teamId || !teamTasksReady) return;
    writeCachedTeamTasks(teamId, teamTasks);
  }, [teamId, teamTasks, teamTasksReady]);

  const clientTasks = useMemo(
    () =>
      teamTasks
        .filter(
          (t) =>
            !t.archivedAt &&
            t.status !== "done" &&
            (t.wordpressSiteId === siteId || (t.wordpressSiteIds ?? []).includes(siteId)),
        )
        .sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? "")),
    [teamTasks, siteId],
  );

  const docUrlByTaskId = useMemo(() => {
    const map = new Map<number, string>();
    for (const task of clientTasks) {
      const fromLinks = task.links?.find((entry) => entry.url.includes("docs.google.com"))?.url;
      if (fromLinks) map.set(task.id, fromLinks);
    }
    for (const run of runs) {
      if (!(run.taskId > 0) || map.has(run.taskId)) continue;
      const dedicated = run.result?.completionDocWebViewLink?.trim() ?? "";
      const web = run.result?.googleDriveWebViewLink?.trim() ?? "";
      const url = dedicated.includes("docs.google.com")
        ? dedicated
        : web.includes("docs.google.com/document")
          ? web
          : "";
      if (url) map.set(run.taskId, url);
    }
    return map;
  }, [clientTasks, runs]);

  const docUrlForTitle = useCallback(
    (title: string): string | null => {
      const full = `${siteName}: ${title}`.slice(0, 180);
      const task = clientTasks.find(
        (entry) => entry.title === full || entry.title === title || entry.title.endsWith(`: ${title}`),
      );
      if (!task) return null;
      return docUrlByTaskId.get(task.id) ?? null;
    },
    [clientTasks, docUrlByTaskId, siteName],
  );

  useEffect(() => {
    setShareState("idle");
    setNotesOpen(false);
  }, [siteId]);

  const handleCopyShare = useCallback(async () => {
    if (shareState === "busy") return;
    setShareState("busy");
    try {
      const res = await issueWhiteLabelShareLink({ siteId });
      if (!isWhiteLabelOk(res) || !res.url) {
        setShareState("error");
        return;
      }
      await navigator.clipboard.writeText(res.url);
      setShareState("copied");
      window.setTimeout(() => setShareState("idle"), 2500);
    } catch {
      setShareState("error");
    }
  }, [shareState, siteId]);

  const [metrics, setMetrics] = useState<WeeklySummaryMetrics | null>(
    () => readCachedReportingOverviewSnapshot()?.metrics ?? null,
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchWeeklySummaryMetrics(controller.signal)
      .then((fresh) => {
        if (controller.signal.aborted) return;
        writeCachedReportingOverviewSnapshot(fresh);
        setMetrics(fresh);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [siteId, REPORTING_OVERVIEW_SNAPSHOT_VERSION]);

  const clientCard = useMemo(() => {
    if (!metrics) return null;
    const cards = baselineClientCards(metrics);
    return cards.find((c) => c.siteId === siteId) ?? null;
  }, [metrics, siteId]);

  const summaryClient = useMemo(() => {
    if (!metrics) return null;
    return metrics.clients.find((c) => c.site.id === siteId) ?? null;
  }, [metrics, siteId]);

  const metricsFingerprint = useMemo(
    () => (metrics ? computeReportingMetricsFingerprint(metrics) : ""),
    [metrics],
  );

  const handleSendFixToTasks = useCallback(
    async (
      taskKey: string,
      targetSiteId: string,
      targetSiteName: string,
      fix: PriorityFix,
      plan: DetailedFixPlan | null = null,
    ) => {
      if (!teamId) {
        setTaskStateByKey((prev) => ({ ...prev, [taskKey]: "error" }));
        setTaskErrorByKey((prev) => ({ ...prev, [taskKey]: "No active team selected." }));
        return;
      }
      setTaskStateByKey((prev) => ({ ...prev, [taskKey]: "saving" }));
      setTaskErrorByKey((prev) => ({ ...prev, [taskKey]: null }));
      try {
        const projects = await fetchTaskProjects(teamId);
        let projectId =
          projects.find((p) => (p.title ?? "").trim().toLowerCase() === "priority fixes")?.id ??
          projects[0]?.id ??
          null;
        if (!projectId) {
          const created = await createTaskProject(teamId, { title: "Priority Fixes" });
          projectId = created.ok && created.project ? created.project.id : null;
        }
        if (!projectId) {
          setTaskStateByKey((prev) => ({ ...prev, [taskKey]: "error" }));
          setTaskErrorByKey((prev) => ({ ...prev, [taskKey]: "Could not resolve project." }));
          return;
        }
        const pulseIds = pulseAssigneeIds(members);
        if (!pulseIds?.length) {
          setTaskStateByKey((prev) => ({ ...prev, [taskKey]: "error" }));
          setTaskErrorByKey((prev) => ({
            ...prev,
            [taskKey]: "NEO Pulse is not on this team, so the task cannot run.",
          }));
          return;
        }
        const { executionKind, executionPayload } = buildPriorityFixExecution({
          siteId: targetSiteId,
          siteName: targetSiteName,
          siteUrl: clientCard?.siteUrl || siteUrl,
          fix,
          plan,
        });
        const title = `${targetSiteName}: ${fix.title}`;
        const fields = {
          title,
          description: formatDetailedPlanForTask(fix, plan, null, clientCard?.siteUrl || siteUrl),
          assigneeIds: pulseIds,
          wordpressSiteId: targetSiteId,
          wordpressSiteIds: [targetSiteId],
          executionKind,
          executionPayload,
        };
        const existing = teamTasks.find(
          (task) =>
            task.title === title &&
            (task.wordpressSiteId === targetSiteId ||
              (task.wordpressSiteIds ?? []).includes(targetSiteId)),
        );
        const res = existing
          ? await updateTask(teamId, existing.id, fields)
          : await createProjectTask(teamId, projectId, { ...fields, status: "todo" });
        if (!res.ok || !res.task) {
          setTaskStateByKey((prev) => ({ ...prev, [taskKey]: "error" }));
          setTaskErrorByKey((prev) => ({
            ...prev,
            [taskKey]: res.error ?? (existing ? "Failed to update task." : "Failed to create task."),
          }));
          return;
        }
        if (!pulseIds.some((id) => (res.task?.assigneeIds ?? []).includes(id))) {
          setTaskStateByKey((prev) => ({ ...prev, [taskKey]: "error" }));
          setTaskErrorByKey((prev) => ({
            ...prev,
            [taskKey]: "Task must be assigned to NEO Pulse before it can run.",
          }));
          return;
        }
        const started = { ...res.task, status: "in_progress" as const };
        setTeamTasks((prev) => {
          const idx = prev.findIndex((task) => task.id === started.id);
          if (idx < 0) return [started, ...prev];
          const next = [...prev];
          next[idx] = started;
          return next;
        });
        const runRes = await startRunFromTask(started, { openSidebar: true });
        if (!runRes.ok) {
          setTaskStateByKey((prev) => ({ ...prev, [taskKey]: "error" }));
          setTaskErrorByKey((prev) => ({
            ...prev,
            [taskKey]: runRes.error ?? "Task saved, but the run did not start.",
          }));
          return;
        }
        setTaskStateByKey((prev) => ({ ...prev, [taskKey]: "saved" }));
      } catch (err) {
        setTaskStateByKey((prev) => ({ ...prev, [taskKey]: "error" }));
        setTaskErrorByKey((prev) => ({
          ...prev,
          [taskKey]: err instanceof Error ? err.message : "Failed to create task.",
        }));
      }
    },
    [clientCard?.siteUrl, members, siteUrl, startRunFromTask, teamId, teamTasks],
  );

  const [dismissedFixRevision, setDismissedFixRevision] = useState(0);
  const dismissedFixTitles = useMemo(() => {
    const stored = readDismissedPriorityFixTitles()[siteId] ?? [];
    return new Set(stored.map((title) => title.trim().toLowerCase()));
  }, [dismissedFixRevision, siteId]);

  const [customFixRevision, setCustomFixRevision] = useState(0);
  const [customTaskOpen, setCustomTaskOpen] = useState(false);
  const [priorityPageIndex, setPriorityPageIndex] = useState(0);
  const { listRef: priorityListRef, pageSize: priorityPageSize } = useClientWidgetPageSize();
  const [customTaskTitle, setCustomTaskTitle] = useState("");
  const customTaskInputRef = useRef<HTMLInputElement>(null);
  const [overrideRevision, setOverrideRevision] = useState(0);
  const [editingRowKey, setEditingRowKey] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const editTitleInputRef = useRef<HTMLInputElement>(null);
  const planRegenKeysRef = useRef(new Set<string>());
  const [planRegenRevision, setPlanRegenRevision] = useState(0);
  const customFixes = useMemo(() => {
    return (readCustomPriorityFixesBySite()[siteId] ?? []).filter(
      (fix) => !dismissedFixTitles.has(fix.title.trim().toLowerCase()),
    );
  }, [customFixRevision, dismissedFixTitles, siteId]);

  const [doneFixRevision, setDoneFixRevision] = useState(0);
  const doneFixTitles = useMemo(() => {
    const stored = readDonePriorityFixesBySite()[siteId] ?? [];
    return new Set(stored.map((fix) => fix.title.trim().toLowerCase()));
  }, [doneFixRevision, siteId]);

  const removeArchivedTasks = useCallback((ids: number[]) => {
    if (ids.length === 0) return;
    const gone = new Set(ids);
    setTeamTasks((prev) => prev.filter((row) => !gone.has(row.id)));
  }, []);

  const archiveAttemptedRef = useRef(new Set<number>());
  const archiveProfileTasks = useCallback(
    async (tasks: TeamTask[]) => {
      if (!teamId || tasks.length === 0) return;
      const ids = tasks.map((task) => task.id).filter((id) => !archiveAttemptedRef.current.has(id));
      if (ids.length === 0) return;
      ids.forEach((id) => archiveAttemptedRef.current.add(id));
      const result =
        ids.length === 1
          ? await archiveTask(teamId, ids[0]).then((res) => ({
              archivedIds: res.ok ? ids : [],
            }))
          : await archiveTasks(teamId, ids).then((res) => ({
              archivedIds: res.archived.map((row) => row.taskId),
            }));
      removeArchivedTasks(result.archivedIds);
    },
    [removeArchivedTasks, teamId],
  );

  useEffect(() => {
    if (!teamId || !teamTasksReady) return;
    const targets = teamTasks.filter((task) => {
      if (task.archivedAt) return false;
      const onSite = task.wordpressSiteId === siteId || (task.wordpressSiteIds ?? []).includes(siteId);
      if (!onSite) return false;
      if (task.status === "done") return true;
      const stamp = Date.parse(task.completedAt || task.updatedAt || task.createdAt);
      if (!Number.isFinite(stamp)) return false;
      const now = new Date();
      const day = now.getDay();
      const thisMonday = new Date(now);
      thisMonday.setHours(0, 0, 0, 0);
      thisMonday.setDate(thisMonday.getDate() - (day === 0 ? 6 : day - 1));
      const lastMonday = new Date(thisMonday);
      lastMonday.setDate(lastMonday.getDate() - 7);
      return stamp >= lastMonday.getTime() && stamp < thisMonday.getTime();
    });
    if (targets.length === 0) return;
    void archiveProfileTasks(targets);
  }, [archiveProfileTasks, siteId, teamId, teamTasks, teamTasksReady]);

  const setTaskStatus = useCallback(
    async (task: TeamTask, status: TaskStatus) => {
      if (!teamId) return;
      setTeamTasks((prev) => prev.map((row) => (row.id === task.id ? { ...row, status } : row)));
      const res = await updateTask(teamId, task.id, { status });
      if (!res.ok || !res.task) {
        setTeamTasks((prev) => prev.map((row) => (row.id === task.id ? task : row)));
        return;
      }
      if (status === "done") {
        await archiveProfileTasks([res.task]);
        return;
      }
      setTeamTasks((prev) => prev.map((row) => (row.id === task.id ? res.task! : row)));
    },
    [archiveProfileTasks, teamId],
  );

  const rememberFixDone = useCallback(
    (fix: PriorityFix, checked: boolean) => {
      const current = readDonePriorityFixesBySite();
      const siteDone = (current[siteId] ?? []).filter((row) => row.title !== fix.title);
      writeDonePriorityFixesBySite({
        ...current,
        [siteId]: checked ? [...siteDone, fix] : siteDone,
      });
      setDoneFixRevision((n) => n + 1);
    },
    [siteId],
  );

  const toggleFixDone = useCallback(
    (fix: PriorityFix) => {
      const nextDone = !doneFixTitles.has(fix.title.trim().toLowerCase());
      rememberFixDone(fix, nextDone);
      if (!nextDone) return;
      const key = fix.title.trim().toLowerCase();
      const prefix = `${siteName}: `;
      const matched = clientTasks.filter((task) => {
        const taskTitle = task.title.startsWith(prefix) ? task.title.slice(prefix.length) : task.title;
        return taskTitle.trim().toLowerCase() === key || task.title.trim().toLowerCase() === key;
      });
      if (matched.length > 0) void archiveProfileTasks(matched);
    },
    [archiveProfileTasks, clientTasks, doneFixTitles, rememberFixDone, siteName],
  );

  const [fadingRowKey, setFadingRowKey] = useState<string | null>(null);
  const fadeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (fadeTimerRef.current != null) window.clearTimeout(fadeTimerRef.current);
    };
  }, []);

  const runPriorityDoneFade = useCallback((rowKey: string, apply: () => void) => {
    if (fadingRowKey) return;
    const reduceMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduceMotion) {
      apply();
      return;
    }
    setFadingRowKey(rowKey);
    fadeTimerRef.current = window.setTimeout(() => {
      apply();
      setFadingRowKey(null);
      fadeTimerRef.current = null;
    }, PRIORITY_ROW_FADE_MS);
  }, [fadingRowKey]);

  const dismissFix = useCallback(
    (fix: PriorityFix) => {
      const current = readDismissedPriorityFixTitles();
      const siteTitles = current[siteId] ?? [];
      if (!siteTitles.some((title) => title.trim().toLowerCase() === fix.title.trim().toLowerCase())) {
        writeDismissedPriorityFixTitles({ ...current, [siteId]: [...siteTitles, fix.title] });
      }
      const custom = readCustomPriorityFixesBySite();
      const siteCustom = custom[siteId] ?? [];
      const nextCustom = siteCustom.filter(
        (row) => row.title.trim().toLowerCase() !== fix.title.trim().toLowerCase(),
      );
      if (nextCustom.length !== siteCustom.length) {
        writeCustomPriorityFixesBySite({ ...custom, [siteId]: nextCustom });
        setCustomFixRevision((n) => n + 1);
      }
      setDismissedFixRevision((n) => n + 1);
    },
    [siteId],
  );

  useEffect(() => {
    if (!customTaskOpen) return;
    customTaskInputRef.current?.focus();
  }, [customTaskOpen]);

  useEffect(() => {
    if (!editingRowKey) return;
    editTitleInputRef.current?.focus();
    editTitleInputRef.current?.select();
  }, [editingRowKey]);

  const openFixPlan = useCallback(
    (fix: PriorityFix) => {
      if (!clientCard) return;
      setNotesOpen(false);
      window.dispatchEvent(new CustomEvent("neo-pulse:left-sidebar-open", { detail: { source: "plan" } }));
      setSelectedFixTarget({
        card: clientCard,
        fix,
        taskKey: `${siteId}:${fix.title}`,
      });
    },
    [clientCard, siteId],
  );

  const removeClientTask = useCallback(
    async (task: TeamTask) => {
      if (!teamId || deletingTaskId != null) return;
      setDeletingTaskId(task.id);
      setDeleteErrorById((prev) => {
        const next = { ...prev };
        delete next[task.id];
        return next;
      });
      const res = await deleteTask(teamId, task.id);
      setDeletingTaskId(null);
      if (!res.ok) {
        setDeleteErrorById((prev) => ({ ...prev, [task.id]: res.error ?? "Could not delete task." }));
        return;
      }
      setTeamTasks((prev) => prev.filter((row) => row.id !== task.id));
    },
    [deletingTaskId, teamId],
  );

  const approveHighlightTask = useCallback(
    async (recommendation: { title: string; detail: string; pages: string[] }) => {
      if (!teamId) return false;
      const projects = await fetchTaskProjects(teamId);
      let projectId =
        projects.find((p) => (p.title ?? "").trim().toLowerCase() === "priority fixes")?.id ??
        projects[0]?.id ??
        null;
      if (!projectId) {
        const created = await createTaskProject(teamId, { title: "Priority Fixes" });
        projectId = created.ok && created.project ? created.project.id : null;
      }
      if (!projectId) return false;
      const res = await createProjectTask(teamId, projectId, {
        title: `${siteName}: ${recommendation.title}`,
        description: [...recommendation.pages.map((page) => `- ${page}`), recommendation.detail].join("\n"),
        status: "todo",
        wordpressSiteId: siteId,
        wordpressSiteIds: [siteId],
      });
      if (!res.ok || !res.task) return false;
      setTeamTasks((prev) => [res.task!, ...prev]);
      return true;
    },
    [siteId, siteName, teamId],
  );

  const [refreshingHighlights, setRefreshingHighlights] = useState(false);
  const [highlightRefreshError, setHighlightRefreshError] = useState<string | null>(null);
  const [highlightReshuffleVersion, setHighlightReshuffleVersion] = useState(0);
  const [briefEpoch, setBriefEpoch] = useState(0);
  const [categoryFocus, setCategoryFocus] = useState(() => readHighlightCategoryFocus(siteId));
  const [pinnedHighlightRevision, setPinnedHighlightRevision] = useState(0);
  const pinnedHighlightLines = useMemo(
    () => readPinnedHighlightLines(siteId),
    [pinnedHighlightRevision, siteId],
  );

  const cachedBrief = useMemo(() => {
    if (metricsFingerprint) {
      return readCachedReportingOverviewBrief(metricsFingerprint);
    }
    return readLatestCachedReportingOverviewBrief();
  }, [briefEpoch, metricsFingerprint, siteId]);
  const latestBrief = useMemo(
    () => readLatestCachedReportingOverviewBrief(),
    [briefEpoch, siteId],
  );
  const callout = useMemo(() => {
    const fromFingerprint = cachedBrief?.brief.siteCallouts.find((c) => c.siteId === siteId);
    if (fromFingerprint) return fromFingerprint;
    return latestBrief?.brief.siteCallouts.find((c) => c.siteId === siteId) ?? null;
  }, [cachedBrief, latestBrief, siteId]);
  const categoryFocusKey = highlightCategoryFocusKey(categoryFocus);
  const cachedFocusNotes = useMemo(
    () =>
      metricsFingerprint
        ? readCachedHighlightFocusNotes(siteId, metricsFingerprint, categoryFocus)
        : null,
    [briefEpoch, categoryFocus, metricsFingerprint, siteId],
  );
  const briefMeetingNotes =
    cachedBrief?.brief.siteCallouts.find((c) => c.siteId === siteId)?.meetingNotes ?? null;
  const anyFocusCache = Boolean(
    metricsFingerprint && hasCachedHighlightFocusNotesForSite(siteId, metricsFingerprint),
  );
  const meetingNotes =
    cachedFocusNotes?.meetingNotes ??
    (categoryFocusKey === "all" && !anyFocusCache ? briefMeetingNotes : null);
  const highlightsLoadKeyRef = useRef("");
  const highlightsGenRef = useRef(0);

  useEffect(() => {
    setCategoryFocus(readHighlightCategoryFocus(siteId));
  }, [siteId]);

  useEffect(() => {
    writeHighlightCategoryFocus(siteId, categoryFocus);
    if (!metricsFingerprint) return;
    const cached = readCachedHighlightFocusNotes(siteId, metricsFingerprint, categoryFocus);
    if (!cached) return;
    const current = readLatestCachedReportingOverviewBrief()?.brief.siteCallouts.find(
      (callout) => callout.siteId === siteId,
    )?.meetingNotes;
    if (current && JSON.stringify(current) === JSON.stringify(cached.meetingNotes)) return;
    updateCachedSiteMeetingNotes(siteId, cached.meetingNotes, cached.generatedAt);
    setBriefEpoch((v) => v + 1);
  }, [categoryFocus, metricsFingerprint, siteId]);

  useEffect(() => {
    if (!metrics || !metricsFingerprint || meetingNotes) return;
    const loadKey = `${siteId}:${metricsFingerprint}:${categoryFocusKey}`;
    if (highlightsLoadKeyRef.current === loadKey) return;
    highlightsLoadKeyRef.current = loadKey;
    const token = ++highlightsGenRef.current;
    setRefreshingHighlights(true);
    setHighlightRefreshError(null);
    void refreshSiteHighlights({
      metrics,
      siteId,
      categoryFocus,
    })
      .then(() => {
        if (token !== highlightsGenRef.current) return;
        setBriefEpoch((v) => v + 1);
      })
      .catch((err: unknown) => {
        if (token !== highlightsGenRef.current) return;
        highlightsLoadKeyRef.current = "";
        setHighlightRefreshError(
          err instanceof Error ? err.message : "Could not load client highlights.",
        );
      })
      .finally(() => {
        if (token !== highlightsGenRef.current) return;
        setRefreshingHighlights(false);
      });
  }, [categoryFocus, categoryFocusKey, meetingNotes, metrics, metricsFingerprint, siteId]);
  const generatedFixes = (callout?.fixes ?? [])
    .map((fix) => {
      const override = (readPriorityFixTitleOverrides()[siteId] ?? []).find(
        (row) => row.from.trim().toLowerCase() === fix.title.trim().toLowerCase(),
      );
      return override ? { ...fix, title: override.title } : fix;
    })
    .filter((fix) => !dismissedFixTitles.has(fix.title.trim().toLowerCase()));
  const generatedFixKeys = new Set(generatedFixes.map((fix) => fix.title.trim().toLowerCase()));
  const fixes = [
    ...generatedFixes,
    ...customFixes.filter((fix) => !generatedFixKeys.has(fix.title.trim().toLowerCase())),
  ];
  const addCustomFix = useCallback(() => {
    const title = customTaskTitle.trim().slice(0, 100);
    if (!title) return;
    const key = title.toLowerCase();
    const alreadyListed =
      fixes.some((fix) => fix.title.trim().toLowerCase() === key) ||
      clientTasks.some((task) => {
        const prefix = `${siteName}: `;
        const taskTitle = task.title.startsWith(prefix) ? task.title.slice(prefix.length) : task.title;
        return taskTitle.trim().toLowerCase() === key || task.title.trim().toLowerCase() === key;
      });
    if (alreadyListed) {
      setCustomTaskTitle("");
      setCustomTaskOpen(false);
      return;
    }
    const dismissed = readDismissedPriorityFixTitles();
    const siteDismissed = dismissed[siteId] ?? [];
    const nextDismissed = siteDismissed.filter((row) => row.trim().toLowerCase() !== key);
    if (nextDismissed.length !== siteDismissed.length) {
      writeDismissedPriorityFixTitles({ ...dismissed, [siteId]: nextDismissed });
      setDismissedFixRevision((n) => n + 1);
    }
    const route: PriorityFix["route"] = /blog|service area|guide|post/i.test(title)
      ? "creator_studio"
      : "neo_mcp";
    const custom = readCustomPriorityFixesBySite();
    writeCustomPriorityFixesBySite({
      ...custom,
      [siteId]: [...(custom[siteId] ?? []), { title, route }],
    });
    setCustomFixRevision((n) => n + 1);
    setCustomTaskTitle("");
    setCustomTaskOpen(false);
  }, [clientTasks, customTaskTitle, fixes, siteId, siteName]);

  const regenPlanInBackground = useCallback(
    (fix: PriorityFix) => {
      if (!clientCard || !metricsFingerprint) return;
      const key = fix.title.trim().toLowerCase();
      planRegenKeysRef.current.add(key);
      setPlanRegenRevision((n) => n + 1);
      void getOrGenerateDetailedFixPlan({
        fingerprint: metricsFingerprint,
        card: clientCard,
        fix,
        forceRefresh: true,
      }).finally(() => {
        planRegenKeysRef.current.delete(key);
        setPlanRegenRevision((n) => n + 1);
      });
    },
    [clientCard, metricsFingerprint],
  );

  const migrateDoneFixTitle = useCallback(
    (previous: PriorityFix, next: PriorityFix) => {
      const current = readDonePriorityFixesBySite();
      const siteDone = current[siteId] ?? [];
      const previousKey = previous.title.trim().toLowerCase();
      if (!siteDone.some((row) => row.title.trim().toLowerCase() === previousKey)) return;
      writeDonePriorityFixesBySite({
        ...current,
        [siteId]: [
          ...siteDone.filter((row) => row.title.trim().toLowerCase() !== previousKey),
          next,
        ],
      });
      setDoneFixRevision((n) => n + 1);
    },
    [siteId],
  );

  const titleTaken = useCallback(
    (title: string, exceptTitle: string) => {
      const key = title.trim().toLowerCase();
      const except = exceptTitle.trim().toLowerCase();
      if (!key || key === except) return false;
      if (fixes.some((fix) => fix.title.trim().toLowerCase() === key)) return true;
      return clientTasks.some((task) => {
        const prefix = `${siteName}: `;
        const taskTitle = task.title.startsWith(prefix) ? task.title.slice(prefix.length) : task.title;
        const full = task.title.trim().toLowerCase();
        return taskTitle.trim().toLowerCase() === key || full === key;
      });
    },
    [clientTasks, fixes, siteName],
  );

  const commitFixRename = useCallback(
    (fix: PriorityFix) => {
      const title = editTitle.trim().slice(0, 100);
      if (!title || titleTaken(title, fix.title)) return;
      if (title === fix.title) {
        setEditingRowKey(null);
        setEditTitle("");
        return;
      }
      const custom = readCustomPriorityFixesBySite();
      const siteCustom = custom[siteId] ?? [];
      const customIndex = siteCustom.findIndex(
        (row) => row.title.trim().toLowerCase() === fix.title.trim().toLowerCase(),
      );
      if (customIndex >= 0) {
        const nextCustom = siteCustom.map((row, index) =>
          index === customIndex ? { ...row, title } : row,
        );
        writeCustomPriorityFixesBySite({ ...custom, [siteId]: nextCustom });
        setCustomFixRevision((n) => n + 1);
      } else {
        const original =
          (callout?.fixes ?? []).find(
            (row) =>
              row.title.trim().toLowerCase() === fix.title.trim().toLowerCase() ||
              (readPriorityFixTitleOverrides()[siteId] ?? []).some(
                (override) =>
                  override.from.trim().toLowerCase() === row.title.trim().toLowerCase() &&
                  override.title.trim().toLowerCase() === fix.title.trim().toLowerCase(),
              ),
          )?.title ?? fix.title;
        const overrides = readPriorityFixTitleOverrides();
        const siteOverrides = (overrides[siteId] ?? []).filter(
          (row) => row.from.trim().toLowerCase() !== original.trim().toLowerCase(),
        );
        writePriorityFixTitleOverrides({
          ...overrides,
          [siteId]: [...siteOverrides, { from: original, title }],
        });
        setOverrideRevision((n) => n + 1);
      }
      const nextFix = { ...fix, title };
      migrateDoneFixTitle(fix, nextFix);
      if (selectedFixTarget?.fix.title === fix.title) {
        setSelectedFixTarget({
          ...selectedFixTarget,
          fix: nextFix,
          taskKey: `${siteId}:${title}`,
        });
      }
      setEditingRowKey(null);
      setEditTitle("");
      regenPlanInBackground(nextFix);
    },
    [
      callout?.fixes,
      editTitle,
      migrateDoneFixTitle,
      regenPlanInBackground,
      selectedFixTarget,
      siteId,
      titleTaken,
    ],
  );

  const commitTaskRename = useCallback(
    async (task: TeamTask) => {
      const title = editTitle.trim().slice(0, 180);
      if (!title || !teamId) return;
      const prefix = `${siteName}: `;
      const currentPlanTitle = task.title.startsWith(prefix)
        ? task.title.slice(prefix.length)
        : task.title;
      if (titleTaken(title, task.title) || titleTaken(title, currentPlanTitle)) return;
      if (title === task.title) {
        setEditingRowKey(null);
        setEditTitle("");
        return;
      }
      const res = await updateTask(teamId, task.id, { title });
      if (!res.ok || !res.task) return;
      setTeamTasks((prev) => prev.map((row) => (row.id === task.id ? res.task! : row)));
      const nextPlanTitle = title.startsWith(prefix) ? title.slice(prefix.length) : title;
      const matched = fixes.find((fix) => fix.title === currentPlanTitle);
      const nextFix: PriorityFix = {
        title: nextPlanTitle.slice(0, 100),
        route: matched?.route ?? "neo_mcp",
      };
      if (selectedFixTarget?.fix.title === currentPlanTitle) {
        setSelectedFixTarget({
          ...selectedFixTarget,
          fix: nextFix,
          taskKey: `${siteId}:${nextFix.title}`,
        });
      }
      setEditingRowKey(null);
      setEditTitle("");
      regenPlanInBackground(nextFix);
    },
    [
      editTitle,
      fixes,
      regenPlanInBackground,
      selectedFixTarget,
      siteId,
      siteName,
      teamId,
      titleTaken,
    ],
  );

  const priorityRows = useMemo(() => {
    const rows = [
      ...fixes.map((fix, idx) => ({
        kind: "fix" as const,
        key: `fix-${fix.title}-${idx}`,
        done: doneFixTitles.has(fix.title.trim().toLowerCase()),
        fix,
      })),
      ...clientTasks.map((task) => ({
        kind: "task" as const,
        key: `task-${task.id}`,
        done: task.status === "done",
        task,
      })),
    ];
    return sortOpenThenDone(rows).filter((row) => !row.done);
  }, [clientTasks, doneFixTitles, fixes]);

  const priorityDataPageSize = customTaskOpen ? Math.max(1, priorityPageSize - 1) : priorityPageSize;
  const safePriorityPage = clampClientWidgetPage(
    priorityPageIndex,
    priorityRows.length,
    priorityDataPageSize,
  );
  const priorityPageRows = priorityRows.slice(
    safePriorityPage * priorityDataPageSize,
    safePriorityPage * priorityDataPageSize + priorityDataPageSize,
  );

  useEffect(() => {
    setPriorityPageIndex((current) =>
      clampClientWidgetPage(current, priorityRows.length, priorityDataPageSize),
    );
  }, [priorityDataPageSize, priorityRows.length]);

  const tone = toneMeta(clientCard?.tone ?? "neutral");
  const m = clientCard?.metrics;
  const addedLabel = clientCard?.tone === "warming" ? formatAddedMonth(m?.addedDate ?? null) : null;

  const shareLabel =
    shareState === "copied" ? "Link copied" : shareState === "error" ? "Copy failed" : "Share report";
  const shareCopied = shareState === "copied";

  const headerWidget = (
      <section
        aria-label={`Client report for ${siteName}`}
        className="flex w-full flex-col"
      >
        <div className="flex h-[4.25rem] w-full shrink-0 flex-nowrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            {logoUrl ? (
              <div
                className={`flex h-11 w-16 shrink-0 items-center justify-center overflow-hidden border border-white/15 p-1 ${
                  logoTheme === "white" ? "bg-white" : "bg-black"
                }`}
              >
                <img src={logoUrl} alt="" className="h-full w-full object-contain" />
              </div>
            ) : null}
            <div className="flex min-w-0 flex-col justify-center">
              <h3 className="whitespace-nowrap text-lg font-bold leading-tight text-white">{siteName}</h3>
              <div className="mt-1.5 flex h-7 flex-nowrap items-center gap-1.5 overflow-hidden">
                {clientCard ? (
                  <button
                    type="button"
                    onClick={() => openOrganicReporting(navigate, location.pathname, siteId)}
                    title={`Open report for ${siteName}`}
                    className="shrink-0 cursor-pointer rounded-full px-2.5 py-0.5 text-base font-bold transition hover:brightness-125 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    style={{ background: tone.badge, color: tone.dot }}
                  >
                    {tone.label}
                  </button>
                ) : null}
                {packageLabel ? (
                  <button
                    type="button"
                    onClick={onPackageClick}
                    title={`Open settings for ${siteName}`}
                    className="shrink-0 cursor-pointer rounded-full bg-amber-500/15 px-2.5 py-0.5 text-base font-medium text-amber-300 transition hover:bg-amber-500/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    {packageLabel}
                  </button>
                ) : null}
                {keyword ? (
                  <button
                    type="button"
                    onClick={onKeywordClick}
                    title={`Edit keywords for ${siteName}`}
                    className="shrink-0 cursor-pointer rounded-full bg-sky-500/15 px-2.5 py-0.5 text-base font-medium text-sky-300 transition hover:bg-sky-500/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    {keyword}
                  </button>
                ) : null}
                {locationLabel ? (
                  <button
                    type="button"
                    onClick={onLocationClick}
                    title={`Edit locations for ${siteName}`}
                    className="shrink-0 cursor-pointer rounded-full bg-cyan-200/15 px-2.5 py-0.5 text-base font-medium text-cyan-200 transition hover:bg-cyan-200/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    {locationLabel}
                  </button>
                ) : null}
                <MetricPill pill={seasonLabelPill(m?.seasonLabel ?? null)} />
              </div>
            </div>
          </div>

          <div className="flex shrink-0 flex-col items-end gap-1">
            <div className="flex shrink-0 items-center justify-end gap-1">
              <button
                type="button"
                onClick={() => openOrganicReporting(navigate, location.pathname, siteId)}
                title={`Open report for ${siteName}`}
                aria-label={`Open report for ${siteName}`}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-orange-500/15 text-orange-300 transition-colors hover:bg-orange-500/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <ChartColumn className="h-4 w-4" aria-hidden />
              </button>
            <button
              type="button"
              disabled={shareState === "busy"}
              onClick={() => void handleCopyShare()}
              title={shareLabel}
              aria-label={`Copy client report share link for ${siteName}`}
              className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50 ${
                shareCopied
                  ? "bg-emerald-500/20 text-emerald-300"
                  : "bg-teal-500/15 text-teal-300 hover:bg-teal-500/25"
              }`}
            >
              {shareCopied ? (
                <Check className="h-4 w-4 stroke-[2.5]" aria-hidden />
              ) : (
                <Link2 className="h-4 w-4" aria-hidden />
              )}
            </button>
            {meetingNotes ? (
              <button
                type="button"
                aria-expanded={notesOpen}
                onClick={() => {
                  setNotesOpen((open) => {
                    const next = !open;
                    if (next) {
                      setSelectedFixTarget(null);
                      window.dispatchEvent(new CustomEvent("neo-pulse:left-sidebar-open", { detail: { source: "notes" } }));
                    }
                    return next;
                  });
                }}
                title={`Meeting notes for ${siteName}`}
                aria-label={`Toggle meeting notes for ${siteName}`}
                className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  notesOpen
                    ? "bg-yellow-400/30 text-yellow-100"
                    : "bg-yellow-400/15 text-yellow-300 hover:bg-yellow-400/25"
                }`}
              >
                <NotebookPen className="h-4 w-4" aria-hidden />
              </button>
            ) : null}
            </div>
            {actionButtons ? (
              <div className="flex shrink-0 items-center justify-end gap-1">{actionButtons}</div>
            ) : null}
          </div>
        </div>

          {editing && editPanel ? <div className="mt-3 shrink-0">{editPanel}</div> : null}
      </section>
  );

  const metricsTiles = (
        <div className={CLIENT_METRIC_TILE_GRID}>
          <SessionCompareTile
            heading="MOM - GA4 Sessions"
            period="month"
            ariaLabel={
              m?.monthLabel && m?.priorMonthLabel
                ? `Month over month GA4 sessions, ${m.monthLabel} vs ${m.priorMonthLabel}`
                : "Month over month GA4 sessions"
            }
            headerExtra={
              addedLabel ? (
                <span className="text-base tabular-nums text-zinc-500">Added {addedLabel}</span>
              ) : null
            }
            delta={
              <MetricPill
                pill={
                  clientCard
                    ? sessionsDeltaPill(clientCard.metrics.sessionsMonthlyPct, clientCard.tone)
                    : null
                }
              />
            }
            nowLabel="Now"
            priorLabel="Prev"
            current={m?.sessionsMonthly ?? null}
            prior={m?.sessionsMonthlyPrior ?? null}
            barColor={tone.dot}
            emptyLabel={clientCard ? "No GA4 data" : "Open Reporting Hub once to cache client metrics."}
            className="h-[var(--widget-tile-height,7rem)]"
          />
          <SessionCompareTile
            heading="WOW - GSC Clicks"
            period="week"
            ariaLabel={
              m?.weekLabel && m?.priorWeekLabel
                ? `Week over week GSC clicks, ${m.weekLabel} vs ${m.priorWeekLabel}`
                : "Week over week GSC clicks"
            }
            headerExtra={<MetricPill pill={weekGrowthPill(m?.clicks7dPct ?? null)} />}
            delta={<MetricPill pill={weekDeltaPill(m?.clicks7dPct ?? null)} />}
            nowLabel="Now"
            priorLabel="Prev"
            current={m?.clicks7d ?? null}
            prior={m?.clicks7dPrior ?? null}
            barColor="#84bd00"
            emptyLabel="No weekly GSC clicks"
            className="h-[var(--widget-tile-height,7rem)]"
          />

          <AiVisibilitySentimentTile
            visibilityPct={m?.aiVisibilityPct ?? null}
            sentimentScore={m?.aiSentimentScore ?? null}
            delta={<MetricPill pill={aiDeltaPill(m?.aiVisibilityDelta ?? null)} />}
            className="h-[var(--widget-tile-height,7rem)]"
          />
        </div>
  );

  const metricsWidget = (
        <div
          className="flex shrink-0 flex-col gap-3 rounded-md bg-[#141416] px-5 py-4"
          style={{ borderLeft: `4px solid ${tone.border}` }}
        >
          {headerWidget}
          {metricsTiles}
          <PropertyClientKpiRow summaryClient={summaryClient} />
        </div>
  );

  const highlightsWidget = (
        <div className="flex min-h-0 flex-1 flex-col rounded-md bg-[#141416] px-5 py-3">
        <PropertyClientHighlights
          meetingNotes={meetingNotes}
          refreshingHighlights={refreshingHighlights}
          refreshError={highlightRefreshError}
          pinnedLines={pinnedHighlightLines}
          categoryFocus={categoryFocus}
          onCategoryFocusChange={(next) => {
            setCategoryFocus(next);
            setHighlightRefreshError(null);
          }}
          onTogglePin={(text) => {
            const key = text.trim().toLowerCase();
            const pinned = pinnedHighlightLines.some((line) => line.trim().toLowerCase() === key);
            writePinnedHighlightLines(
              siteId,
              pinned
                ? pinnedHighlightLines.filter((line) => line.trim().toLowerCase() !== key)
                : [...pinnedHighlightLines, text],
            );
            setPinnedHighlightRevision((n) => n + 1);
          }}
          onRefreshHighlights={
            metrics
              ? () => {
                  setRefreshingHighlights(true);
                  setHighlightRefreshError(null);
                  const previousLines = [
                    ...(meetingNotes?.siteHighlights ?? []),
                    ...(meetingNotes?.nextMonthFocus ?? []),
                  ];
                  const completedTasks = clientTasks
                    .filter((task) => task.status === "done")
                    .map((task) => task.title);
                  const token = ++highlightsGenRef.current;
                  void refreshSiteHighlights({
                    metrics,
                    siteId,
                    previousLines,
                    completedTasks,
                    categoryFocus,
                  })
                    .then(() => {
                      if (token !== highlightsGenRef.current) return;
                      setBriefEpoch((v) => v + 1);
                      setHighlightReshuffleVersion((v) => v + 1);
                      setSelectedHighlightTarget(null);
                    })
                    .catch((err: unknown) => {
                      if (token !== highlightsGenRef.current) return;
                      setBriefEpoch((v) => v + 1);
                      setHighlightRefreshError(
                        err instanceof Error ? err.message : "Could not refresh highlights.",
                      );
                    })
                    .finally(() => {
                      if (token !== highlightsGenRef.current) return;
                      setRefreshingHighlights(false);
                    });
                }
              : undefined
          }
          onOpenHighlight={
            clientCard
              ? (text, kind) => {
                  setNotesOpen(false);
                  setSelectedFixTarget(null);
                  window.dispatchEvent(
                    new CustomEvent("neo-pulse:left-sidebar-open", {
                      detail: { source: "highlight" },
                    }),
                  );
                  setSelectedHighlightTarget({
                    card: clientCard,
                    text,
                    kind,
                  });
                }
              : undefined
          }
        />
        </div>
  );

  const priorityWidget = (
      <section
        aria-label="Priority fixes and tasks"
        className="flex w-full flex-1 flex-col rounded-md bg-[#141416] px-5 py-3.5"
      >
        <div
          className="flex w-full flex-1 flex-col rounded bg-black/50 px-3.5 py-2.5"
          style={{ borderLeft: "2px solid #22d3ee" }}
        >
          <div className="flex h-10 shrink-0 items-center gap-2 border-b border-zinc-800/80 pb-2">
            <div className="flex min-w-0 items-center gap-2">
            <span className={`${CLIENT_WIDGET_TITLE_PILL_CLASS} client-widget-title-pill-cyan bg-[#22d3ee]/20 text-[#22d3ee]`}>
              Priority Fixes &amp; Tasks
            </span>
              <button
                type="button"
                title="Add custom task"
                aria-label="Add custom task"
                aria-pressed={customTaskOpen}
                onClick={() => setCustomTaskOpen((open) => !open)}
                className="priority-task-plus-btn inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#22d3ee]/20 text-[#22d3ee] hover:bg-[#22d3ee]/30"
              >
                <Plus className="h-4 w-4" aria-hidden />
              </button>
              <button
                type="button"
                title="Open task archive"
                aria-label="Open task archive"
                onClick={() => {
                  sessionStorage.setItem("neo-pulse-tasks-view", "archive");
                  navigate("/tasks");
                }}
                className="priority-task-plus-btn inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#22d3ee]/20 text-[#22d3ee] hover:bg-[#22d3ee]/30"
              >
                <Archive className="h-4 w-4" aria-hidden />
              </button>
            </div>
          </div>
          <ol ref={priorityListRef} className={`${CLIENT_SCROLL_LIST_CLASS} divide-y divide-zinc-800/70`}>
            {customTaskOpen ? (
              <li className={`grid ${CLIENT_SCROLL_ROW_CLASS} w-full grid-cols-[minmax(0,1fr)_1.75rem] items-center gap-x-2 px-1`}>
                <Field
                  ref={customTaskInputRef}
                  placeholder="Custom task"
                  value={customTaskTitle}
                  maxLength={100}
                  onChange={(event) => setCustomTaskTitle(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      addCustomFix();
                    }
                    if (event.key === "Escape") {
                      event.preventDefault();
                      setCustomTaskTitle("");
                      setCustomTaskOpen(false);
                    }
                  }}
                />
                <button
                  type="button"
                  title="Add custom task"
                  aria-label="Add custom task"
                  disabled={!customTaskTitle.trim()}
                  onClick={addCustomFix}
                  className="priority-task-plus-btn inline-flex h-7 w-7 items-center justify-center rounded-md bg-[#22d3ee]/20 text-[#22d3ee] hover:bg-[#22d3ee]/30 disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" aria-hidden />
                </button>
              </li>
            ) : null}
            {teamTasksReady && priorityRows.length > 0 ? (
              <>
                {priorityPageRows.map((row) => {
                  const fading = fadingRowKey === row.key;
                  const done = fading ? !row.done : row.done;
                  const rowFadeClass = `transition-opacity duration-[180ms] motion-reduce:transition-none ${
                    fading ? "opacity-0" : "opacity-100"
                  }`;
                  if (row.kind === "fix") {
                    const fix = row.fix;
                    const docUrl = docUrlForTitle(fix.title) ?? "";
                    const editing = editingRowKey === row.key;
                    const planRefreshing =
                      planRegenRevision >= 0 &&
                      planRegenKeysRef.current.has(fix.title.trim().toLowerCase());
                    return (
                    <li
                      key={row.key}
                      className={`grid ${CLIENT_SCROLL_ROW_CLASS} ${rowFadeClass} w-full grid-cols-[1.75rem_1.75rem_1.75rem_minmax(0,1fr)_1.75rem_1.75rem] items-center gap-x-2 px-1`}
                    >
                      <button
                        type="button"
                        title={done ? "Mark open" : "Mark done"}
                        aria-pressed={done}
                        aria-label={done ? `Mark ${fix.title} open` : `Mark ${fix.title} done`}
                        disabled={fading}
                        onClick={() => runPriorityDoneFade(row.key, () => toggleFixDone(fix))}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-zinc-900 text-zinc-300 hover:bg-zinc-800"
                      >
                        {done ? (
                          <CheckCircle2 className="fix-row-done h-4 w-4" aria-hidden />
                        ) : (
                          <Circle className="h-4 w-4" aria-hidden />
                        )}
                      </button>
                      <button
                        type="button"
                        title="Delete task"
                        aria-label={`Delete ${fix.title}`}
                        onClick={() => dismissFix(fix)}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-zinc-900 text-zinc-400 hover:bg-zinc-800 hover:text-red-400"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden />
                      </button>
                      <button
                        type="button"
                        title={editing ? "Save task title" : "Edit task"}
                        aria-label={editing ? `Save ${fix.title}` : `Edit ${fix.title}`}
                        onClick={() => {
                          if (editing) {
                            commitFixRename(fix);
                            return;
                          }
                          setEditingRowKey(row.key);
                          setEditTitle(fix.title);
                        }}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-zinc-900 text-zinc-300 hover:bg-zinc-800 hover:text-white"
                      >
                        <Pencil className="h-4 w-4" aria-hidden />
                      </button>
                      {editing ? (
                        <Field
                          ref={editTitleInputRef}
                          placeholder="Task title"
                          value={editTitle}
                          maxLength={100}
                          onChange={(event) => setEditTitle(event.target.value)}
                          onKeyDown={(event) => {
                            if (event.key === "Enter") {
                              event.preventDefault();
                              commitFixRename(fix);
                            }
                            if (event.key === "Escape") {
                              event.preventDefault();
                              setEditingRowKey(null);
                              setEditTitle("");
                            }
                          }}
                        />
                      ) : (
                        <span className={`min-w-0 truncate text-base font-normal ${done ? "text-zinc-400 line-through" : "text-white"}`}>
                          {fix.title}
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
                        aria-label={`Open plan for ${fix.title}`}
                        onClick={() => openFixPlan(fix)}
                        className={`inline-flex h-7 w-7 items-center justify-center rounded-md bg-zinc-900 text-white hover:bg-zinc-800 ${
                          planRefreshing ? "animate-pulse" : ""
                        }`}
                      >
                        <OpenSidebarMark />
                      </button>
                    </li>
                    );
                  }
                  const task = row.task;
                  const docUrl = docUrlByTaskId.get(task.id) ?? "";
                  const editing = editingRowKey === row.key;
                  const prefix = `${siteName}: `;
                  const planTitle = task.title.startsWith(prefix)
                    ? task.title.slice(prefix.length)
                    : task.title;
                  const planRefreshing =
                    planRegenRevision >= 0 &&
                    planRegenKeysRef.current.has(planTitle.trim().toLowerCase());
                  return (
                    <li
                      key={row.key}
                      className={`grid ${CLIENT_SCROLL_ROW_CLASS} ${rowFadeClass} w-full grid-cols-[1.75rem_1.75rem_1.75rem_minmax(0,1fr)_1.75rem_1.75rem] items-center gap-x-2 px-1`}
                    >
                      <button
                        type="button"
                        title={done ? "Mark open" : "Mark done"}
                        aria-pressed={done}
                        aria-label={done ? `Mark ${task.title} open` : `Mark ${task.title} done`}
                        disabled={fading}
                        onClick={() =>
                          runPriorityDoneFade(row.key, () => {
                            void setTaskStatus(task, task.status === "done" ? "todo" : "done");
                          })
                        }
                        className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-zinc-900 text-zinc-300 hover:bg-zinc-800"
                      >
                        {done ? (
                          <CheckCircle2 className="fix-row-done h-4 w-4" aria-hidden />
                        ) : (
                          <Circle className="h-4 w-4" aria-hidden />
                        )}
                      </button>
                      <button
                        type="button"
                        title={deleteErrorById[task.id] ?? "Delete task"}
                        aria-label={`Delete ${task.title}`}
                        disabled={deletingTaskId === task.id}
                        onClick={() => void removeClientTask(task)}
                        className={`inline-flex h-7 w-7 items-center justify-center rounded-md bg-zinc-900 hover:bg-zinc-800 disabled:opacity-50 ${
                          deleteErrorById[task.id] ? "text-red-400" : "text-zinc-400 hover:text-red-400"
                        }`}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden />
                      </button>
                      <button
                        type="button"
                        title={editing ? "Save task title" : "Edit task"}
                        aria-label={editing ? `Save ${task.title}` : `Edit ${task.title}`}
                        onClick={() => {
                          if (editing) {
                            void commitTaskRename(task);
                            return;
                          }
                          setEditingRowKey(row.key);
                          setEditTitle(task.title);
                        }}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-zinc-900 text-zinc-300 hover:bg-zinc-800 hover:text-white"
                      >
                        <Pencil className="h-4 w-4" aria-hidden />
                      </button>
                      {editing ? (
                        <Field
                          ref={editTitleInputRef}
                          placeholder="Task title"
                          value={editTitle}
                          maxLength={180}
                          onChange={(event) => setEditTitle(event.target.value)}
                          onKeyDown={(event) => {
                            if (event.key === "Enter") {
                              event.preventDefault();
                              void commitTaskRename(task);
                            }
                            if (event.key === "Escape") {
                              event.preventDefault();
                              setEditingRowKey(null);
                              setEditTitle("");
                            }
                          }}
                        />
                      ) : (
                        <span
                          className={`min-w-0 truncate text-base font-normal ${
                            done ? "text-zinc-400 line-through" : "text-white"
                          }`}
                        >
                          {task.title}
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
                        aria-label={`Open plan for ${task.title}`}
                        onClick={() => {
                          const matched = fixes.find((fix) => fix.title === planTitle);
                          openFixPlan(matched ?? { title: planTitle, route: "neo_mcp" });
                        }}
                        className={`inline-flex h-7 w-7 items-center justify-center rounded-md bg-zinc-900 text-white hover:bg-zinc-800 ${
                          planRefreshing ? "animate-pulse" : ""
                        }`}
                      >
                        <OpenSidebarMark />
                      </button>
                    </li>
                  );
                })}
              </>
            ) : teamTasksReady ? (
              <li className={`flex ${CLIENT_SCROLL_ROW_CLASS} items-center px-1 text-base text-muted-foreground`}>
                {cachedBrief || latestBrief
                  ? "No priority fixes or tasks for this client."
                  : "Open Reporting once to populate priority fixes."}
              </li>
            ) : null}
          </ol>
          <ClientWidgetPagination
            pageIndex={safePriorityPage}
            totalCount={priorityRows.length}
            pageSize={priorityDataPageSize}
            accent="cyan"
            onPageChange={setPriorityPageIndex}
          />
        </div>
      </section>
  );

  const profileCardWidget = (
    <div className="flex w-full flex-1 flex-col gap-3">
      {metricsWidget}
      {highlightsWidget}
      {priorityWidget}
    </div>
  );

  return (
    <>
      <AgentWidgetCanvas
        surfaceId="sites.property"
        className="flex h-full min-h-0 w-full flex-1 flex-col gap-3 bg-black"
        widgets={{
          "sites.client_header": () => null,
          "sites.client_metrics": () => metricsWidget,
          "sites.client_kpis": () => null,
          "sites.client_highlights": () => highlightsWidget,
          "sites.client_priority": () => priorityWidget,
          "sites.profile_card": () => profileCardWidget,
        }}
      />

      <ClientHighlightDetailDrawer
        target={selectedHighlightTarget}
        existingTaskTitles={clientTasks.map((task) => task.title)}
        reshuffleVersion={highlightReshuffleVersion}
        onApproveTask={approveHighlightTask}
        onClose={() => setSelectedHighlightTarget(null)}
      />

      <ClientMeetingNotesDrawer
        card={notesOpen ? clientCard : null}
        fixes={fixes}
        onClose={() => setNotesOpen(false)}
      />

      <PriorityFixPlanModal
        target={
          selectedFixTarget && !selectedFixTarget.taskKey.includes(":highlight:")
            ? selectedFixTarget
            : null
        }
        fingerprint={metricsFingerprint}
        taskState={
          selectedFixTarget ? (taskStateByKey[selectedFixTarget.taskKey] ?? "idle") : "idle"
        }
        taskError={
          selectedFixTarget ? (taskErrorByKey[selectedFixTarget.taskKey] ?? null) : null
        }
        docUrl={selectedFixTarget ? docUrlForTitle(selectedFixTarget.fix.title) : null}
        savedPlan={
          selectedFixTarget
            ? (readCachedFixPlan(
                metricsFingerprint,
                selectedFixTarget.card.siteId,
                selectedFixTarget.fix.title,
              )?.plan ?? null)
            : null
        }
        onClose={() => setSelectedFixTarget(null)}
        onSendToTasks={handleSendFixToTasks}
      />
    </>
  );
}
