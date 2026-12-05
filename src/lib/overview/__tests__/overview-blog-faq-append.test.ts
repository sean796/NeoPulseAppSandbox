import { describe, expect, it } from "vitest";
import {
  appendFaqSectionToPostHtml,
  buildFaqSectionHtml,
  FLO_FAQ_CLASS,
  HARNESS_FAQ_ANCHOR_ID,
  resolveFaqSourceHtml,
  stripTrailingFaqSection,
  upgradeLegacyFloFaqTableHtml,
} from "@/lib/overview/overview-blog-faq-append";
import { uploadAiseoRowAfterWrite } from "@/lib/overview/overview-aiseo-row-upload";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

describe("buildFaqSectionHtml", () => {
  it("wraps H2 FAQ, intro, and semantic details/summary blocks in flo-faq", () => {
    const html = buildFaqSectionHtml(
      [
        { question: "What is X?", answer: "X is a product." },
        { question: "How does Y work?", answer: "Y works simply." },
      ],
      "Common questions about solar panels.",
    );
    expect(html).toContain(`<div class="${FLO_FAQ_CLASS}">`);
    expect(html).toContain(`</div>`);
    expect(html).toContain(`<h2 id="${HARNESS_FAQ_ANCHOR_ID}">FAQ</h2>`);
    expect(html).toContain("<p>Common questions about solar panels.</p>");
    expect(html).not.toContain("<table");
    expect(html).toContain("<details open>");
    expect(html).toContain("<summary>What is X?</summary>");
    expect(html).toContain("<p>X is a product.</p>");
    expect(html).toContain("<summary>How does Y work?</summary>");
    expect(html).toContain("<p>Y works simply.</p>");
  });

  it("escapes HTML in question, answer, and intro", () => {
    const html = buildFaqSectionHtml(
      [{ question: "Is <script> bad?", answer: 'Use & "quotes".' }],
      'About <b>cost</b> & "price".',
    );
    expect(html).toContain("<summary>Is &lt;script&gt; bad?</summary>");
    expect(html).toContain("<p>Use &amp; &quot;quotes&quot;.</p>");
    expect(html).toContain("<p>About &lt;b&gt;cost&lt;/b&gt; &amp; &quot;price&quot;.</p>");
    expect(html).not.toContain("<script>");
  });

  it("copies backend question and answer fields into details/h3 blocks without Q:/A: stripping", () => {
    const longAnswer =
      "The primary goals of the 2026 Alberta physician privatization changes are to modernize funding models, improve patient access, and support practice sustainability across the province.";
    const html = buildFaqSectionHtml(
      [
        {
          question: "What are the main goals of the 2026 Alberta physician privatization changes?",
          answer: longAnswer,
        },
        {
          question: "What steps should physicians take to navigate the new regulatory environment in Alberta?",
          answer:
            "Physicians should monitor government announcements, review billing updates, and engage expert advisors before adjusting practice operations.",
        },
      ],
      "Common questions about Alberta physician privatization.",
    );
    expect(html).toContain(
      "<summary>What are the main goals of the 2026 Alberta physician privatization changes?</summary>",
    );
    expect(html).toContain(`<p>${longAnswer}</p>`);
    expect(html).toContain(
      "<p>Physicians should monitor government announcements, review billing updates, and engage expert advisors before adjusting practice operations.</p>",
    );
    expect(html).not.toContain("<h3>The primary goals</h3>");
    expect(html).not.toContain("<h3>Physicians</h3>");
  });

  it("does not render a blank answer", () => {
    const html = buildFaqSectionHtml(
      [
        { question: "Which lining helps with drafts?", answer: "   " },
        { question: "What belongs on the quote?", answer: "Ask for yardage, labor, and lining as separate lines." },
      ],
      "Questions about custom drapery quotes.",
    );
    expect(html).not.toContain("Which lining helps with drafts?");
    expect(html).toContain("Ask for yardage, labor, and lining as separate lines.");
  });

  it("builds the FAQ details blocks without an intro paragraph when intro is empty", () => {
    const html = buildFaqSectionHtml([{ question: "Ok?", answer: "Yes." }], "");
    expect(html).toContain(`class="${FLO_FAQ_CLASS}"`);
    expect(html).not.toContain("<table");
    expect(html).toContain("<summary>Ok?</summary>");
    expect(html).toContain("<p>Yes.</p>");
  });

  it("returns empty when questions are missing", () => {
    expect(buildFaqSectionHtml([{ question: "  ", answer: "nope" }], "Intro.")).toBe("");
  });

  it("omits inline <script> from post_content by default and supports opt-in FAQPage JSON-LD", () => {
    const defaultHtml = buildFaqSectionHtml(
      [{ question: "How long do cellular shades last?", answer: "Quality cellular shades typically last 7 to 10 years." }],
      "",
    );
    expect(defaultHtml).not.toContain("<script");

    const withSchema = buildFaqSectionHtml(
      [{ question: "How long do cellular shades last?", answer: "Quality cellular shades typically last 7 to 10 years." }],
      "",
      { includeSchemaJsonLd: true },
    );
    expect(withSchema).toContain('<script type="application/ld+json">');
    expect(withSchema).toContain('"@type":"FAQPage"');
    expect(withSchema).toContain("How long do cellular shades last?");
  });
});

