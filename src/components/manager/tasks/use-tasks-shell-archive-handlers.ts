import { useCallback } from "react";
import {
  archiveCompletedTasks,
  archiveTask,
  archiveTasks,
  restoreTaskArchive,
} from "@/lib/tasks-api";

type ArchiveHandlersArgs = {
  teamId: number | null;
  selectedTaskId: number | null;
  setSelectedTaskId: (id: number | null) => void;
  setBulkArchiving: (value: boolean) => void;
  setSaveError: (value: string | null) => void;
  clearChecked: () => void;
  setCheckedTaskIds: (ids: Set<number>) => void;
  removeTaskFromView: (taskId: number) => void;
  refreshTasksWorkspace: () => Promise<void>;
  addTaskInView: (task: import("@/lib/tasks-types").TeamTask) => void;
};

export function useTasksShellArchiveHandlers({
  teamId,
  selectedTaskId,
  setSelectedTaskId,
  setBulkArchiving,
  setSaveError,
  clearChecked,
  setCheckedTaskIds,
  removeTaskFromView,
  refreshTasksWorkspace,
  addTaskInView,
}: ArchiveHandlersArgs) {
  const handleArchiveTask = useCallback(
    async (taskId: number) => {
      if (!teamId) return;
      const result = await archiveTask(teamId, taskId);
      if (!result.ok) {
        setSaveError(result.error || "Could not archive task");
        return;
      }
      removeTaskFromView(taskId);
      if (selectedTaskId === taskId) setSelectedTaskId(null);
      await refreshTasksWorkspace();
    },
    [refreshTasksWorkspace, removeTaskFromView, selectedTaskId, setSaveError, setSelectedTaskId, teamId],
  );

  const handleBulkArchive = useCallback(
    async (ids: number[]) => {
      if (!teamId || ids.length === 0) return;
      setBulkArchiving(true);
      try {
        const result = await archiveTasks(teamId, ids);
        if (!result.ok && result.archived.length === 0) {
          setSaveError(result.error || "Could not archive selected tasks");
          return;
        }
        for (const row of result.archived) {
          removeTaskFromView(row.taskId);
        }
        if (selectedTaskId != null && ids.includes(selectedTaskId)) {
          setSelectedTaskId(null);
        }
        if (result.failed.length > 0) {
          setCheckedTaskIds(new Set(result.failed));
          setSaveError("Some selected tasks could not be archived");
        } else {
          clearChecked();
        }
        await refreshTasksWorkspace();
      } finally {
        setBulkArchiving(false);
      }
    },
    [
      clearChecked,
      refreshTasksWorkspace,
      removeTaskFromView,
      selectedTaskId,
      setBulkArchiving,
      setCheckedTaskIds,
      setSaveError,
      setSelectedTaskId,
      teamId,
    ],
  );

  const handleArchiveCompleted = useCallback(async () => {
    if (!teamId) return;
    setBulkArchiving(true);
    try {
      const result = await archiveCompletedTasks(teamId);
      if (!result.ok && result.archived.length === 0) {
        setSaveError(result.error || "Could not archive completed tasks");
        return;
      }
      for (const row of result.archived) {
        removeTaskFromView(row.taskId);
      }
      if (selectedTaskId != null && result.archived.some((row) => row.taskId === selectedTaskId)) {
        setSelectedTaskId(null);
      }
      clearChecked();
      await refreshTasksWorkspace();
    } finally {
      setBulkArchiving(false);
    }
  }, [
    clearChecked,
    refreshTasksWorkspace,
    removeTaskFromView,
    selectedTaskId,
    setBulkArchiving,
    setSaveError,
    setSelectedTaskId,
    teamId,
  ]);

  const handleRestoreArchive = useCallback(
    async (archiveId: number) => {
      if (!teamId) return false;
      const result = await restoreTaskArchive(teamId, archiveId);
      if (!result.ok || !result.task) {
        setSaveError(result.error || "Could not restore task");
        return false;
      }
      addTaskInView(result.task);
      await refreshTasksWorkspace();
      return true;
    },
    [addTaskInView, refreshTasksWorkspace, setSaveError, teamId],
  );

  return {
    handleArchiveTask,
    handleBulkArchive,
    handleArchiveCompleted,
    handleRestoreArchive,
  };
}
