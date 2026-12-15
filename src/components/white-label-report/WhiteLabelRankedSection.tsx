import { useCallback, useMemo, useState } from "react";
import {
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type {
  WhiteLabelRankedIntent,
  WhiteLabelRankedPayload,
} from "@/lib/white-label-report/white-label-report-types";
import { adsPctDelta } from "@/lib/ads-reporting/ads-reporting-metrics";
import { formatCanadianNumber } from "@/lib/gsc-reporting/gsc-number-format";
import {
  WL_CARTESIAN_GRID_PROPS,
  WL_CHART_AMBER,
  WL_CHART_H,
  WL_CHART_SKY,
  WL_CHART_TOOLTIP_PROPS,
  WL_GREEN,
  WL_KPI_CARD,
  WL_KPI_GAP,
  WL_KPI_PAD,
  WL_PANEL_PAD,
  wlKpiCardAccentStyle,
  WL_KPI_LABEL,
  WL_KPI_VALUE,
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
import { cn } from "@/lib/utils";

const CHART_MARGIN = { top: 8, right: 24, left: 8, bottom: 4 } as const;
const POSITION_SLOTS = 10;

type TrendRange = "6" | "12" | "all";

const TREND_RANGES: { id: TrendRange; label: string }[] = [
  { id: "6", label: "6M" },
  { id: "12", label: "1Y" },
  { id: "all", label: "All" },
];

const INTENT_BADGE: Record<WhiteLabelRankedIntent, { letter: string; className: string }> = {
  commercial: { letter: "C", className: "bg-amber-400/20 text-amber-300" },
  informational: { letter: "I", className: "bg-sky-400/20 text-sky-300" },
  navigational: { letter: "N", className: "bg-violet-400/20 text-violet-300" },
  transactional: { letter: "T", className: "bg-emerald-400/20 text-emerald-300" },
};

function formatUsd(amount: number): string {
  return new Intl.NumberFormat("en-CA", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: amount >= 1000 ? 0 : 2,
  }).format(amount);
}

function formatDelta(current: number, prior: number | undefined, label: string): string | null {
  if (prior === undefined) return null;
  const d = adsPctDelta(current, prior);
  if (d == null || !Number.isFinite(d)) return null;
  const sign = d > 0 ? "+" : "";
  return `${sign}${formatCanadianNumber(d, 1)}% vs ${label}`;
}

function kdColor(kd: number): string {
  if (kd >= 70) return "bg-red-500";
  if (kd >= 50) return "bg-orange-400";
  if (kd >= 30) return "bg-amber-300";
  return "bg-emerald-400";
}

function urlPath(url: string): string {
  try {
    const u = new URL(url);
    return u.pathname;
  } catch {
    return url;
  }
}

function KpiCard({
  label,
  value,
  delta,
  accent,
}: {
  label: string;
  value: string;
  delta: string | null;
  accent: string;
}) {
  return (
    <div
      className={cn(WL_KPI_CARD, "flex min-h-[112px] flex-col justify-between text-left", WL_KPI_PAD)}
      style={wlKpiCardAccentStyle(accent)}
    >
      <span className={cn(WL_KPI_LABEL, "flex min-h-5 items-center gap-2")}>
        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: accent }} aria-hidden />
        <span>{label}</span>
      </span>
      <div>
        <p className={WL_KPI_VALUE}>{value}</p>
        {delta ? (
          <p className="mt-1 truncate text-base tabular-nums text-[var(--wl-muted)]" title={delta}>
            {delta}
          </p>
        ) : (
          <p className="mt-1 h-6" aria-hidden />
        )}
      </div>
    </div>
  );
}

