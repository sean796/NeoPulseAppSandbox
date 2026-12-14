import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { WhiteLabelClientReport } from "@/lib/white-label-report/white-label-report-types";
import {
  shareAiVisibilityHasData,
  shareClientTabHasData,
  shareClientVisibleTabs,
  shareLocalGridHasData,
  sharePpcHasData,
} from "@/lib/white-label-report/white-label-share-blank";

function report(extras: Partial<WhiteLabelClientReport> = {}): WhiteLabelClientReport {
  return {
    ok: true,
    site: {
      id: "site-a",
      name: "Night & Day Decor",
      siteUrl: "https://nightdaydecor.com",
      slug: "night-and-day-decor",
      clientLogoUrl: null,
    },
    period: { startDate: "2026-12-07", endDate: "2026-12-13" },
    sources: {},
    fetchedAt: "2026-12-14T12:00:00.000Z",
    ...extras,
  } as WhiteLabelClientReport;
}

describe("white-label share blank tabs", () => {
  it("treats skipped PromptWatch as a blank AI tab", () => {
    const skipped = report({
      promptwatch: {
        skipped: true,
        error: "Site not found in neo-pulse-seo-data catalog.",
      },
    });
    expect(shareAiVisibilityHasData(skipped.promptwatch)).toBe(false);
    expect(shareClientTabHasData(skipped, "ai")).toBe(false);
  });

  it("keeps AI when visibility, citations, or prompts have rows", () => {
    expect(
      shareClientTabHasData(
        report({ promptwatch: { success: true, visibilityPct: 12.4 } }),
        "ai",
      ),
    ).toBe(true);
    expect(
      shareClientTabHasData(
        report({
          promptwatch: {
            success: true,
            citedUrls: [
              {
                title: "Home",
                url: "https://nightdaydecor.com/",
                sourceType: "web",
                citations: 2,
                sharePct: 10,
                avgPosition: 1,
                domainRank: null,
                bestRank: null,
                worstRank: null,
              },
            ],
          },
        }),
        "ai",
      ),
    ).toBe(true);
  });

  it("keeps SEO when any inner SEO source has data, and hides SEO when every source is skipped", () => {
    expect(
      shareClientTabHasData(
        report({
          ndusLeads: { skipped: true },
          ga4: { success: true, totals: { sessions: 0, engagedSessions: 0, engagementRate: 0, averageSessionDurationSec: 0 } },
          gsc: { skipped: true },
          gbp: { skipped: true },
        }),
        "seo",
      ),
    ).toBe(true);
    expect(
      shareClientTabHasData(
        report({
          ndusLeads: { skipped: true },
          ga4: { skipped: true },
          gsc: { skipped: true },
          gbp: { skipped: true },
        }),
        "seo",
      ),
    ).toBe(false);
  });

  it("hides Local Grid with no scans and PPC with no Ads payload", () => {
    expect(shareLocalGridHasData({ skipped: true })).toBe(false);
    expect(shareLocalGridHasData({ success: true, scans: [] })).toBe(false);
    expect(sharePpcHasData({ skipped: true })).toBe(false);
    expect(sharePpcHasData({ error: "Google Ads data is unavailable for this period." })).toBe(false);
    expect(sharePpcHasData({ success: true, account: { impressions: 0, clicks: 0, costMicros: 0, ctr: 0, averageCpc: 0, conversions: 0, conversionsValue: 0 } })).toBe(true);
  });

  it("hides only blank share tabs and keeps every tab when the whole report is blank", () => {
    const mixed = report({
      promptwatch: { skipped: true, error: "Site not found in neo-pulse-seo-data catalog." },
      ndusLeads: { success: true, primary: { leads: 3, spam: 0, by_source: {}, by_form: {} } },
      ga4: { skipped: true },
      gsc: { skipped: true },
      localGrid: { skipped: true },
      ppc: { skipped: true },
    });
    expect(shareClientVisibleTabs(mixed).map((tab) => tab.id)).toEqual(["seo"]);

    const blank = report({
      promptwatch: { skipped: true },
      ndusLeads: { skipped: true },
      ga4: { skipped: true },
      gsc: { skipped: true },
      localGrid: { skipped: true },
      ppc: { skipped: true },
    });
    expect(shareClientVisibleTabs(blank).map((tab) => tab.id)).toEqual(["ai", "seo", "local-grid", "ppc"]);
  });

  it("wires blank-tab hiding on the client share page only", () => {
    const page = readFileSync(join(process.cwd(), "src/pages/WhiteLabelReportPage.tsx"), "utf8");
    const header = readFileSync(
      join(process.cwd(), "src/components/white-label-report/WhiteLabelReportHeader.tsx"),
      "utf8",
    );
    const pageLf = page.replace(/\r\n/g, "\n");
    expect(pageLf).toContain("shareClientVisibleTabs");
    expect(pageLf).toContain('const apiTab = !embedded\n    ? "all"');
    const widgets = readFileSync(
      join(process.cwd(), "src/components/white-label-report/report-widget-registry.tsx"),
      "utf8",
    );
    expect(widgets).toContain("hideBlankSections={hideBlank}");
    expect(widgets).toContain("shareAiVisibilityHasData");
    expect(widgets).toContain("shareLocalGridHasData");
    expect(widgets).toContain("sharePpcHasData");
    expect(header).toContain("tabs?:");
    expect(header).toContain("tabs ?? WHITE_LABEL_CLIENT_SHARE_TABS");
  });
});
