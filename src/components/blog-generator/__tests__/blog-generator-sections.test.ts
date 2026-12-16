import { describe, expect, it } from "vitest";
import {
  BLOG_GENERATOR_SECTION_DEFS,
  coerceBlogGeneratorSectionId,
  isBlogGeneratorSectionId,
} from "@/components/blog-generator/blog-generator-sections";

describe("blog-generator-sections", () => {
  it("lists Opt, Creator, and Position Check only", () => {
    const ids = BLOG_GENERATOR_SECTION_DEFS.map((def) => def.id);
    expect(ids).toEqual(["opt", "creator-studio", "position-check"]);
    expect(ids).not.toContain("pages");
    expect(ids).not.toContain("entity");
    expect(ids).not.toContain("competitor");
    expect(ids).not.toContain("bulk-csv");
    expect(ids).not.toContain("bulk-blog-import");
    expect(ids).not.toContain("bulk-prompt");
    expect(ids).not.toContain("flow");
    expect(ids).not.toContain("bulk-press-release");
    expect(ids).toContain("creator-studio");
    expect(ids).toContain("position-check");
  });

  it("coerces legacy Studio / Flow / PR section ids to Creator Studio", () => {
    expect(coerceBlogGeneratorSectionId("entity")).toBe("creator-studio");
    expect(coerceBlogGeneratorSectionId("bulk-csv")).toBe("creator-studio");
    expect(coerceBlogGeneratorSectionId("bulk-blog-import")).toBe("creator-studio");
    expect(coerceBlogGeneratorSectionId("bulk-prompt")).toBe("creator-studio");
    expect(coerceBlogGeneratorSectionId("creator-studio")).toBe("creator-studio");
    expect(coerceBlogGeneratorSectionId("flow")).toBe("creator-studio");
    expect(coerceBlogGeneratorSectionId("bulk-press-release")).toBe("creator-studio");
    expect(coerceBlogGeneratorSectionId("vertical-benchmarks")).toBe("creator-studio");
    expect(coerceBlogGeneratorSectionId("research")).toBe("creator-studio");
    expect(coerceBlogGeneratorSectionId("position-check")).toBe("position-check");
    expect(isBlogGeneratorSectionId("opt")).toBe(true);
    expect(isBlogGeneratorSectionId("position-check")).toBe(true);
    expect(isBlogGeneratorSectionId("flow")).toBe(false);
  });
});
