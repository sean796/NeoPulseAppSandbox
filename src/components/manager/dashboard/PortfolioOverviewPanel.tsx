import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AgentWidgetCanvas } from "@/components/design-surface/AgentWidgetCanvas";
import { DesignHeroCard } from "@/components/design-surface/DesignHeroCard";
import { DesignLiveHeading } from "@/components/design-surface/DesignLiveHeading";
import { DesignStatusBar } from "@/components/design-surface/DesignStatusBar";
import { useDesignSurface, useSurfaceLayout } from "@/contexts/DesignSurfaceContext";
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
  userSetColor,
} from "@/lib/design-surface/design-surface-live-copy";
import { widgetIdsInLayout } from "@/lib/design-surface/design-surface-widgets";
import { PortfolioClientRows } from "@/components/manager/dashboard/PortfolioClientRows";
import { GoogleNewsReportSection, SitesOverviewHighlights } from "@/components/white-label-report/ReportingOverviewExtraSections";
import { fetchGoogleSeoArchive } from "@/lib/google-seo-updates/google-seo-live-prompt";
import type { GoogleSeoArchiveEntry } from "@/lib/google-seo-updates/google-seo-live-prompt";
import { selectLatestGoogleSeoEntryForSummary } from "@/lib/task-summary-email/task-summary-email-seo-updates";
import { fetchReportingOverviewShare } from "@/lib/reporting/reporting-overview-share-api";
import type { ReportingOverviewBrief } from "@/lib/reporting/reporting-overview-brief";
import type { QuarterEditorialTileStats } from "@/lib/wordpress-api/types";
import { portfolioToneCounts } from "@/lib/task-summary-email/task-summary-email-card-html";
import { readLatestCachedReportingOverviewBrief } from "@/lib/reporting/reporting-overview-brief";
import {
  buildPortfolioTodoRows,
  PortfolioClientTodoRows,
  type PortfolioTodoRow,
} from "@/components/manager/dashboard/PortfolioClientTodoRows";
import { PortfolioOverviewSplashOverlay } from "@/components/manager/dashboard/PortfolioOverviewSplashOverlay";
import type { WordPressSite } from "@/components/integrations/types";
import { useAgentRunsContext } from "@/contexts/use-agent-runs-context";
import { useTeam } from "@/contexts/TeamContext";
import { useWordPressSites } from "@/hooks/use-wordpress-sites";
import { propertyDashboardPath } from "@/lib/properties/property-dashboard-slug";
import {
  prefetchAllTeamTasks,
  readCachedTeamTasks,
  writeCachedTeamTasks,
} from "@/lib/reporting/client-report-team-tasks-cache";
import {
  readCachedReportingOverviewSnapshot,
  writeCachedReportingOverviewSnapshot,
} from "@/lib/reporting/reporting-overview-brief";
import {
  baselineClientCards,
  fetchWeeklySummaryMetrics,
  type WeeklySummaryMetrics,
} from "@/lib/task-summary-email/task-summary-email-metrics";
import {
  toneMeta,
  type TaskSummaryHighlightTone,
} from "@/lib/task-summary-email/task-summary-email-types";
import type { TeamTask } from "@/lib/tasks-types";
import { wordpressSiteMenuDisplayName } from "@/lib/wordpress-site-display-name";
import { RecentTrendChip } from "@/components/white-label-report/RecentTrendChip";
import { RecentTrendTicker } from "@/components/white-label-report/RecentTrendTicker";
import { useReportingRecentTrend } from "@/components/white-label-report/useReportingRecentTrend";

type ClientTodoGroup = {
  site: WordPressSite;
  name: string;
  rows: PortfolioTodoRow[];
  tone: TaskSummaryHighlightTone | null;
};

const TONE_FILTERS: { tone: TaskSummaryHighlightTone; label: string }[] = [
  { tone: "declining", label: "Negative" },
  { tone: "warming", label: "Warming" },
  { tone: "neutral", label: "Neutral" },
  { tone: "improving", label: "Positive" },
];

const TONE_RANK: Record<TaskSummaryHighlightTone, number> = {
  declining: 0,
  warming: 1,
  neutral: 2,
  improving: 3,
};

function toneBySiteId(metrics: WeeklySummaryMetrics | null): Map<string, TaskSummaryHighlightTone> {
  const map = new Map<string, TaskSummaryHighlightTone>();
  if (!metrics) return map;
  for (const card of baselineClientCards(metrics)) {
    map.set(card.siteId, card.tone);
  }
  return map;
}

