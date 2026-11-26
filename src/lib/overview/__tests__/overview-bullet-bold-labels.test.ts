import { describe, expect, it } from "vitest";
import {
  dropPlaceholderOverviewBullets,
  ensureOverviewBulletBoldLabels,
  overviewBulletsHaveBoldLabels,
} from "@/lib/overview/overview-bullet-bold-labels";

describe("ensureOverviewBulletBoldLabels", () => {
  it("wraps plain Label, description as strong Label:", () => {
    const html = `<ul><li>Cost Breakdown, discover the average costs.</li><li>Key Factors, learn about materials.</li><li>Types & Pricing, explore options.</li></ul>`;
    const out = ensureOverviewBulletBoldLabels(html);
    expect(out).toContain("<strong>Cost Breakdown</strong>: discover");
    expect(out).toContain("<strong>Key Factors</strong>: learn");
    expect(out).toContain("<strong>Types & Pricing</strong>: explore");
    expect(overviewBulletsHaveBoldLabels(out)).toBe(true);
  });

  it("converts bold Label, to bold Label:", () => {
    const html = `<ul><li><strong>Construction</strong>, honeycomb shades feature cellular design.</li><li><strong>Energy Efficiency</strong>, cellular structure helps.</li><li><strong>Aesthetics & Light Control</strong>, pleated shades offer a classic look.</li></ul>`;
    const out = ensureOverviewBulletBoldLabels(html);
    expect(out).toContain("<strong>Construction</strong>: honeycomb");
    expect(out).toContain("<strong>Energy Efficiency</strong>: cellular");
    expect(out).toContain("<strong>Aesthetics & Light Control</strong>: pleated");
    expect(out).not.toContain("</strong>,");
  });

  it("leaves already-correct bold Label: alone", () => {
    const html = `<ul><li><strong>Cost</strong>: one.</li><li><strong>Key</strong>: two.</li><li><strong>Types</strong>: three.</li></ul>`;
    expect(ensureOverviewBulletBoldLabels(html)).toBe(html);
  });

  it("converts markdown **Label**: prefix inside li", () => {
    const html = `<ul><li>**Extreme Temperature Variations**: Honeycomb cells help insulate.</li></ul>`;
    const out = ensureOverviewBulletBoldLabels(html);
    expect(out).toContain("<strong>Extreme Temperature Variations</strong>: Honeycomb");
    expect(out).not.toContain("**");
  });
});

describe("dropPlaceholderOverviewBullets", () => {
  it("removes Label: sentence... and keeps a real bullet", () => {
    const html = `<ul><li><strong>Label</strong>: sentence...</li><li><strong>Honeycomb Air Pockets</strong>: trap still air at the glass.</li></ul>`;
    const out = dropPlaceholderOverviewBullets(html);
    expect(out.dropped).toBe(1);
    expect(out.remainingBullets).toBe(1);
    expect(out.html).not.toContain("<strong>Label</strong>");
    expect(out.html).not.toContain("sentence...");
    expect(out.html).toContain("<strong>Honeycomb Air Pockets</strong>: trap still air at the glass.");
  });

  it("drops bullets whose body is only description", () => {
    const html = `<ul><li><strong>Cost</strong>: description</li><li><strong>Fit</strong>: match the room.</li></ul>`;
    const out = dropPlaceholderOverviewBullets(html);
    expect(out.dropped).toBe(1);
    expect(out.remainingBullets).toBe(1);
    expect(out.html).toContain("<strong>Fit</strong>: match the room.");
  });
});
