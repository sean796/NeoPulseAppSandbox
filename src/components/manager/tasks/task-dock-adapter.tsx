import React, { useMemo, useState } from "react";
import { Archive, Calendar, CheckCircle2, ChevronDown, Copy, FileText, Plus, Search, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatDueDateTimeShort, formatTaskClientsLabel } from "@/lib/tasks-filter";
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
import {
  STUDIO_DOCK_ROW4_BTN_CLASS,
  STUDIO_DOCK_ROW4_COUNT_CLASS,
} from "@/components/overview/studio/StudioLeftDockFrame";
import {
  StudioLeftDock,
  type StudioLeftDockItem,
} from "@/components/overview/studio/StudioLeftDock";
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
  SelectField,
} from "@/ui";
import { UI_BTN_PRESSED, UI_BTN_QUIET } from "@/ui/tokens";

export type TaskDockAdapterProps = {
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
  bulkDeleting?: boolean;
  bulkArchiving?: boolean;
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
  onBulkArchive?: () => void;
  onArchiveCompleted?: () => void;
  onSelectTask: (taskId: number) => void;
  onToggleChecked: (taskId: number) => void;
  onToggleSelectAll: () => void;
  onAddTask: (sectionId: number, title: string) => void;
  onEditSection?: (sectionId: number) => void;
  onDeleteSection?: (sectionId: number) => void;
  onToggleDone?: (taskId: number) => void;
  onDuplicateTask?: (taskId: number) => void;
  onDeleteTask?: (taskId: number) => void;
  onArchiveTask?: (taskId: number) => void;
  onEmptyAreaClick?: () => void;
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

function isUntitledTask(task: TeamTask): boolean {
  const title = task.title.trim();
  return !title || title.toLowerCase() === "untitled";
}

function taskSubtitle(
  task: TeamTask,
  siteOptions: Array<{ id: string; name: string }>,
): string {
  const clientName = formatTaskClientsLabel(task, siteOptions, "");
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
  return [clientName, dueLabel, recurrence].filter(Boolean).join(" · ") || "No due date";
}

function buildTaskRowItem(args: {
  task: TeamTask;
  selected: boolean;
  checked: boolean;
  siteOptions: Array<{ id: string; name: string }>;
  onSelect: () => void;
  onToggleChecked: () => void;
  onToggleDone?: () => void;
  onDuplicate?: () => void;
  onArchive?: () => void;
  onDelete?: () => void;
}): StudioLeftDockItem {
  const {
    task,
    selected,
    checked,
    siteOptions,
    onSelect,
    onToggleChecked,
    onToggleDone,
    onDuplicate,
    onArchive,
    onDelete,
  } = args;

  const displayTitle = isUntitledTask(task) ? "Untitled" : task.title;
  const subtitle = taskSubtitle(task, siteOptions);
  const isDone = task.status === "done";

  return {
    kind: "standard",
    id: `task-${task.id}`,
    selected,
    checked,
    onToggleChecked,
    checkboxAriaLabel: `Select ${displayTitle}`,
    onSelect,
    children: (
      <div className="flex min-w-0 flex-1 flex-col gap-1 text-left">
        <div className="flex min-w-0 items-center gap-2">
          <FileText className="h-4 w-4 shrink-0 text-primary" aria-hidden />
          <span
            className={cn(
              "min-w-0 truncate text-base font-bold text-white",
              isDone && "line-through text-zinc-400",
            )}
          >
            {displayTitle}
          </span>
        </div>
        <div className="flex min-w-0 items-center gap-2">
          <Calendar className="h-4 w-4 shrink-0 text-primary" aria-hidden />
          <span className="min-w-0 truncate text-base font-medium text-zinc-200">
            {subtitle}
          </span>
        </div>
      </div>
    ),
    trailing:
      onToggleDone || onDuplicate || onArchive || onDelete ? (
        <div
          className="flex shrink-0 items-center gap-0.5"
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
        >
          {onToggleDone ? (
            <button
              type="button"
              aria-pressed={isDone}
              aria-label={isDone ? `Mark ${displayTitle} not done` : `Mark ${displayTitle} done`}
              title={isDone ? "Mark not done" : "Mark done"}
              onClick={(e) => {
                e.stopPropagation();
                onToggleDone();
              }}
              className={cn(
                "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-none transition-colors hover:bg-zinc-800",
                isDone ? "text-primary" : "text-zinc-400 hover:text-primary",
              )}
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden />
            </button>
          ) : null}
          {onDuplicate ? (
            <button
              type="button"
              aria-label={`Duplicate ${displayTitle}`}
              title="Duplicate task"
              onClick={(e) => {
                e.stopPropagation();
                onDuplicate();
              }}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-none text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-white"
            >
              <Copy className="h-4 w-4" aria-hidden />
            </button>
          ) : null}
          {onArchive ? (
            <button
              type="button"
              aria-label={`Archive ${displayTitle}`}
              title="Archive task"
              onClick={(e) => {
                e.stopPropagation();
                onArchive();
              }}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-none text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-white"
            >
              <Archive className="h-4 w-4" aria-hidden />
            </button>
          ) : null}
          {onDelete ? (
            <button
              type="button"
              aria-label={`Delete ${displayTitle}`}
              title="Delete task"
              onClick={(e) => {
                e.stopPropagation();
                onDelete();
              }}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-none text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-red-400"
            >
              <Trash2 className="h-4 w-4" aria-hidden />
            </button>
          ) : null}
        </div>
      ) : null,
  };
}

/**
 * Thin Task Manager adapter: Row 1/3 menus + maps TeamTask[] into shared StudioLeftDock items.
 */
export function TaskDockAdapter({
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
  bulkDeleting = false,
  bulkArchiving = false,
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
  onBulkArchive,
  onArchiveCompleted,
  onSelectTask,
  onToggleChecked,
  onToggleSelectAll,
  onAddTask,
  onEditSection,
  onDeleteSection,
  onToggleDone,
  onDuplicateTask,
  onDeleteTask,
  onArchiveTask,
  onEmptyAreaClick,
}: TaskDockAdapterProps): React.ReactElement {
  const [draftBySection, setDraftBySection] = useState<Record<number, string>>({});
  const [openMenu, setOpenMenu] = useState<QuietMenuId>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);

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
  const scopeSelectValue =
    navMode === "project" && activeProject ? String(activeProject.id) : "__my__";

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

  const sectionList = useMemo(
    () =>
      sections.length > 0
        ? sections
        : [{ id: 0, teamId: 0, projectId: 0, sortOrder: 0, createdAt: "", payload: {}, keyword: "default", title: "Tasks" }],
    [sections],
  );

  const doneTasks = tasks.filter((t) => t.status === "done");
  const showActiveSections = filterMode !== "completed";
  const showDoneSection = filterMode === "all" || filterMode === "completed";

  const items = useMemo((): StudioLeftDockItem[] => {
    const out: StudioLeftDockItem[] = [];

    const pushTask = (task: TeamTask) => {
      out.push(
        buildTaskRowItem({
          task,
          selected: task.id === selectedTaskId,
          checked: checkedTaskIds.has(task.id),
          siteOptions,
          onSelect: () => onSelectTask(task.id),
          onToggleChecked: () => onToggleChecked(task.id),
          onToggleDone: onToggleDone ? () => onToggleDone(task.id) : undefined,
          onDuplicate: onDuplicateTask ? () => onDuplicateTask(task.id) : undefined,
          onArchive: onArchiveTask ? () => onArchiveTask(task.id) : undefined,
          onDelete: onDeleteTask ? () => onDeleteTask(task.id) : undefined,
        }),
      );
    };

    if (myTasksMode) {
      if (myTasksSorted.length === 0) {
        out.push({
          kind: "placeholder",
          id: "task-empty-1",
          slotNum: 1,
          canGenerate: true,
          badgePrefix: "Task",
          readyLabel: "Click to create",
          onGenerate: onAddTaskClick,
        });
      } else {
        for (const task of myTasksSorted) pushTask(task);
      }
      return out;
    }

    if (showActiveSections) {
      for (const section of sectionList) {
        const sectionTasks = tasks.filter(
          (t) =>
            t.status !== "done" && (section.id === 0 ? true : t.sectionId === section.id),
        );
        if (section.id > 0 && !automationMode) {
          const draft = draftBySection[section.id] ?? "";
          out.push({
            kind: "section",
            id: `section-${section.id}`,
            title: section.title,
            count: sectionTasks.length,
            onEdit: onEditSection ? () => onEditSection(section.id) : undefined,
            onDelete: onDeleteSection ? () => onDeleteSection(section.id) : undefined,
            draftValue: draft,
            onDraftChange: (value) =>
              setDraftBySection((prev) => ({ ...prev, [section.id]: value })),
            onDraftSubmit: () => {
              const next = (draftBySection[section.id] ?? "").trim();
              if (!next) return;
              onAddTask(section.id, next);
              setDraftBySection((prev) => ({ ...prev, [section.id]: "" }));
            },
            draftPlaceholder: automationMode ? "Add action" : "Add task",
          });
        }
        for (const task of sectionTasks) pushTask(task);
      }
    }

    if (showDoneSection && doneTasks.length > 0) {
      out.push({
        kind: "section",
        id: "section-done",
        title: "Done",
        count: doneTasks.length,
      });
      for (const task of doneTasks) pushTask(task);
    }

    if (out.length === 0) {
      out.push({
        kind: "placeholder",
        id: "task-empty-1",
        slotNum: 1,
        canGenerate: true,
        badgePrefix: "Task",
        readyLabel: "Click to create",
        onGenerate: onAddTaskClick,
      });
    }

    return out;
  }, [
    myTasksMode,
    myTasksSorted,
    showActiveSections,
    showDoneSection,
    sectionList,
    tasks,
    doneTasks,
    automationMode,
    draftBySection,
    selectedTaskId,
    checkedTaskIds,
    siteOptions,
    onSelectTask,
    onToggleChecked,
    onToggleDone,
    onDuplicateTask,
    onArchiveTask,
    onDeleteTask,
    onAddTaskClick,
    onEditSection,
    onDeleteSection,
    onAddTask,
  ]);

  return (
    <>
      <StudioLeftDock
        ariaLabel="Tasks navigator"
        listAriaLabel="Tasks"
        items={items}
        onEmptyAreaClick={onEmptyAreaClick}
        row1={
          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            <div className="relative flex min-w-0 flex-1 items-center">
              <SelectField
                placeholder="Tasks"
                tone="data"
                value={scopeSelectValue}
                onValueChange={(v) => {
                  if (v === "__my__") {
                    onSelectMyTasks();
                    return;
                  }
                  if (v === "__new_project__") {
                    onNewProject();
                    return;
                  }
                  const projectId = Number(v);
                  if (!Number.isNaN(projectId)) onSelectProject(projectId);
                }}
                options={[
                  { value: "__my__", label: "Tasks" },
                  ...regularProjects.map((project) => ({
                    value: String(project.id),
                    label: project.title,
                  })),
                  { value: "__new_project__", label: "+ New project" },
                ]}
                width="full"
              />
              <ChevronDown
                className="pointer-events-none absolute right-2 h-4 w-4 text-zinc-400"
                aria-hidden
              />
            </div>
          </div>
        }
        row2={
          <div className="relative flex w-full items-center">
            <Search
              className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-zinc-400"
              aria-hidden
            />
            <Field
              size="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={`Search ${tasks.length} items…`}
              aria-label="Search tasks"
            />
          </div>
        }
        row3={
          <div data-tasks-quiet-menus className="flex min-w-0 flex-1 items-center gap-1.5">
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
              <QuietMenuItem
                label="Archive completed"
                onSelect={() => {
                  onArchiveCompleted?.();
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
            <Button
              variant="quiet"
              type="button"
              pressed={activeToolPane === "gallery"}
              onClick={() => {
                setOpenMenu(null);
                onOpenGalleryClick?.();
              }}
            >
              Gallery
            </Button>
            <Button
              variant="quiet"
              type="button"
              pressed={activeToolPane === "import"}
              onClick={() => {
                setOpenMenu(null);
                onOpenImportClick?.();
              }}
            >
              Import
            </Button>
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
        }
        row4={
          <>
            <div className="flex min-w-0 items-center gap-2">
              <Checkbox
                checked={allVisibleChecked ? true : someVisibleChecked ? "indeterminate" : false}
                onCheckedChange={() => onToggleSelectAll()}
                disabled={tasks.length === 0}
                aria-label={allVisibleChecked ? "Deselect all tasks" : "Select all tasks"}
                className={DASHBOARD_LIST_CHECKBOX_CLASS}
              />
              <span className={STUDIO_DOCK_ROW4_COUNT_CLASS}>
                {selectedCount > 0 ? (
                  <span className="text-zinc-100">{selectedCount} selected</span>
                ) : (
                  <span>{tasks.length} items</span>
                )}
              </span>
            </div>
            {selectedCount > 0 && (onBulkArchive || onBulkDelete) ? (
              <div className="flex shrink-0 items-center gap-1.5">
                {onBulkArchive ? (
                  <button
                    type="button"
                    disabled={bulkArchiving || bulkDeleting}
                    onClick={onBulkArchive}
                    aria-label={`Archive ${selectedCount} selected tasks`}
                    className={cn(STUDIO_DOCK_ROW4_BTN_CLASS, "w-[6.25rem] justify-center")}
                  >
                    <Archive className="h-3.5 w-3.5 text-zinc-400" aria-hidden />
                    <span>{bulkArchiving ? "Archiving" : "Archive"}</span>
                  </button>
                ) : null}
                {onBulkDelete ? (
                  <button
                    type="button"
                    disabled={bulkDeleting || bulkArchiving}
                    onClick={onBulkDelete}
                    aria-label={`Delete ${selectedCount} selected tasks`}
                    className={cn(STUDIO_DOCK_ROW4_BTN_CLASS, "w-[6.25rem] justify-center")}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-zinc-400" aria-hidden />
                    <span>{bulkDeleting ? "Deleting" : "Delete"}</span>
                  </button>
                ) : null}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => onAddTaskClick?.()}
                aria-label="New task"
                className={STUDIO_DOCK_ROW4_BTN_CLASS}
              >
                <Plus className="h-3.5 w-3.5 text-zinc-400" aria-hidden />
                <span>New task</span>
              </button>
            )}
          </>
        }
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
    </>
  );
}
