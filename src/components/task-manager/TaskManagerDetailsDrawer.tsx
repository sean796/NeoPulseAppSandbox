import { AgentRunProgressLog } from "@/components/agent-runs/AgentRunProgressLog";
import {
  CONTENT_OPTIMIZER_ACTIVE_ROW_HIGHLIGHT_CLASS,
  CONTENT_OPTIMIZER_ACTIVE_ROW_TEXT_CLASS,
  CONTENT_OPTIMIZER_MULTI_SITE_ROW_STACK_CLASS,
  contentOptimizerRowStripeClass,
} from "@/components/overview/overview-tab/overview-tab-content-constants";
import { WorkspaceDetailsLiveMessage } from "@/components/shared/WorkspaceDetailsStack";
import type { AgentRunLogTimelineRow } from "@/lib/agent-runs/agent-run-log-format";
import { isAgentRunNodeDiagnosticLabel } from "@/lib/agent-runs/agent-run-display";
import { formatAgentRunTimeOnly } from "@/lib/edmonton-time";
import {
  isWorkspaceTaskTerminal,
  type WorkspaceTask,
} from "@/lib/task-manager/types";
import { cn } from "@/lib/utils";
import { Button } from "@/ui";

type TaskManagerDetailsDrawerProps = {
  task: WorkspaceTask;
  siteLabel: string;
  onOpenStudio?: () => void;
  onRestartAutoSeo?: () => void;
};

function timelineRowsForTask(task: WorkspaceTask, siteLabel: string): AgentRunLogTimelineRow[] {
  const rows: AgentRunLogTimelineRow[] = [];
  const started = formatAgentRunTimeOnly(new Date(task.createdAt).toISOString());
  const updated = formatAgentRunTimeOnly(new Date(task.updatedAt).toISOString());
  const terminal = isWorkspaceTaskTerminal(task.status);
  const pct =
    typeof task.progress === "number" && Number.isFinite(task.progress)
      ? `${Math.round(task.progress)}%`
      : null;

  rows.push({
    key: `${task.id}-started`,
    timeLabel: started,
    label: siteLabel ? `Started · ${siteLabel}` : "Started",
    status: "done",
  });

  if (task.restore?.sitemapSource) {
    rows.push({
      key: `${task.id}-source`,
      timeLabel: started,
      label: `Source: ${task.restore.sitemapSource}`,
      status: "done",
    });
  }

  const structured = (task.stepEntries ?? []).filter(
    (entry) => entry.label.trim().length > 0 && !isAgentRunNodeDiagnosticLabel(entry.label),
  );
  const logged = (task.logLines ?? []).filter(
    (line) => line.trim().length > 0 && !isAgentRunNodeDiagnosticLabel(line),
  );
  if (structured.length > 0) {
    structured.forEach((entry, index) => {
      const isLast = index === structured.length - 1;
      const entryStatus =
        entry.status === "error"
          ? "error"
          : !terminal && entry.status === "running"
            ? "running"
            : "done";
      rows.push({
        key: `${task.id}-${entry.key || index}`,
        timeLabel: entry.at ? formatAgentRunTimeOnly(entry.at) : updated,
        label: entry.label,
        status: entryStatus,
        isActive: !terminal && (entryStatus === "running" || isLast),
      });
    });
  } else if (logged.length > 0) {
    logged.forEach((line, index) => {
      const isLast = index === logged.length - 1;
      const isErr =
        line.toLowerCase().includes("fail") || line.toLowerCase().includes("not confirmed");
      rows.push({
        key: `${task.id}-log-${index}`,
        timeLabel: updated,
        label: line,
        status: isErr ? "error" : !terminal && isLast ? "running" : "done",
        isActive: !terminal && isLast && !isErr,
      });
    });
  } else if ((task.step?.trim() && !isAgentRunNodeDiagnosticLabel(task.step)) || pct) {
    rows.push({
      key: `${task.id}-step`,
      timeLabel: updated,
      label: (task.step?.trim() && !isAgentRunNodeDiagnosticLabel(task.step) ? task.step.trim() : "") || pct || "",
      status: terminal ? (task.status === "done" ? "done" : "error") : "running",
      isActive: !terminal,
    });
  }

  if (task.status === "done") {
    rows.push({
      key: `${task.id}-done`,
      timeLabel: updated,
      label: "Completed",
      status: "done",
    });
  } else if (task.status === "cancelled") {
    rows.push({
      key: `${task.id}-cancelled`,
      timeLabel: updated,
      label: task.errorMessage?.trim() || "Cancelled",
      status: "error",
    });
  } else if (task.status === "error") {
    rows.push({
      key: `${task.id}-error`,
      timeLabel: updated,
      label: task.errorMessage?.trim() || "Failed",
      status: "error",
    });
  }

  return rows.slice(-20);
}

/** Agents-style drawer: current post + Studio action, then progress log. */
export function TaskManagerDetailsDrawer({
  task,
  siteLabel,
  onOpenStudio,
  onRestartAutoSeo,
}: TaskManagerDetailsDrawerProps) {
  const isRunning = task.status === "running";
  const showError = Boolean(task.errorMessage?.trim()) && task.status === "error";
  const showRestart =
    Boolean(onRestartAutoSeo) &&
    task.kind === "auto_seo" &&
    (task.status === "error" || task.status === "cancelled");
  let stripeIndex = 0;
  const rows = timelineRowsForTask(task, siteLabel);
  const currentUrl = task.currentUrl?.trim() || "";
  const currentLabel = task.currentTitle?.trim() || currentUrl;
  const showHeaderRow = Boolean(currentUrl || showRestart || onOpenStudio);

  return (
    <div className={CONTENT_OPTIMIZER_MULTI_SITE_ROW_STACK_CLASS}>
      {showError ? (
        <WorkspaceDetailsLiveMessage message={task.errorMessage!.trim()} stripeIndex={stripeIndex++} />
      ) : null}

      {showHeaderRow ? (
        <div
          className={cn(
            contentOptimizerRowStripeClass(stripeIndex++, { isActiveOptimize: isRunning }),
            isRunning && CONTENT_OPTIMIZER_ACTIVE_ROW_HIGHLIGHT_CLASS,
          )}
        >
          <div className="flex min-h-[2.75rem] w-full flex-row flex-wrap items-center gap-2 border-0 px-2.5 py-2 sm:px-3">
            {currentUrl ? (
              <a
                href={currentUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={cn(
                  "min-w-0 flex-1 truncate text-base font-semibold underline",
                  isRunning
                    ? CONTENT_OPTIMIZER_ACTIVE_ROW_TEXT_CLASS
                    : "text-semantic-analysis-foreground hover:text-semantic-analysis-foreground",
                )}
                onClick={(e) => e.stopPropagation()}
                title={currentLabel}
              >
                {currentLabel}
              </a>
            ) : null}
            {showRestart ? (
              <Button
                type="button"
                variant="run"
                onClick={(e) => {
                  e.stopPropagation();
                  onRestartAutoSeo?.();
                }}
              >
                Restart Auto SEO
              </Button>
            ) : null}
            {onOpenStudio ? (
              <Button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenStudio();
                }}
              >
                Open studio
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}

      <div className={contentOptimizerRowStripeClass(stripeIndex++)}>
        <div className="border-0 py-1 px-2.5 sm:px-3">
          <AgentRunProgressLog rows={rows} withSeparators className="max-h-[70vh]" />
        </div>
      </div>
    </div>
  );
}
