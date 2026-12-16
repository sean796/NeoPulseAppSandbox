import { useCallback, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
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
  WL_CARTESIAN_GRID_PROPS,
  WL_CHART_TOOLTIP_PROPS,
  WL_GREEN,
  WL_KPI_LABEL,
  WL_PANEL,
  WL_PANEL_PAD_ROOMY,
  WL_UNAVAILABLE,
} from "@/components/white-label-report/white-label-report-theme";
import {
  WhiteLabelSectionHeading,
  WhiteLabelTableToolbar,
} from "@/components/white-label-report/WhiteLabelPaginatedTableBar";
import { useWhiteLabelPaginatedList } from "@/components/white-label-report/white-label-paginated-list";
import type { WidgetStyleOverrides } from "@/lib/design-surface/design-surface-widgets";
import { cn } from "@/lib/utils";

/** Factory defaults for ai.visibility_panel KPI tabs (today's fixed look). */
const AI_TAB_HEIGHT_DEFAULT = 84;
const AI_TAB_PADDING_X_DEFAULT = 14;

type MetricTab = "visibility" | "visibility_over_time" | "share_of_voice" | "position";
type BrandScope = "all" | "competitors";

/**
 * Maximally spaced hues for dark charts. One color per hue family so brands never look the same.
 * No black, no grey, no near-duplicates (two pinks / two oranges / two cyans).
 */
