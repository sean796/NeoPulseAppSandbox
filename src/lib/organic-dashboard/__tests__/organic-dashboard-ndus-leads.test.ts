import { describe, expect, it } from "vitest";
import {
  aggregateOrganicSeoLeadDays,
  buildNdusGbpLeadsSummary,
  buildNdusGbpLeadsTable,
  buildNdusLeadsSummary,
  sumGoogleBusinessSources,
  sumOrganicSeoSources,
} from "@/lib/organic-dashboard/organic-dashboard-ndus-leads";
import { buildOrganicDashboardViewModel } from "@/lib/organic-dashboard/organic-dashboard-view-model";
import { buildOrganicClientReportContent } from "@/lib/organic-dashboard/organic-client-report-content";

describe("sumOrganicSeoSources", () => {
  it("sums Google search only", () => {
    expect(
      sumOrganicSeoSources({
        google_organic: 7,
        google_ads: 50,
        other_search: 2,
        referral: 1,
        direct: 1,
        imported: 56,
      }),
    ).toBe(7);
  });

  it("returns 0 for empty or missing maps", () => {
    expect(sumOrganicSeoSources(undefined)).toBe(0);
    expect(sumOrganicSeoSources(null)).toBe(0);
    expect(sumOrganicSeoSources({})).toBe(0);
  });
});

describe("aggregateOrganicSeoLeadDays", () => {
  it("counts Google search only and drops other sources", () => {
    const out = aggregateOrganicSeoLeadDays([
      {
        by_source: { google_organic: 4, referral: 1 },
        by_form: { Contact: 5 },
        spam: 1,
      },
      {
        by_source: { google_organic: 2, google_ads: 8, imported: 3 },
        by_form: { Quote: 10 },
        spam: 0,
      },
    ]);
    expect(out.leads).toBe(6);
    expect(out.spam).toBe(1);
    expect(out.by_source).toEqual({ google_organic: 6 });
  });

  it("returns null summary when Google search leads are zero", () => {
    const summary = buildNdusLeadsSummary(
      {
        success: true,
        primary: {
          leads: 56,
          spam: 0,
          by_source: { imported: 56 },
          by_form: { Contact: 56 },
        },
      },
      false,
    );
    expect(summary).toBeNull();
  });

  it("renders both Organic Website Leads and Google Business Profile Leads tables in the client report for Blind Magic NDUS payload", () => {
    const vm = buildOrganicDashboardViewModel(
      {
        success: true,
        meta: {
          fetchedAt: "2026-11-26T19:00:00Z",
          primary: { startDate: "2026-10-28", endDate: "2026-11-26" },
          compare: { startDate: "2026-09-28", endDate: "2026-10-27" },
          reportStructure: "compare",
        },
        ndusLeads: {
          success: true,
          siteId: "8c9913df",
          siteName: "Blind Magic Window Coverings",
          siteUrl: "https://blindmagic.com/",
          primary: {
            leads: 12,
            spam: 0,
            by_source: { google_business: 7, google_organic: 2, direct: 2, referral: 1 },
            by_form: { Contact: 7 },
          },
          compare: {
            leads: 0,
            spam: 2,
            // PHP json_encode encodes empty associative arrays as []
            by_source: [] as unknown as Record<string, number>,
            by_form: [] as unknown as Record<string, number>,
          },
        },
      },
      { showCompare: true },
    );

    const content = buildOrganicClientReportContent({
      viewModel: vm,
      highlights: null,
      siteName: "Blind Magic",
      siteUrl: "https://blindmagic.com/",
      showCompare: true,
      preparedOn: "2026-11-26",
    });

    expect(content.showSeoLeadsSection).toBe(true);
    expect(content.seoLeadsDeckRows).toHaveLength(1);
    expect(content.seoLeadsDeckRows[0]!.label).toBe("Organic Website Leads");
    expect(content.seoLeadsDeckRows[0]!.later).toBe("2");

    expect(content.showGmbLeadsSection).toBe(true);
    expect(content.gmbLeadsDeckRows).toHaveLength(1);
    expect(content.gmbLeadsDeckRows[0]!.label).toBe("Google Business Profile Leads");
    expect(content.gmbLeadsDeckRows[0]!.later).toBe("7");
  });
});

