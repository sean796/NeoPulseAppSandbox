import { describe, expect, it } from "vitest";
import type { WordPressSite } from "@/components/integrations/types";
import { siteHasWpCredentials } from "@/components/integrations/wordpress/wordpress-site-list-stats";
import { resolveEditorialCountsRangeForDashboard } from "@/lib/quarter-bounds";
import { buildQuarterTilesForRefresh } from "@/hooks/use-quarter-editorial-counts";
import {
  postsStripLoading,
  quarterRowCountsLoading,
} from "@/lib/quarter-editorial-count-display";
import { propertyMetricsLoadingClusterClass } from "@/components/integrations/wordpress/wordpress-site-list-metrics";
import type { QuarterEditorialTileStats } from "@/lib/wordpress-api/types";

function mockSite(id: string, overrides: Partial<WordPressSite> = {}): WordPressSite {
  return {
    id,
    name: "Test",
    siteUrl: "https://example.com",
    username: "u",
    appPassword: "p",
    enabled: true,
    ...overrides,
  } as WordPressSite;
}

describe("siteHasWpCredentials for editorial counts", () => {
  it("allows any site with a siteUrl since WordPress credentials are resolved server-side", () => {
    expect(siteHasWpCredentials(mockSite("s1", { appPassword: "", hasAppPassword: true }))).toBe(true);
    expect(siteHasWpCredentials(mockSite("s1", { appPassword: "", hasAppPassword: false }))).toBe(true);
    expect(siteHasWpCredentials(mockSite("s1", { username: "", appPassword: "" }))).toBe(true);
    expect(siteHasWpCredentials(mockSite("s1", { appPassword: "secret" }))).toBe(true);
  });

  it("rejects sites without a siteUrl", () => {
    expect(siteHasWpCredentials(mockSite("s1", { siteUrl: "" }))).toBe(false);
    expect(siteHasWpCredentials(null)).toBe(false);
  });
});

const monthKey = "2026-10";
const now = new Date("2026-10-02T12:00:00");
const resolveRange = (s: WordPressSite, at: Date) =>
  resolveEditorialCountsRangeForDashboard(s.editorialCountsPeriodStartYmd, monthKey, at);

describe("buildQuarterTilesForRefresh", () => {
  it("keeps prior non-zero blog and SAP totals visible while reloading the same window", () => {
    const site = mockSite("s1");
    const range = resolveRange(site, now);
    const prev: Record<string, QuarterEditorialTileStats> = {
      s1: {
        quarterLabel: range.quarterLabel,
        loading: false,
        errorTitle: "stale error",
        postsLive: 1,
        postsScheduled: 1,
        entityLive: 1,
        entityScheduled: 3,
        entityConfigured: true,
        entityCountsAvailable: true,
        countsPeriodAfterIso: range.after,
        countsPeriodEndExclusiveIso: range.before,
        countsPeriodMode: range.mode,
      },
    };

    const tile = buildQuarterTilesForRefresh([site], prev, resolveRange, now).s1;
    expect(postsStripLoading(tile)).toBe(true);
    expect(tile.errorTitle).toBeUndefined();
    expect(tile.postsScheduled).toBe(1);
    expect(tile.entityScheduled).toBe(3);
    expect(tile.entityConfigured).toBe(true);
  });

  it("uses a loading placeholder when there is nothing to preserve, and drops removed sites", () => {
    const site = mockSite("s1");
    const prev: Record<string, QuarterEditorialTileStats> = {
      gone: {
        quarterLabel: "x",
        loading: false,
        postsLive: 2,
        postsScheduled: 0,
        entityLive: 0,
        entityScheduled: 0,
        entityConfigured: true,
        entityCountsAvailable: true,
      },
    };

    const tiles = buildQuarterTilesForRefresh([site], prev, resolveRange, now);
    expect(tiles.gone).toBeUndefined();
    expect(tiles.s1.loading).toBe(true);
    expect(tiles.s1.postsScheduled).toBe(0);
    expect(tiles.s1.entityScheduled).toBe(0);
    expect(tiles.s1.entityConfigured).toBe(true);
  });
});

describe("propertyMetricsLoadingClusterClass", () => {
  it("matches posts+entity width so the row splash does not CLS the row", () => {
    expect(propertyMetricsLoadingClusterClass("compact")).toContain("7.5rem");
    expect(propertyMetricsLoadingClusterClass("standard")).toContain("8.5rem");
  });
});

describe("Portfolio Summary month paints together", () => {
  it("holds finished rows on splash while the portfolio batch is still pending", () => {
    const done: QuarterEditorialTileStats = {
      quarterLabel: "Jan 2027",
      loading: false,
      postsLive: 1,
      postsScheduled: 1,
      entityLive: 2,
      entityScheduled: 2,
      entityConfigured: true,
      entityCountsAvailable: true,
    };
    const siblingPending: QuarterEditorialTileStats = {
      quarterLabel: "Jan 2027",
      loading: true,
      postsLive: 0,
      postsScheduled: 0,
      entityLive: 0,
      entityScheduled: 0,
      entityConfigured: true,
      entityCountsAvailable: true,
    };

    expect(quarterRowCountsLoading(done, true)).toBe(true);
    expect(quarterRowCountsLoading(done, false)).toBe(false);
    expect(quarterRowCountsLoading(siblingPending, true)).toBe(true);
    expect(postsStripLoading(done)).toBe(false);
  });
});
