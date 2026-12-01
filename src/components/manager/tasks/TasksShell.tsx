import React from "react";
import { taskCanExecuteWithAgent, isClientAgnosticExecutionKind } from "@/lib/agent-runs-types";
import { resolveTaskExecuteSiteId } from "@/lib/agent-runs-types";
import { resolveEffectiveExecutionKind } from "@/lib/task-automation-ui";
import { TasksContextHeader } from "@/components/manager/tasks/TasksContextHeader";
import { TasksListDock } from "@/components/manager/tasks/TasksListDock";
import { TaskDetailMainPane } from "@/components/manager/tasks/TaskDetailMainPane";
import { TasksBoardView } from "@/components/manager/tasks/TasksBoardView";
import { TasksCalendarView } from "@/components/manager/tasks/TasksCalendarView";
import { TasksFilesView } from "@/components/manager/tasks/TasksFilesView";
import { TaskSummaryEmailStudio } from "@/components/manager/tasks/summary/TaskSummaryEmailStudio";
import { TaskDetailPane } from "@/components/manager/tasks/TaskDetailPane";
import { NewProjectDialog } from "@/components/manager/tasks/NewProjectDialog";
import {
  NewTaskDialog,
  type TaskFormPayload,
} from "@/components/manager/tasks/NewTaskDialog";
import {
  TasksGalleryDialog,
  type TasksGallerySubmitPayload,
} from "@/components/manager/tasks/TasksGalleryDialog";
import { TasksImportMeetingDialog } from "@/components/manager/tasks/TasksImportMeetingDialog";
import { AddSectionDialog } from "@/components/manager/tasks/AddSectionDialog";
import {
  CONTENT_OPTIMIZER_SQUARE_CONTROLS_CLASS,
  OVERVIEW_TAB_TYPO_CLASS,
} from "@/components/overview/overview-tab/overview-tab-content-constants";
import { taskHasPulseAssignee } from "@/lib/tasks-filter";
import type { TaskStatus } from "@/lib/tasks-types";
import type { TasksShellProps } from "@/components/manager/tasks/tasks-shell-types";
import { useTasksShellViewModel } from "@/components/manager/tasks/use-tasks-shell-view-model";
import { useTasksShellTaskHandlers } from "@/components/manager/tasks/use-tasks-shell-task-handlers";
import { useTasksShellProjectHandlers } from "@/components/manager/tasks/use-tasks-shell-project-handlers";
import { useTasksShellDetailHandlers } from "@/components/manager/tasks/use-tasks-shell-detail-handlers";
import { cn } from "@/lib/utils";

