import { useEffect, useState } from "react";
import { CheckCircle2, ChevronDown, Circle, ExternalLink, Eye, MapPin, MousePointerClick, PhoneCall, RefreshCw, Target } from "lucide-react";
import {
  ClientWidgetPagination,
  clampClientWidgetPage,
  useClientWidgetPageSize,
} from "./ClientWidgetPagination";
import { MetricBoxTooltip } from "@/components/white-label-report/SessionCompareTile";
import type { ClientMeetingNotes } from "@/lib/reporting/reporting-overview-brief";
import {
  HIGHLIGHT_CATEGORY_IDS,
  HIGHLIGHT_CATEGORY_LABELS,
  highlightCategoryFocusKey,
  highlightCategoryFocusTriggerLabel,
  normalizeHighlightCategoryFocus,
  toggleHighlightCategoryFocus,
} from "@/lib/reporting/reporting-site-highlights";
import { comparisonBarWidths, formatCount } from "@/lib/task-summary-email/task-summary-email-card-html";
import type { SummaryClient } from "@/lib/task-summary-email/task-summary-email-metrics";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/ui";
import {
  PROPERTY_CANDY_ICON_ROW_LIME,
  PROPERTY_CANDY_ICON_ROW_LIME_OPEN,
} from "./property-candy-icon-btn";
import { propertiesDockRowStripeClass } from "./wordpress-properties-surfaces";

const HIGHLIGHT_CANDY_BTN =
  "highlight-candy-btn rounded-full bg-[#84bd00]/15 text-[#84bd00] hover:bg-[#84bd00]/25 hover:text-[#84bd00] data-[state=open]:bg-[#84bd00]/25 data-[state=open]:text-[#84bd00]";
const HIGHLIGHT_CANDY_ITEM =
  "h-8 cursor-pointer rounded-none px-3 text-base focus:bg-ui-field-hover focus:text-inherit data-[highlighted]:bg-ui-field-hover data-[highlighted]:text-inherit";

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
      className="shrink-0 whitespace-nowrap rounded-md px-2 py-0.5 text-base font-bold tabular-nums"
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

/** Five even rows that fill the leftover widget height. No list scrollbar. */
export const CLIENT_SCROLL_LIST_CLASS =
  "client-widget-list grid min-h-0 flex-1 overflow-hidden";

export const CLIENT_SCROLL_ROW_CLASS = "h-[var(--widget-row-height,2.75rem)]";

/** Property lists fill the grid cell so five rows stay inside the widget. */
export const CLIENT_FIT_ROW_CLASS = "h-full min-h-0 overflow-hidden";

