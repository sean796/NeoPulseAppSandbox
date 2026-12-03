import { useCallback, useMemo, useState } from "react";
import {
  Bar,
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
  WhiteLabelPeriod,
} from "@/lib/white-label-report/white-label-report-types";
import {
  formatCanadianCompactNumber,
  formatCanadianNumber,
} from "@/lib/gsc-reporting/gsc-number-format";
import {
  WL_CARTESIAN_GRID_PROPS,
  WL_CHART_AXIS,
  WL_CHART_BLUE,
  WL_CHART_GRID,
  WL_CHART_H,
  WL_CHART_ZINC,
  WL_GREEN,
  WL_KPI_CARD,
  WL_OLIVE,
  WL_PANEL,
  WL_UNAVAILABLE,
} from "@/components/white-label-report/white-label-report-theme";
import { WhiteLabelSectionHeading } from "@/components/white-label-report/WhiteLabelPaginatedTableBar";
import {
  WhiteLabelMonthlySummaryTable,
  type WhiteLabelMonthlySummaryColumn,
} from "@/components/white-label-report/WhiteLabelMonthlySummaryTable";
import {
  buildGa4MonthlyRows,
  formatDurationMmSs,
  sumGa4MonthlyRows,
  type WhiteLabelGa4MonthRow,
} from "@/lib/white-label-report/white-label-monthly-summary";
import { WhiteLabelGa4TopPagesTable } from "@/components/white-label-report/WhiteLabelTopPagesTable";
import { cn } from "@/lib/utils";

type Ga4MetricKey = "sessions" | "engagedSessions" | "engagementRate" | "avgDuration";

const GA4_METRIC_META: Record<
  Ga4MetricKey,
  { label: string; color: string; format: (v: number) => string; axisFormat: (v: number) => string }
> = {
  sessions: {
    label: "Organic Sessions",
    color: WL_GREEN,
    format: (v) => formatCanadianNumber(v, 0),
    axisFormat: (v) => formatCanadianCompactNumber(v),
  },
  engagedSessions: {
    label: "Engaged Sessions",
    color: WL_CHART_ZINC,
    format: (v) => formatCanadianNumber(v, 0),
    axisFormat: (v) => formatCanadianCompactNumber(v),
  },
  engagementRate: {
    label: "Engagement Rate",
    color: WL_OLIVE,
    format: (v) => `${formatCanadianNumber(v, 1)}%`,
    axisFormat: (v) => `${formatCanadianNumber(v, 0)}%`,
  },
  avgDuration: {
    label: "Avg Session Duration",
    color: WL_CHART_BLUE,
    format: (v) => formatDurationMmSs(v),
    axisFormat: (v) => formatDurationMmSs(v),
  },
};

const GA4_METRIC_ORDER: Ga4MetricKey[] = [
  "sessions",
  "engagedSessions",
  "engagementRate",
  "avgDuration",
];

const CHART_AXIS_W = 56;
const CHART_MARGIN = { top: 8, right: CHART_AXIS_W, left: 8, bottom: 4 } as const;

function seriesAxis(key: Ga4MetricKey, left: Ga4MetricKey, right: Ga4MetricKey | null): "left" | "right" {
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
        "flex h-[92px] min-w-0 flex-col justify-between overflow-hidden p-3.5 text-left transition-colors",
        active
          ? "bg-[var(--wl-card-bg)]"
          : "bg-[var(--wl-card-bg)]/55 opacity-80 hover:bg-[var(--wl-card-bg)] hover:opacity-100",
      )}
      style={{
        borderTopWidth: "2px",
        borderTopColor: active ? accentColor : "transparent",
      }}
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

const GA4_MONTHLY_COLUMNS: WhiteLabelMonthlySummaryColumn<WhiteLabelGa4MonthRow>[] = [
  {
    key: "month",
    label: "Month",
    align: "left",
    format: (row) => row.label,
  },
  {
    key: "sessions",
    label: "Organic Sessions",
    align: "right",
    format: (row) => formatCanadianNumber(row.sessions, 0),
  },
  {
    key: "engagedSessions",
    label: "Engaged Sessions",
    align: "right",
    format: (row) => formatCanadianNumber(row.engagedSessions, 0),
  },
  {
    key: "engagementRate",
    label: "Engagement Rate",
    align: "right",
    format: (row) => `${formatCanadianNumber(row.engagementRate * 100, 1)}%`,
  },
  {
    key: "avgDuration",
    label: "Avg Session Duration",
    align: "right",
    format: (row) => formatDurationMmSs(row.averageSessionDurationSec),
  },
];