describe("uploadAiseoRowAfterWrite fail-fast contract", () => {
  it("always includes explicit error when skipped due to empty URL or missing row", async () => {
    const deps = {
      site: { id: "s1", name: "Test", siteUrl: "https://example.com", username: "u", appPassword: "p", connectedAt: 0 },
      rowsRef: { current: [] },
      bindings: {},
      batchKey: "s1-batch",
      resolveBindings: async () => ({}),
      getInventoryMatchForUrl: () => undefined,
      setBulkOptimizationState: () => {},
    };
    const emptyUrl = await uploadAiseoRowAfterWrite(deps, { index: 0, url: "   ", html: "<p>x</p>" });
    expect(emptyUrl.ok).toBe(false);
    expect(emptyUrl.error).toBeTruthy();

    const missingRow = await uploadAiseoRowAfterWrite(deps, {
      index: 0,
      url: "https://example.com/missing/",
      html: "<p>x</p>",
    });
    expect(missingRow.ok).toBe(false);
    expect(missingRow.error).toBeTruthy();
  });

  it("bulk-faq-in-context prompt targets open-accordion FAQ sections, never HTML tables", () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const src = readFileSync(
      join(here, "../../content-generation/bulk-faq-in-context.ts"),
      "utf8",
    );
    expect(src).toMatch(/open-accordion FAQ sections/);
    expect(src).not.toMatch(/published HTML tables/i);
  });
});

describe("stripTrailingFaqSection", () => {
  it("removes flo-faq wrapper and FAQ H2 through end when it is last", () => {
    const html = [
      `<h2>Cost</h2><p>Body</p>`,
      `<div class="flo-faq"><h2 id="faq">FAQ</h2><p>Intro</p><table><tbody><tr><td>Q</td><td>A</td></tr></tbody></table></div>`,
    ].join("");
    const out = stripTrailingFaqSection(html);
    expect(out).toContain("Cost");
    expect(out).toContain("Body");
    expect(out.toLowerCase()).not.toContain(">faq<");
    expect(out).not.toContain("flo-faq");
    expect(out).not.toContain("<table>");
  });

  it("removes trailing WordPress FAQ H2 and table at end", () => {
    const html = [
      `<h2>Overview</h2><p>Full article body.</p>`,
      `<!-- wp:heading -->`,
      `<h2 class="wp-block-heading"><strong>FAQ</strong></h2>`,
      `<!-- /wp:heading -->`,
      `<!-- wp:paragraph -->`,
      `<p>Old intro.</p>`,
      `<!-- /wp:paragraph -->`,
      `<!-- wp:table -->`,
      `<figure class="wp-block-table"><table><tbody><tr><td>Q</td><td>A</td></tr></tbody></table></figure>`,
      `<!-- /wp:table -->`,
    ].join("\n");
    const out = stripTrailingFaqSection(html);
    expect(out).toContain("Overview");
    expect(out).toContain("Full article body.");
    expect(out.toLowerCase()).not.toContain(">faq<");
    expect(out).not.toContain("<table>");
  });

  it("keeps article question headings and only removes harness flo-faq", () => {
    const html = [
      `<h2>Body</h2><p>x</p>`,
      `<h2>Frequently Asked Questions</h2><p>article faq copy</p>`,
      `<h2 id="questions">Answering Your Questions on Window Coverings</h2>`,
      `<p>Customers often have questions.</p>`,
      `<div class="flo-faq"><h2 id="faq">FAQ</h2><p>Intro</p><table><tbody><tr><td>Q</td><td>A</td></tr></tbody></table></div>`,
    ].join("");
    const out = stripTrailingFaqSection(html);
    expect(out).toContain("Frequently Asked Questions");
    expect(out).toContain("article faq copy");
    expect(out).toContain("Answering Your Questions on Window Coverings");
    expect(out).toContain("Customers often have questions.");
    expect(out).not.toContain("flo-faq");
    expect(out).not.toContain(`id="faq"`);
  });

  it("removes mid-body exact FAQ table sections before a later H2", () => {
    const html = [
      `<h2>Body</h2><p>x</p>`,
      `<h2>FAQ</h2>`,
      `<table><thead><tr><th>Question</th><th>Answer</th></tr></thead>`,
      `<tbody><tr><td>Q1?</td><td>A1.</td></tr></tbody></table>`,
      `<h2>Get a Free Quote!</h2><p>form</p>`,
    ].join("");
    const out = stripTrailingFaqSection(html);
    expect(out).toContain("Get a Free Quote!");
    expect(out).not.toContain("<th>Question</th>");
    expect(out.toLowerCase()).not.toContain(">faq<");
  });
});