function groupOpenTodosByClient(
  sites: WordPressSite[],
  teamTasks: TeamTask[],
  tones: Map<string, TaskSummaryHighlightTone>,
  keptDoneKeys: ReadonlySet<string>,
): ClientTodoGroup[] {
  return sites
    .map((site, index) => {
      const name = wordpressSiteMenuDisplayName(site);
      return {
        site,
        name,
        rows: buildPortfolioTodoRows(site, name, teamTasks, keptDoneKeys),
        tone: tones.get(site.id) ?? null,
        index,
      };
    })
    .sort((a, b) => {
      const rankA = a.tone ? TONE_RANK[a.tone] : 4;
      const rankB = b.tone ? TONE_RANK[b.tone] : 4;
      return rankA - rankB || a.index - b.index;
    })
    .map(({ index: _index, ...group }) => group);
}

/** Portfolio summary: every client with the open to-do titles that still need doing. */
export function PortfolioOverviewPanel({
  quarterStatsBySite,
  onAddSite,
}: {
  quarterStatsBySite?: Record<string, QuarterEditorialTileStats>;
  onAddSite?: () => void;
}) {
  const navigate = useNavigate();
  const { design } = useDesignSurface();
  const overviewLayout = useSurfaceLayout("sites.overview");
  const { runs } = useAgentRunsContext();
  const { sites, sitesReady } = useWordPressSites();
  const { activeTeam, loading: teamLoading } = useTeam();
  const teamId = activeTeam?.id;
  const cachedOnMount = teamId ? readCachedTeamTasks(teamId) : null;
  const [teamTasks, setTeamTasks] = useState<TeamTask[]>(() => cachedOnMount ?? []);
  const [teamTasksReady, setTeamTasksReady] = useState(() => Boolean(cachedOnMount));
  const [metrics, setMetrics] = useState<WeeklySummaryMetrics | null>(
    () => readCachedReportingOverviewSnapshot()?.metrics ?? null,
  );
  const contentReady = sitesReady && teamTasksReady;
  const [toneFilter, setToneFilter] = useState<TaskSummaryHighlightTone | null>(null);
  const [rowScope, setRowScope] = useState<"attention" | "all">("attention");
  const [loadedBrief, setLoadedBrief] = useState<ReportingOverviewBrief | null>(null);
  const [newsEntry, setNewsEntry] = useState<GoogleSeoArchiveEntry | null>(null);
  const [keptDoneKeys, setKeptDoneKeys] = useState<string[]>([]);
  const [todoRevision, setTodoRevision] = useState(0);
  const keptDoneSet = useMemo(() => new Set(keptDoneKeys), [keptDoneKeys]);
  const tones = useMemo(() => toneBySiteId(metrics), [metrics]);
  const recentTrend = useReportingRecentTrend(metrics);
  const groups = useMemo(
    () => groupOpenTodosByClient(sites, teamTasks, tones, keptDoneSet),
    [sites, sitesReady, teamTasks, teamTasksReady, tones, keptDoneSet, todoRevision],
  );
  const overviewCards = useMemo(() => (metrics ? baselineClientCards(metrics) : []), [metrics]);
  const overviewCounts = useMemo(() => portfolioToneCounts(overviewCards), [overviewCards]);
  const overviewBrief = loadedBrief ?? readLatestCachedReportingOverviewBrief()?.brief ?? null;
  const placedWidgets = useMemo(
    () => widgetIdsInLayout(overviewLayout, design.customWidgets),
    [overviewLayout, design.customWidgets],
  );
  const showHighlights = placedWidgets.has("sites.overview_highlights");
  const showNews = placedWidgets.has("sites.overview_news");
  const surfaceBg = userSetColor(design, "appSurfaceBg");
  const panelBg = userSetColor(design, "appPanelBg");
  const rowInk = userSetColor(design, "primaryInk") ?? "#ffffff";
  const rowMuted = userSetColor(design, "mutedText") ?? "#a1a1aa";

  useEffect(() => {
    if (!teamId) {
      if (teamLoading) return;
      setTeamTasks([]);
      setTeamTasksReady(true);
      return;
    }
    let cancelled = false;
    const cached = readCachedTeamTasks(teamId);
    if (cached) {
      setTeamTasks(cached);
      setTeamTasksReady(true);
    } else {
      setTeamTasks([]);
      setTeamTasksReady(false);
    }
    prefetchAllTeamTasks(teamId)
      .then((all) => {
        if (cancelled) return;
        setTeamTasks(all);
        setTeamTasksReady(true);
      })
      .catch(() => {
        if (!cancelled && !cached) {
          setTeamTasks([]);
          setTeamTasksReady(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [teamId, teamLoading]);

  useEffect(() => {
    if (!teamId || !teamTasksReady) return;
    writeCachedTeamTasks(teamId, teamTasks);
  }, [teamId, teamTasks, teamTasksReady]);

  useEffect(() => {
    const controller = new AbortController();
    fetchWeeklySummaryMetrics(controller.signal)
      .then((fresh) => {
        if (controller.signal.aborted) return;
        writeCachedReportingOverviewSnapshot(fresh);
        setMetrics(fresh);
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!showHighlights && !showNews) return;
    const controller = new AbortController();
    if (showNews) {
      fetchGoogleSeoArchive()
        .then((archive) => {
          if (controller.signal.aborted) return;
          setNewsEntry(selectLatestGoogleSeoEntryForSummary(archive.entries));
        })
        .catch(() => {});
    }
    if (showHighlights && !readLatestCachedReportingOverviewBrief()?.brief) {
      fetchReportingOverviewShare(undefined, controller.signal)
        .then((share) => {
          if (controller.signal.aborted) return;
          const next = share.briefSnapshot?.brief;
          if (next) setLoadedBrief(next);
        })
        .catch(() => {});
    }
    return () => controller.abort();
  }, [showHighlights, showNews]);

  const visibleGroups = toneFilter ? groups.filter((group) => group.tone === toneFilter) : groups;

  const clientsWidget = (
    <div
      className={`flex min-h-[210px] flex-col ${surfaceBg ? "" : "bg-black"}`}
      style={surfaceBg ? { backgroundColor: surfaceBg } : undefined}
    >
      {!contentReady ? (
        <div className="min-h-[210px]" aria-hidden />
      ) : groups.length === 0 ? (
        <p className="px-3 py-2 text-base text-muted-foreground">No clients.</p>
      ) : (
        <div className="flex w-full flex-col gap-3">
          <div className="flex h-11 w-full items-center gap-2" role="group" aria-label="Filter clients by priority">
            {TONE_FILTERS.map((filter) => {
              const meta = toneMeta(filter.tone);
              const active = toneFilter === filter.tone;
              const count = metrics
                ? groups.filter((group) => group.tone === filter.tone).length
                : 0;
              return (
                <button
                  key={filter.tone}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setToneFilter((current) => (current === filter.tone ? null : filter.tone))}
                  className={`inline-flex h-8 items-center gap-2 rounded-full px-3 text-base font-medium ${
                    active ? "bg-white/[0.08]" : panelBg ? "" : "bg-[#141416]"
                  }`}
                  style={active || !panelBg ? { color: meta.dot } : { color: meta.dot, backgroundColor: panelBg }}
                >
                  <span>{filter.label}</span>
                  <span className="min-w-[1.25rem] text-right tabular-nums">{count}</span>
                </button>
              );
            })}
          </div>
          {visibleGroups.length === 0 ? (
            <p className="px-3 py-2 text-base text-muted-foreground">No clients.</p>
          ) : null}
          {visibleGroups.map((group) => {
            const tone = group.tone ? toneMeta(group.tone) : null;
            return (
            <section
              key={group.site.id}
              aria-label={`${group.name} to-do tasks`}
              className={`flex w-full flex-col overflow-hidden rounded-md px-5 py-[0.4375rem] ${panelBg ? "" : "bg-[#141416]"}`}
              style={{ borderLeft: `4px solid ${tone?.border ?? "#27272a"}`, ...(panelBg ? { backgroundColor: panelBg } : {}) }}
            >
              <div className="flex w-full flex-col rounded bg-black/50 px-3.5 py-[0.3125rem]">
                <div className="flex h-8 items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <Link
                      to={propertyDashboardPath(group.site)}
                      aria-label={`Open ${group.name} report`}
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center"
                      style={{ color: tone?.dot ?? "#a1a1aa" }}
                    >
                      <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-zinc-900 hover:bg-zinc-800">
                      <svg
                        className="lucide h-5 w-5 -scale-x-100"
                        xmlns="http://www.w3.org/2000/svg"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden
                      >
                        <path d="M6 11.5v6" />
                        <path d="M6 17.5h7.5" />
                        <path d="M7 16.2l2.2-1.8 1.8 1.2 2.4-2.6" />
                        <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                        <path d="M15 3h6v6" />
                        <path d="M10 14 21 3" />
                      </svg>
                      </span>
                    </Link>
                    <RecentTrendChip
                      tone={group.tone}
                      trend={recentTrend.bySiteId.get(group.site.id)?.recentTrend ?? null}
                    />
                    <h4 className="truncate text-base font-bold text-white">{group.name}</h4>
                  </div>
                  <span className="shrink-0 text-base tabular-nums text-zinc-500">{group.rows.length}</span>
                </div>
                <RecentTrendTicker
                  text={recentTrend.bySiteId.get(group.site.id)?.ticker ?? null}
                  unavailable={recentTrend.unavailable}
                />
                {group.rows.length === 0 ? (
                  <p className="py-1.5 text-base text-muted-foreground">No open to-do tasks.</p>
                ) : (
                  <PortfolioClientTodoRows
                    site={group.site}
                    siteName={group.name}
                    rows={group.rows}
                    teamId={teamId}
                    teamTasks={teamTasks}
                    runs={runs}
                    metrics={metrics}
                    onTeamTasks={setTeamTasks}
                    onKeptDone={(key, keep) => {
                      setKeptDoneKeys((prev) => {
                        if (keep) return prev.includes(key) ? prev : [...prev, key];
                        return prev.filter((entry) => entry !== key);
                      });
                    }}
                    onChanged={() => setTodoRevision((value) => value + 1)}
                    onOpenPlan={(title) => {
                      const planTitle = title.trim();
                      if (!planTitle) return;
                      navigate(`${propertyDashboardPath(group.site)}?plan=${encodeURIComponent(planTitle)}`);
                    }}
                  />
                )}
              </div>
            </section>
            );
          })}
        </div>
      )}
    </div>
  );

  return (
    <div
      className={`relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden ${surfaceBg ? "" : "bg-black"}`}
      style={surfaceBg ? { backgroundColor: surfaceBg } : undefined}
    >
      <AgentWidgetCanvas
        surfaceId="sites.overview"
        className="animate-profile-fade flex min-h-0 flex-1 flex-col gap-0 overflow-y-auto px-5 py-4"
        widgets={{
          "sites.overview_news": () => (showNews ? <GoogleNewsReportSection entry={newsEntry} /> : null),
          "sites.overview_clients": (node) =>
            node?.style?.listStyle === "rows" ? (
              <PortfolioClientRows
                groups={groups}
                cardsBySiteId={new Map(overviewCards.map((card) => [card.siteId, card]))}
                statsBySite={quarterStatsBySite}
                scope={rowScope}
                contentReady={contentReady}
                onScope={setRowScope}
                onAddSite={onAddSite}
                surfaceBg={surfaceBg}
                ink={rowInk}
                muted={rowMuted}
              />
            ) : (
              clientsWidget
            ),
          "sites.overview_highlights": () =>
            showHighlights ? <SitesOverviewHighlights items={overviewBrief?.highlights ?? []} /> : null,
          "sites.overview_actions": () => null,
          "sites.overview_changelog": () => null,
          "core.live_heading": (node) => {
            const mode = node?.props?.mode;
            if (mode === "portfolio_sentence") {
              return (
                <DesignLiveHeading
                  text={portfolioSentence(overviewCounts, overviewBrief?.headline)}
                  subtitle={portfolioCountsLine(overviewCounts)}
                />
              );
            }
            return (
              <DesignLiveHeading
                text={portfolioNeedHeadline(overviewCounts)}
                subtitle={portfolioCountsLine(overviewCounts)}
              />
            );
          },
          "overview.status_bar": () => <DesignStatusBar counts={overviewCounts} />,
          "overview.hero_card": (node) => {
            const variant = node?.props?.variant === "do_this_first" ? "do_this_first" : "biggest_drop";
            const drop = biggestDropCard(overviewCards);
            const first = firstPrioritySite(overviewCards);
            const card = variant === "do_this_first" ? first : drop ?? first;
            const site = card ? sites.find((row) => row.id === card.siteId) : undefined;
            const siteFix = overviewBrief?.siteCallouts?.find((row) => row.siteId === card?.siteId)?.fixes[0]?.title;
            const fix = fixForSameSite({
              siteName: card?.name,
              siteFixTitle: siteFix,
              immediateActions: overviewBrief?.immediateActions,
              cardCallout: card?.callout,
              openTasks: card?.openTasks,
              fallback: variant === "do_this_first" ? "Open the next site" : "Open the biggest drop",
            });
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
                fix={fix}
                spotlight={{
                  label:
                    variant === "do_this_first"
                      ? `Do this first · ${card?.name ?? "No site yet"}`
                      : `Biggest drop · ${card?.name ?? "No site yet"}`,
                  value: spotlight.value,
                  unit: "GA4 sessions",
                  direction: spotlight.direction,
                }}
                onOpen={site ? () => navigate(propertyDashboardPath(site)) : undefined}
              />
            );
          },
        }}
      />
      <PortfolioOverviewSplashOverlay visible={!contentReady} />
    </div>
  );
}
