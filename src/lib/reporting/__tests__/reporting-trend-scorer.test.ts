import { describe, expect, it } from "vitest";
import {
  fourWeekSlopeScore,
  scoreClientTrend,
  TREND_SCORE_MARGIN,
} from "@/lib/reporting/reporting-trend-scorer";
import type {
  SummaryClient,
  SummaryGbp,
  SummaryPair,
  SummaryTrendHorizon,
  SummaryTrendWindows,
  SummaryWindow,
} from "@/lib/task-summary-email/task-summary-email-metrics";

function emptyWindow(overrides: Partial<SummaryWindow> = {}): SummaryWindow {
  return {
    startDate: "2026-12-07",
    endDate: "2026-12-13",
    priorStartDate: "2026-11-30",
    priorEndDate: "2026-12-06",
    gsc: null,
    ga4: null,
    gbp: null,
    ai: null,
    leads: null,
    ...overrides,
  };
}

function pair<T extends Record<string, number>>(
  current: T,
  prior: T | null,
): NonNullable<SummaryPair<T>> {
  return { current, prior };
}

function horizonFrom(
  ga4: SummaryPair<{ sessions: number; keyEvents: number }>,
  gsc: SummaryPair<{ clicks: number; impressions: number; avgPosition: number }>,
  gbp: SummaryPair<SummaryGbp>,
): SummaryTrendHorizon {
  return {
    ga4,
    gsc,
    gbp,
    ai: null,
    leads: null,
    asOf: "2026-12-13",
  };
}

function clientWith(
  id: string,
  name: string,
  weekly: SummaryWindow,
  monthly: SummaryWindow,
  trendWindows: SummaryTrendWindows | null,
): SummaryClient {
  return {
    site: { id, name },
    addedDate: "2023-01-01",
    warmingPhase: false,
    weekly,
    monthly,
    trendWindows,
  };
}

/** Lindsey Blinds: soft WoW GA4, strong MoM board. Corrupted thin GBP week must not flip down. */
function lindseyBlinds(): SummaryClient {
  const weekly = emptyWindow({
    ga4: pair({ sessions: 33, keyEvents: 1 }, { sessions: 34, keyEvents: 1 }),
    gsc: pair(
      { clicks: 20, impressions: 5000, avgPosition: 12 },
      { clicks: 18, impressions: 4500, avgPosition: 12.5 },
    ),
    // Lag-aligned GBP (matched days) is flat-to-up; old partial week was -51%.
    gbp: pair(
      { impressions: 900, calls: 18, websiteClicks: 8, directions: 4 },
      { impressions: 850, calls: 16, websiteClicks: 7, directions: 4 },
    ),
  });
  const monthly = emptyWindow({
    startDate: "2026-11-01",
    endDate: "2026-11-30",
    priorStartDate: "2026-10-01",
    priorEndDate: "2026-10-31",
    comparison: "mom",
    ga4: pair({ sessions: 160, keyEvents: 8 }, { sessions: 146, keyEvents: 7 }),
    gsc: pair(
      { clicks: 72, impressions: 22068, avgPosition: 11 },
      { clicks: 62, impressions: 17661, avgPosition: 12 },
    ),
    gbp: pair(
      { impressions: 1088, calls: 68, websiteClicks: 30, directions: 12 },
      { impressions: 937, calls: 25, websiteClicks: 20, directions: 10 },
    ),
  });
  const d7 = horizonFrom(weekly.ga4!, weekly.gsc!, weekly.gbp!);
  const d14 = horizonFrom(
    pair({ sessions: 70, keyEvents: 2 }, { sessions: 68, keyEvents: 2 }),
    pair(
      { clicks: 40, impressions: 10000, avgPosition: 12 },
      { clicks: 36, impressions: 9000, avgPosition: 12.2 },
    ),
    pair(
      { impressions: 1800, calls: 36, websiteClicks: 16, directions: 8 },
      { impressions: 1700, calls: 32, websiteClicks: 14, directions: 8 },
    ),
  );
  const d28 = horizonFrom(
    pair({ sessions: 145, keyEvents: 6 }, { sessions: 130, keyEvents: 5 }),
    pair(
      { clicks: 68, impressions: 20000, avgPosition: 11.5 },
      { clicks: 58, impressions: 16000, avgPosition: 12 },
    ),
    pair(
      { impressions: 1000, calls: 60, websiteClicks: 28, directions: 11 },
      { impressions: 880, calls: 28, websiteClicks: 18, directions: 9 },
    ),
  );
  return clientWith("lindsey-blinds", "Lindsey Blinds", weekly, monthly, {
    d7,
    d14,
    d28,
    weeklyBuckets: {
      ga4: [
        { sessions: 30, keyEvents: 1 },
        { sessions: 32, keyEvents: 1 },
        { sessions: 34, keyEvents: 1 },
        { sessions: 33, keyEvents: 1 },
      ],
      gsc: [
        { clicks: 15, impressions: 4000 },
        { clicks: 17, impressions: 4200 },
        { clicks: 18, impressions: 4500 },
        { clicks: 20, impressions: 5000 },
      ],
      gbp: [
        { impressions: 800, calls: 14, websiteClicks: 6, directions: 3 },
        { impressions: 820, calls: 15, websiteClicks: 7, directions: 3 },
        { impressions: 850, calls: 16, websiteClicks: 7, directions: 4 },
        { impressions: 900, calls: 18, websiteClicks: 8, directions: 4 },
      ],
    },
    sourceAsOf: { ga4: "2026-12-13", gsc: "2026-12-13", gbp: "2026-12-10" },
  });
}