describe("appendFaqSectionToPostHtml", () => {
  it("appends FAQ after body and does not nest flo-faq on re-append", () => {
    const body = `<h2>Intro</h2><p>Lead</p>`;
    const entries = [{ question: "What is X?", answer: "X." }];
    const first = appendFaqSectionToPostHtml({
      sourceHtml: body,
      entries,
      introParagraph:
        "These are common questions about X and how the topic applies to your situation.",
    });
    expect(first).not.toBeNull();
    expect(first!.html).toContain("Intro");
    expect(first!.html).toContain(`class="${FLO_FAQ_CLASS}"`);
    expect(first!.html).toContain(`id="${HARNESS_FAQ_ANCHOR_ID}"`);
    expect(first!.faqSectionHtml).toContain("What is X?");

    const second = appendFaqSectionToPostHtml({
      sourceHtml: first!.html,
      entries: [{ question: "What is Y?", answer: "Y." }],
      introParagraph:
        "These are common questions about Y and how the topic applies to your situation.",
    });
    expect(second).not.toBeNull();
    expect(second!.html).toContain("What is Y?");
    expect(second!.html).not.toContain("What is X?");
    const wrapperCount = second!.html.split(`class="${FLO_FAQ_CLASS}"`).length - 1;
    expect(wrapperCount).toBe(1);
    const faqCount = second!.html.toLowerCase().split(">faq<").length - 1;
    expect(faqCount).toBe(1);
  });

  it("appends flo-faq after the cached article without dropping question headings", () => {
    const body = [
      `<h2>CRA mail-in policy</h2><p>Full article body.</p>`,
      `<h2>Common Questions About CRA Mail-In</h2><p>Keep this section.</p>`,
    ].join("");
    const appended = appendFaqSectionToPostHtml({
      sourceHtml: body,
      entries: [{ question: "When is the deadline?", answer: "April 30." }],
      introParagraph: "Common questions about the CRA mail-in policy for this year.",
    });
    expect(appended).not.toBeNull();
    expect(appended!.html).toContain("Full article body.");
    expect(appended!.html).toContain("Common Questions About CRA Mail-In");
    expect(appended!.html).toContain("Keep this section.");
    expect(appended!.html).toContain(`class="${FLO_FAQ_CLASS}"`);
  });

  it("returns null when source HTML is empty", () => {
    expect(
      appendFaqSectionToPostHtml({
        sourceHtml: "",
        entries: [{ question: "Q?", answer: "A." }],
        introParagraph: "Intro.",
      }),
    ).toBeNull();
  });

  it("appends the FAQ details blocks when intro is empty", () => {
    const appended = appendFaqSectionToPostHtml({
      sourceHtml: `<h2>Body</h2>`,
      entries: [{ question: "Q?", answer: "A." }],
      introParagraph: "  ",
    });
    expect(appended).not.toBeNull();
    expect(appended!.html).toContain("Body");
    expect(appended!.html).toContain(`class="${FLO_FAQ_CLASS}"`);
    expect(appended!.html).not.toContain("<table");
    expect(appended!.html).toContain("<summary>Q?</summary>");
    expect(appended!.html).toContain("<p>A.</p>");
  });
});

describe("resolveFaqSourceHtml", () => {
  it("prefers scraped postContent over postContentOptimized", () => {
    expect(
      resolveFaqSourceHtml({
        postContent: "<p>raw</p>",
        postContentOptimized: "<p>opt</p>",
      }),
    ).toBe("<p>raw</p>");
    expect(resolveFaqSourceHtml({ postContentOptimized: "<p>opt</p>" })).toBe("<p>opt</p>");
    expect(resolveFaqSourceHtml({})).toBe("");
  });
});

