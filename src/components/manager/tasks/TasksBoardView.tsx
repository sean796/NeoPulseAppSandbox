import React, { useCallback, useState } from "react";
import { Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { assigneeBadgeLabel, assigneeBadgeIsPulse, formatDueDateTimeShort } from "@/lib/tasks-filter";
import type { TeamTask, TaskStatus } from "@/lib/tasks-types";
import { TASK_STATUS_LABELS, TASK_STATUSES } from "@/lib/tasks-types";
import type { TeamMember } from "@/lib/teams-types";
import { DASHBOARD_LIST_CHECKBOX_CLASS } from "@/components/shared/workspace-checkbox-styles";
import { Checkbox } from "@/ui";

export type TasksBoardViewProps = {
  tasks: TeamTask[];
  selectedTaskId: number | null;
  memberNames: Map<number, string>;
  members: TeamMember[];
  onSelectTask: (taskId: number) => void;
  onStatusChange: (taskId: number, status: TaskStatus) => void;
};

export function TasksBoardView({
  tasks,
  selectedTaskId,
  members,
  onSelectTask,
  onStatusChange,
}: TasksBoardViewProps): React.ReactElement {
  const [dragTaskId, setDragTaskId] = useState<number | null>(null);

  const handleDrop = useCallback(
    (status: TaskStatus) => {
      if (dragTaskId == null) return;
      onStatusChange(dragTaskId, status);
      setDragTaskId(null);
    },
    [dragTaskId, onStatusChange],
  );

  return (
    <div className="grid h-full min-h-0 flex-1 grid-cols-3 divide-x divide-white/10 overflow-hidden bg-black">
      {TASK_STATUSES.map((status) => {
        const columnTasks = tasks.filter((t) => t.status === status);
        return (
          <section
            key={status}
            className="flex min-h-0 min-w-0 flex-col overflow-hidden bg-black"
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => handleDrop(status)}
            aria-label={TASK_STATUS_LABELS[status]}
          >
            <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-white/10 px-3">
              <h3 className="min-w-0 truncate text-base font-semibold text-white">
                {TASK_STATUS_LABELS[status]}
              </h3>
              <span className="shrink-0 text-base tabular-nums text-muted-foreground">
                {columnTasks.length}
              </span>
            </div>
            <ul className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto overflow-x-hidden p-2">
              {columnTasks.length === 0 ? (
                <li className="px-2 py-3 text-base text-muted-foreground">No tasks yet</li>
              ) : (
                columnTasks.map((task) => {
                  const done = task.status === "done";
                  const selected = task.id === selectedTaskId;
                  const dueLabel = task.dueDate
                    ? formatDueDateTimeShort(task.dueDate, task.dueTime)
                    : "";
                  return (
                    <li key={task.id} className="min-w-0">
                      <div
                        draggable
                        onDragStart={() => setDragTaskId(task.id)}
                        onDragEnd={() => setDragTaskId(null)}
                        className={cn(
                          "flex min-w-0 cursor-grab items-start gap-2 overflow-hidden px-2.5 py-2 active:cursor-grabbing",
                          selected
                            ? "border-l-2 border-primary bg-ui-field"
                            : "border-l-2 border-transparent bg-ui-field hover:bg-ui-field-hover",
                        )}
                      >
                        <Checkbox
                          checked={done}
                          onCheckedChange={() =>
                            onStatusChange(task.id, done ? "todo" : "done")
                          }
                          onClick={(e) => e.stopPropagation()}
                          aria-label={`Mark ${task.title} ${done ? "todo" : "done"}`}
                          className={DASHBOARD_LIST_CHECKBOX_CLASS}
                        />
                        <button
                          type="button"
                          onClick={() => onSelectTask(task.id)}
                          className="flex min-w-0 flex-1 flex-col items-start gap-1 bg-transparent text-left shadow-none"
                        >
                          <span
                            className={cn(
                              "w-full min-w-0 break-words text-base font-medium leading-snug line-clamp-2",
                              done
                                ? "text-muted-foreground line-through"
                                : selected
                                  ? "text-primary"
                                  : "text-white",
                            )}
                          >
                            {task.title}
                          </span>
                          <div className="flex w-full min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                            {task.projectTitle ? (
                              <span className="min-w-0 truncate text-base text-muted-foreground">
                                {task.projectTitle}
                              </span>
                            ) : null}
                            {dueLabel ? (
                              <span className="shrink-0 text-base tabular-nums text-muted-foreground">
                                {dueLabel}
                              </span>
                            ) : null}
                            {task.assigneeIds.length > 0 ? (
                              <div className="flex gap-1">
                                {task.assigneeIds.map((uid) => {
                                  const pulse = assigneeBadgeIsPulse(uid, members);
                                  if (pulse) {
                                    return (
                                      <span
                                        key={uid}
                                        className="flex h-6 w-6 items-center justify-center bg-black text-primary"
                                        aria-label="Pulse"
                                      >
                                        <Sparkles className="h-3.5 w-3.5" />
                                      </span>
                                    );
                                  }
                                  const label = assigneeBadgeLabel(uid, members);
                                  if (!label) return null;
                                  return (
                                    <span
                                      key={uid}
                                      className="flex h-6 w-6 items-center justify-center bg-black text-base text-white"
                                    >
                                      {label}
                                    </span>
                                  );
                                })}
                              </div>
                            ) : null}
                          </div>
                        </button>
                      </div>
                    </li>
                  );
                })
              )}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