export function WhiteLabelGa4OrganicSection({
  ga4,
  period,
}: {
  ga4: WhiteLabelGa4Payload;
  period: WhiteLabelPeriod;
}) {
  const [activeMetrics, setActiveMetrics] = useState<Ga4MetricKey[]>(["sessions"]);

  const toggleMetric = useCallback((key: Ga4MetricKey) => {
    setActiveMetrics((prev) => {
      if (prev.includes(key)) {
        if (prev.length === 1) return prev;
        return prev.filter((k) => k !== key);
      }
      return GA4_METRIC_ORDER.filter((k) => k === key || prev.includes(k));
    });
  }, []);

  const totals = ga4.totals;
  const timeseries = useMemo(
    () =>
      (ga4.daily ?? []).map((p) => ({
        date: p.date.slice(5, 10),
        sessions: p.sessions,
        engagedSessions: p.engagedSessions,
        engagementRate: Number(((p.engagementRate ?? 0) * 100).toFixed(2)),
        avgDuration: p.averageSessionDurationSec ?? 0,
      })),
    [ga4.daily],
  );

  const monthlyRows = useMemo(
    () => buildGa4MonthlyRows(period, ga4.daily),
    [ga4.daily, period],
  );
  const monthlyTotal = useMemo(() => {
    const sum = sumGa4MonthlyRows(monthlyRows);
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
    } satisfies WhiteLabelGa4MonthRow;
  }, [monthlyRows, period.endDate, period.startDate]);

  const leftAxisKey = activeMetrics[0];
  const rightAxisKey = activeMetrics[1] ?? null;

  const chartHeading = useMemo(() => {
    const names = activeMetrics.map((k) => GA4_METRIC_META[k].label);
    if (names.length === 1) return `${names[0]} by Day`;
    if (names.length === 2) return `${names[0]} & ${names[1]} by Day`;
    return `${names.slice(0, -1).join(", ")} & ${names[names.length - 1]} by Day`;
  }, [activeMetrics]);

  if (ga4.skipped) {
    return (
      <div className="space-y-4">
        <WhiteLabelSectionHeading title="Google Analytics" />
        <div className={WL_UNAVAILABLE}>
          Google Analytics unavailable
          {ga4.error ? `: ${ga4.error}` : ga4.reason ? ` (${ga4.reason})` : ""}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <WhiteLabelSectionHeading title="Google Analytics" />
      <div className="grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <ToggleKpiTile
          label="Organic Sessions"
          value={
            totals != null ? GA4_METRIC_META.sessions.format(totals.sessions) : "-"
          }
          active={activeMetrics.includes("sessions")}
          accentColor={GA4_METRIC_META.sessions.color}
          onClick={() => toggleMetric("sessions")}
        />
        <ToggleKpiTile
          label="Engaged Sessions"
          value={
            totals != null
              ? GA4_METRIC_META.engagedSessions.format(totals.engagedSessions)
              : "-"
          }
          active={activeMetrics.includes("engagedSessions")}
          accentColor={GA4_METRIC_META.engagedSessions.color}
          onClick={() => toggleMetric("engagedSessions")}
        />
        <ToggleKpiTile
          label="Engagement Rate"
          value={
            totals != null
              ? GA4_METRIC_META.engagementRate.format((totals.engagementRate ?? 0) * 100)
              : "-"
          }
          active={activeMetrics.includes("engagementRate")}
          accentColor={GA4_METRIC_META.engagementRate.color}
          onClick={() => toggleMetric("engagementRate")}
        />
        <ToggleKpiTile
          label="Avg Session Duration"
          value={
            totals != null
              ? GA4_METRIC_META.avgDuration.format(totals.averageSessionDurationSec)
              : "-"
          }
          active={activeMetrics.includes("avgDuration")}
          accentColor={GA4_METRIC_META.avgDuration.color}
          onClick={() => toggleMetric("avgDuration")}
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
                No daily organic traffic data for this period.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={timeseries} margin={CHART_MARGIN}>
                  <CartesianGrid {...WL_CARTESIAN_GRID_PROPS} />
                  <XAxis
                    dataKey="date"
                    tick={{ fill: WL_CHART_AXIS, fontSize: 12 }}
                    tickLine={false}
                    axisLine={{ stroke: WL_CHART_GRID }}
                  />
                  <YAxis
                    yAxisId="left"
                    width={CHART_AXIS_W}
                    tick={{ fill: WL_CHART_AXIS, fontSize: 12 }}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={GA4_METRIC_META[leftAxisKey].axisFormat}
                  />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    width={CHART_AXIS_W}
                    tick={
                      rightAxisKey
                        ? { fill: WL_CHART_AXIS, fontSize: 12 }
                        : false
                    }
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={
                      rightAxisKey
                        ? GA4_METRIC_META[rightAxisKey].axisFormat
                        : undefined
                    }
                  />
                  <Tooltip
                    cursor={false}
                    formatter={(value: number, name: string) => {
                      const key = name as Ga4MetricKey;
                      const meta = GA4_METRIC_META[key];
                      return [meta ? meta.format(value) : value, meta?.label ?? name];
                    }}
                    labelStyle={{ color: "var(--wl-ink)" }}
                    contentStyle={{
                      borderRadius: 2,
                      borderColor: "var(--wl-border)",
                      backgroundColor: "var(--wl-card-bg)",
                      color: "var(--wl-ink)",
                      fontSize: 14,
                    }}
                  />
                  <Legend
                    wrapperStyle={{
                      fontSize: 14,
                      cursor: "pointer",
                      height: 28,
                      overflow: "hidden",
                    }}
                    formatter={(value) => GA4_METRIC_META[value as Ga4MetricKey]?.label ?? value}
                    onClick={(e) => {
                      const key = String(e.dataKey ?? "") as Ga4MetricKey;
                      if (GA4_METRIC_ORDER.includes(key)) toggleMetric(key);
                    }}
                  />
                  <Line
                    yAxisId={seriesAxis("sessions", leftAxisKey, rightAxisKey)}
                    type="monotone"
                    dataKey="sessions"
                    stroke={GA4_METRIC_META.sessions.color}
                    strokeWidth={2.5}
                    dot={false}
                    hide={!activeMetrics.includes("sessions")}
                    isAnimationActive={false}
                  />
                  <Bar
                    yAxisId={seriesAxis("engagedSessions", leftAxisKey, rightAxisKey)}
                    dataKey="engagedSessions"
                    fill={GA4_METRIC_META.engagedSessions.color}
                    radius={[2, 2, 0, 0]}
                    maxBarSize={28}
                    hide={!activeMetrics.includes("engagedSessions")}
                    isAnimationActive={false}
                  />
                  <Line
                    yAxisId={seriesAxis("engagementRate", leftAxisKey, rightAxisKey)}
                    type="monotone"
                    dataKey="engagementRate"
                    stroke={GA4_METRIC_META.engagementRate.color}
                    strokeWidth={2}
                    dot={false}
                    hide={!activeMetrics.includes("engagementRate")}
                    isAnimationActive={false}
                  />
                  <Line
                    yAxisId={seriesAxis("avgDuration", leftAxisKey, rightAxisKey)}
                    type="monotone"
                    dataKey="avgDuration"
                    stroke={GA4_METRIC_META.avgDuration.color}
                    strokeWidth={2}
                    dot={false}
                    hide={!activeMetrics.includes("avgDuration")}
                    isAnimationActive={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {monthlyRows.length > 1 ? (
        <WhiteLabelMonthlySummaryTable
          rows={monthlyRows}
          columns={GA4_MONTHLY_COLUMNS}
          totalRow={monthlyTotal}
        />
      ) : null}

      {(ga4.topPages?.length ?? 0) > 0 ? (
        <WhiteLabelGa4TopPagesTable pages={ga4.topPages ?? []} />
      ) : null}
    </div>
  );
}
