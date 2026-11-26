import { describe, expect, it } from "vitest";
import type { CSVRow } from "@/lib/bulk/bulk-csv-parser";
import { enrichCsvRowsFromSheet } from "@/lib/bulk/bulk-csv-enrich";

describe("enrichCsvRowsFromSheet", () => {
  it("keeps sheet titles, slugs, destination URLs, and meta as-is", async () => {
    const rows: CSVRow[] = [
      {
        keyword: "builder blinds Edmonton",
        title: "Blinds For Edmonton Builders And Multi-Family Projects",
        target_slug: "edmonton-builder-blinds",
        destination_url: "https://blindmagic.com/blog/edmonton-builder-blinds/",
        meta_description: "Blind Magic Window Coverings supplies blinds for Edmonton builders.",
        sitemap_type: "post",
      },
      {
        keyword: "custom blinds near sherwood park",
        title: "Custom Blinds Near Sherwood Park, AB",
        entity: "Sherwood Park, AB",
        sitemap_type: "entity",
        target_slug: "custom-blinds-sherwood-park",
      },
    ];
    const out = await enrichCsvRowsFromSheet(rows, {
      apiKey: "key",
      model: "test-model",
      siteName: "Blind Magic",
      gridLocations: ["Sherwood Park, AB"],
    });
    expect(out[0]?.title).toBe("Blinds For Edmonton Builders And Multi-Family Projects");
    expect(out[0]?.target_slug).toBe("edmonton-builder-blinds");
    expect(out[0]?.destination_url).toBe("https://blindmagic.com/blog/edmonton-builder-blinds/");
    expect(out[0]?.meta_description).toBe(
      "Blind Magic Window Coverings supplies blinds for Edmonton builders.",
    );
    expect(out[1]?.title).toBe("Custom Blinds Near Sherwood Park, AB");
    expect(out[1]?.target_slug).toBe("custom-blinds-sherwood-park");
  });
});
