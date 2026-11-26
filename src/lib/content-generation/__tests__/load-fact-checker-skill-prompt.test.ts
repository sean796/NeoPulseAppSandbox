import { describe, expect, it } from "vitest";
import {
  buildFactCheckerExtractSystemPrompt,
  buildFactCheckerExtractUserPrompt,
  buildFactCheckerLatestYearBlock,
  buildProductFactCheckerClaimsUser,
  buildProductFactCheckerSystemPrompt,
  getFactCheckerLatestYear,
  getFactCheckerRulesBody,
  getFactCheckerSkillBody,
  stripSkillFrontmatter,
} from "../load-fact-checker-skill-prompt";

describe("stripSkillFrontmatter", () => {
  it("removes YAML frontmatter", () => {
    const out = stripSkillFrontmatter("---\nname: x\n---\n\n# Body\n");
    expect(out.startsWith("# Body")).toBe(true);
    expect(out).not.toContain("name: x");
  });
});

describe("getFactCheckerLatestYear", () => {
  it("returns the calendar year", () => {
    expect(getFactCheckerLatestYear(new Date("2026-11-17T12:00:00Z"))).toBe(2026);
  });
});

describe("buildProductFactCheckerSystemPrompt", () => {
  it("loads the live skill and rules into the system prompt", () => {
    const skill = getFactCheckerSkillBody();
    const rules = getFactCheckerRulesBody();
    expect(skill).toContain("Fact Checker");
    expect(rules).toContain("Source priority");
    expect(rules).toContain("Competitive-neutral");
    expect(rules).toContain("LATEST_YEAR");
    expect(rules).toContain("In-article post check");
    expect(rules).toContain("exactly once");

    const year = getFactCheckerLatestYear();
    const system = buildProductFactCheckerSystemPrompt();
    expect(system).toContain(skill.slice(0, 40));
    expect(system).toContain("Competitive-neutral");
    expect(system).toContain("IN-ARTICLE MODE");
    expect(system).toContain("You validate SAVED QUOTES only");
    expect(system).toContain("You do not receive the article body");
    expect(system).toContain("verdict: supported | partially_supported | contradicted | omit | improve");
    expect(system).toContain("originality and authority");
    expect(system).toContain("exactly once");
    expect(system).toContain("Do not fail the post because a sentence was repeated");
    expect(system).toContain("qualification must appear inside replacement as natural prose");
    expect(system).toContain("Sound like a careful trade editor");
    expect(system).toContain("the source does not establish");
    expect(system).toContain("Never stop the post");
    expect(system).toContain("unhandledQuotes");
    expect(system).toContain('Do not return sourceUrl "" or anchor "" for that sentence');
    expect(skill).toContain("online model never receives the page body");
    expect(rules).toContain("Editorial voice (required)");
    expect(system).toContain(buildFactCheckerLatestYearBlock(year));
    expect(system).toContain(`LATEST_YEAR=${year}`);
    expect(system.trimEnd().endsWith("Prefer current-year primary sources.")).toBe(true);
    expect(system).not.toMatch(/^---\s*\nname:/);
  });
});

describe("buildProductFactCheckerClaimsUser", () => {
  it("lists saved quotes and never includes article HTML", () => {
    const quote = "PowerView can tilt the vanes.";
    const user = buildProductFactCheckerClaimsUser({
      quotes: [quote],
      macro: {
        name: "Blind Magic",
        siteUrl: "https://blindmagic.com",
        city: "Edmonton",
        state: "Alberta",
        country: "Canada",
      },
      keyword: "PowerView",
      title: "PowerView guide",
    });
    expect(user).toContain("SAVED QUOTES:");
    expect(user).toContain(`1. ${quote}`);
    expect(user).toContain("You do not have the article body");
    expect(user).not.toContain("ARTICLE HTML");
    expect(user).not.toContain("<p>");
  });
});

describe("buildFactCheckerExtract prompts", () => {
  it("asks the research model for exact section quotes", () => {
    expect(buildFactCheckerExtractSystemPrompt()).toContain("At most two quotes");
    const user = buildFactCheckerExtractUserPrompt("Cellular shades cut heat loss.", "Energy");
    expect(user).toContain("Section title: Energy");
    expect(user).toContain("SECTION TEXT:");
    expect(user).toContain("Cellular shades cut heat loss.");
  });
});