/** Blind Magic: strong MoM greens, soft WoW GA4. Must not be Trending down. */
function blindMagic(): SummaryClient {
  const weekly = emptyWindow({
    ga4: pair({ sessions: 318, keyEvents: 12 }, { sessions: 396, keyEvents: 14 }),
    gsc: pair(
      { clicks: 257, impressions: 40000, avgPosition: 10 },
      { clicks: 292, impressions: 38000, avgPosition: 10.5 },
    ),
    gbp: pair(
      { impressions: 4000, calls: 40, websiteClicks: 18, directions: 10 },
      { impressions: 3800, calls: 38, websiteClicks: 16, directions: 9 },
    ),
  });
  const monthly = emptyWindow({
    startDate: "2026-11-01",
    endDate: "2026-11-30",
    priorStartDate: "2026-10-01",
    priorEndDate: "2026-10-31",
    comparison: "mom",
    ga4: pair({ sessions: 1357, keyEvents: 40 }, { sessions: 995, keyEvents: 30 }),
    gsc: pair(
      { clicks: 1116, impressions: 106770, avgPosition: 9 },
      { clicks: 844, impressions: 69866, avgPosition: 10 },
    ),
    gbp: pair(
      { impressions: 6606, calls: 106, websiteClicks: 40, directions: 22 },
      { impressions: 5573, calls: 90, websiteClicks: 34, directions: 18 },
    ),
    ai: { visibilityPct: 71.6, visibilityDelta: 1.4, shareOfVoicePct: 40, sentimentScore: 72 },
  });
  return clientWith("blind-magic", "Blind Magic", weekly, monthly, {
    d7: horizonFrom(weekly.ga4!, weekly.gsc!, weekly.gbp!),
    d14: horizonFrom(
      pair({ sessions: 700, keyEvents: 24 }, { sessions: 650, keyEvents: 22 }),
      pair(
        { clicks: 520, impressions: 78000, avgPosition: 9.5 },
        { clicks: 480, impressions: 70000, avgPosition: 10 },
      ),
      pair(
        { impressions: 7800, calls: 90, websiteClicks: 36, directions: 18 },
        { impressions: 7200, calls: 82, websiteClicks: 32, directions: 16 },
      ),
    ),
    d28: horizonFrom(
      pair({ sessions: 1300, keyEvents: 38 }, { sessions: 1000, keyEvents: 30 }),
      pair(
        { clicks: 1050, impressions: 100000, avgPosition: 9.2 },
        { clicks: 820, impressions: 72000, avgPosition: 10 },
      ),
      pair(
        { impressions: 6400, calls: 100, websiteClicks: 38, directions: 20 },
        { impressions: 5400, calls: 85, websiteClicks: 30, directions: 16 },
      ),
    ),
    weeklyBuckets: {
      ga4: [
        { sessions: 280, keyEvents: 10 },
        { sessions: 300, keyEvents: 11 },
        { sessions: 320, keyEvents: 12 },
        { sessions: 318, keyEvents: 12 },
      ],
      gsc: [
        { clicks: 200, impressions: 30000 },
        { clicks: 220, impressions: 34000 },
        { clicks: 240, impressions: 36000 },
        { clicks: 257, impressions: 40000 },
      ],
      gbp: [
        { impressions: 3500, calls: 34, websiteClicks: 14, directions: 8 },
        { impressions: 3600, calls: 36, websiteClicks: 15, directions: 8 },
        { impressions: 3800, calls: 38, websiteClicks: 16, directions: 9 },
        { impressions: 4000, calls: 40, websiteClicks: 18, directions: 10 },
      ],
    },
  });
}

