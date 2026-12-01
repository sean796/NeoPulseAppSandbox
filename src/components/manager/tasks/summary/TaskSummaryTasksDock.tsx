import React, { useMemo, useState } from "react";
import { RefreshCw, Search, Trash2 } from "lucide-react";
import { DASHBOARD_LIST_CHECKBOX_CLASS } from "@/components/shared/workspace-checkbox-styles";
import type { TaskSummarySourceTask } from "@/lib/task-summary-email/task-summary-email-types";
import { Button, Checkbox, Field } from "@/ui";

type StatusFilter = "all" | "done" | "active";

export type TaskSummaryTasksDockProps = {
  tasks: TaskSummarySourceTask[];
  selectedTaskIds: Set<string>;
  loading: boolean;
  deleting?: boolean;
  onToggleTask: (taskId: string) => void;
  onToggleSelectAllVisible: (visibleIds: string[]) => void;
  onDeleteTask: (task: TaskSummarySourceTask) => void;
  onDeleteSelected: (selected: TaskSummarySourceTask[]) => void;
  onRefresh: () => void;
};

function matchesStatus(task: TaskSummarySourceTask, filter: StatusFilter): boolean {
  if (filter === "all") return true;
  if (filter === "done") return task.status === "done";
  return task.status !== "done";
}

function statusLabel(status: string): string {
  if (status === "done") return "Done";
  if (status === "in_progress" || status === "running") return "In progress";
  if (status === "todo") return "To do";
  return status;
}

export function TaskSummaryTasksDock({
  tasks,
  selectedTaskIds,
  loading,
  deleting = false,
  onToggleTask,
  onToggleSelectAllVisible,
  onDeleteTask,
  onDeleteSelected,
  onRefresh,
}: TaskSummaryTasksDockProps): React.ReactElement {
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");

  const visibleTasks = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tasks
      .filter((task) => matchesStatus(task, statusFilter))
      .filter((task) => {
        if (!q) return true;
        return (
          task.title.toLowerCase().includes(q) ||
          task.siteName.toLowerCase().includes(q) ||
          task.status.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.title.localeCompare(b.title));
  }, [query, statusFilter, tasks]);

  const selectedVisibleCount = useMemo(() => {
    let count = 0;
    for (const task of visibleTasks) {
      if (selectedTaskIds.has(task.id)) count += 1;
    }
    return count;
  }, [selectedTaskIds, visibleTasks]);

  const allVisibleChecked =
    visibleTasks.length > 0 && selectedVisibleCount === visibleTasks.length;
  const someVisibleChecked =
    selectedVisibleCount > 0 && selectedVisibleCount < visibleTasks.length;

  return (
    <aside
      aria-label="Summary tasks"
      className="flex h-full min-h-0 w-[22rem] shrink-0 flex-col overflow-hidden border-r border-white/10 bg-black font-sans text-base text-white"
    >
      <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-white/10 px-3">
        <h2 className="min-w-0 flex-1 truncate text-base font-semibold text-white">Tasks</h2>
        <span className="shrink-0 tabular-nums text-muted-foreground">
          {selectedTaskIds.size}/{tasks.length}
        </span>
        <Button
          type="button"
          size="icon"
          variant="tool"
          icon={RefreshCw}
          disabled={loading}
          onClick={onRefresh}
          aria-label={loading ? "Loading tasks" : "Refresh tasks"}
        />
      </div>

      <div className="shrink-0 border-b border-white/10 px-2.5 py-2">
        <div className="relative flex w-full items-center">
          <Search
            className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-zinc-400"
            aria-hidden
          />
          <Field
            size="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Search ${tasks.length} tasks…`}
            aria-label="Search summary tasks"
          />
        </div>
      </div>

      <div className="flex h-10 shrink-0 items-center gap-1.5 border-b border-white/10 bg-zinc-950/80 px-2.5">
        {(
          [
            { id: "all", label: "All" },
            { id: "done", label: "Done" },
            { id: "active", label: "Active" },
          ] as const
        ).map((opt) => (
          <Button
            key={opt.id}
            type="button"
            variant={statusFilter === opt.id ? "tool" : "quiet"}
            onClick={() => setStatusFilter(opt.id)}
          >
            {opt.label}
          </Button>
        ))}
      </div>

      <div className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-white/10 px-3">
        <div className="flex min-w-0 items-center gap-2">
          <Checkbox
            checked={allVisibleChecked ? true : someVisibleChecked ? "indeterminate" : false}
            onCheckedChange={() => onToggleSelectAllVisible(visibleTasks.map((task) => task.id))}
            disabled={visibleTasks.length === 0 || deleting}
            aria-label={allVisibleChecked ? "Deselect visible tasks" : "Select visible tasks"}
            className={DASHBOARD_LIST_CHECKBOX_CLASS}
          />
          <span className="min-w-0 flex-1 truncate tabular-nums text-muted-foreground">
            {loading
              ? "Loading…"
              : selectedVisibleCount > 0
                ? `${selectedVisibleCount} selected`
                : `${visibleTasks.length} items`}
          </span>
        </div>
        <Button
          type="button"
          size="icon"
          variant="quiet"
          icon={Trash2}
          disabled={selectedVisibleCount === 0 || deleting}
          onClick={() =>
            onDeleteSelected(visibleTasks.filter((task) => selectedTaskIds.has(task.id)))
          }
          aria-label={
            selectedVisibleCount > 0
              ? `Delete ${selectedVisibleCount} selected tasks`
              : "Delete selected tasks"
          }
        />
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
        {visibleTasks.length === 0 ? (
          <div className="px-3 py-4 text-muted-foreground">
            {loading ? "Loading tasks…" : "No tasks match this filter."}
          </div>
        ) : (
          <ul>
            {visibleTasks.map((task) => {
              const checked = selectedTaskIds.has(task.id);
              return (
                <li
                  key={task.id}
                  className="group flex min-w-0 items-center gap-2.5 border-b border-white/15 px-3.5 py-1.5"
                >
                  <div className="flex shrink-0 items-center">
                    <Checkbox
                      checked={checked}
                      disabled={deleting}
                      onCheckedChange={() => onToggleTask(task.id)}
                      aria-label={`Include ${task.title}`}
                      className={DASHBOARD_LIST_CHECKBOX_CLASS}
                    />
                  </div>
                  <button
                    type="button"
                    className="min-w-0 flex-1 text-left"
                    onClick={() => onToggleTask(task.id)}
                  >
                    <div className="truncate text-base text-white">{task.title}</div>
                    <div className="truncate text-base text-muted-foreground">
                      {task.siteName || "No client"} · {statusLabel(task.status)}
                    </div>
                  </button>
                  <Button
                    type="button"
                    size="icon"
                    variant="quiet"
                    icon={Trash2}
                    disabled={deleting}
                    onClick={() => onDeleteTask(task)}
                    aria-label={`Delete ${task.title}`}
                  />
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </aside>
  );
}
