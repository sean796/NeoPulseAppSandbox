import { useCallback, useMemo, useState } from "react";
import {
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type {
  WhiteLabelGa4Payload,
  WhiteLabelGbpPayload,
  WhiteLabelGscPayload,
  WhiteLabelNdusLeadsPayload,
  WhiteLabelPeriod,
} from "@/lib/white-label-report/white-label-report-types";
import { WhiteLabelGa4OrganicSection } from "@/components/white-label-report/WhiteLabelGa4OrganicSection";
import { WhiteLabelGbpPerformanceSection } from "@/components/white-label-report/WhiteLabelGbpPerformanceSection";
import { WhiteLabelGscTopPagesTable } from "@/components/white-label-report/WhiteLabelTopPagesTable";
import {
  WhiteLabelMonthlySummaryTable,
  type WhiteLabelMonthlySummaryColumn,
} from "@/components/white-label-report/WhiteLabelMonthlySummaryTable";
import {
  formatCanadianCompactNumber,
  formatCanadianNumber,
} from "@/lib/gsc-reporting/gsc-number-format";
import {
  WL_CARTESIAN_GRID_PROPS,
  WL_CHART_AMBER,
  WL_CHART_BLUE,
  WL_CHART_H,
  WL_CHART_SKY,
  WL_CHART_TOOLTIP_PROPS,
  WL_GREEN,
  WL_KPI_CARD,
  WL_KPI_CARD_STYLE,
  WL_KPI_GAP,
  WL_KPI_PAD,
  WL_PANEL_PAD,
  wlKpiCardAccentStyle,
  WL_KPI_LABEL,
  WL_KPI_VALUE,
  WL_OLIVE,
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
import {
  buildGscMonthlyRows,
  sumGscMonthlyRows,
  type WhiteLabelGscMonthRow,
} from "@/lib/white-label-report/white-label-monthly-summary";
import {
  shareGa4HasData,
  shareGbpHasData,
  shareGscHasData,
  shareLeadsHasData,
} from "@/lib/white-label-report/white-label-share-blank";
import { cn } from "@/lib/utils";

type SourceRow = {
  key: string;
  rawKey: string;
  label: string;
  count: number;
  kind: "source" | "form";
};

type GscMetricKey = "clicks" | "impressions" | "ctr" | "avgPosition";
type LeadFilter = "all" | "organic" | "gbp";
type QuerySortCol = "query" | "currentClicks" | "currentImpressions" | "currentRanking" | "rankingChange";

const GSC_METRIC_META: Record<
  GscMetricKey,
  { label: string; color: string; format: (v: number) => string; axisFormat: (v: number) => string }
> = {
  clicks: {
    label: "Clicks",
    color: WL_GREEN,
    format: (v) => formatCanadianNumber(v, 0),
    axisFormat: (v) => formatCanadianCompactNumber(v),
  },
  impressions: {
    label: "Impressions",
    color: WL_CHART_SKY,
    format: (v) => formatCanadianNumber(v, 0),
    axisFormat: (v) => formatCanadianCompactNumber(v),
  },
  ctr: {
    label: "CTR",
    color: WL_OLIVE,
    format: (v) => `${formatCanadianNumber(v, 2)}%`,
    axisFormat: (v) => `${formatCanadianNumber(v, 1)}%`,
  },
  avgPosition: {
    label: "Avg Position",
    color: WL_CHART_BLUE,
    format: (v) => `#${formatCanadianNumber(v, 1)}`,
    axisFormat: (v) => `#${formatCanadianNumber(v, 0)}`,
  },
};

const GSC_METRIC_ORDER: GscMetricKey[] = ["clicks", "impressions", "ctr", "avgPosition"];
const GSC_CHART_AXIS_W = 56;
const GSC_CHART_MARGIN = { top: 8, right: GSC_CHART_AXIS_W, left: 8, bottom: 4 } as const;
/** Organic + GBP only; fixed slot count so filter/empty never changes panel height. */
const LEAD_BREAKDOWN_SLOTS = 2;

function gscSeriesAxis(
  key: GscMetricKey,
  left: GscMetricKey,
  right: GscMetricKey | null,
): "left" | "right" {
  return right === key ? "right" : "left";
}

const KPI_TILE_CLASS = "flex h-[92px] flex-col justify-between text-left";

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
        KPI_TILE_CLASS,
        WL_KPI_PAD,
        "transition-colors",
        active ? "bg-[var(--wl-card-bg)]" : "bg-[var(--wl-canvas)] opacity-75 hover:bg-[var(--wl-card-bg)] hover:opacity-100",
      )}
      style={wlKpiCardAccentStyle(active ? accentColor : "transparent")}
    >
      <span className={cn(WL_KPI_LABEL, "flex min-h-5 items-center gap-2")}>
        <span
          className="h-2.5 w-2.5 shrink-0 rounded-full"
          style={{ backgroundColor: active ? accentColor : "#a1a1aa" }}
          aria-hidden
        />
        <span>{label}</span>
      </span>
      <span className={WL_KPI_VALUE}>{value}</span>
    </button>
  );
}

