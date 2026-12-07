import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/openrouter-agent-category-api", () => ({
  resolveModelForAgentCategory: () => "deepseek/deepseek-v4.1-flash",
}));

import {
  ASSIGNABLE_SITE_AGENTS,
  buildSkillsLibraryEntries,
  buildUnifiedAgentLibraryEntries,
} from "@/lib/agent-library/agent-library-api";

describe("agent library entries", () => {
  it("gives the App Changelog Writer an Open path to the Changelog screen", () => {
    const entries = buildUnifiedAgentLibraryEntries([], {});
    const changelog = entries.find((e) => e.id === "reporting.changelog.app-update-log");
    expect(changelog).toBeDefined();
    expect(changelog?.appPath).toBe("/changelog");
    expect(changelog?.category).toBe("research");
    expect(changelog?.origin).toBe("pulse-mastra");
  });

  it("keeps Semrush Safe Fix out of the agent library and in the skills library", () => {
    const agents = buildUnifiedAgentLibraryEntries([], {});
    const skills = buildSkillsLibraryEntries([], {});
    expect(agents.some((e) => e.id === "reporting.semrush.safe-fix")).toBe(false);
    const safeFix = skills.find((e) => e.id === "reporting.semrush.safe-fix");
    expect(safeFix).toBeDefined();
    expect(safeFix?.appPath).toBeUndefined();
  });

  it("keeps Posts Content Gap Check out of the agent library and in the skills library", () => {
    const agents = buildUnifiedAgentLibraryEntries([], {});
    const skills = buildSkillsLibraryEntries([], {});
    expect(agents.some((e) => e.id === "content.posts.gap-check")).toBe(false);
    const gap = skills.find((e) => e.id === "content.posts.gap-check");
    expect(gap).toBeDefined();
    expect(gap?.label).toBe("Posts Content Gap Check");
    expect(gap?.appPath).toBeUndefined();
  });

  it("lists Semrush Safe Fix as an assignable site agent", () => {
    expect(ASSIGNABLE_SITE_AGENTS.some((a) => a.id === "reporting.semrush.safe-fix")).toBe(true);
  });

  it("lists Posts Content Gap Check as an assignable site agent", () => {
    expect(ASSIGNABLE_SITE_AGENTS.some((a) => a.id === "content.posts.gap-check")).toBe(true);
  });

  it("keeps Entities Content Gap Check out of the agent library and in the skills library", () => {
    const agents = buildUnifiedAgentLibraryEntries([], {});
    const skills = buildSkillsLibraryEntries([], {});
    expect(agents.some((e) => e.id === "content.entities.gap-check")).toBe(false);
    const gap = skills.find((e) => e.id === "content.entities.gap-check");
    expect(gap).toBeDefined();
    expect(gap?.label).toBe("Entities Content Gap Check");
    expect(gap?.appPath).toBeUndefined();
  });

  it("lists Entities Content Gap Check as an assignable site agent", () => {
    expect(ASSIGNABLE_SITE_AGENTS.some((a) => a.id === "content.entities.gap-check")).toBe(true);
  });

  it("keeps Money Page Internal Links out of the agent library and in the skills library", () => {
    const agents = buildUnifiedAgentLibraryEntries([], {});
    const skills = buildSkillsLibraryEntries([], {});
    expect(agents.some((e) => e.id === "content.internal-links.money-pages")).toBe(false);
    const skill = skills.find((e) => e.id === "content.internal-links.money-pages");
    expect(skill).toBeDefined();
    expect(skill?.label).toBe("Money Page Internal Links");
    expect(skill?.appPath).toBeUndefined();
  });

  it("lists Money Page Internal Links as an assignable site agent", () => {
    expect(ASSIGNABLE_SITE_AGENTS.some((a) => a.id === "content.internal-links.money-pages")).toBe(true);
  });

  it("keeps Editorial Content Audit out of the agent library and in the skills library", () => {
    const agents = buildUnifiedAgentLibraryEntries([], {});
    const skills = buildSkillsLibraryEntries([], {});
    expect(agents.some((e) => e.id === "content.editorial.audit")).toBe(false);
    const skill = skills.find((e) => e.id === "content.editorial.audit");
    expect(skill).toBeDefined();
    expect(skill?.label).toBe("Editorial Content Audit");
    expect(skill?.appPath).toBeUndefined();
  });

  it("lists Editorial Content Audit as an assignable site agent", () => {
    expect(ASSIGNABLE_SITE_AGENTS.some((a) => a.id === "content.editorial.audit")).toBe(true);
  });

  it("keeps Fact Checker out of the agent library and in the skills library", () => {
    const agents = buildUnifiedAgentLibraryEntries([], {});
    const skills = buildSkillsLibraryEntries([], {});
    expect(agents.some((e) => e.id === "content.product.fact-check")).toBe(false);
    const skill = skills.find((e) => e.id === "content.product.fact-check");
    expect(skill).toBeDefined();
    expect(skill?.label).toBe("Fact Checker");
    expect(skill?.appPath).toBeUndefined();
  });

  it("lists Fact Checker as an assignable site agent", () => {
    expect(ASSIGNABLE_SITE_AGENTS.some((a) => a.id === "content.product.fact-check")).toBe(true);
  });

  it("keeps HTML Proof out of the agent library and in the skills library", () => {
    const agents = buildUnifiedAgentLibraryEntries([], {});
    const skills = buildSkillsLibraryEntries([], {});
    expect(agents.some((e) => e.id === "content.html.proof")).toBe(false);
    const skill = skills.find((e) => e.id === "content.html.proof");
    expect(skill).toBeDefined();
    expect(skill?.label).toBe("HTML Proof");
    expect(skill?.appPath).toBeUndefined();
  });

  it("lists HTML Proof as an assignable site agent", () => {
    expect(ASSIGNABLE_SITE_AGENTS.some((a) => a.id === "content.html.proof")).toBe(true);
  });

  it("keeps Originality and Authority out of the agent library and in the skills library", () => {
    const agents = buildUnifiedAgentLibraryEntries([], {});
    const skills = buildSkillsLibraryEntries([], {});
    expect(agents.some((e) => e.id === "content.editorial.originality")).toBe(false);
    const skill = skills.find((e) => e.id === "content.editorial.originality");
    expect(skill).toBeDefined();
    expect(skill?.label).toBe("Originality and Authority");
    expect(skill?.appPath).toBeUndefined();
  });

  it("lists Originality and Authority as an assignable site agent", () => {
    expect(ASSIGNABLE_SITE_AGENTS.some((a) => a.id === "content.editorial.originality")).toBe(true);
  });

  it("lists AISEO Blog Audit as an assignable site agent", () => {
    expect(ASSIGNABLE_SITE_AGENTS.some((a) => a.id === "content.aiseo.audit")).toBe(true);
  });

  it("keeps AISEO Blog Audit out of the agent library and in the skills library", () => {
    const agents = buildUnifiedAgentLibraryEntries([], {});
    const skills = buildSkillsLibraryEntries([], {});
    expect(agents.some((e) => e.id === "content.aiseo.audit")).toBe(false);
    const skill = skills.find((e) => e.id === "content.aiseo.audit");
    expect(skill).toBeDefined();
    expect(skill?.label).toBe("AISEO Blog Audit");
    expect(skill?.appPath).toBeUndefined();
  });

  it("keeps Cannibalization Audit out of the agent library and in the skills library", () => {
    const agents = buildUnifiedAgentLibraryEntries([], {});
    const skills = buildSkillsLibraryEntries([], {});
    expect(agents.some((e) => e.id === "content.blog.cannibalization-audit")).toBe(false);
    const skill = skills.find((e) => e.id === "content.blog.cannibalization-audit");
    expect(skill).toBeDefined();
    expect(skill?.label).toBe("Cannibalization Audit");
    expect(skill?.appPath).toBeUndefined();
  });

  it("lists Cannibalization Audit as an assignable site agent", () => {
    expect(ASSIGNABLE_SITE_AGENTS.some((a) => a.id === "content.blog.cannibalization-audit")).toBe(true);
  });

  it("lists Press Release as an assignable site agent", () => {
    expect(ASSIGNABLE_SITE_AGENTS.some((a) => a.id === "content.press-release.draft")).toBe(true);
    expect(ASSIGNABLE_SITE_AGENTS.some((a) => a.id === "content.research.brief")).toBe(true);
  });

  it("lists Hunter Douglas as an assignable skill outside the agent library", () => {
    expect(ASSIGNABLE_SITE_AGENTS.some((a) => a.id === "vertical.window-treatments.sitemap-optimizer")).toBe(true);
    const agents = buildUnifiedAgentLibraryEntries([], {});
    const skills = buildSkillsLibraryEntries([], {});
    expect(agents.some((e) => e.id === "vertical.window-treatments.sitemap-optimizer")).toBe(false);
    expect(skills.find((e) => e.id === "vertical.window-treatments.sitemap-optimizer")?.label).toBe(
      "Hunter Douglas",
    );
  });

  it("does not list NAP contact links as its own profile skill", () => {
    expect(ASSIGNABLE_SITE_AGENTS.some((a) => (a.id as string) === "content.nap.contact-links")).toBe(false);
  });

  it("keeps Google SEO Updates out of the agent library and in the skills library", () => {
    const agents = buildUnifiedAgentLibraryEntries([], {});
    const skills = buildSkillsLibraryEntries([], {});
    expect(agents.some((e) => e.id === "seo.google.updates")).toBe(false);
    const skill = skills.find((e) => e.id === "seo.google.updates");
    expect(skill).toBeDefined();
    expect(skill?.label).toBe("Google SEO Updates");
    expect(skill?.domain).toBe("system");
    expect(skill?.appPath).toBeUndefined();
  });

  it("keeps Google SEO Updates off client profile assignable skills", () => {
    expect(ASSIGNABLE_SITE_AGENTS.some((a) => (a.id as string) === "seo.google.updates")).toBe(false);
  });

  it("keeps Blog Table Usage in the skills library only", () => {
    const agents = buildUnifiedAgentLibraryEntries([], {});
    const skills = buildSkillsLibraryEntries([], {});
    expect(agents.some((e) => e.id === "content.blog.table-usage")).toBe(false);
    const skill = skills.find((e) => e.id === "content.blog.table-usage");
    expect(skill).toBeDefined();
    expect(skill?.label).toBe("Blog Table Usage");
    expect(ASSIGNABLE_SITE_AGENTS.some((a) => (a.id as string) === "content.blog.table-usage")).toBe(false);
  });

  it("keeps Window Treatments Vertical in the skills library only", () => {
    const agents = buildUnifiedAgentLibraryEntries([], {});
    const skills = buildSkillsLibraryEntries([], {});
    expect(agents.some((e) => e.id === "vertical.window-treatments.guide")).toBe(false);
    const skill = skills.find((e) => e.id === "vertical.window-treatments.guide");
    expect(skill).toBeDefined();
    expect(skill?.label).toBe("Window Treatments Vertical");
    expect(ASSIGNABLE_SITE_AGENTS.some((a) => (a.id as string) === "vertical.window-treatments.guide")).toBe(
      false,
    );
  });

  it("leaves plain agents without an Open path", () => {
    const entries = buildUnifiedAgentLibraryEntries([], {});
    const withPath = new Set(["reporting.changelog.app-update-log"]);
    const withoutPath = entries.filter((e) => !withPath.has(e.id));
    expect(withoutPath.length).toBeGreaterThan(40);
    expect(withoutPath.every((e) => e.appPath === undefined)).toBe(true);
  });
});
