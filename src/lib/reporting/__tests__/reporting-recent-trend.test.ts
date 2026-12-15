import { beforeEach, describe, expect, it } from "vitest";
import {
  assertRecentTrendSites,
  buildRecentTrendPacket,
  computeRecentTrendFingerprint,
  readCachedReportingRecentTrend,
  RECENT_TREND_UNAVAILABLE,
  ReportingRecentTrendSchema,
  writeCachedReportingRecentTrend,
} from "@/lib/reporting/reporting-recent-trend";
import type { WeeklySummaryMetrics } from "@/lib/task-summary-email/task-summary-email-metrics";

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

function blindSpotMetrics(): WeeklySummaryMetrics {
  return {
    ok: true,
    endDate: "2026-12-13",
    fetchedAt: "2026-12-14T00:00:00.000Z",
    clients: [
      {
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
            prior: { impressions: 3510, calls: 42, websiteClicks: 15, directions: 9 },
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
      },
    ],
  };
}

describe("reporting recent trend", () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, "localStorage", {
      value: createMemoryLocalStorage(),
      configurable: true,
    });
  });

  it("builds a Blind Spot packet with monthly tone, week signals, and month signals", () => {
    const packet = buildRecentTrendPacket(blindSpotMetrics());
    const parsed = JSON.parse(packet.packetJson) as {
      sites: Array<{
        monthlyTone: string;
        monthlyGa4SessionsPct: number;
        week: { ga4: { sessions: number; sessionsPct: number } };
        month: {
          ga4: { sessions: number; sessionsPct: number };
          gsc: { clicks: number; clicksPct: number };
          gbp: { calls: number; callsPct: number };
        };
      }>;
    };
    expect(packet.siteIds).toEqual(["blind-spot"]);
    expect(parsed.sites[0]?.monthlyTone).toBe("declining");
    expect(parsed.sites[0]?.monthlyGa4SessionsPct).toBe(-56);
    expect(parsed.sites[0]?.week.ga4.sessions).toBe(67);
    expect(parsed.sites[0]?.week.ga4.sessionsPct).toBe(68);
    expect(parsed.sites[0]?.month.ga4.sessions).toBe(108);
    expect(parsed.sites[0]?.month.ga4.sessionsPct).toBe(-56);
    expect(parsed.sites[0]?.month.gsc.clicks).toBe(114);
    expect(parsed.sites[0]?.month.gsc.clicksPct).toBe(34);
    expect(parsed.sites[0]?.month.gbp.calls).toBe(30);
    expect(parsed.sites[0]?.month.gbp.callsPct).toBe(-29);
  });

  it("keeps a stable fingerprint for the same metrics snapshot", () => {
    const metrics = blindSpotMetrics();
    expect(computeRecentTrendFingerprint(metrics)).toBe(computeRecentTrendFingerprint(metrics));
  });

  it("accepts an improving recent week without rewriting monthly tone", () => {
    const parsed = ReportingRecentTrendSchema.parse({
      sites: [
        {
          siteId: "blind-spot",
          recentTrend: "up",
          improving: true,
          ticker: "Recent week is improving: GA4 sessions 67 vs 40 (+68%). Last month remains Declining.",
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
          ticker: "Recent week is down.",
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
              ticker: "Recent week is holding.",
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
            ticker: "Recent week is improving: GA4 sessions 67 vs 40 (+68%).",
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
});
