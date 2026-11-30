import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/competitor-research/competitor-report-openrouter", () => ({
  callOpenRouterChatCompletion: vi.fn(),
}));

vi.mock("@/lib/optimization-settings-storage", () => ({
  getResearchModel: () => "test-model",
}));

import { callOpenRouterChatCompletion } from "@/lib/competitor-research/competitor-report-openrouter";
import { parseCSV, parseCsvStaticText } from "@/lib/bulk/bulk-csv-parser";

const mockCall = vi.mocked(callOpenRouterChatCompletion);

function csvFile(): File {
  return new File(["keyword,title\ntest keyword,Test Title\n"], "rows.csv", {
    type: "text/csv",
  });
}

describe("parseCSV model JSON parsing", () => {
  beforeEach(() => {
    mockCall.mockReset();
  });

  it("returns rows for valid model JSON", async () => {
    mockCall.mockResolvedValue({
      raw: null,
      content: JSON.stringify({
        rows: [
          {
            keyword: "test keyword",
            title: "Test Title",
            entity: "Edmonton",
            sitemap_type: "post",
          },
        ],
      }),
    });

    await expect(parseCSV(csvFile(), "test-key", "test-model")).resolves.toEqual([
      {
        keyword: "test keyword",
        title: "Test Title",
        entity: "Edmonton",
        sitemap_type: "post",
      },
    ]);
  });

  it("throws a labeled error when the model does not return valid JSON", async () => {
    mockCall.mockResolvedValue({ raw: null, content: "not json at all" });

    await expect(parseCSV(csvFile(), "test-key", "test-model")).rejects.toThrow(
      "Invalid bulk CSV rows JSON: model did not return valid JSON.",
    );
  });

  it("throws a labeled error when rows is not an array", async () => {
    mockCall.mockResolvedValue({
      raw: null,
      content: JSON.stringify({ rows: "nope" }),
    });

    await expect(parseCSV(csvFile(), "test-key", "test-model")).rejects.toThrow(
      /Invalid bulk CSV rows JSON:/,
    );
  });

  it("throws a labeled error when a row is missing its title", async () => {
    mockCall.mockResolvedValue({
      raw: null,
      content: JSON.stringify({ rows: [{ keyword: "test keyword" }] }),
    });

    await expect(parseCSV(csvFile(), "test-key", "test-model")).rejects.toThrow(
      /Invalid bulk CSV rows JSON:/,
    );
  });

  it("throws a labeled error when a row field has the wrong type", async () => {
    mockCall.mockResolvedValue({
      raw: null,
      content: JSON.stringify({ rows: [{ keyword: 123, title: "Test Title" }] }),
    });

    await expect(parseCSV(csvFile(), "test-key", "test-model")).rejects.toThrow(
      /Invalid bulk CSV rows JSON:/,
    );
  });

  it("throws a labeled error when sitemap_type is not post or entity", async () => {
    mockCall.mockResolvedValue({
      raw: null,
      content: JSON.stringify({
        rows: [{ keyword: "test keyword", title: "Test Title", sitemap_type: "page" }],
      }),
    });

    await expect(parseCSV(csvFile(), "test-key", "test-model")).rejects.toThrow(
      /Invalid bulk CSV rows JSON:/,
    );
  });

  it("keeps the no-rows throw for a valid empty rows array", async () => {
    mockCall.mockResolvedValue({
      raw: null,
      content: JSON.stringify({ rows: [] }),
    });

    await expect(parseCSV(csvFile(), "test-key", "test-model")).rejects.toThrow(
      "OpenRouter returned no bulk rows",
    );
  });

  it("keeps the no-rows throw when every row has a blank keyword or title", async () => {
    mockCall.mockResolvedValue({
      raw: null,
      content: JSON.stringify({ rows: [{ keyword: "  ", title: "Test Title" }] }),
    });

    await expect(parseCSV(csvFile(), "test-key", "test-model")).rejects.toThrow(
      "OpenRouter returned no bulk rows",
    );
  });
});

describe("parseCsvStaticText title resolution", () => {
  it("uses the prompt column as the row title when no title column exists", () => {
    const csv = [
      'prompt,topics,type,intent,keyword,canada_monthly_searches',
      '"How do I use Google Search Console to find the searches that bring people to my site?","SEO","organic","informational","google search console",90500',
      '"What are Google AI Overviews and how do they change SEO?","AISEO, SEO","organic","informational","ai overviews",14800',
    ].join("\n");

    const rows = parseCsvStaticText(csv);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual({
      keyword: "google search console",
      title: "How Do I Use Google Search Console To Find The Searches That Bring People To My Site?",
    });
    expect(rows[1]).toEqual({
      keyword: "ai overviews",
      title: "What Are Google AI Overviews And How Do They Change SEO?",
    });
  });

  it("prefers an explicit title column over prompt even when prompt appears earlier", () => {
    const csv = [
      "prompt,title,keyword,target_slug",
      '"Prompt question?","Explicit Sheet Title","google search console","custom-slug"',
    ].join("\n");

    const rows = parseCsvStaticText(csv);
    expect(rows).toEqual([
      {
        keyword: "google search console",
        title: "Explicit Sheet Title",
        target_slug: "custom-slug",
      },
    ]);
  });

  it("falls back to Title Cased keyword when neither title nor prompt column exists", () => {
    const csv = ["keyword", "google business profile"].join("\n");
    const rows = parseCsvStaticText(csv);
    expect(rows).toEqual([
      {
        keyword: "google business profile",
        title: "Google Business Profile",
      },
    ]);
  });
});
