import { useCallback, useEffect, useRef, type Dispatch, type MutableRefObject, type SetStateAction } from "react";
import {
  fetchTaskDetail,
  updateTask,
} from "@/lib/tasks-api";
import type {
  TaskFile,
  TaskNote,
  TaskSection,
  TeamTask,
  TaskStatus,
  TasksNavMode,
} from "@/lib/tasks-types";
import type { TaskProjectBundle } from "@/contexts/TeamContext";

export type PendingTaskPatch = {
  taskId: number;
  patch: Record<string, unknown>;
};

type UseTasksShellTaskHandlersParams = {
  teamId: number | null;
  navMode: TasksNavMode;
  activeProjectId: number | null;
  selectedTaskId: number | null;
  tasks: TeamTask[];
  projectBundles: Record<number, TaskProjectBundle>;
  inProjectBundle: boolean;
  updateTimerRef: MutableRefObject<ReturnType<typeof setTimeout> | null>;
  pendingPatchRef: MutableRefObject<PendingTaskPatch | null>;
  setMyTasks: Dispatch<SetStateAction<TeamTask[]>>;
  updateProjectBundle: (projectId: number, patch: Partial<TaskProjectBundle>) => void;
  refreshProjectBundle: (projectId: number) => Promise<void>;
  refreshTasksWorkspace: () => Promise<void>;
  setSelectedNotes: Dispatch<SetStateAction<TaskNote[]>>;
  setSelectedFiles: Dispatch<SetStateAction<TaskFile[]>>;
  setSelectedSubtasks: Dispatch<SetStateAction<TeamTask[]>>;
  setSaving: Dispatch<SetStateAction<boolean>>;
  setSaveError: Dispatch<SetStateAction<string | null>>;
};

function applyTaskPatchLocal(current: TeamTask, patch: Parameters<typeof updateTask>[2]): TeamTask {
  const next: TeamTask = { ...current, ...patch };
  if (patch.executionPayload) {
    next.executionPayload = { ...current.executionPayload, ...patch.executionPayload };
  }
  if (patch.triggerConfig) {
    next.triggerConfig = { ...current.triggerConfig, ...patch.triggerConfig };
  }
  if (Array.isArray(patch.wordpressSiteIds)) {
    next.wordpressSiteIds = patch.wordpressSiteIds;
    next.wordpressSiteId = patch.wordpressSiteIds[0] ?? "";
  }
  return next;
}

