import { describe, expect, it, vi, beforeEach } from "vitest";
import { buildBulkHarnessSectionUserPrompt } from "@/lib/prompt-builders/harness-section-user-prompt";
import { buildHarnessSharedSystemSuffix } from "@/lib/prompt-builders/harness-section-shared-context";
import {
  injectBlacklistRagIntoMessages,
  systemPromptHasBlacklistAndHumanizer,
} from "@/lib/content-word-blocklist";
import { DEFAULT_SETTINGS } from "@/lib/optimization-settings-defaults";
import { GEMINI_4_HYDROGEN_MODEL } from "@/lib/global-agent-models";

describe("cost optimization defaults", () => {
  it("defaults blog and meta to Gemini 4 Hydrogen and research to DeepSeek V4.1 Flash", () => {
    expect(DEFAULT_SETTINGS.model).toBe(GEMINI_4_HYDROGEN_MODEL);
    expect(DEFAULT_SETTINGS.metaModel).toBe(GEMINI_4_HYDROGEN_MODEL);
    expect(DEFAULT_SETTINGS.researchModel).toBe("deepseek/deepseek-v4.1-flash");
  });
});

describe("harness shared system context", () => {
  it("places ACF and LLM audit once in the shared system suffix", () => {
    const suffix = buildHarnessSharedSystemSuffix({
      outlineBlock: "1. Costs\n2. Materials",
      acfContext: {
        keywordFocus: "cellular shades",
        seoResearch: '{"focusKeyword":"cellular shades"}',
      },
      llmAuditSummary: "## Perplexity\nLocal humidity facts",
      firstPartyAuthorityBlock: "First-party: 20 years coastal installs",
      harnessPageLocalBlock: "Page local: Tampa Bay",
    });
    expect(suffix).toContain("=== SHARED ARTICLE CONTEXT");
    expect(suffix).toContain("=== ACF ===");
    expect(suffix).toContain("cellular shades");
    expect(suffix).toContain("LLM AUDIT REFERENCE");
    expect(suffix).toContain("Local humidity facts");
    expect(suffix).toContain("SHARED HARNESS WRITING RULES");
    expect(suffix).toContain("FULL ARTICLE OUTLINE");
  });

  it("detects Blacklist + Humanizer already on system", () => {
    expect(
      systemPromptHasBlacklistAndHumanizer(
        "WORD BLACKLIST (mandatory)\n[HUMANIZER - MANDATORY GLOBAL]\nHUMANIZER (mandatory)",
      ),
    ).toBe(true);
    expect(systemPromptHasBlacklistAndHumanizer("short system")).toBe(false);
  });
});

describe("hoisted harness user prompts", () => {
  it("omits Blacklist RAG and shared research pools when hoistSharedToSystem is true", () => {
    const prompt = buildBulkHarnessSectionUserPrompt(
      "Article Title",
      "Focused guide about topic",
      "## Alpha Topic\n\nBody",
      "legacy outline",
      ["Beta Topic"],
      1,
      3,
      { name: "Site", siteUrl: "https://example.com" },
      "Tampa, FL",
      {
        keywordFocus: "cellular shades",
        seoResearch: '{"focusKeyword":"cellular shades"}',
      },
      true,
      "https://example.com/post/",
      "gsc keyword row",
      "semrush kw",
      "semrush scatter",
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      "Alpha Topic",
      "cellular shades",
      ["Overview", "Alpha Topic", "Beta Topic"],
      "## Perplexity\nShould stay on system",
      "DFS audit block",
      "First-party authority block",
      undefined,
      undefined,
      undefined,
      false,
      true,
    );

    expect(prompt.startsWith("=== WORD BLACKLIST (READ ONLY")).toBe(false);
    expect(prompt).not.toContain("=== WORD BLACKLIST (READ ONLY");
    expect(prompt).toContain("[WORD BLACKLIST - NON-NEGOTIABLE]");
    expect(prompt).toContain("[HUMANIZER - NON-NEGOTIABLE]");
    expect(prompt).toContain("ARTICLE H2 PLAN");
    expect(prompt).toContain("SECTION TO WRITE");
    expect(prompt).not.toContain("=== ACF ===");
    expect(prompt).not.toContain("LLM AUDIT REFERENCE");
    expect(prompt).not.toContain("Should stay on system");
    expect(prompt).not.toContain("First-party authority block");
    expect(prompt).not.toContain("gsc keyword row");
    expect(prompt).not.toContain("semrush kw");
  });

  it("keeps legacy Blacklist RAG when hoistSharedToSystem is omitted", () => {
    const prompt = buildBulkHarnessSectionUserPrompt(
      "Article Title",
      "Purpose",
      "## Section\n\nBody",
      "outline",
      ["Other"],
      1,
      2,
      { name: "Site", siteUrl: "https://example.com" },
    );
    expect(prompt.startsWith("=== WORD BLACKLIST (READ ONLY")).toBe(true);
  });
});

describe("injectBlacklistRagIntoMessages", () => {
  it("skips user RAG when system already has Blacklist and Humanizer", () => {
    const messages = injectBlacklistRagIntoMessages([
      {
        role: "system",
        content: "WORD BLACKLIST (mandatory)\nHUMANIZER (mandatory)\n[HUMANIZER]",
      },
      { role: "user", content: "Write the section only." },
    ]);
    expect(messages[1]?.content).toBe("Write the section only.");
    expect(messages[1]?.content).not.toContain("=== WORD BLACKLIST (READ ONLY");
  });

  it("still prepends user RAG when system is missing Humanizer", () => {
    const messages = injectBlacklistRagIntoMessages([
      { role: "system", content: "WORD BLACKLIST (mandatory) only" },
      { role: "user", content: "Write the section only." },
    ]);
    expect(messages[1]?.content).toContain("=== WORD BLACKLIST (READ ONLY");
  });
});

describe("helper model routing", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it("routes originality edits to meta model with minimal excluded reasoning", async () => {
    const postOpenRouterAppChat = vi.fn().mockResolvedValue({
      content: '{"edits":[]}',
      raw: {},
    });
    vi.doMock("@/lib/openrouter-app-api", () => ({ postOpenRouterAppChat }));
    vi.doMock("@/lib/optimization-settings-storage", () => ({
      getMetaModel: () => "google/gemini-4-hydrogen",
      getBlogModel: () => "google/gemini-4-hydrogen",
    }));

    const { editRepeatedPassages } = await import(
      "@/lib/content-generation/originality-passage-edit"
    );
    await editRepeatedPassages({
      html: "<h2>One</h2><p>Alpha sentence here.</p><h2>Two</h2><p>Alpha sentence here.</p>",
      apiKey: "test-key",
      siteId: "site-1",
    });

    expect(postOpenRouterAppChat).toHaveBeenCalledWith(
      expect.objectContaining({
        model: "google/gemini-4-hydrogen",
        reasoning: { effort: "minimal", exclude: true },
      }),
    );
  });
});
