import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { WhiteLabelClientReport } from "@/lib/white-label-report/white-label-report-types";
import {
  clientReportCoversRequest,
  clientReportMatchesRequest,
  reportingSplashVisible,
} from "@/lib/white-label-report/white-label-report-cover";

function reportForSite(
  id: string,
  slug: string,
  extras: Partial<WhiteLabelClientReport> = {},
): WhiteLabelClientReport {
  return {
    ok: true,
    site: {
      id,
      name: slug,
      siteUrl: `https://${slug}.example`,
      slug,
      clientLogoUrl: null,
    },
    period: { startDate: "2026-11-26", endDate: "2026-12-02" },
    promptwatch: { skipped: true },
    sources: {},
    fetchedAt: "2026-12-02T12:00:00.000Z",
    ...extras,
  } as WhiteLabelClientReport;
}

describe("white-label-report-cover", () => {
  it("matches by site id when provided", () => {
    const report = reportForSite("site-a", "alpha");
    expect(clientReportMatchesRequest(report, { siteId: "site-a" })).toBe(true);
    expect(clientReportMatchesRequest(report, { siteId: "site-b" })).toBe(false);
  });

  it("matches by slug when site id is empty", () => {
    const report = reportForSite("site-a", "alpha");
    expect(clientReportMatchesRequest(report, { clientSlug: "alpha" })).toBe(true);
    expect(clientReportMatchesRequest(report, { clientSlug: "beta" })).toBe(false);
  });

  it("does not let another site cover the active tab", () => {
    const stale = reportForSite("site-a", "alpha");
    expect(
      clientReportCoversRequest(stale, "ai", { siteId: "site-b", clientSlug: "beta" }),
    ).toBe(false);
    expect(
      clientReportCoversRequest(stale, "ai", { siteId: "site-a", clientSlug: "alpha" }),
    ).toBe(true);
  });

  it("shows splash while loading when stale report is for another site", () => {
    const stale = reportForSite("site-a", "alpha");
    expect(
      reportingSplashVisible({
        loading: true,
        isAccounts: false,
        accountsOverview: null,
        clientReport: stale,
        activeTab: "ai",
        identity: { siteId: "site-b", clientSlug: "beta" },
      }),
    ).toBe(true);
  });

  it("hides splash when loading same-site report that already covers the tab", () => {
    const same = reportForSite("site-a", "alpha");
    expect(
      reportingSplashVisible({
        loading: true,
        isAccounts: false,
        accountsOverview: null,
        clientReport: same,
        activeTab: "ai",
        identity: { siteId: "site-a", clientSlug: "alpha" },
      }),
    ).toBe(false);
  });

  it("shows splash on the share-link local-grid tab until the scan payload loads", () => {
    expect(
      reportingSplashVisible({
        loading: true,
        isAccounts: false,
        accountsOverview: null,
        clientReport: null,
        activeTab: "local-grid",
        identity: { siteId: "site-a", clientSlug: "alpha" },
      }),
    ).toBe(true);
  });

  it("shows splash for accounts when overview is null while loading", () => {
    expect(
      reportingSplashVisible({
        loading: true,
        isAccounts: true,
        accountsOverview: null,
        clientReport: null,
        activeTab: "ai",
        identity: {},
      }),
    ).toBe(true);
  });
});

describe("WhiteLabelReportPage site-switch splash wiring", () => {
  it("clears mismatched client report on cache miss and uses identity cover helpers", () => {
    const page = readFileSync(join(process.cwd(), "src/pages/WhiteLabelReportPage.tsx"), "utf8");
    expect(page).toContain("clientReportMatchesRequest");
    expect(page).toContain("clientReportCoversRequest");
    expect(page).toContain("reportingSplashVisible");
    expect(page).toContain(
      "clientReportMatchesRequest(prev, { siteId, clientSlug }) ? prev : null",
    );
    expect(page).toContain("setAccountsOverview(null)");
    expect(page).toContain("ReportingStudioSplashOverlay");
  });
});
