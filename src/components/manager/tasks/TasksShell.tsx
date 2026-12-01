import React from "react";
import { taskCanExecuteWithAgent, isClientAgnosticExecutionKind } from "@/lib/agent-runs-types";
import { resolveTaskExecuteSiteId } from "@/lib/agent-runs-types";
import { resolveEffectiveExecutionKind } from "@/lib/task-automation-ui";
import { TasksNavSidebar } from "@/components/manager/tasks/TasksNavSidebar";
import { TasksContextHeader } from "@/components/manager/tasks/TasksContextHeader";
import { TasksListStudio } from "@/components/manager/tasks/TasksListStudio";
import { TasksBoardView } from "@/components/manager/tasks/TasksBoardView";
import { TasksCalendarView } from "@/components/manager/tasks/TasksCalendarView";
import { TasksFilesView } from "@/components/manager/tasks/TasksFilesView";
import { TaskSummaryEmailStudio } from "@/components/manager/tasks/summary/TaskSummaryEmailStudio";
import { TaskDetailPane } from "@/components/manager/tasks/TaskDetailPane";
import { NewProjectDialog } from "@/components/manager/tasks/NewProjectDialog";
import { NewTaskDialog } from "@/components/manager/tasks/NewTaskDialog";
import { AddSectionDialog } from "@/components/manager/tasks/AddSectionDialog";
import { taskHasPulseAssignee } from "@/lib/tasks-filter";
import type { TaskStatus } from "@/lib/tasks-types";
import type { TasksShellProps } from "@/components/manager/tasks/tasks-shell-types";
import { useTasksShellViewModel } from "@/components/manager/tasks/use-tasks-shell-view-model";
import { useTasksShellTaskHandlers } from "@/components/manager/tasks/use-tasks-shell-task-handlers";
import { useTasksShellProjectHandlers } from "@/components/manager/tasks/use-tasks-shell-project-handlers";
import { useTasksShellDetailHandlers } from "@/components/manager/tasks/use-tasks-shell-detail-handlers";

export function TasksShell(_props: TasksShellProps = {}): React.ReactElement {
  const {
    activeTeam,
    members,
    taskProjects,
    taskTags,
    taskTemplates,
    completedToday,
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
    contextTitle,
    selectedTask,
    selectedTaskProject,
    selectedTaskAutomationContext,
    selectedTaskForExecute,
    automationProjectForTask,
    canExecuteTask,
    displayTasks,
  } = useTasksShellViewModel();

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
    activeBundleIsAutomation,
    setTaskProjects,
    setNavMode,
    setActiveProjectId,
    setSelectedTaskId,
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
      return <TaskSummaryEmailStudio />;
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
    return (
      <TasksListStudio
        dock={{
          sections,
          tasks: displayTasks,
          filterMode,
          selectedTaskId,
          checkedTaskIds,
          allVisibleChecked,
          someVisibleChecked,
          members,
          siteOptions,
          myTasksMode: navMode === "my",
          automationMode: navMode === "my",
          showExecuteAction: navMode === "my",
          canExecuteTask,
          automationProjectForTask,
          teamId,
          onSelectTask: setSelectedTaskId,
          onToggleChecked: toggleCheckedTask,
          onToggleSelectAll: toggleSelectAllVisible,
          onStatusChange: (id, status) => void handleStatusChange(id, status),
          onAddTask: (sectionId, title) => void handleInlineAddTask(sectionId, title),
          onEditSection: (sectionId) => {
            const section = sections.find((s) => s.id === sectionId) ?? null;
            setEditingSection(section);
            setSectionDialogOpen(true);
          },
          onDeleteSection: (sectionId) => void handleDeleteSection(sectionId),
          onEditTask: (taskId) => {
            const task = tasks.find((t) => t.id === taskId) ?? null;
            setEditingTask(task);
            setTaskDialogOpen(true);
          },
          onExecuteTask: () => handleAfterAutomationExecute(),
        }}
        detail={detailShared}
      />
    );
  })();

  const showDialogDetail = viewMode !== "list" && viewMode !== "summary";

  return (
    <div className="flex h-full min-h-0 w-full flex-1 overflow-hidden bg-black">
      <TasksNavSidebar
        navMode={navMode}
        activeProjectId={activeProjectId}
        regularProjects={regularProjects}
        onSelectMyTasks={() => {
          setNavMode("my");
          setSelectedTaskId(null);
          clearChecked();
        }}
        onSelectProject={(id) => {
          setNavMode("project");
          setActiveProjectId(id);
          setSelectedTaskId(null);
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
      />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <TasksContextHeader
          contextTitle={contextTitle}
          viewMode={viewMode}
          completedToday={completedToday}
          onViewModeChange={setViewMode}
          searchQuery={searchQuery}
          filterMode={filterMode}
          sortMode={sortMode}
          addTaskDisabled={regularProjects.length === 0}
          onSearchChange={setSearchQuery}
          onFilterChange={setFilterMode}
          onSortChange={setSortMode}
          onAddTask={() => {
            setEditingTask(null);
            setTaskDialogOpen(true);
          }}
          onAddSection={() => {
            setEditingSection(null);
            setSectionDialogOpen(true);
          }}
          showAddSection={navMode === "project" && viewMode === "list" && !sectionDialogOpen && !creatingSection}
          checkedCount={checkedTaskIds.size}
          bulkDeleting={bulkDeleting}
          onBulkDelete={() => void handleBulkDeleteTasks([...checkedTaskIds])}
        />
        <div className="min-h-0 flex-1 overflow-hidden">{mainView}</div>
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
          if (!open) setEditingTask(null);
        }}
        projects={taskDialogProjects}
        defaultProjectId={inProjectBundle ? activeProjectId : null}
        automationContext={taskDialogAutomationContext}
        editTask={editingTask}
        members={members}
        tags={taskTags}
        sites={siteOptions}
        onCreate={handleCreateTask}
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