export function useTasksShellTaskHandlers({
  teamId,
  navMode,
  activeProjectId,
  selectedTaskId,
  tasks,
  projectBundles,
  inProjectBundle,
  updateTimerRef,
  pendingPatchRef,
  setMyTasks,
  updateProjectBundle,
  refreshProjectBundle,
  refreshTasksWorkspace,
  setSelectedNotes,
  setSelectedFiles,
  setSelectedSubtasks,
  setSaving,
  setSaveError,
}: UseTasksShellTaskHandlersParams) {
  const patchSeqByTaskRef = useRef<Map<number, number>>(new Map());
  const inFlightPatchTaskIdsRef = useRef<Set<number>>(new Set());
  const patchTaskInViewRef = useRef<(task: TeamTask) => void>(() => {});

  const patchTaskInView = useCallback(
    (task: TeamTask) => {
      setMyTasks((prev) => {
        const idx = prev.findIndex((t) => t.id === task.id);
        if (idx < 0) return prev;
        const next = prev.slice();
        next[idx] = task;
        return next;
      });
      const projectId = task.projectId;
      if (projectId > 0) {
        const currentTasks = projectBundles[projectId]?.tasks;
        if (currentTasks) {
          updateProjectBundle(projectId, {
            tasks: currentTasks.map((t) => (t.id === task.id ? task : t)),
          });
        }
      }
      if (activeProjectId != null && activeProjectId !== task.projectId) {
        const currentTasks = projectBundles[activeProjectId]?.tasks;
        if (currentTasks?.some((t) => t.id === task.id)) {
          updateProjectBundle(activeProjectId, {
            tasks: currentTasks.map((t) => (t.id === task.id ? task : t)),
          });
        }
      }
      setSelectedSubtasks((prev) =>
        prev.some((t) => t.id === task.id)
          ? prev.map((t) => (t.id === task.id ? task : t))
          : prev,
      );
    },
    [activeProjectId, projectBundles, setMyTasks, setSelectedSubtasks, updateProjectBundle],
  );
  patchTaskInViewRef.current = patchTaskInView;

  const addTaskInView = useCallback(
    (task: TeamTask) => {
      setMyTasks((prev) => {
        const idx = prev.findIndex((t) => t.id === task.id);
        if (idx >= 0) {
          const next = prev.slice();
          next[idx] = task;
          return next;
        }
        return [task, ...prev];
      });
      if (navMode !== "my" && activeProjectId != null) {
        const currentTasks = projectBundles[activeProjectId]?.tasks ?? [];
        const idx = currentTasks.findIndex((t) => t.id === task.id);
        if (idx >= 0) {
          const next = currentTasks.slice();
          next[idx] = task;
          updateProjectBundle(activeProjectId, { tasks: next });
        } else if (task.projectId === activeProjectId) {
          updateProjectBundle(activeProjectId, { tasks: [task, ...currentTasks] });
        }
      } else if (task.projectId > 0 && projectBundles[task.projectId]) {
        const currentTasks = projectBundles[task.projectId]?.tasks ?? [];
        const idx = currentTasks.findIndex((t) => t.id === task.id);
        if (idx >= 0) {
          const next = currentTasks.slice();
          next[idx] = task;
          updateProjectBundle(task.projectId, { tasks: next });
        } else {
          updateProjectBundle(task.projectId, { tasks: [task, ...currentTasks] });
        }
      }
    },
    [activeProjectId, navMode, projectBundles, setMyTasks, updateProjectBundle],
  );

  const removeTaskFromView = useCallback(
    (taskId: number) => {
      setMyTasks((prev) => prev.filter((t) => t.id !== taskId));
      if (activeProjectId != null) {
        const currentTasks = projectBundles[activeProjectId]?.tasks;
        if (currentTasks?.some((t) => t.id === taskId)) {
          updateProjectBundle(activeProjectId, {
            tasks: currentTasks.filter((t) => t.id !== taskId),
          });
        }
      }
      for (const [projectIdStr, bundle] of Object.entries(projectBundles)) {
        const projectId = Number(projectIdStr);
        if (activeProjectId === projectId) continue;
        if (bundle.tasks.some((t) => t.id === taskId)) {
          updateProjectBundle(projectId, {
            tasks: bundle.tasks.filter((t) => t.id !== taskId),
          });
        }
      }
    },
    [activeProjectId, projectBundles, setMyTasks, updateProjectBundle],
  );

  const setSectionsInView = useCallback(
    (next: TaskSection[] | ((prev: TaskSection[]) => TaskSection[])) => {
      if (activeProjectId == null) return;
      const current = projectBundles[activeProjectId]?.sections ?? [];
      const resolved = typeof next === "function" ? next(current) : next;
      updateProjectBundle(activeProjectId, { sections: resolved });
    },
    [activeProjectId, projectBundles, updateProjectBundle],
  );

  useEffect(() => {
    if (!teamId || !inProjectBundle || activeProjectId == null) return;
    if (projectBundles[activeProjectId]) return;
    void refreshProjectBundle(activeProjectId);
  }, [activeProjectId, inProjectBundle, projectBundles, refreshProjectBundle, teamId]);

  const refreshTaskDetail = useCallback(async () => {
    if (!teamId || selectedTaskId == null) {
      setSelectedNotes([]);
      setSelectedFiles([]);
      setSelectedSubtasks([]);
      return;
    }
    const requestedTaskId = selectedTaskId;
    const seqBefore = patchSeqByTaskRef.current.get(requestedTaskId) ?? 0;
    const detail = await fetchTaskDetail(teamId, requestedTaskId);
    if (!detail.task) return;
    const hasPending = pendingPatchRef.current?.taskId === requestedTaskId;
    const hasInFlight = inFlightPatchTaskIdsRef.current.has(requestedTaskId);
    const seqNow = patchSeqByTaskRef.current.get(requestedTaskId) ?? 0;
    if (!hasPending && !hasInFlight && seqNow === seqBefore) {
      patchTaskInViewRef.current(detail.task);
    }
    setSelectedNotes(detail.notes);
    setSelectedFiles(detail.files);
    setSelectedSubtasks(detail.subtasks);
  }, [pendingPatchRef, selectedTaskId, setSelectedFiles, setSelectedNotes, setSelectedSubtasks, teamId]);

  useEffect(() => {
    void refreshTaskDetail();
  }, [refreshTaskDetail]);

  const handleAfterAutomationExecute = useCallback(() => {
    void refreshTasksWorkspace();
    if (activeProjectId != null) void refreshProjectBundle(activeProjectId);
    void refreshTaskDetail();
  }, [activeProjectId, refreshProjectBundle, refreshTaskDetail, refreshTasksWorkspace]);

  const flushTaskPatchForId = useCallback(
    async (taskId: number) => {
      if (!teamId) return;
      const pending = pendingPatchRef.current;
      if (!pending || pending.taskId !== taskId) return;
      const patch = pending.patch;
      if (Object.keys(patch).length === 0) {
        pendingPatchRef.current = null;
        return;
      }
      const seq = patchSeqByTaskRef.current.get(taskId) ?? 0;
      pendingPatchRef.current = null;
      inFlightPatchTaskIdsRef.current.add(taskId);
      setSaveError(null);
      try {
        const result = await updateTask(teamId, taskId, patch as Parameters<typeof updateTask>[2]);
        // Newer edits queued while this request was in flight own the view; do not clobber them.
        if (pendingPatchRef.current?.taskId === taskId) return;
        if ((patchSeqByTaskRef.current.get(taskId) ?? 0) !== seq) return;
        if (result.ok && result.task) {
          patchTaskInViewRef.current(result.task);
        } else {
          setSaveError(result.error?.trim() || "Task update failed");
        }
      } catch (err) {
        if (pendingPatchRef.current?.taskId === taskId) return;
        setSaveError(err instanceof Error ? err.message : "Task update failed");
      } finally {
        inFlightPatchTaskIdsRef.current.delete(taskId);
      }
    },
    [pendingPatchRef, setSaveError, teamId],
  );

  const flushTaskPatch = useCallback(async () => {
    const pending = pendingPatchRef.current;
    if (!pending) return;
    await flushTaskPatchForId(pending.taskId);
  }, [flushTaskPatchForId, pendingPatchRef]);

  const queueTaskPatch = useCallback(
    (patch: Parameters<typeof updateTask>[2], taskIdOverride?: number) => {
      const taskId = taskIdOverride ?? selectedTaskId;
      if (taskId == null) return;

      const existing = pendingPatchRef.current;
      if (existing && existing.taskId !== taskId) {
        if (updateTimerRef.current) clearTimeout(updateTimerRef.current);
        void flushTaskPatchForId(existing.taskId);
      }

      const nextSeq = (patchSeqByTaskRef.current.get(taskId) ?? 0) + 1;
      patchSeqByTaskRef.current.set(taskId, nextSeq);

      const mergedPatch =
        pendingPatchRef.current?.taskId === taskId
          ? { ...pendingPatchRef.current.patch, ...patch }
          : { ...patch };
      pendingPatchRef.current = { taskId, patch: mergedPatch };

      const current = tasks.find((t) => t.id === taskId);
      if (current) {
        patchTaskInView(applyTaskPatchLocal(current, patch));
      } else {
        setSelectedSubtasks((prev) =>
          prev.some((t) => t.id === taskId)
            ? prev.map((t) => (t.id === taskId ? applyTaskPatchLocal(t, patch) : t))
            : prev,
        );
      }

      if (updateTimerRef.current) clearTimeout(updateTimerRef.current);
      if ("links" in patch || "status" in patch) {
        void flushTaskPatchForId(taskId);
      } else {
        updateTimerRef.current = setTimeout(() => {
          void flushTaskPatchForId(taskId);
        }, 400);
      }
    },
    [flushTaskPatchForId, patchTaskInView, pendingPatchRef, selectedTaskId, setSelectedSubtasks, tasks, updateTimerRef],
  );

  // Flush pending edits when switching selected task.
  useEffect(() => {
    const pending = pendingPatchRef.current;
    if (!pending) return;
    if (selectedTaskId != null && pending.taskId === selectedTaskId) return;
    if (updateTimerRef.current) clearTimeout(updateTimerRef.current);
    void flushTaskPatchForId(pending.taskId);
  }, [flushTaskPatchForId, pendingPatchRef, selectedTaskId, updateTimerRef]);

  // Flush pending edits on unmount.
  useEffect(() => {
    return () => {
      if (updateTimerRef.current) clearTimeout(updateTimerRef.current);
      const pending = pendingPatchRef.current;
      if (!pending || !teamId) return;
      const { taskId, patch } = pending;
      if (Object.keys(patch).length === 0) return;
      pendingPatchRef.current = null;
      void updateTask(teamId, taskId, patch as Parameters<typeof updateTask>[2]);
    };
  }, [pendingPatchRef, teamId, updateTimerRef]);

  const handleStatusChange = useCallback(
    async (taskId: number, status: TaskStatus) => {
      if (!teamId) return;
      setSaveError(null);
      const current = tasks.find((t) => t.id === taskId);
      if (current) {
        patchTaskInView(applyTaskPatchLocal(current, { status }));
      }
      const result = await updateTask(teamId, taskId, { status });
      if (result.ok && result.task) {
        patchTaskInView(result.task);
        if (navMode === "my") void refreshTasksWorkspace();
      } else {
        if (current) patchTaskInView(current);
        setSaveError(result.error?.trim() || "Status update failed");
      }
    },
    [navMode, patchTaskInView, refreshTasksWorkspace, setSaveError, tasks, teamId],
  );

  return {
    patchTaskInView,
    addTaskInView,
    removeTaskFromView,
    setSectionsInView,
    refreshTaskDetail,
    handleAfterAutomationExecute,
    queueTaskPatch,
    flushTaskPatch,
    handleStatusChange,
  };
}
