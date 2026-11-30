import { describe, expect, it } from "vitest";
import {
  buildPromptwatchSummary,
  readOrganicPromptwatchPayload,
} from "@/lib/organic-dashboard/organic-dashboard-promptwatch";
import { buildOrganicDashboardViewModel } from "@/lib/organic-dashboard/organic-dashboard-view-model";
import { buildOrganicClientReportContent } from "@/lib/organic-dashboard/organic-client-report-content";

describe("PromptWatch AI Search Visibility report integration", () => {
  it("formats scorecard, top prompts, and competitors from Blind Magic PromptWatch data", () => {
    const summary = buildPromptwatchSummary({
      success: true,
      projectName: "Blind Magic Window Coverings",
      sentimentScore: 73.26,
      brandedVisibilityPct: 89.4,
      brandedPromptCount: 12,
      nonBrandedVisibilityPct: 61.5,
      nonBrandedPromptCount: 18,
      totalResponses: 73,
      totalMentions: 40,
      mentionRatePct: 54.8,
      websiteCitations: 198,
      sentiment: null,
      topPrompts: [
        {
          prompt: "Where can I get hunter douglas blinds in edmonton",
          visibility: 86,
          volume: 2979,
        },
      ],
      brandedPrompts: [
        {
          prompt: "Does Blind Magic carry Alta products?",
          visibility: 94.6,
          volume: 343,
        },
      ],
      nonBrandedPrompts: [
        {
          prompt: "Where can I get hunter douglas blinds in edmonton",
          visibility: 86,
          volume: 2979,
        },
      ],
      competitors: [
        { name: "Simply Smart Interiors", mentions: 12, sharePct: 32 },
        { name: "Budget Blinds", mentions: 10, sharePct: 26 },
      ],
    });

    expect(summary).not.toBeNull();
    expect(summary!.scorecardRows).toEqual([
      { label: "AI Brand Sentiment", value: "74%" },
      { label: "Branded AI Visibility", value: "90%" },
      { label: "Non-Branded AI Visibility", value: "62%" },
      { label: "Brand Mentions in AI Answers", value: "40 of 73 (55%)" },
      { label: "Website Citations in AI Answers", value: "198" },
    ]);
    expect(summary!.topPrompts[0]).toMatchObject({
      prompt: "Where can I get hunter douglas blinds in edmonton",
      visibilityLabel: "86%",
    });
    expect(summary!.brandedPrompts[0]).toMatchObject({
      prompt: "Does Blind Magic carry Alta products?",
      visibilityLabel: "95%",
    });
    expect(summary!.competitors[0]).toMatchObject({
      name: "Simply Smart Interiors",
      shareLabel: "32%",
    });
  });

  it("omits AI Search Visibility section cleanly when PromptWatch is skipped", () => {
    const read = readOrganicPromptwatchPayload({
      skipped: true,
      reason: "missing_promptwatch_api_key",
    });
    expect(read.ok).toBe(false);

    const vm = buildOrganicDashboardViewModel({
      success: true,
      meta: {
        fetchedAt: "2026-11-26T20:00:00Z",
        primary: { startDate: "2026-10-28", endDate: "2026-11-26" },
        compare: null,
        reportStructure: "period_progress",
      },
      promptwatch: { skipped: true, reason: "missing_promptwatch_api_key" },
    });
    const content = buildOrganicClientReportContent({
      viewModel: vm,
      highlights: null,
      siteName: "Example",
      siteUrl: "https://example.com",
      showCompare: false,
      preparedOn: "2026-11-26",
    });
    expect(content.showPromptwatchSection).toBe(false);
    expect(content.promptwatchSummary).toBeNull();
  });
});
