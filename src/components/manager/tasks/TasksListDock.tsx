import React, { useMemo, useState } from "react";
import { ChevronDown, Import, LayoutGrid, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatDueDateTimeShort } from "@/lib/tasks-filter";
import type {
  TaskProject,
  TaskSection,
  TeamTask,
  TasksFilterMode,
  TasksNavMode,
  TasksSortMode,
} from "@/lib/tasks-types";
import { TASK_RECURRENCE_LABELS } from "@/lib/tasks-types";
import { DASHBOARD_LIST_CHECKBOX_CLASS } from "@/components/shared/workspace-checkbox-styles";
import { AutomationTaskExecuteButton } from "@/components/manager/tasks/AutomationTaskExecuteButton";
import {
  LEFT_DOCK_DEFAULT_WIDTH,
  TASKS_LEFT_DOCK_WIDTH_KEY,
  useOverviewSitemapLeftDockWidth,
} from "@/components/overview/studio/use-overview-sitemap-left-dock-width";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
  Checkbox,
  Field,
} from "@/ui";
import { UI_BTN_PRESSED, UI_BTN_QUIET } from "@/ui/tokens";

export type TasksListDockProps = {
  sections: TaskSection[];
  tasks: TeamTask[];
  filterMode: TasksFilterMode;
  sortMode: TasksSortMode;
  searchQuery: string;
  navMode: TasksNavMode;
  activeProjectId: number | null;
  regularProjects: TaskProject[];
  selectedTaskId: number | null;
  checkedTaskIds: Set<number>;
  allVisibleChecked: boolean;
  someVisibleChecked: boolean;
  siteOptions?: Array<{ id: string; name: string }>;
  myTasksMode: boolean;
  automationMode?: boolean;
  showExecuteAction?: boolean;
  canExecuteTask?: (task: TeamTask) => boolean;
  automationProjectForTask?: (task: TeamTask) => TaskProject | null;
  teamId?: number | null;
  bulkDeleting?: boolean;
  onSelectMyTasks: () => void;
  onSelectProject: (projectId: number) => void;
  onNewProject: () => void;
  onEditProject: (project: TaskProject) => void;
  onDeleteProject: (projectId: number) => void;
  onSearchChange: (q: string) => void;
  onFilterChange: (mode: TasksFilterMode) => void;
  onSortChange: (mode: TasksSortMode) => void;
  onAddSection?: () => void;
  onAddTaskClick?: () => void;
  onOpenGalleryClick?: () => void;
  onOpenImportClick?: () => void;
  activeToolPane?: "none" | "gallery" | "import";
  onBulkDelete?: () => void;
  onSelectTask: (taskId: number) => void;
  onToggleChecked: (taskId: number) => void;
  onToggleSelectAll: () => void;
  onAddTask: (sectionId: number, title: string) => void;
  onEditSection?: (sectionId: number) => void;
  onDeleteSection?: (sectionId: number) => void;
  onEditTask: (taskId: number) => void;
  onExecuteTask?: (taskId: number) => void;
};

type QuietMenuId = "filter" | "sort" | "scope" | "project" | null;

function sortMyTasks(list: TeamTask[]): TeamTask[] {
  return [...list].sort((a, b) => {
    const aDone = a.status === "done" ? 1 : 0;
    const bDone = b.status === "done" ? 1 : 0;
    if (aDone !== bDone) return aDone - bDone;
    const ad = a.dueDate || "9999-12-31";
    const bd = b.dueDate || "9999-12-31";
    if (ad !== bd) return ad.localeCompare(bd);
    return a.title.localeCompare(b.title);
  });
}

function QuietMenu({
  label,
  open,
  onToggle,
  children,
}: {
  label: string;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <div className="relative inline-flex shrink-0">
      <Button
        variant="quiet"
        type="button"
        onClick={onToggle}
        aria-haspopup="menu"
        aria-expanded={open}
      >
        {label}
        <ChevronDown className="ml-1 h-3.5 w-3.5 text-zinc-400" aria-hidden />
      </Button>
      {open ? (
        <div
          className="absolute left-0 top-full z-50 mt-1.5 min-w-[11rem] overflow-hidden rounded-none border-0 bg-[hsl(0,0%,8%)] p-0 shadow-lg"
          role="menu"
          aria-label={label}
          onClick={(e) => e.stopPropagation()}
        >
          <ul className="flex flex-col py-1">{children}</ul>
        </div>
      ) : null}
    </div>
  );
}

