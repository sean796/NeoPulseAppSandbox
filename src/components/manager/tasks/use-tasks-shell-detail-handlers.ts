import { useCallback, type Dispatch, type SetStateAction } from "react";
import type { TaskFormPayload } from "@/lib/tasks-types";
import {
  addTaskNote,
  createProjectSection,
  createProjectTask,
  createSubtask,
  deleteProjectSection,
  deleteTask,
  updateProjectSection,
  updateTask,
  uploadTaskFile,
} from "@/lib/tasks-api";
import { taskSiteIds } from "@/lib/tasks-filter";
import { generateCombinedTaskTitle } from "@/lib/tasks-title-agent";
import { cancelAgentRunsForTask } from "@/lib/agent-runs/cancel-agent-runs-for-task";
import { isAutomationProject } from "@/lib/task-automation-templates";
import type {
  TaskFile,
  TaskLink,
  TaskNote,
  TaskProject,
  TaskSection,
  TeamTask,
} from "@/lib/tasks-types";
import type { TeamMember } from "@/lib/teams-types";
import type { TaskProjectBundle } from "@/contexts/TeamContext";

type UseTasksShellDetailHandlersParams = {
  teamId: number | null;
  activeProjectId: number | null;
  selectedTaskId: number | null;
  selectedTask: TeamTask | null;
  selectedSubtasks: TeamTask[];
  selectedTaskAutomationContext: boolean;
  tasks: TeamTask[];
  sections: TaskSection[];
  taskProjects: TaskProject[];
  projectBundles: Record<number, TaskProjectBundle>;
  members: TeamMember[];
  siteOptions: Array<{ id: string; name: string }>;
  inProjectBundle: boolean;
  setCreatingSection: Dispatch<SetStateAction<boolean>>;
  setSelectedNotes: Dispatch<SetStateAction<TaskNote[]>>;
  setSelectedFiles: Dispatch<SetStateAction<TaskFile[]>>;
  setSelectedSubtasks: Dispatch<SetStateAction<TeamTask[]>>;
  setSelectedTaskId: Dispatch<SetStateAction<number | null>>;
  setUploading: Dispatch<SetStateAction<boolean>>;
  setBulkDeleting: Dispatch<SetStateAction<boolean>>;
  setCheckedTaskIds: Dispatch<SetStateAction<Set<number>>>;
  clearChecked: () => void;
  updateProjectBundle: (projectId: number, patch: Partial<TaskProjectBundle>) => void;
  refreshProjectBundle: (projectId: number) => Promise<void>;
  setSectionsInView: (
    next: TaskSection[] | ((prev: TaskSection[]) => TaskSection[]),
  ) => void;
  patchTaskInView: (task: TeamTask) => void;
  addTaskInView: (task: TeamTask) => void;
  removeTaskFromView: (taskId: number) => void;
  handleDeleteProject: (projectId: number) => Promise<void>;
  setSaveError: Dispatch<SetStateAction<string | null>>;
};

