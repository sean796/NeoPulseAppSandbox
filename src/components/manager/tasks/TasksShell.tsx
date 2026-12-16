import React from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { FolderPlus, Settings } from "lucide-react";
import { TaskDockAdapter } from "@/components/manager/tasks/task-dock-adapter";
import { TaskBatchComposer } from "@/components/manager/tasks/TaskBatchComposer";
import { TasksBoardView } from "@/components/manager/tasks/TasksBoardView";
import { TasksCalendarView } from "@/components/manager/tasks/TasksCalendarView";
import { TasksFilesView } from "@/components/manager/tasks/TasksFilesView";
import { TasksArchiveView } from "@/components/manager/tasks/TasksArchiveView";
import { TaskSummaryEmailStudio } from "@/components/manager/tasks/summary/TaskSummaryEmailStudio";
import { NewProjectDialog } from "@/components/manager/tasks/NewProjectDialog";
import {
  TasksGalleryDialog,
  type TasksGallerySubmitPayload,
} from "@/components/manager/tasks/TasksGalleryDialog";
import { TasksImportMeetingDialog } from "@/components/manager/tasks/TasksImportMeetingDialog";
import { AddSectionDialog } from "@/components/manager/tasks/AddSectionDialog";
import type { TasksViewMode } from "@/lib/tasks-types";
import type { TasksShellProps } from "@/components/manager/tasks/tasks-shell-types";
import { useTasksShellViewModel } from "@/components/manager/tasks/use-tasks-shell-view-model";
import { useTasksShellTaskHandlers } from "@/components/manager/tasks/use-tasks-shell-task-handlers";
import { useTasksShellProjectHandlers } from "@/components/manager/tasks/use-tasks-shell-project-handlers";
import { useTasksShellDetailHandlers } from "@/components/manager/tasks/use-tasks-shell-detail-handlers";
import { useTasksShellArchiveHandlers } from "@/components/manager/tasks/use-tasks-shell-archive-handlers";
import { StudioSplitShell } from "@/components/overview/studio/StudioSplitShell";
import { AgentWidgetCanvas } from "@/components/design-surface/AgentWidgetCanvas";
import {
  PROPERTY_CANDY_ICON_ADD,
  PROPERTY_CANDY_ICON_SETTINGS,
  PROPERTY_CANDY_TAB_ARCHIVE,
  PROPERTY_CANDY_TAB_BOARD,
  PROPERTY_CANDY_TAB_CALENDAR,
  PROPERTY_CANDY_TAB_FILES,
  PROPERTY_CANDY_TAB_IDLE,
  PROPERTY_CANDY_TAB_SUMMARY,
  PROPERTY_CANDY_TAB_TASKS,
} from "@/components/integrations/wordpress/property-candy-icon-btn";
import { cn } from "@/lib/utils";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/ui";

const VIEW_MODES: { id: TasksViewMode; label: string }[] = [
  { id: "list", label: "Tasks" },
  { id: "board", label: "Board" },
  { id: "calendar", label: "Calendar" },
  { id: "files", label: "Files" },
  { id: "summary", label: "Summary" },
  { id: "archive", label: "Archive" },
];

const VIEW_MODE_CANDY_ACTIVE: Record<TasksViewMode, string> = {
  list: PROPERTY_CANDY_TAB_TASKS,
  board: PROPERTY_CANDY_TAB_BOARD,
  calendar: PROPERTY_CANDY_TAB_CALENDAR,
  files: PROPERTY_CANDY_TAB_FILES,
  summary: PROPERTY_CANDY_TAB_SUMMARY,
  archive: PROPERTY_CANDY_TAB_ARCHIVE,
};

