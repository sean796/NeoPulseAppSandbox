import { describe, expect, it } from "vitest";
import {
  formatPortfolioStrategyRewardBlock,
  formatSiteStrategyRewardBlock,
  type SiteStrategyRewardSummary,
} from "@/lib/reporting/strategy-rewards-api";

describe("formatSiteStrategyRewardBlock", () => {
  it("returns empty string for null or empty summaries", () => {
    expect(formatSiteStrategyRewardBlock(null)).toBe("");
    expect(
      formatSiteStrategyRewardBlock({ siteId: "s1", totalScored: 0, strategies: [] }),
    ).toBe("");
  });

  it("formats rewarded and underperforming strategies with verdicts", () => {
    const summary: SiteStrategyRewardSummary = {
      siteId: "s1",
      totalScored: 3,
      strategies: [
        {
          strategyType: "page_refresh",
          netReward: 2,
          wins: 2,
          losses: 0,
          avgDeltaPct: 34.5,
          examples: ["Refreshing room-light photos lifted Sheer Shades rankings."],
        },
        {
          strategyType: "internal_linking",
          netReward: -1,
          wins: 0,
          losses: 1,
          avgDeltaPct: -12.0,
          examples: ["Homepage link swap did not lift target clicks."],
        },
      ],
    };

    const out = formatSiteStrategyRewardBlock(summary, "Blind Spot");
    expect(out).toContain("PROVEN SITE STRATEGY SIGNALS (INTERNAL REWARD MEMORY - Blind Spot):");
    expect(out).toContain("[REWARDED] Page refresh (net +2, 2W/0L, avg +34.5%)");
    expect(out).toContain("[UNDERPERFORMED] Internal linking (net -1, 0W/1L, avg -12%)");
  });

  it("ignores net-zero strategies when no clear winners or losers exist", () => {
    const summary: SiteStrategyRewardSummary = {
      siteId: "s1",
      totalScored: 2,
      strategies: [
        {
          strategyType: "content_creation",
          netReward: 0,
          wins: 1,
          losses: 1,
          avgDeltaPct: 1.2,
          examples: [],
        },
      ],
    };
    expect(formatSiteStrategyRewardBlock(summary)).toBe("");
  });
});

describe("formatPortfolioStrategyRewardBlock", () => {
  it("joins non-empty site blocks using friendly site names", () => {
    const out = formatPortfolioStrategyRewardBlock(
      {
        s1: {
          siteId: "s1",
          totalScored: 1,
          strategies: [
            {
              strategyType: "comparison_guide",
              netReward: 1,
              wins: 1,
              losses: 0,
              avgDeltaPct: 22.0,
              examples: ["Comparison guide gained impressions."],
            },
          ],
        },
        s2: { siteId: "s2", totalScored: 0, strategies: [] },
      },
      { s1: "Blind Spot", s2: "Blind Magic" },
    );
    expect(out).toContain("Blind Spot");
    expect(out).not.toContain("Blind Magic");
    expect(out).toContain("Comparison guide");
  });
});