/** Blind Spot: Declining month, strong recent rebound. */
function blindSpot(): SummaryClient {
  const weekly = emptyWindow({
    ga4: pair({ sessions: 67, keyEvents: 4 }, { sessions: 40, keyEvents: 3 }),
    gsc: pair(
      { clicks: 114, impressions: 27355, avgPosition: 12.4 },
      { clicks: 85, impressions: 23930, avgPosition: 13.1 },
    ),
    gbp: pair(
      { impressions: 2723, calls: 30, websiteClicks: 12, directions: 8 },
      { impressions: 2600, calls: 32, websiteClicks: 13, directions: 8 },
    ),
  });
  const monthly = emptyWindow({
    startDate: "2026-11-01",
    endDate: "2026-11-30",
    priorStartDate: "2026-10-01",
    priorEndDate: "2026-10-31",
    comparison: "mom",
    ga4: pair({ sessions: 108, keyEvents: 11 }, { sessions: 247, keyEvents: 19 }),
    gsc: pair(
      { clicks: 114, impressions: 27355, avgPosition: 12.4 },
      { clicks: 85, impressions: 23930, avgPosition: 13.1 },
    ),
    gbp: pair(
      { impressions: 2723, calls: 30, websiteClicks: 12, directions: 8 },
      { impressions: 3510, calls: 42, websiteClicks: 15, directions: 9 },
    ),
  });
  return clientWith("blind-spot", "Blind Spot", weekly, monthly, {
    d7: horizonFrom(weekly.ga4!, weekly.gsc!, weekly.gbp!),
    d14: horizonFrom(
      pair({ sessions: 110, keyEvents: 7 }, { sessions: 70, keyEvents: 5 }),
      pair(
        { clicks: 200, impressions: 50000, avgPosition: 12.5 },
        { clicks: 150, impressions: 45000, avgPosition: 13 },
      ),
      pair(
        { impressions: 5000, calls: 55, websiteClicks: 22, directions: 14 },
        { impressions: 5200, calls: 60, websiteClicks: 24, directions: 15 },
      ),
    ),
    d28: horizonFrom(
      pair({ sessions: 200, keyEvents: 12 }, { sessions: 160, keyEvents: 10 }),
      pair(
        { clicks: 360, impressions: 90000, avgPosition: 12.6 },
        { clicks: 300, impressions: 80000, avgPosition: 13.2 },
      ),
      pair(
        { impressions: 9000, calls: 100, websiteClicks: 40, directions: 24 },
        { impressions: 10000, calls: 110, websiteClicks: 44, directions: 26 },
      ),
    ),
    weeklyBuckets: {
      ga4: [
        { sessions: 35, keyEvents: 2 },
        { sessions: 42, keyEvents: 3 },
        { sessions: 50, keyEvents: 3 },
        { sessions: 67, keyEvents: 4 },
      ],
      gsc: [
        { clicks: 70, impressions: 20000 },
        { clicks: 80, impressions: 22000 },
        { clicks: 95, impressions: 25000 },
        { clicks: 114, impressions: 27355 },
      ],
      gbp: [
        { impressions: 2800, calls: 34, websiteClicks: 14, directions: 9 },
        { impressions: 2700, calls: 32, websiteClicks: 13, directions: 8 },
        { impressions: 2650, calls: 31, websiteClicks: 12, directions: 8 },
        { impressions: 2723, calls: 30, websiteClicks: 12, directions: 8 },
      ],
    },
  });
}