export function TasksShell(_props: TasksShellProps = {}): React.ReactElement {
  const [studioToolPane, setStudioToolPane] = React.useState<"none" | "gallery" | "import">("none");
  const [summarySettingsOpen, setSummarySettingsOpen] = React.useState(false);
  const didRefreshOnMountRef = React.useRef(false);
  const location = useLocation();
  const navigate = useNavigate();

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
    saveError,
    setSaveError,
    uploading,
    setUploading,
    bulkDeleting,
    setBulkDeleting,
    bulkArchiving,
    setBulkArchiving,
    projectDialogOpen,
    setProjectDialogOpen,
    sectionDialogOpen,
    setSectionDialogOpen,
    creatingSection,
    setCreatingSection,
    editingProject,
    setEditingProject,
    editingSection,
    setEditingSection,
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
    activeProject,
    selectedTask,
    selectedTaskProject,
    selectedTaskAutomationContext,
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

  React.useEffect(() => {
    const state = location.state as { openTaskId?: number; openProjectId?: number } | null;
    if (!state?.openTaskId) return;
    if (state.openProjectId) {
      setNavMode("project");
      setActiveProjectId(state.openProjectId);
    }
    setStudioToolPane("none");
    setSelectedTaskId(state.openTaskId);
    navigate(location.pathname, { replace: true, state: null });
  }, [location.pathname, location.state, navigate, setActiveProjectId, setNavMode, setSelectedTaskId]);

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
    setSaveError,
  });

  const {
    handleCreateProject,
    handleUpdateProject,
    handleDeleteProject,
    handleCreateTask,
    handleCreateCombinedTask,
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
    setSelectedSubtasks,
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
    handleSaveCombinedSubtasks,
    handleUpdateTask,
    handleDuplicateTask,
    handleDeleteAutomationOrTask,
    handleBulkDeleteTasks,
  } = useTasksShellDetailHandlers({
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
  });

  const {
    handleArchiveTask,
    handleBulkArchive,
    handleArchiveCompleted,
    handleRestoreArchive,
  } = useTasksShellArchiveHandlers({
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
  });

  const previousViewModeRef = React.useRef(viewMode);
  React.useEffect(() => {
    const previous = previousViewModeRef.current;
    previousViewModeRef.current = viewMode;
    if (previous === "summary" && viewMode !== "summary") {
      void refreshTasksWorkspace();
    }
  }, [refreshTasksWorkspace, viewMode]);

  React.useEffect(() => {
    if (selectedTaskId == null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable ||
          target.closest("[role='dialog']") ||
          target.closest("[data-radix-popper-content-wrapper]"))
      ) {
        return;
      }
      setSelectedTaskId(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedTaskId, setSelectedTaskId]);

  if (!teamId || !activeTeam) {
    return (
      <div className="flex h-full items-center justify-center bg-black px-6">
        <p className="text-base text-muted-foreground">Select a team to view tasks.</p>
      </div>
    );
  }

  const taskStudioComposer = (
    <TaskBatchComposer
      sites={siteOptions}
      members={members}
      mentionMembers={humanMembers}
      memberNames={memberNames}
      defaultAssigneeId={userId > 0 ? userId : null}
      selectedTask={selectedTask}
      selectedNotes={selectedNotes}
      selectedFiles={selectedFiles}
      selectedSubtasks={selectedSubtasks}
      saving={saving}
      uploading={uploading}
      saveError={saveError}
      onCreateCombinedTask={handleCreateCombinedTask}
      onUpdateTask={queueTaskPatch}
      onAddNote={(body, ids) => void handleAddNote(body, ids)}
      onUploadFile={(file) => void handleUploadFile(file)}
      onSaveCombinedSubtasks={handleSaveCombinedSubtasks}
      onClearSelection={() => setSelectedTaskId(null)}
    />
  );

  const showDetailOutsideList =
    viewMode !== "list" && viewMode !== "summary" && viewMode !== "archive" && studioToolPane === "none" && selectedTask != null;

  const scopePathLabel =
    navMode === "project" && activeProject
      ? `/${activeProject.title.trim().replace(/\s+/g, "-").toLowerCase() || "project"}`
      : "/tasks";

  const mainView = (() => {
    if (viewMode === "summary") {
      return (
        <TaskSummaryEmailStudio
          tasks={tasks}
          checkedTaskIds={checkedTaskIds}
          settingsOpen={summarySettingsOpen}
          onCloseSettings={() => setSummarySettingsOpen(false)}
        />
      );
    }
    if (studioToolPane === "gallery") {
      return (
        <TasksGalleryDialog
          open
          onOpenChange={(open) => {
            if (!open) setStudioToolPane("none");
          }}
          sites={siteOptions}
          defaultSiteId={null}
          onSubmit={async (payload: TasksGallerySubmitPayload) => {
            if (payload.items.length === 0) return false;
            setStudioToolPane("none");
            let firstId = 0;
            try {
              const gallerySiteId = payload.siteId.trim();
              for (const item of payload.items) {
                const id = await handleCreateTask({
                  keyword: item.keyword,
                  title: item.title,
                  description: item.description,
                  status: payload.status,
                  dueDate: payload.dueDate || undefined,
                  wordpressSiteId: gallerySiteId || null,
                  wordpressSiteIds: gallerySiteId ? [gallerySiteId] : [],
                  assigneeIds: userId > 0 ? [userId] : [],
                });
                if (!firstId) firstId = id;
              }
              if (firstId > 0) setSelectedTaskId(firstId);
              return true;
            } catch (err) {
              setSaveError(err instanceof Error ? err.message : "Could not create gallery task");
              return false;
            }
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
              const id = await handleCreateTask(payload);
              if (!id) return false;
            }
            await refreshTasksWorkspace();
            return true;
          }}
        />
      );
    }
    if (showDetailOutsideList) {
      return taskStudioComposer;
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
    if (viewMode === "archive") {
      return (
        <TasksArchiveView
          teamId={teamId}
          siteOptions={siteOptions}
          onRestore={handleRestoreArchive}
        />
      );
    }
    return taskStudioComposer;
  })();

  const showAddSection =
    navMode === "project" && viewMode === "list" && !sectionDialogOpen && !creatingSection;

  const tasksListDock = (
    <TaskDockAdapter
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
      bulkDeleting={bulkDeleting}
      bulkArchiving={bulkArchiving}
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
        setStudioToolPane("none");
        setSelectedTaskId(null);
        void handleCreateTask({
          title: "Untitled",
          keyword: "untitled",
          status: "todo",
          assigneeIds: userId > 0 ? [userId] : [],
          wordpressSiteId: null,
          wordpressSiteIds: [],
        }).catch((err: unknown) => {
          setSaveError(err instanceof Error ? err.message : "Could not create task");
        });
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
      onBulkArchive={() => void handleBulkArchive([...checkedTaskIds])}
      onArchiveCompleted={() => void handleArchiveCompleted()}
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
      onToggleDone={(taskId) => {
        const target = tasks.find((t) => t.id === taskId);
        if (!target) return;
        void handleStatusChange(taskId, target.status === "done" ? "todo" : "done");
      }}
      onDuplicateTask={(taskId) => void handleDuplicateTask(taskId)}
      onDeleteTask={(taskId) => void handleDeleteAutomationOrTask(taskId)}
      onArchiveTask={(taskId) => void handleArchiveTask(taskId)}
      onEmptyAreaClick={() => setSelectedTaskId(null)}
    />
  );

  return (
    <>
      <StudioSplitShell
        surfaceId="tasks.workspace"
        dockNode={tasksListDock}
        main={
          <AgentWidgetCanvas
            surfaceId="tasks.workspace"
            className="flex min-h-0 flex-1 flex-col overflow-hidden"
            widgets={{
              "tasks.workspace.main": () => (
          <>
            <header className="flex h-10 min-h-10 w-full min-w-0 shrink-0 items-center justify-between border-b border-white/10 bg-ui-field/95 px-3">
              <nav className="flex min-w-0 items-center gap-1" aria-label="Tasks views">
                {VIEW_MODES.map((v) => {
                  const active = viewMode === v.id;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => {
                        setSelectedTaskId(null);
                        setStudioToolPane("none");
                        if (v.id !== "summary") setSummarySettingsOpen(false);
                        setViewMode(v.id);
                      }}
                      aria-pressed={active}
                      className={active ? VIEW_MODE_CANDY_ACTIVE[v.id] : PROPERTY_CANDY_TAB_IDLE}
                    >
                      {v.label}
                    </button>
                  );
                })}
              </nav>
              <div className="flex shrink-0 items-center gap-1.5">
                {showAddSection ? (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingSection(null);
                          setSectionDialogOpen(true);
                        }}
                        aria-label="Add section"
                        className={PROPERTY_CANDY_ICON_ADD}
                      >
                        <FolderPlus className="h-4 w-4 shrink-0" aria-hidden />
                      </button>
                    </TooltipTrigger>
                    <TooltipContent>Add section</TooltipContent>
                  </Tooltip>
                ) : viewMode === "summary" ? (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        aria-label="Email settings"
                        aria-pressed={summarySettingsOpen}
                        onClick={() => setSummarySettingsOpen((prev) => !prev)}
                        className={cn(
                          PROPERTY_CANDY_ICON_SETTINGS,
                          summarySettingsOpen && "bg-[#f5ff00]/35",
                        )}
                      >
                        <Settings className="h-4 w-4 shrink-0" aria-hidden />
                      </button>
                    </TooltipTrigger>
                    <TooltipContent>Email settings</TooltipContent>
                  </Tooltip>
                ) : (
                  <div className="h-8 w-8 shrink-0" aria-hidden />
                )}
              </div>
            </header>
            {mainView}
          </>
              ),
            }}
          />
        }
      />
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
        defaultSiteId={null}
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
    </>
  );
}
