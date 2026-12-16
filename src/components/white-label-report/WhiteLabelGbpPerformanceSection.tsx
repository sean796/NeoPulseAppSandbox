import { useCallback, useMemo, useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatCanadianCompactNumber, formatCanadianNumber } from "@/lib/gsc-reporting/gsc-number-format";
import type { WhiteLabelGbpPayload } from "@/lib/white-label-report/white-label-report-types";
import {
  WL_CARTESIAN_GRID_PROPS,
  WL_CHART_BLUE,
  WL_CHART_H,
  WL_CHART_SKY,
  WL_CHART_TOOLTIP_PROPS,
  WL_CHART_VIOLET,
  WL_GREEN,
  WL_KPI_CARD,
  WL_KPI_GAP,
  WL_KPI_PAD,
  WL_OLIVE,
  WL_PANEL_PAD,
  wlKpiCardAccentStyle,
  WL_PANEL,
  WL_TABLE,
  WL_TABLE_HEAD_ROW,
  WL_TABLE_ROW,
  WL_TD,
  WL_TH,
  WL_UNAVAILABLE,
} from "@/components/white-label-report/white-label-report-theme";
import {
  WhiteLabelSectionHeading,
  WhiteLabelTableToolbar,
} from "@/components/white-label-report/WhiteLabelPaginatedTableBar";
import {
  padWhiteLabelPageSlots,
  useWhiteLabelPaginatedList,
} from "@/components/white-label-report/white-label-paginated-list";
import { shareGbpHasData } from "@/lib/white-label-report/white-label-share-blank";
import { cn } from "@/lib/utils";

type GbpMetricKey =
  | "searchImpressions"
  | "mapsImpressions"
  | "websiteClicks"
  | "directionRequests"
  | "callClicks";

const GBP_METRIC_META: Record<
  GbpMetricKey,
  { label: string; color: string }
> = {
  searchImpressions: { label: "Search Impressions", color: WL_GREEN },
  mapsImpressions: { label: "Maps Impressions", color: WL_CHART_SKY },
  websiteClicks: { label: "Website Clicks", color: WL_OLIVE },
  directionRequests: { label: "Direction Requests", color: WL_CHART_BLUE },
  callClicks: { label: "Call Clicks", color: WL_CHART_VIOLET },
};

const GBP_METRIC_ORDER: GbpMetricKey[] = [
  "searchImpressions",
  "mapsImpressions",
  "websiteClicks",
  "directionRequests",
  "callClicks",
];

function ToggleKpiTile({
  label,
  value,
  active,
  accentColor,
  onClick,
}: {
  label: string;
  value: string;
  active: boolean;
  accentColor: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        WL_KPI_CARD,
        "flex h-[92px] min-w-0 flex-col justify-between overflow-hidden text-left transition-colors",
        WL_KPI_PAD,
        active
          ? "bg-[var(--wl-card-bg)]"
          : "bg-[var(--wl-card-bg)]/55 opacity-80 hover:bg-[var(--wl-card-bg)] hover:opacity-100",
      )}
      style={wlKpiCardAccentStyle(active ? accentColor : "transparent")}
    >
      <span className="flex min-h-5 min-w-0 items-center gap-2 text-base font-medium uppercase tracking-wider text-[var(--wl-muted)]">
        <span
          className="h-2.5 w-2.5 shrink-0 rounded-full"
          style={{ backgroundColor: active ? accentColor : "#a1a1aa" }}
          aria-hidden
        />
        <span className="min-w-0 truncate">{label}</span>
      </span>
      <span className="min-w-0 max-w-full break-all text-3xl font-bold tabular-nums leading-none tracking-tight text-[var(--wl-ink)]">
        {value}
      </span>
    </button>
  );
}

/** Drop trailing API-lag zeros so the series does not crash to the floor. */
function trimTrailingZeroMetricDays<T extends Record<string, unknown>>(
  rows: T[],
  metricKey: string,
): T[] {
  let end = rows.length - 1;
  while (end >= 0 && Number(rows[end]?.[metricKey] ?? 0) === 0) {
    end -= 1;
  }
  if (end < 0) return rows;
  if (end === rows.length - 1) return rows;
  return rows.slice(0, end + 1);
}