function QuietMenuItem({
  label,
  active = false,
  onSelect,
}: {
  label: string;
  active?: boolean;
  onSelect: () => void;
}): React.ReactElement {
  return (
    <li role="none">
      <button
        type="button"
        role="menuitem"
        aria-pressed={active}
        className={cn(
          UI_BTN_QUIET,
          "h-auto w-full justify-start rounded-none px-2.5 py-1.5 text-left",
          active && UI_BTN_PRESSED,
        )}
        onClick={onSelect}
      >
        {label}
      </button>
    </li>
  );
}

function DockTaskRow({
  task,
  selected,
  checked,
  siteOptions = [],
  showExecuteAction,
  canExecuteTask,
  automationProjectForTask,
  teamId,
  onSelect,
  onToggleChecked,
  onEdit,
  onExecute,
}: {
  task: TeamTask;
  selected: boolean;
  checked: boolean;
  siteOptions?: Array<{ id: string; name: string }>;
  showExecuteAction?: boolean;
  canExecuteTask?: (task: TeamTask) => boolean;
  automationProjectForTask?: (task: TeamTask) => TaskProject | null;
  teamId?: number | null;
  onSelect: () => void;
  onToggleChecked: () => void;
  onEdit: () => void;
  onExecute?: () => void;
}): React.ReactElement {
  const done = task.status === "done";
  const showPlay = (showExecuteAction || (canExecuteTask?.(task) ?? false)) && Boolean(onExecute);
  const automationProject = automationProjectForTask?.(task) ?? null;
  const clientName = task.wordpressSiteId
    ? siteOptions.find((s) => s.id === task.wordpressSiteId)?.name
    : "";
  const recurrence =
    task.scheduleMode === "trigger"
      ? ""
      : task.recurrenceRule && task.recurrenceRule !== "none"
        ? TASK_RECURRENCE_LABELS[task.recurrenceRule]
        : "";
  const dueLabel = task.dueDate
    ? formatDueDateTimeShort(task.dueDate, task.dueTime)
    : task.scheduleMode === "trigger" && task.triggerMeta?.lastEvaluatedAt
      ? task.triggerMeta.lastEvaluatedAt.slice(0, 10)
      : "";
  const subtitle = [clientName, dueLabel, recurrence].filter(Boolean).join(" · ") || "No due date";

  return (
    <li
      className={cn(
        "group flex min-w-0 items-stretch gap-2.5 overflow-hidden border-b border-white/15 px-3.5 py-1.5 transition-colors",
        selected
          ? "border-l-2 border-primary bg-ui-field"
          : "border-l-2 border-transparent bg-black hover:bg-ui-field/40",
      )}
    >
      <div className="flex shrink-0 items-center">
        <Checkbox
          checked={checked}
          onCheckedChange={() => onToggleChecked()}
          onClick={(e) => e.stopPropagation()}
          aria-label={`Select ${task.title}`}
          className={DASHBOARD_LIST_CHECKBOX_CLASS}
        />
      </div>
      <button
        type="button"
        onClick={onSelect}
        aria-pressed={selected}
        className="flex min-w-0 flex-1 flex-col items-start gap-1 bg-transparent px-0 py-0.5 text-left shadow-none"
      >
        <span
          className={cn(
            "w-full min-w-0 break-words text-base font-medium leading-snug",
            done
              ? "text-muted-foreground line-through"
              : selected
                ? "text-primary"
                : "text-white group-hover:text-primary/90",
          )}
        >
          {task.title}
        </span>
        <span className="w-full min-w-0 truncate text-base tabular-nums text-muted-foreground">
          {subtitle}
        </span>
      </button>
      <div
        className={cn(
          "flex shrink-0 items-center gap-1 transition-opacity",
          selected ? "opacity-100" : "opacity-0 group-hover:opacity-100",
        )}
      >
        {showPlay ? (
          <AutomationTaskExecuteButton
            teamId={teamId}
            taskId={task.id}
            task={task}
            project={automationProject}
            variant="icon"
            onExecuted={onExecute}
          />
        ) : null}
        <Button
          size="icon"
          icon={Pencil}
          variant="quiet"
          aria-label={`Edit ${task.title}`}
          onClick={(e) => {
            e.stopPropagation();
            onEdit();
          }}
        />
      </div>
    </li>
  );
}

