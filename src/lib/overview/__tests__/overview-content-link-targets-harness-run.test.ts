import { describe, expect, it } from "vitest";
import {
  alignLinkTargetsPlanToBlueprintTitles,
  buildLinkTargetQueries,
  buildLinkTargetsPlanFromMatches,
  linkRowsToCatalogItems,
} from "@/lib/overview/overview-content-link-targets-harness-run";

describe("overview-content-link-targets-harness-run", () => {
  const catalog = linkRowsToCatalogItems([
    {
      id: 1,
      slug: "powerview",
      title: "PowerView Automation",
      excerpt: "",
      link: "https://example.com/operating-systems/powerview-automation/",
      date_gmt: "",
      postType: "page",
    },
    {
      id: 2,
      slug: "motorized",
      title: "Motorized Blinds Vs Manual",
      excerpt: "",
      link: "https://example.com/blog/motorized-blinds-vs-manual/",
      date_gmt: "",
      postType: "post",
    },
  ]);

  it("builds five distinct queries per section plus one global page query", () => {
    const queries = buildLinkTargetQueries({
      primaryKeyword: "Smart Blinds",
      bodySectionTitles: ["Upgrade Your Home", "Compare Features"],
    });
    expect(queries.filter((q) => q.id.startsWith("section-0-")).length).toBe(5);
    expect(queries.some((q) => q.id === "section-0-page-a")).toBe(true);
    expect(queries.some((q) => q.id === "section-0-page-b")).toBe(true);
    expect(queries.some((q) => q.id === "section-0-blog-a")).toBe(true);
    expect(queries.some((q) => q.id === "section-0-blog-b")).toBe(true);
    expect(queries.some((q) => q.id === "section-0-page-c")).toBe(true);
    expect(queries.some((q) => q.id === "global-page")).toBe(true);
    expect(queries.find((q) => q.id === "section-0-blog-a")?.bucket).toBe("BLOG");
    expect(queries.find((q) => q.id === "global-page")?.query).toBe("Smart Blinds");
    expect(queries.some((q) => q.query.includes("product service"))).toBe(false);
    expect(queries.length).toBe(11);
  });

  it("orders queries round-robin so every section gets page-a and blog-a before any 3rd pick", () => {
    const queries = buildLinkTargetQueries({
      primaryKeyword: "Smart Blinds",
      bodySectionTitles: ["Upgrade Your Home", "Compare Features", "Cost Factors"],
    });
    const ids = queries.map((q) => q.id);
    expect(ids.slice(0, 3)).toEqual([
      "section-0-page-a",
      "section-1-page-a",
      "section-2-page-a",
    ]);
    expect(ids.slice(3, 6)).toEqual([
      "section-0-blog-a",
      "section-1-blog-a",
      "section-2-blog-a",
    ]);
    expect(ids.indexOf("section-0-page-b")).toBeGreaterThan(ids.indexOf("section-2-blog-a"));
  });

  it("aligns plan sectionHints from checklist titles onto blueprint titles", () => {
    const plan = {
      pageTargets: [
        {
          url: "https://example.com/operating-systems/powerview-automation/",
          title: "PowerView Automation",
          query: "Upgrade Your Home",
          sectionHints: ["Upgrade Your Home!"],
          suggestedAnchor: "PowerView Automation",
        },
      ],
      blogTargets: [
        {
          url: "https://example.com/blog/motorized-blinds-vs-manual/",
          title: "Motorized Blinds Vs Manual",
          query: "Compare Features",
          sectionHints: ["Compare Features"],
          suggestedAnchor: "Motorized Blinds",
        },
      ],
    };
    const aligned = alignLinkTargetsPlanToBlueprintTitles(
      plan,
      ["Upgrade Your Home!", "Compare Features"],
      ["Upgrade your home with PowerView", "Compare motorized features"],
    );
    expect(aligned.pageTargets[0]?.sectionHints).toEqual([
      "Upgrade your home with PowerView",
    ]);
    expect(aligned.blogTargets[0]?.sectionHints).toEqual([
      "Compare motorized features",
    ]);
  });

  it("builds plan from intent match URLs by bucket", () => {
    const queries = buildLinkTargetQueries({
      primaryKeyword: "Smart Blinds",
      bodySectionTitles: ["Upgrade Your Home"],
    });
    const urlByQueryId = new Map<string, string>([
      ["section-0-page-a", "https://example.com/operating-systems/powerview-automation/"],
      ["section-0-blog-a", "https://example.com/blog/motorized-blinds-vs-manual/"],
    ]);
    const plan = buildLinkTargetsPlanFromMatches({ catalog, queries, urlByQueryId });
    expect(plan.pageTargets.length).toBe(1);
    expect(plan.blogTargets.length).toBe(1);
    expect(plan.pageTargets[0]?.suggestedAnchor).toBe("PowerView Automation");
  });

  it("maps a blog-only match URL into blogTargets", () => {
    const queries = buildLinkTargetQueries({
      primaryKeyword: "Smart Blinds",
      bodySectionTitles: ["Compare Features"],
    });
    const urlByQueryId = new Map<string, string>([
      ["section-0-blog-a", "https://example.com/blog/motorized-blinds-vs-manual/"],
    ]);
    const plan = buildLinkTargetsPlanFromMatches({ catalog, queries, urlByQueryId });
    expect(plan.blogTargets).toHaveLength(1);
    expect(plan.blogTargets[0]?.url).toContain("/blog/motorized-blinds-vs-manual/");
  });
});
