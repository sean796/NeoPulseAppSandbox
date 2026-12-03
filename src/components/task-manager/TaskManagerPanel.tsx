import type { MouseEvent } from "react";
import { useCallback, useMemo, useState } from "react";
import { Check, ChevronDown, X } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useTaskManager } from "@/contexts/task-manager-context";
import { useTeam } from "@/contexts/TeamContext";
import { useWordPressSites } from "@/hooks/use-wordpress-sites";
import { AgentRunsHeaderSiteFilter } from "@/components/agent-runs/AgentRunsHeaderSiteFilter";
import { AGENT_RUNS_ALL_SITES_ID } from "@/lib/agent-runs/agent-runs-site-filter";
import { wordpressSiteMenuDisplayName } from "@/lib/wordpress-site-display-name";
import { syncWorkspaceTaskComplete } from "@/lib/task-manager/sync-workspace-task-complete";
import {
  isWorkspaceTaskTerminal,
  type WorkspaceTask,
  type WorkspaceTaskStatus,
} from "@/lib/task-manager/types";
import { Button, SelectField } from "@/ui";
import { cn } from "@/lib/utils";
import {
  taskKindSelectSlotProps,
  taskPickerRowStyle,
} from "@/components/task-manager/task-kind-select-width";
import { TaskManagerDetailsDrawer } from "@/components/task-manager/TaskManagerDetailsDrawer";
import {
  CONTENT_OPTIMIZER_MULTI_SITE_ROW_STACK_CLASS,
  contentOptimizerRowStripeClass,
} from "@/components/overview/overview-tab/overview-tab-content-constants";
import "@/components/agent-runs/agent-runs-theme.css";

/** Chevron, lead, status, restart slot, mark complete, dismiss X. Fixed slots = zero CLS. */
const TASK_CARD_ROW_CLASS =
  "agent-runs-card__row !grid-cols-[1.75rem_minmax(0,1fr)_auto_minmax(9.5rem,auto)_1.75rem_1.75rem]";

/** Exact same fixed slot as Agents bucket select: zero CLS Tasks ↔ Agents. */
const KIND_SELECT_SLOT = taskKindSelectSlotProps();
const PICKER_ROW_STYLE = taskPickerRowStyle();

const STATUS_LABELS: Record<WorkspaceTaskStatus, string> = {
  running: "Running",
  done: "Done",
  error: "Failed",
  cancelled: "Cancelled",
};

const KIND_ALL = "__all_kinds__";

function statusClass(status: WorkspaceTaskStatus): string {
  if (status === "running") return "agent-runs-status-pill agent-runs-status-pill--running";
  if (status === "done") return "agent-runs-status-pill agent-runs-status-pill--done";
  if (status === "cancelled") return "agent-runs-status-pill agent-runs-status-pill--cancelled";
  return "agent-runs-status-pill agent-runs-status-pill--failed";
}

function kindLabel(kind: string): string {
  const trimmed = kind.trim();
  if (!trimmed) return "Task";
  return trimmed.replace(/_/g, " ");
}

/** Step + % on one line; post on its own line. */
function taskStatusLines(task: WorkspaceTask): string[] {
  const lines: string[] = [];
  const logged = (task.logLines ?? []).map((line) => line.trim()).filter(Boolean);
  if (logged.length > 0) {
    lines.push(logged[logged.length - 1]);
  } else {
    const step = task.step?.trim() || "";
    if (step) lines.push(step);
  }
  const post = task.currentTitle?.trim() || task.currentUrl?.trim() || "";
  if (post) lines.push(post);
  return lines;
}

