import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildPostMarkdownAcfSeoFaqBundle } from "@/lib/content-generation/bulk-post-fields-seo-bundle";
import {
  appendFaqSectionToPostHtml,
  FLO_FAQ_CLASS,
} from "@/lib/overview/overview-blog-faq-append";
import type { WordPressSite } from "@/components/integrations/types";

vi.mock("@/lib/content-generation/bulk-faq-in-context", () => ({
  generateBulkFaqEntriesInContext: vi.fn(),
  napLocationsFromSite: vi.fn(() => []),
}));

import { generateBulkFaqEntriesInContext } from "@/lib/content-generation/bulk-faq-in-context";

const site = { id: "s1", siteUrl: "https://example.com" } as WordPressSite;

describe("buildPostMarkdownAcfSeoFaqBundle forceRegenerateFaq", () => {
  beforeEach(() => {
    vi.mocked(generateBulkFaqEntriesInContext).mockReset();
  });

  it("skips enrichedRow.faq when forceRegenerateFaq is true and emits open-accordion FAQ", async () => {
    vi.mocked(generateBulkFaqEntriesInContext).mockResolvedValue([
      { question: "Fresh Q1?", answer: "Fresh A1." },
      { question: "Fresh Q2?", answer: "Fresh A2." },
    ]);

    const bundle = await buildPostMarkdownAcfSeoFaqBundle({
      preBlogSkeleton: { primary_keyword: "solar" },
      markdownContent: "# Solar article body",
      enrichedRow: {
        title: "Solar",
        keyword: "solar",
        faq: "Q: Old question?\nA: Old answer.",
      } as import("@/lib/bulk/bulk-csv-parser").CSVRow,
      keywordData: {
        keyword: "solar",
        searchVolume: 100,
        difficulty: 10,
        cpc: 1,
        competition: "LOW",
        intent: "informational",
        relatedKeywords: [],
        serpFeatures: [],
      },
      blueprintTitle: "Solar",
      excerpt: "Meta",
      site,
      postTitle: "Solar",
      primaryKw: "solar",
      rankMeta: {},
      openRouterApiKey: "test-key",
      placeholderPostUrl: "https://example.com/solar/",
      forceRegenerateFaq: true,
    });

    expect(generateBulkFaqEntriesInContext).toHaveBeenCalled();
    expect(bundle?.faqEntries?.[0]?.question).toBe("Fresh Q1?");
    expect(bundle?.faqForAcf).toContain("application/ld+json");

    const appended = appendFaqSectionToPostHtml({
      sourceHtml: "<h2>Answer</h2><p>Direct answer.</p>",
      entries: bundle?.faqEntries ?? [],
      introParagraph: "",
    });
    expect(appended?.html.toLowerCase()).toContain(`class="${FLO_FAQ_CLASS}"`);
    expect(appended?.html).toContain("<details open>");
    expect(appended?.html).toContain("<summary><h3>Fresh Q1?</h3></summary>");
    expect(appended?.html).not.toContain("<table");
  });
});
