import { describe, expect, it } from "vitest";
import { promoteFactSourceMarkdownLinks } from "../fact-source-markdown-link";
import {
  applyProductFactCheckEdits,
  assertProductFactCheckerModel,
  FACT_CHECKER_STEP_LABEL,
  FACT_SOURCE_ATTR,
  softFinishProductFactCheckEdits,
  validateProductFactEdit,
  wrapAnchorInReplacement,
} from "../product-fact-checker";

describe("FACT_CHECKER_STEP_LABEL", () => {
  it("is Fact checker", () => {
    expect(FACT_CHECKER_STEP_LABEL).toBe("Facts, originality, and authority checker");
  });
});

describe("wrapAnchorInReplacement", () => {
  it("rejects an empty anchor or sourceUrl", () => {
    expect(() => wrapAnchorInReplacement("Sentence.", "", "")).toThrow(/non-empty/);
    expect(() =>
      wrapAnchorInReplacement("Sentence with Hunter Douglas.", "Hunter Douglas", ""),
    ).toThrow(/non-empty/);
  });

  it("wraps the anchor in a markdown evidence link", () => {
    const out = wrapAnchorInReplacement(
      "PowerView is listed in the Hunter Douglas guide.",
      "Hunter Douglas guide",
      "https://www.hunterdouglas.com/powerview",
    );
    expect(out).toBe(
      'PowerView is listed in the [Hunter Douglas guide](https://www.hunterdouglas.com/powerview "fact-source").',
    );
    expect(out).not.toContain("<a ");
  });
});

describe("validateProductFactEdit", () => {
  it("rejects a kept claim with no http source", () => {
    expect(() =>
      validateProductFactEdit(
        {
          quote: "Saves 40% on heating.",
          verdict: "supported",
          replacement: "Saves 40% on heating.",
          anchor: "Saves 40%",
          sourceUrl: "",
          sourceTitle: "",
          qualification: "",
        },
        "blindmagic.com",
      ),
    ).toThrow(/http\(s\) sourceUrl/);
  });

  it("rejects a client-site source", () => {
    expect(() =>
      validateProductFactEdit(
        {
          quote: "SoftTouch is a headrail wand.",
          verdict: "supported",
          replacement: "SoftTouch is a headrail wand per SoftTouch.",
          anchor: "SoftTouch",
          sourceUrl: "https://www.blindmagic.com/softtouch",
          sourceTitle: "Client",
          qualification: "",
        },
        "blindmagic.com",
      ),
    ).toThrow(/client site/);
  });

  it("allows omit with empty replacement", () => {
    const out = validateProductFactEdit(
      {
        quote: "Saves 97% of heat.",
        verdict: "omit",
        replacement: "",
        anchor: "",
        sourceUrl: "",
        sourceTitle: "",
        qualification: "",
      },
      "blindmagic.com",
    );
    expect(out.replacement).toBe("");
    expect(out.verdict).toBe("omit");
  });
});

