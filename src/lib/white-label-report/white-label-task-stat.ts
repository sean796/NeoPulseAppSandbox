import type { WhiteLabelTaskStat } from "@/lib/white-label-report/white-label-report-types";

export type TaskStatTrend = "improved" | "regressed" | "flat" | "pending" | "learning";

/** Moves smaller than this share of the baseline read as flat. */
const FLAT_SHARE_OF_BASELINE = 0.005;

/** Days after baseline before improved / regressed / flat is decided. */
const LEARNING_DAYS = 15;

function formatOneDecimal(value: number): string {
  return value.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

/** Position is shown as #rank, visibility as a percent, counts as a daily average. */
export function formatTaskStatValue(stat: WhiteLabelTaskStat, value: number): string {
  const prefix = stat.metric === "position" ? "#" : "";
  const suffix = stat.metric === "visibility" ? "%" : stat.perDay ? "/day" : "";
  return `${prefix}${formatOneDecimal(value)}${suffix}`;
}

/** Signed change from baseline to the current period, with percent of baseline. Null when the metric is not in this period. */
export function formatTaskStatDelta(stat: WhiteLabelTaskStat): string | null {
  if (!stat.current) return null;
  const delta = stat.current.value - stat.baseline.value;
  const shown = Math.round(delta * 10) / 10;
  const sign = shown > 0 ? "+" : shown < 0 ? "-" : "";
  const suffix = stat.metric === "visibility" ? " pts" : stat.perDay ? "/day" : "";
  const pct =
    stat.baseline.value !== 0
      ? ` (${sign}${Math.round((Math.abs(delta) / Math.abs(stat.baseline.value)) * 100)}%)`
      : "";
  return `${sign}${formatOneDecimal(Math.abs(shown))}${suffix}${pct}`;
}

/**
 * improved / regressed respects lowerIsBetter (position).
 * Learning covers the first LEARNING_DAYS after baseline so early noise is not a verdict.
 * Pending means the metric is not in the selected period.
 */
export function taskStatTrend(stat: WhiteLabelTaskStat): TaskStatTrend {
  if (!stat.current) return "pending";
  if (stat.daysElapsed < LEARNING_DAYS) return "learning";
  const delta = stat.current.value - stat.baseline.value;
  if (Math.abs(delta) <= Math.abs(stat.baseline.value) * FLAT_SHARE_OF_BASELINE) return "flat";
  return (delta > 0) !== stat.lowerIsBetter ? "improved" : "regressed";
}

function formatShortUtcDate(isoDay: string): string {
  const d = new Date(`${isoDay}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return isoDay;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

/** "Dec 2 to Dec 8" for an inclusive ISO day range. */
export function formatTaskStatRange(startDate: string, endDate: string): string {
  return `${formatShortUtcDate(startDate)} to ${formatShortUtcDate(endDate)}`;
}

/** Short pill label for the repo metric source. */
export function taskStatSourceLabel(source: string): string {
  switch (source) {
    case "gsc_page":
      return "GSC Page";
    case "gsc_pages":
      return "Created Pages";
    case "gsc_query":
      return "GSC Query";
    case "gsc_site":
      return "GSC Site";
    case "ga4_site":
      return "GA4 Organic";
    case "promptwatch_site":
      return "AI Visibility";
    case "ndus_leads":
      return "SEO Leads";
    default:
      return "Repo Stat";
  }
}

export type TaskPageMetricChip = { label: string; value: string };

/** Search chips for a gsc_page target. Empty when the page has no search rows in the window. */
export function taskPageMetricChips(pageMetrics: WhiteLabelTaskStat["pageMetrics"]): TaskPageMetricChip[] {
  if (!pageMetrics || !pageMetrics.inSearch) return [];
  return [
    { label: "Clicks", value: pageMetrics.clicks.toLocaleString("en-US") },
    { label: "Impressions", value: pageMetrics.impressions.toLocaleString("en-US") },
    {
      label: "Avg position",
      value: pageMetrics.avgPosition === null ? "—" : formatOneDecimal(pageMetrics.avgPosition),
    },
    { label: "CTR", value: `${formatOneDecimal(pageMetrics.ctr * 100)}%` },
  ];
}

/** Strips origin from full URLs so the path reads cleanly on the tile. */
export function shortTaskStatTarget(target: string): string {
  const trimmed = target.trim();
  if (!trimmed || trimmed === "site") return "Whole site";
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    try {
      const u = new URL(trimmed);
      return u.pathname || trimmed;
    } catch {
      return trimmed;
    }
  }
  return trimmed;
}

/**
 * Percentage widths (8..100) for the Now vs Base horizontal comparison bars.
 * For position metrics (lowerIsBetter), #1 is 100% and higher ranks taper down cleanly.
 */
export function taskStatBarWidths(
  stat: WhiteLabelTaskStat,
): { nowPct: number; basePct: number } {
  const baseVal = stat.baseline.value;
  const nowVal = stat.current?.value ?? null;

  if (stat.lowerIsBetter) {
    const rankPct = (pos: number) =>
      Math.max(10, Math.min(100, Math.round(100 - ((Math.max(1, pos) - 1) / 30) * 85)));
    return {
      nowPct: nowVal !== null ? rankPct(nowVal) : 0,
      basePct: rankPct(baseVal),
    };
  }

  if (stat.metric === "visibility") {
    const clamp = (v: number) => Math.max(6, Math.min(100, Math.round(v)));
    return {
      nowPct: nowVal !== null ? clamp(nowVal) : 0,
      basePct: clamp(baseVal),
    };
  }

  const maxVal = Math.max(baseVal, nowVal ?? 0);
  if (maxVal <= 0) {
    return { nowPct: nowVal !== null ? 8 : 0, basePct: 8 };
  }
  const pct = (v: number) => Math.max(8, Math.min(100, Math.round((v / maxVal) * 100)));
  return {
    nowPct: nowVal !== null ? pct(nowVal) : 0,
    basePct: pct(baseVal),
  };
}