export function TasksShell(_props: TasksShellProps = {}): React.ReactElement {
  const [studioToolPane, setStudioToolPane] = React.useState<"none" | "gallery" | "import">("none");
  const [taskPrefill, setTaskPrefill] = React.useState<Partial<TaskFormPayload> | null>(null);
  const [summaryToolbar, setSummaryToolbar] = React.useState<React.ReactNode>(null);
  const galleryRemainderRef = React.useRef<Partial<TaskFormPayload>[]>([]);
  const reopenGalleryTaskRef = React.useRef(false);
  const didRefreshOnMountRef = React.useRef(false);

  const {
    activeTeam,
    members,
    taskProjects,
    taskTags,
    taskTemplates,
    projectBundles,
    refreshTasksWorkspace,
    refreshProjectBundle,
    setMyTasks,
    setTaskProjects,
    setTaskTemplates,
    updateProjectBundle,
    purgeProjectBundle,
    startRunFromTask,
    activeWordPressSiteId,
    teamId,
    userId,
    navMode,
    setNavMode,
    viewMode,
    setViewMode,
    filterMode,
    setFilterMode,
    sortMode,
    setSortMode,
    searchQuery,
    setSearchQuery,
    activeProjectId,
    setActiveProjectId,
    selectedTaskId,
    setSelectedTaskId,
    checkedTaskIds,
    setCheckedTaskIds,
    clearChecked,
    toggleCheckedTask,
    toggleSelectAllVisible,
    allVisibleChecked,
    someVisibleChecked,
    selectedNotes,
    setSelectedNotes,
    selectedFiles,
    setSelectedFiles,
    selectedSubtasks,
    setSelectedSubtasks,
    saving,
    setSaving,
    uploading,
    setUploading,
    bulkDeleting,
    setBulkDeleting,
    projectDialogOpen,
    setProjectDialogOpen,
    taskDialogOpen,
    setTaskDialogOpen,
    sectionDialogOpen,
    setSectionDialogOpen,
    creatingSection,
    setCreatingSection,
    editingProject,
    setEditingProject,
    editingSection,
    setEditingSection,
    editingTask,
    setEditingTask,
    updateTimerRef,
    pendingPatchRef,
    inProjectBundle,
    tasks,
    sections,
    projectFiles,
    regularProjects,
    humanMembers,
    siteOptions,
    memberNames,
    activeBundleIsAutomation,
    taskDialogAutomationContext,
    taskDialogProjects,
    selectedTask,
    selectedTaskProject,
    selectedTaskAutomationContext,
    selectedTaskForExecute,
    automationProjectForTask,
    canExecuteTask,
    displayTasks,
  } = useTasksShellViewModel();

  React.useEffect(() => {
    if (didRefreshOnMountRef.current) return;
    if (!activeTeam?.id) return;
    didRefreshOnMountRef.current = true;
    void refreshTasksWorkspace();
  }, [activeTeam?.id, refreshTasksWorkspace]);

  const {
    patchTaskInView,
    addTaskInView,
    removeTaskFromView,
    setSectionsInView,
    handleAfterAutomationExecute,
    queueTaskPatch,
    handleStatusChange,
  } = useTasksShellTaskHandlers({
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
  });

  const {
    handleCreateProject,
    handleUpdateProject,
    handleDeleteProject,
    handleCreateTask,
    handleInlineAddTask,
  } = useTasksShellProjectHandlers({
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
    setFilterMode,
    refreshTasksWorkspace,
    refreshProjectBundle,
    purgeProjectBundle,
    addTaskInView,
    patchTaskInView,
  });

  const {
    handleCreateSection,
    handleUpdateSection,
    handleDeleteSection,
    handleAddNote,
    handleUploadFile,
    handleAddSubtask,
    handleUpdateTask,
    handleDeleteAutomationOrTask,
    handleDeleteTask,
    handleBulkDeleteTasks,
  } = useTasksShellDetailHandlers({
    teamId,
    activeProjectId,
    selectedTaskId,
    selectedTask,
    selectedTaskAutomationContext,
    tasks,
    sections,
    taskProjects,
    projectBundles,
    members,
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
    removeTaskFromView,
    handleDeleteProject,
  });

  if (!teamId || !activeTeam) {
    return (
      <div className="flex h-full items-center justify-center bg-black px-6">
        <p className="text-base text-muted-foreground">Select a team to view tasks.</p>
      </div>
    );
  }

  const detailShared = {
    task: selectedTask,
    notes: selectedNotes,
    files: selectedFiles,
    subtasks: selectedSubtasks,
    tags: taskTags,
    members,
    mentionMembers: humanMembers,
    siteOptions,
    memberNames,
    teamId,
    saving,
    uploading,
    isAutomationContext: selectedTaskAutomationContext,
    automationProject: selectedTaskProject,
    onMarkDone: () => {
      if (selectedTask) void handleStatusChange(selectedTask.id, "done");
    },
    onUpdate: queueTaskPatch,
    onAddNote: (body: string, ids: number[]) => void handleAddNote(body, ids),
    onUploadFile: (file: File) => void handleUploadFile(file),
    onAddSubtask: (title: string) => void handleAddSubtask(title),
    onToggleSubtask: (id: number, status: TaskStatus) => void handleStatusChange(id, status),
    onDelete: () => void handleDeleteTask(),
    onExecuteAutomationTask: handleAfterAutomationExecute,
    onExecuteWithAgent:
      selectedTaskForExecute && taskHasPulseAssignee(selectedTaskForExecute, members)
        ? async () => {
            if (!taskCanExecuteWithAgent(selectedTaskForExecute, members)) return;
            const result = await startRunFromTask(
              {
                ...selectedTaskForExecute,
                executionKind: resolveEffectiveExecutionKind(selectedTaskForExecute),
              },
              { openSidebar: false },
            );
            void result;
          }
        : undefined,
    executeWithAgentDisabledReason:
      selectedTaskForExecute && taskHasPulseAssignee(selectedTaskForExecute, members)
        ? !taskCanExecuteWithAgent(selectedTaskForExecute, members, activeWordPressSiteId)
          ? !isClientAgnosticExecutionKind(
              selectedTaskForExecute.executionKind,
              selectedTaskForExecute.executionPayload,
            )
              && !resolveTaskExecuteSiteId(selectedTaskForExecute, activeWordPressSiteId)
            ? "Set a client on the project."
            : "Complete execution settings."
          : null
        : null,
  };

  const mainView = (() => {
    if (viewMode === "summary") {
      return <TaskSummaryEmailStudio onToolbarChange={setSummaryToolbar} />;
    }
    if (studioToolPane === "gallery") {
      return (
        <TasksGalleryDialog
          open
          onOpenChange={(open) => {
            if (!open) setStudioToolPane("none");
          }}
          sites={siteOptions}
          defaultSiteId={activeWordPressSiteId}
          onSubmit={async (payload: TasksGallerySubmitPayload) => {
            const drafts: Partial<TaskFormPayload>[] = payload.items.map((item) => ({
              keyword: item.keyword,
              title: item.title,
              description: item.description,
              status: payload.status,
              dueDate: payload.dueDate || undefined,
              wordpressSiteId: payload.siteId,
            }));
            const [first, ...rest] = drafts;
            if (!first) return false;
            galleryRemainderRef.current = rest;
            setEditingTask(null);
            setTaskPrefill(first);
            setStudioToolPane("none");
            setTaskDialogOpen(true);
            return true;
          }}
        />
      );
    }
    if (studioToolPane === "import") {
      return (
        <TasksImportMeetingDialog
          open
          onOpenChange={(open) => {
            if (!open) setStudioToolPane("none");
          }}
          sites={siteOptions}
          members={members}
          existingOpenTaskTitles={tasks
            .filter((task) => task.status !== "done")
            .map((task) => task.title.trim())
            .filter(Boolean)}
          defaultAssigneeId={userId > 0 ? userId : null}
          onCreateTasks={async (payloads) => {
            for (const payload of payloads) {
              const ok = await handleCreateTask(payload);
              if (!ok) return false;
            }
            await refreshTasksWorkspace();
            return true;
          }}
        />
      );
    }
    if (viewMode === "board") {
      return (
        <TasksBoardView
          tasks={displayTasks}
          selectedTaskId={selectedTaskId}
          memberNames={memberNames}
          members={members}
          onSelectTask={setSelectedTaskId}
          onStatusChange={(id, status) => void handleStatusChange(id, status)}
        />
      );
    }
    if (viewMode === "calendar") {
      return (
        <TasksCalendarView
          tasks={displayTasks}
          selectedTaskId={selectedTaskId}
          onSelectTask={setSelectedTaskId}
        />
      );
    }
    if (viewMode === "files") {
      return (
        <TasksFilesView teamId={teamId} files={projectFiles} onSelectTask={setSelectedTaskId} />
      );
    }
    return <TaskDetailMainPane {...detailShared} />;
  })();

  const showDialogDetail = viewMode !== "list" && viewMode !== "summary" && studioToolPane === "none";

  const showTasksDock = viewMode !== "summary";

  return (
    <div
      className={cn(
        "flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden bg-black",
        OVERVIEW_TAB_TYPO_CLASS,
        CONTENT_OPTIMIZER_SQUARE_CONTROLS_CLASS,
      )}
    >
      <TasksContextHeader
        viewMode={viewMode}
        onViewModeChange={(next) => {
          setSelectedTaskId(null);
          setStudioToolPane("none");
          setViewMode(next);
        }}
        onAddSection={() => {
          setEditingSection(null);
          setSectionDialogOpen(true);
        }}
        showAddSection={
          navMode === "project" && viewMode === "list" && !sectionDialogOpen && !creatingSection
        }
        rightActions={viewMode === "summary" ? summaryToolbar : undefined}
      />
      <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden bg-black">
        {showTasksDock ? (
          <TasksListDock
            sections={sections}
            tasks={displayTasks}
            filterMode={filterMode}
            sortMode={sortMode}
            searchQuery={searchQuery}
            navMode={navMode}
            activeProjectId={activeProjectId}
            regularProjects={regularProjects}
            selectedTaskId={selectedTaskId}
            checkedTaskIds={checkedTaskIds}
            allVisibleChecked={allVisibleChecked}
            someVisibleChecked={someVisibleChecked}
            siteOptions={siteOptions}
            myTasksMode={navMode === "my"}
            automationMode={navMode === "my"}
            showExecuteAction={navMode === "my"}
            canExecuteTask={canExecuteTask}
            automationProjectForTask={automationProjectForTask}
            teamId={teamId}
            bulkDeleting={bulkDeleting}
            onSelectMyTasks={() => {
              setNavMode("my");
              setSelectedTaskId(null);
              setStudioToolPane("none");
              clearChecked();
            }}
            onSelectProject={(id) => {
              setNavMode("project");
              setActiveProjectId(id);
              setSelectedTaskId(null);
              setStudioToolPane("none");
              clearChecked();
            }}
            onNewProject={() => {
              setEditingProject(null);
              setProjectDialogOpen(true);
            }}
            onEditProject={(project) => {
              setEditingProject(project);
              setProjectDialogOpen(true);
            }}
            onDeleteProject={(projectId) => void handleDeleteProject(projectId)}
            onSearchChange={setSearchQuery}
            onFilterChange={setFilterMode}
            onSortChange={setSortMode}
            onAddSection={() => {
              setEditingSection(null);
              setSectionDialogOpen(true);
            }}
            onAddTaskClick={() => {
              setEditingTask(null);
              setTaskPrefill(null);
              galleryRemainderRef.current = [];
              setTaskDialogOpen(true);
            }}
            onOpenGalleryClick={() => {
              setSelectedTaskId(null);
              setStudioToolPane((curr) => (curr === "gallery" ? "none" : "gallery"));
            }}
            onOpenImportClick={() => {
              setSelectedTaskId(null);
              setStudioToolPane((curr) => (curr === "import" ? "none" : "import"));
            }}
            activeToolPane={studioToolPane}
            onBulkDelete={() => void handleBulkDeleteTasks([...checkedTaskIds])}
            onSelectTask={(taskId) => {
              setStudioToolPane("none");
              setSelectedTaskId(taskId);
            }}
            onToggleChecked={toggleCheckedTask}
            onToggleSelectAll={toggleSelectAllVisible}
            onAddTask={(sectionId, title) => void handleInlineAddTask(sectionId, title)}
            onEditSection={(sectionId) => {
              const section = sections.find((s) => s.id === sectionId) ?? null;
              setEditingSection(section);
              setSectionDialogOpen(true);
            }}
            onDeleteSection={(sectionId) => void handleDeleteSection(sectionId)}
            onEditTask={(taskId) => {
              const task = tasks.find((t) => t.id === taskId) ?? null;
              setEditingTask(task);
              setTaskDialogOpen(true);
            }}
            onExecuteTask={() => handleAfterAutomationExecute()}
          />
        ) : null}
        <div className="min-h-0 min-w-0 flex-1 overflow-hidden bg-black">{mainView}</div>
      </div>
      {showDialogDetail ? (
        <TaskDetailPane
          open={selectedTask != null}
          onClose={() => setSelectedTaskId(null)}
          {...detailShared}
        />
      ) : null}
      <NewProjectDialog
        open={projectDialogOpen}
        onOpenChange={(open) => {
          setProjectDialogOpen(open);
          if (!open) setEditingProject(null);
        }}
        teamId={teamId}
        templates={taskTemplates}
        sites={siteOptions}
        members={members}
        tags={taskTags}
        defaultSiteId={activeWordPressSiteId}
        editProject={editingProject}
        editProjectTasks={
          editingProject
            ? (projectBundles[editingProject.id]?.tasks ??
              (activeProjectId === editingProject.id ? tasks : []))
            : []
        }
        onTemplatesChange={setTaskTemplates}
        onCreate={handleCreateProject}
        onUpdate={handleUpdateProject}
      />
      <NewTaskDialog
        open={taskDialogOpen}
        onOpenChange={(open) => {
          setTaskDialogOpen(open);
          if (!open) {
            setEditingTask(null);
            if (!reopenGalleryTaskRef.current) {
              setTaskPrefill(null);
              galleryRemainderRef.current = [];
            }
          }
        }}
        projects={taskDialogProjects}
        defaultProjectId={inProjectBundle ? activeProjectId : null}
        automationContext={taskDialogAutomationContext}
        editTask={editingTask}
        members={members}
        sites={siteOptions}
        defaultSiteId={activeWordPressSiteId}
        defaultAssigneeId={userId > 0 ? userId : null}
        prefill={taskPrefill}
        onCreate={async (payload) => {
          const ok = await handleCreateTask(payload);
          if (!ok) return false;
          const next = galleryRemainderRef.current.shift();
          if (next) {
            reopenGalleryTaskRef.current = true;
            setTaskPrefill(next);
            window.setTimeout(() => {
              setTaskDialogOpen(true);
              reopenGalleryTaskRef.current = false;
            }, 0);
          } else {
            setTaskPrefill(null);
          }
          return true;
        }}
        onUpdate={handleUpdateTask}
      />
      <AddSectionDialog
        open={sectionDialogOpen}
        onOpenChange={(open) => {
          setSectionDialogOpen(open);
          if (!open) setEditingSection(null);
        }}
        editSection={editingSection}
        onCreate={handleCreateSection}
        onUpdate={handleUpdateSection}
      />
    </div>
  );
}
