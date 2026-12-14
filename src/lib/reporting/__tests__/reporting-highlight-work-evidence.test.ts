import { afterEach, describe, expect, it, vi } from "vitest";
import {
  fetchHighlightWorkEvidence,
  formatHighlightWorkEvidenceText,
} from "@/lib/reporting/reporting-highlight-work-evidence";

const EVIDENCE = {
  ok: true,
  multimediaPages: [
    {
      path: "/gallery",
      clicks: 40,
      impressions: 1200,
      ctr: 0.033,
      position: 8.2,
      ga4Views: 90,
      videoCount: 1,
      imageCount: 12,
      gallery: true,
    },
  ],
  schemaPages: [
    {
      path: "/duette",
      clicks: 22,
      impressions: 800,
      ctr: 0.027,
      position: 6.4,
      schemaTypes: ["FAQPage", "Product"],
    },
  ],
  multimediaTotals: {
    pageCount: 1,
    clicks: 40,
    impressions: 1200,
    ctr: 0.033,
    position: 8.2,
    ga4Views: 90,
  },
  schemaTotals: {
    pageCount: 1,
    clicks: 22,
    impressions: 800,
    ctr: 0.027,
    position: 6.4,
    ga4Views: 0,
  },
};

describe("highlight work evidence", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("formats named multimedia and schema pages with page stats", () => {
    const text = formatHighlightWorkEvidenceText(EVIDENCE, ["multimedia", "schema"]);
    expect(text).toContain("/gallery");
    expect(text).toContain("GSC clicks 40");
    expect(text).toContain("/duette");
    expect(text).toContain("schema FAQPage, Product");
    expect(text).toContain("Use only these named pages and these page stats");
  });

  it("fails when multimedia evidence has no live pages", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ ok: true, multimediaPages: [], schemaPages: EVIDENCE.schemaPages }),
      })),
    );
    await expect(fetchHighlightWorkEvidence("site-1", ["multimedia"])).rejects.toThrow(
      "No live multimedia pages were found for this site.",
    );
  });

  it("fails when the Hub cannot read live pages", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: false,
        json: async () => ({ ok: false, error: "Could not read live page HTML for this site." }),
      })),
    );
    await expect(fetchHighlightWorkEvidence("site-1", ["schema"])).rejects.toThrow(
      "Could not read live page HTML for this site.",
    );
  });
});
