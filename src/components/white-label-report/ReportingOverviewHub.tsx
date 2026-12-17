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
  RefreshCw,
  Wand2,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { Button, Checkbox, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/ui";
import { GoogleDocBrandIcon } from "@/components/shared/GoogleDocBrandIcon";
import { AiVisibilitySentimentTile, CLIENT_METRIC_TILE_GRID, SessionCompareTile } from "@/components/white-label-report/SessionCompareTile";
import { RecentTrendChip } from "@/components/white-label-report/RecentTrendChip";
import { RecentTrendTicker } from "@/components/white-label-report/RecentTrendTicker";
import { useReportingRecentTrend } from "@/components/white-label-report/useReportingRecentTrend";
import { ReportingOverviewSiteDock } from "@/components/white-label-report/ReportingOverviewSiteDock";
import { useSurfaceLayout } from "@/contexts/DesignSurfaceContext";
import { reportingOverviewDock } from "@/lib/design-surface/app-shell-nav";
import type { ReportingRecentTrendSite } from "@/lib/reporting/reporting-recent-trend";
import { DASHBOARD_LIST_CHECKBOX_CLASS } from "@/components/shared/workspace-checkbox-styles";
import { useTeam } from "@/contexts/TeamContext";
import { AgentRunsContext } from "@/contexts/agent-runs-react-context";
import { pulseAssigneeIds } from "@/lib/chat-neo-pulse";
import { buildPriorityFixExecution } from "@/lib/reporting/build-priority-fix-execution";
import {
  legacyConnectedSiteTaskTitle,
  stripConnectedSiteTaskTitle,
} from "@/lib/tasks-connected-site-title";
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
  baselineClientCards,
  fetchWeeklySummaryMetrics,
  type WeeklySummaryMetrics,
} from "@/lib/task-summary-email/task-summary-email-metrics";
import {
  aiDeltaPill,
  formatAddedMonth,
  seasonLabelPill,
  sessionsDeltaPill,
  weekDeltaPill,
  portfolioToneCounts,
  type DeltaPill,
} from "@/lib/task-summary-email/task-summary-email-card-html";
import {
  toneMeta,
  type TaskSummaryClientCard as ClientCard,
  type TaskSummaryHighlightTone as CardTone,
} from "@/lib/task-summary-email/task-summary-email-types";
import { TaskSummaryPortfolioBar } from "@/components/manager/tasks/summary/TaskSummaryClientCard";
import { DesignHeroCard } from "@/components/design-surface/DesignHeroCard";
import { DesignLiveHeading } from "@/components/design-surface/DesignLiveHeading";
import { DesignStatusBar } from "@/components/design-surface/DesignStatusBar";
import {
  biggestDropCard,
  firstPrioritySite,
  fixForSameSite,
  formatDeltaPct,
  heroSiteContext,
  portfolioCountsLine,
  portfolioNeedHeadline,
  portfolioSentence,
  spotlightNumber,
} from "@/lib/design-surface/design-surface-live-copy";
import {
  computeReportingMetricsFingerprint,
  getOrGenerateReportingOverviewBrief,
  readDonePriorityFixesBySite,
  writeDonePriorityFixesBySite,
  type DonePriorityFixesBySite,
  readCachedReportingOverviewBrief,
  readCachedReportingOverviewSnapshot,
  REPORTING_OVERVIEW_SNAPSHOT_VERSION,
  readLatestCachedReportingOverviewBrief,
  refreshSitePriorityFixes,
  writeCachedReportingOverviewBrief,
  writeCachedReportingOverviewSnapshot,
  type ClientMeetingNotes,
  type PriorityFix,
  type ReportingOverviewBriefResult,
} from "@/lib/reporting/reporting-overview-brief";
import { ClientMeetingNotesDrawer } from "@/components/white-label-report/ClientMeetingNotesDrawer";
import { MeetingBriefCsrButton } from "@/components/white-label-report/MeetingBriefCsrButton";
import { readCachedFixPlan, type DetailedFixPlan } from "@/lib/reporting/reporting-fix-plan";
import {
  createPlanReceiptGoogleDoc,
  fetchRollbackCandidates,
  recordSeoOutcomeBaseline,
  type SeoRollbackCandidate,
} from "@/lib/reporting/reporting-outcomes-api";
import {
  formatDetailedPlanForTask,
  formatDetailedPlanReceiptHtml,
  PriorityFixPlanModal,
  type SelectedFixModalTarget,
} from "@/components/white-label-report/PriorityFixPlanModal";
import { ReportingStudioSplashOverlay } from "@/components/white-label-report/ReportingStudioSplashOverlay";
import { AgentWidgetCanvas } from "@/components/design-surface/AgentWidgetCanvas";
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
      className="shrink-0 rounded-md px-2.5 py-0.5 text-base font-bold tabular-nums whitespace-nowrap"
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
  neo_mcp: { label: "Neo MCP edit", color: "var(--app-data-accent)", Icon: Wrench },
  creator_studio: { label: "Creator Studio", color: "var(--app-warning)", Icon: MessageSquare },
};

