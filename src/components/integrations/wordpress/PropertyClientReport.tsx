import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  ChartColumn,
  Check,
  CheckCircle2,
  Circle,
  ClipboardList,
  ExternalLink,
  Link2,
  MessageSquare,
  NotebookPen,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { useTeam } from "@/contexts/TeamContext";
import { ClientMeetingNotesDrawer } from "@/components/white-label-report/ClientMeetingNotesDrawer";
import { PropertyClientHighlights, PropertyClientKpiRow } from "./PropertyClientLowerPanels";
import { openOrganicReporting } from "@/lib/reporting-nav";
import { fetchAllTeamTasks } from "@/lib/tasks-api-projects";
import type { TeamTask } from "@/lib/tasks-types";
import {
  readCachedReportingOverviewSnapshot,
  readLatestCachedReportingOverviewBrief,
  writeCachedReportingOverviewSnapshot,
  type PriorityFix,
} from "@/lib/reporting/reporting-overview-brief";
import { fetchWeeklySummaryMetrics } from "@/lib/task-summary-email/task-summary-email-metrics";
import type { WeeklySummaryMetrics } from "@/lib/task-summary-email/task-summary-email-types";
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
import { baselineClientCards } from "@/lib/task-summary-email/task-summary-email-metrics";
import { toneMeta } from "@/lib/task-summary-email/task-summary-email-types";
import { isWhiteLabelOk, issueWhiteLabelShareLink } from "@/lib/white-label-report/white-label-report-api";

const ROUTE_META: Record<PriorityFix["route"], { label: string; color: string; Icon: LucideIcon }> = {
  neo_mcp: { label: "Neo MCP edit", color: "#22d3ee", Icon: Wrench },
  creator_studio: { label: "Creator Studio", color: "#f59e0b", Icon: MessageSquare },
};

const CARD_ACTION_PILL =
  "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-zinc-900 pl-1 pr-2.5 text-base font-medium text-zinc-100 transition-colors hover:bg-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50";

const CARD_ACTION_DISC = "inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full";

function MetricPill({ pill }: { pill: DeltaPill | null }) {
  if (!pill) return null;
  return (
    <span
      className="shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-base font-bold tabular-nums"
      style={{ background: pill.bg, color: pill.fg }}
    >
      {pill.label}
    </span>
  );
}

