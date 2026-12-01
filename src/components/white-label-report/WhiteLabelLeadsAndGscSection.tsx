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
  WhiteLabelGscPayload,
  WhiteLabelNdusLeadsPayload,
  WhiteLabelPeriod,
} from "@/lib/white-label-report/white-label-report-types";
import { WhiteLabelGa4OrganicSection } from "@/components/white-label-report/WhiteLabelGa4OrganicSection";
import {
  WhiteLabelMonthlySummaryTable,
  type WhiteLabelMonthlySummaryColumn,
} from "@/components/white-label-report/WhiteLabelMonthlySummaryTable";
import {
  formatCanadianCompactNumber,
  formatCanadianNumber,
} from "@/lib/gsc-reporting/gsc-number-format";
import {
  WL_BORDER,
  WL_CHART_H,
  WL_GREEN,
  WL_INK,
  WL_KPI_CARD,
  WL_KPI_CARD_STYLE,
  WL_KPI_LABEL,
  WL_KPI_VALUE,
  WL_OLIVE,
  WL_PANEL,
  WL_TABLE,
  WL_TD,
  WL_TH,
  WL_UNAVAILABLE,
} from "@/components/white-label-report/white-label-report-theme";
import {
  useWhiteLabelPaginatedList,
  WhiteLabelSectionHeading,
  WhiteLabelTableToolbar,
} from "@/components/white-label-report/WhiteLabelPaginatedTableBar";
import {
  buildGscMonthlyRows,
  sumGscMonthlyRows,
  type WhiteLabelGscMonthRow,
} from "@/lib/white-label-report/white-label-monthly-summary";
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
    color: WL_INK,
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
    color: "#2563eb",
    format: (v) => `#${formatCanadianNumber(v, 1)}`,
    axisFormat: (v) => `#${formatCanadianNumber(v, 0)}`,
  },
};

const GSC_METRIC_ORDER: GscMetricKey[] = ["clicks", "impressions", "ctr", "avgPosition"];
const GSC_CHART_AXIS_W = 56;
const GSC_CHART_MARGIN = { top: 8, right: GSC_CHART_AXIS_W, left: 8, bottom: 4 } as const;

