import { CheckCircle2, Circle, ExternalLink, Eye, MapPin, MousePointerClick, PhoneCall, RefreshCw, Target } from "lucide-react";
import { MetricBoxTooltip } from "@/components/white-label-report/SessionCompareTile";
import type { ClientMeetingNotes } from "@/lib/reporting/reporting-overview-brief";
import { comparisonBarWidths, formatCount } from "@/lib/task-summary-email/task-summary-email-card-html";
import type { SummaryClient } from "@/lib/task-summary-email/task-summary-email-metrics";

const SEARCH_CLICKS_POINTS = [
  "Search Console clicks",
  "Last full month vs the month before",
];
const SEARCH_VIEWS_POINTS = [
  "Search Console impressions",
  "How often the site showed in Google",
  "Last full month vs the month before",
];
const PHONE_CALLS_POINTS = [
  "Business Profile phone calls",
  "Last full month vs the month before",
];
const MAPS_VIEWS_POINTS = [
  "Business Profile views on Search and Maps",
  "Last full month vs the month before",
];
const TOTAL_LEADS_POINTS = [
  "Tracked leads",
  "Last full month vs the month before",
];

function pctDelta(current: number | null | undefined, prior: number | null | undefined): number | null {
  if (current == null || prior == null || prior <= 0) return null;
  return Math.round(((current - prior) / prior) * 100);
}

function KpiDeltaBadge({ pct }: { pct: number | null }) {
  if (pct === null) return null;
  const positive = pct >= 0;
  return (
    <span
      className="shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-base font-bold tabular-nums"
      style={{
        background: positive ? "rgba(132,189,0,0.16)" : "rgba(239,68,68,0.16)",
        color: positive ? "#84bd00" : "#ef4444",
      }}
    >
      {positive ? `+${pct}%` : `${pct}%`}
    </span>
  );
}

function KpiComparisonBars({
  current,
  prior,
  accent,
  emptyLabel,
}: {
  current: number | null | undefined;
  prior: number | null | undefined;
  accent: string;
  emptyLabel: string;
}) {
  if (current == null) {
    return <p className="text-base text-muted-foreground">{emptyLabel}</p>;
  }
  const hasPrior = prior != null && prior > 0;
  const bars = hasPrior ? comparisonBarWidths(current, prior) : { nowPct: 100, priorPct: 0 };
  return (
    <div className="space-y-1.5 tabular-nums">
      <div className="flex items-center gap-3 text-base">
        <span className="w-12 shrink-0 text-zinc-300">Now</span>
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-800">
          <div className="h-full rounded-full" style={{ width: `${bars.nowPct}%`, background: accent }} />
        </div>
        <span className="w-14 shrink-0 text-right font-bold text-white">{formatCount(current)}</span>
      </div>
      <div className="flex items-center gap-3 text-base text-zinc-400">
        <span className="w-12 shrink-0">Prev</span>
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-800">
          <div className="h-full rounded-full bg-zinc-600" style={{ width: `${bars.priorPct}%` }} />
        </div>
        <span className="w-14 shrink-0 text-right">{hasPrior ? formatCount(prior) : "-"}</span>
      </div>
    </div>
  );
}

/** Fixed row viewport from widget tokens. Factory is 5 rows at 44px. */
export const CLIENT_SCROLL_LIST_CLASS =
  "h-[var(--widget-list-height,13.75rem)] min-h-[var(--widget-list-height,13.75rem)] max-h-[var(--widget-list-height,13.75rem)] shrink-0 overflow-y-scroll [scrollbar-color:rgba(161,161,170,0.35)_transparent] [scrollbar-gutter:stable] [scrollbar-width:thin]";

export const CLIENT_SCROLL_ROW_CLASS = "h-[var(--widget-row-height,2.75rem)]";

export function OpenSidebarMark({ className = "h-4 w-4" }: { className?: string }) {
  return <ExternalLink className={`${className} -scale-x-100`} aria-hidden />;
}

function LeadRow({
  text,
  index,
  pinned,
  loading,
  onTogglePin,
  onOpen,
}: {
  text: string;
  index: number;
  pinned: boolean;
  loading: boolean;
  onTogglePin?: () => void;
  onOpen?: () => void;
}) {
  const showPlaceholder = loading && !pinned;
  if (showPlaceholder) {
    return (
      <li className={`flex w-full items-center px-1 ${CLIENT_SCROLL_ROW_CLASS}`}>
        <span className="flex w-full min-w-0 items-center overflow-hidden" aria-label="Loading highlight">
          <span
            className="highlight-load-sheen block h-2.5 w-full rounded-sm bg-zinc-700"
            style={{ ["--sheen-delay" as string]: `${(index % 6) * 0.28}s` }}
          />
        </span>
      </li>
    );
  }
  return (
    <li className={`highlight-row-fade grid w-full grid-cols-[1.75rem_minmax(0,1fr)_1.75rem] items-center gap-x-2 px-1 ${CLIENT_SCROLL_ROW_CLASS}`}>
      <button
        type="button"
        title={pinned ? "Unpin highlight" : "Pin highlight"}
        aria-pressed={pinned}
        aria-label={pinned ? `Unpin ${text}` : `Pin ${text}`}
        disabled={!onTogglePin}
        onClick={onTogglePin}
        className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-zinc-900 text-zinc-300 hover:bg-zinc-800 disabled:opacity-50"
      >
        {pinned ? (
          <CheckCircle2 className="fix-row-done h-4 w-4" aria-hidden />
        ) : (
          <Circle className="h-4 w-4" aria-hidden />
        )}
      </button>
      <span className="min-w-0 truncate text-base font-normal text-white">{text}</span>
      <button
        type="button"
        title="Open highlight"
        aria-label={`Open ${text}`}
        disabled={!onOpen}
        onClick={onOpen}
        className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-zinc-900 text-white hover:bg-zinc-800 disabled:opacity-50"
      >
        <OpenSidebarMark />
      </button>
    </li>
  );
}

