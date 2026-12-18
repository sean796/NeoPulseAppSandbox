import type { MouseEvent } from "react";
import { useEffect, useMemo, useState } from "react";
import { ChevronDown, X } from "lucide-react";
import { useTaskManager } from "@/contexts/task-manager-context";
import { useWordPressSites } from "@/hooks/use-wordpress-sites";
import { AgentRunsHeaderSiteFilter } from "@/components/agent-runs/AgentRunsHeaderSiteFilter";
import { AGENT_RUNS_ALL_SITES_ID } from "@/lib/agent-runs/agent-runs-site-filter";
import { wordpressSiteMenuDisplayName } from "@/lib/wordpress-site-display-name";
import {
  type WorkspaceTask,
  type WorkspaceTaskStatus,
} from "@/lib/task-manager/types";
import { Button, SelectField } from "@/ui";
import { splitAgentRunLogLabelUrl } from "@/lib/agent-runs/agent-run-log-format";
import { cn } from "@/lib/utils";
import {
  taskKindSelectSlotProps,
  taskPickerRowStyle,
} from "@/components/task-manager/task-kind-select-width";
import { TaskManagerDetailsDrawer } from "@/components/task-manager/TaskManagerDetailsDrawer";
import { appNavigate } from "@/lib/app-navigation";
import { propertyDashboardPath } from "@/lib/properties/property-dashboard-slug";
import { stripConnectedSiteTaskTitle } from "@/lib/tasks-connected-site-title";
import { OpenSidebarMark } from "@/components/integrations/wordpress/PropertyClientLowerPanels";
import { PROPERTY_CANDY_ICON_ROW_LIME_OPEN } from "@/components/integrations/wordpress/property-candy-icon-btn";
import {
  CONTENT_OPTIMIZER_MULTI_SITE_ROW_STACK_CLASS,
  contentOptimizerRowStripeClass,
} from "@/components/overview/overview-tab/overview-tab-content-constants";
import "@/components/agent-runs/agent-runs-theme.css";

/** Chevron, lead, status, plan arrow slot, dismiss X. Fixed slots = zero CLS. */
const TASK_CARD_ROW_CLASS =
  "agent-runs-card__row !grid-cols-[1.75rem_minmax(0,1fr)_auto_1.75rem_1.75rem]";
/** Auto SEO reserves an extra slot for Restart Auto SEO (zero CLS on fail). */
const TASK_CARD_ROW_AUTO_SEO_CLASS =
  "agent-runs-card__row !grid-cols-[1.75rem_minmax(0,1fr)_auto_minmax(9.5rem,auto)_1.75rem_1.75rem]";

const CREATOR_STUDIO_TASK_KINDS = new Set([
  "post_creator",
  "entity_page_creator",
  "entity_generator",
  "sap_generator",
]);

const OPTIMIZATION_STUDIO_TASK_KINDS = new Set([
  "auto_seo",
  "content_optimizer_bulk",
  "overview_pages_meta_batch",
]);

function taskHasStudio(task: WorkspaceTask): boolean {
  return OPTIMIZATION_STUDIO_TASK_KINDS.has(task.kind) || Boolean(task.restore?.sitemapSource);
}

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

function formatElapsed(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) return `${hrs}h ${String(mins).padStart(2, "0")}m`;
  if (mins > 0) return `${mins}m ${String(secs).padStart(2, "0")}s`;
  return `${secs}s`;
}

/** Active step on one line; current post/doc link on its own line. */
function taskStatusLines(task: WorkspaceTask): string[] {
  const lines: string[] = [];
  const entries = (task.stepEntries ?? []).filter((entry) => entry.label.trim().length > 0);
  const activeEntry =
    [...entries].reverse().find((entry) => entry.status === "running") ?? entries[entries.length - 1];
  const logged = (task.logLines ?? []).map((line) => line.trim()).filter(Boolean);
  const primaryStep =
    task.step?.trim() ||
    activeEntry?.label.trim() ||
    (logged.length > 0 ? logged[logged.length - 1] : "");
  if (primaryStep) lines.push(primaryStep);
  const post = task.currentTitle?.trim() || task.currentUrl?.trim() || "";
  if (post && post !== primaryStep) lines.push(post);
  return lines;
}

