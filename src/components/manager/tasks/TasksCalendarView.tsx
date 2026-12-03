import React, { useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { formatDueDateTimeShort } from "@/lib/tasks-filter";
import type { TeamTask } from "@/lib/tasks-types";
import { TASK_STATUS_LABELS } from "@/lib/tasks-types";
import { Calendar } from "@/ui";
import {
  STUDIO_ACTION_PILL_CLASS,
  STUDIO_COMPOSE_CANVAS_CLASS,
  STUDIO_COMPOSE_CARD_SHELL_CLASS,
  STUDIO_COMPOSE_CENTER_CLASS,
  STUDIO_COMPOSE_WELL_CLASS,
} from "@/components/overview/studio/StudioComposeCard";

export type TasksCalendarViewProps = {
  tasks: TeamTask[];
  selectedTaskId: number | null;
  onSelectTask: (taskId: number) => void;
};

function toDateKey(value: Date): string {
  const y = value.getFullYear();
  const m = String(value.getMonth() + 1).padStart(2, "0");
  const d = String(value.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function TasksCalendarView({
  tasks,
  selectedTaskId,
  onSelectTask,
}: TasksCalendarViewProps): React.ReactElement {
  const [selectedDate, setSelectedDate] = useState<Date | undefined>(undefined);

  const tasksByDate = useMemo(() => {
    const map = new Map<string, TeamTask[]>();
    for (const task of tasks) {
      if (!task.dueDate) continue;
      const key = task.dueDate.slice(0, 10);
      const list = map.get(key) ?? [];
      list.push(task);
      map.set(key, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => {
        const at = a.dueTime || "99:99";
        const bt = b.dueTime || "99:99";
        if (at !== bt) return at.localeCompare(bt);
        return a.title.localeCompare(b.title);
      });
    }
    return map;
  }, [tasks]);

  const datedKeys = useMemo(
    () => [...tasksByDate.keys()].sort((a, b) => a.localeCompare(b)),
    [tasksByDate],
  );

  const selectedKey = selectedDate ? toDateKey(selectedDate) : null;
  const visibleKeys = selectedKey
    ? datedKeys.filter((key) => key === selectedKey)
    : datedKeys;

  return (
    <div className={STUDIO_COMPOSE_CANVAS_CLASS}>
      <div
        className={cn(
          STUDIO_COMPOSE_CENTER_CLASS,
          "max-w-6xl",
          "grid min-h-0 grid-cols-1 gap-4 lg:grid-cols-[20rem_minmax(0,1fr)]",
        )}
      >
        <aside className={STUDIO_COMPOSE_CARD_SHELL_CLASS}>
          <div className="flex h-11 shrink-0 items-center border-b border-white/10 bg-zinc-900/90 px-3">
            <span className="text-base font-semibold text-white">Calendar</span>
          </div>
          <div className={cn(STUDIO_COMPOSE_WELL_CLASS, "p-3")}>
            <Calendar
              mode="single"
              selected={selectedDate}
              onSelect={setSelectedDate}
              className="bg-transparent text-base"
              modifiers={{
                hasTasks: datedKeys.map((key) => {
                  const [y, m, d] = key.split("-").map(Number);
                  return new Date(y, m - 1, d);
                }),
              }}
              modifiersClassNames={{
                hasTasks: "font-semibold text-primary",
              }}
            />
          </div>
        </aside>

        <div className={STUDIO_COMPOSE_CARD_SHELL_CLASS}>
          <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-white/10 bg-zinc-900/90 px-3">
            <span className="min-w-0 truncate text-base font-semibold text-white">
              {selectedKey ? selectedKey : "All scheduled"}
            </span>
            {selectedKey ? (
              <button
                type="button"
                onClick={() => setSelectedDate(undefined)}
                className={STUDIO_ACTION_PILL_CLASS}
              >
                Clear filter
              </button>
            ) : (
              <span className="shrink-0 text-base tabular-nums text-muted-foreground">
                {datedKeys.length} days
              </span>
            )}
          </div>

          <div className={cn(STUDIO_COMPOSE_WELL_CLASS, "min-h-0 flex-1 gap-0 overflow-y-auto p-0")}>
            {visibleKeys.length === 0 ? (
              <p className="px-4 py-6 text-base text-muted-foreground">No due dates set.</p>
            ) : (
              visibleKeys.map((key) => {
                const dayTasks = tasksByDate.get(key) ?? [];
                return (
                  <section key={key}>
                    <div className="flex h-10 items-center justify-between gap-2 border-b border-white/10 bg-zinc-900/50 px-4">
                      <h3 className="text-base font-semibold tabular-nums text-white">{key}</h3>
                      <span className="text-base tabular-nums text-muted-foreground">
                        {dayTasks.length}
                      </span>
                    </div>
                    <ul>
                      {dayTasks.map((task) => {
                        const selected = task.id === selectedTaskId;
                        const dueLabel = formatDueDateTimeShort(task.dueDate, task.dueTime);
                        return (
                          <li key={task.id}>
                            <button
                              type="button"
                              onClick={() => onSelectTask(task.id)}
                              aria-pressed={selected}
                              className={cn(
                                "flex w-full min-w-0 items-start gap-3 overflow-hidden border-b border-white/10 px-4 py-2.5 text-left transition-colors",
                                selected
                                  ? "bg-zinc-900/90"
                                  : "bg-transparent hover:bg-zinc-900/50",
                              )}
                            >
                              <div className="flex min-w-0 flex-1 flex-col gap-1">
                                <span
                                  className={cn(
                                    "min-w-0 break-words text-base font-medium leading-snug",
                                    task.status === "done"
                                      ? "text-muted-foreground line-through"
                                      : selected
                                        ? "text-primary"
                                        : "text-white",
                                  )}
                                >
                                  {task.title}
                                </span>
                                <span className="min-w-0 truncate text-base tabular-nums text-muted-foreground">
                                  {[
                                    dueLabel,
                                    task.projectTitle,
                                    TASK_STATUS_LABELS[task.status],
                                  ]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </span>
                              </div>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
