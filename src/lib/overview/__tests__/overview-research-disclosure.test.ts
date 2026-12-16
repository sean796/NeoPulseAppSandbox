import { describe, expect, it } from "vitest";
import {
  buildResearchAndFactCheckingHtml,
  collectExternalSourceUrlsFromHtml,
  displayLabelForSourceUrl,
  EDITORIAL_NOTE_ANCHOR_ID,
  formatSpecialistEditorialAttribution,
  insertResearchAndFactCheckingDisclosure,
  mergeVerifiedPrimarySourceUrls,
  PULSE_EDITORIAL_NOTE_CLASS,
  RESEARCH_DISCLOSURE_ANCHOR_ID,
  stripResearchDisclosureSection,
} from "../overview-research-disclosure";

describe("overview-research-disclosure", () => {
  it("builds a compact pulse-editorial-note aside with specialist attribution", () => {
    const html = buildResearchAndFactCheckingHtml({
      topic: "energy efficient window coverings",
      author: "Blind Magic",
      reviewedLabel: "March 2026",
      sourceUrls: ["https://energy.gov/example"],
    });
    expect(html).toContain(`id="${EDITORIAL_NOTE_ANCHOR_ID}"`);
    expect(html).toContain(`class="${PULSE_EDITORIAL_NOTE_CLASS}"`);
    expect(html).toContain("<aside");
    expect(html).not.toContain("Research &amp; Fact-Checking");
    expect(html).not.toContain(`id="${RESEARCH_DISCLOSURE_ANCHOR_ID}"`);
    expect(html).toContain('href="https://energy.gov/example"');
    expect(html).toContain(">Example (energy.gov)</a>");
    expect(html).toContain(
      "Blind Magic Product &amp; Installation Specialists. Reviewed March 2026.",
    );
    expect(html).toContain("<strong>References</strong>");
    expect(html).toContain('data-fact-source="1"');
  });

  it("keeps the concise attribution line and omits References when there are no evidence URLs", () => {
    const html = buildResearchAndFactCheckingHtml({
      topic: "blinds",
      author: "Blind Magic",
      reviewedLabel: "November 2026",
      sourceUrls: [],
    });
    expect(html).toContain(`id="${EDITORIAL_NOTE_ANCHOR_ID}"`);
    expect(html).toContain(
      "Blind Magic Product &amp; Installation Specialists. Reviewed November 2026.",
    );
    expect(html).not.toContain("References");
  });

  it("formats specialist attribution without stacking Specialists twice", () => {
    expect(formatSpecialistEditorialAttribution("Blind Spot")).toBe(
      "Blind Spot Product & Installation Specialists",
    );
    expect(formatSpecialistEditorialAttribution("Blind Spot Product & Installation Specialists")).toBe(
      "Blind Spot Product & Installation Specialists",
    );
  });

  it("lists primary sources from fact-checker evidence URLs under References", () => {
    const html = buildResearchAndFactCheckingHtml({
      topic: "Hunter Douglas blinds cost",
      author: "Blind Magic",
      reviewedLabel: "November 2026",
      sourceUrls: [
        "https://www.hunterdouglas.com/operating-systems/motorized/powerview-solar-charger",
        "https://basc.pnnl.gov/resource-guides/shading-and-solar-control-windows-and-skylights",
      ],
    });
    expect(html).toContain("<strong>References</strong>");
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

  it("uses data-source-title from promoted fact-source links in the editorial note", () => {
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

  it("inserts editorial note immediately before FAQ", () => {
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
    const disclosureAt = out.indexOf(`id="${EDITORIAL_NOTE_ANCHOR_ID}"`);
    const faqAt = out.indexOf('id="faq"');
    expect(disclosureAt).toBeGreaterThan(-1);
    expect(faqAt).toBeGreaterThan(disclosureAt);
  });

  it("replaces an existing legacy Research & Fact-Checking H2 block", () => {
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
    expect(out).toContain(`id="${EDITORIAL_NOTE_ANCHOR_ID}"`);
    expect(out).not.toContain(`id="${RESEARCH_DISCLOSURE_ANCHOR_ID}"`);
    expect(out).not.toContain("Old disclosure");
    expect(out).not.toContain("Research &amp; Fact-Checking");
  });

  it("still emits specialist attribution when no external sources were linked", () => {
    const src = "<p>Intro</p><h2>Details</h2><p>Body copy.</p>";
    const out = insertResearchAndFactCheckingDisclosure({
      html: src,
      topic: "blinds",
      author: "Blind Magic",
      reviewedLabel: "March 2026",
      sourceUrls: [],
    });
    expect(out).toContain(`id="${EDITORIAL_NOTE_ANCHOR_ID}"`);
    expect(out).toContain(
      "Blind Magic Product &amp; Installation Specialists. Reviewed March 2026.",
    );
    expect(out).not.toContain("References");
  });

  it("collects external citation URLs from both body and FAQ sections", () => {
    const src = [
      "<p>Intro</p>",
      '<div class="flo-faq"><h2 id="faq">FAQ</h2><details open><summary>How does it work?</summary><p>See <a href="https://www.hunterdouglas.com/powerview" data-fact-source="1">Hunter Douglas</a>.</p></details></div>',
    ].join("\n");
    const out = insertResearchAndFactCheckingDisclosure({
      html: src,
      topic: "motorized blinds",
      author: "Blind Magic",
      reviewedLabel: "December 2026",
      clientSiteUrl: "https://blindmagic.com",
    });
    expect(out).toContain('href="https://www.hunterdouglas.com/powerview"');
    expect(out.indexOf(`id="${EDITORIAL_NOTE_ANCHOR_ID}"`)).toBeLessThan(
      out.indexOf('class="flo-faq"'),
    );
  });

  it("strips legacy H2 and pulse-editorial-note, and skips client-host sources", () => {
    const html = [
      '<p><a href="https://blindmagic.com/blog/x">internal</a></p>',
      '<p><a href="https://energy.gov/guide">ext</a></p>',
      `<h2 id="${RESEARCH_DISCLOSURE_ANCHOR_ID}">Research &amp; Fact-Checking</h2>`,
      "<p>Old</p>",
      `<aside class="${PULSE_EDITORIAL_NOTE_CLASS}" id="${EDITORIAL_NOTE_ANCHOR_ID}"><p>Prior note.</p></aside>`,
    ].join("\n");
    const stripped = stripResearchDisclosureSection(html);
    expect(stripped).not.toContain(RESEARCH_DISCLOSURE_ANCHOR_ID);
    expect(stripped).not.toContain(EDITORIAL_NOTE_ANCHOR_ID);
    expect(stripped).not.toContain("Old");
    expect(stripped).not.toContain("Prior note");
    const urls = collectExternalSourceUrlsFromHtml(stripped, "https://blindmagic.com");
    expect(urls).toEqual(["https://energy.gov/guide"]);
  });

  it("preserves <div class=\"flo-faq\"> and balanced divs when called twice in a row", () => {
    const src = [
      "<p>Intro</p>",
      '<div class="flo-faq"><h2 id="faq">FAQ</h2><details open><summary>Question?</summary><p>Answer.</p></details></div>',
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
    expect(twice.indexOf(`id="${EDITORIAL_NOTE_ANCHOR_ID}"`)).toBeLessThan(
      twice.indexOf('<div class="flo-faq">'),
    );
    expect((twice.match(new RegExp(PULSE_EDITORIAL_NOTE_CLASS, "g")) ?? []).length).toBe(1);
  });

  it("merges verifiedSourceUrls into the References list before FAQ", () => {
    const src = "<p>Intro with no outbound links yet.</p><h2 id=\"faq\">FAQ</h2><p>Q</p>";
    const out = insertResearchAndFactCheckingDisclosure({
      html: src,
      topic: "motorized shades",
      author: "DM Interiors",
      reviewedLabel: "December 2026",
      clientSiteUrl: "https://dminteriorsanddesign.com",
      verifiedSourceUrls: [
        "https://www.hunterdouglas.com/operating-systems/powerview-automation",
        "https://windowcoverings.org/",
      ],
    });
    expect(out).toContain("<strong>References</strong>");
    expect(out).toContain(
      'href="https://www.hunterdouglas.com/operating-systems/powerview-automation"',
    );
    expect(out).toContain('href="https://windowcoverings.org/"');
    expect(out.indexOf(`id="${EDITORIAL_NOTE_ANCHOR_ID}"`)).toBeLessThan(
      out.indexOf('id="faq"'),
    );
  });

  it("preserves mandatory harness Research H2 above References and omits duplicate boilerplate", () => {
    const src = [
      "<p>Intro</p>",
      '<h2 id="edge-gaps">Edge Gaps</h2>',
      "<p>Body copy.</p>",
      '<h2 id="research">Research</h2>',
      "<p>We checked Hunter Douglas mounting depth charts against out-of-square window frames in person. Those checks set whether side channels or an outside mount stop light bleed.</p>",
      '<div class="flo-faq"><h2 id="faq">FAQ</h2><details open><summary>Question?</summary><p>Answer.</p></details></div>',
    ].join("\n");
    const out = insertResearchAndFactCheckingDisclosure({
      html: src,
      topic: "light gaps around cellular shades",
      author: "Elite Shutters & Shadings",
      reviewedLabel: "December 2026",
      clientSiteUrl: "https://eliteshadings.com",
      verifiedSourceUrls: [
        "https://www.hunterdouglas.com/light-control",
        "https://energy.gov/energysaver/energy-efficient-window-coverings",
      ],
    });
    expect(out).toContain('<h2 id="research">Research</h2>');
    expect(out).toContain("We checked Hunter Douglas mounting depth charts");
    expect(out).not.toContain("This guide on light gaps around cellular shades was researched and verified");
    expect(out).toContain("<strong>References</strong>");
    expect(out).toContain('href="https://www.hunterdouglas.com/light-control"');
    expect(out).toContain(
      'href="https://energy.gov/energysaver/energy-efficient-window-coverings"',
    );
    const researchAt = out.indexOf('id="research"');
    const researchParagraphAt = out.indexOf("We checked Hunter Douglas mounting depth charts");
    const referencesAt = out.indexOf("<strong>References</strong>");
    const editorialAt = out.indexOf(`id="${EDITORIAL_NOTE_ANCHOR_ID}"`);
    const faqAt = out.indexOf('class="flo-faq"');
    expect(researchAt).toBeGreaterThan(-1);
    expect(researchParagraphAt).toBeGreaterThan(researchAt);
    expect(referencesAt).toBeGreaterThan(researchParagraphAt);
    expect(editorialAt).toBeGreaterThan(referencesAt);
    expect(faqAt).toBeGreaterThan(editorialAt);
    // References live under Research, not duplicated inside the attribution aside.
    const asideSlice = out.slice(editorialAt, faqAt);
    expect(asideSlice).not.toContain("<strong>References</strong>");
    expect(asideSlice).toContain("Product &amp; Installation Specialists. Reviewed December 2026.");
  });

  it("re-insert keeps a single References list under Research with the same links", () => {
    const src = [
      '<h2 id="research">Research</h2>',
      "<p>Hardware and material requirements for wood blinds repair were evaluated.</p>",
      '<div class="flo-faq"><h2 id="faq">FAQ</h2><details open><summary>Q?</summary><p>A.</p></details></div>',
    ].join("\n");
    const once = insertResearchAndFactCheckingDisclosure({
      html: src,
      topic: "wood blinds repair",
      author: "In the Shade",
      reviewedLabel: "December 2026",
      clientSiteUrl: "https://intheshadeflorida.com",
      verifiedSourceUrls: [
        "https://www.hunterdouglas.com/blinds/wood-blinds",
        "https://energy.gov/energysaver/window-coverings",
      ],
    });
    const twice = insertResearchAndFactCheckingDisclosure({
      html: once,
      topic: "wood blinds repair",
      author: "In the Shade",
      reviewedLabel: "December 2026",
      clientSiteUrl: "https://intheshadeflorida.com",
    });
    expect((twice.match(/<strong>References<\/strong>/g) ?? []).length).toBe(1);
    expect(twice).toContain('href="https://www.hunterdouglas.com/blinds/wood-blinds"');
    expect(twice).toContain('href="https://energy.gov/energysaver/window-coverings"');
    const researchParagraphAt = twice.indexOf("Hardware and material requirements");
    const referencesAt = twice.indexOf("<strong>References</strong>");
    expect(referencesAt).toBeGreaterThan(researchParagraphAt);
  });

  it("mergeVerifiedPrimarySourceUrls drops Google goto and bare google.com citations", () => {
    const urls = mergeVerifiedPrimarySourceUrls({
      html: [
        '<p><a href="https://google.com/goto?url=CAES_MASKED" data-fact-source="1">Goto</a></p>',
        '<p><a href="https://www.canada.ca/en/services/benefits/publicpensions/cpp">CPP</a></p>',
      ].join("\n"),
      clientSiteUrl: "https://kwbllp.com",
      verifiedSourceUrls: ["https://www.google.com/", "https://www.canada.ca/en/services/benefits/publicpensions/cpp"],
    });
    expect(urls).toEqual(["https://www.canada.ca/en/services/benefits/publicpensions/cpp"]);
    expect(urls.join(" ")).not.toMatch(/google\.com/i);
  });

  it("mergeVerifiedPrimarySourceUrls prefers verified URLs and skips client host", () => {
    const urls = mergeVerifiedPrimarySourceUrls({
      html: '<p><a href="https://energy.gov/guide">DOE</a></p>',
      clientSiteUrl: "https://dminteriorsanddesign.com",
      verifiedSourceUrls: [
        "https://www.hunterdouglas.com/shades",
        "https://dminteriorsanddesign.com/blog/x",
      ],
    });
    expect(urls[0]).toBe("https://www.hunterdouglas.com/shades");
    expect(urls).toContain("https://energy.gov/guide");
    expect(urls.some((u) => u.includes("dminteriorsanddesign.com"))).toBe(false);
  });

  it("never lists the connected site as a Reference even when sourceUrls includes own pages", () => {
    const src = [
      '<h2 id="research">Research</h2>',
      "<p>Hardware requirements were checked against manufacturer documentation.</p>",
      '<div class="flo-faq"><h2 id="faq">FAQ</h2><details open><summary>Q?</summary><p>A.</p></details></div>',
    ].join("\n");
    const out = insertResearchAndFactCheckingDisclosure({
      html: src,
      topic: "blind repair",
      author: "Blind Magic",
      reviewedLabel: "December 2026",
      clientSiteUrl: "https://blindmagic.com",
      sourceUrls: [
        "https://help.hunterdouglas.com/hc/en-us/articles/42770291229076-PowerView-Battery-Wand-Identification",
        "https://blindmagic.com/blinds-repairs/",
        "https://blindmagic.com/blinds-repairs/service-price-list/",
      ],
    });
    expect(out).toContain(
      'href="https://help.hunterdouglas.com/hc/en-us/articles/42770291229076-PowerView-Battery-Wand-Identification"',
    );
    expect(out).not.toContain("https://blindmagic.com/blinds-repairs/");
    expect(out).not.toContain("https://blindmagic.com/blinds-repairs/service-price-list/");
  });
});
