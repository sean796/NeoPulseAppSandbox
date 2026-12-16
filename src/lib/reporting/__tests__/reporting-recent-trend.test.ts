import { beforeEach, describe, expect, it } from "vitest";
import {
  assertRecentTrendSites,
  buildRecentTrendPacket,
  computeRecentTrendFingerprint,
  lockedRecentTrendForSite,
  mergeLockedTrendWithTickers,
  readCachedReportingRecentTrend,
  RECENT_TREND_UNAVAILABLE,
  REPORTING_RECENT_TREND_CACHE_KEY,
  ReportingRecentTrendSchema,
  writeCachedReportingRecentTrend,
} from "@/lib/reporting/reporting-recent-trend";
import { scoreClientTrend } from "@/lib/reporting/reporting-trend-scorer";
import type {
  SummaryClient,
  SummaryTrendHorizon,
  SummaryWindow,
  WeeklySummaryMetrics,
} from "@/lib/task-summary-email/task-summary-email-metrics";

function createMemoryLocalStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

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

function horizon(
  weekly: SummaryWindow,
  scale = 1,
): SummaryTrendHorizon {
  const scalePair = <T extends Record<string, number>>(
    pair: { current: T; prior: T | null } | null,
  ): { current: T; prior: T | null } | null => {
    if (!pair) return null;
    const scaleRow = (row: T): T => {
      const out = { ...row };
      for (const key of Object.keys(out) as Array<keyof T>) {
        const value = out[key];
        if (typeof value === "number") {
          out[key] = Math.round(value * scale) as T[keyof T];
        }
      }
      return out;
    };
    return {
      current: scaleRow(pair.current),
      prior: pair.prior ? scaleRow(pair.prior) : null,
    };
  };
  return {
    ga4: scalePair(weekly.ga4),
    gsc: scalePair(weekly.gsc),
    gbp: scalePair(weekly.gbp),
    ai: weekly.ai,
    leads: scalePair(weekly.leads),
    asOf: weekly.endDate,
  };
}

function withTrendWindows(client: SummaryClient): SummaryClient {
  return {
    ...client,
    trendWindows: {
      d7: horizon(client.weekly, 1),
      d14: horizon(client.weekly, 1.9),
      d28: horizon(client.weekly, 3.6),
      weeklyBuckets: {
        ga4: client.weekly.ga4
          ? [
              { sessions: Math.round(client.weekly.ga4.prior!.sessions * 0.8), keyEvents: 2 },
              { sessions: Math.round(client.weekly.ga4.prior!.sessions * 0.9), keyEvents: 2 },
              {
                sessions: client.weekly.ga4.prior!.sessions,
                keyEvents: client.weekly.ga4.prior!.keyEvents,
              },
              {
                sessions: client.weekly.ga4.current.sessions,
                keyEvents: client.weekly.ga4.current.keyEvents,
              },
            ]
          : null,
        gsc: client.weekly.gsc
          ? [
              { clicks: Math.round(client.weekly.gsc.prior!.clicks * 0.8), impressions: 10000 },
              { clicks: Math.round(client.weekly.gsc.prior!.clicks * 0.9), impressions: 12000 },
              {
                clicks: client.weekly.gsc.prior!.clicks,
                impressions: client.weekly.gsc.prior!.impressions,
              },
              {
                clicks: client.weekly.gsc.current.clicks,
                impressions: client.weekly.gsc.current.impressions,
              },
            ]
          : null,
        gbp: client.weekly.gbp
          ? [
              {
                impressions: Math.round(client.weekly.gbp.prior!.impressions * 0.85),
                calls: Math.round(client.weekly.gbp.prior!.calls * 0.85),
                websiteClicks: 8,
                directions: 4,
              },
              {
                impressions: Math.round(client.weekly.gbp.prior!.impressions * 0.92),
                calls: Math.round(client.weekly.gbp.prior!.calls * 0.92),
                websiteClicks: 9,
                directions: 5,
              },
              {
                impressions: client.weekly.gbp.prior!.impressions,
                calls: client.weekly.gbp.prior!.calls,
                websiteClicks: client.weekly.gbp.prior!.websiteClicks,
                directions: client.weekly.gbp.prior!.directions,
              },
              {
                impressions: client.weekly.gbp.current.impressions,
                calls: client.weekly.gbp.current.calls,
                websiteClicks: client.weekly.gbp.current.websiteClicks,
                directions: client.weekly.gbp.current.directions,
              },
            ]
          : null,
      },
      sourceAsOf: {
        ga4: client.weekly.endDate,
        gsc: client.weekly.endDate,
        gbp: client.weekly.endDate,
      },
    },
  };
}

