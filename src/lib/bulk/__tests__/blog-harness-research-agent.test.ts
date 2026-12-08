import { describe, expect, it } from "vitest";
import {
  BLOG_HARNESS_RESEARCH_AGENT_ID,
  BLOG_HARNESS_RESEARCH_TITLE,
  HARNESS_RESEARCH_ANCHOR_ID,
  buildBlogHarnessResearchAgent,
  isBlogHarnessResearchAgent,
} from "@/lib/bulk/blog-harness-research-agent";
import { splitBlogHarnessBodyAndOverview } from "@/lib/bulk/blog-harness-summary-agent";
import { buildBulkHarnessOutlineFromAgents } from "@/lib/bulk/bulk-harness-outline";
import { buildHarnessSectionAnchorMap } from "@/lib/bulk/harness-section-anchor-ids";
import {
  assertHarnessResearchProseComplete,
  assertStitchedHarnessArticle,
  prepareHarnessSectionHtml,
  validateHarnessSectionOrThrow,
} from "@/lib/bulk/harness-section-validate";
import { generateSingleSectionPrompt } from "@/lib/prompt-builders/core";
import { injectHarnessH2AnchorIdsForStitchedBlog } from "@/lib/overview/overview-harness-html-sections";
import { isEligibleHeadingSection } from "@/lib/content-generation/ensure-links-per-section-helpers";

describe("blog-harness-research-agent", () => {
  it("builds a stable mandatory Research agent config", () => {
    const agent = buildBlogHarnessResearchAgent();
    expect(agent.id).toBe(BLOG_HARNESS_RESEARCH_AGENT_ID);
    expect(agent.title).toBe(BLOG_HARNESS_RESEARCH_TITLE);
    expect(HARNESS_RESEARCH_ANCHOR_ID).toBe("research");
  });

  it("detects duplicate Research agents by id or title", () => {
    expect(isBlogHarnessResearchAgent({ id: BLOG_HARNESS_RESEARCH_AGENT_ID, title: "x" })).toBe(true);
    expect(isBlogHarnessResearchAgent({ id: "other", title: "Research" })).toBe(true);
    expect(isBlogHarnessResearchAgent({ id: "other", title: "Our Research" })).toBe(true);
    expect(isBlogHarnessResearchAgent({ id: "other", title: "Research & Fact-Checking" })).toBe(true);
    expect(isBlogHarnessResearchAgent({ id: "other", title: "Cost Factors" })).toBe(false);
  });

  it("strips duplicate Research agents from bodyAgents in splitBlogHarnessBodyAndOverview", () => {
    const { bodyAgents, overviewAgent } = splitBlogHarnessBodyAndOverview([
      { id: "ai-overview-summary", step: 1, title: "Overview", description: "", features: [] },
      { id: "body-1", step: 2, title: "Edge Gap Causes", description: "", features: [] },
      { id: "dup-research", step: 3, title: "Research", description: "", features: [] },
    ]);
    expect(overviewAgent?.title).toBe("Overview");
    expect(bodyAgents.map((a) => a.title)).toEqual(["Edge Gap Causes"]);
  });

  it("generates an HTML prompt for one grounded Research paragraph with no References list", () => {
    const prompt = generateSingleSectionPrompt(buildBlogHarnessResearchAgent(), "html");
    expect(prompt).toContain('<h2 id="research">Research</h2>');
    expect(prompt).toContain("3 to 4 complete sentences");
    expect(prompt).toContain("FORBIDDEN: bullet lists, numbered lists, tables");
  });

  it("normalizes and validates Research HTML and requires it when requireResearch is true", () => {
    const raw =
      "<h2>Our Research</h2>\nWe cross-checked Hunter Douglas LiteRise and Duette side-channel clearances against manufacturer mounting depth charts. Installers verify casing squareness and sill clearance on site before ordering. Those specs determine whether an inside channel or outside mount blocks edge glare.";
    const prepared = prepareHarnessSectionHtml(raw, {
      title: BLOG_HARNESS_RESEARCH_TITLE,
      isOverview: false,
      isResearch: true,
    });
    expect(prepared).toContain('<h2 id="research">Research</h2>');
    expect(prepared).toContain("<p>We cross-checked Hunter Douglas");
    expect(() => assertHarnessResearchProseComplete(prepared)).not.toThrow();
    expect(() =>
      validateHarnessSectionOrThrow(prepared, {
        title: BLOG_HARNESS_RESEARCH_TITLE,
        isOverview: false,
        isResearch: true,
      }),
    ).not.toThrow();

    const stitchedWithoutResearch = `<p id="answer">One. Two.</p><h2 id="overview">Overview</h2><p>Lead.</p><h2 id="edge-gaps">Edge Gaps</h2><p>Body.</p>`;
    expect(() =>
      assertStitchedHarnessArticle(stitchedWithoutResearch, {
        requireIllustrative: false,
        requireResearch: true,
      }),
    ).toThrow(/Research section missing/);

    const stitchedWithResearch = `${stitchedWithoutResearch}\n\n${prepared}`;
    expect(() =>
      assertStitchedHarnessArticle(stitchedWithResearch, {
        requireIllustrative: false,
        requireResearch: true,
      }),
    ).not.toThrow();
  });

  it("rejects lists inside Research section", () => {
    expect(() =>
      assertHarnessResearchProseComplete('<h2 id="research">Research</h2><ul><li>Bad</li></ul>'),
    ).toThrow(/without lists or tables/);
  });

  it("excludes Research from Overview body anchors, body anchor injection slots, and internal-link floor", () => {
    const outline = buildBulkHarnessOutlineFromAgents([
      { id: "b1", step: 1, title: "Side Channels", description: "", features: [] },
      buildBlogHarnessResearchAgent(),
    ]);
    const anchors = buildHarnessSectionAnchorMap(outline);
    expect(anchors.map((a) => a.anchorId)).toEqual(["side-channels"]);

    const stitched = [
      '<p id="answer">One. Two.</p>',
      '<h2 id="overview">Overview</h2><p>Lead.</p>',
      '<h2>Side Channels</h2><p>Body.</p>',
      '<h2>Research</h2><p>Method details.</p>',
    ].join("\n");
    const anchored = injectHarnessH2AnchorIdsForStitchedBlog(stitched, anchors);
    expect(anchored).toContain('<h2 id="side-channels">Side Channels</h2>');
    expect(anchored).toContain('<h2 id="research">Research</h2>');
    expect(isEligibleHeadingSection('<h2 id="research">Research</h2><p>Method details.</p>')).toBe(false);
  });
});
