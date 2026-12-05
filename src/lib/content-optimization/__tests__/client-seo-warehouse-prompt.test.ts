import { beforeEach, describe, expect, it, vi } from "vitest";
import type { WhiteLabelClientReport } from "@/lib/white-label-report/white-label-report-types";

vi.mock("@/lib/white-label-report/white-label-report-api", () => ({
  isWhiteLabelOk: (value: { ok?: boolean }) => value?.ok === true,
  loadWhiteLabelClientReport: vi.fn(),
}));

import { loadWhiteLabelClientReport } from "@/lib/white-label-report/white-label-report-api";
import {
  buildClientSeoWarehousePromptBlock,
  formatUtcYmd,
  last30UtcDateRange,
  loadClientSeoWarehousePromptBlock,
} from "@/lib/content-optimization/client-seo-warehouse-prompt";

const loadMock = vi.mocked(loadWhiteLabelClientReport);

function baseReport(
  overrides: Partial<WhiteLabelClientReport> = {},
): WhiteLabelClientReport {
  return {
    ok: true,
    site: {
      id: "site-1",
      name: "Blind Magic",
      siteUrl: "https://blindmagic.com",
      slug: "blind-magic",
      clientLogoUrl: null,
    },
    period: { startDate: "2026-02-02", endDate: "2026-03-03" },
    sources: {},
    fetchedAt: "2026-03-03T12:00:00.000Z",
    ...overrides,
  };
}

describe("last30UtcDateRange", () => {
  it("returns inclusive 30-day UTC window ending today", () => {
    const range = last30UtcDateRange(new Date(Date.UTC(2026, 2, 3)));
    expect(range.endDate).toBe("2026-03-03");
    expect(range.startDate).toBe("2026-02-02");
  });

  it("formats UTC ymd", () => {
    expect(formatUtcYmd(new Date(Date.UTC(2026, 0, 5)))).toBe("2026-01-05");
  });
});

describe("buildClientSeoWarehousePromptBlock", () => {
  it("emits empty sections when sources are sparse", () => {
    const block = buildClientSeoWarehousePromptBlock(baseReport());
    expect(block).toContain("=== CLIENT SEO WAREHOUSE (neo-pulse-seo-data) ===");
    expect(block).toContain("GA4 organic:");
    expect(block).toContain("(empty)");
    expect(block).toContain("GSC:");
    expect(block).toContain("PromptWatch:");
    expect(block).toContain("NDUS leads:");
    expect(block).toContain("CLIENT SEO WAREHOUSE RULE:");
    expect(block).toContain("=== END CLIENT SEO WAREHOUSE ===");
  });

  it("caps PromptWatch tracked prompts and cited URLs", () => {
    const trackedPrompts = Array.from({ length: 20 }, (_, i) => ({
      prompt: `prompt ${i}`,
      visibility: i,
      visibilityDelta7d: null,
      type: "branded",
      intent: "informational",
    }));
    const citedUrls = Array.from({ length: 20 }, (_, i) => ({
      url: `https://example.com/${i}`,
      title: `t${i}`,
      sourceType: "own",
      citations: i,
      sharePct: 1,
      avgPosition: 1,
      domainRank: 1,
      bestRank: 1,
      worstRank: 1,
    }));
    const block = buildClientSeoWarehousePromptBlock(
      baseReport({
        promptwatch: {
          success: true,
          visibilityPct: 12.5,
          trackedPrompts,
          citedUrls,
        },
      }),
    );
    expect(block).toContain('prompt 0');
    expect(block).toContain('prompt 11');
    expect(block).not.toContain('prompt 12');
    expect(block).toContain("https://example.com/0");
    expect(block).toContain("https://example.com/9");
    expect(block).not.toContain("https://example.com/10");
    expect(block).toContain("visibility=12.5%");
  });

  it("includes GSC totals, top queries, and pages when present", () => {
    const block = buildClientSeoWarehousePromptBlock(
      baseReport({
        gsc: {
          success: true,
          stats: {
            currentPeriod: {
              startDate: "2026-02-02",
              endDate: "2026-03-03",
              clicks: 100,
              impressions: 2000,
              ctr: 0.05,
              avgPosition: 8.2,
            },
            topKeywords: [
              {
                query: "cellular shades edmonton",
                currentRanking: 4,
                previousRanking: 6,
                rankingChange: 2,
                currentClicks: 40,
                previousClicks: 20,
                clicksChange: 20,
                currentImpressions: 800,
                previousImpressions: 500,
                impressionsChange: 300,
              },
            ],
          },
          topPages: [
            {
              page: "https://blindmagic.com/cellular-shades/",
              clicks: 50,
              impressions: 900,
              ctr: 0.05,
              position: 5,
            },
          ],
        },
        ga4: {
          success: true,
          totals: {
            sessions: 500,
            engagedSessions: 300,
            engagementRate: 0.6,
            averageSessionDurationSec: 90,
            activeUsers: 400,
            screenPageViews: 1200,
          },
        },
        ndusLeads: {
          success: true,
          primary: {
            leads: 12,
            spam: 1,
            by_source: { organic: 7, google_business: 3 },
            by_form: {},
          },
        },
        sources: {
          gsc: "snapshot:last_30",
          ga4: "snapshot:last_30",
          ndusLeads: "snapshot:last_30",
        },
      }),
    );
    expect(block).toContain("sessions=500");
    expect(block).toContain("engagementRate=60%");
    expect(block).toContain("cellular shades edmonton");
    expect(block).toContain("https://blindmagic.com/cellular-shades/");
    expect(block).toContain("organic=7");
    expect(block).toContain("gbp=3");
    expect(block).toContain("Sources: gsc=snapshot:last_30");
  });
});

describe("loadClientSeoWarehousePromptBlock", () => {
  beforeEach(() => {
    loadMock.mockReset();
  });

  it("throws when siteId is missing", async () => {
    await expect(
      loadClientSeoWarehousePromptBlock({ siteId: "", siteName: "Blind Magic" }),
    ).rejects.toThrow(/siteId/);
    expect(loadMock).not.toHaveBeenCalled();
  });

  it("throws when site name is missing", async () => {
    await expect(
      loadClientSeoWarehousePromptBlock({ siteId: "site-1", siteName: "  " }),
    ).rejects.toThrow(/display name/);
    expect(loadMock).not.toHaveBeenCalled();
  });

  it("throws when White Label returns ok:false", async () => {
    loadMock.mockResolvedValue({ ok: false, error: "client not found" });
    await expect(
      loadClientSeoWarehousePromptBlock({ siteId: "site-1", siteName: "Blind Magic" }),
    ).rejects.toThrow(/client not found/);
  });

  it("loads last-30 report and returns compressed block", async () => {
    loadMock.mockResolvedValue(baseReport({
      ga4: {
        success: true,
        totals: {
          sessions: 10,
          engagedSessions: 5,
          engagementRate: 0.5,
          averageSessionDurationSec: 40,
        },
      },
    }));
    const block = await loadClientSeoWarehousePromptBlock({
      siteId: "site-1",
      siteName: "Blind Magic",
    });
    expect(loadMock).toHaveBeenCalledWith(
      expect.objectContaining({
        siteId: "site-1",
        clientSlug: "blind-magic",
        tab: "all",
        startDate: expect.any(String),
        endDate: expect.any(String),
      }),
    );
    expect(block).toContain("sessions=10");
    expect(block).toContain("Slug: blind-magic");
  });
});
