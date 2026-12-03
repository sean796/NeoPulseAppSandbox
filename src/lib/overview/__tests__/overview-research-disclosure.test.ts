import { describe, expect, it } from "vitest";
import {
  buildResearchAndFactCheckingHtml,
  collectExternalSourceUrlsFromHtml,
  displayLabelForSourceUrl,
  insertResearchAndFactCheckingDisclosure,
  RESEARCH_DISCLOSURE_ANCHOR_ID,
  stripResearchDisclosureSection,
} from "../overview-research-disclosure";

describe("overview-research-disclosure", () => {
  it("builds disclosure with research-and-fact-checking anchor", () => {
    const html = buildResearchAndFactCheckingHtml({
      topic: "energy efficient window coverings",
      author: "Blind Magic",
      reviewedLabel: "March 2026",
      sourceUrls: ["https://energy.gov/example"],
    });
    expect(html).toContain(`id="${RESEARCH_DISCLOSURE_ANCHOR_ID}"`);
    expect(html).toContain("Research &amp; Fact-Checking");
    expect(html).toContain("energy efficient window coverings");
    expect(html).toContain('href="https://energy.gov/example"');
    expect(html).toContain(">Example (energy.gov)</a>");
    expect(html).toContain("Blind Magic");
    expect(html).toContain('data-fact-source="1"');
    expect(html).toContain("Primary source linked in this article:");
  });

  it("keeps the concise attribution line and omits the source list when there are no evidence URLs", () => {
    const html = buildResearchAndFactCheckingHtml({
      topic: "blinds",
      author: "Blind Magic",
      reviewedLabel: "November 2026",
      sourceUrls: [],
    });
    expect(html).toContain(`id="${RESEARCH_DISCLOSURE_ANCHOR_ID}"`);
    expect(html).toContain("Written by Blind Magic. Research reviewed: November 2026.");
    expect(html).not.toContain("Primary source");
  });

  it("lists primary sources from fact-checker evidence URLs under the skill copy", () => {
    const html = buildResearchAndFactCheckingHtml({
      topic: "Hunter Douglas blinds cost",
      author: "Blind Magic",
      reviewedLabel: "November 2026",
      sourceUrls: [
        "https://www.hunterdouglas.com/operating-systems/motorized/powerview-solar-charger",
        "https://basc.pnnl.gov/resource-guides/shading-and-solar-control-windows-and-skylights",
      ],
    });
    expect(html).toContain("Primary sources linked in this article:");
    expect(html).toContain(
      'href="https://www.hunterdouglas.com/operating-systems/motorized/powerview-solar-charger"',
    );
    expect(html).toContain(
      'href="https://basc.pnnl.gov/resource-guides/shading-and-solar-control-windows-and-skylights"',
    );
  });

  it("formats human-readable source labels without raw truncated URL paths", () => {
    const long =
      "https://climate.weather.gc.ca/climate_normals/results_1991_2020_e.html?climate_id=3012205&dispBack=0&wbdisable=false";
    expect(displayLabelForSourceUrl(long)).toBe(
      "Results 1991 2020 E (climate.weather.gc.ca)",
    );
    const doeA =
      "https://www1.eere.energy.gov/buildings/publications/pdfs/building_america/measure_guide_windows.pdf#page=71";
    const doeB =
      "https://www1.eere.energy.gov/buildings/publications/pdfs/building_america/30percent_hot_dry.pdf#page=160";
    expect(displayLabelForSourceUrl(doeA)).toBe("Measure Guide Windows (eere.energy.gov)");
    expect(displayLabelForSourceUrl(doeB)).toBe("30 Percent Hot Dry (eere.energy.gov)");
    expect(displayLabelForSourceUrl(doeA, "U.S. DOE Building America Measure Guide: Windows")).toBe(
      "U.S. DOE Building America Measure Guide: Windows (eere.energy.gov)",
    );
    const html = buildResearchAndFactCheckingHtml({
      topic: "blinds",
      author: "Blind Magic",
      reviewedLabel: "November 2026",
      sourceUrls: [long, doeA, doeB],
    });
    expect(html).toContain(`href="${long.replace(/&/g, "&amp;")}"`);
    expect(html).not.toContain(">https://climate.weather.gc.ca/");
    expect(html).not.toContain("\u2026</a>");
    expect(html).toContain(">Measure Guide Windows (eere.energy.gov)</a>");
    expect(html).toContain(">30 Percent Hot Dry (eere.energy.gov)</a>");
  });

  it("uses data-source-title from promoted fact-source links in the disclosure block", () => {
    const src =
      '<p>See <a href="https://www1.eere.energy.gov/buildings/publications/pdfs/building_america/measure_guide_windows.pdf" data-fact-source="1" data-source-title="DOE Building America Windows Measure Guide">DOE window research</a>.</p>';
    const out = insertResearchAndFactCheckingDisclosure({
      html: src,
      topic: "indoor window coverings",
      author: "In the Shade",
      reviewedLabel: "December 2026",
      clientSiteUrl: "https://intheshadeflorida.com",
    });
    expect(out).toContain(">DOE Building America Windows Measure Guide (eere.energy.gov)</a>");
  });

  it("inserts disclosure immediately before FAQ", () => {
    const src = [
      "<p>Intro</p>",
      "<h2 id=\"thermal\">Thermal</h2>",
      "<p>Body</p>",
      '<h2 id="faq">FAQ</h2>',
      "<p>Q</p>",
    ].join("\n");
    const out = insertResearchAndFactCheckingDisclosure({
      html: src,
      topic: "window coverings",
      author: "Blind Magic",
      reviewedLabel: "March 2026",
      sourceUrls: ["https://example.com/source"],
      clientSiteUrl: "https://blindmagic.com",
    });
    const disclosureAt = out.indexOf(`id="${RESEARCH_DISCLOSURE_ANCHOR_ID}"`);
    const faqAt = out.indexOf('id="faq"');
    expect(disclosureAt).toBeGreaterThan(-1);
    expect(faqAt).toBeGreaterThan(disclosureAt);
  });

  it("replaces an existing disclosure block", () => {
    const src = [
      "<p>Intro</p>",
      `<h2 id="${RESEARCH_DISCLOSURE_ANCHOR_ID}">Research &amp; Fact-Checking</h2>`,
      "<p>Old disclosure</p>",
      '<h2 id="faq">FAQ</h2>',
      "<p>Q</p>",
    ].join("\n");
    const out = insertResearchAndFactCheckingDisclosure({
      html: src,
      topic: "blinds",
      author: "Blind Magic",
      reviewedLabel: "March 2026",
      sourceUrls: ["https://example.com/spec"],
    });
    expect(out.match(/research-and-fact-checking/g)?.length).toBe(1);
    expect(out).not.toContain("Old disclosure");
  });

  it("still emits author and review date attribution when no external sources were linked", () => {
    const src = "<p>Intro</p><h2>Details</h2><p>Body copy.</p>";
    const out = insertResearchAndFactCheckingDisclosure({
      html: src,
      topic: "blinds",
      author: "Blind Magic",
      reviewedLabel: "March 2026",
      sourceUrls: [],
    });
    expect(out).toContain(`id="${RESEARCH_DISCLOSURE_ANCHOR_ID}"`);
    expect(out).toContain("Written by Blind Magic. Research reviewed: March 2026.");
    expect(out).not.toContain("Primary source");
  });

  it("collects external citation URLs from both body and FAQ sections", () => {
    const src = [
      "<p>Intro</p>",
      '<div class="flo-faq"><h2 id="faq">FAQ</h2><details open><summary><h3>How does it work?</h3></summary><p>See <a href="https://www.hunterdouglas.com/powerview" data-fact-source="1">Hunter Douglas</a>.</p></details></div>',
    ].join("\n");
    const out = insertResearchAndFactCheckingDisclosure({
      html: src,
      topic: "motorized blinds",
      author: "Blind Magic",
      reviewedLabel: "December 2026",
      clientSiteUrl: "https://blindmagic.com",
    });
    expect(out).toContain('href="https://www.hunterdouglas.com/powerview"');
    expect(out.indexOf(`id="${RESEARCH_DISCLOSURE_ANCHOR_ID}"`)).toBeLessThan(
      out.indexOf('class="flo-faq"'),
    );
  });

  it("strips disclosure and skips client-host sources", () => {
    const html = [
      '<p><a href="https://blindmagic.com/blog/x">internal</a></p>',
      '<p><a href="https://energy.gov/guide">ext</a></p>',
      `<h2 id="${RESEARCH_DISCLOSURE_ANCHOR_ID}">Research &amp; Fact-Checking</h2>`,
      "<p>Old</p>",
    ].join("\n");
    const stripped = stripResearchDisclosureSection(html);
    expect(stripped).not.toContain(RESEARCH_DISCLOSURE_ANCHOR_ID);
    expect(stripped).not.toContain("Old");
    const urls = collectExternalSourceUrlsFromHtml(stripped, "https://blindmagic.com");
    expect(urls).toEqual(["https://energy.gov/guide"]);
  });

  it("preserves <div class=\"flo-faq\"> and balanced divs when called twice in a row", () => {
    const src = [
      "<p>Intro</p>",
      '<div class="flo-faq"><h2 id="faq">FAQ</h2><details open><summary><h3>Question?</h3></summary><p>Answer.</p></details></div>',
    ].join("\n");
    const once = insertResearchAndFactCheckingDisclosure({
      html: src,
      topic: "blinds repair",
      author: "In the Shade",
      reviewedLabel: "December 2026",
      clientSiteUrl: "https://intheshadeflorida.com",
    });
    const twice = insertResearchAndFactCheckingDisclosure({
      html: once,
      topic: "blinds repair",
      author: "In the Shade",
      reviewedLabel: "December 2026",
      clientSiteUrl: "https://intheshadeflorida.com",
    });
    expect(twice).toContain('<div class="flo-faq">');
    expect((twice.match(/<div\b/gi) ?? []).length).toBe(
      (twice.match(/<\/div\b/gi) ?? []).length,
    );
    expect(twice.indexOf(`id="${RESEARCH_DISCLOSURE_ANCHOR_ID}"`)).toBeLessThan(
      twice.indexOf('<div class="flo-faq">'),
    );
  });
});
