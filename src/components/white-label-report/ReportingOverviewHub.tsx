import { useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  AlertCircle,
  ArrowUpRight,
  ChartColumn,
  Check,
  ClipboardList,
  LayoutGrid,
  Link2,
  MessageSquare,
  NotebookPen,
  RefreshCw,
  Wand2,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { Button, Checkbox, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/ui";
import { GoogleDriveBrandIcon } from "@/components/shared/GoogleDriveBrandIcon";
import { DASHBOARD_LIST_CHECKBOX_CLASS } from "@/components/shared/workspace-checkbox-styles";
import { useTeam } from "@/contexts/TeamContext";
import { AgentRunsContext } from "@/contexts/agent-runs-react-context";
import { pulseAssigneeIds } from "@/lib/chat-neo-pulse";
import { buildPriorityFixExecution } from "@/lib/reporting/build-priority-fix-execution";
import {
  correlateTaskStat,
  createProjectTask,
  createTaskProject,
  deleteTask,
  fetchAllTeamTasks,
  fetchTaskProjects,
  updateTask,
  type TeamTask,
} from "@/lib/tasks-api";
import {
  isWhiteLabelOk,
  issueWhiteLabelShareLink,
} from "@/lib/white-label-report/white-label-report-api";
import {
  baselineClientCards,
  fetchWeeklySummaryMetrics,
  type WeeklySummaryMetrics,
} from "@/lib/task-summary-email/task-summary-email-metrics";
import {
  aiDeltaPill,
  comparisonBarWidths,
  formatAddedMonth,
  formatCount,
  gaugeWidthPct,
  seasonLabelPill,
  sessionsDeltaPill,
  type DeltaPill,
} from "@/lib/task-summary-email/task-summary-email-card-html";
import {
  toneMeta,
  type TaskSummaryClientCard as ClientCard,
  type TaskSummaryHighlightTone as CardTone,
} from "@/lib/task-summary-email/task-summary-email-types";
import { TaskSummaryPortfolioBar } from "@/components/manager/tasks/summary/TaskSummaryClientCard";
import {
  computeReportingMetricsFingerprint,
  getOrGenerateReportingOverviewBrief,
  readDonePriorityFixesBySite,
  writeDonePriorityFixesBySite,
  type DonePriorityFixesBySite,
  readCachedReportingOverviewBrief,
  readCachedReportingOverviewSnapshot,
  readLatestCachedReportingOverviewBrief,
  refreshSitePriorityFixes,
  writeCachedReportingOverviewBrief,
  writeCachedReportingOverviewSnapshot,
  type ClientMeetingNotes,
  type PriorityFix,
  type ReportingOverviewBriefResult,
} from "@/lib/reporting/reporting-overview-brief";
import { ClientMeetingNotesDrawer } from "@/components/white-label-report/ClientMeetingNotesDrawer";
import { readCachedFixPlan, type DetailedFixPlan } from "@/lib/reporting/reporting-fix-plan";
import {
  fetchRollbackCandidates,
  recordSeoOutcomeBaseline,
  type SeoRollbackCandidate,
} from "@/lib/reporting/reporting-outcomes-api";
import {
  formatDetailedPlanForTask,
  PriorityFixPlanModal,
  type SelectedFixModalTarget,
} from "@/components/white-label-report/PriorityFixPlanModal";
import { ReportingStudioSplashOverlay } from "@/components/white-label-report/ReportingStudioSplashOverlay";
import {
  GoogleNewsReportSection,
  PulseChangelogSection,
} from "@/components/white-label-report/ReportingOverviewExtraSections";
import {
  fetchGoogleSeoArchive,
  type GoogleSeoArchiveEntry,
} from "@/lib/google-seo-updates/google-seo-live-prompt";
import { selectLatestGoogleSeoEntryForSummary } from "@/lib/task-summary-email/task-summary-email-seo-updates";
import { fetchChangelogArchive } from "@/lib/changelog/changelog-api";
import { selectChangelogEntriesForSummary } from "@/lib/task-summary-email/task-summary-email-changelog";
import type { TaskSummaryChangelogEntry } from "@/lib/task-summary-email/task-summary-email-types";
import {
  fetchReportingOverviewShare,
  issueReportingOverviewShareLink,
  type MonthlyEditorialSummary,
} from "@/lib/reporting/reporting-overview-share-api";

type ReportingOverviewHubProps = {
  onSelectSite?: (siteId: string) => void;
  shareToken?: string;
};

type PriorityFilter = "all" | CardTone;
type OverviewSortKey = "priority" | "drop" | "growth" | "ai" | "name";

const TONE_PRIORITY_RANK: Record<CardTone, number> = {
  declining: 0,
  warming: 1,
  neutral: 2,
  improving: 3,
};

const FILTER_ORDER: PriorityFilter[] = ["all", "declining", "warming", "neutral", "improving"];

function sortOverviewCards(cards: ClientCard[], sortBy: OverviewSortKey): ClientCard[] {
  return [...cards].sort((a, b) => {
    if (sortBy === "priority") {
      const rankDiff = TONE_PRIORITY_RANK[a.tone] - TONE_PRIORITY_RANK[b.tone];
      if (rankDiff !== 0) return rankDiff;
      const pctA = a.metrics.sessionsMonthlyPct;
      const pctB = b.metrics.sessionsMonthlyPct;
      if (a.tone === "improving") {
        if (pctA !== null && pctB !== null && pctA !== pctB) return pctB - pctA;
      } else if (pctA !== null && pctB !== null && pctA !== pctB) {
        return pctA - pctB;
      }
      return a.name.localeCompare(b.name);
    }
    if (sortBy === "drop") {
      const pctA = a.metrics.sessionsMonthlyPct ?? Number.POSITIVE_INFINITY;
      const pctB = b.metrics.sessionsMonthlyPct ?? Number.POSITIVE_INFINITY;
      if (pctA !== pctB) return pctA - pctB;
      return a.name.localeCompare(b.name);
    }
    if (sortBy === "growth") {
      const pctA = a.metrics.sessionsMonthlyPct ?? Number.NEGATIVE_INFINITY;
      const pctB = b.metrics.sessionsMonthlyPct ?? Number.NEGATIVE_INFINITY;
      if (pctA !== pctB) return pctB - pctA;
      return a.name.localeCompare(b.name);
    }
    if (sortBy === "ai") {
      const aiA = a.metrics.aiVisibilityPct ?? -1;
      const aiB = b.metrics.aiVisibilityPct ?? -1;
      if (aiA !== aiB) return aiB - aiA;
      return a.name.localeCompare(b.name);
    }
    return a.name.localeCompare(b.name);
  });
}

function MetricPill({ pill }: { pill: DeltaPill | null }) {
  if (!pill) return null;
  return (
    <span
      className="shrink-0 rounded-full px-2.5 py-0.5 text-base font-bold tabular-nums whitespace-nowrap"
      style={{ background: pill.bg, color: pill.fg }}
    >
      {pill.label}
    </span>
  );
}

function BriefBulletCard({
  title,
  accent,
  items,
  emptyLabel,
  loading,
}: {
  title: string;
  accent: string;
  items: string[];
  emptyLabel: string;
  loading: boolean;
}) {
  return (
    <section
      className="flex min-h-[168px] flex-col bg-zinc-900/60 px-5 py-4"
      style={{ borderTop: `2px solid ${accent}` }}
    >
      <div className="mb-1 flex items-center justify-between gap-2 border-b border-zinc-800/80 pb-3">
        <h3
          className="text-base font-semibold uppercase tracking-wider"
          style={{ color: accent }}
        >
          {title}
        </h3>
        {!loading && items.length > 0 ? (
          <span className="text-base font-medium tabular-nums text-zinc-500">
            {items.length}
          </span>
        ) : null}
      </div>
      {loading ? (
        <div className="divide-y divide-zinc-800/70">
          <div className="space-y-2 py-3 first:pt-2">
            <div className="h-4 w-28 animate-pulse bg-zinc-800/80" />
            <div className="h-4 w-full animate-pulse bg-zinc-800/50" />
          </div>
          <div className="space-y-2 py-3">
            <div className="h-4 w-32 animate-pulse bg-zinc-800/80" />
            <div className="h-4 w-5/6 animate-pulse bg-zinc-800/50" />
          </div>
          <div className="space-y-2 py-3 last:pb-0">
            <div className="h-4 w-24 animate-pulse bg-zinc-800/80" />
            <div className="h-4 w-11/12 animate-pulse bg-zinc-800/50" />
          </div>
        </div>
      ) : items.length === 0 ? (
        <p className="py-3 text-base text-muted-foreground">
          {emptyLabel}
        </p>
      ) : (
        <ul className="divide-y divide-zinc-800/70">
          {items.map((item, idx) => {
            const colonIdx = item.indexOf(":");
            const hasLeadIn = colonIdx > 0 && colonIdx < 48;
            const lead = hasLeadIn ? item.slice(0, colonIdx).trim() : null;
            const body = hasLeadIn ? item.slice(colonIdx + 1).trim() : item;
            return (
              <li
                key={`${title}-${idx}`}
                className="py-3 first:pt-2 last:pb-0"
              >
                {lead ? (
                  <>
                    <div className="flex items-center gap-2">
                      <span
                        className="h-1.5 w-1.5 shrink-0 rounded-full"
                        style={{ background: accent }}
                        aria-hidden
                      />
                      <span className="text-base font-semibold text-white">
                        {lead}
                      </span>
                    </div>
                    <p className="mt-1 pl-3.5 text-base leading-relaxed text-zinc-400">
                      {body}
                    </p>
                  </>
                ) : (
                  <div className="flex items-start gap-2">
                    <span
                      className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full"
                      style={{ background: accent }}
                      aria-hidden
                    />
                    <p className="min-w-0 flex-1 text-base leading-relaxed text-zinc-400">
                      {body}
                    </p>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

type TaskState = "idle" | "saving" | "saved" | "error";

const ROUTE_META: Record<PriorityFix["route"], { label: string; color: string; Icon: LucideIcon }> = {
  neo_mcp: { label: "Neo MCP edit", color: "#22d3ee", Icon: Wrench },
  creator_studio: { label: "Creator Studio", color: "#f59e0b", Icon: MessageSquare },
};

type PriorityFixTaskRef = { id: number; status: string; docUrl?: string };

function priorityFixTaskTitle(siteName: string, fix: PriorityFix): string {
  return `${siteName}: ${fix.title}`.slice(0, 180);
}

async function resolvePriorityFixesProjectId(teamId: number, create: boolean): Promise<number | null> {
  const projects = await fetchTaskProjects(teamId);
  const existing = projects.find(
    (p) => !p.isAutomation && !p.sourceTemplateKeyword && p.title.trim().toLowerCase() === "priority fixes",
  );
  if (existing) return existing.id;
  if (!create) return null;
  const created = await createTaskProject(teamId, {
    title: "Priority Fixes",
    description: "Reporting Priority Fix execution tasks",
  });
  return created.ok && created.project ? created.project.id : null;
}

/** Title, then route icon and plan icon. Drive icon or wand is the same 1.75rem slot beside them. */
const PRIORITY_FIX_MAIN_GRID =
  "group grid min-w-0 grid-cols-[1.5rem_minmax(0,1fr)_1.75rem_1.75rem] items-center gap-x-2";

const PRIORITY_FIX_ICON_SLOT = "h-7 w-7 shrink-0 justify-self-end";
const PRIORITY_FIX_ICON_BTN =
  "inline-flex h-7 w-7 shrink-0 items-center justify-center justify-self-end rounded-full bg-zinc-900";

function PriorityFixShufflePlaceholder({ index, readOnly }: { index: number; readOnly: boolean }) {
  return (
    <li
      className={
        readOnly
          ? "grid w-full grid-cols-[minmax(0,1fr)_1.75rem] items-center gap-x-2 px-2 py-2"
          : "grid w-full grid-cols-[1.5rem_minmax(0,1fr)_1.75rem] items-center gap-x-2 px-2 py-2"
      }
      aria-busy="true"
      aria-label={`Shuffling priority fix ${index + 1}`}
    >
      {readOnly ? null : <span className="h-6 w-6 animate-pulse bg-zinc-800" />}
      <div className={readOnly ? "group grid min-w-0 grid-cols-[1.5rem_minmax(0,1fr)_1.75rem] items-center gap-x-2" : PRIORITY_FIX_MAIN_GRID}>
        <span className="h-6 w-6 animate-pulse bg-zinc-800" />
        <span className="block h-4 w-2/3 animate-pulse bg-zinc-800" />
        {readOnly ? null : <span className={`${PRIORITY_FIX_ICON_BTN} animate-pulse`} />}
        <span className={`${PRIORITY_FIX_ICON_BTN} animate-pulse`} />
      </div>
      <span className={`${PRIORITY_FIX_ICON_BTN} animate-pulse`} />
    </li>
  );
}

function PriorityFixRow({
  index,
  fix,
  siteName,
  taskState,
  done,
  docUrl,
  readOnly,
  onOpenPlan,
  onSend,
  onToggleDone,
}: {
  index: number;
  fix: PriorityFix;
  siteName: string;
  taskState: TaskState;
  done: boolean;
  docUrl?: string;
  readOnly: boolean;
  onOpenPlan: () => void;
  onSend: () => void;
  onToggleDone: (checked: boolean) => void;
}) {
  const route = ROUTE_META[fix.route];
  const RouteIcon = route.Icon;
  const titleClass = `min-w-0 truncate text-base font-medium leading-snug group-hover:text-primary ${
    done ? "text-zinc-500 line-through" : "text-white"
  }`;
  const planLabel = readOnly ? "View plan" : "Open plan";
  const rowGrid = readOnly
    ? "group grid min-w-0 grid-cols-[1.5rem_minmax(0,1fr)_1.75rem] items-center gap-x-2"
    : PRIORITY_FIX_MAIN_GRID;
  const main = (
    <>
      <span
        className={`inline-flex h-6 w-6 items-center justify-center text-base font-bold tabular-nums ${
          readOnly
            ? done
              ? "bg-[#84bd00] text-black"
              : "bg-zinc-900 text-[#22d3ee]"
            : "bg-zinc-900 text-[#22d3ee]"
        }`}
      >
        {readOnly && done ? <Check className="h-4 w-4 stroke-[3]" aria-hidden /> : index + 1}
      </span>
      <span className={titleClass}>{fix.title}</span>
      {readOnly ? null : (
        <span title={route.label} className={PRIORITY_FIX_ICON_BTN} style={{ color: route.color }}>
          <RouteIcon className="h-4 w-4" aria-hidden />
        </span>
      )}
      <span
        title={planLabel}
        className={`${PRIORITY_FIX_ICON_BTN} text-zinc-400 group-hover:text-zinc-200`}
      >
        <ClipboardList className="h-4 w-4" aria-hidden />
      </span>
    </>
  );
  if (readOnly) {
    return (
      <li className="grid w-full grid-cols-[minmax(0,1fr)_1.75rem] items-center gap-x-2 px-2 py-2 transition-colors hover:bg-zinc-900/60">
        <button
          type="button"
          onClick={onOpenPlan}
          aria-label={`Open detailed plan for fix ${index + 1} for ${siteName}. ${route.label}`}
          className={`${rowGrid} text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary`}
        >
          {main}
        </button>
        {docUrl ? (
          <a
            href={docUrl}
            target="_blank"
            rel="noopener noreferrer"
            title="Google Drive"
            aria-label={`Open Google Drive doc for fix ${index + 1} for ${siteName}`}
            className={`${PRIORITY_FIX_ICON_BTN} transition-colors hover:bg-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary`}
          >
            <GoogleDriveBrandIcon />
          </a>
        ) : (
          <span className={PRIORITY_FIX_ICON_SLOT} aria-hidden />
        )}
      </li>
    );
  }
  return (
    <li className="grid w-full grid-cols-[1.5rem_minmax(0,1fr)_1.75rem] items-center gap-x-2 px-2 py-2 transition-colors hover:bg-zinc-900/60">
      <Checkbox
        checked={done}
        onCheckedChange={(checked) => onToggleDone(checked === true)}
        aria-label={`Mark priority fix ${index + 1} for ${siteName} done in Tasks`}
        className={`justify-self-center ${DASHBOARD_LIST_CHECKBOX_CLASS}`}
      />
      <button
        type="button"
        onClick={onOpenPlan}
        aria-label={`Open detailed plan for fix ${index + 1} for ${siteName}. ${route.label}`}
        className={`${rowGrid} text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary`}
      >
        {main}
      </button>
      <button
        type="button"
        disabled={taskState === "saving"}
        aria-busy={taskState === "saving"}
        onClick={onSend}
        title="Start in Task Manager"
        aria-label={`Start priority fix ${index + 1} for ${siteName} in Task Manager`}
        className={`${PRIORITY_FIX_ICON_BTN} transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50 ${
          taskState === "error"
            ? "text-[#ef4444] hover:bg-zinc-800"
            : "text-zinc-400 hover:bg-zinc-800 hover:text-[#22d3ee]"
        }`}
      >
        <Wand2 className="h-4 w-4" aria-hidden />
      </button>
    </li>
  );
}

const CARD_ACTION_PILL =
  "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-zinc-900 pl-1 pr-2.5 text-base font-medium text-zinc-100 transition-colors hover:bg-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50";

const CARD_ACTION_DISC = "inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full";

function CardSurfaceHit({
  onSelect,
  reportUrl,
  className,
  children,
}: {
  onSelect?: () => void;
  reportUrl?: string | null;
  className: string;
  children: ReactNode;
}) {
  if (onSelect) {
    return (
      <button type="button" onClick={onSelect} className={className}>
        {children}
      </button>
    );
  }
  if (reportUrl) {
    return (
      <a href={reportUrl} target="_blank" rel="noopener noreferrer" className={className}>
        {children}
      </a>
    );
  }
  return <div className={className}>{children}</div>;
}

function ReportCardActions({
  reportUrl,
  reportShareState,
  onCopyReportShare,
  showMeetingNotes,
  onOpenMeetingNotes,
  siteName,
}: {
  reportUrl?: string | null;
  reportShareState: "idle" | "busy" | "copied" | "error";
  onCopyReportShare?: () => void;
  showMeetingNotes: boolean;
  onOpenMeetingNotes: () => void;
  siteName: string;
}) {
  if (!reportUrl && !onCopyReportShare && !showMeetingNotes) return null;
  const shareLabel =
    reportShareState === "copied" ? "Link copied" : reportShareState === "error" ? "Copy failed" : "Share report";
  const shareCopied = reportShareState === "copied";
  return (
    <div className="flex shrink-0 items-center gap-1.5">
      {reportUrl ? (
        <a
          href={reportUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Open report for ${siteName}`}
          className={`${CARD_ACTION_PILL} w-[6.75rem]`}
        >
          <span className={`${CARD_ACTION_DISC} bg-[#84bd00] text-black`}>
            <ChartColumn className="h-3.5 w-3.5" aria-hidden />
          </span>
          Report
        </a>
      ) : null}
      {onCopyReportShare ? (
        <button
          type="button"
          disabled={reportShareState === "busy"}
          onClick={onCopyReportShare}
          aria-label={`Copy client report share link for ${siteName}`}
          className={`${CARD_ACTION_PILL} w-[10rem]`}
        >
          <span
            className={`${CARD_ACTION_DISC} ${shareCopied ? "bg-[#84bd00] text-black" : "bg-[#22d3ee] text-black"}`}
          >
            {shareCopied ? (
              <Check className="h-3.5 w-3.5 stroke-[3]" aria-hidden />
            ) : (
              <Link2 className="h-3.5 w-3.5" aria-hidden />
            )}
          </span>
          <span className="truncate">{shareLabel}</span>
        </button>
      ) : null}
      {showMeetingNotes ? (
        <button
          type="button"
          onClick={onOpenMeetingNotes}
          aria-label={`Open meeting notes for ${siteName}`}
          className={`${CARD_ACTION_PILL} w-[10.75rem]`}
        >
          <span className={`${CARD_ACTION_DISC} bg-[#f59e0b] text-black`}>
            <NotebookPen className="h-3.5 w-3.5" aria-hidden />
          </span>
          Meeting Notes
        </button>
      ) : null}
    </div>
  );
}

function OverviewSiteCard({
  card,
  fixes,
  taskStateByKey,
  taskByTitle,
  refreshingFixes,
  refreshError,
  readOnly,
  reportUrl,
  reportShareState,
  monthlyEditorial,
  onSelect,
  onOpenPlan,
  onSendToTasks,
  onToggleDone,
  onRefreshFixes,
  onOpenMeetingNotes,
  onCopyReportShare,
}: {
  card: ClientCard;
  fixes: PriorityFix[];
  taskStateByKey: Record<string, TaskState>;
  taskByTitle: Record<string, PriorityFixTaskRef>;
  refreshingFixes: boolean;
  refreshError: string | null;
  readOnly: boolean;
  reportUrl?: string | null;
  reportShareState: "idle" | "busy" | "copied" | "error";
  monthlyEditorial?: MonthlyEditorialSummary | null;
  onSelect?: () => void;
  onOpenPlan: (target: SelectedFixModalTarget) => void;
  onSendToTasks: (
    taskKey: string,
    siteId: string,
    siteName: string,
    fix: PriorityFix,
    plan?: DetailedFixPlan | null,
  ) => void;
  onToggleDone: (taskKey: string, siteId: string, siteName: string, fix: PriorityFix, checked: boolean) => void;
  onRefreshFixes: () => void;
  onOpenMeetingNotes: () => void;
  onCopyReportShare?: () => void;
}) {
  const tone = toneMeta(card.tone);
  const {
    sessionsMonthly,
    sessionsMonthlyPrior,
    sessionsMonthlyPct,
    sessions7d,
    monthLabel,
    priorMonthLabel,
    addedDate,
    seasonLabel,
    aiVisibilityPct,
    aiVisibilityDelta,
  } = card.metrics;
  const nowLabel = monthLabel || "Last mo";
  const prevLabel = priorMonthLabel || "Prior";
  const sessionsHeading =
    monthLabel && priorMonthLabel
      ? `${monthLabel} vs ${priorMonthLabel} GA4 sessions`
      : "GA4 organic sessions";
  const addedLabel = card.tone === "warming" ? formatAddedMonth(addedDate) : null;
  const sessionsMeta = [
    sessions7d !== null ? `7d: ${formatCount(sessions7d)}` : null,
    addedLabel ? `Added ${addedLabel}` : null,
  ].filter(Boolean);
  const hasPrior =
    sessionsMonthly !== null && sessionsMonthlyPrior !== null && sessionsMonthlyPrior > 0;
  const bars =
    sessionsMonthly !== null
      ? hasPrior
        ? comparisonBarWidths(sessionsMonthly, sessionsMonthlyPrior!)
        : { nowPct: 100, priorPct: 0 }
      : null;

  const nameAndTone = (
    <div className="flex w-full min-w-0 items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-2">
        <span
          className="h-2.5 w-2.5 shrink-0 rounded-full"
          style={{ background: tone.dot }}
          aria-hidden
        />
        <h3
          className={`truncate text-lg font-bold text-white ${
            onSelect || reportUrl ? "group-hover:text-primary" : ""
          }`}
        >
          {card.name}
        </h3>
        <span
          className="shrink-0 rounded-full px-2.5 py-0.5 text-base font-bold"
          style={{ background: tone.badge, color: tone.dot }}
        >
          {tone.label}
        </span>
      </div>
      {onSelect && !reportUrl ? (
        <ArrowUpRight
          className="h-4 w-4 shrink-0 text-zinc-500 transition-colors group-hover:text-primary"
          aria-hidden
        />
      ) : null}
    </div>
  );

  const metricsBlock = (
      <div className="grid w-full grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded bg-zinc-900/90 px-3.5 py-2.5">
            <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-2">
              <span className="truncate text-base font-medium text-zinc-400">
                {sessionsHeading}
              </span>
              <span className="flex items-center gap-2 whitespace-nowrap">
                {sessionsMeta.map((m) => (
                  <span key={m} className="text-base tabular-nums text-zinc-500">
                    {m}
                  </span>
                ))}
                <MetricPill pill={seasonLabelPill(seasonLabel)} />
              </span>
              <span className="justify-self-end">
                <MetricPill pill={sessionsDeltaPill(sessionsMonthlyPct, card.tone)} />
              </span>
            </div>
            {bars && sessionsMonthly !== null ? (
              <div className="mt-2 space-y-1.5 tabular-nums">
                <div className="flex items-center gap-2.5 text-base">
                  <span className="w-10 shrink-0 text-zinc-300">{nowLabel}</span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-800">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${bars.nowPct}%`, background: tone.dot }}
                    />
                  </div>
                  <span className="w-14 shrink-0 text-right font-bold text-white">
                    {formatCount(sessionsMonthly)}
                  </span>
                </div>
                {hasPrior && sessionsMonthlyPrior !== null ? (
                  <div className="flex items-center gap-2.5 text-base text-zinc-400">
                    <span className="w-10 shrink-0">{prevLabel}</span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-800">
                      <div
                        className="h-full rounded-full bg-zinc-600"
                        style={{ width: `${bars.priorPct}%` }}
                      />
                    </div>
                    <span className="w-14 shrink-0 text-right">
                      {formatCount(sessionsMonthlyPrior)}
                    </span>
                  </div>
                ) : null}
              </div>
            ) : (
              <p className="mt-1.5 text-base text-muted-foreground">No GA4 data</p>
            )}
          </div>

          <div className="flex flex-col justify-center rounded bg-zinc-900/90 px-3.5 py-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 tabular-nums">
                <span className="text-base font-medium text-zinc-400">AI visibility</span>
                {aiVisibilityPct !== null ? (
                  <span className="text-lg font-bold text-white">
                    {aiVisibilityPct.toFixed(1)}%
                  </span>
                ) : (
                  <span className="text-base text-muted-foreground">Not tracked yet</span>
                )}
              </div>
              <MetricPill pill={aiDeltaPill(aiVisibilityDelta)} />
            </div>
            {aiVisibilityPct !== null ? (
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-zinc-800">
                <div
                  className="h-full rounded-full bg-[#22d3ee]"
                  style={{ width: `${gaugeWidthPct(aiVisibilityPct)}%` }}
                />
              </div>
            ) : null}
          </div>
      </div>
  );

  return (
    <div
      className="flex w-full flex-col rounded-md bg-[#141416] px-5 py-4 transition-colors hover:bg-[#1a1a1e]"
      style={{ borderLeft: `4px solid ${tone.border}` }}
    >
      <div className="flex w-full items-center justify-between gap-2">
        <CardSurfaceHit
          onSelect={onSelect}
          reportUrl={onSelect ? null : reportUrl}
          className={`group flex min-w-0 flex-1 items-center text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
            onSelect || reportUrl ? "cursor-pointer" : ""
          }`}
        >
          {nameAndTone}
        </CardSurfaceHit>
        <ReportCardActions
          reportUrl={reportUrl}
          reportShareState={reportShareState}
          onCopyReportShare={onCopyReportShare}
          showMeetingNotes={readOnly}
          onOpenMeetingNotes={onOpenMeetingNotes}
          siteName={card.name}
        />
      </div>
      <CardSurfaceHit
        onSelect={onSelect}
        reportUrl={onSelect ? null : reportUrl}
        className={`mt-2.5 flex w-full flex-col text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
          onSelect || reportUrl ? "cursor-pointer" : ""
        }`}
      >
        {metricsBlock}
      </CardSurfaceHit>

      {monthlyEditorial && (monthlyEditorial.posts.length > 0 || monthlyEditorial.sap.length > 0) ? (
        <div
          className="mt-3 flex w-full flex-col gap-2 bg-black/50 px-3.5 py-2.5"
          style={{ borderLeft: "2px solid #84bd00" }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-base font-semibold uppercase tracking-wider text-[#84bd00]">
              Content ({monthlyEditorial.month})
            </span>
            <span className="text-base tabular-nums text-zinc-400">
              Blog posts: <strong className="text-white">{monthlyEditorial.posts.length}</strong>
              {" · "}
              SAP pages: <strong className="text-white">{monthlyEditorial.sap.length}</strong>
            </span>
          </div>
          {monthlyEditorial.posts.length > 0 ? (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-base">
              <span className="shrink-0 font-semibold text-zinc-400">Posts:</span>
              {monthlyEditorial.posts.map((item) => (
                <a
                  key={`post-${item.id}`}
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-zinc-200 underline decoration-zinc-600 underline-offset-4 transition-colors hover:text-[#84bd00]"
                >
                  {item.title || item.url}
                </a>
              ))}
            </div>
          ) : null}
          {monthlyEditorial.sap.length > 0 ? (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-base">
              <span className="shrink-0 font-semibold text-zinc-400">SAP:</span>
              {monthlyEditorial.sap.map((item) => (
                <a
                  key={`sap-${item.id}`}
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-zinc-200 underline decoration-zinc-600 underline-offset-4 transition-colors hover:text-[#84bd00]"
                >
                  {item.title || item.url}
                </a>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {fixes.length > 0 ? (
        <div
          className="mt-3 flex w-full flex-col bg-black/50 px-3.5 py-2.5"
          style={{ borderLeft: "2px solid #22d3ee" }}
        >
          <div className="flex items-center justify-between gap-2 border-b border-zinc-800/80 pb-2">
            <span className="text-base font-semibold uppercase tracking-wider text-[#22d3ee]">
              Priority Fixes
            </span>
            {!readOnly ? (
                <button
                  type="button"
                  disabled={refreshingFixes}
                  aria-busy={refreshingFixes}
                  onClick={onRefreshFixes}
                  title={refreshError ? `Refresh failed: ${refreshError}` : `Refresh priority fixes for ${card.name}`}
                  aria-label={`Refresh priority fixes for ${card.name}`}
                  className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-zinc-900 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50 ${
                    refreshError
                      ? "text-[#ef4444] hover:bg-zinc-800"
                      : "text-zinc-400 hover:bg-zinc-800 hover:text-[#22d3ee]"
                  }`}
                >
                  <RefreshCw className="h-4 w-4" aria-hidden />
                </button>
              ) : null}
          </div>
          <ol className="divide-y divide-zinc-800/70">
            {fixes.map((fix, idx) => {
              const taskKey = `${card.siteId}:${fix.title}`;
              const taskRef =
                taskByTitle[priorityFixTaskTitle(card.name, fix)] ?? taskByTitle[fix.title];
              const isDone = taskRef?.status === "done";
              if (refreshingFixes && !isDone) {
                return <PriorityFixShufflePlaceholder key={taskKey} index={idx} readOnly={readOnly} />;
              }
              return (
                <PriorityFixRow
                  key={taskKey}
                  index={idx}
                  fix={fix}
                  siteName={card.name}
                  taskState={taskStateByKey[taskKey] ?? "idle"}
                  done={isDone}
                  docUrl={taskRef?.docUrl}
                  readOnly={readOnly}
                  onOpenPlan={() => onOpenPlan({ card, fix, taskKey })}
                  onSend={() => onSendToTasks(taskKey, card.siteId, card.name, fix)}
                  onToggleDone={(checked) => onToggleDone(taskKey, card.siteId, card.name, fix, checked)}
                />
              );
            })}
          </ol>
        </div>
      ) : null}
    </div>
  );
}

export function ReportingOverviewHub({ onSelectSite, shareToken }: ReportingOverviewHubProps) {
  const readOnly = Boolean(shareToken);
  const { activeTeam, members } = useTeam();
  const agentRunsCtx = useContext(AgentRunsContext);
  const startRunFromTask = agentRunsCtx?.startRunFromTask;
  const initialCachedSnapshot = useMemo(
    () => (shareToken ? null : readCachedReportingOverviewSnapshot()),
    [shareToken],
  );
  const initialCachedBrief = useMemo(
    () => (shareToken ? null : readLatestCachedReportingOverviewBrief()),
    [shareToken],
  );
  const hasInitialCache = Boolean(initialCachedSnapshot?.metrics && initialCachedBrief?.brief);
  const [metrics, setMetrics] = useState<WeeklySummaryMetrics | null>(
    () => initialCachedSnapshot?.metrics ?? null,
  );
  const [metricsLoading, setMetricsLoading] = useState(() => !hasInitialCache);
  const [metricsError, setMetricsError] = useState<string | null>(null);

  const [briefResult, setBriefResult] = useState<ReportingOverviewBriefResult | null>(() =>
    initialCachedBrief
      ? {
          brief: initialCachedBrief.brief,
          fingerprint: initialCachedBrief.fingerprint,
          generatedAt: initialCachedBrief.generatedAt,
          fromCache: true,
        }
      : null,
  );
  const [briefLoading, setBriefLoading] = useState(false);
  const [briefError, setBriefError] = useState<string | null>(null);

  const [googleNewsEntry, setGoogleNewsEntry] = useState<GoogleSeoArchiveEntry | null>(null);
  const [changelogEntry, setChangelogEntry] = useState<TaskSummaryChangelogEntry | null>(null);
  const [sharedPlansByKey, setSharedPlansByKey] = useState<Record<string, DetailedFixPlan>>({});
  const [siteShareUrls, setSiteShareUrls] = useState<Record<string, string>>({});
  const [siteShareState, setSiteShareState] = useState<
    Record<string, "idle" | "busy" | "copied" | "error">
  >({});

  const handleCopyClientReportLink = useCallback(
    async (siteId: string) => {
      if (siteShareState[siteId] === "busy") return;
      setSiteShareState((prev) => ({ ...prev, [siteId]: "busy" }));
      try {
        let url = siteShareUrls[siteId];
        if (!url) {
          const res = await issueWhiteLabelShareLink({ siteId });
          if (!isWhiteLabelOk(res) || !res.shareUrl) {
            throw new Error("Could not issue client report link");
          }
          url = res.shareUrl;
          setSiteShareUrls((prev) => ({ ...prev, [siteId]: url! }));
        }
        await navigator.clipboard.writeText(url);
        setSiteShareState((prev) => ({ ...prev, [siteId]: "copied" }));
        window.setTimeout(() => {
          setSiteShareState((prev) =>
            prev[siteId] === "copied" ? { ...prev, [siteId]: "idle" } : prev,
          );
        }, 2400);
      } catch {
        setSiteShareState((prev) => ({ ...prev, [siteId]: "error" }));
        window.setTimeout(() => {
          setSiteShareState((prev) =>
            prev[siteId] === "error" ? { ...prev, [siteId]: "idle" } : prev,
          );
        }, 2800);
      }
    },
    [siteShareState, siteShareUrls],
  );
  const [monthlyEditorialBySite, setMonthlyEditorialBySite] = useState<
    Record<string, MonthlyEditorialSummary>
  >({});
  const [shareState, setShareState] = useState<"idle" | "busy" | "copied" | "error">("idle");

  const [toneFilter, setToneFilter] = useState<PriorityFilter>("all");
  const [sortBy, setSortBy] = useState<OverviewSortKey>("priority");
  const [taskStateByKey, setTaskStateByKey] = useState<
    Record<string, "idle" | "saving" | "saved" | "error">
  >({});
  const [taskErrorByKey, setTaskErrorByKey] = useState<Record<string, string | null>>({});
  const [taskByTitle, setTaskByTitle] = useState<Record<string, PriorityFixTaskRef>>({});
  const [teamTasks, setTeamTasks] = useState<TeamTask[]>([]);
  const [doneFixesBySite, setDoneFixesBySite] = useState<DonePriorityFixesBySite>(() =>
    readDonePriorityFixesBySite(),
  );
  const effectiveTaskByTitle = useMemo(() => {
    const runs = agentRunsCtx?.runs ?? [];
    if (runs.length === 0) return taskByTitle;
    let next: Record<string, PriorityFixTaskRef> | null = null;
    for (const run of runs) {
      const link = run.result?.googleDriveWebViewLink?.trim();
      const title = run.title?.trim();
      if (!link || !title) continue;
      const existing = (next ?? taskByTitle)[title];
      if (existing?.docUrl === link) continue;
      if (!next) next = { ...taskByTitle };
      next[title] = existing
        ? { ...existing, docUrl: link }
        : {
            id: run.taskId || -1,
            status: run.status === "done" ? "done" : "in_progress",
            docUrl: link,
          };
    }
    return next ?? taskByTitle;
  }, [agentRunsCtx?.runs, taskByTitle]);
  const [refreshingSiteIds, setRefreshingSiteIds] = useState<Record<string, boolean>>({});
  const [siteRefreshError, setSiteRefreshError] = useState<Record<string, string | null>>({});
  const [selectedFixTarget, setSelectedFixTarget] = useState<SelectedFixModalTarget | null>(null);
  const [selectedMeetingNotesCard, setSelectedMeetingNotesCard] = useState<ClientCard | null>(null);
  const [rollbacks, setRollbacks] = useState<SeoRollbackCandidate[]>([]);

  const briefAbortRef = useRef<AbortController | null>(null);
  const siteRefreshAbortRef = useRef<Map<string, AbortController>>(new Map());
  const defaultProjectIdRef = useRef<number | null>(null);

  useEffect(() => {
    if (readOnly) return;
    const teamId = activeTeam?.id;
    if (!teamId) return;
    let cancelled = false;
    void (async () => {
      const [projectId, tasks] = await Promise.all([
        resolvePriorityFixesProjectId(teamId, false),
        fetchAllTeamTasks(teamId),
      ]);
      if (cancelled) return;
      if (projectId) defaultProjectIdRef.current = projectId;
      setTeamTasks(tasks);
      setTaskByTitle(
        Object.fromEntries(
          tasks.map((t) => [
            t.title,
            {
              id: t.id,
              status: t.status,
              docUrl: t.links?.find((l) => /docs\.google\.com/i.test(l.url))?.url,
            },
          ]),
        ),
      );
    })();
    return () => {
      cancelled = true;
    };
  }, [activeTeam?.id, readOnly]);

  const handleToggleFixDone = useCallback(
    async (taskKey: string, siteId: string, siteName: string, fix: PriorityFix, checked: boolean) => {
      const teamId = activeTeam?.id;
      if (!teamId) return;
      const title = priorityFixTaskTitle(siteName, fix);
      const existing = taskByTitle[title];
      const siteDone = (doneFixesBySite[siteId] ?? []).filter((f) => f.title !== fix.title);
      const nextDone: DonePriorityFixesBySite = {
        ...doneFixesBySite,
        [siteId]: checked ? [...siteDone, fix] : siteDone,
      };
      setDoneFixesBySite(nextDone);
      writeDonePriorityFixesBySite(nextDone);
      if (checked) {
        setTaskByTitle((prev) => ({
          ...prev,
          [title]: { id: existing?.id ?? -1, status: "done" },
        }));
      } else {
        setTaskByTitle((prev) => {
          const next = { ...prev };
          delete next[title];
          return next;
        });
      }
      let ok = false;
      if (checked) {
        if (existing && existing.id > 0) {
          const res = await updateTask(teamId, existing.id, { status: "done" });
          ok = res.ok;
          if (ok) setTaskByTitle((prev) => ({ ...prev, [title]: { id: existing.id, status: "done" } }));
        } else {
          const projectId = defaultProjectIdRef.current ?? (await resolvePriorityFixesProjectId(teamId, true));
          defaultProjectIdRef.current = projectId;
          if (projectId) {
            const res = await createProjectTask(teamId, projectId, {
              title,
              status: "done",
              description: formatDetailedPlanForTask(fix, null, null),
              wordpressSiteId: siteId,
              wordpressSiteIds: [siteId],
            });
            ok = res.ok && Boolean(res.task);
            if (ok && res.task) {
              setTaskByTitle((prev) => ({ ...prev, [title]: { id: res.task!.id, status: "done" } }));
            }
          }
        }
      } else if (existing && existing.id > 0) {
        const res = await deleteTask(teamId, existing.id);
        ok = res.ok;
      } else {
        ok = true;
      }
      if (!ok) {
        setTaskByTitle((prev) => {
          const next = { ...prev };
          if (existing) next[title] = existing;
          else delete next[title];
          return next;
        });
      }
    },
    [activeTeam?.id, doneFixesBySite, taskByTitle],
  );

  const handleSendToTasks = useCallback(
    async (
      taskKey: string,
      siteId: string,
      siteName: string,
      fix: PriorityFix,
      plan: DetailedFixPlan | null = null,
    ) => {
      const teamId = activeTeam?.id;
      if (!teamId) {
        setTaskStateByKey((prev) => ({ ...prev, [taskKey]: "error" }));
        setTaskErrorByKey((prev) => ({ ...prev, [taskKey]: "No active team selected." }));
        return;
      }
      setTaskStateByKey((prev) => ({ ...prev, [taskKey]: "saving" }));
      setTaskErrorByKey((prev) => ({ ...prev, [taskKey]: null }));
      try {
        let projectId = defaultProjectIdRef.current;
        if (!projectId) {
          projectId = await resolvePriorityFixesProjectId(teamId, true);
          defaultProjectIdRef.current = projectId;
        }
        if (!projectId) {
          setTaskStateByKey((prev) => ({ ...prev, [taskKey]: "error" }));
          setTaskErrorByKey((prev) => ({ ...prev, [taskKey]: "Could not resolve Priority Fixes project." }));
          return;
        }
        const matchedCard = metrics
          ? baselineClientCards(metrics).find((c) => c.siteId === siteId)
          : undefined;
        const cardMetrics = matchedCard?.metrics;
        const { executionKind, executionPayload } = buildPriorityFixExecution({
          siteId,
          siteName,
          siteUrl: matchedCard?.siteUrl,
          fix,
          plan,
        });
        const title = priorityFixTaskTitle(siteName, fix);
        const res = await createProjectTask(teamId, projectId, {
          title,
          description: formatDetailedPlanForTask(fix, plan, null),
          assigneeIds: pulseAssigneeIds(members),
          wordpressSiteId: siteId,
          wordpressSiteIds: [siteId],
          executionKind,
          executionPayload,
        });
        if (!res.ok || !res.task) {
          setTaskStateByKey((prev) => ({ ...prev, [taskKey]: "error" }));
          setTaskErrorByKey((prev) => ({ ...prev, [taskKey]: res.error ?? "Failed to create task." }));
          return;
        }
        setTaskByTitle((prev) => ({ ...prev, [title]: { id: res.task!.id, status: res.task!.status } }));
        void correlateTaskStat(teamId, res.task!.id);
        const runRes = startRunFromTask
          ? await startRunFromTask(res.task)
          : { ok: false, error: "Agent runner unavailable" };
        if (!runRes.ok) {
          setTaskStateByKey((prev) => ({ ...prev, [taskKey]: "error" }));
          setTaskErrorByKey((prev) => ({
            ...prev,
            [taskKey]: runRes.error ?? "Task created, but could not start agent run.",
          }));
          return;
        }
        setTaskStateByKey((prev) => ({ ...prev, [taskKey]: "idle" }));
        setTaskErrorByKey((prev) => ({ ...prev, [taskKey]: null }));
        void recordSeoOutcomeBaseline({
          siteId,
          siteName,
          route: plan?.route ?? fix.route,
          title: fix.title,
          targetPages: plan?.targetPages ?? [],
          taskId: res.task?.id ?? null,
          reasoning: plan?.reasoning ?? null,
          baseline: {
            sessionsMonthly: cardMetrics?.sessionsMonthly ?? null,
            sessions7d: cardMetrics?.sessions7d ?? null,
            aiVisibilityPct: cardMetrics?.aiVisibilityPct ?? null,
          },
        });
      } catch {
        setTaskStateByKey((prev) => ({ ...prev, [taskKey]: "error" }));
      }
    },
    [activeTeam?.id, members, metrics, startRunFromTask],
  );

  const generateOverview = useCallback(async () => {
    briefAbortRef.current?.abort();
    const ctrl = new AbortController();
    briefAbortRef.current = ctrl;
    setMetricsLoading(true);
    setBriefLoading(true);
    setMetricsError(null);
    setBriefError(null);
    try {
      const data = await fetchWeeklySummaryMetrics();
      if (ctrl.signal.aborted) return;
      writeCachedReportingOverviewSnapshot(data);
      setMetrics(data);
      setMetricsLoading(false);

      const completedTasksBySite: Record<string, string[]> = {};
      for (const client of data.clients) {
        const prefix = `${client.site.name}: `;
        const doneForSite = teamTasks
          .filter(
            (t) =>
              t.status === "done" &&
              (t.wordpressSiteId === client.site.id ||
                (Array.isArray(t.wordpressSiteIds) && t.wordpressSiteIds.includes(client.site.id)) ||
                t.title.startsWith(prefix)),
          )
          .map((t) => (t.title.startsWith(prefix) ? t.title.slice(prefix.length) : t.title));
        if (doneForSite.length > 0) completedTasksBySite[client.site.id] = doneForSite;
      }

      const result = await getOrGenerateReportingOverviewBrief({
        metrics: data,
        completedTasksBySite,
        forceRefresh: true,
        signal: ctrl.signal,
      });
      if (!ctrl.signal.aborted) {
        setBriefResult(result);
        void issueReportingOverviewShareLink({
          brief: result.brief,
          generatedAt: result.generatedAt,
          fingerprint: result.fingerprint,
        }).catch(() => {
          // Non-blocking snapshot sync for existing share links
        });
      }
    } catch (err) {
      if (!ctrl.signal.aborted) {
        const msg = err instanceof Error ? err.message : "Failed to generate portfolio overview.";
        if (!metrics) {
          setMetricsError(msg);
        } else {
          setBriefError(msg);
        }
      }
    } finally {
      if (!ctrl.signal.aborted) {
        setMetricsLoading(false);
        setBriefLoading(false);
      }
    }
  }, [metrics]);

  const loadCachedOverview = useCallback(async () => {
    setMetricsLoading(true);
    setMetricsError(null);
    try {
      const [data, googleArchive, changelogArchive] = await Promise.all([
        fetchWeeklySummaryMetrics(),
        fetchGoogleSeoArchive().catch(() => null),
        fetchChangelogArchive().catch(() => null),
      ]);
      writeCachedReportingOverviewSnapshot(data);
      setMetrics(data);
      if (googleArchive?.ok) {
        setGoogleNewsEntry(selectLatestGoogleSeoEntryForSummary(googleArchive.entries));
      }
      if (changelogArchive?.ok) {
        const rangeStart = data.clients[0]?.weekly.startDate ?? data.endDate;
        const recent = selectChangelogEntriesForSummary(
          changelogArchive.entries,
          rangeStart,
          data.endDate,
        );
        setChangelogEntry(recent[0] ?? null);
      }
      const fingerprint = computeReportingMetricsFingerprint(data);
      const cached = readCachedReportingOverviewBrief(fingerprint);
      if (cached) {
        setBriefResult({
          brief: cached.brief,
          fingerprint,
          generatedAt: cached.generatedAt,
          fromCache: true,
        });
      } else {
        const serverShare = await fetchReportingOverviewShare().catch(() => null);
        if (
          serverShare?.briefSnapshot?.brief &&
          serverShare.briefSnapshot.fingerprint === fingerprint
        ) {
          const snapFingerprint = serverShare.briefSnapshot.fingerprint;
          const snapGeneratedAt = serverShare.briefSnapshot.generatedAt || new Date().toISOString();
          writeCachedReportingOverviewBrief({
            version: 8,
            fingerprint: snapFingerprint,
            generatedAt: snapGeneratedAt,
            brief: serverShare.briefSnapshot.brief,
          });
          setBriefResult({
            brief: serverShare.briefSnapshot.brief,
            fingerprint: snapFingerprint,
            generatedAt: snapGeneratedAt,
            fromCache: true,
          });
        } else {
          setMetricsLoading(false);
          setBriefLoading(true);
          try {
            const completedTasksBySite: Record<string, string[]> = {};
            for (const client of data.clients) {
              const prefix = `${client.site.name}: `;
              const doneForSite = teamTasks
                .filter(
                  (t) =>
                    t.status === "done" &&
                    (t.wordpressSiteId === client.site.id ||
                      (Array.isArray(t.wordpressSiteIds) &&
                        t.wordpressSiteIds.includes(client.site.id)) ||
                      t.title.startsWith(prefix)),
                )
                .map((t) => (t.title.startsWith(prefix) ? t.title.slice(prefix.length) : t.title));
              if (doneForSite.length > 0) completedTasksBySite[client.site.id] = doneForSite;
            }
            const generated = await getOrGenerateReportingOverviewBrief({
              metrics: data,
              completedTasksBySite,
              forceRefresh: false,
            });
            setBriefResult(generated);
            void issueReportingOverviewShareLink({
              brief: generated.brief,
              generatedAt: generated.generatedAt,
              fingerprint: generated.fingerprint,
            }).catch(() => {});
          } catch (briefErr) {
            setBriefError(
              briefErr instanceof Error ? briefErr.message : "Failed to generate portfolio brief.",
            );
          } finally {
            setBriefLoading(false);
          }
        }
      }
    } catch (err) {
      setMetricsError(
        err instanceof Error ? err.message : "Failed to load portfolio reporting summary.",
      );
    } finally {
      setMetricsLoading(false);
    }
  }, []);

  useEffect(() => {
    const ctrl = new AbortController();
    if (shareToken) {
      setMetricsLoading(true);
      setMetricsError(null);
      void (async () => {
        try {
          const shared = await fetchReportingOverviewShare(shareToken, ctrl.signal);
          if (ctrl.signal.aborted) return;
          setMetrics(shared.metrics);
          if (shared.briefSnapshot) {
            setBriefResult({
              brief: shared.briefSnapshot.brief,
              fingerprint: shared.briefSnapshot.fingerprint,
              generatedAt: shared.briefSnapshot.generatedAt,
              fromCache: true,
            });
            setSharedPlansByKey(shared.briefSnapshot.plansByKey ?? {});
          }
          const liveStatusByTitle = shared.taskStatusByTitle ?? {};
          const liveDocUrlByTitle = shared.taskDocUrlByTitle ?? {};
          setTaskByTitle(
            Object.fromEntries(
              Object.entries(liveStatusByTitle).map(([title, status]) => [
                title,
                { id: -1, status, docUrl: liveDocUrlByTitle[title] },
              ]),
            ),
          );
          setSiteShareUrls(shared.siteShareUrls ?? {});
          setMonthlyEditorialBySite(shared.monthlyEditorialBySite ?? {});
          setGoogleNewsEntry(selectLatestGoogleSeoEntryForSummary(shared.googleSeoArchive.entries));
          const rangeStart = shared.metrics.clients[0]?.weekly.startDate ?? shared.metrics.endDate;
          const recent = selectChangelogEntriesForSummary(
            shared.changelogEntries,
            rangeStart,
            shared.metrics.endDate,
          );
          setChangelogEntry(recent[0] ?? null);
        } catch (err) {
          if (!ctrl.signal.aborted) {
            setMetricsError(
              err instanceof Error ? err.message : "This shared reporting link is invalid or expired.",
            );
          }
        } finally {
          if (!ctrl.signal.aborted) {
            setMetricsLoading(false);
          }
        }
      })();
      return () => {
        ctrl.abort();
      };
    }

    if (!hasInitialCache) {
      void loadCachedOverview();
    }
    void fetchRollbackCandidates(ctrl.signal).then((items) => {
      if (!ctrl.signal.aborted) setRollbacks(items);
    });
    return () => {
      ctrl.abort();
      briefAbortRef.current?.abort();
      for (const siteCtrl of siteRefreshAbortRef.current.values()) {
        siteCtrl.abort();
      }
      siteRefreshAbortRef.current.clear();
    };
  }, [hasInitialCache, loadCachedOverview, shareToken]);

  const cards = useMemo(
    () => (metrics ? baselineClientCards(metrics) : []),
    [metrics],
  );

  const toneCounts = useMemo(() => {
    const counts: Record<PriorityFilter, number> = {
      all: cards.length,
      declining: 0,
      warming: 0,
      neutral: 0,
      improving: 0,
    };
    for (const c of cards) {
      counts[c.tone] += 1;
    }
    return counts;
  }, [cards]);

  const visibleCards = useMemo(() => {
    const filtered = toneFilter === "all" ? cards : cards.filter((c) => c.tone === toneFilter);
    return sortOverviewCards(filtered, sortBy);
  }, [cards, sortBy, toneFilter]);

  const meetingNotesBySiteId = useMemo(() => {
    const map = new Map<string, ClientMeetingNotes>();
    for (const row of briefResult?.brief.siteCallouts ?? []) {
      if (row.meetingNotes) map.set(row.siteId, row.meetingNotes);
    }
    return map;
  }, [briefResult]);

  const fixesBySiteId = useMemo(() => {
    const briefFixes = new Map<string, PriorityFix[]>();
    for (const row of briefResult?.brief.siteCallouts ?? []) {
      briefFixes.set(row.siteId, row.fixes);
    }
    const cardBySiteId = new Map(cards.map((c) => [c.siteId, c]));
    const siteIds = new Set<string>([
      ...briefFixes.keys(),
      ...Object.keys(doneFixesBySite),
      ...cards.map((c) => c.siteId),
    ]);
    const map = new Map<string, PriorityFix[]>();
    for (const siteId of siteIds) {
      const card = cardBySiteId.get(siteId);
      const doneList: PriorityFix[] = [];
      const seenTitles = new Set<string>();
      const pushDone = (fix: PriorityFix) => {
        const key = fix.title.trim().toLowerCase();
        if (!key || seenTitles.has(key)) return;
        seenTitles.add(key);
        doneList.push(fix);
      };
      if (card) {
        const prefix = `${card.name}: `;
        for (const t of teamTasks) {
          if (t.status !== "done") continue;
          const matchesSite =
            t.wordpressSiteId === siteId ||
            (Array.isArray(t.wordpressSiteIds) && t.wordpressSiteIds.includes(siteId)) ||
            t.title.startsWith(prefix);
          if (!matchesSite) continue;
          const displayTitle = t.title.startsWith(prefix) ? t.title.slice(prefix.length) : t.title;
          const route: PriorityFix["route"] =
            t.executionKind === "post_creator" || /blog|service area|guide|post/i.test(t.title)
              ? "creator_studio"
              : "neo_mcp";
          pushDone({ title: displayTitle, route });
        }
        for (const f of doneFixesBySite[siteId] ?? []) {
          if (taskByTitle[priorityFixTaskTitle(card.name, f)]?.status === "done") {
            pushDone(f);
          }
        }
        const openFromTasks: PriorityFix[] = [];
        for (const [fullTitle, ref] of Object.entries(taskByTitle)) {
          if (!fullTitle.startsWith(prefix)) continue;
          const displayTitle = fullTitle.slice(prefix.length).trim();
          if (!displayTitle) continue;
          const route: PriorityFix["route"] = /blog|service area|guide|post/i.test(displayTitle)
            ? "creator_studio"
            : "neo_mcp";
          if (ref?.status === "done") {
            pushDone({ title: displayTitle, route });
          } else if (!seenTitles.has(displayTitle.toLowerCase())) {
            seenTitles.add(displayTitle.toLowerCase());
            openFromTasks.push({ title: displayTitle, route });
          }
        }
        const fresh = (briefFixes.get(siteId) ?? []).filter(
          (f) => !seenTitles.has(f.title.trim().toLowerCase()),
        );
        map.set(siteId, [...doneList, ...openFromTasks, ...fresh]);
        continue;
      }
      const fresh = (briefFixes.get(siteId) ?? []).filter(
        (f) => !seenTitles.has(f.title.trim().toLowerCase()),
      );
      map.set(siteId, [...doneList, ...fresh]);
    }
    return map;
  }, [briefResult, cards, doneFixesBySite, taskByTitle, teamTasks]);

  const handleShareOverview = useCallback(async () => {
    if (shareState === "busy") return;
    setShareState("busy");
    try {
      const plansByKey: Record<string, DetailedFixPlan> = {};
      const sharedBrief = briefResult?.brief
        ? {
            ...briefResult.brief,
            siteCallouts: (briefResult.brief.siteCallouts ?? []).map((callout) => {
              const mergedFixes = fixesBySiteId.get(callout.siteId) ?? callout.fixes;
              mergedFixes.forEach((fix) => {
                const cached = readCachedFixPlan(
                  briefResult.fingerprint,
                  callout.siteId,
                  fix.title,
                );
                if (cached?.plan) {
                  plansByKey[`${callout.siteId}:${fix.title}`] = cached.plan;
                }
              });
              return { ...callout, fixes: mergedFixes };
            }),
          }
        : undefined;
      const taskStatusByTitle = Object.fromEntries(
        Object.entries(taskByTitle).map(([title, ref]) => [title, ref.status]),
      );
      const res = await issueReportingOverviewShareLink({
        brief: sharedBrief,
        generatedAt: briefResult?.generatedAt,
        fingerprint: briefResult?.fingerprint,
        plansByKey,
        taskStatusByTitle,
      });
      await navigator.clipboard.writeText(res.shareUrl);
      setShareState("copied");
      window.setTimeout(() => {
        setShareState((prev) => (prev === "copied" ? "idle" : prev));
      }, 2400);
    } catch {
      setShareState("error");
      window.setTimeout(() => {
        setShareState((prev) => (prev === "error" ? "idle" : prev));
      }, 2800);
    }
  }, [briefResult, fixesBySiteId, shareState, taskByTitle]);

  useEffect(() => {
    if (!briefResult) return;
    setDoneFixesBySite((prev) => {
      const next = { ...prev };
      let changed = false;
      for (const callout of briefResult.brief.siteCallouts) {
        const card = cards.find((c) => c.siteId === callout.siteId);
        if (!card) continue;
        for (const fix of callout.fixes) {
          if (taskByTitle[priorityFixTaskTitle(card.name, fix)]?.status !== "done") continue;
          const list = next[callout.siteId] ?? [];
          if (list.some((f) => f.title === fix.title)) continue;
          next[callout.siteId] = [...list, fix];
          changed = true;
        }
      }
      if (!changed) return prev;
      writeDonePriorityFixesBySite(next);
      return next;
    });
  }, [briefResult, cards, taskByTitle]);

  const handleRefreshSiteFixes = useCallback(
    async (card: ClientCard) => {
      if (!metrics) return;
      siteRefreshAbortRef.current.get(card.siteId)?.abort();
      const ctrl = new AbortController();
      siteRefreshAbortRef.current.set(card.siteId, ctrl);
      setRefreshingSiteIds((prev) => ({ ...prev, [card.siteId]: true }));
      setSiteRefreshError((prev) => ({ ...prev, [card.siteId]: null }));
      const sitePrefix = `${card.name}: `;
      const existingFixes = fixesBySiteId.get(card.siteId) ?? [];
      const keptDoneFixes = existingFixes.filter(
        (f) => taskByTitle[priorityFixTaskTitle(card.name, f)]?.status === "done",
      );
      const previousTitles = existingFixes.map((f) => f.title);
      const doneTitles = Object.entries(taskByTitle)
        .filter(([title, ref]) => ref.status === "done" && title.startsWith(sitePrefix))
        .map(([title]) => title.slice(sitePrefix.length));
      try {
        const { fixes, generatedAt } = await refreshSitePriorityFixes({
          metrics,
          siteId: card.siteId,
          previousTitles,
          doneTitles,
          keptDoneFixes,
          signal: ctrl.signal,
        });
        if (ctrl.signal.aborted) return;
        setBriefResult((prev) => {
          if (!prev) return prev;
          const exists = prev.brief.siteCallouts.some((c) => c.siteId === card.siteId);
          const nextCallouts = exists
            ? prev.brief.siteCallouts.map((c) => (c.siteId === card.siteId ? { ...c, fixes } : c))
            : [...prev.brief.siteCallouts, { siteId: card.siteId, fixes }];
          return {
            ...prev,
            generatedAt,
            fromCache: false,
            brief: { ...prev.brief, siteCallouts: nextCallouts },
          };
        });
      } catch (err) {
        if (!ctrl.signal.aborted) {
          const msg = err instanceof Error ? err.message : "Failed to refresh priority fixes.";
          setSiteRefreshError((prev) => ({ ...prev, [card.siteId]: msg }));
        }
      } finally {
        if (!ctrl.signal.aborted) {
          setRefreshingSiteIds((prev) => ({ ...prev, [card.siteId]: false }));
        }
      }
    },
    [fixesBySiteId, metrics, taskByTitle],
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-black text-white">
      <div className="flex h-11 shrink-0 items-center justify-between gap-4 border-b border-zinc-900 bg-black px-5">
        <div className="flex min-w-0 items-center gap-2">
          <LayoutGrid className="h-4 w-4 shrink-0 text-primary" aria-hidden />
          <span className="truncate text-base font-semibold text-white">
            Reporting Overview
          </span>
          {metrics?.endDate ? (
            <span className="hidden text-base tabular-nums text-muted-foreground sm:inline">
              through {metrics.endDate}
            </span>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {!readOnly ? (
            <>
              <Button
                type="button"
                variant="tool"
                className="w-[132px] justify-center gap-2 px-3"
                disabled={metricsLoading || shareState === "busy"}
                onClick={() => void handleShareOverview()}
              >
                <Link2 className="h-4 w-4 shrink-0" aria-hidden />
                {shareState === "copied"
                  ? "Link copied"
                  : shareState === "error"
                    ? "Share failed"
                    : "Share link"}
              </Button>
              <Button
                type="button"
                variant={metrics ? "tool" : "run"}
                icon={RefreshCw}
                className="gap-2 px-3"
                disabled={metricsLoading || briefLoading}
                onClick={() => void generateOverview()}
              >
                {metrics ? "Refresh brief" : "Generate overview"}
              </Button>
            </>
          ) : null}
        </div>
      </div>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div className="relative min-w-0 flex-1 overflow-hidden">
          <ReportingStudioSplashOverlay
            visible={metricsLoading || briefLoading}
            statusText={
              metrics ? "Refreshing portfolio brief" : "Generating portfolio overview"
            }
            ariaLabel={
              metrics ? "Refreshing portfolio brief" : "Generating portfolio overview"
            }
          />
        <div className="h-full overflow-y-auto px-6 py-5">
        {metricsError && !metrics ? (
          <div className="flex items-center justify-between gap-4 rounded-md bg-[#141416] px-5 py-4" style={{ borderLeft: "4px solid #ef4444" }}>
            <div className="flex items-center gap-2.5 text-base text-zinc-200">
              <AlertCircle className="h-5 w-5 shrink-0 text-[#ef4444]" aria-hidden />
              <span>{metricsError}</span>
            </div>
            {!readOnly ? (
              <Button
                type="button"
                variant="tool"
                onClick={() => void generateOverview()}
              >
                Retry
              </Button>
            ) : null}
          </div>
        ) : metrics ? (
          <div className="mx-auto flex w-full max-w-6xl flex-col gap-5">
            {rollbacks.length > 0 ? (
              <section
                aria-label="Post-edit rollback guardrails"
                className="flex flex-col gap-2 rounded-md bg-[#141416] px-5 py-3.5"
                style={{ borderLeft: "4px solid #ef4444" }}
              >
                <span className="text-base font-semibold uppercase tracking-wider text-[#ef4444]">
                  Rollback Guardrails ({rollbacks.length})
                </span>
                <ul className="space-y-1.5">
                  {rollbacks.map((r) => (
                    <li
                      key={r.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-black px-3.5 py-2 text-base text-zinc-200"
                    >
                      <span className="min-w-0 flex-1 truncate">
                        <strong className="text-white">{r.siteName}:</strong> {r.title}
                      </span>
                      {typeof r.bestDeltaPct === "number" ? (
                        <span className="shrink-0 rounded-full bg-zinc-900 px-2.5 py-0.5 font-bold tabular-nums text-[#ef4444]">
                          {r.bestDeltaPct.toFixed(1)}% sessions
                        </span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
            <TaskSummaryPortfolioBar cards={cards} />

            {briefResult?.brief.headline ? (
              <section
                className="bg-zinc-900/60 px-5 py-3.5"
                style={{ borderLeft: "2px solid #84bd00" }}
              >
                <p className="text-lg font-semibold text-white">{briefResult.brief.headline}</p>
              </section>
            ) : null}

            <GoogleNewsReportSection entry={googleNewsEntry} />

            {briefError ? (
              <div
                className="flex items-center justify-between gap-4 rounded-md bg-[#141416] px-5 py-4"
                style={{ borderLeft: "4px solid #ef4444" }}
              >
                <span className="text-base text-zinc-200">{briefError}</span>
                <Button
                  type="button"
                  variant="tool"
                  onClick={() => void generateOverview()}
                >
                  Retry brief
                </Button>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <BriefBulletCard
                  title="Highlights"
                  accent="#84bd00"
                  items={briefResult?.brief.highlights ?? []}
                  emptyLabel="No portfolio highlights yet."
                  loading={briefLoading && !briefResult}
                />
                <BriefBulletCard
                  title="Anomalies & Warnings"
                  accent="#ef4444"
                  items={briefResult?.brief.warnings ?? []}
                  emptyLabel="No anomalies or warnings flagged."
                  loading={briefLoading && !briefResult}
                />
                <BriefBulletCard
                  title="Immediate Actions"
                  accent="#f59e0b"
                  items={briefResult?.brief.immediateActions ?? []}
                  emptyLabel="No immediate actions required."
                  loading={briefLoading && !briefResult}
                />
                <BriefBulletCard
                  title="Recommendations"
                  accent="#22d3ee"
                  items={briefResult?.brief.recommendations ?? []}
                  emptyLabel="No recommendations yet."
                  loading={briefLoading && !briefResult}
                />
              </div>
            )}

            <PulseChangelogSection entry={changelogEntry} />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter sites by priority">
                {FILTER_ORDER.map((filterKey) => {
                  const isActive = toneFilter === filterKey;
                  const meta = filterKey === "all" ? null : toneMeta(filterKey);
                  const label = filterKey === "all" ? "All" : meta!.label;
                  const count = toneCounts[filterKey];
                  return (
                    <button
                      key={filterKey}
                      type="button"
                      onClick={() => setToneFilter(filterKey)}
                      className={`inline-flex h-8 items-center gap-2 px-3 text-base font-medium tabular-nums transition-colors ${
                        isActive
                          ? "bg-zinc-800 text-white"
                          : "bg-zinc-900 text-zinc-400 hover:bg-zinc-800/70 hover:text-zinc-200"
                      }`}
                    >
                      {meta ? (
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ background: meta.dot }}
                          aria-hidden
                        />
                      ) : null}
                      <span>{label}</span>
                      <span className={isActive ? "text-zinc-300" : "text-zinc-500"}>{count}</span>
                    </button>
                  );
                })}
              </div>

              <Select value={sortBy} onValueChange={(v) => setSortBy(v as OverviewSortKey)}>
                <SelectTrigger
                  aria-label="Sort sites"
                  className="h-8 w-[220px] rounded-none border-0 bg-zinc-900 text-base text-zinc-200 focus:ring-2 focus:ring-primary [&>span]:line-clamp-none"
                >
                  <SelectValue placeholder="Sort by" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="priority">Priority (Declining first)</SelectItem>
                  <SelectItem value="drop">Traffic drop (Worst first)</SelectItem>
                  <SelectItem value="growth">Traffic growth (Best first)</SelectItem>
                  <SelectItem value="ai">AI visibility (Highest first)</SelectItem>
                  <SelectItem value="name">Name (A-Z)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {visibleCards.length === 0 ? (
              <div className="rounded-md bg-[#141416] px-5 py-6 text-base text-muted-foreground">
                No sites match this filter.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4">
                {visibleCards.map((card) => (
                  <OverviewSiteCard
                    key={card.siteId}
                    card={card}
                    fixes={fixesBySiteId.get(card.siteId) ?? []}
                    taskStateByKey={taskStateByKey}
                    taskByTitle={effectiveTaskByTitle}
                    refreshingFixes={Boolean(refreshingSiteIds[card.siteId])}
                    refreshError={siteRefreshError[card.siteId] ?? null}
                    readOnly={readOnly}
                    reportUrl={siteShareUrls[card.siteId] ?? null}
                    reportShareState={siteShareState[card.siteId] ?? "idle"}
                    monthlyEditorial={monthlyEditorialBySite[card.siteId] ?? null}
                    onSelect={
                      readOnly || !onSelectSite ? undefined : () => onSelectSite(card.siteId)
                    }
                    onOpenPlan={setSelectedFixTarget}
                    onSendToTasks={handleSendToTasks}
                    onToggleDone={handleToggleFixDone}
                    onRefreshFixes={() => void handleRefreshSiteFixes(card)}
                    onOpenMeetingNotes={() => setSelectedMeetingNotesCard(card)}
                    onCopyReportShare={
                      !readOnly || siteShareUrls[card.siteId]
                        ? () => void handleCopyClientReportLink(card.siteId)
                        : undefined
                    }
                  />
                ))}
              </div>
            )}
          </div>
        ) : !metricsLoading && !briefLoading ? (
          <div className="mx-auto flex h-full max-w-xl flex-col items-center justify-center gap-4 text-center">
            <p className="text-lg font-semibold text-white">No cached portfolio overview yet</p>
            <Button
              type="button"
              variant="run"
              icon={RefreshCw}
              onClick={() => void generateOverview()}
            >
              Generate overview
            </Button>
          </div>
        ) : null}
          </div>
        </div>
        <PriorityFixPlanModal
          target={selectedFixTarget}
          fingerprint={briefResult?.fingerprint ?? "default"}
          taskState={
            selectedFixTarget ? (taskStateByKey[selectedFixTarget.taskKey] ?? "idle") : "idle"
          }
          taskError={
            selectedFixTarget ? (taskErrorByKey[selectedFixTarget.taskKey] ?? null) : null
          }
          docUrl={
            selectedFixTarget
              ? (effectiveTaskByTitle[
                  priorityFixTaskTitle(selectedFixTarget.card.name, selectedFixTarget.fix)
                ]?.docUrl ?? null)
              : null
          }
          pageEdits={
            selectedFixTarget
              ? (agentRunsCtx?.runs ?? []).find(
                  (r) =>
                    r.title?.trim() ===
                      priorityFixTaskTitle(selectedFixTarget.card.name, selectedFixTarget.fix) &&
                    Array.isArray(r.result?.pageEdits) &&
                    r.result.pageEdits.length > 0,
                )?.result?.pageEdits
              : undefined
          }
          savedPlan={
            selectedFixTarget
              ? (sharedPlansByKey[selectedFixTarget.taskKey] ??
                  readCachedFixPlan(
                    briefResult?.fingerprint ?? "default",
                    selectedFixTarget.card.siteId,
                    selectedFixTarget.fix.title,
                  )?.plan ??
                  null)
              : null
          }
          readOnly={readOnly}
          onClose={() => setSelectedFixTarget(null)}
          onSendToTasks={handleSendToTasks}
        />
        <ClientMeetingNotesDrawer
          card={selectedMeetingNotesCard}
          shareToken={shareToken}
          fixes={
            selectedMeetingNotesCard
              ? (fixesBySiteId.get(selectedMeetingNotesCard.siteId) ?? [])
              : []
          }
          monthlyEditorial={
            selectedMeetingNotesCard
              ? (monthlyEditorialBySite[selectedMeetingNotesCard.siteId] ?? null)
              : null
          }
          onClose={() => setSelectedMeetingNotesCard(null)}
        />
      </div>
    </div>
  );
}