export function WhiteLabelRankedSection({ ranked }: { ranked?: WhiteLabelRankedPayload | null }) {
  const [range, setRange] = useState<TrendRange>("12");

  const metrics = ranked?.metrics;
  const compare = ranked?.compareMetrics ?? undefined;
  const compareLabel = ranked?.compareDate ?? "prior";

  const chartData = useMemo(() => {
    const series = ranked?.trafficSeries ?? [];
    const sliced = range === "all" ? series : series.slice(-Number(range));
    return sliced.map((p) => ({ date: p.date.slice(0, 7), traffic: p.traffic }));
  }, [ranked?.trafficSeries, range]);

  const positions = useMemo(() => ranked?.positions ?? [], [ranked?.positions]);
  const matchPosition = useCallback(
    (row: (typeof positions)[number], q: string) =>
      row.keyword.toLowerCase().includes(q) || row.url.toLowerCase().includes(q),
    [],
  );
  const pager = useWhiteLabelPaginatedList(positions, matchPosition, 10);

  if (ranked?.skipped) {
    return (
      <section className="space-y-3" aria-label="Semrush organic rankings">
        <WhiteLabelSectionHeading title="Organic Rankings" />
        <div className={WL_UNAVAILABLE} role="status">
          {ranked.error?.trim() || "Semrush rankings are not available for this property."}
        </div>
      </section>
    );
  }

  if (!ranked?.success || !metrics) {
    return (
      <section className="space-y-3" aria-label="Semrush organic rankings">
        <WhiteLabelSectionHeading title="Organic Rankings" />
        <div className={WL_UNAVAILABLE} role="alert">
          {ranked?.error?.trim() || "Semrush rankings are unavailable."}
        </div>
      </section>
    );
  }

  return (
    <section className="space-y-6" aria-label="Semrush organic rankings">
      <div className="space-y-1">
        <WhiteLabelSectionHeading title="Organic Rankings" />
        <p className="h-6 truncate text-base tabular-nums text-[var(--wl-muted)]">
          {ranked.domain} · Semrush {ranked.database?.toUpperCase()} database
          {ranked.compareDate ? ` · Compared to ${ranked.compareDate} snapshot` : null}
        </p>
      </div>

      <div className={cn("grid sm:grid-cols-3", WL_KPI_GAP)}>
        <KpiCard
          label="Keywords"
          value={formatCanadianNumber(metrics.organicKeywords, 0)}
          delta={formatDelta(metrics.organicKeywords, compare?.organicKeywords, compareLabel)}
          accent={WL_CHART_SKY}
        />
        <KpiCard
          label="Traffic"
          value={formatCanadianNumber(metrics.organicTraffic, 0)}
          delta={formatDelta(metrics.organicTraffic, compare?.organicTraffic, compareLabel)}
          accent={WL_GREEN}
        />
        <KpiCard
          label="Traffic Cost"
          value={formatUsd(metrics.trafficCost)}
          delta={formatDelta(metrics.trafficCost, compare?.trafficCost, compareLabel)}
          accent={WL_CHART_AMBER}
        />
      </div>

      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <WhiteLabelSectionHeading title="Estimated Traffic Trend" />
          <div className="flex items-center gap-1">
            {TREND_RANGES.map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={range === opt.id}
                onClick={() => setRange(opt.id)}
                className={cn(
                  "inline-flex h-8 items-center rounded-none px-2.5 text-base font-semibold transition-colors",
                  range === opt.id ? "bg-primary text-black" : "bg-zinc-900 text-zinc-300 hover:text-white",
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
        <div className={cn(WL_PANEL, WL_PANEL_PAD)} style={{ minHeight: WL_CHART_H }}>
          {chartData.length === 0 ? (
            <div className={WL_UNAVAILABLE}>
              {ranked.historyError?.trim() || "No Semrush traffic history for this domain."}
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={WL_CHART_H}>
              <ComposedChart data={chartData} margin={CHART_MARGIN}>
                <CartesianGrid {...WL_CARTESIAN_GRID_PROPS} />
                <XAxis dataKey="date" tick={{ fill: "var(--wl-muted)", fontSize: 16 }} />
                <YAxis
                  tick={{ fill: "var(--wl-muted)", fontSize: 16 }}
                  tickFormatter={(v) => formatCanadianNumber(v, 0)}
                />
                <Tooltip {...WL_CHART_TOOLTIP_PROPS} />
                <Line type="monotone" dataKey="traffic" name="Traffic" stroke={WL_GREEN} dot={false} strokeWidth={2} />
              </ComposedChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      <div className="space-y-2.5">
        <WhiteLabelSectionHeading title={`Organic Search Positions (top ${formatCanadianNumber(positions.length, 0)} by traffic)`} />
        <div className={cn(WL_PANEL, "space-y-3", WL_PANEL_PAD)}>
          <WhiteLabelTableToolbar
            query={pager.query}
            onQueryChange={pager.setQuery}
            searchPlaceholder="Filter by keyword or page..."
            pageSize={pager.pageSize}
            onPageSizeChange={pager.setPageSize}
            page={pager.page}
            totalPages={pager.totalPages}
            startIdx={pager.startIdx}
            endIdx={pager.endIdx}
            totalFiltered={pager.totalFiltered}
            onPageChange={pager.setPage}
          />
          <div className="relative">
            <table className={cn(WL_TABLE, "table-fixed")}>
              <thead>
                <tr className={WL_TABLE_HEAD_ROW}>
                  <th className={cn(WL_TH, "text-left")}>Keyword</th>
                  <th className={cn(WL_TH, "w-[4.5rem] text-left")}>Intent</th>
                  <th className={cn(WL_TH, "w-[4.5rem] text-right")}>Pos.</th>
                  <th className={cn(WL_TH, "w-[6rem] text-right")}>Traffic</th>
                  <th className={cn(WL_TH, "w-[6rem] text-right")}>Volume</th>
                  <th className={cn(WL_TH, "w-[4.5rem] text-right")}>KD</th>
                  <th className={cn(WL_TH, "w-[30%] text-left")}>Page</th>
                </tr>
              </thead>
              <tbody>
                {padWhiteLabelPageSlots(pager.pageRows, POSITION_SLOTS).map((row, i) =>
                  row ? (
                    <tr key={`${row.keyword}-${row.url}`} className={WL_TABLE_ROW}>
                      <td className={cn(WL_TD, "truncate text-left")} title={row.keyword}>
                        {row.keyword}
                      </td>
                      <td className={cn(WL_TD, "text-left")}>
                        <span className="inline-flex gap-1">
                          {row.intents.map((intent) => (
                            <span
                              key={intent}
                              title={intent}
                              className={cn(
                                "inline-flex h-6 w-6 items-center justify-center text-base font-bold",
                                INTENT_BADGE[intent].className,
                              )}
                            >
                              {INTENT_BADGE[intent].letter}
                            </span>
                          ))}
                        </span>
                      </td>
                      <td className={cn(WL_TD, "text-right tabular-nums")}>
                        {row.position == null ? "—" : formatCanadianNumber(row.position, 0)}
                      </td>
                      <td className={cn(WL_TD, "text-right tabular-nums")}>
                        {formatCanadianNumber(row.traffic, 0)}
                      </td>
                      <td className={cn(WL_TD, "text-right tabular-nums")}>
                        {row.volume == null ? "—" : formatCanadianNumber(row.volume, 0)}
                      </td>
                      <td className={cn(WL_TD, "text-right tabular-nums")}>
                        {row.kd == null ? (
                          "—"
                        ) : (
                          <span className="inline-flex items-center justify-end gap-2">
                            {formatCanadianNumber(row.kd, 0)}
                            <span className={cn("h-2.5 w-2.5 rounded-full", kdColor(row.kd))} aria-hidden />
                          </span>
                        )}
                      </td>
                      <td className={cn(WL_TD, "truncate text-left")} title={row.url}>
                        {row.url ? (
                          <a href={row.url} target="_blank" rel="noreferrer" className="text-sky-300 hover:underline">
                            {urlPath(row.url)}
                          </a>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  ) : (
                    <tr key={`pad-${i}`} className={WL_TABLE_ROW} aria-hidden>
                      <td className={WL_TD} colSpan={7}>
                        {" "}
                      </td>
                    </tr>
                  ),
                )}
              </tbody>
            </table>
            {pager.totalFiltered === 0 ? (
              <p className="py-6 text-center text-base text-[var(--wl-muted)]">
                No ranking keywords in Semrush for this domain.
              </p>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}
