import { describe, expect, it } from "vitest";
import type { WhiteLabelTaskStat } from "@/lib/white-label-report/white-label-report-types";
import {
  formatTaskStatDelta,
  formatTaskStatRange,
  formatTaskStatValue,
  taskPageMetricChips,
  taskStatTrend,
} from "@/lib/white-label-report/white-label-task-stat";

function makeStat(overrides: Partial<WhiteLabelTaskStat> = {}): WhiteLabelTaskStat {
  return {
    source: "gsc_page",
    target: "/hunter-douglas/shades/sheer-shades/silhouette/",
    metric: "clicks",
    label: "Clicks/day · /hunter-douglas/shades/sheer-shades/silhouette/",
    goalText: "Grow clicks to the Silhouette page",
    perDay: true,
    lowerIsBetter: false,
    baseline: {
      value: 2,
      days: 28,
      windowStart: "2026-11-11",
      windowEnd: "2026-12-08",
      recordedAt: "2026-12-09T10:00:00+00:00",
    },
    current: { value: 3.5, raw: 24.5, details: "24 clicks, 300 impressions" },
    inWindow: true,
    window: { startDate: "2026-12-02", endDate: "2026-12-08", days: 7 },
    daysElapsed: 20,
    ...overrides,
  };
}

describe("taskStatTrend", () => {
  it("reads a higher count as improved after the learning window", () => {
    expect(taskStatTrend(makeStat())).toBe("improved");
  });

  it("stays learning for the first 15 days even when the rate moves", () => {
    expect(taskStatTrend(makeStat({ daysElapsed: 0 }))).toBe("learning");
    expect(taskStatTrend(makeStat({ daysElapsed: 14 }))).toBe("learning");
  });

  it("decides improved or regressed from day 15 onward", () => {
    expect(taskStatTrend(makeStat({ daysElapsed: 15 }))).toBe("improved");
    expect(
      taskStatTrend(
        makeStat({
          daysElapsed: 15,
          baseline: { ...makeStat().baseline, value: 10 },
          current: { value: 5, raw: 35, details: "35 clicks" },
        }),
      ),
    ).toBe("regressed");
  });

  it("inverts direction for position, where lower is better", () => {
    const better = makeStat({
      metric: "position",
      perDay: false,
      lowerIsBetter: true,
      baseline: { ...makeStat().baseline, value: 22.5 },
      current: { value: 18, raw: 18, details: "avg position 18.0" },
    });
    const worse = { ...better, current: { value: 27, raw: 27, details: "avg position 27.0" } };
    expect(taskStatTrend(better)).toBe("improved");
    expect(taskStatTrend(worse)).toBe("regressed");
  });

  it("reads a tiny move as flat", () => {
    const stat = makeStat({
      perDay: false,
      metric: "visibility",
      baseline: { ...makeStat().baseline, value: 100 },
      current: { value: 100.2, raw: 100.2, details: "AI answer visibility %" },
    });
    expect(taskStatTrend(stat)).toBe("flat");
  });

  it("is pending when the bound metric is not in the selected period", () => {
    const stat = makeStat({ current: null, inWindow: false, daysElapsed: 2 });
    expect(taskStatTrend(stat)).toBe("pending");
    expect(formatTaskStatDelta(stat)).toBeNull();
  });
});

describe("formatTaskStatDelta", () => {
  it("shows a per-day change with percent of baseline", () => {
    expect(formatTaskStatDelta(makeStat())).toBe("+1.5/day (+75%)");
  });

  it("shows a position change as a signed number without a per-day suffix", () => {
    const stat = makeStat({
      metric: "position",
      perDay: false,
      lowerIsBetter: true,
      baseline: { ...makeStat().baseline, value: 22.5 },
      current: { value: 18, raw: 18, details: "avg position 18.0" },
    });
    expect(formatTaskStatDelta(stat)).toBe("-4.5 (-20%)");
  });
});

describe("formatTaskStatValue", () => {
  it("formats position as a rank, visibility as a percent, and counts as a daily average", () => {
    const base = makeStat();
    expect(formatTaskStatValue({ ...base, metric: "position", perDay: false }, 22.5)).toBe("#22.5");
    expect(formatTaskStatValue({ ...base, metric: "visibility", perDay: false }, 32.8)).toBe("32.8%");
    expect(formatTaskStatValue(base, 3.4)).toBe("3.4/day");
  });
});

describe("impressions stat", () => {
  it("formats impressions as a daily average", () => {
    const stat = makeStat({ metric: "impressions", label: "Impressions · Whole site" });
    expect(formatTaskStatValue(stat, 120.5)).toBe("120.5/day");
  });
});

describe("taskPageMetricChips", () => {
  it("returns clicks, impressions, average position, and CTR for a page in search", () => {
    const chips = taskPageMetricChips({
      clicks: 3,
      impressions: 1234,
      avgPosition: 7.4,
      ctr: 0.0243,
      inSearch: true,
    });
    expect(chips).toEqual([
      { label: "Clicks", value: "3" },
      { label: "Impressions", value: "1,234" },
      { label: "Avg position", value: "7.4" },
      { label: "CTR", value: "2.4%" },
    ]);
  });

  it("returns no chips when the page has no search rows in the window", () => {
    expect(
      taskPageMetricChips({ clicks: 0, impressions: 0, avgPosition: null, ctr: 0, inSearch: false }),
    ).toEqual([]);
  });

  it("returns no chips for non-page targets", () => {
    expect(taskPageMetricChips(null)).toEqual([]);
    expect(taskPageMetricChips(undefined)).toEqual([]);
  });
});

describe("formatTaskStatRange", () => {
  it("renders an inclusive ISO day range in short form", () => {
    expect(formatTaskStatRange("2026-12-02", "2026-12-08")).toBe("Dec 2 to Dec 8");
  });
});
