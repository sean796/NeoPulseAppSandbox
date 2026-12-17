import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { useActiveWordPressSite } from "@/contexts/active-wordpress-site-context";
import { useAgentRunsContext } from "@/contexts/use-agent-runs-context";
import { useTeam } from "@/contexts/TeamContext";
import { useWordPressSites } from "@/hooks/use-wordpress-sites";
import {
  isProfileGapFillTask,
  runProfileGapFillJob,
} from "@/lib/task-manager/profile-gap-fill-jobs";
import { syncActiveAgentRunsToTasks } from "@/lib/task-manager/adapt-agent-run";
import {
  cancelWorkspaceTask,
  clearAllWorkspaceTasks,
  clearCompletedWorkspaceTasks,
  dismissWorkspaceTask,
  getWorkspaceTask,
  getWorkspaceTaskSnapshot,
  hasLiveWorkspaceTaskController,
  patchWorkspaceTask,
  resumeWorkspaceTaskRun,
  startWorkspaceTask,
  subscribeWorkspaceTasks,
} from "@/lib/task-manager/runtime-store";
import { appNavigate } from "@/lib/app-navigation";
import { writeSidebarOpen, writeSidebarPanel } from "@/lib/pulse-assist/storage";
import {
  buildAutoSeoTaskHref,
  OVERVIEW_TASK_CLIENT_QUERY,
  parseOverviewClientNameFromSearch,
  parseOverviewSourceFromPath,
  writeOverviewTaskRestoreIntent,
} from "@/lib/task-manager/overview-restore";
import { writeOverviewStudioActiveUrl } from "@/lib/overview/overview-studio-active-url-persist";
import type { StartWorkspaceTaskInput, WorkspaceTask, WorkspaceTaskPatch } from "@/lib/task-manager/types";
import { isWorkspaceTaskTerminal } from "@/lib/task-manager/types";
import { TaskManagerContext, type TaskManagerContextValue } from "@/contexts/task-manager-context";
import {
  wordpressSiteCanonicalName,
  wordpressSiteMenuDisplayName,
} from "@/lib/wordpress-site-display-name";
import { propertyDashboardPath } from "@/lib/properties/property-dashboard-slug";
import {
  clearAutoSeoBatchCheckpoint,
  readAutoSeoBatchCheckpoint,
  remainingAutoSeoBatchJobs,
  writeAutoSeoBatchCheckpoint,
} from "@/lib/overview/auto-seo-batch-checkpoint";
import {
  buildWordPressInternalLinkCatalogFromJobs,
  runAutoSeoBlogBatch,
} from "@/lib/overview/auto-seo-batch-runner";
import { logger } from "@/lib/logger";

/** Profile skills stay on the client URL. They do not switch the header connected site. */
const PROFILE_SKILL_KINDS = new Set([
  "blog_ideas_studio",
  "posts_content_gap_check",
  "entities_content_gap_check",
  "money_page_internal_links",
  "editorial_content_audit",
  "fact_checker",
  "html_proof",
  "originality_authority",
  "aiseo_blog_audit",
  "cannibalization_audit",
  "nap_contact_link_check",
  "hunter_douglas_sitemap_optimizer",
  "semrush_safe_fix",
]);

function subscribe(listener: () => void): () => void {
  return subscribeWorkspaceTasks(listener);
}

function getSnapshot() {
  return getWorkspaceTaskSnapshot();
}