const COMPETITOR_PALETTE = [
  "#FF6B00", // orange
  "#7C3AED", // violet
  "#FACC15", // yellow
  "#06B6D4", // cyan
  "#EF4444", // red
  "#3B82F6", // blue
  "#EC4899", // magenta
  "#D946EF", // fuchsia
  "#F59E0B", // amber
  "#14B8A6", // teal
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

function parseHexRgb(hex: string): { r: number; g: number; b: number } | null {
  const raw = hex.trim().replace(/^#/, "");
  if (!/^[0-9a-f]{3}$|^[0-9a-f]{6}$|^[0-9a-f]{8}$/i.test(raw)) return null;
  const body = raw.length === 3 ? raw.split("").map((c) => c + c).join("") : raw.slice(0, 6);
  const r = Number.parseInt(body.slice(0, 2), 16);
  const g = Number.parseInt(body.slice(2, 4), 16);
  const b = Number.parseInt(body.slice(4, 6), 16);
  if (![r, g, b].every((n) => Number.isFinite(n))) return null;
  return { r, g, b };
}

/** Relative luminance (sRGB). */
function hexRelativeLuminance(hex: string): number | null {
  const rgb = parseHexRgb(hex);
  if (!rgb) return null;
  const channel = (n: number) => {
    const c = n / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(rgb.r) + 0.7152 * channel(rgb.g) + 0.0722 * channel(rgb.b);
}

function hexToHsl(hex: string): { h: number; s: number; l: number } | null {
  const rgb = parseHexRgb(hex);
  if (!rgb) return null;
  const r = rgb.r / 255;
  const g = rgb.g / 255;
  const b = rgb.b / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  const light = (max + min) / 2;
  let hue = 0;
  let sat = 0;
  if (delta !== 0) {
    sat = light > 0.5 ? delta / (2 - max - min) : delta / (max + min);
    if (max === r) hue = ((g - b) / delta + (g < b ? 6 : 0)) / 6;
    else if (max === g) hue = ((b - r) / delta + 2) / 6;
    else hue = ((r - g) / delta + 4) / 6;
  }
  return { h: hue * 360, s: sat, l: light };
}

/** Reject black/near-black and grey/desaturated series for dark chart tracking. */
function isChartSeriesColorUnusable(hex: string): boolean {
  const lum = hexRelativeLuminance(hex);
  const hsl = hexToHsl(hex);
  if (lum == null || hsl == null) return true;
  if (lum < 0.22) return true;
  if (hsl.s < 0.4) return true;
  return false;
}

function hueDistanceDeg(a: number, b: number): number {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

/** True when candidate sits too close in hue to an already-used series color. */
function isHueTooClose(candidate: string, usedHexes: Iterable<string>, minDeg = 28): boolean {
  const cand = hexToHsl(candidate);
  if (!cand) return true;
  for (const used of usedHexes) {
    const other = hexToHsl(used);
    if (!other) continue;
    if (hueDistanceDeg(cand.h, other.h) < minDeg) return true;
  }
  return false;
}

/** Plain signed delta next to KPI values. No badge fill (light mint looked wrong on dark studio). */
function DeltaText({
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
      className="tabular-nums text-base font-medium"
      style={{ color: positive ? "var(--wl-positive)" : "var(--wl-negative)" }}
    >
      {positive ? "+" : "−"}
      {formatCanadianNumber(Math.abs(value), 1)}
      {suffix}
    </span>
  );
}

function normalizeHex(hex: string): string {
  const rgb = parseHexRgb(hex);
  if (!rgb) return hex.trim().toLowerCase();
  return `#${[rgb.r, rgb.g, rgb.b].map((n) => n.toString(16).padStart(2, "0")).join("")}`;
}

function colorForBrand(
  brand: WhiteLabelBrandRow,
  index: number,
  used: Set<string>,
  forceSelf: boolean,
): string {
  if (forceSelf || brand.isSelf) {
    used.add(normalizeHex(WL_GREEN));
    return "var(--wl-accent)";
  }
  // Palette only: API brand colors often collide (two pinks / two oranges) and look identical.
  for (let i = 0; i < COMPETITOR_PALETTE.length; i++) {
    const candidate = COMPETITOR_PALETTE[(index + i) % COMPETITOR_PALETTE.length];
    const key = normalizeHex(candidate);
    if (
      !isChartSeriesColorUnusable(candidate) &&
      !used.has(key) &&
      !isHueTooClose(candidate, used)
    ) {
      used.add(key);
      return candidate;
    }
  }
  for (const candidate of COMPETITOR_PALETTE) {
    const key = normalizeHex(candidate);
    if (!used.has(key) && !isHueTooClose(candidate, used, 18)) {
      used.add(key);
      return candidate;
    }
  }
  for (const candidate of COMPETITOR_PALETTE) {
    const key = normalizeHex(candidate);
    if (!used.has(key)) {
      used.add(key);
      return candidate;
    }
  }
  return COMPETITOR_PALETTE[index % COMPETITOR_PALETTE.length];
}

export function WhiteLabelAiVisibilitySection({
  promptwatch,
  style,
}: {
  promptwatch: WhiteLabelPromptwatchPayload;
  /** MCP widget style from ai.visibility_panel. Unset keys keep factory look. */
  style?: WidgetStyleOverrides;
}) {
  const [activeTab, setActiveTab] = useState<MetricTab>("share_of_voice");
  // Match PromptWatch default: My brands = SELF + DIRECT_COMPETITOR (not every detected brand).
  const [scope, setScope] = useState<BrandScope>("competitors");
  const [focusedBrand, setFocusedBrand] = useState<string | null>(null);

  const tabHeightPx =
    typeof style?.tileHeight === "number" && style.tileHeight > 0
      ? style.tileHeight
      : AI_TAB_HEIGHT_DEFAULT;
  const tabPaddingXPx =
    typeof style?.tabPaddingX === "number" && style.tabPaddingX >= 0
      ? style.tabPaddingX
      : AI_TAB_PADDING_X_DEFAULT;
  const tabInactiveFill = style?.tabInactiveFill === "card" ? "card" : "canvas";
  const cardsLayout = style?.tabLayout === "cards";
  const inactiveTabBg =
    tabInactiveFill === "card" ? "bg-[var(--wl-card-bg)]" : "bg-[var(--wl-canvas)] hover:bg-[var(--wl-card-bg)]";

  const allBrands = useMemo(() => promptwatch.topBrands ?? [], [promptwatch.topBrands]);
  const scopedBrands = useMemo(() => {
    // My brands = SELF + DIRECT_COMPETITOR only (PromptWatch default). Never keep unlabeled extras.
    const filtered =
      scope === "all"
        ? allBrands.filter((b) => b.relation !== "OTHER" && b.relation !== "IGNORED")
        : allBrands.filter((b) => b.isSelf || b.relation === "DIRECT_COMPETITOR" || b.relation === "SELF");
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

  const selfBrand = useMemo(
    () => scopedBrands.find((b) => b.isSelf) ?? scopedBrands[0] ?? null,
    [scopedBrands],
  );

  const brandColorMap = useMemo(() => {
    const map: Record<string, string> = {};
    const used = new Set<string>();
    scopedBrands.forEach((b, idx) => {
      map[b.name] = colorForBrand(b, idx, used, selfBrand?.name === b.name);
    });
    return map;
  }, [scopedBrands, selfBrand?.name]);

  const scopedMentionsTotal = useMemo(
    () => visibleBrands.reduce((acc, b) => acc + (b.mentions ?? 0), 0),
    [visibleBrands],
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

  const brandSeries = useMemo(() => promptwatch.brandSeries ?? [], [promptwatch.brandSeries]);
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

      <div
        className={cn(
          cardsLayout ? "flex flex-col gap-[var(--wl-card-gap,0.75rem)]" : cn(WL_PANEL, "overflow-hidden"),
        )}
      >
        {/* Clickable KPI tab strip. cards splits each tab and the mentions box. */}
        <div
          className={cn(
            cardsLayout
              ? "grid grid-cols-2 gap-[var(--wl-card-gap,0.75rem)] lg:grid-cols-12"
              : "grid grid-cols-2 border-b border-[var(--wl-border)] lg:grid-cols-12",
          )}
        >
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                aria-pressed={active}
                className={cn(
                  "flex flex-col justify-center gap-0 overflow-hidden text-left lg:col-span-2",
                  cardsLayout
                    ? "rounded-[var(--wl-radius)] border-[length:var(--wl-border-width,1px)] border-[var(--wl-border)] bg-[var(--wl-card-bg)]"
                    : "border-b border-r border-[var(--wl-border)] border-t-2 lg:border-b-0",
                  !cardsLayout && (active ? "bg-[var(--wl-card-bg)]" : inactiveTabBg),
                  active && "wl-ai-kpi-accent",
                  cardsLayout && active && "border-t-[length:var(--wl-kpi-accent-width,2px)]",
                )}
                style={{
                  height: `${tabHeightPx}px`,
                  paddingLeft: `${tabPaddingXPx}px`,
                  paddingRight: `${tabPaddingXPx}px`,
                  borderTopColor: active ? "var(--wl-accent)" : cardsLayout ? undefined : "transparent",
                  ["--wl-kpi-stub-inset" as string]: `${tabPaddingXPx}px`,
                }}
              >
                <span className="h-8 truncate text-2xl font-bold tabular-nums leading-8 text-[var(--wl-ink)]">
                  {tab.value}
                </span>
                <span className="flex h-6 items-center text-base font-medium tabular-nums">
                  <DeltaText value={tab.delta} suffix={tab.deltaSuffix ?? "%"} />
                </span>
                <span className="h-6 truncate text-base font-medium leading-6 text-[var(--wl-ink)]">
                  {tab.label}
                </span>
              </button>
            );
          })}

          <div
            className={cn(
              "col-span-2 flex flex-wrap items-center justify-between gap-2 bg-[var(--wl-card-bg)] lg:col-span-4",
              cardsLayout
                ? "rounded-[var(--wl-radius)] border-[length:var(--wl-border-width,1px)] border-[var(--wl-border)] p-[var(--wl-card-padding,0.875rem)]"
                : "px-4 py-2.5",
            )}
            style={cardsLayout ? { minHeight: `${tabHeightPx}px` } : undefined}
          >
            <div className="min-w-0">
              <p className="h-8 truncate text-2xl font-bold tabular-nums leading-8 text-[var(--wl-ink)]">
                {formatCanadianNumber(
                  scopedMentionsTotal || promptwatch.totalMentions || 0,
                  0,
                )}{" "}
                <span className="text-base font-normal text-[var(--wl-ink)]">mentions</span>
              </p>
              <p className="h-6 truncate text-base font-medium leading-6 text-[var(--wl-ink)]">
                {activeMetricHeading}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setScope((prev) => (prev === "all" ? "competitors" : "all"));
                setFocusedBrand(null);
              }}
              className="h-8 shrink-0 rounded-[var(--wl-radius)] border border-[var(--wl-border)] bg-[var(--wl-card-bg)] px-3 text-base font-medium text-[var(--wl-ink)] hover:bg-[var(--wl-card-hover)]"
            >
              {scope === "competitors" ? "My brands" : "All brands"}
            </button>
          </div>
        </div>

        <div className={cardsLayout ? cn(WL_PANEL, "overflow-hidden") : "contents"}>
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
          <div className={cn("grid min-h-[320px] min-w-0 bg-[var(--wl-card-bg)] lg:col-span-7", WL_PANEL_PAD_ROOMY)}>
              {activeTab === "share_of_voice" ? (
                stackedData.length === 0 || visibleBrandNames.length === 0 ? (
                  <div className={cn(WL_UNAVAILABLE, "h-full")}>
                    No daily Share of Voice data for this period.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%" minHeight={300}>
                    <BarChart data={stackedData} margin={{ left: 0, right: 8, top: 6, bottom: 0 }}>
                      <CartesianGrid {...WL_CARTESIAN_GRID_PROPS} />
                      <XAxis dataKey="date" tick={{ fontSize: 13, fill: "var(--wl-muted)" }} axisLine={false} tickLine={false} />
                      <YAxis
                        domain={[0, 100]}
                        ticks={[0, 25, 50, 75, 100]}
                        tickFormatter={(v: number) => `${v}%`}
                        tick={{ fontSize: 13, fill: "var(--wl-muted)" }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        {...WL_CHART_TOOLTIP_PROPS}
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
                            fill={brandColorMap[name] || COMPETITOR_PALETTE[0]}
                            fillOpacity={dimmed ? 0.18 : 1}
                            stroke="var(--wl-canvas)"
                            strokeWidth={0.5}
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
                    <LineChart data={selfVisSeries} margin={{ left: 0, right: 8, top: 18, bottom: 0 }}>
                      <CartesianGrid {...WL_CARTESIAN_GRID_PROPS} />
                      <XAxis dataKey="date" tick={{ fontSize: 13, fill: "var(--wl-muted)" }} axisLine={false} tickLine={false} />
                      <YAxis
                        domain={[0, 100]}
                        ticks={[0, 25, 50, 75, 100]}
                        tickFormatter={(v: number) => `${v}%`}
                        tick={{ fontSize: 13, fill: "var(--wl-muted)" }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        {...WL_CHART_TOOLTIP_PROPS}
                        formatter={(v: number) => [
                          `${formatCanadianNumber(Number(v) || 0, 1)}%`,
                          "Visibility",
                        ]}
                      />
                      <Line
                        type="monotone"
                        dataKey="value"
                        stroke="var(--wl-accent)"
                        strokeWidth={2.5}
                        dot={{ r: 4, fill: "var(--wl-accent)", stroke: "var(--wl-card-bg)", strokeWidth: 2 }}
                        activeDot={{ r: 6 }}
                      >
                        <LabelList
                          dataKey="value"
                          position="top"
                          offset={8}
                          fill="var(--wl-ink)"
                          fontSize={12}
                          formatter={(v: number) => formatCanadianNumber(Number(v) || 0, 1)}
                        />
                      </Line>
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
                    <CartesianGrid {...WL_CARTESIAN_GRID_PROPS} />
                    <XAxis dataKey="date" tick={{ fontSize: 13, fill: "var(--wl-muted)" }} axisLine={false} tickLine={false} />
                    <YAxis
                      reversed={activeTab === "position"}
                      domain={activeTab === "position" ? [1, "auto"] : [0, 100]}
                      tickFormatter={(v: number) =>
                        activeTab === "position" ? `#${v}` : `${v}%`
                      }
                      tick={{ fontSize: 13, fill: "var(--wl-muted)" }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      {...WL_CHART_TOOLTIP_PROPS}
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
                          stroke={brandColorMap[name] || COMPETITOR_PALETTE[0]}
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

          <div className={cn("flex min-w-0 flex-col border-t border-[var(--wl-border)] lg:col-span-5 lg:border-l lg:border-t-0", WL_PANEL_PAD_ROOMY)}>
            {visibleBrands.length === 0 ? (
              <div className={cn(WL_UNAVAILABLE, "flex-1")}>No brands match this query.</div>
            ) : (
              <ul className="flex flex-1 flex-col justify-between">
                {visibleBrands.map((b, brandIndex) => {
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
                    <li
                      key={b.name}
                      className={cn(brandIndex > 0 && "border-t border-[var(--wl-grid)]")}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setFocusedBrand((prev) => (prev === b.name ? null : b.name))
                        }
                        className={cn(
                          "flex w-full items-center justify-between gap-2 px-1.5 py-1.5 text-left text-base transition-opacity hover:bg-[var(--wl-card-hover)]",
                          activeFocus && "bg-[var(--wl-card-hover)]",
                          dimmed && "opacity-45",
                        )}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <span
                            className="h-3.5 w-3.5 shrink-0 rounded-none"
                            style={{ backgroundColor: brandColorMap[b.name] || COMPETITOR_PALETTE[0] }}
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
                        <span className="grid shrink-0 grid-cols-[minmax(3.25rem,auto)_minmax(4rem,auto)] items-center gap-x-2 tabular-nums">
                          <span className="text-right font-semibold text-[var(--wl-ink)]">
                            {metricDisplay}
                          </span>
                          <span className="text-right">
                            <DeltaText
                              value={deltaValue}
                              suffix={activeTab === "position" ? "" : "%"}
                            />
                          </span>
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
      </div>

      {/* Brand Sentiment + Sentiment Over Time flush side-by-side panel */}
      <div className="space-y-2.5">
        <WhiteLabelSectionHeading title="Brand Sentiment & Sentiment Over Time" />
        <div className={cn(WL_PANEL, "grid items-stretch lg:grid-cols-12")}>
          <div className={cn("flex flex-col justify-between gap-3 lg:col-span-5", WL_PANEL_PAD_ROOMY)}>
            <div>
              <div className="mb-1 grid grid-cols-[1fr_2.75rem] items-center gap-3 text-base">
                <span className={WL_KPI_LABEL}>
                  Score
                </span>
                <span className="text-right font-bold tabular-nums text-[var(--wl-ink)]">
                  {promptwatch.sentimentScore != null
                    ? formatCanadianNumber(promptwatch.sentimentScore, 0)
                    : "-"}
                </span>
              </div>
              <div className="h-2 w-full bg-[var(--wl-border)]">
                <div
                  className="h-2"
                  style={{
                    width: `${Math.max(0, Math.min(100, promptwatch.sentimentScore ?? 0))}%`,
                    backgroundColor: "var(--wl-accent)",
                  }}
                />
              </div>
            </div>

            {byType.length > 0 ? (
              <ul className="mt-1">
                {byType.map((row, index) => (
                  <li
                    key={row.type}
                    className={cn(
                      "space-y-1.5 py-2.5",
                      index > 0 && "border-t border-[var(--wl-grid)]",
                    )}
                  >
                    <div className="grid grid-cols-[1fr_2.75rem] items-center gap-3 text-base">
                      <span className="font-medium text-[var(--wl-ink)]">{row.label || row.type}</span>
                      <span className="text-right font-semibold tabular-nums text-[var(--wl-ink)]">
                        {row.score != null ? formatCanadianNumber(row.score, 0) : "-"}
                      </span>
                    </div>
                    <div className="h-1.5 w-full bg-[var(--wl-grid)]">
                      <div
                        className="h-1.5"
                        style={{
                          width: `${Math.max(0, Math.min(100, row.score ?? 0))}%`,
                          backgroundColor: "var(--wl-accent-secondary)",
                        }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>

          <div className={cn("grid min-h-[200px] border-t border-[var(--wl-border)] bg-[var(--wl-card-bg)] lg:col-span-7 lg:border-l lg:border-t-0", WL_PANEL_PAD_ROOMY)}>
            {sentimentSeries.length === 0 ? (
              <div className={cn(WL_UNAVAILABLE, "h-full")}>
                No sentiment trend for this period.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%" minHeight={180}>
                <LineChart data={sentimentSeries} margin={{ left: 0, right: 8, top: 18, bottom: 0 }}>
                  <CartesianGrid {...WL_CARTESIAN_GRID_PROPS} />
                  <XAxis dataKey="date" tick={{ fontSize: 13, fill: "var(--wl-muted)" }} axisLine={false} tickLine={false} />
                  <YAxis
                    tick={{ fontSize: 13, fill: "var(--wl-muted)" }}
                    axisLine={false}
                    tickLine={false}
                    domain={[0, 100]}
                    ticks={[0, 25, 50, 75, 100]}
                  />
                  <Tooltip
                    {...WL_CHART_TOOLTIP_PROPS}
                    formatter={(v: number) => [formatCanadianNumber(v, 0), "Sentiment"]}
                  />
                  <Line
                    type="monotone"
                    dataKey="score"
                    stroke="var(--wl-accent)"
                    strokeWidth={2.5}
                    dot={{ r: 4, fill: "var(--wl-accent)", stroke: "var(--wl-card-bg)", strokeWidth: 2 }}
                    activeDot={{ r: 6 }}
                  >
                    <LabelList
                      dataKey="score"
                      position="top"
                      offset={8}
                      fill="var(--wl-ink)"
                      fontSize={12}
                      formatter={(v: number) => formatCanadianNumber(Number(v) || 0, 0)}
                    />
                  </Line>
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
