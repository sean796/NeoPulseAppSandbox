import type {
  WhiteLabelGa4DailyPoint,
  WhiteLabelGscTimeseriesPoint,
  WhiteLabelPeriod,
} from "@/lib/white-label-report/white-label-report-types";

const MONTHS_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

const ISO_YMD = /^\d{4}-\d{2}-\d{2}$/;

export type WhiteLabelMonthCoverage = {
  /** YYYY-MM */
  key: string;
  year: number;
  monthIndex: number;
  label: string;
  monthStart: string;
  monthEnd: string;
  coveredStart: string;
  coveredEnd: string;
  coveredDays: number;
  totalDays: number;
  isPartial: boolean;
  completionPct: number;
};

export type WhiteLabelGa4MonthRow = WhiteLabelMonthCoverage & {
  sessions: number;
  engagedSessions: number;
  engagementRate: number;
  averageSessionDurationSec: number;
};

export type WhiteLabelGscMonthRow = WhiteLabelMonthCoverage & {
  clicks: number;
  impressions: number;
  ctr: number;
  avgPosition: number;
};

function parseYmd(ymd: string): { y: number; m: number; d: number } | null {
  if (!ISO_YMD.test(ymd)) return null;
  const y = Number(ymd.slice(0, 4));
  const m = Number(ymd.slice(5, 7));
  const d = Number(ymd.slice(8, 10));
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return null;
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  return { y, m, d };
}