export function WhiteLabelGbpPerformanceSection({
  gbp,
  hideBlankSections = false,
}: {
  gbp: WhiteLabelGbpPayload | null | undefined;
  hideBlankSections?: boolean;
}) {
  const [activeMetric, setActiveMetric] = useState<GbpMetricKey>("searchImpressions");
  const totals = gbp?.success && gbp.totals ? gbp.totals : null;

  const timeseries = useMemo(
    () =>
      (gbp?.daily ?? []).map((p) => ({
        date: p.date.slice(5, 10),
        searchImpressions: p.searchImpressions,
        mapsImpressions: p.mapsImpressions,
        websiteClicks: p.websiteClicks,
        directionRequests: p.directionRequests,
        callClicks: p.callClicks,
      })),
    [gbp?.daily],
  );

  const chartSeries = useMemo(
    () => trimTrailingZeroMetricDays(timeseries, activeMetric),
    [activeMetric, timeseries],
  );

  const locations = gbp?.locations ?? [];
  const matchLocation = useCallback(
    (row: (typeof locations)[number], q: string) =>
      row.locationTitle.toLowerCase().includes(q) ||
      row.locationId.toLowerCase().includes(q),
    [],
  );
  const locationsPager = useWhiteLabelPaginatedList(locations, matchLocation, 10);

  if (hideBlankSections && !shareGbpHasData(gbp)) {
    return null;
  }

  if (!totals) {
    return (
      <div className="space-y-2.5">
        <WhiteLabelSectionHeading title="Google Business Profile" />
        <div className={cn(WL_PANEL, WL_PANEL_PAD)}>
          <div className={WL_UNAVAILABLE}>
            {gbp?.skipped
              ? gbp.reason || "GBP metrics are not available for this period."
              : gbp?.error || "GBP metrics are not available for this period."}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <WhiteLabelSectionHeading title="Google Business Profile" />
      <div className={cn("grid min-w-0 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5", WL_KPI_GAP)}>
        {GBP_METRIC_ORDER.map((key) => (
          <ToggleKpiTile
            key={key}
            label={GBP_METRIC_META[key].label}
            value={formatCanadianNumber(totals[key], 0)}
            active={activeMetric === key}
            accentColor={GBP_METRIC_META[key].color}
            onClick={() => setActiveMetric(key)}
          />
        ))}
      </div>

      <div className="space-y-2.5">
        <WhiteLabelSectionHeading title={`${GBP_METRIC_META[activeMetric].label} by Day`} />
        <div className={cn(WL_PANEL, WL_PANEL_PAD)}>
          <div className={cn(WL_CHART_H, "w-full min-w-0")}>
            {chartSeries.length === 0 ? (
              <div className={cn(WL_UNAVAILABLE, "h-full")}>
                No daily GBP series for this period.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartSeries} margin={{ top: 8, right: 16, left: 8, bottom: 4 }}>
                  <CartesianGrid {...WL_CARTESIAN_GRID_PROPS} />
                  <XAxis dataKey="date" tick={{ fontSize: 13 }} />
                  <YAxis
                    width={56}
                    tick={{ fontSize: 13 }}
                    tickFormatter={(v: number) => formatCanadianCompactNumber(v)}
                  />
                  <Tooltip
                    {...WL_CHART_TOOLTIP_PROPS}
                    formatter={(v: number) => [
                      formatCanadianNumber(Number(v) || 0, 0),
                      GBP_METRIC_META[activeMetric].label,
                    ]}
                  />
                  <Line
                    type="monotone"
                    dataKey={activeMetric}
                    stroke={GBP_METRIC_META[activeMetric].color}
                    strokeWidth={2.5}
                    dot={false}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {locations.length > 0 ? (
        <div className="space-y-2.5">
          <WhiteLabelSectionHeading title="GBP Locations" />
          <div className={cn(WL_PANEL, "space-y-3", WL_PANEL_PAD)}>
            <WhiteLabelTableToolbar
              query={locationsPager.query}
              onQueryChange={locationsPager.setQuery}
              searchPlaceholder="Filter locations..."
              pageSize={locationsPager.pageSize}
              onPageSizeChange={locationsPager.setPageSize}
              page={locationsPager.page}
              totalPages={locationsPager.totalPages}
              startIdx={locationsPager.startIdx}
              endIdx={locationsPager.endIdx}
              totalFiltered={locationsPager.totalFiltered}
              onPageChange={locationsPager.setPage}
            />
            <div className="relative overflow-x-auto">
              <table className={WL_TABLE}>
                <thead>
                  <tr className={WL_TABLE_HEAD_ROW}>
                    <th className={WL_TH}>Location</th>
                    <th className={cn(WL_TH, "text-right")}>Search</th>
                    <th className={cn(WL_TH, "text-right")}>Maps</th>
                    <th className={cn(WL_TH, "text-right")}>Website</th>
                    <th className={cn(WL_TH, "text-right")}>Directions</th>
                    <th className={cn(WL_TH, "text-right")}>Calls</th>
                  </tr>
                </thead>
                <tbody>
                  {padWhiteLabelPageSlots(
                    locationsPager.pageRows,
                    locationsPager.pageSize,
                  ).map((row, slot) => {
                    if (!row) {
                      return (
                        <tr key={`gbp-loc-pad-${slot}`} className={WL_TABLE_ROW} aria-hidden>
                          <td className={cn(WL_TD, "invisible")} colSpan={6}>
                            .
                          </td>
                        </tr>
                      );
                    }
                    return (
                      <tr
                        key={row.locationId || row.locationTitle}
                        className={WL_TABLE_ROW}
                      >
                        <td className={cn(WL_TD, "max-w-[20rem]")}>
                          <span className="line-clamp-1" title={row.locationTitle}>
                            {row.locationTitle || row.locationId}
                          </span>
                        </td>
                        <td className={cn(WL_TD, "text-right")}>
                          {formatCanadianNumber(row.searchImpressions, 0)}
                        </td>
                        <td className={cn(WL_TD, "text-right")}>
                          {formatCanadianNumber(row.mapsImpressions, 0)}
                        </td>
                        <td className={cn(WL_TD, "text-right")}>
                          {formatCanadianNumber(row.websiteClicks, 0)}
                        </td>
                        <td className={cn(WL_TD, "text-right")}>
                          {formatCanadianNumber(row.directionRequests, 0)}
                        </td>
                        <td className={cn(WL_TD, "text-right")}>
                          {formatCanadianNumber(row.callClicks, 0)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {locationsPager.pageRows.length === 0 ? (
                <div className="pointer-events-none absolute inset-x-0 bottom-0 top-9 flex items-center justify-center px-4 text-center text-base text-[var(--wl-muted)]">
                  No locations match this filter.
                </div>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