/** Same-width title pill so both widgets line the header icon up in one column. */
export const CLIENT_WIDGET_TITLE_PILL_CLASS =
  "client-widget-title-pill inline-flex h-8 w-[calc(28ch+2.5rem)] min-w-0 max-w-full shrink items-center truncate rounded-full px-2.5 text-base font-semibold uppercase tracking-wider";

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
  const showPlaceholder = loading;
  if (showPlaceholder) {
    return (
      <li className={`flex w-full items-center px-1 ${CLIENT_FIT_ROW_CLASS}`}>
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
    <li className={`highlight-row-fade grid w-full grid-cols-[1.75rem_minmax(0,1fr)_1.75rem] items-center gap-x-2 px-1 ${CLIENT_FIT_ROW_CLASS}`}>
      <button
        type="button"
        title={pinned ? "Unpin highlight" : "Pin highlight"}
        aria-pressed={pinned}
        aria-label={pinned ? `Unpin ${text}` : `Pin ${text}`}
        disabled={!onTogglePin}
        onClick={onTogglePin}
        className={PROPERTY_CANDY_ICON_ROW_LIME}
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
        className={PROPERTY_CANDY_ICON_ROW_LIME_OPEN}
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
    <div className="grid shrink-0 grid-cols-4 gap-2 [&>*]:min-w-0">
        <MetricBoxTooltip points={SEARCH_CLICKS_POINTS}>
        <section
          aria-label="GSC clicks"
          className="flex h-[var(--widget-tile-height,7.25rem)] flex-col justify-between rounded-md bg-black/60 px-4 py-2.5 tabular-nums"
          style={{ borderTop: "2px solid #84bd00" }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#84bd00]/15 text-[#84bd00]">
                <MousePointerClick className="h-3.5 w-3.5" aria-hidden />
              </span>
              <span className="truncate text-base font-semibold text-white">GSC Clicks</span>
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
              <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#22d3ee]/15 text-[#22d3ee]">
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
              <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#f59e0b]/15 text-[#f59e0b]">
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
                <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-zinc-800 text-zinc-200">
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
                <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-zinc-800 text-zinc-200">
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
export function PropertyClientHighlights({
  meetingNotes,
  fallbackTaskLines = [],
  onOpenHighlight,
  onRefreshHighlights,
  refreshingHighlights = false,
  refreshError = null,
  pinnedLines = [],
  onTogglePin,
  categoryFocus = ["all"],
  onCategoryFocusChange,
}: {
  meetingNotes: ClientMeetingNotes | null;
  /** Open priority fixes / tasks when Reporting highlights are not cached yet. Never leave this panel blank. */
  fallbackTaskLines?: string[];
  onOpenHighlight?: (text: string, kind: "highlight" | "focus") => void;
  onRefreshHighlights?: () => void;
  refreshingHighlights?: boolean;
  refreshError?: string | null;
  pinnedLines?: string[];
  onTogglePin?: (text: string) => void;
  categoryFocus?: string[];
  onCategoryFocusChange?: (next: string[]) => void;
}) {
  const pinnedKeys = new Set(pinnedLines.map((line) => line.trim().toLowerCase()));
  const selectedFocus = normalizeHighlightCategoryFocus(categoryFocus);
  const highlightLines = (meetingNotes?.siteHighlights ?? []).slice(0, 4);
  const focusLines = (meetingNotes?.nextMonthFocus ?? []).slice(0, 2);
  const shownKeys = new Set(
    [...highlightLines, ...focusLines].map((line) => line.trim().toLowerCase()),
  );
  const currentNoteKeys = new Set(
    [...(meetingNotes?.siteHighlights ?? []), ...(meetingNotes?.nextMonthFocus ?? [])].map((line) =>
      line.trim().toLowerCase(),
    ),
  );
  const pinnedMissing = pinnedLines
    .map((line) => line.trim())
    .filter((line) => line && currentNoteKeys.has(line.toLowerCase()) && !shownKeys.has(line.toLowerCase()));
  const noteItems: Array<{ text: string; kind: "highlight" | "focus" }> = [
    ...pinnedMissing.map((text) => ({ text, kind: "highlight" as const })),
    ...highlightLines.map((text) => ({ text, kind: "highlight" as const })),
    ...focusLines.map((text) => ({ text, kind: "focus" as const })),
  ];
  const noteKeys = new Set(noteItems.map((item) => item.text.trim().toLowerCase()));
  const fallbackItems: Array<{ text: string; kind: "highlight" | "focus" }> = [];
  if (noteItems.length === 0) {
    const workLines = (meetingNotes?.workAndTasks ?? [])
      .map((line) => line.trim())
      .filter(Boolean);
    const taskLines = [
      ...workLines,
      ...fallbackTaskLines.map((line) => line.trim()).filter(Boolean),
    ];
    const seen = new Set<string>();
    for (const text of taskLines) {
      const key = text.toLowerCase();
      if (seen.has(key) || noteKeys.has(key)) continue;
      seen.add(key);
      fallbackItems.push({ text, kind: "focus" });
      if (fallbackItems.length >= 8) break;
    }
  }
  const highlightItems = noteItems.length > 0 ? noteItems : fallbackItems;
  const { listRef, pageSize } = useClientWidgetPageSize();
  const [pageIndex, setPageIndex] = useState(0);
  const safePage = clampClientWidgetPage(pageIndex, highlightItems.length, pageSize);
  const pageItems = highlightItems.slice(safePage * pageSize, safePage * pageSize + pageSize);

  const focusKey = highlightCategoryFocusKey(categoryFocus);
  useEffect(() => {
    setPageIndex(0);
  }, [focusKey]);

  useEffect(() => {
    setPageIndex((current) => clampClientWidgetPage(current, highlightItems.length, pageSize));
  }, [highlightItems.length, pageSize]);

  return (
    <div
      aria-label="Client highlights and focus"
      className="relative flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden rounded bg-black/50 px-3.5 py-2"
      style={{ borderLeft: "2px solid #84bd00" }}
    >
      <div className="flex h-10 shrink-0 items-center gap-2 overflow-hidden pb-2">
        <div className="flex min-w-0 items-center gap-2 overflow-hidden">
        <span className={`${CLIENT_WIDGET_TITLE_PILL_CLASS} client-widget-title-pill-lime bg-[#84bd00]/15 text-[#84bd00]`}>
          Client Highlights &amp; Focus
        </span>
          {onRefreshHighlights ? (
            <button
              type="button"
              aria-label="Refresh highlights"
              aria-busy={refreshingHighlights}
              disabled={refreshingHighlights}
              onClick={onRefreshHighlights}
              className={`highlight-refresh-btn ${PROPERTY_CANDY_ICON_ROW_LIME}${refreshingHighlights ? " highlight-refresh-breathe" : ""}`}
            >
              <RefreshCw className="h-4 w-4" aria-hidden />
            </button>
          ) : (
            <span className="h-7 w-7 shrink-0" aria-hidden />
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label="Category focus"
                disabled={refreshingHighlights}
                className={`inline-flex h-8 w-max min-w-[12.5rem] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap px-3 text-base font-medium text-[#84bd00] disabled:opacity-60 ${HIGHLIGHT_CANDY_BTN}`}
              >
                <span className="highlight-category-label whitespace-nowrap text-center text-inherit">
                  {highlightCategoryFocusTriggerLabel(selectedFocus) || "All"}
                </span>
                <ChevronDown className="h-4 w-4 shrink-0" aria-hidden />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="max-h-[min(24rem,var(--radix-dropdown-menu-content-available-height))] w-[var(--radix-dropdown-menu-trigger-width)] min-w-[12.5rem] overflow-y-auto rounded-2xl bg-zinc-900 p-0">
              {HIGHLIGHT_CATEGORY_IDS.map((id, index) => {
                const selected = selectedFocus.includes(id);
                return (
                  <DropdownMenuItem
                    key={id}
                    aria-pressed={selected}
                    onSelect={(event) => {
                      event.preventDefault();
                      onCategoryFocusChange?.(toggleHighlightCategoryFocus(selectedFocus, id));
                    }}
                    className={`${HIGHLIGHT_CANDY_ITEM} ${propertiesDockRowStripeClass(index)} ${selected ? "text-[#84bd00]" : "text-zinc-100"}`}
                  >
                    {HIGHLIGHT_CATEGORY_LABELS[id]}
                  </DropdownMenuItem>
                );
              })}
            </DropdownMenuContent>
          </DropdownMenu>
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
      <ol ref={listRef} className={`${CLIENT_SCROLL_LIST_CLASS} divide-y divide-zinc-800/70`}>
        {refreshingHighlights ? (
          Array.from({ length: pageSize }, (_, index) => (
            <LeadRow
              key={`loading-${index}`}
              text=""
              index={index}
              pinned={false}
              loading
            />
          ))
        ) : pageItems.length > 0 ? (
          pageItems.map((item, index) => (
            <LeadRow
              key={item.text}
              text={item.text}
              index={safePage * pageSize + index}
              pinned={pinnedKeys.has(item.text.trim().toLowerCase())}
              loading={false}
              onTogglePin={onTogglePin ? () => onTogglePin(item.text) : undefined}
              onOpen={onOpenHighlight ? () => onOpenHighlight(item.text, item.kind) : undefined}
            />
          ))
        ) : null}
      </ol>
      <ClientWidgetPagination
        pageIndex={safePage}
        totalCount={highlightItems.length}
        pageSize={pageSize}
        accent="lime"
        onPageChange={setPageIndex}
      />
    </div>
  );
}
