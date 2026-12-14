import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  applyFinalHtmlDefectSafetyNet,
  detectHarnessHtmlMarkdownLeaks,
  fixStrayPunctuationArtifacts,
  normalizeHarnessHtmlSpacing,
  removeOrphanDuplicateHtmlFragments,
  repairHarnessHtmlMarkdownLeaks,
  repairInvalidFaqJsonLd,
  repairSplitAnchorWords,
  repairSplitBrandAnchors,
  runDeterministicHarnessHtmlCleanup,
  scanHarnessHtmlContentDefects,
  stripEmptyInlineAndHeadingTags,
  stripTrailingPeriodsOnShortTableLabels,
} from "../harness-html-quality-control";
import { sanitizePlaceholders } from "../sanitizer/placeholder-rules";
import { runNapAudit } from "../nap-audit";
import {
  deletionBreaksSentence,
  deletionEmptiesTableCell,
  emptyTableCellCount,
} from "../table-cell-fill";
import { ensureOverviewBulletBoldLabels } from "@/lib/overview/overview-bullet-bold-labels";

describe("harness-html-quality-control", () => {
  it("detects asterisk bold in HTML", () => {
    const html = "<ul><li>**Extreme Temperature Variations**: Cold drafts.</li></ul>";
    expect(detectHarnessHtmlMarkdownLeaks(html)).toContain("asterisk_bold");
  });

  it("repairs labeled list markdown bold in li", () => {
    const html =
      "<h2>Factors</h2><ul><li>**Extreme Temperature Variations**: Honeycomb cells help.</li><li>**Cord Safety Regulations**: Use cordless options.</li></ul>";
    const out = repairHarnessHtmlMarkdownLeaks(html);
    expect(out).toContain("<strong>Extreme Temperature Variations</strong>:");
    expect(out).toContain("<strong>Cord Safety Regulations</strong>:");
    expect(out).not.toContain("**");
    expect(detectHarnessHtmlMarkdownLeaks(out)).toEqual([]);
  });

  it("leaves clean HTML unchanged", () => {
    const html =
      "<h2>Coverage</h2><table><thead><tr><th>A</th></tr></thead><tbody><tr><td>B</td></tr></tbody></table>";
    expect(repairHarnessHtmlMarkdownLeaks(html)).toBe(html);
    expect(detectHarnessHtmlMarkdownLeaks(html)).toEqual([]);
  });

  it("joins a cut-off paragraph to the fragment that finishes it", () => {
    const html =
      "<p>The shade covers the high-rise gla</p>zing across the tower and the handover stays on schedule for the builder.</p><p>Next section stays.</p>";
    const out = removeOrphanDuplicateHtmlFragments(html);
    expect(out).toContain("high-rise glazing across the tower");
    expect(out).toContain("Next section stays.");
    expect(out.match(/<p/gi)?.length).toBe(2);
  });

  it("pulls a split word back inside the anchor", () => {
    const html =
      '<td>Skip on oversized picture <a href="https://blindmagic.com/window-shape/">window</a>s where heavy slat stacks can strain cordless lift mechanisms.</td>';
    const out = repairSplitAnchorWords(html);
    expect(out).toContain(">windows</a>");
    expect(out).not.toContain("</a>s");
  });

  it("drops a duplicated paragraph fragment that starts mid-word", () => {
    const html = [
      '<p id="answer">Since 1992, Blind Magic has supplied builders, multi-family developments, and office towers at straightforward project pricing.</p>',
      "<ul><li><strong>Product Selection</strong>: Review durable builder blinds.</li></ul>",
      'ders, multi-family developments, and office towers at straightforward project pricing. We handle measurement for <a href="https://blindmagic.com/commercial/">commercial blinds</a>.</p>',
      "<p>Edmonton winter temperatures drop to -40°C.</p>",
    ].join("\n");
    const out = removeOrphanDuplicateHtmlFragments(html);
    expect(out).not.toContain("We handle measurement");
    expect(out).toContain('id="answer"');
    expect(out).toContain("Edmonton winter temperatures");
  });

  it("repairs **bold** inside paragraphs", () => {
    const html = "<p>See **Important Note**: always measure twice.</p>";
    const out = repairHarnessHtmlMarkdownLeaks(html);
    expect(out).toContain("<strong>Important Note</strong>:");
    expect(detectHarnessHtmlMarkdownLeaks(out)).toEqual([]);
  });

  it("leaves plain prose bullets with commas untouched instead of forcing bold labels", () => {
    const html =
      "<ul><li>When carriers jam, check the tilt rod before ordering replacement vanes.</li></ul>";
    expect(repairHarnessHtmlMarkdownLeaks(html)).toBe(html);
  });

  it("never produces duplicate :</strong>: colons in list items", () => {
    const fromOverview = ensureOverviewBulletBoldLabels(
      "<ul><li><strong>Local pricing:</strong> Compare options here.</li></ul>",
    );
    expect(fromOverview).not.toContain(":</strong>:");
    expect(fromOverview).toContain("<strong>Local pricing</strong>: Compare options here.");

    const cleaned = runDeterministicHarnessHtmlCleanup(
      "<ul><li><strong>Local pricing:</strong>: Compare options here.</li></ul>",
    );
    expect(cleaned).not.toContain(":</strong>:");
    expect(cleaned).toContain("<strong>Local pricing</strong>: Compare options here.");
  });

  it("strips unnecessary trailing periods on short table headers and 1-3 word label cells", () => {
    const html =
      "<table><thead><tr><th>Feature.</th><th>Price tier.</th></tr></thead><tbody><tr><td>Price tier.</td><td>Custom honeycomb shades reduce heat loss in winter.</td></tr></tbody></table>";
    const out = stripTrailingPeriodsOnShortTableLabels(html);
    expect(out).toContain("<th>Feature</th>");
    expect(out).toContain("<th>Price tier</th>");
    expect(out).toContain("<td>Price tier</td>");
    expect(out).toContain("<td>Custom honeycomb shades reduce heat loss in winter.</td>");
  });

  it("detects punctuation-only table cells and dangling truncated sentences", () => {
    const html = [
      "<table><tbody><tr><td>Price tier</td><td>.</td></tr></tbody></table>",
      "<p>Matching ALTA roller, honeycomb, and sheer shades to local exposure starts with a.</p>",
    ].join("\n");
    const defects = scanHarnessHtmlContentDefects(html);
    expect(defects.some((d) => d.kind === "empty_or_punctuation_cell")).toBe(true);
    expect(defects.some((d) => d.kind === "dangling_sentence")).toBe(true);
    expect(emptyTableCellCount(html)).toBe(1);
    expect(
      deletionEmptiesTableCell("<td>$800-$1,400.</td>", "$800-$1,400"),
    ).toBe(true);
    expect(
      deletionBreaksSentence(
        "<p>Matching ALTA shades to local exposure starts with a custom fabric assessment.</p>",
        "custom fabric assessment",
      ),
    ).toBe(true);
  });

  it("normalizes spacing and removes empty paragraphs", () => {
    const html = "<h2>Heading</h2><p></p><p>First line.</p><br><br><p>Second line.</p><table><tbody><tr><td>A</td></tr></tbody></table><h3>Sub</h3><p>Next.</p>";
    const out = normalizeHarnessHtmlSpacing(html);
    expect(out).not.toContain("<p></p>");
    expect(out).not.toContain("<br><br>");
    expect(out).toContain("</h2>\n<p>First line.</p>");
    expect(out).toContain("</p>\n<table>");
    expect(out).toContain("</table>\n<h3>Sub</h3>");
  });

  it("strips exposed AI editorial guardrail meta-sentences", () => {
    const html =
      "<p>Real fact about window coverings.</p><p>Product-specific statements are limited to what those pages already state. Lift names and prices that those pages do not list are left out.</p>";
    const out = runDeterministicHarnessHtmlCleanup(html);
    expect(out).toContain("Real fact about window coverings.");
    expect(out).not.toContain("limited to what those pages");
    expect(out).not.toContain("left out");
    expect(out).not.toContain("<p></p>");
  });

  it("strips empty inline/heading tags and fixes stray punctuation without breaking JSON-LD", () => {
    const html = [
      '<h2>Heading</h2><h3></h3><p>Check <strong></strong><a href="/x"></a> options , right here ..</p>',
      '<script type="application/ld+json">{"@type":"FAQPage","url":"https://example.com"}</script>',
    ].join("\n");
    const stripped = stripEmptyInlineAndHeadingTags(html);
    expect(stripped).not.toContain("<h3></h3>");
    expect(stripped).not.toContain("<strong></strong>");
    expect(stripped).not.toContain('<a href="/x"></a>');
    const fixed = fixStrayPunctuationArtifacts(stripped);
    expect(fixed).toContain("options, right here.");
    expect(fixed).toContain('https://example.com');
  });

  it("detects ragged tables and template/code leaks and cleans them in the final safety net", () => {
    const broken = [
      "<table><thead><tr><th>Feature</th><th>Price</th></tr></thead><tbody><tr><td>Shade</td><td>.</td></tr></tbody></table>",
      "<p>First intact sentence. Matching roller shades to local exposure starts with a.</p>",
      "<p>Available in [CITY] via {{LINK:shades}} HARNESSPH0END.</p>",
    ].join("\n");
    const defects = scanHarnessHtmlContentDefects(broken);
    expect(defects.some((d) => d.kind === "empty_or_punctuation_cell")).toBe(true);
    expect(defects.some((d) => d.kind === "dangling_sentence")).toBe(true);
    expect(defects.some((d) => d.kind === "template_or_code_leak")).toBe(true);

    const safe = applyFinalHtmlDefectSafetyNet(broken);
    expect(safe).not.toContain("<td>.</td>");
    expect(safe).not.toContain("<table");
    expect(safe).toContain("First intact sentence.");
    expect(safe).not.toContain("starts with a.");
    expect(safe).not.toContain("[CITY]");
    expect(safe).not.toContain("{{LINK:shades}}");
    expect(safe).not.toContain("HARNESSPH0END");
  });

  it("preserves FAQPage JSON-LD mainEntity array in sanitizePlaceholders and rebuilds broken JSON-LD", () => {
    const validFaq =
      '<div class="flo-faq"><h2 id="faq">FAQ</h2><table><tbody><tr><td>How long do shades last?</td><td>Usually 7 to 10 years.</td></tr></tbody></table><script type="application/ld+json">{"@context":"https://schema.org","@type":"FAQPage","mainEntity":[{"@type":"Question","name":"How long do shades last?","acceptedAnswer":{"@type":"Answer","text":"Usually 7 to 10 years."}}]}</script></div>';
    const sanitized = sanitizePlaceholders(validFaq);
    expect(sanitized).toContain('"mainEntity":[{');
    expect(() => JSON.parse(sanitized.match(/<script[^>]*>([\s\S]*?)<\/script>/)![1]!)).not.toThrow();

    const brokenJsonLd =
      '<div class="flo-faq"><h2 id="faq">FAQ</h2><table><tbody><tr><td>How long do shades last?</td><td>Usually 7 to 10 years.</td></tr></tbody></table><script type="application/ld+json">{"@context":"https://schema.org","@type":"FAQPage","mainEntity": }</script></div>';
    expect(scanHarnessHtmlContentDefects(brokenJsonLd).some((d) => d.kind === "invalid_json_ld")).toBe(true);
    const repaired = repairInvalidFaqJsonLd(brokenJsonLd);
    const parsed = JSON.parse(repaired.match(/<script[^>]*>([\s\S]*?)<\/script>/)![1]!);
    expect(parsed.mainEntity).toHaveLength(1);
    expect(parsed.mainEntity[0].name).toBe("How long do shades last?");
  });

  it("does not corrupt St. Albert or leave stray W in runNapAudit", () => {
    const html =
      "<p>Visit 10615 170 St NW, Edmonton, Alberta T5P 4W2 and no St. Albert storefront. At 10615 170 St NW, we measure in home.</p>";
    const out = runNapAudit({
      html,
      site: {
        id: "bm",
        name: "Blind Magic",
        siteUrl: "https://blindmagic.com",
        locations: [
          {
            id: "1",
            name: "Edmonton",
            address: "10615 170 St NW",
            city: "Edmonton",
            state: "Alberta",
            zip: "T5P 4W2",
            phone: "",
            isDefault: true,
          },
        ],
      } as never,
    });
    expect(out).toContain("and no St. Albert storefront.");
    expect(out).not.toMatch(/<\/a>W\b/);
    expect(out).not.toContain("#<a");
  });

  it("flags and cleans comma-ended paragraphs and label-only empty bullets", () => {
    const html = [
      "<p>First good sentence. Because local heating seasons run long and summer daylight stretches late into the evening, </p>",
      "<ul><li><strong>Best for winter insulation and drafty glass:</strong></li><li><strong>Best for bedrooms:</strong> Blackout shades block streetlight glare.</li></ul>",
    ].join("\n");
    const defects = scanHarnessHtmlContentDefects(html);
    expect(defects.some((d) => d.kind === "dangling_sentence")).toBe(true);
    expect(defects.some((d) => d.kind === "empty_label_bullet")).toBe(true);
    const safe = applyFinalHtmlDefectSafetyNet(html);
    expect(safe).toContain("First good sentence.");
    expect(safe).not.toContain("into the evening,");
    expect(safe).not.toContain("Best for winter insulation and drafty glass:");
    expect(safe).toContain("Best for bedrooms");
  });

  it("unwraps <p><script>, trims leading/trailing <p> spaces, and decodes &#39; apostrophes", () => {
    const html =
      '<p> Before ordering, check the room&#39;s window replacement. </p><p><script type="application/ld+json">{"@type":"FAQPage","mainEntity":[{"@type":"Question","name":"Q?","acceptedAnswer":{"@type":"Answer","text":"A."}}]}</script></p>';
    const out = runDeterministicHarnessHtmlCleanup(html);
    expect(out).toContain("<p>Before ordering, check the room's window replacement.</p>");
    expect(out).not.toContain("<p><script");
    expect(out).not.toContain("&#39;");
  });

  it("deduplicates repeated links in Stage A and flags single generic word anchors", () => {
    const html =
      '<p>Read about <a href="https://example.com/energy-shades/">energy efficient shades</a>.</p><p>More on <a href="https://example.com/energy-shades/">energy shades</a> and <a href="https://example.com/blind-repair/">repair</a>.</p>';
    const cleaned = runDeterministicHarnessHtmlCleanup(html);
    expect(cleaned.match(/href="https:\/\/example\.com\/energy-shades\/"/g)?.length).toBe(1);
    const defects = scanHarnessHtmlContentDefects(cleaned);
    expect(defects.some((d) => d.kind === "generic_single_word_anchor")).toBe(true);
  });

  it("flags stub recommendations like '<p>Blind Magic recommends.</p>' and repairs split brand anchors", () => {
    const html = [
      '<h3>Recommendation: Clip-On Vane Saver</h3><p>Blind Magic recommends.</p>',
      '<p>Service for <a href="https://blindmagic.com/hunter-douglas-vertiglide/">Hunter</a> Douglas Vertiglide tracks.</p>',
    ].join("\n");
    const defects = scanHarnessHtmlContentDefects(html);
    expect(defects.some((d) => d.kind === "dangling_sentence")).toBe(true);
    expect(defects.some((d) => d.kind === "incomplete_recommendation")).toBe(true);
    expect(
      deletionBreaksSentence(
        "<p>Blind Magic recommends a metal clip-on vane saver for split PVC slats.</p>",
        "a metal clip-on vane saver for split PVC slats",
      ),
    ).toBe(true);

    const fixedBrands = repairSplitBrandAnchors(html);
    expect(fixedBrands).toContain(
      '<a href="https://blindmagic.com/hunter-douglas-vertiglide/">Hunter Douglas Vertiglide</a>',
    );
  });

  it("audits factual consistency with a 48k article slice and rule (7)", () => {
    const qcSrc = readFileSync(
      resolve(__dirname, "../harness-html-quality-control.ts"),
      "utf8",
    );
    expect(qcSrc).toContain(
      "(7) Factual Consistency, Multi-Brand Parity, Recommendation Alignment & Spec Grounding",
    );
    expect(qcSrc).toContain("out.slice(0, 48000)");
    expect(qcSrc).not.toContain("out.slice(0, 24000)");
    expect(qcSrc).toContain("Prose and tables must agree on physical specs");
    expect(qcSrc).toContain("ALWAYS repoint its href");
    expect(qcSrc).toContain("never strip a body H2 down to 0 links");
    expect(qcSrc).toContain("isExcludedBlogPlayLinkUrl");
    expect(qcSrc).toContain(".slice(0, 100)");
    expect(qcSrc).toContain("prefer repointing over unwrapping");
  });

  it("unwraps self-links, normalizes body H2/H3 Standard Title Case while preserving FAQ questions, and flags repeated pricing boilerplate", () => {
    const html = [
      '<h2 id="how-to-evaluate">How To Evaluate Indoor Window Coverings For Florida Heat And Glare</h2>',
      '<p>Pricing for indoor window coverings typically ranges from $100 to $500 per window installed. Explore <a href="https://intheshadeflorida.com/blog/indoor-window-coverings/">indoor window coverings</a> and <a href="https://intheshadeflorida.com/solar-shades/">solar shades</a>.</p>',
      '<h3>Our Recommendation: Room-by-room indoor window covering plan</h3>',
      '<p>We recommend 1-3% openness solar shades for west rooms.</p>',
      '<h2 id="selecting-by-room">Selecting Indoor Window Coverings By Room</h2>',
      '<p>Pricing for indoor window coverings typically ranges from $150 to $600 per window installed.</p>',
      '<div class="flo-faq"><h2 id="faq">FAQ</h2><details open><summary>How do solar shades handle salt air?</summary><p>Composite and PVC-coated fabrics resist coastal humidity.</p></details></div>',
    ].join("\n");

    const cleaned = runDeterministicHarnessHtmlCleanup(html, {
      currentPageUrl: "https://intheshadeflorida.com/blog/indoor-window-coverings/",
    });
    expect(cleaned).not.toContain('href="https://intheshadeflorida.com/blog/indoor-window-coverings/"');
    expect(cleaned).toContain('href="https://intheshadeflorida.com/solar-shades/"');
    expect(cleaned).toContain("How to Evaluate Indoor Window Coverings for Florida Heat and Glare");
    expect(cleaned).toContain("Selecting Indoor Window Coverings by Room");
    expect(cleaned).toContain("Our Recommendation: Room-by-Room Indoor Window Covering Plan");
    expect(cleaned).toContain("<summary>How do solar shades handle salt air?</summary>");
    expect(cleaned).not.toContain("<summary><h3>");

    const defects = scanHarnessHtmlContentDefects(cleaned);
    expect(defects.some((d) => d.kind === "repeated_pricing_boilerplate")).toBe(true);
  });

  it("flags date-token evergreen openers and meta-link scaffolding", () => {
    const html = [
      "<p>In December 2026, many shoppers ask about cellular shades for west-facing rooms.</p>",
      "<p>Hunter Douglas features explained on our site, such as PowerView motorization.</p>",
    ].join("");
    const defects = scanHarnessHtmlContentDefects(html);
    expect(defects.some((d) => d.kind === "date_token_opener")).toBe(true);
    expect(defects.some((d) => d.kind === "meta_link_scaffolding")).toBe(true);
  });

  it("requires multi-brand parity and natural-anchor language in the QC system prompt", () => {
    const qcSrc = readFileSync(
      resolve(__dirname, "../harness-html-quality-control.ts"),
      "utf8",
    );
    expect(qcSrc).toContain("Multi-Brand Parity");
    expect(qcSrc).toContain("explained on our site");
    expect(qcSrc).toContain("date-token evergreen openers");
    expect(qcSrc).toContain("pulse-editorial-note");
    expect(qcSrc).toContain("Never list the connected client's own pages");
  });
});