function StaticKpiTile({ label, value }: { label: string; value: string }) {
  return (
    <div
      className={cn(WL_KPI_CARD, KPI_TILE_CLASS, WL_KPI_PAD)}
      style={WL_KPI_CARD_STYLE}
    >
      <p className={cn(WL_KPI_LABEL, "flex min-h-5 items-center gap-2")}>
        <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-transparent" aria-hidden />
        <span>{label}</span>
      </p>
      <p className={WL_KPI_VALUE}>{value}</p>
    </div>
  );
}

const GSC_MONTHLY_COLUMNS: WhiteLabelMonthlySummaryColumn<WhiteLabelGscMonthRow>[] = [
  {
    key: "month",
    label: "Month",
    align: "left",
    format: (row) => row.label,
  },
  {
    key: "clicks",
    label: "Clicks",
    align: "right",
    format: (row) => formatCanadianNumber(row.clicks, 0),
  },
  {
    key: "impressions",
    label: "Impressions",
    align: "right",
    format: (row) => formatCanadianNumber(row.impressions, 0),
  },
  {
    key: "ctr",
    label: "CTR",
    align: "right",
    format: (row) => `${formatCanadianNumber(row.ctr * 100, 2)}%`,
  },
  {
    key: "avgPosition",
    label: "Avg Position",
    align: "right",
    format: (row) =>
      row.impressions > 0 || row.clicks > 0
        ? formatCanadianNumber(row.avgPosition, 1)
        : "-",
  },
];

