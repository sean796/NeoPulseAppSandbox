import { describe, expect, it } from "vitest";
import {
  buildFactCheckQueriesFromClaims,
  extractDfsGoogleSearchItems,
  formatDfsGoogleSearchEvidenceBlock,
} from "@/lib/content-generation/dfs-google-search-evidence";

describe("dfs-google-search-evidence", () => {
  it("extracts organic results, PAA, and featured snippets while excluding client host", () => {
    const dump = {
      tasks: [
        {
          result: [
            {
              items: [
                {
                  type: "featured_snippet",
                  description: "Cellular shades can reduce window heat loss by up to 40%.",
                },
                {
                  type: "organic",
                  rank_group: 1,
                  title: "Client Page",
                  url: "https://blindmagic.com/cellular-shades/",
                  description: "Should be excluded when excludeHost is blindmagic.com.",
                },
                {
                  type: "organic",
                  rank_group: 2,
                  title: "Energy.gov Window Attachments",
                  url: "https://www.energy.gov/energysaver/energy-efficient-window-coverings",
                  description: "Tightly installed cellular shades can reduce heat loss through windows by 40% or more.",
                },
                {
                  type: "people_also_ask",
                  items: [
                    {
                      title: "Do cellular shades really save energy?",
                      expanded_element: [
                        {
                          description: "Yes, honeycomb pockets trap air at the glass.",
                          url: "https://www.energy.gov/energysaver/energy-efficient-window-coverings",
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };

    const extracted = extractDfsGoogleSearchItems(dump, {
      maxResults: 5,
      excludeHost: "blindmagic.com",
    });

    expect(extracted.featuredSnippet).toContain("40%");
    expect(extracted.items).toHaveLength(1);
    expect(extracted.items[0]!.url).toBe(
      "https://www.energy.gov/energysaver/energy-efficient-window-coverings",
    );
    expect(extracted.paa).toHaveLength(1);
    expect(extracted.paa[0]!.question).toBe("Do cellular shades really save energy?");

    const block = formatDfsGoogleSearchEvidenceBlock("cellular shades heat loss", extracted);
    expect(block).toContain("FEATURED_SNIPPET:");
    expect(block).toContain("Energy.gov Window Attachments");
    expect(block).toContain("PEOPLE_ALSO_ASK:");
  });

  it("derives up to maxQueries deduped search queries from fact claims", () => {
    const queries = buildFactCheckQueriesFromClaims(
      [
        "Hunter Douglas Duette honeycomb shades reduce heat loss by up to 40% in winter.",
        "Standard cordless lift systems comply with Health Canada corded window covering regulations.",
        "Motorized PowerView Gen 3 uses Bluetooth and Gateway hub schedules.",
        "Faux wood blinds resist warping in high humidity bathrooms.",
        "Fifth claim should be capped when maxQueries is 4.",
      ],
      { keyword: "cellular shades", maxQueries: 4 },
    );

    expect(queries).toHaveLength(4);
    expect(queries[0]).toContain("Hunter Douglas Duette");
  });

  it("appends latestYear to each fact-check query once", () => {
    const queries = buildFactCheckQueriesFromClaims(
      ["Hunter Douglas Duette honeycomb shades reduce heat loss by up to 40% in winter."],
      { latestYear: 2026, maxQueries: 1 },
    );
    expect(queries).toHaveLength(1);
    expect(queries[0]).toMatch(/\b2026\b/);
    expect(queries[0]!.endsWith("2026")).toBe(true);
  });

  it("resolves google.com/goto organics to the breadcrumb destination and skips unusable Google URLs", () => {
    const dump = {
      tasks: [
        {
          result: [
            {
              items: [
                {
                  type: "organic",
                  rank_group: 1,
                  title: "CPP child rearing provision",
                  url: "https://google.com/goto?url=CAES_MASKED",
                  breadcrumb:
                    "https://www.canada.ca/en/services/benefits/publicpensions/cpp › child-rearing",
                  domain: "canada.ca",
                  description: "Official Service Canada guidance.",
                },
                {
                  type: "organic",
                  rank_group: 2,
                  title: "Bare Google",
                  url: "https://www.google.com/",
                  description: "Must never become a citation.",
                },
              ],
            },
          ],
        },
      ],
    };

    const extracted = extractDfsGoogleSearchItems(dump, { maxResults: 5 });
    expect(extracted.items).toHaveLength(1);
    expect(extracted.items[0]!.url).toBe(
      "https://www.canada.ca/en/services/benefits/publicpensions/cpp",
    );
    expect(extracted.items[0]!.url).not.toMatch(/google\.com/i);
  });
});
