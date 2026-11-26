import { describe, expect, it } from "vitest";
import { containsModelScratchpad, stripModelScratchpad } from "@/lib/overview/strip-model-scratchpad";

describe("stripModelScratchpad", () => {
  it("removes drafting notes and keeps the real overview paragraphs", () => {
    const dirty = `<h2 id="overview">Overview</h2>\` section for an article comparing privacy.

**Drafting Overview Section**

I'm actively constructing the \`

<p>Comparing privacy with light filtering vs room darkening shades comes down to how each fabric handles indoor and outdoor light.</p>

**Drafting New Opening**

I'm currently focusing on crafting a fresh introductory paragraph for the page.

<p>Homeowners in Edmonton deal with sharp seasonal light shifts.</p>`;

    const clean = stripModelScratchpad(dirty);
    expect(containsModelScratchpad(dirty)).toBe(true);
    expect(containsModelScratchpad(clean)).toBe(false);
    expect(clean).toContain("Comparing privacy with light filtering");
    expect(clean).toContain("Homeowners in Edmonton");
    expect(clean).not.toContain("Drafting Overview");
    expect(clean).not.toContain("I'm actively constructing");
  });

  it("removes overview drafting notes and keeps the real bullets", () => {
    const dirty = `<h2 id="overview">Overview</h2>
<p>**Composing HTML Overview** **Formulating Overview Content** I'm refining the introductory paragraphs for the overview section. My aim is to clearly outline what follows.</p>
<ul><li><strong>Honeycomb Air Pockets</strong>: Insulating cells slow conductive heat loss.</li></ul>
<p>Cellular shades and thermal blinds slow cold downdrafts coming off freezing window glass.</p>`;
    const clean = stripModelScratchpad(dirty);
    expect(containsModelScratchpad(clean)).toBe(false);
    expect(clean).toContain("Honeycomb Air Pockets");
    expect(clean).toContain("Cellular shades and thermal blinds");
    expect(clean).not.toContain("Composing HTML");
    expect(clean).not.toContain("I'm refining");
  });

  it("removes leftover markdown labels and my-focus notes", () => {
    const dirty = `<p>Fitted Hunter Douglas cellular shades hold pockets of air.</p>
**Comparing Shade Options**
<p>My focus is on how these features perform against Edmonton winters.</p>
<p>My emphasis is on how their distinct features address both glass and perimeter drafts.</p>`;
    const clean = stripModelScratchpad(dirty);
    expect(containsModelScratchpad(clean)).toBe(false);
    expect(clean).toContain("Fitted Hunter Douglas");
    expect(clean).not.toContain("Comparing Shade Options");
    expect(clean).not.toContain("My focus");
    expect(clean).not.toContain("My emphasis");
  });

  it("drops leaked backtick HTML instructions", () => {
    const dirty = `<h2 id="overview">Overview</h2>\` tag within the HTML document, ensuring it's correctly formatted.

This involves creating the \`

<p>Edmonton homes lose winter warmth through windows in two ways.</p>`;
    const clean = stripModelScratchpad(dirty);
    expect(containsModelScratchpad(clean)).toBe(false);
    expect(clean).toContain("Edmonton homes lose winter warmth");
    expect(clean).not.toContain("tag within the HTML");
    expect(clean).not.toContain("This involves creating");
  });

  it("removes a stray quote note and text left after a table", () => {
    const dirty = `<p>The answer depends on the frame.</p>\n\n" This foundational piece will set the stage for the rest of the content.\n<table><tr><td>One</td></tr></table> the colder exposure.</p><ul><li>Keep this list.</li></ul>`;
    const clean = stripModelScratchpad(dirty);
    expect(clean).toContain("The answer depends on the frame.");
    expect(clean).toContain("Keep this list.");
    expect(clean).not.toContain("foundational piece");
    expect(clean).not.toContain("colder exposure");
  });
});