export function WhiteLabelLeadsAndGscSection({
  ndusLeads,
  ga4,
  gsc,
  gbp,
  period,
  hideBlankSections = false,
}: {
  ndusLeads: WhiteLabelNdusLeadsPayload;
  ga4: WhiteLabelGa4Payload;
  gsc: WhiteLabelGscPayload;
  gbp?: WhiteLabelGbpPayload | null;
  period: WhiteLabelPeriod;
  hideBlankSections?: boolean;
}) {
  const [activeMetrics, setActiveMetrics] = useState<GscMetricKey[]>(["clicks"]);
  const [leadFilter, setLeadFilter] = useState<LeadFilter>("all");
  const [querySort, setQuerySort] = useState<{ col: QuerySortCol; dir: "asc" | "desc" }>({
    col: "currentClicks",
    dir: "desc",
  });

  const toggleMetric = useCallback((key: GscMetricKey) => {
    setActiveMetrics((prev) => {
      if (prev.includes(key)) {
        if (prev.length === 1) return prev;
        return prev.filter((k) => k !== key);
      }
      return GSC_METRIC_ORDER.filter((k) => k === key || prev.includes(k));
    });
  }, []);

  const toggleQuerySort = useCallback((col: QuerySortCol) => {
    setQuerySort((prev) =>
      prev.col === col
        ? { col, dir: prev.dir === "desc" ? "asc" : "desc" }
        : { col, dir: col === "query" || col === "currentRanking" ? "asc" : "desc" },
    );
  }, []);

  const labels = useMemo(() => ndusLeads.labels ?? {}, [ndusLeads.labels]);
  const bySource = useMemo(() => ndusLeads.primary?.by_source ?? {}, [ndusLeads.primary?.by_source]);

  const organicLeads = ndusLeads.skipped ? null : Number(bySource.google_organic ?? 0);
  const gbpLeads = ndusLeads.skipped ? null : Number(bySource.google_business ?? 0);
  const totalOrganicGbpLeads =
    organicLeads != null && gbpLeads != null ? organicLeads + gbpLeads : null;

  const sourceRows = useMemo<SourceRow[]>(() => {
    const allowed: Array<{ key: "google_organic" | "google_business"; fallback: string }> = [
      { key: "google_business", fallback: "Google Business Profile" },
      { key: "google_organic", fallback: "Google search" },
    ];
    const rows: SourceRow[] = [];
    for (const item of allowed) {
      const count = Number(bySource[item.key] ?? 0);
      if (count <= 0) continue;
      rows.push({
        key: `s:${item.key}`,
        rawKey: item.key,
        label: labels[item.key] ?? item.fallback,
        count,
        kind: "source",
      });
    }
    const filtered =
      leadFilter === "organic"
        ? rows.filter((r) => r.rawKey === "google_organic")
        : leadFilter === "gbp"
          ? rows.filter((r) => r.rawKey === "google_business")
          : rows;
    return filtered.sort((a, b) => b.count - a.count);
  }, [bySource, labels, leadFilter]);

  const stats = gsc.stats?.currentPeriod;
  const timeseries = useMemo(
    () =>
      (gsc.timeseries ?? []).map((p) => ({
        date: p.date.slice(5, 10),
        clicks: p.clicks,
        impressions: p.impressions,
        ctr: p.impressions > 0 ? Number(((p.clicks / p.impressions) * 100).toFixed(2)) : 0,
        avgPosition: Number((p.avgPosition ?? 0).toFixed(1)),
      })),
    [gsc.timeseries],
  );

  const gscMonthlyRows = useMemo(
    () => buildGscMonthlyRows(period, gsc.timeseries),
    [gsc.timeseries, period],
  );
  const gscMonthlyTotal = useMemo(() => {
    const sum = sumGscMonthlyRows(gscMonthlyRows);
    return {
      key: "total",
      year: 0,
      monthIndex: 0,
      label: "Total",
      monthStart: period.startDate,
      monthEnd: period.endDate,
      coveredStart: period.startDate,
      coveredEnd: period.endDate,
      coveredDays: 0,
      totalDays: 0,
      isPartial: false,
      completionPct: 100,
      ...sum,
    } satisfies WhiteLabelGscMonthRow;
  }, [gscMonthlyRows, period.endDate, period.startDate]);

  const sortedQueries = useMemo(() => {
    const list = [...(gsc.stats?.topKeywords ?? [])];
    const mult = querySort.dir === "asc" ? 1 : -1;
    list.sort((a, b) => {
      if (querySort.col === "query") return a.query.localeCompare(b.query) * mult;
      return ((a[querySort.col] ?? 0) - (b[querySort.col] ?? 0)) * mult;
    });
    return list;
  }, [gsc.stats?.topKeywords, querySort]);

  const matchQuery = useCallback(
    (row: (typeof sortedQueries)[number], q: string) => row.query.toLowerCase().includes(q),
    [],
  );
  const matchSource = useCallback(
    (row: SourceRow, q: string) =>
      row.label.toLowerCase().includes(q) || row.kind.toLowerCase().includes(q),
    [],
  );

  const queriesPager = useWhiteLabelPaginatedList(sortedQueries, matchQuery, 10);
  const sourcesPager = useWhiteLabelPaginatedList(sourceRows, matchSource, 10);

  const leftAxisKey = activeMetrics[0];
  const rightAxisKey = activeMetrics[1] ?? null;

  const chartHeading = useMemo(() => {
    const names = activeMetrics.map((k) => GSC_METRIC_META[k].label);
    if (names.length === 1) return `${names[0]} by Day`;
    if (names.length === 2) return `${names[0]} & ${names[1]} by Day`;
    return `${names.slice(0, -1).join(", ")} & ${names[names.length - 1]} by Day`;
  }, [activeMetrics]);

  const sortIndicator = (col: QuerySortCol) =>
    querySort.col === col ? (querySort.dir === "asc" ? " ▲" : " ▼") : "";

  const showLeads = !hideBlankSections || shareLeadsHasData(ndusLeads);
  const showGa4 = !hideBlankSections || shareGa4HasData(ga4);
  const showGbp = !hideBlankSections || shareGbpHasData(gbp);
  const showGsc = !hideBlankSections || shareGscHasData(gsc);
  if (hideBlankSections && !showLeads && !showGa4 && !showGbp && !showGsc) {
    return null;
  }

  return (
    <section className="space-y-6">
      {showLeads ? (
      <div className="space-y-4">
        <WhiteLabelSectionHeading title="Organic & GBP Leads" />
        <div className={cn("grid sm:grid-cols-2 lg:grid-cols-4", WL_KPI_GAP)}>
          <ToggleKpiTile
            label="Organic Leads"
            value={
              ndusLeads.skipped || organicLeads == null
                ? "-"
                : formatCanadianNumber(organicLeads, 0)
            }
            active={leadFilter === "organic"}
            accentColor={WL_GREEN}
            onClick={() =>
              setLeadFilter((prev) => (prev === "organic" ? "all" : "organic"))
            }
          />
          <ToggleKpiTile
            label="GBP Leads"
            value={
              ndusLeads.skipped || gbpLeads == null
                ? "-"
                : formatCanadianNumber(gbpLeads, 0)
            }
            active={leadFilter === "gbp"}
            accentColor={WL_OLIVE}
            onClick={() => setLeadFilter((prev) => (prev === "gbp" ? "all" : "gbp"))}
          />
          <ToggleKpiTile
            label="Total Organic Leads"
            value={
              ndusLeads.skipped || totalOrganicGbpLeads == null
                ? "-"
                : formatCanadianNumber(totalOrganicGbpLeads, 0)
            }
            active={leadFilter === "all"}
            accentColor={WL_CHART_AMBER}
            onClick={() => setLeadFilter("all")}
          />
          <StaticKpiTile
            label="Spam Filtered"
            value={
              ndusLeads.skipped
                ? "-"
                : formatCanadianNumber(ndusLeads.primary?.spam ?? 0, 0)
            }
          />
        </div>

        <div className="space-y-2.5">
          <WhiteLabelSectionHeading title="Organic & GBP Lead Breakdown" />
          <div className={cn(WL_PANEL, "space-y-3", WL_PANEL_PAD)}>
            <WhiteLabelTableToolbar
              query={sourcesPager.query}
              onQueryChange={sourcesPager.setQuery}
              searchPlaceholder="Filter organic sources..."
              pageSize={sourcesPager.pageSize}
              onPageSizeChange={sourcesPager.setPageSize}
              page={sourcesPager.page}
              totalPages={sourcesPager.totalPages}
              startIdx={sourcesPager.startIdx}
              endIdx={sourcesPager.endIdx}
              totalFiltered={sourcesPager.totalFiltered}
              onPageChange={sourcesPager.setPage}
            />

            <div className="relative overflow-x-auto">
              <table className={WL_TABLE}>
                <thead>
                  <tr className={WL_TABLE_HEAD_ROW}>
                    <th className={WL_TH}>Organic Channel</th>
                    <th className={cn(WL_TH, "text-right")}>Share</th>
                    <th className={cn(WL_TH, "text-right")}>Leads</th>
                  </tr>
                </thead>
                <tbody>
                  {padWhiteLabelPageSlots(
                    sourcesPager.pageRows,
                    LEAD_BREAKDOWN_SLOTS,
                  ).map((row, slot) => {
                    if (!row) {
                      return (
                        <tr key={`source-pad-${slot}`} className={WL_TABLE_ROW} aria-hidden>
                          <td className={cn(WL_TD, "invisible")} colSpan={3}>
                            .
                          </td>
                        </tr>
                      );
                    }
                    const share =
                      totalOrganicGbpLeads && totalOrganicGbpLeads > 0
                        ? (row.count / totalOrganicGbpLeads) * 100
                        : 0;
                    return (
                      <tr key={row.key} className={WL_TABLE_ROW}>
                        <td className={WL_TD}>{row.label}</td>
                        <td className={cn(WL_TD, "text-right")}>
                          {formatCanadianNumber(share, 1)}%
                        </td>
                        <td className={cn(WL_TD, "text-right")}>
                          {formatCanadianNumber(row.count, 0)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {sourcesPager.pageRows.length === 0 ? (
                <div className="pointer-events-none absolute inset-x-0 bottom-0 top-9 flex items-center justify-center px-4 text-center text-base text-[var(--wl-muted)]">
                  {ndusLeads.skipped
                    ? `Leads unavailable${
                        ndusLeads.error
                          ? `: ${ndusLeads.error}`
                          : ndusLeads.reason
                            ? ` (${ndusLeads.reason})`
                            : ""
                      }`
                    : sourceRows.length === 0
                      ? "No organic or GBP leads recorded for this period."
                      : "No organic sources match this filter."}
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </div>
      ) : null}

      {showGa4 ? <WhiteLabelGa4OrganicSection ga4={ga4} period={period} hideBlankSections={hideBlankSections} /> : null}

      {showGbp ? <WhiteLabelGbpPerformanceSection gbp={gbp} hideBlankSections={hideBlankSections} /> : null}

      {showGsc ? (
      <div className="space-y-4">
        <WhiteLabelSectionHeading title="Google Search Console" />
        {gsc.skipped || gsc.success === false ? (
          <div className={WL_UNAVAILABLE}>
            GSC unavailable
            {gsc.error ? `: ${gsc.error}` : gsc.reason ? ` (${gsc.reason})` : ""}
          </div>
        ) : (
          <>
            <div className={cn("grid sm:grid-cols-2 lg:grid-cols-4", WL_KPI_GAP)}>
              <ToggleKpiTile
                label="Clicks"
                value={stats ? formatCanadianCompactNumber(stats.clicks) : "-"}
                active={activeMetrics.includes("clicks")}
                accentColor={GSC_METRIC_META.clicks.color}
                onClick={() => toggleMetric("clicks")}
              />
              <ToggleKpiTile
                label="Impressions"
                value={stats ? formatCanadianCompactNumber(stats.impressions) : "-"}
                active={activeMetrics.includes("impressions")}
                accentColor={GSC_METRIC_META.impressions.color}
                onClick={() => toggleMetric("impressions")}
              />
              <ToggleKpiTile
                label="CTR"
                value={stats ? `${formatCanadianNumber(stats.ctr * 100, 2)}%` : "-"}
                active={activeMetrics.includes("ctr")}
                accentColor={GSC_METRIC_META.ctr.color}
                onClick={() => toggleMetric("ctr")}
              />
              <ToggleKpiTile
                label="Avg Position"
                value={stats ? formatCanadianNumber(stats.avgPosition, 1) : "-"}
                active={activeMetrics.includes("avgPosition")}
                accentColor={GSC_METRIC_META.avgPosition.color}
                onClick={() => toggleMetric("avgPosition")}
              />
            </div>

            <div className="space-y-2.5">
              <div className="min-h-6 overflow-hidden">
                <WhiteLabelSectionHeading title={chartHeading} />
              </div>
              <div className={cn(WL_PANEL, WL_PANEL_PAD)}>
                <div className={cn(WL_CHART_H, "w-full")}>
                  {timeseries.length === 0 ? (
                    <div className={cn(WL_UNAVAILABLE, "h-full")}>
                      No daily GSC series for this period.
                    </div>
                  ) : (
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart data={timeseries} margin={GSC_CHART_MARGIN}>
                        <CartesianGrid {...WL_CARTESIAN_GRID_PROPS} />
                          <XAxis dataKey="date" tick={{ fontSize: 13 }} />
                        <YAxis
                          yAxisId="left"
                          width={GSC_CHART_AXIS_W}
                          reversed={leftAxisKey === "avgPosition"}
                          domain={leftAxisKey === "avgPosition" ? [1, "auto"] : [0, "auto"]}
                          tick={{ fontSize: 13 }}
                          tickFormatter={(v: number) =>
                            GSC_METRIC_META[leftAxisKey].axisFormat(v)
                          }
                        />
                        <YAxis
                          yAxisId="right"
                          orientation="right"
                          width={GSC_CHART_AXIS_W}
                          reversed={rightAxisKey === "avgPosition"}
                          domain={
                            rightAxisKey === "avgPosition" ? [1, "auto"] : [0, "auto"]
                          }
                          tick={rightAxisKey ? { fontSize: 13 } : false}
                          tickFormatter={
                            rightAxisKey
                              ? (v: number) => GSC_METRIC_META[rightAxisKey].axisFormat(v)
                              : undefined
                          }
                        />
                        <Tooltip
                          {...WL_CHART_TOOLTIP_PROPS}
                          formatter={(v: number, name: string) => {
                            const meta = GSC_METRIC_META[name as GscMetricKey];
                            if (!meta) return [String(v), name];
                            return [meta.format(Number(v) || 0), meta.label];
                          }}
                        />
                        <Legend
                          onClick={(entry) => {
                            const key = String(entry?.dataKey || "") as GscMetricKey;
                            if (key in GSC_METRIC_META) toggleMetric(key);
                          }}
                          wrapperStyle={{
                            cursor: "pointer",
                            height: 28,
                            overflow: "hidden",
                          }}
                          formatter={(value) =>
                            GSC_METRIC_META[value as GscMetricKey]?.label ?? String(value)
                          }
                        />
                        <Line
                          yAxisId={gscSeriesAxis("clicks", leftAxisKey, rightAxisKey)}
                          type="monotone"
                          dataKey="clicks"
                          stroke={GSC_METRIC_META.clicks.color}
                          strokeWidth={2.5}
                          dot={false}
                          hide={!activeMetrics.includes("clicks")}
                          isAnimationActive={false}
                        />
                        <Line
                          yAxisId={gscSeriesAxis("impressions", leftAxisKey, rightAxisKey)}
                          type="monotone"
                          dataKey="impressions"
                          stroke={GSC_METRIC_META.impressions.color}
                          strokeWidth={2}
                          dot={false}
                          hide={!activeMetrics.includes("impressions")}
                          isAnimationActive={false}
                        />
                        <Line
                          yAxisId={gscSeriesAxis("ctr", leftAxisKey, rightAxisKey)}
                          type="monotone"
                          dataKey="ctr"
                          stroke={GSC_METRIC_META.ctr.color}
                          strokeWidth={2}
                          dot={false}
                          hide={!activeMetrics.includes("ctr")}
                          isAnimationActive={false}
                        />
                        <Line
                          yAxisId={gscSeriesAxis("avgPosition", leftAxisKey, rightAxisKey)}
                          type="monotone"
                          dataKey="avgPosition"
                          stroke={GSC_METRIC_META.avgPosition.color}
                          strokeWidth={2}
                          dot={false}
                          hide={!activeMetrics.includes("avgPosition")}
                          isAnimationActive={false}
                        />
                      </ComposedChart>
                    </ResponsiveContainer>
                  )}
                </div>
              </div>
            </div>

            {gscMonthlyRows.length > 1 ? (
              <WhiteLabelMonthlySummaryTable
                rows={gscMonthlyRows}
                columns={GSC_MONTHLY_COLUMNS}
                totalRow={gscMonthlyTotal}
              />
            ) : null}

            {(gsc.topPages?.length ?? 0) > 0 ? (
              <WhiteLabelGscTopPagesTable pages={gsc.topPages ?? []} />
            ) : null}

            <div className="space-y-2.5">
              <WhiteLabelSectionHeading title="Top Queries" />
              <div className={cn(WL_PANEL, "space-y-3", WL_PANEL_PAD)}>
                <WhiteLabelTableToolbar
                  query={queriesPager.query}
                  onQueryChange={queriesPager.setQuery}
                  searchPlaceholder="Filter queries..."
                  pageSize={queriesPager.pageSize}
                  onPageSizeChange={queriesPager.setPageSize}
                  page={queriesPager.page}
                  totalPages={queriesPager.totalPages}
                  startIdx={queriesPager.startIdx}
                  endIdx={queriesPager.endIdx}
                  totalFiltered={queriesPager.totalFiltered}
                  onPageChange={queriesPager.setPage}
                />

                <div className="relative overflow-x-auto">
                  <table className={WL_TABLE}>
                    <thead>
                      <tr className={WL_TABLE_HEAD_ROW}>
                        <th className={WL_TH}>
                          <button
                            type="button"
                            onClick={() => toggleQuerySort("query")}
                            className="font-semibold uppercase tracking-wider hover:text-[var(--wl-ink)]"
                          >
                            Query{sortIndicator("query")}
                          </button>
                        </th>
                        <th className={cn(WL_TH, "text-right")}>
                          <button
                            type="button"
                            onClick={() => toggleQuerySort("currentClicks")}
                            className="font-semibold uppercase tracking-wider hover:text-[var(--wl-ink)]"
                          >
                            Clicks{sortIndicator("currentClicks")}
                          </button>
                        </th>
                        <th className={cn(WL_TH, "text-right")}>
                          <button
                            type="button"
                            onClick={() => toggleQuerySort("currentImpressions")}
                            className="font-semibold uppercase tracking-wider hover:text-[var(--wl-ink)]"
                          >
                            Impressions{sortIndicator("currentImpressions")}
                          </button>
                        </th>
                        <th className={cn(WL_TH, "text-right")}>
                          <button
                            type="button"
                            onClick={() => toggleQuerySort("currentRanking")}
                            className="font-semibold uppercase tracking-wider hover:text-[var(--wl-ink)]"
                          >
                            Position{sortIndicator("currentRanking")}
                          </button>
                        </th>
                        <th className={cn(WL_TH, "text-right")}>
                          <button
                            type="button"
                            onClick={() => toggleQuerySort("rankingChange")}
                            className="font-semibold uppercase tracking-wider hover:text-[var(--wl-ink)]"
                          >
                            Δ Pos{sortIndicator("rankingChange")}
                          </button>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {padWhiteLabelPageSlots(
                        queriesPager.pageRows,
                        queriesPager.pageSize,
                      ).map((row, slot) => {
                        if (!row) {
                          return (
                            <tr key={`query-pad-${slot}`} className={WL_TABLE_ROW} aria-hidden>
                              <td className={cn(WL_TD, "invisible")} colSpan={5}>
                                .
                              </td>
                            </tr>
                          );
                        }
                        const improved = row.rankingChange > 0;
                        const dropped = row.rankingChange < 0;
                        return (
                          <tr key={row.query} className={WL_TABLE_ROW}>
                            <td className={cn(WL_TD, "max-w-[24rem]")}>
                              <span className="line-clamp-1">{row.query}</span>
                            </td>
                            <td className={cn(WL_TD, "text-right")}>
                              {formatCanadianNumber(row.currentClicks, 0)}
                            </td>
                            <td className={cn(WL_TD, "text-right")}>
                              {formatCanadianNumber(row.currentImpressions, 0)}
                            </td>
                            <td className={cn(WL_TD, "text-right")}>
                              {formatCanadianNumber(row.currentRanking, 1)}
                            </td>
                            <td
                              className={cn(WL_TD, "text-right font-medium")}
                              style={{
                                color: improved
                                  ? "var(--wl-positive)"
                                  : dropped
                                    ? "var(--wl-negative)"
                                    : "var(--wl-muted)",
                              }}
                            >
                              {row.rankingChange === 0
                                ? "0"
                                : `${improved ? "▲ " : "▼ "}${formatCanadianNumber(Math.abs(row.rankingChange), 1)}`}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  {queriesPager.pageRows.length === 0 ? (
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 top-9 flex items-center justify-center px-4 text-center text-base text-[var(--wl-muted)]">
                      {sortedQueries.length === 0
                        ? "No top queries for this period."
                        : "No queries match this filter."}
                    </div>
                  ) : null}
                </div>
              </div>
            </div>
          </>
        )}
      </div>
      ) : null}
    </section>
  );
}