export function TaskManagerProvider({ children }: { children: ReactNode }) {
  const tasks = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const { setSidebarOpen, setSidebarPanel, runs, cancelRun, deleteRun } = useAgentRunsContext();
  const { setActiveWordPressSiteId } = useActiveWordPressSite();
  const { sites } = useWordPressSites();
  const { activeTeam, loading: teamLoading } = useTeam();
  const autoSeoResumeAttempted = useRef(false);
  const gapFillResumeAttempted = useRef(false);

  // Rehydrate Tasks from live server agent runs after refresh. Never wipe on mount.
  useEffect(() => {
    syncActiveAgentRunsToTasks(runs);
  }, [runs]);

  // Resume interrupted Auto SEO batches after reload / Vite HMR.
  useEffect(() => {
    if (autoSeoResumeAttempted.current) return;
    if (!sites.length) return;
    autoSeoResumeAttempted.current = true;

    for (const task of getWorkspaceTaskSnapshot()) {
      if (task.kind !== "auto_seo" || task.status !== "running") continue;
      if (hasLiveWorkspaceTaskController(task.id)) continue;

      const checkpoint = readAutoSeoBatchCheckpoint();
      if (!checkpoint) {
        patchWorkspaceTask(task.id, {
          status: "error",
          errorMessage:
            "Auto SEO was interrupted and could not resume (no checkpoint). Use Restart Auto SEO.",
        });
        continue;
      }
      if (checkpoint.taskId !== task.id) {
        if (checkpoint.siteId !== task.siteId) {
          patchWorkspaceTask(task.id, {
            status: "error",
            errorMessage:
              "Auto SEO was interrupted and could not resume (checkpoint site mismatch). Use Restart Auto SEO.",
          });
          continue;
        }
        writeAutoSeoBatchCheckpoint({ ...checkpoint, taskId: task.id });
      }
      if (!checkpoint.openRouterKey?.trim()) {
        patchWorkspaceTask(task.id, {
          status: "error",
          errorMessage:
            "Auto SEO was interrupted and could not resume (missing OpenRouter key). Run Auto SEO again.",
        });
        clearAutoSeoBatchCheckpoint(task.id);
        continue;
      }

      const remaining = remainingAutoSeoBatchJobs(checkpoint);
      if (remaining.length === 0) {
        patchWorkspaceTask(task.id, { status: "done", progress: 100 });
        clearAutoSeoBatchCheckpoint(task.id);
        continue;
      }

      logger.start(
        `[Auto SEO] Resuming interrupted batch ${task.id}: ${remaining.length} post(s) remaining`,
      );
      resumeWorkspaceTaskRun(task.id, async (ctx) => {
        ctx.patch({
          step: `Resuming ${remaining.length} remaining`,
          progress: Math.min(
            99,
            Math.round(
              (checkpoint.completedUrls.length /
                Math.max(checkpoint.jobs.length, 1)) *
                100,
            ),
          ),
          currentUrl: remaining[0]?.url,
        });
        await runAutoSeoBlogBatch({
          jobs: remaining,
          site: {
            id: checkpoint.siteId,
            name: checkpoint.siteName,
            siteUrl: checkpoint.siteUrl,
            username: checkpoint.username,
            appPassword: checkpoint.appPassword,
            entitySitemapUrl: checkpoint.entitySitemapUrl,
            manualEndpoint: checkpoint.manualEndpoint,
          },
          sitemapSource: checkpoint.sitemapSource,
          openRouterKey: checkpoint.openRouterKey,
          wpInternalCatalog: buildWordPressInternalLinkCatalogFromJobs(checkpoint.jobs),
          signal: ctx.signal,
          isCurrent: () => !ctx.signal.aborted,
          runId: `resume-${task.id}`,
          ui: {
            onTaskPatch: (patch) => ctx.patch(patch),
          },
        });
        if (!ctx.signal.aborted) {
          clearAutoSeoBatchCheckpoint(task.id);
        }
      });
    }
  }, [sites]);

  // Resume interrupted Creator Studio / Entities package fill after reload.
  useEffect(() => {
    if (gapFillResumeAttempted.current) return;
    if (!sites.length || teamLoading) return;
    gapFillResumeAttempted.current = true;

    for (const task of getWorkspaceTaskSnapshot()) {
      if (task.status !== "running") continue;
      if (!isProfileGapFillTask(task)) continue;
      if (hasLiveWorkspaceTaskController(task.id)) continue;

      const site = task.siteId ? sites.find((item) => item.id === task.siteId) : undefined;
      if (!site) {
        patchWorkspaceTask(task.id, {
          status: "error",
          errorMessage: "Fill was interrupted and the client site is not loaded.",
          step: "Failed",
        });
        continue;
      }

      const teamId = task.restore?.fillTeamId ?? activeTeam?.id;
      if (teamId && task.restore?.fillTeamId !== teamId) {
        patchWorkspaceTask(task.id, {
          restore: { ...task.restore, fillTeamId: teamId },
        });
      }

      const kind = task.kind === "blog_ideas_studio" ? "posts" : "entities";
      logger.start(`[${task.title}] Resuming interrupted fill ${task.id}`);
      resumeWorkspaceTaskRun(task.id, (ctx) => runProfileGapFillJob(ctx, site, kind));
    }
  }, [sites, activeTeam?.id, teamLoading]);

  const openTasksPanel = useCallback(() => {
    setSidebarPanel("tasks");
    writeSidebarPanel("tasks");
    setSidebarOpen(true);
    writeSidebarOpen(true);
  }, [setSidebarOpen, setSidebarPanel]);

  const navigateToStudioTask = useCallback(
    (
      task: WorkspaceTask,
      options?: {
        selectDateModifierToday?: boolean;
        autoStartAutoSeo?: boolean;
        selectUrls?: string[];
      },
    ) => {
      const siteId = task.siteId?.trim() || "";
      const site = siteId ? sites.find((item) => item.id === siteId) : undefined;
      const clientName = site
        ? wordpressSiteMenuDisplayName(site) || wordpressSiteCanonicalName(site)
        : "";

      if (PROFILE_SKILL_KINDS.has(task.kind)) {
        setSidebarPanel("tasks");
        writeSidebarPanel("tasks");
        setSidebarOpen(true);
        writeSidebarOpen(true);
        const clientHref = site
          ? propertyDashboardPath(site)
          : task.href?.startsWith("/dashboard/")
            ? task.href
            : "";
        if (clientHref) appNavigate(clientHref);
        return;
      }

      if (siteId) {
        setActiveWordPressSiteId(siteId);
      }
      const focusUrl = task.currentUrl?.trim() || "";
      if (siteId && focusUrl) {
        writeOverviewStudioActiveUrl(siteId, focusUrl);
      }
      const sourceFromTask = task.restore?.sitemapSource;
      const sourceFromHref = parseOverviewSourceFromPath(
        "",
        task.href.includes("?") ? task.href.slice(task.href.indexOf("?")) : "",
      );
      const sitemapSource = sourceFromTask ?? sourceFromHref ?? undefined;
      writeOverviewTaskRestoreIntent({
        siteId: siteId || undefined,
        sitemapSource,
        clientName: clientName || undefined,
        selectDateModifierToday: options?.selectDateModifierToday,
        autoStartAutoSeo: options?.autoStartAutoSeo,
        selectUrls: options?.selectUrls,
      });
      setSidebarPanel("tasks");
      writeSidebarPanel("tasks");
      setSidebarOpen(true);
      writeSidebarOpen(true);
      const href = sitemapSource
        ? buildAutoSeoTaskHref(sitemapSource, clientName || undefined)
        : (() => {
            if (!clientName) return task.href;
            const search = task.href.includes("?") ? task.href.slice(task.href.indexOf("?")) : "";
            if (parseOverviewClientNameFromSearch(search)) return task.href;
            const join = task.href.includes("?") ? "&" : "?";
            return `${task.href}${join}${OVERVIEW_TASK_CLIENT_QUERY}=${encodeURIComponent(clientName)}`;
          })();
      appNavigate(href);
    },
    [setActiveWordPressSiteId, setSidebarOpen, setSidebarPanel, sites],
  );

  const openTask = useCallback(
    (taskId: string) => {
      const task = getWorkspaceTask(taskId);
      if (!task) return;
      navigateToStudioTask(task);
    },
    [navigateToStudioTask],
  );

  const restartAutoSeo = useCallback(
    (taskId: string) => {
      const task = getWorkspaceTask(taskId);
      if (!task || task.kind !== "auto_seo") return;

      const checkpoint = readAutoSeoBatchCheckpoint();
      const checkpointUrls =
        checkpoint && checkpoint.siteId === task.siteId
          ? remainingAutoSeoBatchJobs(checkpoint).map((job) => job.url.trim()).filter(Boolean)
          : [];
      const storedJobs = (task.restore?.autoSeoJobUrls ?? [])
        .map((url) => url.trim())
        .filter(Boolean);
      const storedDone = new Set(
        (task.restore?.autoSeoCompletedUrls ?? []).map((url) => url.trim()).filter(Boolean),
      );
      const remainingStored = storedJobs.filter((url) => !storedDone.has(url));
      const selectUrls =
        checkpointUrls.length > 0
          ? checkpointUrls
          : remainingStored.length > 0
            ? remainingStored
            : storedJobs.length > 0
              ? storedJobs
              : undefined;

      const focusUrl = task.currentUrl?.trim();
      const restartUrls =
        selectUrls?.length
          ? selectUrls
          : focusUrl
            ? [focusUrl]
            : undefined;

      clearAutoSeoBatchCheckpoint();
      patchWorkspaceTask(taskId, {
        status: "cancelled",
        errorMessage: undefined,
        step: restartUrls?.length
          ? `Restarting Auto SEO (${restartUrls.length}+ today)`
          : "Restarting Auto SEO (today's dateModifier)",
      });
      navigateToStudioTask(task, {
        selectUrls: restartUrls,
        selectDateModifierToday: true,
        autoStartAutoSeo: true,
      });
    },
    [navigateToStudioTask],
  );

  // One-shot: create Restart Auto SEO from the latest failed task (no desktop click).
  const autoCreateRestartRef = useRef(false);
  useEffect(() => {
    if (autoCreateRestartRef.current) return;
    if (!sites.length) return;
    try {
      if (sessionStorage.getItem("neo-pulse-auto-seo-restart-created-v2") === "1") return;
    } catch {
      /* ignore */
    }
    const failed = getWorkspaceTaskSnapshot().find(
      (task) => task.kind === "auto_seo" && task.status === "error",
    );
    if (!failed) return;
    autoCreateRestartRef.current = true;
    try {
      sessionStorage.setItem("neo-pulse-auto-seo-restart-created-v2", "1");
    } catch {
      /* ignore */
    }
    restartAutoSeo(failed.id);
  }, [sites.length, restartAutoSeo]);

  const startTask = useCallback(async (input: StartWorkspaceTaskInput) => {
    return startWorkspaceTask(input);
  }, []);

  const patchTask = useCallback((taskId: string, patch: WorkspaceTaskPatch) => {
    patchWorkspaceTask(taskId, patch);
  }, []);

  const completeTask = useCallback((taskId: string) => {
    patchWorkspaceTask(taskId, { status: "done", progress: 100 });
  }, []);

  const failTask = useCallback((taskId: string, errorMessage: string) => {
    patchWorkspaceTask(taskId, {
      status: "error",
      errorMessage: errorMessage.trim() || "Task failed",
    });
  }, []);

  const resolveServerRunId = useCallback((taskId: string): number => {
    const task = getWorkspaceTask(taskId);
    const fromField = task?.agentRunId;
    const fromId = /^agent-run-(\d+)$/.exec(taskId)?.[1];
    if (typeof fromField === "number" && fromField > 0) return fromField;
    return fromId ? Number(fromId) : 0;
  }, []);

  const stopServerRun = useCallback(
    (taskId: string) => {
      const runId = resolveServerRunId(taskId);
      if (runId > 0) void cancelRun(runId);
    },
    [cancelRun, resolveServerRunId],
  );

  const cancelTask = useCallback(
    (taskId: string) => {
      stopServerRun(taskId);
      cancelWorkspaceTask(taskId);
    },
    [stopServerRun],
  );

  const cancelRunningTasks = useCallback(() => {
    for (const task of getWorkspaceTaskSnapshot()) {
      if (task.status === "running") {
        stopServerRun(task.id);
        cancelWorkspaceTask(task.id);
      }
    }
  }, [stopServerRun]);

  const dismissTask = useCallback(
    (taskId: string) => {
      const runId = resolveServerRunId(taskId);
      if (runId > 0) {
        void deleteRun(runId);
      }
      dismissWorkspaceTask(taskId);
    },
    [deleteRun, resolveServerRunId],
  );

  const clearAllTasks = useCallback(() => {
    for (const task of getWorkspaceTaskSnapshot()) {
      stopServerRun(task.id);
    }
    clearAllWorkspaceTasks();
  }, [stopServerRun]);

  const clearCompletedTasks = useCallback(() => {
    for (const task of getWorkspaceTaskSnapshot()) {
      if (!isWorkspaceTaskTerminal(task.status)) continue;
      const runId = resolveServerRunId(task.id);
      if (runId > 0) void deleteRun(runId);
    }
    clearCompletedWorkspaceTasks();
  }, [deleteRun, resolveServerRunId]);

  const value = useMemo<TaskManagerContextValue>(() => {
    const hasRunning = tasks.some((task) => task.status === "running");
    const latestTerminal = tasks.reduce<WorkspaceTask | undefined>((latest, task) => {
      if (!isWorkspaceTaskTerminal(task.status)) return latest;
      if (!latest || task.updatedAt > latest.updatedAt) return task;
      return latest;
    }, undefined);
    return {
      tasks,
      hasRunning,
      latestTerminal,
      startTask,
      patchTask,
      completeTask,
      failTask,
      cancelTask,
      cancelRunningTasks,
      dismissTask,
      clearAllTasks,
      clearCompletedTasks,
      openTask,
      restartAutoSeo,
      openTasksPanel,
    };
  }, [
    tasks,
    startTask,
    patchTask,
    completeTask,
    failTask,
    cancelTask,
    cancelRunningTasks,
    dismissTask,
    clearAllTasks,
    clearCompletedTasks,
    openTask,
    restartAutoSeo,
    openTasksPanel,
  ]);

  return <TaskManagerContext.Provider value={value}>{children}</TaskManagerContext.Provider>;
}