export function useTasksShellDetailHandlers({
  teamId,
  activeProjectId,
  selectedTaskId,
  selectedTask,
  selectedSubtasks,
  selectedTaskAutomationContext,
  tasks,
  sections,
  taskProjects,
  projectBundles,
  members,
  siteOptions,
  inProjectBundle,
  setCreatingSection,
  setSelectedNotes,
  setSelectedFiles,
  setSelectedSubtasks,
  setSelectedTaskId,
  setUploading,
  setBulkDeleting,
  setCheckedTaskIds,
  clearChecked,
  updateProjectBundle,
  refreshProjectBundle,
  setSectionsInView,
  patchTaskInView,
  addTaskInView,
  removeTaskFromView,
  handleDeleteProject,
  setSaveError,
}: UseTasksShellDetailHandlersParams) {
  const handleCreateSection = useCallback(
    async (payload: { keyword: string; title: string }) => {
      if (!teamId || activeProjectId == null) return false;
      setCreatingSection(true);
      try {
        const result = await createProjectSection(teamId, activeProjectId, {
          keyword: payload.keyword,
          title: payload.title,
          sortOrder: sections.length,
        });
        if (result.ok && result.section) {
          setSectionsInView((prev) => [...prev, result.section!]);
          return true;
        }
        return false;
      } finally {
        setCreatingSection(false);
      }
    },
    [activeProjectId, sections.length, setCreatingSection, setSectionsInView, teamId],
  );

  const handleUpdateSection = useCallback(
    async (sectionId: number, payload: { keyword: string; title: string }) => {
      if (!teamId || activeProjectId == null) return false;
      const result = await updateProjectSection(teamId, activeProjectId, sectionId, payload);
      if (result.ok && result.section) {
        setSectionsInView((prev) => prev.map((s) => (s.id === sectionId ? result.section! : s)));
        return true;
      }
      return false;
    },
    [activeProjectId, setSectionsInView, teamId],
  );

  const handleDeleteSection = useCallback(
    async (sectionId: number) => {
      if (!teamId || activeProjectId == null) return;
      const deletedTaskIds = new Set(
        tasks.filter((t) => t.sectionId === sectionId).map((t) => t.id),
      );
      await Promise.all([...deletedTaskIds].map((id) => cancelAgentRunsForTask(teamId, id)));
      const result = await deleteProjectSection(teamId, activeProjectId, sectionId);
      if (result.ok) {
        setSectionsInView((prev) => prev.filter((s) => s.id !== sectionId));
        if (activeProjectId != null) {
          const currentTasks = projectBundles[activeProjectId]?.tasks ?? [];
          updateProjectBundle(activeProjectId, {
            tasks: currentTasks.filter((t) => t.sectionId !== sectionId),
          });
        }
        if (selectedTaskId != null && deletedTaskIds.has(selectedTaskId)) {
          setSelectedTaskId(null);
        }
      }
    },
    [activeProjectId, projectBundles, selectedTaskId, setSelectedTaskId, setSectionsInView, tasks, teamId, updateProjectBundle],
  );

  const handleAddNote = useCallback(
    async (body: string, mentionUserIds: number[]) => {
      if (!teamId || selectedTaskId == null) return;
      const result = await addTaskNote(teamId, selectedTaskId, body, mentionUserIds);
      if (result.ok && result.note) {
        setSelectedNotes((prev) => [...prev, result.note!]);
      }
    },
    [selectedTaskId, setSelectedNotes, teamId],
  );

  const handleUploadFile = useCallback(
    async (file: File) => {
      if (!teamId || selectedTaskId == null) return;
      setUploading(true);
      try {
        const result = await uploadTaskFile(teamId, selectedTaskId, file);
        if (result.ok && result.file) {
          setSelectedFiles((prev) => [...prev, result.file!]);
          if (inProjectBundle && activeProjectId != null) {
            void refreshProjectBundle(activeProjectId);
          }
        }
      } finally {
        setUploading(false);
      }
    },
    [activeProjectId, inProjectBundle, refreshProjectBundle, selectedTaskId, setSelectedFiles, setUploading, teamId],
  );

  const handleAddSubtask = useCallback(
    async (title: string, links?: TaskLink[]) => {
      if (!teamId || selectedTaskId == null) return;
      const result = await createSubtask(teamId, selectedTaskId, {
        title,
        keyword: title.toLowerCase().replace(/\s+/g, "-"),
        links: links && links.length > 0 ? links : undefined,
      });
      if (result.ok && result.task) {
        setSelectedSubtasks((prev) => [...prev, result.task!]);
      }
    },
    [selectedTaskId, setSelectedSubtasks, teamId],
  );

  const handleSaveCombinedSubtasks = useCallback(
    async (
      newItems: Array<{ title: string; links?: TaskLink[] }>,
      onProgress?: (stage: string) => void,
    ): Promise<string | null> => {
      if (!teamId || !selectedTask) return null;
      const cleanedNew = newItems
        .map((item) => ({
          title: item.title.trim(),
          links: item.links?.filter((l) => l.url.trim().length > 0),
        }))
        .filter((item) => item.title.length > 0);
      if (cleanedNew.length === 0) return null;

      const slugOf = (title: string) =>
        title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-+|-+$/g, "")
          .slice(0, 64) || "task";

      setSaveError(null);
      const currentTitle = selectedTask.title.trim();
      const shouldPromoteOriginal =
        selectedSubtasks.length === 0 &&
        currentTitle.length > 0 &&
        currentTitle.toLowerCase() !== "untitled";

      const itemsToCreate = shouldPromoteOriginal
        ? [
            {
              title: currentTitle,
              links: selectedTask.links && selectedTask.links.length > 0 ? selectedTask.links : undefined,
            },
            ...cleanedNew,
          ]
        : cleanedNew;

      const allTitles = [
        ...selectedSubtasks.map((sub) => sub.title.trim()).filter(Boolean),
        ...itemsToCreate.map((item) => item.title),
      ];

      onProgress?.("Reading subtasks and naming task...");
      const clientNames = taskSiteIds(selectedTask)
        .map((id) => siteOptions.find((s) => s.id === id)?.name?.trim() || "")
        .filter(Boolean);
      const aiTitle = await generateCombinedTaskTitle({
        items: allTitles,
        notesBrief: selectedTask.description,
        clientNames,
      });

      onProgress?.("Saving combined task card...");
      const created: TeamTask[] = [];
      for (const item of itemsToCreate) {
        const subResult = await createSubtask(teamId, selectedTask.id, {
          title: item.title,
          keyword: slugOf(item.title),
          status: selectedTask.status,
          links: item.links && item.links.length > 0 ? item.links : undefined,
        });
        if (!subResult.ok || !subResult.task) {
          throw new Error(subResult.error?.trim() || "Could not save subtask.");
        }
        created.push(subResult.task);
      }

      const updatedResult = await updateTask(teamId, selectedTask.id, {
        title: aiTitle,
        keyword: slugOf(aiTitle),
        ...(shouldPromoteOriginal && selectedTask.links && selectedTask.links.length > 0
          ? { links: [] }
          : {}),
      });
      if (!updatedResult.ok || !updatedResult.task) {
        throw new Error(updatedResult.error?.trim() || "Could not update task title.");
      }

      patchTaskInView(updatedResult.task);
      setSelectedSubtasks((prev) => [...prev, ...created]);
      return updatedResult.task.title;
    },
    [patchTaskInView, selectedSubtasks, selectedTask, setSaveError, setSelectedSubtasks, siteOptions, teamId],
  );

  const handleUpdateTask = useCallback(
    async (taskId: number, payload: Partial<TaskFormPayload>) => {
      if (!teamId) return false;
      setSaveError(null);
      const hasSiteUpdate =
        "wordpressSiteIds" in payload || "wordpressSiteId" in payload;
      const siteIds = Array.isArray(payload.wordpressSiteIds)
        ? payload.wordpressSiteIds
        : payload.wordpressSiteId
          ? [payload.wordpressSiteId]
          : undefined;
      const result = await updateTask(
        teamId,
        taskId,
        hasSiteUpdate
          ? {
              ...payload,
              wordpressSiteIds: siteIds,
              wordpressSiteId: siteIds?.[0] ?? payload.wordpressSiteId ?? null,
            }
          : payload,
      );
      if (result.ok && result.task) {
        patchTaskInView(result.task);
        return true;
      }
      setSaveError(result.error?.trim() || "Task update failed");
      return false;
    },
    [patchTaskInView, setSaveError, teamId],
  );

  const handleDuplicateTask = useCallback(
    async (taskId: number): Promise<boolean> => {
      if (!teamId) return false;
      const source =
        tasks.find((t) => t.id === taskId) ??
        (selectedTask?.id === taskId ? selectedTask : null) ??
        Object.values(projectBundles)
          .flatMap((b) => b.tasks)
          .find((t) => t.id === taskId);
      if (!source) {
        setSaveError("Task not found");
        return false;
      }
      setSaveError(null);
      const siteIds = taskSiteIds(source);
      const result = await createProjectTask(teamId, source.projectId, {
        keyword: source.keyword,
        title: `${source.title} (copy)`,
        description: source.description,
        links: source.links,
        status: "todo",
        assigneeIds: source.assigneeIds,
        dueDate: source.dueDate || undefined,
        dueTime: source.dueTime,
        sectionId: source.sectionId || undefined,
        tagIds: source.tagIds,
        wordpressSiteId: siteIds[0] ?? source.wordpressSiteId ?? null,
        wordpressSiteIds: siteIds,
        recurrenceRule: source.recurrenceRule,
        scheduleMode: source.scheduleMode,
        triggerConfig: source.triggerConfig,
        executionKind: source.executionKind,
        executionPayload: source.executionPayload,
      });
      if (result.ok && result.task) {
        addTaskInView(result.task);
        setSelectedTaskId(result.task.id);
        return true;
      }
      setSaveError(result.error?.trim() || "Could not duplicate task");
      return false;
    },
    [addTaskInView, projectBundles, selectedTask, setSaveError, setSelectedTaskId, tasks, teamId],
  );

  const handleDeleteTaskById = useCallback(
    async (taskId: number): Promise<boolean> => {
      if (!teamId) return false;
      await cancelAgentRunsForTask(teamId, taskId);
      const result = await deleteTask(teamId, taskId);
      if (result.ok) {
        removeTaskFromView(taskId);
        if (selectedTaskId === taskId) {
          setSelectedTaskId(null);
        }
        return true;
      }
      return false;
    },
    [removeTaskFromView, selectedTaskId, setSelectedTaskId, teamId],
  );

  const handleDeleteAutomationOrTask = useCallback(
    async (taskId: number): Promise<boolean> => {
      if (!teamId) return false;
      const task =
        tasks.find((t) => t.id === taskId) ??
        (activeProjectId != null
          ? projectBundles[activeProjectId]?.tasks.find((t) => t.id === taskId)
          : undefined);
      if (task) {
        const project = taskProjects.find((p) => p.id === task.projectId);
        if (project && isAutomationProject(project, projectBundles[project.id]?.tasks, members)) {
          await handleDeleteProject(task.projectId);
          return true;
        }
      }
      return handleDeleteTaskById(taskId);
    },
    [
      activeProjectId,
      handleDeleteProject,
      handleDeleteTaskById,
      members,
      projectBundles,
      taskProjects,
      tasks,
      teamId,
    ],
  );

  const handleDeleteTask = useCallback(async () => {
    if (selectedTaskId == null) return;
    if (selectedTaskAutomationContext && selectedTask) {
      await handleDeleteProject(selectedTask.projectId);
      return;
    }
    await handleDeleteTaskById(selectedTaskId);
  }, [
    handleDeleteProject,
    handleDeleteTaskById,
    selectedTask,
    selectedTaskAutomationContext,
    selectedTaskId,
  ]);

  const handleBulkDeleteTasks = useCallback(
    async (ids: number[]) => {
      if (!teamId || ids.length === 0) return;
      setBulkDeleting(true);
      try {
        for (let i = 0; i < ids.length; i += 1) {
          const ok = await handleDeleteAutomationOrTask(ids[i]);
          if (!ok) {
            setCheckedTaskIds(new Set(ids.slice(i)));
            return;
          }
        }
        clearChecked();
      } finally {
        setBulkDeleting(false);
      }
    },
    [clearChecked, handleDeleteAutomationOrTask, setBulkDeleting, setCheckedTaskIds, teamId],
  );

  return {
    handleCreateSection,
    handleUpdateSection,
    handleDeleteSection,
    handleAddNote,
    handleUploadFile,
    handleAddSubtask,
    handleSaveCombinedSubtasks,
    handleUpdateTask,
    handleDuplicateTask,
    handleDeleteAutomationOrTask,
    handleDeleteTask,
    handleBulkDeleteTasks,
  };
}
