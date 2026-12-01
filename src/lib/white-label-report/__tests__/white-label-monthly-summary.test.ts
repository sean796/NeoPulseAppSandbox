import { describe, expect, it } from "vitest";
import type {
  WhiteLabelGa4DailyPoint,
  WhiteLabelGscTimeseriesPoint,
} from "@/lib/white-label-report/white-label-report-types";
import {
  buildGa4MonthlyRows,
  buildGscMonthlyRows,
  daysInUtcMonth,
  formatDurationMmSs,
  inclusiveDaySpan,
  listCoveredMonths,
  periodSpansMultipleMonths,
  sumGa4MonthlyRows,
  sumGscMonthlyRows,
} from "@/lib/white-label-report/white-label-monthly-summary";

describe("white-label-monthly-summary", () => {
  it("returns a single month for a same-calendar-month period and skips rollups", () => {
    const period = { startDate: "2026-11-01", endDate: "2026-11-29" };
    const months = listCoveredMonths(period);
    expect(months).toHaveLength(1);
    expect(months[0].key).toBe("2026-11");
    expect(months[0].isPartial).toBe(true);
    expect(months[0].coveredDays).toBe(29);
    expect(months[0].totalDays).toBe(30);
    expect(periodSpansMultipleMonths(period)).toBe(false);
    expect(buildGa4MonthlyRows(period, [])).toEqual([]);
    expect(buildGscMonthlyRows(period, [])).toEqual([]);
  });

  it("lists every calendar month for Last-90-style ranges with partial edges", () => {
    // 90 days ending 2026-11-29 starts 2026-09-01
    const period = { startDate: "2026-09-01", endDate: "2026-11-29" };
    const months = listCoveredMonths(period);
    expect(months.map((m) => m.key)).toEqual(["2026-09", "2026-10", "2026-11"]);
    expect(months[0].isPartial).toBe(false);
    expect(months[0].coveredDays).toBe(30);
    expect(months[1].isPartial).toBe(false);
    expect(months[1].coveredDays).toBe(31);
    expect(months[2].isPartial).toBe(true);
    expect(months[2].coveredDays).toBe(29);
    expect(months[2].completionPct).toBe(97);
    expect(periodSpansMultipleMonths(period)).toBe(true);
  });

  it("handles leap-year February with UTC calendar math", () => {
    expect(daysInUtcMonth(2024, 2)).toBe(29);
    expect(daysInUtcMonth(2025, 2)).toBe(28);
    const leap = listCoveredMonths({
      startDate: "2024-02-10",
      endDate: "2024-03-05",
    });
    expect(leap).toHaveLength(2);
    expect(leap[0].key).toBe("2024-02");
    expect(leap[0].totalDays).toBe(29);
    expect(leap[0].coveredDays).toBe(20);
    expect(leap[0].isPartial).toBe(true);
    expect(leap[1].key).toBe("2024-03");
    expect(leap[1].coveredDays).toBe(5);
    expect(inclusiveDaySpan("2024-02-01", "2024-02-29")).toBe(29);
  });

  it("returns empty list for invalid or inverted periods", () => {
    expect(listCoveredMonths({ startDate: "nope", endDate: "2026-11-01" })).toEqual([]);
    expect(
      listCoveredMonths({ startDate: "2026-11-30", endDate: "2026-11-01" }),
    ).toEqual([]);
  });

  it("builds GA4 month rows with session-weighted rates and zero-traffic months", () => {
    const period = { startDate: "2026-10-01", endDate: "2026-11-15" };
    const daily: WhiteLabelGa4DailyPoint[] = [
      {
        date: "2026-10-01",
        sessions: 10,
        engagedSessions: 4,
        engagementRate: 0.4,
        averageSessionDurationSec: 100,
      },
      {
        date: "2026-10-02",
        sessions: 30,
        engagedSessions: 12,
        engagementRate: 0.5,
        averageSessionDurationSec: 200,
      },
      // November has no rows → still appears with zeros
    ];
    const rows = buildGa4MonthlyRows(period, daily);
    expect(rows).toHaveLength(2);
    expect(rows[0].key).toBe("2026-10");
    expect(rows[0].sessions).toBe(40);
    expect(rows[0].engagedSessions).toBe(16);
    // (0.4*10 + 0.5*30) / 40 = 0.475
    expect(rows[0].engagementRate).toBeCloseTo(0.475, 6);
    // (100*10 + 200*30) / 40 = 175
    expect(rows[0].averageSessionDurationSec).toBeCloseTo(175, 6);
    expect(rows[0].isPartial).toBe(false);

    expect(rows[1].key).toBe("2026-11");
    expect(rows[1].sessions).toBe(0);
    expect(rows[1].engagedSessions).toBe(0);
    expect(rows[1].engagementRate).toBe(0);
    expect(rows[1].averageSessionDurationSec).toBe(0);
    expect(rows[1].isPartial).toBe(true);
    expect(rows[1].coveredDays).toBe(15);

    const total = sumGa4MonthlyRows(rows);
    expect(total.sessions).toBe(40);
    expect(total.engagedSessions).toBe(16);
    expect(total.engagementRate).toBeCloseTo(0.475, 6);
    expect(total.averageSessionDurationSec).toBeCloseTo(175, 6);
  });

  it("builds GSC month rows with impression-weighted position and CTR", () => {
    const period = { startDate: "2026-10-15", endDate: "2026-11-30" };
    const timeseries: WhiteLabelGscTimeseriesPoint[] = [
      { date: "2026-10-20", clicks: 10, impressions: 100, avgPosition: 8 },
      { date: "2026-10-21", clicks: 20, impressions: 300, avgPosition: 4 },
      { date: "2026-11-01", clicks: 5, impressions: 50, avgPosition: 10 },
    ];
    const rows = buildGscMonthlyRows(period, timeseries);
    expect(rows).toHaveLength(2);
    expect(rows[0].key).toBe("2026-10");
    expect(rows[0].clicks).toBe(30);
    expect(rows[0].impressions).toBe(400);
    expect(rows[0].ctr).toBeCloseTo(30 / 400, 8);
    // (8*100 + 4*300) / 400 = 5
    expect(rows[0].avgPosition).toBeCloseTo(5, 6);
    expect(rows[0].isPartial).toBe(true);
    expect(rows[0].coveredDays).toBe(17);

    expect(rows[1].key).toBe("2026-11");
    expect(rows[1].clicks).toBe(5);
    expect(rows[1].impressions).toBe(50);
    expect(rows[1].ctr).toBeCloseTo(0.1, 8);
    expect(rows[1].avgPosition).toBeCloseTo(10, 6);
    expect(rows[1].isPartial).toBe(false);

    const total = sumGscMonthlyRows(rows);
    expect(total.clicks).toBe(35);
    expect(total.impressions).toBe(450);
    expect(total.ctr).toBeCloseTo(35 / 450, 8);
    // (5*400 + 10*50) / 450 = 2500/450
    expect(total.avgPosition).toBeCloseTo(2500 / 450, 6);
  });

  it("formats duration as m:ss", () => {
    expect(formatDurationMmSs(0)).toBe("0:00");
    expect(formatDurationMmSs(133)).toBe("2:13");
    expect(formatDurationMmSs(59.4)).toBe("0:59");
  });
});
