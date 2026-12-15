import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  applyPassageH3Titles,
  extractPassageH3Hits,
  rewritePassageH3Headings,
} from "@/lib/overview/overview-blog-passage-h3";
import { rewriteBlogPassageSection } from "@/lib/overview/overview-blog-passage-sections";

vi.mock("@/lib/openrouter-agent-category-api", () => ({
  callAgentCategoryOpenRouterChat: vi.fn(),
}));

import { callAgentCategoryOpenRouterChat } from "@/lib/openrouter-agent-category-api";

beforeEach(() => {
  vi.mocked(callAgentCategoryOpenRouterChat).mockReset();
});

describe("passage H3 extract/apply", () => {
  it("extracts H3 titles in document order", () => {
    const html =
      "<p>Lead.</p><h3 id=\"a\">First Sub</h3><p>A.</p><h3>Second Sub</h3><p>B.</p>";
    expect(extractPassageH3Hits(html).map((h) => h.title)).toEqual([
      "First Sub",
      "Second Sub",
    ]);
  });

  it("applies new titles while keeping open-tag attributes", () => {
    const html = '<h3 id="keep" class="x">Old One</h3><p>Body</p><h3>Old Two</h3>';
    const next = applyPassageH3Titles(html, ["New One", "New Two"]);
    expect(next).toContain('<h3 id="keep" class="x">New One</h3>');
    expect(next).toContain("<h3>New Two</h3>");
    expect(next).toContain("<p>Body</p>");
  });

  it("fails when the section has no H3s", () => {
    expect(() => applyPassageH3Titles("<p>No headings</p>", ["X"])).toThrow(
      /No H3 headings/,
    );
  });
});

describe("rewritePassageH3Headings", () => {
  it("rewrites every H3 via OpenRouter JSON headings array", async () => {
    vi.mocked(callAgentCategoryOpenRouterChat).mockResolvedValue({
      raw: null,
      content: JSON.stringify({ headings: ["Fresh Alpha", "Fresh Beta"] }),
    });

    const res = await rewritePassageH3Headings({
      sectionTitle: "Parent H2",
      bodyHtml: "<h3>Old Alpha</h3><p>Copy.</p><h3>Old Beta</h3>",
      siblingTitles: ["Other H2"],
      articleTitle: "Article",
      focusKeyword: "keyword",
    });

    expect(res.title).toBe("Parent H2");
    expect(res.bodyHtml).toContain("<h3>Fresh Alpha</h3>");
    expect(res.bodyHtml).toContain("<h3>Fresh Beta</h3>");
    expect(res.bodyHtml).toContain("<p>Copy.</p>");
  });

  it("fails fast when the model returns the wrong heading count", async () => {
    vi.mocked(callAgentCategoryOpenRouterChat).mockResolvedValue({
      raw: null,
      content: JSON.stringify({ headings: ["Only One"] }),
    });

    await expect(
      rewritePassageH3Headings({
        sectionTitle: "Parent H2",
        bodyHtml: "<h3>A</h3><h3>B</h3>",
        siblingTitles: [],
        articleTitle: "Article",
        focusKeyword: "keyword",
      }),
    ).rejects.toThrow(/expected 2 headings, got 1/);
  });

  it("wires PassageRewriteMode h3 through rewriteBlogPassageSection", async () => {
    vi.mocked(callAgentCategoryOpenRouterChat).mockResolvedValue({
      raw: null,
      content: JSON.stringify({ headings: ["Wired H3"] }),
    });

    const res = await rewriteBlogPassageSection({
      mode: "h3",
      section: {
        id: "passage-0",
        index: 0,
        h2OpenTag: "<h2>",
        title: "Section H2",
        bodyHtml: "<h3>Legacy</h3><p>Body.</p>",
      },
      siblingTitles: [],
      articleTitle: "Article",
      focusKeyword: "keyword",
    });

    expect(res.bodyHtml).toContain("<h3>Wired H3</h3>");
  });

  it("rejects h3 mode when the section has no H3s", async () => {
    await expect(
      rewriteBlogPassageSection({
        mode: "h3",
        section: {
          id: "passage-0",
          index: 0,
          h2OpenTag: "<h2>",
          title: "Section H2",
          bodyHtml: "<p>No subheads.</p>",
        },
        siblingTitles: [],
        articleTitle: "Article",
        focusKeyword: "keyword",
      }),
    ).rejects.toThrow(/No H3 headings/);
  });
});
