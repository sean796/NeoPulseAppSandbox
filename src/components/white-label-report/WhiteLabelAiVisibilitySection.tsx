import { useCallback, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type {
  WhiteLabelBrandRow,
  WhiteLabelPromptwatchPayload,
} from "@/lib/white-label-report/white-label-report-types";
import { formatCanadianNumber } from "@/lib/gsc-reporting/gsc-number-format";
import {
  WL_BORDER,
  WL_GREEN,
  WL_INK,
  WL_OLIVE,
  WL_PANEL,
  WL_UNAVAILABLE,
} from "@/components/white-label-report/white-label-report-theme";
import {
  useWhiteLabelPaginatedList,
  WhiteLabelSectionHeading,
  WhiteLabelTableToolbar,
} from "@/components/white-label-report/WhiteLabelPaginatedTableBar";
import { cn } from "@/lib/utils";

type MetricTab = "visibility" | "visibility_over_time" | "share_of_voice" | "position";
type BrandScope = "all" | "competitors";

const COMPETITOR_PALETTE = [
  "#111111",
  "#f97316",
  "#0ea5e9",
  "#10b981",
  "#d7247a",
  "#6397ad",
  "#eab308",
  "#8b5cf6",
  "#64748b",
  "#ef4444",
] as const;

const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function formatShortDate(iso: string): string {
  const parts = iso.slice(0, 10).split("-");
  if (parts.length !== 3) return iso;
  const m = Number(parts[1]) - 1;
  const d = Number(parts[2]);
  if (!Number.isFinite(m) || !Number.isFinite(d) || !MONTHS_SHORT[m]) return iso.slice(5, 10);
  return `${d} ${MONTHS_SHORT[m]}`;
}

function formatPct(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "-";
  return `${formatCanadianNumber(value, 1)}%`;
}

function DeltaPill({
  value,
  suffix = "%",
}: {
  value: number | null | undefined;
  suffix?: string;
}) {
  if (value == null || !Number.isFinite(value) || value === 0) return null;
  const positive = value > 0;
  return (
    <span
      className="inline-flex items-center gap-0.5 rounded-[var(--wl-radius)] px-1.5 py-0.5 text-base font-medium tabular-nums"
      style={{
        color: positive ? "var(--wl-positive)" : "var(--wl-negative)",
        backgroundColor: positive ? "#f0fdf4" : "#fef2f2",
      }}
    >
      {positive ? "▲" : "▼"} {formatCanadianNumber(Math.abs(value), 1)}
      {suffix}
    </span>
  );
}

function colorForBrand(brand: WhiteLabelBrandRow, index: number): string {
  if (brand.isSelf) return WL_GREEN;
  if (brand.color && /^#[0-9a-f]{3,8}$/i.test(brand.color)) return brand.color;
  return COMPETITOR_PALETTE[index % COMPETITOR_PALETTE.length];
}

export function WhiteLabelAiVisibilitySection({
  promptwatch,
}: {
  promptwatch: WhiteLabelPromptwatchPayload;
}) {
  const [activeTab, setActiveTab] = useState<MetricTab>("share_of_voice");
  const [scope, setScope] = useState<BrandScope>("all");
  const [focusedBrand, setFocusedBrand] = useState<string | null>(null);

  const allBrands = promptwatch.topBrands ?? [];
  const scopedBrands = useMemo(() => {
    const filtered =
      scope === "all"
        ? allBrands
        : allBrands.filter((b) => b.isSelf || b.relation === "DIRECT_COMPETITOR");
    const counts = new Map<string, number>();
    for (const b of filtered) {
      const k = b.name.toLowerCase();
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    const seen = new Map<string, number>();
    return filtered.map((b) => {
      const k = b.name.toLowerCase();
      if ((counts.get(k) ?? 0) <= 1) return { ...b, rawName: b.name };
      const idx = (seen.get(k) ?? 0) + 1;
      seen.set(k, idx);
      const suffix = b.domain ? ` (${b.domain})` : ` #${idx}`;
      return { ...b, rawName: b.name, name: `${b.name}${suffix}` };
    });
  }, [allBrands, scope]);

  const matchBrand = useCallback(
    (row: WhiteLabelBrandRow & { rawName: string }, q: string) =>
      row.name.toLowerCase().includes(q) || (row.domain || "").toLowerCase().includes(q),
    [],
  );
  const brandsPager = useWhiteLabelPaginatedList(scopedBrands, matchBrand, 10);

  const visibleBrands = brandsPager.pageRows;
  const visibleBrandNames = useMemo(
    () => visibleBrands.map((b) => b.name),
    [visibleBrands],
  );
  const rawNameByDisplay = useMemo(() => {
    const map: Record<string, string> = {};
    for (const b of visibleBrands) {
      map[b.name] = b.rawName;
    }
    return map;
  }, [visibleBrands]);

  const brandColorMap = useMemo(() => {
    const map: Record<string, string> = {};
    scopedBrands.forEach((b, idx) => {
      map[b.name] = colorForBrand(b, idx);
    });
    return map;
  }, [scopedBrands]);

  const scopedMentionsTotal = useMemo(
    () => visibleBrands.reduce((acc, b) => acc + (b.mentions ?? 0), 0),
    [visibleBrands],
  );

  const selfBrand = useMemo(
    () => scopedBrands.find((b) => b.isSelf) ?? scopedBrands[0] ?? null,
    [scopedBrands],
  );

  const visibleShareByName = useMemo(() => {
    const map: Record<string, number> = {};
    if (scopedMentionsTotal > 0) {
      for (const b of visibleBrands) {
        map[b.name] = Math.round(((b.mentions ?? 0) / scopedMentionsTotal) * 1000) / 10;
      }
    } else {
      for (const b of visibleBrands) {
        map[b.name] = b.shareOfVoice;
      }
    }
    return map;
  }, [scopedMentionsTotal, visibleBrands]);

  const selfShareDisplay =
    selfBrand && visibleShareByName[selfBrand.name] != null
      ? visibleShareByName[selfBrand.name]
      : promptwatch.shareOfVoicePct;

  const brandSeries = promptwatch.brandSeries ?? [];
  const stackedData = useMemo(() => {
    return brandSeries.map((day) => {
      const entry: Record<string, string | number> = {
        date: formatShortDate(day.date),
        rawDate: day.date,
      };
      let dayMentions = 0;
      for (const name of visibleBrandNames) {
        const raw = rawNameByDisplay[name] || name;
        dayMentions += day.brands[raw]?.mentions ?? 0;
      }
      for (const name of visibleBrandNames) {
        const raw = rawNameByDisplay[name] || name;
        const m = day.brands[raw]?.mentions ?? 0;
        const pct = dayMentions > 0 ? Math.round((m / dayMentions) * 1000) / 10 : 0;
        entry[name] = pct;
      }
      return entry;
    });
  }, [brandSeries, rawNameByDisplay, visibleBrandNames]);

  const multiBrandLineData = useMemo(() => {
    return brandSeries.map((day) => {
      const entry: Record<string, string | number | null> = {
        date: formatShortDate(day.date),
        rawDate: day.date,
      };
      for (const name of visibleBrandNames) {
        const raw = rawNameByDisplay[name] || name;
        const cell = day.brands[raw];
        entry[name] =
          activeTab === "position"
            ? (cell?.position ?? null)
            : (cell?.visibility ?? 0);
      }
      return entry;
    });
  }, [activeTab, brandSeries, rawNameByDisplay, visibleBrandNames]);

  const selfVisSeries = useMemo(
    () =>
      (promptwatch.visibilitySeries ?? []).map((p) => ({
        date: formatShortDate(p.date),
        value: p.value,
      })),
    [promptwatch.visibilitySeries],
  );

  const sentimentSeries = useMemo(
    () =>
      (promptwatch.sentimentSeries ?? []).map((p) => ({
        date: formatShortDate(p.date),
        score: p.value,
      })),
    [promptwatch.sentimentSeries],
  );
  const byType = promptwatch.sentimentByPromptType ?? [];

  if (promptwatch.skipped) {
    return (
      <section className="space-y-3">
        <WhiteLabelSectionHeading title="AI Visibility & Brand Performance" />
        <div className={WL_UNAVAILABLE}>
          PromptWatch unavailable
          {promptwatch.error
            ? `: ${promptwatch.error}`
            : promptwatch.reason
              ? ` (${promptwatch.reason})`
              : ""}
        </div>
      </section>
    );
  }

  const latestVis = promptwatch.latestVisibilityPct ?? promptwatch.visibilityPct;
  const activeMetricHeading =
    activeTab === "share_of_voice"
      ? "Top brands by Share of Voice"
      : activeTab === "position"
        ? "Top brands by Position"
        : "Top brands by Visibility";

  const tabs: Array<{
    id: MetricTab;
    label: string;
    value: string;
    delta: number | null | undefined;
    deltaSuffix?: string;
  }> = [
    {
      id: "visibility",
      label: "Visibility",
      value: formatPct(latestVis),
      delta: promptwatch.latestVisibilityDelta,
    },
    {
      id: "visibility_over_time",
      label: "Visibility over time",
      value: formatPct(promptwatch.visibilityPct),
      delta: promptwatch.visibilityDelta,
    },
    {
      id: "share_of_voice",
      label: "Share of Voice",
      value: formatPct(selfShareDisplay),
      delta: promptwatch.shareOfVoiceDelta,
    },
    {
      id: "position",
      label: "Position",
      value:
        promptwatch.avgPosition != null && Number.isFinite(promptwatch.avgPosition)
          ? `#${formatCanadianNumber(promptwatch.avgPosition, 1)}`
          : "-",
      delta: promptwatch.avgPositionDelta,
      deltaSuffix: "",
    },
  ];

  // Reverse stack order so self brand sits cleanly at the top of the 100% stacked bar (matching PromptWatch).
  const stackedBarOrder = [...visibleBrandNames].reverse();

  return (
    <section className="space-y-5">
      <WhiteLabelSectionHeading title="AI Visibility & Brand Performance" />

      <div className={cn(WL_PANEL, "overflow-hidden")}>
        {/* Clickable KPI tab strip */}
        <div className="grid grid-cols-2 border-b border-[var(--wl-border)] lg:grid-cols-12">
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                aria-pressed={active}
                className={cn(
                  "flex min-h-[84px] flex-col justify-between border-b border-r border-[var(--wl-border)] border-t-[3px] px-3.5 py-2.5 text-left transition-colors lg:col-span-2 lg:border-b-0",
                  active ? "bg-white" : "bg-zinc-50/70 hover:bg-white",
                )}
                style={{
                  borderTopColor: active ? "var(--wl-accent)" : "transparent",
                }}
              >
                <span className="truncate text-base font-medium text-[var(--wl-muted)]">
                  {tab.label}
                </span>
                <div className="mt-1 flex flex-wrap items-baseline gap-2">
                  <span className="text-2xl font-bold tabular-nums text-[var(--wl-ink)]">
                    {tab.value}
                  </span>
                  <DeltaPill value={tab.delta} suffix={tab.deltaSuffix ?? "%"} />
                </div>
              </button>
            );
          })}

          <div className="col-span-2 flex flex-wrap items-center justify-between gap-2 bg-white px-4 py-2.5 lg:col-span-4">
            <div className="min-w-0">
              <p className="truncate text-base font-medium text-[var(--wl-muted)]">
                {activeMetricHeading}
              </p>
              <p className="text-2xl font-bold tabular-nums text-[var(--wl-ink)]">
                {formatCanadianNumber(
                  scopedMentionsTotal || promptwatch.totalMentions || 0,
                  0,
                )}{" "}
                <span className="text-base font-normal text-[var(--wl-muted)]">mentions</span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setScope((prev) => (prev === "all" ? "competitors" : "all"));
                setFocusedBrand(null);
              }}
              className="h-8 shrink-0 rounded-[var(--wl-radius)] border border-[var(--wl-border)] bg-white px-3 text-base font-medium text-[var(--wl-ink)] hover:bg-zinc-50"
            >
              {scope === "all" ? "All brands" : "Direct competitors"}
            </button>
          </div>
        </div>

        {/* Single flush toolbar row spanning both columns (zero CLS) */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--wl-border)] px-4 py-2">
          <div className="flex min-h-[32px] items-center gap-2 text-base">
            {focusedBrand ? (
              <>
                <span className="text-[var(--wl-muted)]">
                  Focused: <strong className="text-[var(--wl-ink)]">{focusedBrand}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => setFocusedBrand(null)}
                  className="text-base underline underline-offset-2 hover:opacity-80"
                  style={{ color: "var(--wl-accent-secondary)" }}
                >
                  Show all
                </button>
              </>
            ) : (
              <span className="text-[var(--wl-muted)]">
                Click any brand to isolate on chart
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <WhiteLabelTableToolbar
              query={brandsPager.query}
              onQueryChange={brandsPager.setQuery}
              searchPlaceholder="Filter brands..."
              pageSize={brandsPager.pageSize}
              onPageSizeChange={brandsPager.setPageSize}
              page={brandsPager.page}
              totalPages={brandsPager.totalPages}
              startIdx={brandsPager.startIdx}
              endIdx={brandsPager.endIdx}
              totalFiltered={brandsPager.totalFiltered}
              onPageChange={brandsPager.setPage}
              inline
            />
          </div>
        </div>

        {/* Flush 2-column chart + interactive brand list */}
        <div className="grid items-stretch lg:grid-cols-12">
          <div className="grid min-h-[320px] min-w-0 p-4 lg:col-span-7">
              {activeTab === "share_of_voice" ? (
                stackedData.length === 0 || visibleBrandNames.length === 0 ? (
                  <div className={cn(WL_UNAVAILABLE, "h-full")}>
                    No daily Share of Voice data for this period.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%" minHeight={300}>
                    <BarChart data={stackedData} margin={{ left: 0, right: 8, top: 6, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke={WL_BORDER} vertical={false} />
                      <XAxis dataKey="date" tick={{ fontSize: 13 }} />
                      <YAxis
                        domain={[0, 100]}
                        ticks={[0, 25, 50, 75, 100]}
                        tickFormatter={(v: number) => `${v}%`}
                        tick={{ fontSize: 13 }}
                      />
                      <Tooltip
                        formatter={(v: number, name: string) => [
                          `${formatCanadianNumber(Number(v) || 0, 1)}%`,
                          name,
                        ]}
                      />
                      {stackedBarOrder.map((name) => {
                        const dimmed = focusedBrand !== null && focusedBrand !== name;
                        return (
                          <Bar
                            key={name}
                            dataKey={name}
                            stackId="sov"
                            fill={brandColorMap[name] || WL_INK}
                            fillOpacity={dimmed ? 0.18 : 1}
                            stroke="#ffffff"
                            strokeWidth={1}
                            maxBarSize={64}
                            onClick={() =>
                              setFocusedBrand((prev) => (prev === name ? null : name))
                            }
                            style={{ cursor: "pointer" }}
                          />
                        );
                      })}
                    </BarChart>
                  </ResponsiveContainer>
                )
              ) : activeTab === "visibility" ? (
                selfVisSeries.length === 0 ? (
                  <div className={cn(WL_UNAVAILABLE, "h-full")}>
                    No visibility trend for this period.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%" minHeight={300}>
                    <LineChart data={selfVisSeries} margin={{ left: 0, right: 8, top: 6, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke={WL_BORDER} vertical={false} />
                      <XAxis dataKey="date" tick={{ fontSize: 13 }} />
                      <YAxis
                        domain={[0, 100]}
                        ticks={[0, 25, 50, 75, 100]}
                        tickFormatter={(v: number) => `${v}%`}
                        tick={{ fontSize: 13 }}
                      />
                      <Tooltip
                        formatter={(v: number) => [
                          `${formatCanadianNumber(Number(v) || 0, 1)}%`,
                          "Visibility",
                        ]}
                      />
                      <Line
                        type="monotone"
                        dataKey="value"
                        stroke={WL_GREEN}
                        strokeWidth={2.5}
                        dot={{ r: 3, fill: WL_GREEN }}
                        activeDot={{ r: 5 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                )
              ) : multiBrandLineData.length === 0 || visibleBrandNames.length === 0 ? (
                <div className={cn(WL_UNAVAILABLE, "h-full")}>
                  No daily brand trend for this period.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%" minHeight={300}>
                  <LineChart data={multiBrandLineData} margin={{ left: 0, right: 8, top: 6, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={WL_BORDER} vertical={false} />
                    <XAxis dataKey="date" tick={{ fontSize: 13 }} />
                    <YAxis
                      reversed={activeTab === "position"}
                      domain={activeTab === "position" ? [1, "auto"] : [0, 100]}
                      tickFormatter={(v: number) =>
                        activeTab === "position" ? `#${v}` : `${v}%`
                      }
                      tick={{ fontSize: 13 }}
                    />
                    <Tooltip
                      formatter={(v: number, name: string) => [
                        activeTab === "position"
                          ? `#${formatCanadianNumber(Number(v) || 0, 1)}`
                          : `${formatCanadianNumber(Number(v) || 0, 1)}%`,
                        name,
                      ]}
                    />
                    {visibleBrandNames.map((name) => {
                      const dimmed = focusedBrand !== null && focusedBrand !== name;
                      const isSelf = selfBrand?.name === name;
                      return (
                        <Line
                          key={name}
                          type="monotone"
                          dataKey={name}
                          stroke={brandColorMap[name] || WL_INK}
                          strokeWidth={isSelf ? 2.5 : 1.75}
                          strokeOpacity={dimmed ? 0.18 : 1}
                          dot={false}
                          connectNulls
                        />
                      );
                    })}
                  </LineChart>
                </ResponsiveContainer>
              )}
          </div>

          <div className="flex min-w-0 flex-col border-t border-[var(--wl-border)] p-4 lg:col-span-5 lg:border-l lg:border-t-0">
            {visibleBrands.length === 0 ? (
              <div className={cn(WL_UNAVAILABLE, "flex-1")}>No brands match this query.</div>
            ) : (
              <ul className="flex flex-1 flex-col justify-between divide-y divide-zinc-100">
                {visibleBrands.map((b) => {
                  const activeFocus = focusedBrand === b.name;
                  const dimmed = focusedBrand !== null && !activeFocus;
                  const metricDisplay =
                    activeTab === "share_of_voice"
                      ? formatPct(visibleShareByName[b.name] ?? b.shareOfVoice)
                      : activeTab === "position"
                        ? b.avgPosition != null
                          ? `#${formatCanadianNumber(b.avgPosition, 1)}`
                          : "-"
                        : formatPct(b.visibilityPct);
                  const deltaValue =
                    activeTab === "share_of_voice"
                      ? b.shareOfVoiceDelta
                      : activeTab === "position"
                        ? b.positionDelta
                        : b.visibilityDelta;

                  return (
                    <li key={b.name}>
                      <button
                        type="button"
                        onClick={() =>
                          setFocusedBrand((prev) => (prev === b.name ? null : b.name))
                        }
                        className={cn(
                          "flex w-full items-center justify-between gap-2 px-1.5 py-1.5 text-left text-base transition-opacity hover:bg-zinc-50",
                          activeFocus && "bg-zinc-50",
                          dimmed && "opacity-45",
                        )}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: brandColorMap[b.name] || WL_INK }}
                            aria-hidden
                          />
                          <span
                            className={cn(
                              "truncate text-[var(--wl-ink)]",
                              b.isSelf && "font-semibold",
                            )}
                            title={b.name}
                          >
                            {b.name}
                          </span>
                        </span>
                        <span className="flex shrink-0 items-center gap-2 tabular-nums">
                          <span className="font-semibold text-[var(--wl-ink)]">
                            {metricDisplay}
                          </span>
                          <DeltaPill
                            value={deltaValue}
                            suffix={activeTab === "position" ? "" : "%"}
                          />
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </div>

      {/* Brand Sentiment + Sentiment Over Time flush side-by-side panel */}
      <div className="space-y-2.5">
        <WhiteLabelSectionHeading title="Brand Sentiment & Sentiment Over Time" />
        <div className={cn(WL_PANEL, "grid items-stretch lg:grid-cols-12")}>
          <div className="flex flex-col justify-between gap-3 p-4 lg:col-span-5">
            <div>
              <div className="mb-1 flex items-center justify-between text-base">
                <span className="font-medium uppercase tracking-wider text-[var(--wl-muted)]">
                  Score
                </span>
                <span className="font-bold tabular-nums text-[var(--wl-ink)]">
                  {promptwatch.sentimentScore != null
                    ? formatCanadianNumber(promptwatch.sentimentScore, 0)
                    : "-"}
                </span>
              </div>
              <div className="h-2 w-full bg-zinc-100">
                <div
                  className="h-2"
                  style={{
                    width: `${Math.max(0, Math.min(100, promptwatch.sentimentScore ?? 0))}%`,
                    backgroundColor: WL_GREEN,
                  }}
                />
              </div>
            </div>

            {byType.length > 0 ? (
              <ul className="space-y-2.5">
                {byType.map((row) => (
                  <li key={row.type} className="space-y-1">
                    <div className="flex justify-between text-base">
                      <span className="text-[var(--wl-muted)]">{row.label || row.type}</span>
                      <span className="font-semibold tabular-nums text-[var(--wl-ink)]">
                        {row.score != null ? formatCanadianNumber(row.score, 0) : "-"}
                      </span>
                    </div>
                    <div className="h-1.5 w-full bg-zinc-100">
                      <div
                        className="h-1.5"
                        style={{
                          width: `${Math.max(0, Math.min(100, row.score ?? 0))}%`,
                          backgroundColor: WL_OLIVE,
                        }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>

          <div className="grid min-h-[200px] border-t border-[var(--wl-border)] p-4 lg:col-span-7 lg:border-l lg:border-t-0">
            {sentimentSeries.length === 0 ? (
              <div className={cn(WL_UNAVAILABLE, "h-full")}>
                No sentiment trend for this period.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%" minHeight={180}>
                <LineChart data={sentimentSeries} margin={{ left: 0, right: 8, top: 6, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={WL_BORDER} vertical={false} />
                  <XAxis dataKey="date" tick={{ fontSize: 13 }} />
                  <YAxis tick={{ fontSize: 13 }} domain={[0, 100]} />
                  <Tooltip
                    formatter={(v: number) => [formatCanadianNumber(v, 0), "Sentiment"]}
                  />
                  <Line
                    type="monotone"
                    dataKey="score"
                    stroke={WL_GREEN}
                    strokeWidth={2}
                    dot={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