function blindSpotMetrics(): WeeklySummaryMetrics {
  const client = withTrendWindows({
    site: { id: "blind-spot", name: "Blind Spot" },
    addedDate: "2024-01-01",
    warmingPhase: false,
    weekly: {
      startDate: "2026-12-07",
      endDate: "2026-12-13",
      priorStartDate: "2026-11-30",
      priorEndDate: "2026-12-06",
      gsc: {
        current: { clicks: 114, impressions: 27355, avgPosition: 12.4 },
        prior: { clicks: 85, impressions: 23930, avgPosition: 13.1 },
      },
      ga4: {
        current: { sessions: 67, keyEvents: 4 },
        prior: { sessions: 40, keyEvents: 3 },
      },
      gbp: {
        current: { impressions: 2723, calls: 30, websiteClicks: 12, directions: 8 },
        prior: { impressions: 2600, calls: 32, websiteClicks: 13, directions: 8 },
      },
      ai: { visibilityPct: 32.8, visibilityDelta: 1.2, shareOfVoicePct: 18 },
      leads: { current: { total: 6, organic: 4, gbp: 2 }, prior: { total: 5, organic: 3, gbp: 2 } },
    },
    monthly: {
      startDate: "2026-11-01",
      endDate: "2026-11-30",
      priorStartDate: "2026-10-01",
      priorEndDate: "2026-10-31",
      comparison: "mom",
      gsc: {
        current: { clicks: 114, impressions: 27355, avgPosition: 12.4 },
        prior: { clicks: 85, impressions: 23930, avgPosition: 13.1 },
      },
      ga4: {
        current: { sessions: 108, keyEvents: 11 },
        prior: { sessions: 247, keyEvents: 19 },
      },
      gbp: {
        current: { impressions: 2723, calls: 30, websiteClicks: 12, directions: 8 },
        prior: { impressions: 3510, calls: 42, websiteClicks: 15, directions: 9 },
      },
      ai: { visibilityPct: 32.8, visibilityDelta: 1.2, shareOfVoicePct: 18 },
      leads: { current: { total: 20, organic: 12, gbp: 8 }, prior: { total: 28, organic: 16, gbp: 12 } },
    },
  });
  return {
    ok: true,
    endDate: "2026-12-13",
    fetchedAt: "2026-12-14T00:00:00.000Z",
    clients: [client],
  };
}

function advanceBlindsMetrics(): WeeklySummaryMetrics {
  const client = withTrendWindows({
    site: { id: "advance-blinds", name: "Advance Blinds" },
    addedDate: "2023-01-01",
    warmingPhase: false,
    weekly: {
      startDate: "2026-12-07",
      endDate: "2026-12-13",
      priorStartDate: "2026-11-30",
      priorEndDate: "2026-12-06",
      gsc: {
        current: { clicks: 84, impressions: 20073, avgPosition: 14.2 },
        prior: { clicks: 75, impressions: 17954, avgPosition: 14.8 },
      },
      ga4: {
        current: { sessions: 318, keyEvents: 12 },
        prior: { sessions: 265, keyEvents: 10 },
      },
      gbp: {
        current: { impressions: 6606, calls: 106, websiteClicks: 40, directions: 22 },
        prior: { impressions: 5573, calls: 90, websiteClicks: 34, directions: 18 },
      },
      ai: null,
      leads: { current: { total: 8, organic: 5, gbp: 3 }, prior: { total: 7, organic: 4, gbp: 3 } },
    },
    monthly: {
      startDate: "2026-11-01",
      endDate: "2026-11-30",
      priorStartDate: "2026-10-01",
      priorEndDate: "2026-10-31",
      comparison: "mom",
      gsc: {
        current: { clicks: 300, impressions: 80000, avgPosition: 14.2 },
        prior: { clicks: 280, impressions: 75000, avgPosition: 14.8 },
      },
      ga4: {
        current: { sessions: 167, keyEvents: 14 },
        prior: { sessions: 178, keyEvents: 15 },
      },
      gbp: {
        current: { impressions: 6606, calls: 106, websiteClicks: 40, directions: 22 },
        prior: { impressions: 5573, calls: 90, websiteClicks: 34, directions: 18 },
      },
      ai: null,
      leads: { current: { total: 30, organic: 18, gbp: 12 }, prior: { total: 28, organic: 16, gbp: 12 } },
    },
  });
  return {
    ok: true,
    endDate: "2026-12-13",
    fetchedAt: "2026-12-14T00:00:00.000Z",
    clients: [client],
  };
}

