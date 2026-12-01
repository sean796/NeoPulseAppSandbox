import React, { useMemo, useState } from "react";
import { Check, Pencil } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatDueDateTimeShort } from "@/lib/tasks-filter";
import type { TaskProject, TaskSection, TeamTask, TaskStatus, TasksFilterMode } from "@/lib/tasks-types";
import { TASK_RECURRENCE_LABELS } from "@/lib/tasks-types";
import type { TeamMember } from "@/lib/teams-types";
import { DASHBOARD_LIST_CHECKBOX_CLASS } from "@/components/shared/workspace-checkbox-styles";
import { AutomationTaskExecuteButton } from "@/components/manager/tasks/AutomationTaskExecuteButton";
import { Button, Checkbox, Field } from "@/ui";

export type TasksListDockProps = {
  sections: TaskSection[];
  tasks: TeamTask[];
  filterMode: TasksFilterMode;
  selectedTaskId: number | null;
  checkedTaskIds: Set<number>;
  allVisibleChecked: boolean;
  someVisibleChecked: boolean;
  members: TeamMember[];
  siteOptions?: Array<{ id: string; name: string }>;
  myTasksMode: boolean;
  automationMode?: boolean;
  showExecuteAction?: boolean;
  canExecuteTask?: (task: TeamTask) => boolean;
  automationProjectForTask?: (task: TeamTask) => TaskProject | null;
  teamId?: number | null;
  onSelectTask: (taskId: number) => void;
  onToggleChecked: (taskId: number) => void;
  onToggleSelectAll: () => void;
  onStatusChange: (taskId: number, status: TaskStatus) => void;
  onAddTask: (sectionId: number, title: string) => void;
  onEditSection?: (sectionId: number) => void;
  onDeleteSection?: (sectionId: number) => void;
  onEditTask: (taskId: number) => void;
  onExecuteTask?: (taskId: number) => void;
};

function toggleDoneStatus(current: TaskStatus): TaskStatus {
  return current === "done" ? "todo" : "done";
}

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

function DockTaskRow({
  task,
  selected,
  checked,
  members: _members,
  siteOptions = [],
  showExecuteAction,
  canExecuteTask,
  automationProjectForTask,
  teamId,
  onSelect,
  onToggleChecked,
  onStatusChange,
  onEdit,
  onExecute,
}: {
  task: TeamTask;
  selected: boolean;
  checked: boolean;
  members: TeamMember[];
  siteOptions?: Array<{ id: string; name: string }>;
  showExecuteAction?: boolean;
  canExecuteTask?: (task: TeamTask) => boolean;
  automationProjectForTask?: (task: TeamTask) => TaskProject | null;
  teamId?: number | null;
  onSelect: () => void;
  onToggleChecked: () => void;
  onStatusChange: () => void;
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
      ? "Trigger"
      : task.recurrenceRule && task.recurrenceRule !== "none"
        ? TASK_RECURRENCE_LABELS[task.recurrenceRule]
        : "";
  const dueLabel =
    task.scheduleMode === "trigger"
      ? task.triggerMeta?.lastEvaluatedAt
        ? task.triggerMeta.lastEvaluatedAt.slice(0, 10)
        : ""
      : task.dueDate
        ? formatDueDateTimeShort(task.dueDate, task.dueTime)
        : "";

  return (
    <div
      className={cn(
        "flex items-start gap-2 px-3 py-2",
        selected ? "bg-zinc-900" : "bg-black hover:bg-zinc-900/80",
      )}
    >
      <Checkbox
        checked={checked}
        onCheckedChange={() => onToggleChecked()}
        onClick={(e) => e.stopPropagation()}
        aria-label={`Select ${task.title}`}
        className={cn(DASHBOARD_LIST_CHECKBOX_CLASS, "mt-1 shrink-0")}
      />
      <Button
        pressed={Boolean(done)}
        aria-label={`Toggle ${task.title}`}
        onClick={(e) => {
          e.stopPropagation();
          onStatusChange();
        }}
      >
        {done ? <Check className="h-4 w-4" /> : null}
      </Button>
      <button
        type="button"
        className="min-w-0 flex-1 text-left"
        onClick={onSelect}
      >
        <span
          className={cn(
            "block break-words text-base",
            done ? "text-muted-foreground line-through" : "text-white",
          )}
        >
          {task.title}
        </span>
        <span className="mt-0.5 block truncate text-base tabular-nums text-muted-foreground">
          {[clientName, dueLabel, recurrence].filter(Boolean).join(" · ") || "No due date"}
        </span>
      </button>
      <div className="flex shrink-0 items-center gap-1">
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
    </div>
  );
}

export function TasksListDock({
  sections,
  tasks,
  filterMode,
  selectedTaskId,
  checkedTaskIds,
  allVisibleChecked,
  someVisibleChecked,
  members,
  siteOptions = [],
  myTasksMode,
  automationMode = false,
  showExecuteAction = false,
  canExecuteTask,
  automationProjectForTask,
  teamId = null,
  onSelectTask,
  onToggleChecked,
  onToggleSelectAll,
  onStatusChange,
  onAddTask,
  onEditSection,
  onDeleteSection,
  onEditTask,
  onExecuteTask,
}: TasksListDockProps): React.ReactElement {
  const [draftBySection, setDraftBySection] = useState<Record<number, string>>({});
  const myTasksSorted = useMemo(() => (myTasksMode ? sortMyTasks(tasks) : tasks), [myTasksMode, tasks]);
  const selectedCount = checkedTaskIds.size;

  const renderRow = (task: TeamTask) => (
    <li key={task.id}>
      <DockTaskRow
        task={task}
        selected={task.id === selectedTaskId}
        checked={checkedTaskIds.has(task.id)}
        members={members}
        siteOptions={siteOptions}
        showExecuteAction={showExecuteAction}
        canExecuteTask={canExecuteTask}
        automationProjectForTask={automationProjectForTask}
        teamId={teamId}
        onSelect={() => onSelectTask(task.id)}
        onToggleChecked={() => onToggleChecked(task.id)}
        onStatusChange={() => onStatusChange(task.id, toggleDoneStatus(task.status))}
        onEdit={() => onEditTask(task.id)}
        onExecute={onExecuteTask ? () => onExecuteTask(task.id) : undefined}
      />
    </li>
  );

  const sectionList =
    sections.length > 0
      ? sections
      : [{ id: 0, teamId: 0, projectId: 0, sortOrder: 0, createdAt: "", payload: {}, keyword: "default", title: "Tasks" }];

  const doneTasks = tasks.filter((t) => t.status === "done");
  const showActiveSections = filterMode !== "completed";
  const showDoneSection = filterMode === "all" || filterMode === "completed";

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-black">
      <div className="flex h-11 shrink-0 items-center gap-2 bg-black px-3">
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

      <div className="min-h-0 flex-1 overflow-y-auto">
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
                        <div className="flex h-11 items-center gap-2 bg-zinc-900 px-3">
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
                        <div className="px-3 pb-2 pt-1">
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
                <div className="flex h-11 items-center bg-zinc-900 px-3">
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
    </div>
  );
}
