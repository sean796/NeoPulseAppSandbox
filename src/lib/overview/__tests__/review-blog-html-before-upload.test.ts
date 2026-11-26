import { describe, expect, it } from "vitest";
import { reviewBlogHtmlBeforeUpload } from "@/lib/overview/review-blog-html-before-upload";

describe("reviewBlogHtmlBeforeUpload", () => {
  it("closes unclosed strong tags and drops wrapper bullets", () => {
    const html = `<ul><li><strong>Proper techniques can prevent damage when removing <a href="/x">sealed hardware</a>. </li><li><strong>Seized Faceplates:</strong> Twist the latch.</li></ul>`;
    const out = reviewBlogHtmlBeforeUpload(html);
    expect(out.html).not.toContain("Proper techniques can prevent");
    expect(out.html).toContain("<strong>Seized Faceplates:</strong>");
    expect(out.repairs).toBeGreaterThan(0);
  });

  it("wraps bare text after a list and a bare link after a paragraph", () => {
    const html = `</ul>\n Windermere homes get sun.</p><p>Lead.</p> <a href="https://example.com/x">Compatible side channels</a> can reduce edge leakage</p>`;
    const out = reviewBlogHtmlBeforeUpload(html);
    expect(out.html).toContain("<p>Windermere homes get sun.</p>");
    expect(out.html).toMatch(/<p><a href="https:\/\/example\.com\/x">Compatible side channels<\/a> can reduce edge leakage\.?<\/p>/);
  });

  it("keeps one answer paragraph and removes drafting lines", () => {
    const html = `<p id="answer">First answer.</p><p>Body.</p><p id="answer">Copy.</p><p>The source does not establish what this business installs.</p><p>This includes naturally weaving in the primary keyword "x".</p>`;
    const out = reviewBlogHtmlBeforeUpload(html);
    expect((out.html.match(/id="answer"/g) ?? []).length).toBe(1);
    expect(out.html).toContain("First answer.");
    expect(out.html).not.toContain("does not establish");
    expect(out.html).not.toContain("naturally weaving");
  });

  it("turns leftover markdown links into anchors", () => {
    const html = `<p>See [Bracket designs vary](https://help.example.com/a "fact-source") here.</p>`;
    const out = reviewBlogHtmlBeforeUpload(html);
    expect(out.html).toContain('<a href="https://help.example.com/a"');
    expect(out.html).toContain(">Bracket designs vary</a>");
    expect(out.html).not.toContain("[Bracket");
  });
});