type PriorityFixTaskRef = { id: number; status: string; docUrl?: string };

function priorityFixTaskTitle(siteName: string, fix: PriorityFix): string {
  return stripConnectedSiteTaskTitle(siteName, fix.title).slice(0, 180);
}

function taskRefForFix(
  taskByTitle: Record<string, PriorityFixTaskRef>,
  siteName: string,
  fix: PriorityFix,
): PriorityFixTaskRef | undefined {
  const title = priorityFixTaskTitle(siteName, fix);
  return taskByTitle[title] ?? taskByTitle[legacyConnectedSiteTaskTitle(siteName, fix)];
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
              ? "bg-app-accent text-black"
              : "bg-zinc-900 text-app-data"
            : "bg-zinc-900 text-app-data"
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
            title="Google Doc"
            aria-label={`Open Google Doc for fix ${index + 1} for ${siteName}`}
            className={`${PRIORITY_FIX_ICON_BTN} transition-colors hover:bg-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary`}
          >
            <GoogleDocBrandIcon />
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
            ? "text-app-danger hover:bg-zinc-800"
            : "text-zinc-400 hover:bg-zinc-800 hover:text-app-data"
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
  onOpenMeetingNotes,
  siteName,
}: {
  reportUrl?: string | null;
  onOpenMeetingNotes: () => void;
  siteName: string;
}) {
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
          <span className={`${CARD_ACTION_DISC} bg-app-accent text-black`}>
            <ChartColumn className="h-3.5 w-3.5" aria-hidden />
          </span>
          Report
        </a>
      ) : null}
      <MeetingBriefCsrButton siteName={siteName} onClick={onOpenMeetingNotes} />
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
  monthlyEditorial,
  onSelect,
  onOpenPlan,
  onSendToTasks,
  onToggleDone,
  onRefreshFixes,
  onOpenMeetingNotes,
  recentTrend,
  recentTrendUnavailable,
}: {
  card: ClientCard;
  fixes: PriorityFix[];
  taskStateByKey: Record<string, TaskState>;
  taskByTitle: Record<string, PriorityFixTaskRef>;
  refreshingFixes: boolean;
  refreshError: string | null;
  readOnly: boolean;
  reportUrl?: string | null;
  monthlyEditorial?: MonthlyEditorialSummary | null;
  recentTrend: ReportingRecentTrendSite | null;
  recentTrendUnavailable: boolean;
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
}) {
  const tone = toneMeta(card.tone);
  const {
    sessionsMonthly,
    sessionsMonthlyPrior,
    sessionsMonthlyPct,
    clicks7d,
    clicks7dPrior,
    clicks7dPct,
    weekLabel,
    priorWeekLabel,
    monthLabel,
    priorMonthLabel,
    addedDate,
    seasonLabel,
    aiVisibilityPct,
    aiVisibilityDelta,
    aiSentimentScore,
  } = card.metrics;
  const addedLabel = card.tone === "warming" ? formatAddedMonth(addedDate) : null;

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
        <RecentTrendChip tone={card.tone} trend={recentTrend?.recentTrend ?? null} />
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
      <div className={CLIENT_METRIC_TILE_GRID}>
          <SessionCompareTile
            heading="MOM - Clicks"
            period="month"
            ariaLabel={
              monthLabel && priorMonthLabel
                ? `Month over month clicks, ${monthLabel} vs ${priorMonthLabel}`
                : "Month over month clicks"
            }
            headerExtra={
              <>
                {addedLabel ? (
                  <span className="text-base tabular-nums text-zinc-500">Added {addedLabel}</span>
                ) : null}
                <MetricPill pill={seasonLabelPill(seasonLabel)} />
              </>
            }
            delta={<MetricPill pill={sessionsDeltaPill(sessionsMonthlyPct, card.tone)} />}
            nowLabel="Now"
            priorLabel="Prev"
            current={sessionsMonthly}
            prior={sessionsMonthlyPrior}
            barColor={tone.dot}
            emptyLabel="No GA4 data"
          />
          <SessionCompareTile
            heading="WOW - Clicks"
            period="week"
            ariaLabel={
              weekLabel && priorWeekLabel
                ? `Week over week clicks, ${weekLabel} vs ${priorWeekLabel}`
                : "Week over week clicks"
            }
            delta={<MetricPill pill={weekDeltaPill(clicks7dPct ?? null)} />}
            nowLabel="Now"
            priorLabel="Prev"
            current={clicks7d ?? null}
            prior={clicks7dPrior ?? null}
            barColor="#84bd00"
            emptyLabel="No weekly clicks"
          />

          <AiVisibilitySentimentTile
            visibilityPct={aiVisibilityPct}
            sentimentScore={aiSentimentScore ?? null}
            delta={<MetricPill pill={aiDeltaPill(aiVisibilityDelta)} />}
          />
      </div>
  );

  return (
    <div
      className="flex w-full flex-col rounded-md bg-app-panel px-5 py-4 transition-colors hover:bg-app-panel-hover"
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
          onOpenMeetingNotes={onOpenMeetingNotes}
          siteName={card.name}
        />
      </div>
      <RecentTrendTicker text={recentTrend?.ticker ?? null} unavailable={recentTrendUnavailable} />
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
          style={{ borderLeft: "2px solid var(--app-accent)" }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-base font-semibold uppercase tracking-wider text-app-accent">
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
                  className="text-zinc-200 underline decoration-zinc-600 underline-offset-4 transition-colors hover:text-app-accent"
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
                  className="text-zinc-200 underline decoration-zinc-600 underline-offset-4 transition-colors hover:text-app-accent"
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
          style={{ borderLeft: "2px solid var(--app-data-accent)" }}
        >
          <div className="flex items-center justify-between gap-2 border-b border-zinc-800/80 pb-2">
            <span className="text-base font-semibold uppercase tracking-wider text-app-data">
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
                      ? "text-app-danger hover:bg-zinc-800"
                      : "text-zinc-400 hover:bg-zinc-800 hover:text-app-data"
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
                taskRefForFix(taskByTitle, card.name, fix);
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
  const overviewDock = reportingOverviewDock(useSurfaceLayout("reporting.overview").shell);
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
  const recentTrend = useReportingRecentTrend(metrics);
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
      const dedicated = run.result?.completionDocWebViewLink?.trim() ?? "";
      const web = run.result?.googleDriveWebViewLink?.trim() ?? "";
      const link = dedicated.includes("docs.google.com")
        ? dedicated
        : web.includes("docs.google.com/document")
          ? web
          : "";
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
  const metricsRef = useRef(metrics);
  metricsRef.current = metrics;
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
      const existing = taskRefForFix(taskByTitle, siteName, fix);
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
            const siteUrl = metrics
              ? baselineClientCards(metrics).find((c) => c.siteId === siteId)?.siteUrl
              : undefined;
            const res = await createProjectTask(teamId, projectId, {
              title,
              status: "done",
              description: formatDetailedPlanForTask(fix, null, null, siteUrl),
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
    [activeTeam?.id, doneFixesBySite, metrics, taskByTitle],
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
        const briefDoc = await createPlanReceiptGoogleDoc({
          siteName,
          title: `${title} - Task Brief`,
          markdownContent: formatDetailedPlanForTask(fix, plan, null, matchedCard?.siteUrl),
          htmlContent: formatDetailedPlanReceiptHtml(fix, plan, null, matchedCard?.siteUrl),
        });
        if (!briefDoc.ok || !briefDoc.webViewLink) {
          setTaskStateByKey((prev) => ({ ...prev, [taskKey]: "error" }));
          setTaskErrorByKey((prev) => ({
            ...prev,
            [taskKey]: briefDoc.error ?? "Failed to create task brief Google Doc.",
          }));
          return;
        }
        const res = await createProjectTask(teamId, projectId, {
          title,
          description: formatDetailedPlanForTask(fix, plan, briefDoc.webViewLink, matchedCard?.siteUrl),
          assigneeIds: pulseAssigneeIds(members),
          wordpressSiteId: siteId,
          wordpressSiteIds: [siteId],
          executionKind,
          executionPayload,
          links: [{ url: briefDoc.webViewLink, label: "Task Brief (Google Doc)" }],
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
                .map((t) => stripConnectedSiteTaskTitle(client.site.name, t.title));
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
            version: 10,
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
                .map((t) => stripConnectedSiteTaskTitle(client.site.name, t.title));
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

    const held = metricsRef.current;
    const metricsLackSentiment = Boolean(
      held?.clients.some((client) => {
        const blocks = [client.monthly?.ai, client.weekly?.ai];
        return blocks.some((ai) => ai != null && !Object.prototype.hasOwnProperty.call(ai, "sentimentScore"));
      }),
    );
    if (!hasInitialCache) {
      void loadCachedOverview();
    } else if (metricsLackSentiment) {
      void fetchWeeklySummaryMetrics(ctrl.signal)
        .then((data) => {
          if (ctrl.signal.aborted) return;
          writeCachedReportingOverviewSnapshot(data);
          setMetrics(data);
        })
        .catch(() => {});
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
  }, [hasInitialCache, loadCachedOverview, shareToken, REPORTING_OVERVIEW_SNAPSHOT_VERSION]);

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
          if (taskRefForFix(taskByTitle, card.name, f)?.status === "done") {
            pushDone(f);
          }
        }
        const openFromTasks: PriorityFix[] = [];
        for (const t of teamTasks) {
          const matchesSite =
            t.wordpressSiteId === siteId ||
            (Array.isArray(t.wordpressSiteIds) && t.wordpressSiteIds.includes(siteId)) ||
            t.title.startsWith(prefix);
          if (!matchesSite) continue;
          const displayTitle = stripConnectedSiteTaskTitle(card.name, t.title);
          if (!displayTitle) continue;
          const route: PriorityFix["route"] =
            t.executionKind === "post_creator" || /blog|service area|guide|post/i.test(displayTitle)
              ? "creator_studio"
              : "neo_mcp";
          if (t.status === "done") {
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
          if (taskRefForFix(taskByTitle, card.name, fix)?.status !== "done") continue;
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
        (f) => taskRefForFix(taskByTitle, card.name, f)?.status === "done",
      );
      const previousTitles = existingFixes.map((f) => f.title);
      const doneTitles = teamTasks
        .filter(
          (t) =>
            t.status === "done" &&
            (t.wordpressSiteId === card.siteId ||
              (Array.isArray(t.wordpressSiteIds) && t.wordpressSiteIds.includes(card.siteId)) ||
              t.title.startsWith(sitePrefix)),
        )
        .map((t) => stripConnectedSiteTaskTitle(card.name, t.title));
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
    [fixesBySiteId, metrics, taskByTitle, teamTasks],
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

      <div
        className={`flex min-h-0 flex-1 overflow-hidden${overviewDock?.side === "right" ? " flex-row-reverse" : ""}`}
      >
        {overviewDock ? (
          <ReportingOverviewSiteDock
            cards={cards}
            width={overviewDock.width}
            onSelectSite={onSelectSite}
          />
        ) : null}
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
          <div className="flex items-center justify-between gap-4 rounded-md bg-app-panel px-5 py-4" style={{ borderLeft: "4px solid var(--app-danger)" }}>
            <div className="flex items-center gap-2.5 text-base text-zinc-200">
              <AlertCircle className="h-5 w-5 shrink-0 text-app-danger" aria-hidden />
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
                className="flex flex-col gap-2 rounded-md bg-app-panel px-5 py-3.5"
                style={{ borderLeft: "4px solid var(--app-danger)" }}
              >
                <span className="text-base font-semibold uppercase tracking-wider text-app-danger">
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
                        <span className="shrink-0 rounded-md bg-zinc-900 px-2.5 py-0.5 font-bold tabular-nums text-app-danger">
                          {r.bestDeltaPct.toFixed(1)}% sessions
                        </span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
            <AgentWidgetCanvas
              surfaceId="reporting.overview"
              widgets={{
                "core.live_heading": (node) => {
                  const counts = portfolioToneCounts(cards);
                  if (node?.props?.mode === "portfolio_sentence") {
                    return (
                      <DesignLiveHeading
                        text={portfolioSentence(counts, briefResult?.brief.headline)}
                        subtitle={portfolioCountsLine(counts)}
                      />
                    );
                  }
                  return (
                    <DesignLiveHeading
                      text={portfolioNeedHeadline(counts)}
                      subtitle={portfolioCountsLine(counts)}
                    />
                  );
                },
                "overview.status_bar": () => <DesignStatusBar counts={portfolioToneCounts(cards)} />,
                "overview.hero_card": (node) => {
                  const variant = node?.props?.variant === "do_this_first" ? "do_this_first" : "biggest_drop";
                  const drop = biggestDropCard(cards);
                  const first = firstPrioritySite(cards);
                  const card = variant === "do_this_first" ? first : drop ?? first;
                  const callout = briefResult?.brief.siteCallouts.find((row) => row.siteId === card?.siteId);
                  const spotlight = spotlightNumber(card?.metrics.sessionsMonthlyPct);
                  const heroStyle = node?.style?.heroStyle === "spotlight" ? "spotlight" : "default";
                  return (
                    <DesignHeroCard
                      heroStyle={heroStyle}
                      metric={
                        variant === "do_this_first"
                          ? card?.name ?? "No site yet"
                          : formatDeltaPct(card?.metrics.sessionsMonthlyPct, "GA4 sessions")
                      }
                      context={card ? heroSiteContext(card.name, card.subtitle) : "No portfolio metrics yet"}
                      fix={fixForSameSite({
                        siteName: card?.name,
                        siteFixTitle: callout?.fixes[0]?.title,
                        immediateActions: briefResult?.brief.immediateActions,
                        cardCallout: card?.callout,
                        openTasks: card?.openTasks,
                        fallback: variant === "do_this_first" ? "Open the next site" : "Open the biggest drop",
                      })}
                      spotlight={{
                        label:
                          variant === "do_this_first"
                            ? `Do this first · ${card?.name ?? "No site yet"}`
                            : `Biggest drop · ${card?.name ?? "No site yet"}`,
                        value: spotlight.value,
                        unit: "GA4 sessions",
                        direction: spotlight.direction,
                      }}
                      onOpen={card && onSelectSite ? () => onSelectSite(card.siteId) : undefined}
                    />
                  );
                },
                "overview.portfolio_bar": () => (
                  <>
                    <TaskSummaryPortfolioBar cards={cards} />
                    {briefResult?.brief.headline ? (
                      <section
                        className="mt-4 bg-zinc-900/60 px-5 py-3.5"
                        style={{ borderLeft: "2px solid var(--app-accent)" }}
                      >
                        <p className="text-lg font-semibold text-white">{briefResult.brief.headline}</p>
                      </section>
                    ) : null}
                  </>
                ),
                "overview.google_news": () => <GoogleNewsReportSection entry={googleNewsEntry} />,
                "overview.brief_highlights": () =>
                  briefError ? (
                    <div
                      className="flex items-center justify-between gap-4 rounded-md bg-app-panel px-5 py-4"
                      style={{ borderLeft: "4px solid var(--app-danger)" }}
                    >
                      <span className="text-base text-zinc-200">{briefError}</span>
                      <Button type="button" variant="tool" onClick={() => void generateOverview()}>
                        Retry brief
                      </Button>
                    </div>
                  ) : (
                    <BriefBulletCard
                      title="Highlights"
                      accent="var(--app-accent)"
                      items={briefResult?.brief.highlights ?? []}
                      emptyLabel="No portfolio highlights yet."
                      loading={briefLoading && !briefResult}
                    />
                  ),
                "overview.brief_focus": () =>
                  briefError ? null : (
                    <BriefBulletCard
                      title="Anomalies & Warnings"
                      accent="var(--app-danger)"
                      items={briefResult?.brief.warnings ?? []}
                      emptyLabel="No anomalies or warnings flagged."
                      loading={briefLoading && !briefResult}
                    />
                  ),
                "overview.brief_wins": () =>
                  briefError ? null : (
                    <BriefBulletCard
                      title="Immediate Actions"
                      accent="var(--app-warning)"
                      items={briefResult?.brief.immediateActions ?? []}
                      emptyLabel="No immediate actions required."
                      loading={briefLoading && !briefResult}
                    />
                  ),
                "overview.brief_risks": () =>
                  briefError ? null : (
                    <BriefBulletCard
                      title="Recommendations"
                      accent="var(--app-data-accent)"
                      items={briefResult?.brief.recommendations ?? []}
                      emptyLabel="No recommendations yet."
                      loading={briefLoading && !briefResult}
                    />
                  ),
                "overview.pulse_changelog": () => <PulseChangelogSection entry={changelogEntry} />,
                "overview.filters_bar": () => (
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
                ),
                "overview.site_cards_grid": () =>
                  visibleCards.length === 0 ? (
                    <div className="rounded-md bg-app-panel px-5 py-6 text-base text-muted-foreground">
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
                          monthlyEditorial={monthlyEditorialBySite[card.siteId] ?? null}
                          recentTrend={recentTrend.bySiteId.get(card.siteId) ?? null}
                          recentTrendUnavailable={recentTrend.unavailable}
                          onSelect={
                            readOnly || !onSelectSite ? undefined : () => onSelectSite(card.siteId)
                          }
                          onOpenPlan={setSelectedFixTarget}
                          onSendToTasks={handleSendToTasks}
                          onToggleDone={handleToggleFixDone}
                          onRefreshFixes={() => void handleRefreshSiteFixes(card)}
                          onOpenMeetingNotes={() => setSelectedMeetingNotesCard(card)}
                        />
                      ))}
                    </div>
                  ),
              }}
            />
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
              ?                   (taskRefForFix(
                  effectiveTaskByTitle,
                  selectedFixTarget.card.name,
                  selectedFixTarget.fix,
                )?.docUrl ?? null)
              : null
          }
          pageEdits={
            selectedFixTarget
              ? (agentRunsCtx?.runs ?? []).find(
                  (r) =>
                    (r.title?.trim() ===
                      priorityFixTaskTitle(selectedFixTarget.card.name, selectedFixTarget.fix) ||
                      r.title?.trim() ===
                        legacyConnectedSiteTaskTitle(
                          selectedFixTarget.card.name,
                          selectedFixTarget.fix.title,
                        )) &&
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
