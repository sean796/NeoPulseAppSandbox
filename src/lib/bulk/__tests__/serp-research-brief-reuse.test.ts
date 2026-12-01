import { describe, expect, it, vi } from "vitest";
import {
  normalizeSeoContentBrief,
  parseSeoContentBriefFromRow,
} from "@/lib/bulk/serp-research-brief-artifact";
import { downloadFieldsFromInventoryRow } from "@/lib/overview/overview-inventory-seo-fields";
import type { SitePostInventoryRow } from "@/lib/wordpress-api/types";
import type { OverviewRow } from "@/components/overview/overview-meta-row-types";

vi.mock("@/hooks/content-optimization/bulk-seo-extra-text-fast-path", () => ({
  lookupOverviewInventoryHitForUrl: vi.fn(),
}));

import { lookupOverviewInventoryHitForUrl } from "@/hooks/content-optimization/bulk-seo-extra-text-fast-path";
import { overviewStudioRowFromWarmInventory } from "@/lib/overview/overview-studio-row-inventory-merge";

const mockedLookup = vi.mocked(lookupOverviewInventoryHitForUrl);

describe("WordPress seo_research brief reuse", () => {
  it("parseSeoContentBriefFromRow accepts WP-saved primary_keyword JSON", () => {
    const wpJson = JSON.stringify({
      primary_keyword: "what to expect from professional window blinds repair services",
      title: "What To Expect From Professional Window Blinds Repair Services",
      generatedAt: "2026-12-01T22:03:43.196Z",
      post_link: "https://intheshadeflorida.com/blog/window-blinds-repair-services/",
      optimizedMeta: {
        neo_pulse_seo_title: "What To Expect From Professional Window Blinds Repair Services",
        neo_pulse_seo_description: "Restore smooth operation and extend the life of your window coverings.",
        neo_pulse_seo_focus_keyword: "what to expect from professional window blinds repair services",
      },
      faq_entries: [{ question: "Repair or replace?", answer: "Repair when hardware is sound." }],
    });

    const brief = parseSeoContentBriefFromRow({ seo_research: wpJson });
    expect(brief).not.toBeNull();
    expect(brief!.focusKeyword).toBe(
      "what to expect from professional window blinds repair services",
    );
    expect(brief!.pageUrl).toContain("window-blinds-repair-services");
    expect(brief!.dataforseo).toBeTruthy();
    expect(brief!.gsc).toBeTruthy();
    expect(brief!.semrush).toBeTruthy();
  });

  it("normalizeSeoContentBrief keeps camelCase Creator Studio briefs intact", () => {
    const brief = normalizeSeoContentBrief({
      version: 1,
      generatedAt: "2026-01-01T00:00:00.000Z",
      focusKeyword: "hunter douglas blinds",
      pageUrl: "https://example.com/blinds/",
      dataforseo: {
        seedKeyword: "hunter douglas blinds",
        organic: [{ title: "Example", url: "https://example.com" }],
        peopleAlsoAsk: [],
        peopleAlsoSearchPhrases: [],
        relatedSearches: ["blinds near me"],
        refinementChips: [],
        popularProducts: [],
      },
      gsc: { pageUrl: "https://example.com/blinds/", queries: ["blinds"] },
      semrush: {
        urlOrganicKeywords: ["blinds"],
        phraseRelatedKeywords: [],
        urlOrganicUrls: [],
        phraseRelatedUrls: [],
        phraseOrganicUrls: [],
        externalSemrushUrls: [],
      },
    });
    expect(brief?.focusKeyword).toBe("hunter douglas blinds");
    expect(brief?.dataforseo.relatedSearches).toEqual(["blinds near me"]);
  });

  it("downloadFieldsFromInventoryRow reads seo_research and date_modifier from acf and neo_pulse_fields", () => {
    const row: SitePostInventoryRow = {
      id: 6176,
      slug: "window-blinds-repair-services",
      url: "https://intheshadeflorida.com/blog/window-blinds-repair-services/",
      date_gmt: "2024-01-01T00:00:00",
      status: "publish",
      fields: {
        title: "What To Expect From Professional Window Blinds Repair Services",
        meta: "",
        keyword: "what to expect from professional window blinds repair services",
      },
      acf: {
        date_modifier: "2026-12-01",
      },
      neo_pulse_fields: {
        seo_research: JSON.stringify({
          primary_keyword: "what to expect from professional window blinds repair services",
          title: "What To Expect From Professional Window Blinds Repair Services",
        }),
        faq: '<script type="application/ld+json">{"@type":"FAQPage"}</script>',
        keyword_focus: "what to expect from professional window blinds repair services",
      },
    };

    const fields = downloadFieldsFromInventoryRow(row);
    expect(fields.dateModifier).toBe("2026-12-01");
    expect(fields.seoResearch).toContain("primary_keyword");
    expect(fields.focusKeyword).toContain("window blinds repair");
    expect(fields.faq).toContain("FAQPage");
  });

  it("overviewStudioRowFromWarmInventory hydrates seoResearch and dateModifier onto the studio row", () => {
    mockedLookup.mockReturnValue({
      row: {
        id: 6176,
        slug: "window-blinds-repair-services",
        url: "https://intheshadeflorida.com/blog/window-blinds-repair-services/",
        date_gmt: "2024-01-01T00:00:00",
        status: "publish",
        fields: {
          title: "What To Expect From Professional Window Blinds Repair Services",
          meta: "",
          keyword: "what to expect from professional window blinds repair services",
          content: "<p>Body</p>",
        },
        acf: {
          seo_research: JSON.stringify({
            primary_keyword: "what to expect from professional window blinds repair services",
          }),
          date_modifier: "2026-12-01",
          keyword_focus: "what to expect from professional window blinds repair services",
        },
      },
      subtype: "post",
    } as never);

    const row: OverviewRow = {
      url: "https://intheshadeflorida.com/blog/window-blinds-repair-services/",
      title: "",
      metaDescription: "",
      status: "idle",
      aiTitle: "",
      aiMeta: "",
    };

    const merged = overviewStudioRowFromWarmInventory(
      row,
      {
        id: "site-1",
        name: "In The Shade",
        siteUrl: "https://intheshadeflorida.com",
        username: "u",
        appPassword: "p",
        connectedAt: 0,
      },
      "posts",
    );

    expect(merged.seoResearch).toContain("primary_keyword");
    expect(merged.dateModifier).toBe("2026-12-01");
    expect(merged.focusKeyword).toContain("window blinds repair");
    expect(merged.title).toContain("Window Blinds Repair");
  });
});