function ymdFromParts(y: number, m: number, d: number): string {
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** Inclusive day count between two ISO dates (UTC calendar). */
export function inclusiveDaySpan(startYmd: string, endYmd: string): number {
  const a = parseYmd(startYmd);
  const b = parseYmd(endYmd);
  if (!a || !b) return 0;
  const startMs = Date.UTC(a.y, a.m - 1, a.d);
  const endMs = Date.UTC(b.y, b.m - 1, b.d);
  if (endMs < startMs) return 0;
  return Math.floor((endMs - startMs) / 86_400_000) + 1;
}

/** Days in calendar month (1-based month), UTC / leap-year aware. */
export function daysInUtcMonth(year: number, month1Based: number): number {
  return new Date(Date.UTC(year, month1Based, 0)).getUTCDate();
}

/**
 * Calendar months overlapped by [startDate, endDate], oldest first.
 * Completion uses calendar coverage (not row count) so zero-traffic days stay complete.
 */
export function listCoveredMonths(period: WhiteLabelPeriod): WhiteLabelMonthCoverage[] {
  const start = parseYmd(period.startDate);
  const end = parseYmd(period.endDate);
  if (!start || !end) return [];
  if (
    Date.UTC(end.y, end.m - 1, end.d) < Date.UTC(start.y, start.m - 1, start.d)
  ) {
    return [];
  }

  const out: WhiteLabelMonthCoverage[] = [];
  let y = start.y;
  let m = start.m;
  while (y < end.y || (y === end.y && m <= end.m)) {
    const totalDays = daysInUtcMonth(y, m);
    const monthStart = ymdFromParts(y, m, 1);
    const monthEnd = ymdFromParts(y, m, totalDays);
    const coveredStart = period.startDate > monthStart ? period.startDate : monthStart;
    const coveredEnd = period.endDate < monthEnd ? period.endDate : monthEnd;
    const coveredDays = inclusiveDaySpan(coveredStart, coveredEnd);
    const isPartial = coveredDays < totalDays;
    const completionPct =
      totalDays > 0 ? Math.round((coveredDays / totalDays) * 100) : 0;
    out.push({
      key: `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}`,
      year: y,
      monthIndex: m - 1,
      label: `${MONTHS_SHORT[m - 1]} ${y}`,
      monthStart,
      monthEnd,
      coveredStart,
      coveredEnd,
      coveredDays,
      totalDays,
      isPartial,
      completionPct,
    });
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}

export function periodSpansMultipleMonths(period: WhiteLabelPeriod): boolean {
  return listCoveredMonths(period).length > 1;
}

function monthKeyFromDate(ymd: string): string | null {
  const p = parseYmd(ymd);
  if (!p) return null;
  return `${String(p.y).padStart(4, "0")}-${String(p.m).padStart(2, "0")}`;
}

export function buildGa4MonthlyRows(
  period: WhiteLabelPeriod,
  daily: readonly WhiteLabelGa4DailyPoint[] | undefined,
): WhiteLabelGa4MonthRow[] {
  const months = listCoveredMonths(period);
  if (months.length <= 1) return [];

  const byMonth = new Map<
    string,
    { sessions: number; engaged: number; rateW: number; durW: number }
  >();
  for (const m of months) {
    byMonth.set(m.key, { sessions: 0, engaged: 0, rateW: 0, durW: 0 });
  }
  for (const point of daily ?? []) {
    const key = monthKeyFromDate(point.date);
    if (!key || !byMonth.has(key)) continue;
    const acc = byMonth.get(key)!;
    const s = Number(point.sessions) || 0;
    acc.sessions += s;
    acc.engaged += Number(point.engagedSessions) || 0;
    acc.rateW += (Number(point.engagementRate) || 0) * s;
    acc.durW += (Number(point.averageSessionDurationSec) || 0) * s;
  }

  return months.map((m) => {
    const acc = byMonth.get(m.key)!;
    const den = Math.max(0, acc.sessions);
    return {
      ...m,
      sessions: acc.sessions,
      engagedSessions: acc.engaged,
      engagementRate: den > 0 ? acc.rateW / den : 0,
      averageSessionDurationSec: den > 0 ? acc.durW / den : 0,
    };
  });
}

export function buildGscMonthlyRows(
  period: WhiteLabelPeriod,
  timeseries: readonly WhiteLabelGscTimeseriesPoint[] | undefined,
): WhiteLabelGscMonthRow[] {
  const months = listCoveredMonths(period);
  if (months.length <= 1) return [];

  const byMonth = new Map<
    string,
    { clicks: number; impressions: number; posW: number }
  >();
  for (const m of months) {
    byMonth.set(m.key, { clicks: 0, impressions: 0, posW: 0 });
  }
  for (const point of timeseries ?? []) {
    const key = monthKeyFromDate(point.date);
    if (!key || !byMonth.has(key)) continue;
    const acc = byMonth.get(key)!;
    const clicks = Number(point.clicks) || 0;
    const impressions = Number(point.impressions) || 0;
    acc.clicks += clicks;
    acc.impressions += impressions;
    acc.posW += (Number(point.avgPosition) || 0) * impressions;
  }

  return months.map((m) => {
    const acc = byMonth.get(m.key)!;
    const impr = Math.max(0, acc.impressions);
    return {
      ...m,
      clicks: acc.clicks,
      impressions: acc.impressions,
      ctr: impr > 0 ? acc.clicks / impr : 0,
      avgPosition: impr > 0 ? acc.posW / impr : 0,
    };
  });
}

export function sumGa4MonthlyRows(
  rows: readonly WhiteLabelGa4MonthRow[],
): Pick<
  WhiteLabelGa4MonthRow,
  "sessions" | "engagedSessions" | "engagementRate" | "averageSessionDurationSec"
> {
  let sessions = 0;
  let engaged = 0;
  let rateW = 0;
  let durW = 0;
  for (const row of rows) {
    sessions += row.sessions;
    engaged += row.engagedSessions;
    rateW += row.engagementRate * row.sessions;
    durW += row.averageSessionDurationSec * row.sessions;
  }
  const den = Math.max(0, sessions);
  return {
    sessions,
    engagedSessions: engaged,
    engagementRate: den > 0 ? rateW / den : 0,
    averageSessionDurationSec: den > 0 ? durW / den : 0,
  };
}

export function sumGscMonthlyRows(
  rows: readonly WhiteLabelGscMonthRow[],
): Pick<WhiteLabelGscMonthRow, "clicks" | "impressions" | "ctr" | "avgPosition"> {
  let clicks = 0;
  let impressions = 0;
  let posW = 0;
  for (const row of rows) {
    clicks += row.clicks;
    impressions += row.impressions;
    posW += row.avgPosition * row.impressions;
  }
  const impr = Math.max(0, impressions);
  return {
    clicks,
    impressions,
    ctr: impr > 0 ? clicks / impr : 0,
    avgPosition: impr > 0 ? posW / impr : 0,
  };
}

export function formatDurationMmSs(seconds: number): string {
  const sec = Math.max(0, Math.round(seconds));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}
