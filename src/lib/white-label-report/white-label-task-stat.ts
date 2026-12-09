import type { WhiteLabelTaskStat } from "@/lib/white-label-report/white-label-report-types";

export type TaskStatTrend = "improved" | "regressed" | "flat" | "pending";

/** Moves smaller than this share of the baseline read as flat. */
const FLAT_SHARE_OF_BASELINE = 0.005;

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

/** improved / regressed respects lowerIsBetter (position). Pending means the metric is not in the selected period. */
export function taskStatTrend(stat: WhiteLabelTaskStat): TaskStatTrend {
  if (!stat.current) return "pending";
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