export function PropertyClientReport({
  siteId,
  siteName,
  siteUrl,
  logoUrl,
  logoTheme,
  packageLabel,
  keyword,
  locationLabel,
  editing,
  editPanel,
  actionButtons,
}: {
  siteId: string;
  siteName: string;
  siteUrl: string;
  logoUrl?: string | null;
  logoTheme?: "black" | "white";
  packageLabel?: string | null;
  keyword?: string;
  locationLabel?: string;
  editing?: boolean;
  editPanel?: ReactNode;
  actionButtons?: ReactNode;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const { activeTeam } = useTeam();
  const teamId = activeTeam?.id;
  const [teamTasks, setTeamTasks] = useState<TeamTask[]>([]);
  const [shareState, setShareState] = useState<"idle" | "busy" | "copied" | "error">("idle");
  const [notesOpen, setNotesOpen] = useState(false);

  useEffect(() => {
    if (!teamId) return;
    let cancelled = false;
    fetchAllTeamTasks(teamId)
      .then((all) => {
        if (!cancelled) setTeamTasks(all);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [teamId]);

  const clientTasks = useMemo(
    () =>
      teamTasks
        .filter((t) => t.wordpressSiteId === siteId || (t.wordpressSiteIds ?? []).includes(siteId))
        .sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? "")),
    [teamTasks, siteId],
  );

  useEffect(() => {
    setShareState("idle");
    setNotesOpen(false);
  }, [siteId]);

  const handleCopyShare = useCallback(async () => {
    if (shareState === "busy") return;
    setShareState("busy");
    try {
      const res = await issueWhiteLabelShareLink({ siteId });
      if (!isWhiteLabelOk(res) || !res.url) {
        setShareState("error");
        return;
      }
      await navigator.clipboard.writeText(res.url);
      setShareState("copied");
      window.setTimeout(() => setShareState("idle"), 2500);
    } catch {
      setShareState("error");
    }
  }, [shareState, siteId]);

  const [metrics, setMetrics] = useState<WeeklySummaryMetrics | null>(
    () => readCachedReportingOverviewSnapshot()?.metrics ?? null,
  );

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
  }, [siteId]);

  const clientCard = useMemo(() => {
    if (!metrics) return null;
    const cards = baselineClientCards(metrics);
    return cards.find((c) => c.siteId === siteId) ?? null;
  }, [metrics, siteId]);

  const summaryClient = useMemo(() => {
    if (!metrics) return null;
    return metrics.clients.find((c) => c.site.id === siteId) ?? null;
  }, [metrics, siteId]);

  const cachedBrief = useMemo(() => readLatestCachedReportingOverviewBrief(), [siteId]);
  const callout = useMemo(
    () => cachedBrief?.brief.siteCallouts.find((c) => c.siteId === siteId) ?? null,
    [cachedBrief, siteId],
  );
  const meetingNotes = callout?.meetingNotes ?? null;
  const fixes = callout?.fixes ?? [];

  const tone = toneMeta(clientCard?.tone ?? "neutral");
  const m = clientCard?.metrics;
  const nowLabel = m?.monthLabel || "Last mo";
  const prevLabel = m?.priorMonthLabel || "Prior";
  const sessionsHeading =
    m?.monthLabel && m?.priorMonthLabel
      ? `${m.monthLabel} vs ${m.priorMonthLabel} GA4 sessions`
      : "GA4 organic sessions";
  const addedLabel = clientCard?.tone === "warming" ? formatAddedMonth(m?.addedDate ?? null) : null;
  const sessionsMeta = [
    m?.sessions7d !== null && m?.sessions7d !== undefined ? `7d: ${formatCount(m.sessions7d)}` : null,
    addedLabel ? `Added ${addedLabel}` : null,
  ].filter(Boolean) as string[];
  const hasPrior =
    m !== undefined &&
    m.sessionsMonthly !== null &&
    m.sessionsMonthlyPrior !== null &&
    m.sessionsMonthlyPrior > 0;
  const bars =
    m !== undefined && m.sessionsMonthly !== null
      ? hasPrior
        ? comparisonBarWidths(m.sessionsMonthly, m.sessionsMonthlyPrior!)
        : { nowPct: 100, priorPct: 0 }
      : null;

  const shareLabel =
    shareState === "copied" ? "Link copied" : shareState === "error" ? "Copy failed" : "Share report";
  const shareCopied = shareState === "copied";

  const metaLine = [siteUrl, keyword, locationLabel].filter(Boolean).join(" · ");

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-0.5">
      <section
        aria-label={`Client report for ${siteName}`}
        className="flex w-full shrink-0 flex-col rounded-md bg-[#141416] px-5 py-4"
        style={{ borderLeft: `4px solid ${tone.border}` }}
      >
        <div className="flex h-[3.25rem] w-full flex-nowrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            {logoUrl ? (
              <div
                className={`flex h-10 w-16 shrink-0 items-center justify-center overflow-hidden border border-white/15 p-1 ${
                  logoTheme === "white" ? "bg-white" : "bg-black"
                }`}
              >
                <img src={logoUrl} alt="" className="h-full w-full object-contain" />
              </div>
            ) : null}
            <div className="flex min-w-0 flex-col">
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ background: tone.dot }}
                  aria-hidden
                />
                <h3 className="truncate text-lg font-bold text-white">{siteName}</h3>
                {clientCard ? (
                  <span
                    className="shrink-0 rounded-full px-2.5 py-0.5 text-base font-bold"
                    style={{ background: tone.badge, color: tone.dot }}
                  >
                    {tone.label}
                  </span>
                ) : null}
                {packageLabel ? (
                  <span className="shrink-0 rounded-full bg-zinc-900 px-2.5 py-0.5 text-base font-medium text-zinc-300">
                    {packageLabel}
                  </span>
                ) : null}
              </div>
              {metaLine ? (
                <span className="truncate text-base text-zinc-400">{metaLine}</span>
              ) : null}
            </div>
          </div>

          <div className="flex shrink-0 flex-nowrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => openOrganicReporting(navigate, location.pathname, siteId)}
              aria-label={`Open report for ${siteName}`}
              className={`${CARD_ACTION_PILL} w-[6.75rem]`}
            >
              <span className={`${CARD_ACTION_DISC} bg-[#84bd00] text-black`}>
                <ChartColumn className="h-3.5 w-3.5" aria-hidden />
              </span>
              Report
            </button>
            <button
              type="button"
              disabled={shareState === "busy"}
              onClick={() => void handleCopyShare()}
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
            {meetingNotes ? (
              <button
                type="button"
                aria-expanded={notesOpen}
                onClick={() => setNotesOpen((open) => !open)}
                aria-label={`Toggle meeting notes for ${siteName}`}
                className={`${CARD_ACTION_PILL} w-[10.75rem]`}
              >
                <span className={`${CARD_ACTION_DISC} bg-[#f59e0b] text-black`}>
                  <NotebookPen className="h-3.5 w-3.5" aria-hidden />
                </span>
                Meeting Notes
              </button>
            ) : null}
            {actionButtons ? (
              <div className="ml-1 flex shrink-0 items-center gap-1">{actionButtons}</div>
            ) : null}
          </div>
        </div>

        {editing && editPanel ? <div className="mt-3">{editPanel}</div> : null}

        <div className="mt-2.5 grid w-full grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex h-[6.5rem] flex-col justify-center rounded bg-zinc-900/90 px-3.5 py-2.5">
            <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-2">
              <span className="truncate text-base font-medium text-zinc-400">
                {sessionsHeading}
              </span>
              <span className="flex items-center gap-2 whitespace-nowrap">
                {sessionsMeta.map((item) => (
                  <span key={item} className="text-base tabular-nums text-zinc-500">
                    {item}
                  </span>
                ))}
                <MetricPill pill={seasonLabelPill(m?.seasonLabel ?? null)} />
              </span>
              <span className="justify-self-end">
                <MetricPill
                  pill={
                    clientCard
                      ? sessionsDeltaPill(clientCard.metrics.sessionsMonthlyPct, clientCard.tone)
                      : null
                  }
                />
              </span>
            </div>
            {bars && m && m.sessionsMonthly !== null ? (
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
                    {formatCount(m.sessionsMonthly)}
                  </span>
                </div>
                {hasPrior && m.sessionsMonthlyPrior !== null ? (
                  <div className="flex items-center gap-2.5 text-base text-zinc-400">
                    <span className="w-10 shrink-0">{prevLabel}</span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-800">
                      <div
                        className="h-full rounded-full bg-zinc-600"
                        style={{ width: `${bars.priorPct}%` }}
                      />
                    </div>
                    <span className="w-14 shrink-0 text-right">
                      {formatCount(m.sessionsMonthlyPrior)}
                    </span>
                  </div>
                ) : null}
              </div>
            ) : (
              <p className="mt-1.5 text-base text-muted-foreground">
                {clientCard ? "No GA4 data" : "Open Reporting Hub once to cache client metrics."}
              </p>
            )}
          </div>

          <div className="flex h-[6.5rem] flex-col justify-center rounded bg-zinc-900/90 px-3.5 py-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 tabular-nums">
                <span className="text-base font-medium text-zinc-400">AI visibility</span>
                {m && m.aiVisibilityPct !== null ? (
                  <span className="text-lg font-bold text-white">
                    {m.aiVisibilityPct.toFixed(1)}%
                  </span>
                ) : (
                  <span className="text-base text-muted-foreground">Not tracked yet</span>
                )}
              </div>
              <MetricPill pill={aiDeltaPill(m?.aiVisibilityDelta ?? null)} />
            </div>
            {m && m.aiVisibilityPct !== null ? (
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-zinc-800">
                <div
                  className="h-full rounded-full bg-[#22d3ee]"
                  style={{ width: `${gaugeWidthPct(m.aiVisibilityPct)}%` }}
                />
              </div>
            ) : null}
          </div>
        </div>

        <PropertyClientKpiRow summaryClient={summaryClient} />

        <div
          className="mt-3 flex w-full flex-col bg-black/50 px-3.5 py-2.5"
          style={{ borderLeft: "2px solid #22d3ee" }}
        >
          <div className="flex items-center justify-between gap-2 border-b border-zinc-800/80 pb-2">
            <span className="text-base font-semibold uppercase tracking-wider text-[#22d3ee]">
              Priority Fixes &amp; Tasks
            </span>
            <span className="text-base tabular-nums text-zinc-400">
              {fixes.length + clientTasks.length}
            </span>
          </div>
          <ol className="h-[220px] divide-y divide-zinc-800/70 overflow-y-auto pr-1 [scrollbar-color:rgba(161,161,170,0.35)_transparent] [scrollbar-width:thin]">
            {fixes.length > 0 || clientTasks.length > 0 ? (
              <>
                {fixes.map((fix, idx) => {
                  const route = ROUTE_META[fix.route];
                  const RouteIcon = route.Icon;
                  return (
                    <li
                      key={`fix-${fix.title}-${idx}`}
                      className="grid h-11 w-full grid-cols-[1.5rem_minmax(0,1fr)_1.75rem_1.75rem] items-center gap-x-2 px-1"
                    >
                      <span className="inline-flex h-6 w-6 items-center justify-center bg-zinc-900 text-base font-bold tabular-nums text-[#22d3ee]">
                        {idx + 1}
                      </span>
                      <span className="min-w-0 truncate text-base font-medium text-white">
                        {fix.title}
                      </span>
                      <span
                        title={route.label}
                        aria-label={route.label}
                        className="inline-flex h-7 w-7 shrink-0 items-center justify-center justify-self-end rounded-full bg-zinc-900"
                        style={{ color: route.color }}
                      >
                        <RouteIcon className="h-4 w-4" color={route.color} aria-hidden />
                      </span>
                      <button
                        type="button"
                        title="Open in Reporting Hub"
                        aria-label={`Open ${siteName} in Reporting Hub`}
                        onClick={() => openOrganicReporting(navigate, location.pathname, siteId)}
                        className="inline-flex h-7 w-7 shrink-0 items-center justify-center justify-self-end rounded-full bg-zinc-900 text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-200"
                      >
                        <ClipboardList className="h-4 w-4" aria-hidden />
                      </button>
                    </li>
                  );
                })}
                {clientTasks.map((task) => {
                  const done = task.status === "done";
                  const docLink = task.links?.find((l) => /docs\.google\.com/i.test(l.url))?.url;
                  return (
                    <li
                      key={`task-${task.id}`}
                      className="grid h-11 w-full grid-cols-[1.5rem_minmax(0,1fr)_auto] items-center gap-x-2 px-1"
                    >
                      {done ? (
                        <CheckCircle2 className="h-4 w-4 justify-self-center text-[#84bd00]" aria-hidden />
                      ) : (
                        <Circle className="h-4 w-4 justify-self-center text-zinc-500" aria-hidden />
                      )}
                      <span
                        className={`min-w-0 truncate text-base font-medium ${
                          done ? "text-zinc-400 line-through" : "text-white"
                        }`}
                      >
                        {task.title}
                      </span>
                      {docLink ? (
                        <a
                          href={docLink}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full bg-[#84bd00]/15 px-2.5 text-base font-medium text-[#84bd00] hover:bg-[#84bd00]/25"
                        >
                          Doc
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                        </a>
                      ) : (
                        <span className="shrink-0 text-base text-zinc-500">
                          {done ? "Done" : "Open"}
                        </span>
                      )}
                    </li>
                  );
                })}
              </>
            ) : (
              <li className="flex h-11 items-center px-1 text-base text-muted-foreground">
                {cachedBrief
                  ? "No priority fixes or tasks for this client."
                  : "Open Reporting once to populate priority fixes."}
              </li>
            )}
          </ol>
        </div>
      </section>

      <ClientMeetingNotesDrawer
        card={notesOpen ? clientCard : null}
        fixes={fixes}
        onClose={() => setNotesOpen(false)}
      />

      <PropertyClientHighlights meetingNotes={meetingNotes} />
    </div>
  );
}