export function TaskManagerPanel() {
  const { tasks, dismissTask, openTask, restartAutoSeo } = useTaskManager();
  const { sites } = useWordPressSites();
  const [siteFilter, setSiteFilter] = useState(AGENT_RUNS_ALL_SITES_ID);
  const [kindFilter, setKindFilter] = useState(KIND_ALL);
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null);
  const hasRunning = useMemo(() => tasks.some((task) => task.status === "running"), [tasks]);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!hasRunning) return;
    setNowMs(Date.now());
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [hasRunning]);

  const { siteById, siteNameById } = useMemo(() => {
    const byId = new Map<string, (typeof sites)[number]>();
    const names = new Map<string, string>();
    for (const site of sites) {
      byId.set(site.id, site);
      names.set(site.id, wordpressSiteMenuDisplayName(site));
    }
    return { siteById: byId, siteNameById: names };
  }, [sites]);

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
    <div className="flex h-full min-h-0 flex-col px-4 py-3.5">
      <div className="agent-runs-body">
        <div className="agent-runs-list">
          <div className="agent-runs-site-picker">
            <div className="agent-runs-site-picker-row task-manager-site-picker-row" style={PICKER_ROW_STYLE}>
              <AgentRunsHeaderSiteFilter
                value={siteFilter}
                options={siteFilterOptions}
                onChange={(next) => {
                  setSiteFilter(next);
                  setExpandedTaskId(null);
                }}
                className="task-manager-candy-filter rounded-full"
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
                  const expanded = expandedTaskId === task.id;
                  const site = task.siteId ? siteById.get(task.siteId) : undefined;
                  const resolvedSiteName = task.siteId
                    ? (siteNameById.get(task.siteId) ?? task.siteId)
                    : "";
                  const siteLabel = resolvedSiteName || "Unassigned";
                  const rawTaskName = task.taskName?.trim() || "";
                  const cleanTaskName = rawTaskName
                    ? stripConnectedSiteTaskTitle(resolvedSiteName, rawTaskName)
                    : "";
                  const primaryTitle = cleanTaskName || task.title;
                  const recipeTag =
                    cleanTaskName && task.title.trim().toLowerCase() !== cleanTaskName.toLowerCase()
                      ? task.title.trim()
                      : "";
                  const stepCount =
                    task.stepEntries?.length ?? task.logLines?.length ?? 0;
                  const stepTag = stepCount > 0 ? `Step ${stepCount}` : "";
                  const elapsedTag =
                    task.status === "running"
                      ? formatElapsed(nowMs - (task.startedAt ?? task.createdAt))
                      : "";
                  const metaLine = [resolvedSiteName, recipeTag, stepTag, elapsedTag]
                    .filter(Boolean)
                    .join(" · ");
                  const planRoute = CREATOR_STUDIO_TASK_KINDS.has(task.kind) ? "creator_studio" : "";
                  const planHref =
                    site && cleanTaskName && (task.sourceTaskId ?? 0) > 0
                      ? `${propertyDashboardPath(site)}?plan=${encodeURIComponent(cleanTaskName)}${
                          planRoute ? `&route=${planRoute}` : ""
                        }`
                      : "";
                  const isAutoSeo = task.kind === "auto_seo";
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
                          isAutoSeo ? TASK_CARD_ROW_AUTO_SEO_CLASS : TASK_CARD_ROW_CLASS,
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
                          <div className="agent-runs-card__title">{primaryTitle}</div>
                          {metaLine ? (
                            <span className="block truncate text-base tabular-nums text-zinc-400">
                              {metaLine}
                            </span>
                          ) : null}
                          <span className="agent-runs-card__hint flex flex-col gap-0.5" aria-live="polite">
                            {statusLines.length > 0 ? (
                              statusLines.map((line) => {
                                const parts = splitAgentRunLogLabelUrl(line);
                                const docHref =
                                  !parts && task.currentUrl && line === (task.currentTitle || task.currentUrl)
                                    ? task.currentUrl
                                    : "";
                                return (
                                  <span key={line} className="block truncate">
                                    {parts ? (
                                      <>
                                        {parts.before}
                                        <a
                                          href={parts.url}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="text-semantic-analysis-foreground underline"
                                          onClick={(event) => event.stopPropagation()}
                                        >
                                          {parts.url}
                                        </a>
                                        {parts.after}
                                      </>
                                    ) : docHref ? (
                                      <a
                                        href={docHref}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="text-semantic-analysis-foreground underline"
                                        onClick={(event) => event.stopPropagation()}
                                      >
                                        {line}
                                      </a>
                                    ) : (
                                      line
                                    )}
                                  </span>
                                );
                              })
                            ) : (
                              <span className="block">{"\u00a0"}</span>
                            )}
                          </span>
                        </div>
                        <span className="agent-runs-card__status-end">
                          <span className={statusClass(task.status)}>{STATUS_LABELS[task.status]}</span>
                        </span>
                        {isAutoSeo ? (
                          <div className="flex min-h-8 min-w-[9.5rem] items-center justify-end">
                            {task.status === "error" || task.status === "cancelled" ? (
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
                        ) : null}
                        {planHref ? (
                          <a
                            href={planHref}
                            title="Open plan"
                            aria-label={`Open plan for ${cleanTaskName}`}
                            className={PROPERTY_CANDY_ICON_ROW_LIME_OPEN}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
                                return;
                              }
                              e.preventDefault();
                              appNavigate(planHref, { replace: false });
                            }}
                          >
                            <OpenSidebarMark />
                          </a>
                        ) : (
                          <span className="h-7 w-7 shrink-0" aria-hidden />
                        )}
                        <Button
                          size="icon"
                          icon={X}
                          variant="quiet"
                          aria-label={`Delete task ${primaryTitle}`}
                          title="Delete task"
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
                            onOpenStudio={
                              taskHasStudio(task) ? () => openTask(task.id) : undefined
                            }
                            onRestartAutoSeo={
                              task.kind === "auto_seo" ? () => restartAutoSeo(task.id) : undefined
                            }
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