describe("upgradeLegacyFloFaqTableHtml", () => {
  it("converts legacy flo-faq table to details/summary h3, drops table intro, preserves comparison tables and trailing disclosure", () => {
    const html = [
      `<h2>Compare Options</h2>`,
      `<table><thead><tr><th>Option</th><th>Best For</th></tr></thead><tbody><tr><td>Repair</td><td>Broken cords</td></tr></tbody></table>`,
      `<div class="flo-faq"><h2 id="faq">FAQ</h2><p>Explore the table below to learn what to expect.</p><table style="width:100%;table-layout:auto;"><thead><tr><th>Question</th><th>Answer</th></tr></thead><tbody><tr><td>Why avoid glue?</td><td>Glue locks internal gears in Hunter Douglas&reg; headrails.</td></tr><tr><td>Repair or replace?</td><td>Replace warped slats over six years old.</td></tr></tbody></table></div>`,
      `<section class="flo-research-disclosure"><h2>Research &amp; Fact-Checking</h2><p>Verified.</p></section>`,
    ].join("\n");

    const upgraded = upgradeLegacyFloFaqTableHtml(html);

    // Body comparison table stays intact
    expect(upgraded).toContain("<th>Option</th><th>Best For</th>");
    // FAQ table is converted to semantic details/summary/h3
    expect(upgraded).not.toContain("<th>Question</th>");
    expect(upgraded).not.toContain("Explore the table below");
    expect(upgraded).toContain(`<div class="${FLO_FAQ_CLASS}">`);
    expect(upgraded).toContain("<details open>\n<summary>Why avoid glue?</summary>");
    expect(upgraded).toContain("<p>Glue locks internal gears in Hunter Douglas® headrails.</p>");
    expect(upgraded).toContain("<summary>Repair or replace?</summary>");
    // Trailing Research & Fact-Checking section stays intact
    expect(upgraded).toContain("flo-research-disclosure");
  });

  it("keeps non-table intro paragraphs and leaves modern details FAQs untouched", () => {
    const withCleanIntro = `<p>Body</p><div class="flo-faq"><h2 id="faq">FAQ</h2><p>Common questions about blind repair.</p><table><tbody><tr><td>How long?</td><td>Same week.</td></tr></tbody></table></div>`;
    const upgraded = upgradeLegacyFloFaqTableHtml(withCleanIntro);
    expect(upgraded).toContain("<p>Common questions about blind repair.</p>");
    expect(upgraded).toContain("<summary>How long?</summary>");
    expect(upgraded).not.toContain("<table");

    const alreadyModern = `<p>Body</p><div class="flo-faq"><h2 id="faq">FAQ</h2><details open><summary>Q?</summary><p>A.</p></details></div>`;
    expect(upgradeLegacyFloFaqTableHtml(alreadyModern)).toBe(alreadyModern);
  });

  it("upgrades exact FAQ table even when another H2 follows (quote form)", () => {
    const html = [
      `<p>Body copy.</p>`,
      `<h2>FAQ</h2>`,
      `<table><thead><tr><th>Question</th><th>Answer</th></tr></thead>`,
      `<tbody><tr><td>Do Calgary winters crack faux wood blinds?</td><td>PVC cores stay stable through freeze-thaw cycles when installed correctly.</td></tr></tbody></table>`,
      `<h2>Get a Free Quote!</h2>`,
      `<p>Form goes here.</p>`,
    ].join("");
    const upgraded = upgradeLegacyFloFaqTableHtml(html);
    expect(upgraded).not.toContain("<th>Question</th>");
    expect(upgraded).toContain("<details open>");
    expect(upgraded).toContain(
      "<summary>Do Calgary winters crack faux wood blinds?</summary>",
    );
    expect(upgraded).toContain("<h2>Get a Free Quote!</h2>");
  });

  it("forces closed FAQ details open, unwraps legacy summary h3, and drops prompt-leak FAQ pairs", () => {
    const closed =
      `<div class="flo-faq"><h2 id="faq">FAQ</h2><details><summary>How long do shades last?</summary><p>Usually 7 to 10 years with care.</p></details></div>`;
    expect(upgradeLegacyFloFaqTableHtml(closed)).toContain("<details open>");

    const legacyH3 =
      `<div class="flo-faq"><h2 id="faq">FAQ</h2><details><summary><h3>How long do shades last?</h3></summary><p>Usually 7 to 10 years with care.</p></details></div>`;
    const unwrapped = upgradeLegacyFloFaqTableHtml(legacyH3);
    expect(unwrapped).toContain("<details open>");
    expect(unwrapped).toContain("<summary>How long do shades last?</summary>");
    expect(unwrapped).not.toContain("<summary><h3>");

    const leaked = appendFaqSectionToPostHtml({
      sourceHtml: "<p>Body</p>",
      introParagraph: "",
      entries: [
        {
          question: "How long do shades last in sunrooms?",
          answer: "Quality cellular shades typically last seven to ten years with normal use.",
        },
        {
          question: '" and "',
          answer:
            "format without additional markdown or numbering, and verifying that each question begins with a unique opening. **Finalizing FAQ Content** I've completed the FAQ",
        },
      ],
    });
    expect(leaked?.html).toContain("How long do shades last in sunrooms?");
    expect(leaked?.html).not.toContain("Finalizing FAQ Content");
    expect(leaked?.html).not.toContain('" and "');
  });
});