export function TaskManagerPanel() {
  const { tasks, dismissTask, openTask, restartAutoSeo } = useTaskManager();
  const { sites } = useWordPressSites();
  const { activeTeam, refreshTasksWorkspace } = useTeam();
  const { user } = useAuth();
  const [siteFilter, setSiteFilter] = useState(AGENT_RUNS_ALL_SITES_ID);
  const [kindFilter, setKindFilter] = useState(KIND_ALL);
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null);
  const [completingId, setCompletingId] = useState<string | null>(null);
  const [completeErrorById, setCompleteErrorById] = useState<Record<string, string>>({});

  const siteNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const site of sites) {
      map.set(site.id, wordpressSiteMenuDisplayName(site));
    }
    return map;
  }, [sites]);

  const handleMarkComplete = useCallback(
    async (taskId: string) => {
      if (!activeTeam?.id || completingId) return;
      setCompletingId(taskId);
      setCompleteErrorById((prev) => {
        const next = { ...prev };
        delete next[taskId];
        return next;
      });
      try {
        const result = await syncWorkspaceTaskComplete({
          teamId: activeTeam.id,
          taskId,
          assigneeUserId: user?.id,
          siteNameById,
        });
        if (!result.ok) {
          setCompleteErrorById((prev) => ({
            ...prev,
            [taskId]: result.error ?? "Could not mark complete.",
          }));
          return;
        }
        void refreshTasksWorkspace();
      } finally {
        setCompletingId(null);
      }
    },
    [activeTeam?.id, completingId, refreshTasksWorkspace, siteNameById, user?.id],
  );

  const siteFilterOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const task of tasks) {
      if (!task.siteId?.trim()) continue;
      counts.set(task.siteId.trim(), (counts.get(task.siteId.trim()) ?? 0) + 1);
    }
    const options = [
      { id: AGENT_RUNS_ALL_SITES_ID, label: "All clients", activeCount: tasks.length },
    ];
    for (const site of sites) {
      const count = counts.get(site.id) ?? 0;
      if (count === 0 && !tasks.some((task) => task.siteId === site.id)) continue;
      options.push({
        id: site.id,
        label: wordpressSiteMenuDisplayName(site),
        activeCount: count,
      });
    }
    for (const [siteId, count] of counts) {
      if (options.some((opt) => opt.id === siteId)) continue;
      options.push({ id: siteId, label: siteId, activeCount: count });
    }
    return options;
  }, [sites, tasks]);

  const kindOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const task of tasks) {
      const key = task.kind.trim() || "task";
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return [
      { value: KIND_ALL, label: `All kinds (${tasks.length})` },
      ...Array.from(counts.entries())
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([kind, count]) => ({
          value: kind,
          label: `${kindLabel(kind)} (${count})`,
        })),
    ];
  }, [tasks]);

  const filteredTasks = useMemo(() => {
    return tasks.filter((task) => {
      if (siteFilter !== AGENT_RUNS_ALL_SITES_ID && task.siteId !== siteFilter) return false;
      if (kindFilter !== KIND_ALL && task.kind !== kindFilter) return false;
      return true;
    });
  }, [tasks, siteFilter, kindFilter]);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="agent-runs-body">
        <div className="agent-runs-list">
          <div className="agent-runs-site-picker">
            <div className="agent-runs-site-picker-row" style={PICKER_ROW_STYLE}>
              <AgentRunsHeaderSiteFilter
                value={siteFilter}
                options={siteFilterOptions}
                onChange={(next) => {
                  setSiteFilter(next);
                  setExpandedTaskId(null);
                }}
              />
              <span className="agent-runs-site-picker-row__divider" aria-hidden />
              <div
                className={cn(
                  "agent-runs-bucket-select-slot agent-runs-site-picker-row__tabs flex-none self-center",
                  KIND_SELECT_SLOT.className,
                )}
                style={KIND_SELECT_SLOT.style}
              >
                <SelectField
                  placeholder="Task kinds"
                  value={kindFilter}
                  onValueChange={(next) => {
                    setKindFilter(next);
                    setExpandedTaskId(null);
                  }}
                  options={kindOptions}
                  width="full"
                />
              </div>
            </div>
          </div>

          {filteredTasks.length === 0 ? null : (
            <div className="agent-runs-client-group">
              <div className="agent-runs-bucket-group__runs">
                {filteredTasks.map((task, index) => {
                  const terminal = isWorkspaceTaskTerminal(task.status);
                  const expanded = expandedTaskId === task.id;
                  const siteLabel = task.siteId
                    ? (siteNameById.get(task.siteId) ?? task.siteId)
                    : "Unassigned";
                  const isActive = task.status === "running";
                  const drawerId = `workspace-task-drawer-${task.id}`;
                  const statusLines = taskStatusLines(task);
                  const toggle = () => setExpandedTaskId(expanded ? null : task.id);
                  const handleRowClick = (e: MouseEvent<HTMLDivElement>) => {
                    if ((e.target as HTMLElement).closest("button, a")) return;
                    toggle();
                  };
                  return (
                    <div key={task.id} className={CONTENT_OPTIMIZER_MULTI_SITE_ROW_STACK_CLASS}>
                      <div
                        className={cn(
                          TASK_CARD_ROW_CLASS,
                          contentOptimizerRowStripeClass(index, { isActiveOptimize: isActive }),
                          expanded && "agent-runs-card__row--expanded",
                        )}
                        role="button"
                        tabIndex={0}
                        aria-expanded={expanded}
                        aria-controls={drawerId}
                        onClick={handleRowClick}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            toggle();
                          }
                        }}
                      >
                        <span
                          className={cn(
                            "agent-runs-card__chevron inline-flex",
                            expanded && "rotate-180",
                          )}
                        >
                          <Button
                            size="icon"
                            icon={ChevronDown}
                            variant="quiet"
                            aria-label={expanded ? "Collapse details" : "Expand details"}
                            onClick={(e) => {
                              e.stopPropagation();
                              toggle();
                            }}
                          />
                        </span>
                        <div className="agent-runs-card__lead">
                          <div className="agent-runs-card__title">{task.title}</div>
                          <span className="agent-runs-card__hint flex flex-col gap-0.5" aria-live="polite">
                            {statusLines.length > 0 ? (
                              statusLines.map((line) => (
                                <span key={line} className="block truncate">
                                  {line}
                                </span>
                              ))
                            ) : (
                              <span className="block">{"\u00a0"}</span>
                            )}
                          </span>
                        </div>
                        <span className="agent-runs-card__status-end">
                          <span className={statusClass(task.status)}>{STATUS_LABELS[task.status]}</span>
                        </span>
                        <div className="flex min-h-8 min-w-[9.5rem] items-center justify-end">
                          {task.kind === "auto_seo" &&
                          (task.status === "error" || task.status === "cancelled") ? (
                            <Button
                              type="button"
                              variant="run"
                              onClick={(e) => {
                                e.stopPropagation();
                                restartAutoSeo(task.id);
                              }}
                            >
                              Restart Auto SEO
                            </Button>
                          ) : (
                            <span className="invisible min-w-[9.5rem] text-base" aria-hidden>
                              Restart Auto SEO
                            </span>
                          )}
                        </div>
                        <Button
                          size="icon"
                          icon={Check}
                          variant="quiet"
                          pressed={task.status === "done"}
                          disabled={completingId === task.id || !activeTeam?.id}
                          aria-label={
                            task.status === "done"
                              ? `Sync completed task ${task.title}`
                              : `Mark complete ${task.title}`
                          }
                          title={
                            completeErrorById[task.id] ??
                            (task.status === "done" ? "Synced complete" : "Mark complete")
                          }
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleMarkComplete(task.id);
                          }}
                        />
                        <Button
                          size="icon"
                          icon={X}
                          variant="quiet"
                          aria-label={
                            terminal ? `Dismiss task ${task.title}` : `Cancel task ${task.title}`
                          }
                          onClick={(e) => {
                            e.stopPropagation();
                            dismissTask(task.id);
                          }}
                        />
                      </div>

                      <div
                        id={drawerId}
                        className={cn(
                          "agent-runs-card__drawer",
                          !expanded && "agent-runs-card__drawer--collapsed",
                        )}
                        ref={(el) => {
                          if (!el) return;
                          if (!expanded && el.contains(document.activeElement)) {
                            (document.activeElement as HTMLElement | null)?.blur();
                          }
                          el.inert = !expanded;
                        }}
                      >
                        <div className="agent-runs-card__drawer-inner">
                          <TaskManagerDetailsDrawer
                            task={task}
                            siteLabel={siteLabel}
                            onOpenStudio={() => openTask(task.id)}
                            onRestartAutoSeo={
                              task.kind === "auto_seo" ? () => restartAutoSeo(task.id) : undefined
                            }
                            onMarkComplete={() => void handleMarkComplete(task.id)}
                            isMarkingComplete={completingId === task.id}
                            markCompleteError={completeErrorById[task.id]}
                            markCompleteDisabled={!activeTeam?.id}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