/** Client-only horizontal 4-card KPI row (0 CLS). */
export function PropertyClientKpiRow({
  summaryClient,
}: {
  summaryClient: SummaryClient | null;
}) {
  const gsc = summaryClient?.monthly.gsc ?? null;
  const gbp = summaryClient?.monthly.gbp ?? null;
  const leads = summaryClient?.monthly.leads ?? null;

  const clicksPct = pctDelta(gsc?.current.clicks, gsc?.prior?.clicks);
  const imprPct = pctDelta(gsc?.current.impressions, gsc?.prior?.impressions);
  const callsPct = pctDelta(gbp?.current.calls, gbp?.prior?.calls);
  const leadsPct = pctDelta(leads?.current.total, leads?.prior?.total);
  const gbpViewsPct = pctDelta(gbp?.current.impressions, gbp?.prior?.impressions);

  return (
    <div className="grid shrink-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetricBoxTooltip points={SEARCH_CLICKS_POINTS}>
        <section
          aria-label="Search clicks"
          className="flex h-[var(--widget-tile-height,7.25rem)] flex-col justify-between rounded-md bg-black/60 px-4 py-2.5 tabular-nums"
          style={{ borderTop: "2px solid #84bd00" }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#84bd00]/15 text-[#84bd00]">
                <MousePointerClick className="h-3.5 w-3.5" aria-hidden />
              </span>
              <span className="truncate text-base font-semibold text-white">Search Clicks</span>
            </div>
            <KpiDeltaBadge pct={clicksPct} />
          </div>
          <KpiComparisonBars
            current={gsc?.current.clicks}
            prior={gsc?.prior?.clicks}
            accent="#84bd00"
            emptyLabel="No Search Console data"
          />
        </section>
        </MetricBoxTooltip>

        <MetricBoxTooltip points={SEARCH_VIEWS_POINTS}>
        <section
          aria-label="Search views"
          className="flex h-[var(--widget-tile-height,7.25rem)] flex-col justify-between rounded-md bg-black/60 px-4 py-2.5 tabular-nums"
          style={{ borderTop: "2px solid #22d3ee" }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#22d3ee]/15 text-[#22d3ee]">
                <Eye className="h-3.5 w-3.5" aria-hidden />
              </span>
              <span className="truncate text-base font-semibold text-white">Search Views</span>
            </div>
            <KpiDeltaBadge pct={imprPct} />
          </div>
          <KpiComparisonBars
            current={gsc?.current.impressions}
            prior={gsc?.prior?.impressions}
            accent="#22d3ee"
            emptyLabel="No Search Console data"
          />
        </section>
        </MetricBoxTooltip>

        <MetricBoxTooltip points={PHONE_CALLS_POINTS}>
        <section
          aria-label="Phone calls"
          className="flex h-[var(--widget-tile-height,7.25rem)] flex-col justify-between rounded-md bg-black/60 px-4 py-2.5 tabular-nums"
          style={{ borderTop: "2px solid #f59e0b" }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#f59e0b]/15 text-[#f59e0b]">
                <PhoneCall className="h-3.5 w-3.5" aria-hidden />
              </span>
              <span className="truncate text-base font-semibold text-white">Phone Calls</span>
            </div>
            <KpiDeltaBadge pct={callsPct} />
          </div>
          <KpiComparisonBars
            current={gbp?.current.calls}
            prior={gbp?.prior?.calls}
            accent="#f59e0b"
            emptyLabel="No Google Business data"
          />
        </section>
        </MetricBoxTooltip>

        {leads ? (
          <MetricBoxTooltip points={TOTAL_LEADS_POINTS}>
          <section
            aria-label="Total leads"
            className="flex h-[var(--widget-tile-height,7.25rem)] flex-col justify-between rounded-md bg-black/60 px-4 py-2.5 tabular-nums"
            style={{ borderTop: "2px solid #a1a1aa" }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-zinc-800 text-zinc-200">
                  <Target className="h-3.5 w-3.5" aria-hidden />
                </span>
                <span className="truncate text-base font-semibold text-white">Total Leads</span>
              </div>
              <KpiDeltaBadge pct={leadsPct} />
            </div>
            <KpiComparisonBars
              current={leads.current.total}
              prior={leads.prior?.total}
              accent="#a1a1aa"
              emptyLabel="No leads data"
            />
          </section>
          </MetricBoxTooltip>
        ) : (
          <MetricBoxTooltip points={MAPS_VIEWS_POINTS}>
          <section
            aria-label="Google Maps views"
            className="flex h-[var(--widget-tile-height,7.25rem)] flex-col justify-between rounded-md bg-black/60 px-4 py-2.5 tabular-nums"
            style={{ borderTop: "2px solid #a1a1aa" }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-zinc-800 text-zinc-200">
                  <MapPin className="h-3.5 w-3.5" aria-hidden />
                </span>
                <span className="truncate text-base font-semibold text-white">Maps Views</span>
              </div>
              <KpiDeltaBadge pct={gbpViewsPct} />
            </div>
            <KpiComparisonBars
              current={gbp?.current.impressions}
              prior={gbp?.prior?.impressions}
              accent="#a1a1aa"
              emptyLabel="No Google Business data"
            />
          </section>
          </MetricBoxTooltip>
        )}
      </div>
  );
}

/** Client-only Highlights & Focus panel (0 CLS). */
function isRecentWeekLine(text: string): boolean {
  return text.trim().toLowerCase().startsWith("last 7 days");
}

export function PropertyClientHighlights({
  meetingNotes,
  recentChange,
  onOpenHighlight,
  onRefreshHighlights,
  refreshingHighlights = false,
  refreshError = null,
  pinnedLines = [],
  onTogglePin,
}: {
  meetingNotes: ClientMeetingNotes | null;
  /** Deterministic last-7-days line. Model lines that repeat it are left out. */
  recentChange?: string | null;
  onOpenHighlight?: (text: string, kind: "highlight" | "focus") => void;
  onRefreshHighlights?: () => void;
  refreshingHighlights?: boolean;
  refreshError?: string | null;
  pinnedLines?: string[];
  onTogglePin?: (text: string) => void;
}) {
  const pinnedKeys = new Set(pinnedLines.map((line) => line.trim().toLowerCase()));
  const pinnedRecent = pinnedLines.find((line) => isRecentWeekLine(line)) ?? null;
  const shownRecent = pinnedRecent ?? recentChange ?? null;
  const monthlyHighlights = (meetingNotes?.siteHighlights ?? []).filter((text) => !isRecentWeekLine(text));
  const highlightItems: Array<{ text: string; kind: "highlight" | "focus" }> = [
    ...(shownRecent ? [{ text: shownRecent, kind: "highlight" as const }] : []),
    ...monthlyHighlights.slice(0, 3).map((text) => ({ text, kind: "highlight" as const })),
    ...(meetingNotes?.nextMonthFocus ?? []).slice(0, 2).map((text) => ({ text, kind: "focus" as const })),
  ];

  return (
    <div
      aria-label="Client highlights and focus"
      className="relative flex w-full flex-1 flex-col rounded bg-black/50 px-3.5 py-2.5"
      style={{ borderLeft: "2px solid #84bd00" }}
    >
      <div className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-zinc-800/80 pb-2">
        <span className="text-base font-semibold uppercase tracking-wider text-[#84bd00]">
          Client Highlights &amp; Focus
        </span>
        <div className="flex shrink-0 items-center gap-2">
          {onRefreshHighlights ? (
            <button
              type="button"
              aria-label="Refresh highlights"
              aria-busy={refreshingHighlights}
              disabled={refreshingHighlights}
              onClick={onRefreshHighlights}
              className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-zinc-900 text-zinc-300 transition-colors hover:bg-zinc-800 disabled:opacity-60 ${refreshingHighlights ? "animate-meta-opt-breathe" : ""}`}
            >
              <RefreshCw className="h-4 w-4" aria-hidden />
            </button>
          ) : null}
          <span className="text-base tabular-nums text-zinc-400">{highlightItems.length}</span>
        </div>
      </div>
      {refreshError ? (
        <p
          role="status"
          className="pointer-events-none absolute inset-x-3.5 bottom-2 truncate text-base text-[#ef4444]"
        >
          {refreshError}
        </p>
      ) : null}
      <ol className={`${CLIENT_SCROLL_LIST_CLASS} divide-y divide-zinc-800/70`}>
        {highlightItems.length > 0 ? (
          highlightItems.map((item, index) => (
            <LeadRow
              key={item.text}
              text={item.text}
              index={index}
              pinned={pinnedKeys.has(item.text.trim().toLowerCase())}
              loading={refreshingHighlights}
              onTogglePin={onTogglePin ? () => onTogglePin(item.text) : undefined}
              onOpen={onOpenHighlight ? () => onOpenHighlight(item.text, item.kind) : undefined}
            />
          ))
        ) : (
          <li className={`flex items-center px-1 text-base text-muted-foreground ${CLIENT_SCROLL_ROW_CLASS}`}>
            Open Reporting once to populate client highlights.
          </li>
        )}
      </ol>
    </div>
  );
}
