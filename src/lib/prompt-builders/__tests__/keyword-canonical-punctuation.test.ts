import { describe, expect, it } from "vitest";
import { forceAllTitleCase } from "../title-rules";
import {
  applyCanonicalKeywordPunctuation,
  applyTitleCaseEveryWord,
  buildKeywordPunctuationPromptBlock,
  resolveWritingKeyword,
} from "@/lib/prompt-builders/keyword-canonical-punctuation";

describe("applyCanonicalKeywordPunctuation", () => {
  it("hyphenates xray to X-ray", () => {
    expect(applyCanonicalKeywordPunctuation("dental xray safety")).toBe("dental X-ray safety");
  });

  it("hyphenates x ray to X-ray", () => {
    expect(applyCanonicalKeywordPunctuation("dental x ray safety")).toBe("dental X-ray safety");
  });

  it("leaves veneers vs crowns unchanged", () => {
    expect(applyCanonicalKeywordPunctuation("veneers vs crowns")).toBe("veneers vs crowns");
  });

  it("hyphenates ecommerce", () => {
    expect(applyCanonicalKeywordPunctuation("ecommerce solutions")).toBe("e-commerce solutions");
  });

  it("hyphenates covid 19", () => {
    expect(applyCanonicalKeywordPunctuation("covid 19 updates")).toBe("COVID-19 updates");
  });
});

describe("buildKeywordPunctuationPromptBlock", () => {
  it("includes STORED and WRITING lines when they differ", () => {
    const block = buildKeywordPunctuationPromptBlock("dental xray safety");
    expect(block).toContain("STORED FOCUS KEYWORD");
    expect(block).toContain("dental xray safety");
    expect(block).toContain("WRITING KEYWORD (use in titles");
    expect(block).toContain("Dental X-Ray Safety");
  });

  it("uses short form when stored equals writing", () => {
    const block = buildKeywordPunctuationPromptBlock("veneers vs crowns");
    expect(block).not.toContain("STORED FOCUS KEYWORD");
    expect(block).toContain('Focus keyword: "veneers vs crowns"');
    expect(block).toContain(". durable window coverings");
    expect(block).toContain("next sentence starts with a capital letter");
  });
});

describe("applyTitleCaseEveryWord", () => {
  it("title-cases every word including short prepositions", () => {
    expect(applyTitleCaseEveryWord("blinds sunset park fl")).toBe("Blinds Sunset Park FL");
  });

  it("title-cases hyphenated compounds per word", () => {
    expect(applyTitleCaseEveryWord("dental x-ray safety")).toBe("Dental X-Ray Safety");
  });
});

describe("resolveWritingKeyword", () => {
  it("returns Title Case canonical form", () => {
    expect(resolveWritingKeyword("blinds sunset park fl")).toBe("Blinds Sunset Park FL");
  });

  it("returns override when provided with Title Case applied", () => {
    expect(resolveWritingKeyword("dental xray safety", "custom keyword")).toBe("Custom Keyword");
  });
});

describe("forceAllTitleCase", () => {
  it("capitalizes every word while respecting acronyms, hyphens, possessives, and CamelCase brands", () => {
    expect(forceAllTitleCase("In-House Blind Repair at the Edmonton Showroom")).toBe(
      "In-House Blind Repair At The Edmonton Showroom",
    );
    expect(forceAllTitleCase("PowerView automation for edmonton's hvac and uv glare")).toBe(
      "PowerView Automation For Edmonton's HVAC And UV Glare",
    );
    expect(forceAllTitleCase("does blind magic carry alta blinds in edmonton nw")).toBe(
      "Does Blind Magic Carry ALTA Blinds In Edmonton NW",
    );
    expect(forceAllTitleCase("seo guide for QuickBooks and iPhone users")).toBe(
      "SEO Guide For QuickBooks And iPhone Users",
    );
  });
});
