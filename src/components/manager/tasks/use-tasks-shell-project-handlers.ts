import { useCallback, type Dispatch, type SetStateAction } from "react";
import { ensurePostCreatorPayload } from "@/lib/post-creator/post-creator-defaults";
import type { TaskFormPayload } from "@/lib/tasks-types";
import {
  createProjectTask,
  createSubtask,
  createTaskProject,
  deleteTaskProject,
  fetchProjectSections,
  updateTask,
  updateTaskProject,
} from "@/lib/tasks-api";
import { generateCombinedTaskTitle } from "@/lib/tasks-title-agent";
import type { TaskLink, TaskStatus } from "@/lib/tasks-types";
import { automationUsesTriggerUi } from "@/lib/task-automation-ui";
import { cancelAgentRunsForTask } from "@/lib/agent-runs/cancel-agent-runs-for-task";
import { isAutomationProject } from "@/lib/task-automation-templates";
import { isNeoPulseBotMember } from "@/lib/chat-neo-pulse";
import { defaultTaskTriggerConfig } from "@/lib/task-trigger-types";
import type {
  TaskProject,
  TaskSection,
  TeamTask,
  TasksFilterMode,
  TasksNavMode,
} from "@/lib/tasks-types";
import type { TeamMember } from "@/lib/teams-types";
import type { TaskProjectBundle } from "@/contexts/TeamContext";

type UseTasksShellProjectHandlersParams = {
  teamId: number | null;
  userId: number;
  navMode: TasksNavMode;
  activeProjectId: number | null;
  selectedTaskId: number | null;
  tasks: TeamTask[];
  sections: TaskSection[];
  taskProjects: TaskProject[];
  projectBundles: Record<number, TaskProjectBundle>;
  members: TeamMember[];
  siteOptions: Array<{ id: string; name: string }>;
  activeBundleIsAutomation: boolean;
  setTaskProjects: Dispatch<SetStateAction<TaskProject[]>>;
  setNavMode: Dispatch<SetStateAction<TasksNavMode>>;
  setActiveProjectId: Dispatch<SetStateAction<number | null>>;
  setSelectedTaskId: Dispatch<SetStateAction<number | null>>;
  setSelectedSubtasks: Dispatch<SetStateAction<TeamTask[]>>;
  setFilterMode: Dispatch<SetStateAction<TasksFilterMode>>;
  refreshTasksWorkspace: () => Promise<void>;
  refreshProjectBundle: (projectId: number) => Promise<void>;
  purgeProjectBundle: (projectId: number) => void;
  addTaskInView: (task: TeamTask) => void;
  patchTaskInView: (task: TeamTask) => void;
};

function clientProjectKeyword(siteId: string): string {
  return `client-${siteId}`.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/-+/g, "-");
}

