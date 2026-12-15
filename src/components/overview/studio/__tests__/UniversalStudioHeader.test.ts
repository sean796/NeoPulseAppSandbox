import { createElement } from "react";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { UniversalStudioHeader } from "../UniversalStudioHeader";

describe("UniversalStudioHeader", () => {
  it("renders document top bar with URL and Band 2 when filters & actions are provided", () => {
    const html = renderToStaticMarkup(
      createElement(UniversalStudioHeader, {
        studioEditorMode: "creator",
        onStudioEditorModeChange: () => {},
        activeUrl: "https://example.com/blog/great-post",
        publicUrl: "https://example.com/blog/great-post",
        urlDisplayLabel: "/blog/great-post",
        filters: createElement("div", { id: "test-filters" }, "Filters Area"),
        actions: createElement("div", { id: "test-actions" }, "Actions Area"),
        drawerContent: createElement("div", { id: "drawer-body" }, "Drawer Details"),
      }),
    );

    expect(html).toContain('aria-label="Document bar"');
    expect(html).not.toContain("Creator Studio");
    expect(html).not.toContain('aria-label="Studio module mode"');
    expect(html).toContain('href="https://example.com/blog/great-post"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('/blog/great-post');
    expect(html).not.toContain("Details Drawer");

    expect(html).toContain("Filters Area");
    expect(html).toContain("Actions Area");
    expect(html).not.toContain("Drawer Details");
  });

  it("keeps rounded-none on the path field chrome (not candy buttons)", () => {
    const html = renderToStaticMarkup(
      createElement(UniversalStudioHeader, {
        studioEditorMode: "creator",
        onStudioEditorModeChange: () => {},
        activeUrl: "https://example.com/blog/square-test",
        drawerContent: createElement("div", null, "Open Drawer"),
      }),
    );

    expect(html).toContain("rounded-none");
    expect(html).not.toContain("Open Drawer");
  });

  it("handles empty / no URL gracefully with disabled placeholder", () => {
    const html = renderToStaticMarkup(
      createElement(UniversalStudioHeader, {
      }),
    );

    expect(html).toContain("No active URL");
    expect(html).toContain('aria-label="Document bar"');
  });

  it("keeps fixed h-11 Band 1, flat chrome, and black URL field (WP document bar)", () => {
    const html = renderToStaticMarkup(
      createElement(UniversalStudioHeader, {
        studioEditorMode: "creator",
        onStudioEditorModeChange: () => {},
        activeUrl: "https://example.com",
        filters: createElement("div", null, "Filters"),
      }),
    );

    expect(html).toContain("h-11");
    expect(html).toContain("min-h-11");
    expect(html).toContain("bg-ui-field");
    expect(html).toContain("bg-black");
    expect(html).not.toContain("border-white/5");
    expect(html).not.toContain("border-white/10");
  });

  it("omits Band 2 when filters and actions are empty", () => {
    const html = renderToStaticMarkup(
      createElement(UniversalStudioHeader, {
        studioEditorMode: "creator",
        onStudioEditorModeChange: () => {},
        activeUrl: "https://example.com",
      }),
    );

    expect(html).not.toContain('id="universal-studio-band-2-filters"');
    expect(html).not.toContain('aria-label="Download prompt log"');
  });

  it("renders Band 1 titleActions on the grey bar right without forcing Band 2", () => {
    const html = renderToStaticMarkup(
      createElement(UniversalStudioHeader, {
        activeUrl: "https://example.com/blog/x",
        titleActions: createElement("button", { "aria-label": "Auto SEO (3)", type: "button" }, "seo"),
      }),
    );

    expect(html).toContain('aria-label="Auto SEO (3)"');
    expect(html).toContain("/blog/x");
    expect(html).toContain("bg-ui-field");
    expect(html).not.toContain('id="universal-studio-band-2-filters"');
  });

  it("supports band1Left override and hideDetailsPortal", () => {
    const html = renderToStaticMarkup(
      createElement(UniversalStudioHeader, {
        band1Left: createElement("div", { "data-band1": "custom" }, "/tasks"),
        hideDetailsPortal: true,
        filters: createElement("div", null, "Views"),
      }),
    );

    expect(html).toContain("/tasks");
    expect(html).toContain("Views");
    expect(html).not.toContain("No active URL");
    expect(html).not.toContain('aria-label="Download prompt log"');
  });

  it("renders band1Start as a separate slot to the left of the live URL pill", () => {
    const html = renderToStaticMarkup(
      createElement(UniversalStudioHeader, {
        band1Start: createElement("button", { type: "button", "data-site-picker": "true" }, "Blinds West"),
        activeUrl: "https://blindswest.ca/blog/french-door-blinds/",
        urlDisplayLabel: "/blog/french-door-blinds/",
      }),
    );

    const siteIdx = html.indexOf('data-site-picker="true"');
    const urlIdx = html.indexOf("/blog/french-door-blinds/");
    expect(siteIdx).toBeGreaterThanOrEqual(0);
    expect(urlIdx).toBeGreaterThan(siteIdx);
  });
});
