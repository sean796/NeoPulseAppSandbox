import { createElement } from "react";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { StudioLeftDockFrame } from "../StudioLeftDockFrame";

describe("StudioLeftDockFrame", () => {
  it("renders row1 site and sitemap content in the first band", () => {
    const html = renderToStaticMarkup(
      createElement(StudioLeftDockFrame, {
        ariaLabel: "Test dock",
        row1: createElement(
          "div",
          { "data-testid": "inline-row" },
          createElement("span", { "data-testid": "site-console" }, "Connected site"),
          createElement("span", { "data-testid": "sitemap-source" }, "Posts"),
        ),
        row2: createElement("div", null, "Search"),
        row4: createElement("div", null, "Count"),
        children: createElement("ul", null),
      }),
    );

    expect(html).toContain('aria-label="Test dock"');
    expect(html).toContain('data-testid="inline-row"');
    expect(html).toContain('data-testid="site-console"');
    expect(html).toContain('data-testid="sitemap-source"');
    const siteIdx = html.indexOf('data-testid="site-console"');
    const row1Idx = html.indexOf('data-testid="sitemap-source"');
    expect(siteIdx).toBeGreaterThanOrEqual(0);
    expect(row1Idx).toBeGreaterThan(siteIdx);
  });

  it("places Posts and Search side by side with Search at 70%", () => {
    const html = renderToStaticMarkup(
      createElement(StudioLeftDockFrame, {
        ariaLabel: "Test dock",
        row1: createElement("div", null, "Posts"),
        row2: createElement("div", null, "Search"),
        row4: createElement("div", null, "Count"),
        children: createElement("ul", null),
      }),
    );

    expect(html).toContain("w-[30%]");
    expect(html).toContain("flex-[0_0_70%]");
    expect(html).toContain("Posts");
    expect(html).toContain("Search");
  });
});