describe("reporting recent trend", () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, "localStorage", {
      value: createMemoryLocalStorage(),
      configurable: true,
    });
  });

  it("builds a Blind Spot packet with multi-horizon signals and locked trend", () => {
    const packet = buildRecentTrendPacket(blindSpotMetrics());
    const parsed = JSON.parse(packet.packetJson) as {
      sites: Array<{
        monthlyTone: string;
        monthlyGa4SessionsPct: number;
        lockedRecentTrend: string;
        lockedImproving: boolean;
        trendScore: number;
        d7: { ga4: { sessions: number; sessionsPct: number } };
        d14: unknown;
        d28: unknown;
        month: { ga4: { sessions: number; sessionsPct: number } };
      }>;
    };
    expect(packet.siteIds).toEqual(["blind-spot"]);
    expect(parsed.sites[0]?.monthlyTone).toBe("declining");
    expect(parsed.sites[0]?.monthlyGa4SessionsPct).toBe(-56);
    expect(parsed.sites[0]?.lockedRecentTrend).toBe("up");
    expect(parsed.sites[0]?.lockedImproving).toBe(true);
    expect(parsed.sites[0]?.d7.ga4.sessions).toBe(67);
    expect(parsed.sites[0]?.d14).toBeTruthy();
    expect(parsed.sites[0]?.d28).toBeTruthy();
    expect(parsed.sites[0]?.month.ga4.sessionsPct).toBe(-56);
    expect(packet.lockedBySiteId.get("blind-spot")).toEqual({
      recentTrend: "up",
      improving: true,
    });
  });

  it("scores Blind Spot as Trending up despite Declining month", () => {
    const scored = scoreClientTrend(blindSpotMetrics().clients[0]!);
    expect(scored.recentTrend).toBe("up");
    expect(lockedRecentTrendForSite("up")).toEqual({ recentTrend: "up", improving: true });
  });

  it("scores Advance Blinds as Trending up on a green multi-horizon board", () => {
    const scored = scoreClientTrend(advanceBlindsMetrics().clients[0]!);
    expect(scored.recentTrend).toBe("up");
    const packet = buildRecentTrendPacket(advanceBlindsMetrics());
    expect(packet.lockedBySiteId.get("advance-blinds")).toEqual({
      recentTrend: "up",
      improving: true,
    });
    expect(JSON.parse(packet.packetJson).sites[0].monthlyTone).toBe("neutral");
  });

  it("merges locked directions with ticker-only agent output", () => {
    const packet = buildRecentTrendPacket(blindSpotMetrics());
    const merged = mergeLockedTrendWithTickers(
      packet.lockedBySiteId,
      {
        sites: [
          {
            siteId: "blind-spot",
            ticker:
              "GA4 sessions rose 68% recently to 67 and GSC clicks rose 34% despite a Declining month.",
          },
        ],
      },
      packet.siteIds,
    );
    expect(merged.sites[0]?.recentTrend).toBe("up");
    expect(merged.sites[0]?.improving).toBe(true);
    expect(merged.sites[0]?.ticker).toContain("GA4 sessions");
  });

  it("keeps a stable v4 fingerprint for the same metrics snapshot", () => {
    const metrics = blindSpotMetrics();
    const fingerprint = computeRecentTrendFingerprint(metrics);
    expect(fingerprint).toBe(computeRecentTrendFingerprint(metrics));
    expect(fingerprint.startsWith("v4-")).toBe(true);
    expect(REPORTING_RECENT_TREND_CACHE_KEY).toContain(":v4");
  });

  it("accepts an improving recent trend without rewriting monthly tone", () => {
    const parsed = ReportingRecentTrendSchema.parse({
      sites: [
        {
          siteId: "blind-spot",
          recentTrend: "up",
          improving: true,
          ticker: "Recent trend is improving: GA4 sessions 67 vs 40 (+68%). Last month remains Declining.",
        },
      ],
    });
    assertRecentTrendSites(parsed, ["blind-spot"]);
    expect(parsed.sites[0]?.recentTrend).toBe("up");
    expect(parsed.sites[0]?.improving).toBe(true);
  });

  it("rejects improving true when recentTrend is not up", () => {
    const valid = ReportingRecentTrendSchema.safeParse({
      sites: [
        {
          siteId: "blind-spot",
          recentTrend: "down",
          improving: true,
          ticker: "Recent trend is down.",
        },
      ],
    });
    expect(valid.success).toBe(false);
  });

  it("rejects a missing client row", () => {
    expect(() =>
      assertRecentTrendSites(
        {
          sites: [
            {
              siteId: "other",
              recentTrend: "flat",
              improving: false,
              ticker: "Recent trend is holding.",
            },
          ],
        },
        ["blind-spot"],
      ),
    ).toThrow(/does not match|missing/);
  });

  it("round-trips the fingerprint cache", () => {
    const fingerprint = computeRecentTrendFingerprint(blindSpotMetrics());
    writeCachedReportingRecentTrend({
      version: 1,
      fingerprint,
      generatedAt: "2026-12-14T00:00:00.000Z",
      trend: {
        sites: [
          {
            siteId: "blind-spot",
            recentTrend: "up",
            improving: true,
            ticker: "Recent trend is improving: GA4 sessions 67 vs 40 (+68%).",
          },
        ],
      },
    });
    const cached = readCachedReportingRecentTrend(fingerprint);
    expect(cached?.trend.sites[0]?.ticker).toContain("GA4 sessions");
    expect(readCachedReportingRecentTrend("other")).toBeNull();
  });

  it("names the unavailable ticker copy", () => {
    expect(RECENT_TREND_UNAVAILABLE).toBe("Recent trend unavailable");
  });

  it("scores empty windows as flat", () => {
    expect(
      scoreClientTrend({
        site: { id: "empty", name: "Empty" },
        weekly: emptyWindow(),
        monthly: emptyWindow(),
        trendWindows: null,
      }).recentTrend,
    ).toBe("flat");
  });
});