/** Clear declining client across every horizon. */
function trueDeclining(): SummaryClient {
  const weekly = emptyWindow({
    ga4: pair({ sessions: 40, keyEvents: 2 }, { sessions: 80, keyEvents: 4 }),
    gsc: pair(
      { clicks: 50, impressions: 10000, avgPosition: 15 },
      { clicks: 100, impressions: 14000, avgPosition: 12 },
    ),
    gbp: pair(
      { impressions: 2000, calls: 20, websiteClicks: 8, directions: 4 },
      { impressions: 3000, calls: 30, websiteClicks: 12, directions: 8 },
    ),
  });
  const monthly = emptyWindow({
    startDate: "2026-11-01",
    endDate: "2026-11-30",
    priorStartDate: "2026-10-01",
    priorEndDate: "2026-10-31",
    comparison: "mom",
    ga4: pair({ sessions: 200, keyEvents: 8 }, { sessions: 400, keyEvents: 16 }),
    gsc: pair(
      { clicks: 200, impressions: 40000, avgPosition: 16 },
      { clicks: 400, impressions: 60000, avgPosition: 12 },
    ),
    gbp: pair(
      { impressions: 4000, calls: 40, websiteClicks: 16, directions: 8 },
      { impressions: 7000, calls: 70, websiteClicks: 28, directions: 16 },
    ),
  });
  return clientWith("true-declining", "True Declining", weekly, monthly, {
    d7: horizonFrom(weekly.ga4!, weekly.gsc!, weekly.gbp!),
    d14: horizonFrom(
      pair({ sessions: 90, keyEvents: 4 }, { sessions: 170, keyEvents: 8 }),
      pair(
        { clicks: 110, impressions: 22000, avgPosition: 15 },
        { clicks: 210, impressions: 30000, avgPosition: 12 },
      ),
      pair(
        { impressions: 4200, calls: 42, websiteClicks: 16, directions: 8 },
        { impressions: 6500, calls: 65, websiteClicks: 26, directions: 14 },
      ),
    ),
    d28: horizonFrom(
      pair({ sessions: 180, keyEvents: 7 }, { sessions: 360, keyEvents: 14 }),
      pair(
        { clicks: 180, impressions: 38000, avgPosition: 15.5 },
        { clicks: 380, impressions: 58000, avgPosition: 12 },
      ),
      pair(
        { impressions: 3800, calls: 38, websiteClicks: 14, directions: 7 },
        { impressions: 6800, calls: 68, websiteClicks: 26, directions: 14 },
      ),
    ),
    weeklyBuckets: {
      ga4: [
        { sessions: 90, keyEvents: 4 },
        { sessions: 70, keyEvents: 3 },
        { sessions: 55, keyEvents: 2 },
        { sessions: 40, keyEvents: 2 },
      ],
      gsc: [
        { clicks: 110, impressions: 15000 },
        { clicks: 90, impressions: 13000 },
        { clicks: 70, impressions: 11000 },
        { clicks: 50, impressions: 10000 },
      ],
      gbp: [
        { impressions: 3200, calls: 32, websiteClicks: 12, directions: 8 },
        { impressions: 2800, calls: 28, websiteClicks: 10, directions: 6 },
        { impressions: 2400, calls: 24, websiteClicks: 9, directions: 5 },
        { impressions: 2000, calls: 20, websiteClicks: 8, directions: 4 },
      ],
    },
  });
}

describe("reporting trend scorer", () => {
  it("scores Lindsey Blinds up or flat despite soft WoW GA4", () => {
    const scored = scoreClientTrend(lindseyBlinds());
    expect(scored.recentTrend).not.toBe("down");
    expect(scored.trendScore).toBeGreaterThan(-TREND_SCORE_MARGIN);
  });

  it("scores Blind Magic up or flat despite soft WoW GA4", () => {
    const scored = scoreClientTrend(blindMagic());
    expect(scored.recentTrend).not.toBe("down");
    expect(scored.improving || scored.recentTrend === "flat").toBe(true);
  });

  it("scores Blind Spot rebound as Trending up while month stays soft", () => {
    const scored = scoreClientTrend(blindSpot());
    expect(scored.recentTrend).toBe("up");
    expect(scored.improving).toBe(true);
  });

  it("scores a clear multi-horizon decline as down", () => {
    const scored = scoreClientTrend(trueDeclining());
    expect(scored.recentTrend).toBe("down");
    expect(scored.improving).toBe(false);
  });

  it("ignores tiny-count GBP noise when longer windows are green", () => {
    const client = lindseyBlinds();
    // Inject a tiny noisy d7 GBP crash; longer horizons stay green.
    client.trendWindows!.d7.gbp = pair(
      { impressions: 5, calls: 1, websiteClicks: 0, directions: 0 },
      { impressions: 13, calls: 3, websiteClicks: 1, directions: 1 },
    );
    const scored = scoreClientTrend(client);
    expect(scored.recentTrend).not.toBe("down");
  });

  it("still scores when trendWindows is missing (weekly + monthly only)", () => {
    const client = blindMagic();
    client.trendWindows = null;
    const scored = scoreClientTrend(client);
    expect(["up", "flat", "down"]).toContain(scored.recentTrend);
    expect(scored.recentTrend).not.toBe("down");
  });

  it("computes a positive four-week slope for rising weekly buckets", () => {
    expect(fourWeekSlopeScore([10, 12, 15, 20])).toBeGreaterThan(0);
    expect(fourWeekSlopeScore([20, 15, 12, 10])).toBeLessThan(0);
  });
});