export function useTasksShellProjectHandlers({
  teamId,
  userId,
  navMode,
  activeProjectId,
  selectedTaskId,
  tasks,
  sections,
  taskProjects,
  projectBundles,
  members,
  siteOptions,
  activeBundleIsAutomation,
  setTaskProjects,
  setNavMode,
  setActiveProjectId,
  setSelectedTaskId,
  setSelectedSubtasks,
  setFilterMode,
  refreshTasksWorkspace,
  refreshProjectBundle,
  purgeProjectBundle,
  addTaskInView,
  patchTaskInView,
}: UseTasksShellProjectHandlersParams) {
  const handleCreateProject = useCallback(
    async (payload: Parameters<typeof createTaskProject>[1]) => {
      if (!teamId) return false;
      const result = await createTaskProject(teamId, payload);
      if (result.ok && result.project) {
        setTaskProjects((prev) => [...prev, result.project!]);
        setNavMode("project");
        setActiveProjectId(result.project.id);
        return true;
      }
      return false;
    },
    [setActiveProjectId, setNavMode, setTaskProjects, teamId],
  );

  const handleUpdateProject = useCallback(
    async (
      projectId: number,
      payload: { keyword: string; title: string; description?: string; wordpressSiteId?: string | null },
    ) => {
      if (!teamId) return false;
      const result = await updateTaskProject(teamId, projectId, payload);
      if (result.ok && result.project) {
        setTaskProjects((prev) => prev.map((p) => (p.id === projectId ? result.project! : p)));
        void refreshTasksWorkspace();
        if (activeProjectId === projectId) {
          void refreshProjectBundle(projectId);
        }
        return true;
      }
      return false;
    },
    [activeProjectId, refreshProjectBundle, refreshTasksWorkspace, setTaskProjects, teamId],
  );

  const handleDeleteProject = useCallback(
    async (projectId: number) => {
      if (!teamId) return;
      const taskIds = new Set<number>();
      for (const task of projectBundles[projectId]?.tasks ?? []) taskIds.add(task.id);
      for (const task of tasks) {
        if (task.projectId === projectId) taskIds.add(task.id);
      }
      await Promise.all([...taskIds].map((id) => cancelAgentRunsForTask(teamId, id)));
      const result = await deleteTaskProject(teamId, projectId);
      if (result.ok) {
        setTaskProjects((prev) => prev.filter((p) => p.id !== projectId));
        purgeProjectBundle(projectId);
        if (activeProjectId === projectId) {
          setNavMode("my");
          setActiveProjectId(null);
          setSelectedTaskId(null);
        } else if (selectedTaskId != null) {
          const selected =
            tasks.find((t) => t.id === selectedTaskId) ??
            Object.values(projectBundles).flatMap((bundle) => bundle.tasks).find((t) => t.id === selectedTaskId);
          if (selected?.projectId === projectId) {
            setSelectedTaskId(null);
          }
        }
        void refreshTasksWorkspace();
      }
    },
    [activeProjectId, projectBundles, purgeProjectBundle, refreshTasksWorkspace, selectedTaskId, setActiveProjectId, setNavMode, setSelectedTaskId, setTaskProjects, tasks, teamId],
  );

  const handleCreateTask = useCallback(
    async (payload: TaskFormPayload, opts?: { selectAfterCreate?: boolean }) => {
      if (!teamId) {
        throw new Error("No active team. Reload and try again.");
      }

      const siteIds = (Array.isArray(payload.wordpressSiteIds)
        ? payload.wordpressSiteIds
        : payload.wordpressSiteId
          ? [payload.wordpressSiteId]
          : []
      )
        .map((id) => String(id).trim())
        .filter(Boolean);
      const siteId = siteIds[0] ?? "";
      let projectId = 0;

      if (siteId) {
        const existing = taskProjects.find(
          (p) =>
            !isAutomationProject(p, projectBundles[p.id]?.tasks, members) &&
            (p.wordpressSiteId ?? "").trim() === siteId,
        );
        if (existing) {
          projectId = existing.id;
        } else {
          const siteName = siteOptions.find((s) => s.id === siteId)?.name?.trim() || siteId;
          const created = await createTaskProject(teamId, {
            keyword: clientProjectKeyword(siteId),
            title: siteName,
            description: "",
            wordpressSiteId: siteId,
            defaultTasks: [],
          });
          if (!created.ok || !created.project) {
            throw new Error(created.error?.trim() || "Could not create client project.");
          }
          projectId = created.project.id;
          setTaskProjects((prev) =>
            prev.some((p) => p.id === created.project!.id) ? prev : [...prev, created.project!],
          );
        }
      } else if (activeProjectId != null && activeProjectId > 0) {
        projectId = activeProjectId;
      } else {
        const generalProject = taskProjects.find(
          (p) =>
            !isAutomationProject(p, projectBundles[p.id]?.tasks, members) &&
            !(p.wordpressSiteId ?? "").trim(),
        );
        if (generalProject) {
          projectId = generalProject.id;
        } else {
          const created = await createTaskProject(teamId, {
            keyword: "general-tasks",
            title: "Tasks",
            description: "",
            wordpressSiteId: "",
            defaultTasks: [],
          });
          if (!created.ok || !created.project) {
            throw new Error(created.error?.trim() || "Could not create tasks project.");
          }
          projectId = created.project.id;
          setTaskProjects((prev) =>
            prev.some((p) => p.id === created.project!.id) ? prev : [...prev, created.project!],
          );
        }
      }

      if (projectId <= 0) {
        throw new Error("Could not resolve project for task.");
      }

      let sectionId = 0;
      if (activeProjectId === projectId && sections.length > 0) {
        sectionId = sections[0]!.id;
      } else {
        const sectionList = await fetchProjectSections(teamId, projectId);
        sectionId = sectionList[0]?.id ?? 0;
      }

      const targetProject = taskProjects.find((p) => p.id === projectId);
      const targetIsAutomation =
        targetProject != null
          ? isAutomationProject(targetProject, projectBundles[projectId]?.tasks, members)
          : false;
      const pulseId = members.find((m) => isNeoPulseBotMember(m))?.userId ?? null;

      const assigneeIds = targetIsAutomation
        ? pulseId != null
          ? [pulseId]
          : []
        : payload.assigneeIds && payload.assigneeIds.length > 0
          ? payload.assigneeIds
          : userId > 0
            ? [userId]
            : [];

      const automationUsesCalendar =
        targetIsAutomation &&
        !automationUsesTriggerUi(payload.executionKind, payload.scheduleMode ?? "calendar");

      const result = await createProjectTask(teamId, projectId, {
        keyword: payload.keyword,
        title: payload.title,
        description: payload.description,
        links: payload.links,
        status: payload.status,
        dueDate: targetIsAutomation && !automationUsesCalendar ? undefined : payload.dueDate,
        dueTime: targetIsAutomation && !automationUsesCalendar ? undefined : payload.dueTime,
        recurrenceRule: targetIsAutomation && !automationUsesCalendar ? "none" : payload.recurrenceRule,
        scheduleMode: targetIsAutomation
          ? automationUsesCalendar
            ? "calendar"
            : "trigger"
          : payload.scheduleMode ?? "calendar",
        triggerConfig: targetIsAutomation && !automationUsesCalendar ? payload.triggerConfig : undefined,
        assigneeIds,
        wordpressSiteId: siteId || null,
        wordpressSiteIds: siteIds,
        executionKind: targetIsAutomation ? payload.executionKind : undefined,
        executionPayload:
          targetIsAutomation && payload.executionKind === "post_creator"
            ? ensurePostCreatorPayload(payload.executionPayload)
            : targetIsAutomation
              ? payload.executionPayload
              : undefined,
        sectionId,
      });
      if (result.ok && result.task) {
        if (result.task.status === "done") {
          setFilterMode("all");
        }
        addTaskInView(result.task);
        if (opts?.selectAfterCreate !== false) {
          setSelectedTaskId(result.task.id);
        }
        if (navMode === "my") {
          void refreshTasksWorkspace().then(() => {
            addTaskInView(result.task!);
          });
        } else if (activeProjectId === projectId) {
          /* already in view */
        } else {
          void refreshProjectBundle(projectId);
          void refreshTasksWorkspace().then(() => {
            addTaskInView(result.task!);
          });
        }
        return result.task.id;
      }
      throw new Error(result.error?.trim() || "Could not create task.");
    },
    [
      activeProjectId,
      addTaskInView,
      members,
      navMode,
      projectBundles,
      refreshProjectBundle,
      refreshTasksWorkspace,
      sections,
      setFilterMode,
      setSelectedTaskId,
      setTaskProjects,
      siteOptions,
      taskProjects,
      teamId,
      userId,
    ],
  );

  const handleCreateCombinedTask = useCallback(
    async (
      payload: {
        items: Array<{ title: string; links?: TaskLink[] }>;
        description?: string;
        status: TaskStatus;
        dueDate?: string;
        wordpressSiteIds: string[];
        assigneeIds: number[];
      },
      onProgress?: (stage: string) => void,
    ) => {
      if (!teamId) {
        throw new Error("No active team. Reload and try again.");
      }
      const cleanedItems = payload.items
        .map((item) => ({
          title: item.title.trim(),
          links: item.links?.filter((l) => l.url.trim().length > 0),
        }))
        .filter((item) => item.title.length > 0);
      if (cleanedItems.length === 0) return;

      const siteIds = payload.wordpressSiteIds.map((id) => id.trim()).filter(Boolean);
      const slugOf = (title: string) =>
        title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-+|-+$/g, "")
          .slice(0, 64) || "task";

      if (cleanedItems.length === 1) {
        const only = cleanedItems[0]!;
        onProgress?.("Saving your task...");
        await handleCreateTask({
          title: only.title,
          keyword: slugOf(only.title),
          description: payload.description?.trim() || undefined,
          links: only.links && only.links.length > 0 ? only.links : undefined,
          status: payload.status,
          dueDate: payload.dueDate || undefined,
          wordpressSiteId: siteIds[0] ?? null,
          wordpressSiteIds: siteIds,
          assigneeIds: payload.assigneeIds,
        });
        return;
      }

      onProgress?.("Reading items and naming task...");
      const clientNames = siteIds
        .map((id) => siteOptions.find((s) => s.id === id)?.name?.trim() || "")
        .filter(Boolean);
      const aiTitle = await generateCombinedTaskTitle({
        items: cleanedItems.map((item) => item.title),
        notesBrief: payload.description,
        clientNames,
      });

      onProgress?.("Saving combined task card...");
      const parentId = await handleCreateTask(
        {
          title: aiTitle,
          keyword: slugOf(aiTitle),
          description: payload.description?.trim() || undefined,
          status: payload.status,
          dueDate: payload.dueDate || undefined,
          wordpressSiteId: siteIds[0] ?? null,
          wordpressSiteIds: siteIds,
          assigneeIds: payload.assigneeIds,
        },
        { selectAfterCreate: false },
      );

      const createdSubtasks: TeamTask[] = [];
      for (const item of cleanedItems) {
        const subResult = await createSubtask(teamId, parentId, {
          title: item.title,
          keyword: slugOf(item.title),
          status: payload.status,
          links: item.links && item.links.length > 0 ? item.links : undefined,
        });
        if (!subResult.ok || !subResult.task) {
          throw new Error(subResult.error?.trim() || "Could not save subtask.");
        }
        createdSubtasks.push(subResult.task);
      }

      setSelectedSubtasks(createdSubtasks);
      setSelectedTaskId(parentId);
    },
    [handleCreateTask, setSelectedSubtasks, setSelectedTaskId, siteOptions, teamId],
  );

  const handleInlineAddTask = useCallback(
    async (sectionId: number, title: string) => {
      if (!teamId || activeProjectId == null) return;
      const keyword = title.toLowerCase().replace(/\s+/g, "-");
      const pulseId = members.find((m) => isNeoPulseBotMember(m))?.userId ?? null;
      const result = await createProjectTask(
        teamId,
        activeProjectId,
        activeBundleIsAutomation
          ? {
              keyword,
              title,
              sectionId,
              scheduleMode: "trigger",
              recurrenceRule: "none",
              assigneeIds: pulseId != null ? [pulseId] : [],
              executionKind: "content_optimizer",
              executionPayload: { updateMode: "update" },
              triggerConfig: defaultTaskTriggerConfig(),
            }
          : {
              keyword,
              title,
              sectionId,
              assigneeIds: userId > 0 ? [userId] : [],
            },
      );
      if (result.ok && result.task) {
        addTaskInView(result.task);
      }
    },
    [activeBundleIsAutomation, activeProjectId, addTaskInView, members, teamId, userId],
  );

  const handleMoveTask = useCallback(
    async (taskId: number, sectionId: number) => {
      if (!teamId) return;
      const result = await updateTask(teamId, taskId, { sectionId });
      if (result.ok && result.task) {
        patchTaskInView(result.task);
      }
    },
    [patchTaskInView, teamId],
  );

  return {
    handleCreateProject,
    handleUpdateProject,
    handleDeleteProject,
    handleCreateTask,
    handleCreateCombinedTask,
    handleInlineAddTask,
    handleMoveTask,
  };
}