describe("buildNdusLeadsSummary MoM", () => {
  it("computes lead delta percent against compare period", () => {
    const summary = buildNdusLeadsSummary(
      {
        success: true,
        siteName: "Shutter Spot",
        siteUrl: "https://shutterspot.com",
        labels: { google_organic: "Google search" },
        primary: {
          leads: 12,
          spam: 0,
          by_source: { google_organic: 8, direct: 4 },
          by_form: { Contact: 12 },
        },
        compare: {
          leads: 8,
          spam: 0,
          by_source: { google_organic: 5, direct: 3 },
          by_form: { Contact: 8 },
        },
      },
      true,
    );
    expect(summary).not.toBeNull();
    expect(summary!.leads).toBe(8);
    expect(summary!.compareLeads).toBe(5);
    expect(summary!.leadsDelta.deltaPercent).toBe(60);
    expect(summary!.leadsDelta.deltaPositive).toBe(true);
    expect(summary!.bySource[0]).toMatchObject({
      key: "google_organic",
      label: "Google search",
      count: 8,
    });
  });

  it("omits compare when showCompare is false", () => {
    const summary = buildNdusLeadsSummary(
      {
        success: true,
        primary: {
          leads: 3,
          spam: 0,
          by_source: { google_organic: 3 },
          by_form: {},
        },
        compare: {
          leads: 1,
          spam: 0,
          by_source: { google_organic: 1 },
          by_form: {},
        },
      },
      false,
    );
    expect(summary!.compareLeads).toBeNull();
    expect(summary!.leadsDelta.deltaPercent).toBeNull();
  });
});

describe("buildNdusGbpLeadsSummary (Google Business Profile leads from NDUS)", () => {
  it("extracts google_business leads into their own summary and table without GBP OAuth", () => {
    expect(sumGoogleBusinessSources({ google_organic: 2, google_business: 7, direct: 2 })).toBe(7);
    const summary = buildNdusGbpLeadsSummary(
      {
        success: true,
        siteName: "Blind Magic",
        siteUrl: "https://blindmagic.com",
        labels: { google_business: "Google Business Profile", google_organic: "Google search" },
        primary: {
          leads: 11,
          spam: 0,
          by_source: { google_organic: 2, google_business: 7, direct: 2 },
          by_form: { Contact: 11 },
        },
        compare: {
          leads: 6,
          spam: 0,
          by_source: { google_organic: 2, google_business: 4 },
          by_form: { Contact: 6 },
        },
      },
      true,
    );
    expect(summary).not.toBeNull();
    expect(summary!.leads).toBe(7);
    expect(summary!.compareLeads).toBe(4);
    expect(summary!.leadsDelta.deltaPercent).toBe(75);
    expect(summary!.leadsDelta.deltaPositive).toBe(true);
    const table = buildNdusGbpLeadsTable(summary, true);
    expect(table).toHaveLength(1);
    expect(table[0]!.label).toBe("Google Business Profile Leads");
    expect(table[0]!.current).toBe("7");
    expect(table[0]!.previous).toBe("4");
  });

  it("returns null when google_business leads are zero", () => {
    const summary = buildNdusGbpLeadsSummary(
      {
        success: true,
        primary: {
          leads: 5,
          spam: 0,
          by_source: { google_organic: 5 },
          by_form: {},
        },
      },
      true,
    );
    expect(summary).toBeNull();
  });

  it("renders both Organic Website Leads and Google Business Profile Leads tables in the client report for Blind Magic NDUS payload", () => {
    const vm = buildOrganicDashboardViewModel(
      {
        success: true,
        meta: {
          fetchedAt: "2026-11-26T19:00:00Z",
          primary: { startDate: "2026-10-28", endDate: "2026-11-26" },
          compare: { startDate: "2026-09-28", endDate: "2026-10-27" },
          reportStructure: "compare",
        },
        ndusLeads: {
          success: true,
          siteId: "8c9913df",
          siteName: "Blind Magic Window Coverings",
          siteUrl: "https://blindmagic.com/",
          primary: {
            leads: 12,
            spam: 0,
            by_source: { google_business: 7, google_organic: 2, direct: 2, referral: 1 },
            by_form: { Contact: 7 },
          },
          compare: {
            leads: 0,
            spam: 2,
            // PHP json_encode encodes empty associative arrays as []
            by_source: [] as unknown as Record<string, number>,
            by_form: [] as unknown as Record<string, number>,
          },
        },
      },
      { showCompare: true },
    );

    const content = buildOrganicClientReportContent({
      viewModel: vm,
      highlights: null,
      siteName: "Blind Magic",
      siteUrl: "https://blindmagic.com/",
      showCompare: true,
      preparedOn: "2026-11-26",
    });

    expect(content.showSeoLeadsSection).toBe(true);
    expect(content.seoLeadsDeckRows).toHaveLength(1);
    expect(content.seoLeadsDeckRows[0]!.label).toBe("Organic Website Leads");
    expect(content.seoLeadsDeckRows[0]!.later).toBe("2");

    expect(content.showGmbLeadsSection).toBe(true);
    expect(content.gmbLeadsDeckRows).toHaveLength(1);
    expect(content.gmbLeadsDeckRows[0]!.label).toBe("Google Business Profile Leads");
    expect(content.gmbLeadsDeckRows[0]!.later).toBe("7");
  });
});