export function TasksListDock({
  sections,
  tasks,
  filterMode,
  sortMode,
  searchQuery,
  navMode,
  activeProjectId,
  regularProjects,
  selectedTaskId,
  checkedTaskIds,
  allVisibleChecked,
  someVisibleChecked,
  siteOptions = [],
  myTasksMode,
  automationMode = false,
  showExecuteAction = false,
  canExecuteTask,
  automationProjectForTask,
  teamId = null,
  bulkDeleting = false,
  onSelectMyTasks,
  onSelectProject,
  onNewProject,
  onEditProject,
  onDeleteProject,
  onSearchChange,
  onFilterChange,
  onSortChange,
  onAddSection,
  onAddTaskClick,
  onOpenGalleryClick,
  onOpenImportClick,
  activeToolPane = "none",
  onBulkDelete,
  onSelectTask,
  onToggleChecked,
  onToggleSelectAll,
  onAddTask,
  onEditSection,
  onDeleteSection,
  onEditTask,
  onExecuteTask,
}: TasksListDockProps): React.ReactElement {
  const [draftBySection, setDraftBySection] = useState<Record<number, string>>({});
  const [openMenu, setOpenMenu] = useState<QuietMenuId>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const {
    dockWidth,
    isResizing,
    finishResize,
    onResizePointerDown,
    onResizePointerMove,
    onResizePointerUp,
  } = useOverviewSitemapLeftDockWidth(TASKS_LEFT_DOCK_WIDTH_KEY);

  const myTasksSorted = useMemo(
    () => (myTasksMode ? sortMyTasks(tasks) : tasks),
    [myTasksMode, tasks],
  );
  const selectedCount = useMemo(() => {
    let count = 0;
    for (const task of tasks) {
      if (checkedTaskIds.has(task.id)) count += 1;
    }
    return count;
  }, [checkedTaskIds, tasks]);
  const activeProject =
    navMode === "project" && activeProjectId != null
      ? regularProjects.find((p) => p.id === activeProjectId) ?? null
      : null;
  const scopeTitle =
    navMode === "project" && activeProject ? activeProject.title : "My Tasks";

  React.useEffect(() => {
    if (!openMenu) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      const root = document.querySelector("[data-tasks-quiet-menus]");
      if (root && !root.contains(target)) setOpenMenu(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenMenu(null);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [openMenu]);

  const renderRow = (task: TeamTask) => (
    <DockTaskRow
      key={task.id}
      task={task}
      selected={task.id === selectedTaskId}
      checked={checkedTaskIds.has(task.id)}
      siteOptions={siteOptions}
      showExecuteAction={showExecuteAction}
      canExecuteTask={canExecuteTask}
      automationProjectForTask={automationProjectForTask}
      teamId={teamId}
      onSelect={() => onSelectTask(task.id)}
      onToggleChecked={() => onToggleChecked(task.id)}
      onEdit={() => onEditTask(task.id)}
      onExecute={onExecuteTask ? () => onExecuteTask(task.id) : undefined}
    />
  );

  const sectionList =
    sections.length > 0
      ? sections
      : [{ id: 0, teamId: 0, projectId: 0, sortOrder: 0, createdAt: "", payload: {}, keyword: "default", title: "Tasks" }];

  const doneTasks = tasks.filter((t) => t.status === "done");
  const showActiveSections = filterMode !== "completed";
  const showDoneSection = filterMode === "all" || filterMode === "completed";

  return (
    <aside
      aria-label="Tasks navigator"
      style={{ width: `${dockWidth}px` }}
      className="relative flex h-full min-h-0 shrink-0 flex-col border-r border-white/10 bg-black font-sans text-base text-white"
    >
      {/* Row 1: Scope title + Gallery + Add task */}
      <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-white/10 bg-black px-3">
        <h2 className="min-w-0 flex-1 truncate text-base font-semibold text-white">{scopeTitle}</h2>
        <div className="flex shrink-0 items-center gap-1">
          <Button
            variant="tool"
            size="icon"
            icon={LayoutGrid}
            aria-label="Tasks gallery"
            aria-pressed={activeToolPane === "gallery"}
            className={activeToolPane === "gallery" ? "text-primary" : undefined}
            onClick={() => onOpenGalleryClick?.()}
          />
          <Button
            variant="tool"
            size="icon"
            icon={Import}
            aria-label="Import meeting notes"
            aria-pressed={activeToolPane === "import"}
            className={activeToolPane === "import" ? "text-primary" : undefined}
            onClick={() => onOpenImportClick?.()}
          />
          <Button
            variant="tool"
            size="icon"
            icon={Plus}
            aria-label="Add task"
            onClick={() => onAddTaskClick?.()}
          />
        </div>
      </div>

      {/* Row 2: Full-width Search */}
      <div className="shrink-0 border-b border-white/10 bg-black px-2.5 py-2">
        <div className="relative flex w-full items-center">
          <Search
            className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-zinc-400"
            aria-hidden
          />
          <Field
            size="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={`Search ${tasks.length} tasks…`}
            aria-label="Search tasks"
          />
        </div>
      </div>

      {/* Row 3: Quiet menus */}
      <div
        data-tasks-quiet-menus
        className="flex h-10 shrink-0 items-center gap-1.5 border-b border-white/10 bg-zinc-950/80 px-2.5"
      >
        <QuietMenu
          label="Filter"
          open={openMenu === "filter"}
          onToggle={() => setOpenMenu((prev) => (prev === "filter" ? null : "filter"))}
        >
          <QuietMenuItem
            label="Incomplete tasks"
            active={filterMode === "incomplete"}
            onSelect={() => {
              onFilterChange("incomplete");
              setOpenMenu(null);
            }}
          />
          <QuietMenuItem
            label="All tasks"
            active={filterMode === "all"}
            onSelect={() => {
              onFilterChange("all");
              setOpenMenu(null);
            }}
          />
          <QuietMenuItem
            label="Completed"
            active={filterMode === "completed"}
            onSelect={() => {
              onFilterChange("completed");
              setOpenMenu(null);
            }}
          />
        </QuietMenu>
        <QuietMenu
          label="Sort"
          open={openMenu === "sort"}
          onToggle={() => setOpenMenu((prev) => (prev === "sort" ? null : "sort"))}
        >
          <QuietMenuItem
            label="Due date"
            active={sortMode === "dueDate"}
            onSelect={() => {
              onSortChange("dueDate");
              setOpenMenu(null);
            }}
          />
          <QuietMenuItem
            label="Created"
            active={sortMode === "created"}
            onSelect={() => {
              onSortChange("created");
              setOpenMenu(null);
            }}
          />
          <QuietMenuItem
            label="Title"
            active={sortMode === "title"}
            onSelect={() => {
              onSortChange("title");
              setOpenMenu(null);
            }}
          />
        </QuietMenu>
        <QuietMenu
          label="Scope"
          open={openMenu === "scope"}
          onToggle={() => setOpenMenu((prev) => (prev === "scope" ? null : "scope"))}
        >
          <QuietMenuItem
            label="My Tasks"
            active={navMode === "my"}
            onSelect={() => {
              onSelectMyTasks();
              setOpenMenu(null);
            }}
          />
          {regularProjects.map((project) => (
            <QuietMenuItem
              key={project.id}
              label={project.title}
              active={navMode === "project" && activeProjectId === project.id}
              onSelect={() => {
                onSelectProject(project.id);
                setOpenMenu(null);
              }}
            />
          ))}
          <QuietMenuItem
            label="New project"
            onSelect={() => {
              onNewProject();
              setOpenMenu(null);
            }}
          />
        </QuietMenu>
        {navMode === "project" && activeProject ? (
          <QuietMenu
            label="Project"
            open={openMenu === "project"}
            onToggle={() => setOpenMenu((prev) => (prev === "project" ? null : "project"))}
          >
            {onAddSection ? (
              <QuietMenuItem
                label="Add section"
                onSelect={() => {
                  onAddSection();
                  setOpenMenu(null);
                }}
              />
            ) : null}
            <QuietMenuItem
              label="Edit project"
              onSelect={() => {
                onEditProject(activeProject);
                setOpenMenu(null);
              }}
            />
            <QuietMenuItem
              label="Delete project"
              onSelect={() => {
                setOpenMenu(null);
                setDeleteOpen(true);
              }}
            />
          </QuietMenu>
        ) : null}
      </div>

      {/* Row 4: Select-all + bulk delete */}
      <div className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-white/10 bg-black px-3">
        <div className="flex min-w-0 items-center gap-2">
          <Checkbox
            checked={allVisibleChecked ? true : someVisibleChecked ? "indeterminate" : false}
            onCheckedChange={() => onToggleSelectAll()}
            disabled={tasks.length === 0}
            aria-label={allVisibleChecked ? "Deselect all tasks" : "Select all tasks"}
            className={DASHBOARD_LIST_CHECKBOX_CLASS}
          />
          <span className="whitespace-nowrap text-base font-medium tabular-nums text-zinc-400">
            {selectedCount > 0 ? (
              <span className="text-zinc-100">{selectedCount} selected</span>
            ) : (
              <span>{tasks.length} items</span>
            )}
          </span>
        </div>
        <div className="flex min-w-8 shrink-0 justify-end">
          {onBulkDelete ? (
            <Button
              size="icon"
              icon={Trash2}
              variant="quiet"
              disabled={selectedCount === 0 || bulkDeleting}
              onClick={onBulkDelete}
              aria-label={
                selectedCount > 0
                  ? `Delete ${selectedCount} selected tasks`
                  : "Delete selected tasks"
              }
            />
          ) : null}
        </div>
      </div>

      {/* Scrollable task list */}
      <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
        {myTasksMode ? (
          myTasksSorted.length > 0 ? <ul>{myTasksSorted.map(renderRow)}</ul> : null
        ) : (
          <>
            {showActiveSections
              ? sectionList.map((section) => {
                  const sectionTasks = tasks.filter(
                    (t) =>
                      t.status !== "done" && (section.id === 0 ? true : t.sectionId === section.id),
                  );
                  const draft = draftBySection[section.id] ?? "";
                  return (
                    <section key={section.id}>
                      {section.id > 0 && !automationMode ? (
                        <div className="flex h-11 items-center gap-2 border-b border-white/10 bg-zinc-900 px-3">
                          <h3 className="min-w-0 flex-1 truncate text-base font-semibold text-white">
                            {section.title}
                            <span className="ml-2 tabular-nums text-muted-foreground">
                              {sectionTasks.length}
                            </span>
                          </h3>
                          {onEditSection ? (
                            <Button
                              size="icon"
                              icon={Pencil}
                              variant="quiet"
                              aria-label={`Edit section ${section.title}`}
                              onClick={() => onEditSection(section.id)}
                            />
                          ) : null}
                          {onDeleteSection ? (
                            <Button
                              variant="quiet"
                              type="button"
                              onClick={() => onDeleteSection(section.id)}
                            >
                              Delete
                            </Button>
                          ) : null}
                        </div>
                      ) : null}
                      <ul>{sectionTasks.map(renderRow)}</ul>
                      {section.id > 0 ? (
                        <div className="border-b border-white/10 px-3 pb-2 pt-1">
                          <Field
                            value={draft}
                            onChange={(e) =>
                              setDraftBySection((prev) => ({ ...prev, [section.id]: e.target.value }))
                            }
                            onKeyDown={(e) => {
                              if (e.key === "Enter" && draft.trim()) {
                                onAddTask(section.id, draft.trim());
                                setDraftBySection((prev) => ({ ...prev, [section.id]: "" }));
                              }
                            }}
                            placeholder={automationMode ? "Add action" : "Add task"}
                          />
                        </div>
                      ) : null}
                    </section>
                  );
                })
              : null}
            {showDoneSection && doneTasks.length > 0 ? (
              <section>
                <div className="flex h-11 items-center border-b border-white/10 bg-zinc-900 px-3">
                  <h3 className="text-base font-semibold text-white">
                    Done
                    <span className="ml-2 tabular-nums text-muted-foreground">{doneTasks.length}</span>
                  </h3>
                </div>
                <ul>{doneTasks.map(renderRow)}</ul>
              </section>
            ) : null}
          </>
        )}
      </div>

      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize tasks list"
        onPointerDown={onResizePointerDown}
        onPointerMove={onResizePointerMove}
        onPointerUp={onResizePointerUp}
        onPointerCancel={onResizePointerUp}
        onDoubleClick={() => finishResize(LEFT_DOCK_DEFAULT_WIDTH)}
        className={cn(
          "absolute inset-y-0 -right-1 z-20 w-2 cursor-ew-resize touch-none transition-colors hover:bg-primary/40",
          isResizing && "bg-primary/60",
        )}
      />

      {activeProject ? (
        <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
          <AlertDialogContent className="rounded-none border-0 bg-black text-white">
            <AlertDialogHeader>
              <AlertDialogTitle className="text-base">Delete project</AlertDialogTitle>
              <AlertDialogDescription className="text-base text-muted-foreground">
                Delete &quot;{activeProject.title}&quot;? It will be removed from My Tasks.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel className="h-10 text-base">Cancel</AlertDialogCancel>
              <AlertDialogAction
                className="h-10 bg-ui-danger/20 text-base hover:bg-ui-danger/20"
                onClick={() => onDeleteProject(activeProject.id)}
              >
                Delete
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      ) : null}
    </aside>
  );
}