describe("applyProductFactCheckEdits", () => {
  it("inserts a manufacturer evidence link for a supported claim", () => {
    const html =
      "<p>PowerView schedules shades from the app.</p><p>Other copy.</p>";
    const out = applyProductFactCheckEdits(
      html,
      [
        {
          quote: "PowerView schedules shades from the app.",
          verdict: "supported",
          replacement: "PowerView schedules shades from the app per Hunter Douglas.",
          anchor: "Hunter Douglas",
          sourceUrl: "https://www.hunterdouglas.com/operating-systems/powerview",
          sourceTitle: "Hunter Douglas PowerView",
          qualification: "",
        },
      ],
      { clientHost: "blindmagic.com" },
    );
    expect(out).toContain(
      '[Hunter Douglas](https://www.hunterdouglas.com/operating-systems/powerview "fact-source|Hunter Douglas PowerView")',
    );
    expect(out).not.toContain("<a ");
    expect(out).not.toContain("PowerView schedules shades from the app.</p>");
  });

  it("rejects an omit that would blank a table cell", () => {
    const cell = "Usually sold in standard widths.";
    const html = `<table><tr><td>Measurement</td><td>${cell}</td></tr></table>`;
    expect(() =>
      applyProductFactCheckEdits(
        html,
        [
          {
            quote: cell,
            verdict: "omit",
            replacement: "",
            anchor: "",
            sourceUrl: "",
            sourceTitle: "",
            qualification: "",
          },
        ],
        { clientHost: "blindmagic.com" },
      ),
    ).toThrow(/blank a table cell/);
  });

  it("deletes an unsourced claim sentence", () => {
    const html = "<p>This wand lasts 500 hours on one charge. Nearby sentence stays.</p>";
    const out = applyProductFactCheckEdits(
      html,
      [
        {
          quote: "This wand lasts 500 hours on one charge.",
          verdict: "omit",
          replacement: "",
          anchor: "",
          sourceUrl: "",
          sourceTitle: "",
          qualification: "",
        },
      ],
      { clientHost: "blindmagic.com" },
    );
    expect(out).not.toContain("500 hours");
    expect(out).toContain("Nearby sentence stays.");
  });

  it("rejects a quote that appears more than once", () => {
    const sentence = "Standard three-panel bay windows typically span 126 to 184 inches.";
    const html = `<p>${sentence}</p><p>${sentence}</p>`;
    expect(() =>
      applyProductFactCheckEdits(
        html,
        [
          {
            quote: sentence,
            verdict: "omit",
            replacement: "",
            anchor: "",
            sourceUrl: "",
            sourceTitle: "",
            qualification: "",
          },
        ],
        { clientHost: "blindmagic.com" },
      ),
    ).toThrow(/quote appears more than once/);
  });

  it("updates every copy when a repeated quote is accepted", () => {
    const sentence = "Standard three-panel bay windows typically span 126 to 184 inches.";
    const html = `<p>${sentence}</p><p>Other.</p><p>${sentence}</p>`;
    const out = applyProductFactCheckEdits(
      html,
      [
        {
          quote: sentence,
          verdict: "supported",
          replacement: "Bay windows vary by manufacturer.",
          anchor: "manufacturer",
          sourceUrl: "https://www.hunterdouglas.com/bay",
          sourceTitle: "Hunter Douglas",
          qualification: "",
        },
      ],
      { clientHost: "blindmagic.com", replaceRepeatedQuotes: true },
    );
    expect(out).not.toContain(sentence);
    expect(out.match(/Bay windows vary by/g)).toHaveLength(2);
    expect(out).toContain('[manufacturer](https://www.hunterdouglas.com/bay "fact-source|Hunter Douglas")');
  });

  it("rejects a quote missing from the article", () => {
    expect(() =>
      applyProductFactCheckEdits(
        "<p>Hello.</p>",
        [
          {
            quote: "Missing claim text.",
            verdict: "omit",
            replacement: "",
            anchor: "",
            sourceUrl: "",
            sourceTitle: "",
            qualification: "",
          },
        ],
        { clientHost: "blindmagic.com" },
      ),
    ).toThrow(/quote not found/);
  });
});

describe("validateProductFactEdit plain text", () => {
  it("rejects HTML the model wrote into the replacement", () => {
    expect(() =>
      validateProductFactEdit(
        {
          quote: "Cellular shades reduce heat loss.",
          verdict: "supported",
          replacement:
            "Cellular shades reduce heat loss; see the <a href=\"https://www.energy.gov/doc\" rel='nofollow'>Department of Energy</a>.",
          anchor: "Department of Energy",
          sourceUrl: "https://www.energy.gov/doc",
          sourceTitle: "DOE",
          qualification: "",
        },
        "blindmagic.com",
      ),
    ).toThrow(/plain text/);
  });
});

describe("promoteFactSourceMarkdownLinks", () => {
  it("turns a markdown citation into an evidence anchor at upload", () => {
    const markdown = wrapAnchorInReplacement(
      "See the Department of Energy explanation.",
      "Department of Energy",
      "https://www.energy.gov/documents/shades.pdf",
    );
    const html = promoteFactSourceMarkdownLinks(`<p>${markdown}</p>`);
    expect(html).toContain(`${FACT_SOURCE_ATTR}="1"`);
    expect(html).toContain('rel="nofollow noopener noreferrer"');
    expect(html).toContain('href="https://www.energy.gov/documents/shades.pdf"');
    expect(html).toContain(">Department of Energy</a>");
    expect(html).not.toContain('"fact-source"');
  });

  it("strips broken empty fact-source leftovers", () => {
    const html =
      '<p>[]("fact-source")In Devon, Alberta winters demand insulation. []( "fact-source")Choose the material carefully.</p>';
    const out = promoteFactSourceMarkdownLinks(html);
    expect(out).toContain("In Devon, Alberta winters demand insulation.");
    expect(out).toContain("Choose the material carefully.");
    expect(out).not.toContain("fact-source");
    expect(out).not.toContain("[](");
  });
});

describe("assertProductFactCheckerModel", () => {
  it("rejects unhandledQuotes", () => {
    expect(() =>
      assertProductFactCheckerModel({
        edits: [],
        unhandledQuotes: ["Saves 40% on heating bills."],
      }),
    ).toThrow(/unhandled/);
  });

  it("returns edits when unhandledQuotes is empty", () => {
    const edits = assertProductFactCheckerModel({ edits: [], unhandledQuotes: [] });
    expect(edits).toEqual([]);
  });
});