function gscSeriesAxis(
  key: GscMetricKey,
  left: GscMetricKey,
  right: GscMetricKey | null,
): "left" | "right" {
  return right === key ? "right" : "left";
}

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
        "flex min-h-[92px] flex-col justify-between p-3.5 text-left transition-colors",
        active ? "bg-white" : "bg-zinc-50/70 opacity-75 hover:bg-white hover:opacity-100",
      )}
      style={{
        borderTopWidth: "3px",
        borderTopColor: active ? accentColor : "transparent",
      }}
    >
      <span className={cn(WL_KPI_LABEL, "flex items-center gap-2")}>
        <span
          className="h-2.5 w-2.5 shrink-0 rounded-full"
          style={{ backgroundColor: active ? accentColor : "#cbd5e1" }}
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
      className={cn(WL_KPI_CARD, "flex min-h-[92px] flex-col justify-between p-3.5")}
      style={WL_KPI_CARD_STYLE}
    >
      <p className={WL_KPI_LABEL}>{label}</p>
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
  period,
}: {
  ndusLeads: WhiteLabelNdusLeadsPayload;
  ga4: WhiteLabelGa4Payload;
  gsc: WhiteLabelGscPayload;
  period: WhiteLabelPeriod;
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

  const labels = ndusLeads.labels ?? {};
  const bySource = ndusLeads.primary?.by_source ?? {};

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

  return (
    <section className="space-y-6">
      <div className="space-y-4">
        <WhiteLabelSectionHeading title="Organic & GBP Leads" />
        {ndusLeads.skipped ? (
          <div className={WL_UNAVAILABLE}>
            Leads unavailable
            {ndusLeads.error ? `: ${ndusLeads.error}` : ndusLeads.reason ? ` (${ndusLeads.reason})` : ""}
          </div>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <ToggleKpiTile
                label="Organic Leads"
                value={organicLeads != null ? formatCanadianNumber(organicLeads, 0) : "-"}
                active={leadFilter === "organic"}
                accentColor={WL_GREEN}
                onClick={() =>
                  setLeadFilter((prev) => (prev === "organic" ? "all" : "organic"))
                }
              />
              <ToggleKpiTile
                label="GBP Leads"
                value={gbpLeads != null ? formatCanadianNumber(gbpLeads, 0) : "-"}
                active={leadFilter === "gbp"}
                accentColor={WL_OLIVE}
                onClick={() => setLeadFilter((prev) => (prev === "gbp" ? "all" : "gbp"))}
              />
              <ToggleKpiTile
                label="Total Organic Leads"
                value={
                  totalOrganicGbpLeads != null
                    ? formatCanadianNumber(totalOrganicGbpLeads, 0)
                    : "-"
                }
                active={leadFilter === "all"}
                accentColor={WL_INK}
                onClick={() => setLeadFilter("all")}
              />
              <StaticKpiTile
                label="Spam Filtered"
                value={formatCanadianNumber(ndusLeads.primary?.spam ?? 0, 0)}
              />
            </div>

            <div className="space-y-2.5">
              <WhiteLabelSectionHeading title="Organic & GBP Lead Breakdown" />
              <div className={cn(WL_PANEL, "space-y-3 p-3.5")}>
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

                {sourcesPager.pageRows.length === 0 ? (
                  <div className={WL_UNAVAILABLE}>
                    {sourceRows.length === 0
                      ? "No organic or GBP leads recorded for this period."
                      : "No organic sources match this filter."}
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className={WL_TABLE}>
                      <thead>
                        <tr>
                          <th className={WL_TH}>Organic Channel</th>
                          <th className={cn(WL_TH, "text-right")}>Share</th>
                          <th className={cn(WL_TH, "text-right")}>Leads</th>
                        </tr>
                      </thead>
                      <tbody>
                        {sourcesPager.pageRows.map((row) => {
                          const share =
                            totalOrganicGbpLeads && totalOrganicGbpLeads > 0
                              ? (row.count / totalOrganicGbpLeads) * 100
                              : 0;
                          return (
                            <tr key={row.key}>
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
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>

      <WhiteLabelGa4OrganicSection ga4={ga4} period={period} />

      <div className="space-y-4">
        <WhiteLabelSectionHeading title="Google Search Console" />
        {gsc.skipped || gsc.success === false ? (
          <div className={WL_UNAVAILABLE}>
            GSC unavailable
            {gsc.error ? `: ${gsc.error}` : gsc.reason ? ` (${gsc.reason})` : ""}
          </div>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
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
              <div className={cn(WL_PANEL, "p-3.5")}>
                <div className={cn(WL_CHART_H, "w-full")}>
                  {timeseries.length === 0 ? (
                    <div className={cn(WL_UNAVAILABLE, "h-full")}>
                      No daily GSC series for this period.
                    </div>
                  ) : (
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart data={timeseries} margin={GSC_CHART_MARGIN}>
                        <CartesianGrid strokeDasharray="3 3" stroke={WL_BORDER} />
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

            <div className="space-y-2.5">
              <WhiteLabelSectionHeading title="Top Queries" />
              <div className={cn(WL_PANEL, "space-y-3 p-3.5")}>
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

                {queriesPager.pageRows.length === 0 ? (
                  <div className={WL_UNAVAILABLE}>
                    {sortedQueries.length === 0
                      ? "No top queries for this period."
                      : "No queries match this filter."}
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className={WL_TABLE}>
                      <thead>
                        <tr>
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
                        {queriesPager.pageRows.map((row) => {
                          const improved = row.rankingChange > 0;
                          const dropped = row.rankingChange < 0;
                          return (
                            <tr key={row.query}>
                              <td className={cn(WL_TD, "max-w-[24rem]")}>
                                <span className="line-clamp-2">{row.query}</span>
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
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