describe("softFinishProductFactCheckEdits", () => {
  it("applies improve edits without inserting an empty fact-source citation", () => {
    const quote = "Window treatments help every Devon homeowner.";
    const html = `<p>${quote}</p>`;
    const out = softFinishProductFactCheckEdits(
      html,
      [
        {
          quote,
          verdict: "improve",
          replacement:
            "In Devon, Alberta winters, honeycomb shades cut heat loss on north-facing glass.",
          anchor: "",
          sourceUrl: "",
          sourceTitle: "",
          qualification: "",
        },
      ],
      "blindmagic.com",
    );
    expect(out).toContain("honeycomb shades cut heat loss");
    expect(out).not.toContain("fact-source");
    expect(out).not.toContain("[](");
  });

  it("keeps table cell text when the only edit would blank the cell", () => {
    const cell = "Thermal lining adds a second fabric.";
    const html = `<table><tr><td>Lining</td><td>${cell}</td></tr></table>`;
    const out = softFinishProductFactCheckEdits(
      html,
      [
        {
          quote: cell,
          verdict: "omit",
          replacement: "",
          anchor: "",
          sourceUrl: "",
          sourceTitle: "",
          qualification: "",
        },
      ],
      "blindmagic.com",
    );
    expect(out).toContain(cell);
    expect(out).not.toContain("<td></td>");
  });

  it("omits a partially_supported claim when qualification is missing from replacement", () => {
    const quote =
      "Steel measuring tapes provide the required accuracy when recording window dimensions.";
    const html = `<p>${quote} Keep this.</p>`;
    const out = softFinishProductFactCheckEdits(
      html,
      [
        {
          quote,
          verdict: "partially_supported",
          replacement: "Steel measuring tapes are used for window openings.",
          anchor: "Steel measuring tapes",
          sourceUrl: "https://www.nist.gov/pml/owm",
          sourceTitle: "NIST",
          qualification: "accuracy depends on tape class and technique",
        },
      ],
      "nightdaydecor.com",
    );
    expect(out).not.toContain("Steel measuring tapes");
    expect(out).toContain("Keep this.");
  });

  it("keeps a valid supported edit while omitting an invalid sibling", () => {
    const good = "PowerView schedules shades from the app.";
    const bad = "This wand lasts 500 hours on one charge.";
    const html = `<p>${good}</p><p>${bad}</p><p>Footer.</p>`;
    const out = softFinishProductFactCheckEdits(
      html,
      [
        {
          quote: good,
          verdict: "supported",
          replacement: "PowerView schedules shades from the app per Hunter Douglas.",
          anchor: "Hunter Douglas",
          sourceUrl: "https://www.hunterdouglas.com/powerview",
          sourceTitle: "Hunter Douglas",
          qualification: "",
        },
        {
          quote: bad,
          verdict: "partially_supported",
          replacement: "Battery life varies by model.",
          anchor: "Battery life",
          sourceUrl: "https://www.hunterdouglas.com/battery",
          sourceTitle: "Hunter Douglas",
          qualification: "no published 500-hour figure",
        },
      ],
      "blindmagic.com",
    );
    expect(out).toContain(
      '[Hunter Douglas](https://www.hunterdouglas.com/powerview "fact-source|Hunter Douglas")',
    );
    expect(out).not.toContain("500 hours");
    expect(out).toContain("Footer.");
  });

  it("refuses partial-sentence clause omits so sentences are never truncated", () => {
    const html = [
      "<p>In Stuart, Florida, coastal salt air and June-to-September humidity frequently corrode metal brackets, stiffen headrails, and cause fabric mildew, so the visit determines whether parts replacement works.</p>",
      "<p>At In the Shade, we unclip the headrail to inspect bracket depth, test lift-cord tension, and check clutch wear before recommending a hardware swap.</p>",
      "<p>Homeowners dealing with frayed cords, corroded brackets, or stalled motorized rails should book a visit.</p>",
    ].join("\n");
    const out = softFinishProductFactCheckEdits(
      html,
      [
        {
          quote: "fabric mildew",
          verdict: "omit",
          replacement: "",
          anchor: "",
          sourceUrl: "",
          sourceTitle: "",
          qualification: "",
        },
        {
          quote: "check clutch wear ",
          verdict: "omit",
          replacement: "",
          anchor: "",
          sourceUrl: "",
          sourceTitle: "",
          qualification: "",
        },
        {
          quote: "frayed cords",
          verdict: "omit",
          replacement: "",
          anchor: "",
          sourceUrl: "",
          sourceTitle: "",
          qualification: "",
        },
      ],
      "intheshadeflorida.com",
    );
    expect(out).toContain("and cause fabric mildew, so");
    expect(out).toContain("and check clutch wear before recommending");
    expect(out).toContain("dealing with frayed cords, corroded brackets");
    expect(out).not.toContain("and cause, so");
    expect(out).not.toContain("and before recommending");
    expect(out).not.toContain("dealing with, corroded");
  });
});
