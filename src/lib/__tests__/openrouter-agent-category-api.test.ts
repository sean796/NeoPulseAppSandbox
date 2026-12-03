import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  callAgentCategoryOpenRouterChat,
  resolveModelForAgentCategory,
} from "@/lib/openrouter-agent-category-api";
import {
  resetAgentModelCacheForTests,
  writeGlobalAdsAgentModel,
  writeGlobalMetaAgentModel,
  writeGlobalReportAgentModel,
  writeGlobalResearchAgentModel,
} from "@/lib/global-agent-models";
import { DEFAULT_SETTINGS } from "@/lib/optimization-settings-defaults";

describe("openrouter agent category API", () => {
  beforeEach(() => {
    resetAgentModelCacheForTests();
    writeGlobalResearchAgentModel("google/gemini-2.5-flash-lite");
    writeGlobalMetaAgentModel("google/gemini-2.5-flash");
    writeGlobalReportAgentModel("google/gemini-2.5-flash-lite");
    writeGlobalAdsAgentModel("google/gemini-2.5-flash-lite");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          ok: true,
          content: '{"ok":true}',
          finishReason: "stop",
          raw: { choices: [{ message: { content: '{"ok":true}' } }] },
        }),
        text: async () => "{}",
      }) as Response),
    );
    vi.stubGlobal("localStorage", {
      getItem: vi.fn(() => null),
      setItem: vi.fn(),
      removeItem: vi.fn(),
    });
    vi.stubGlobal("window", {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    resetAgentModelCacheForTests();
  });

  it("resolveModelForAgentCategory returns Manager cache models", () => {
    expect(resolveModelForAgentCategory("research")).toBe("google/gemini-2.5-flash-lite");
    expect(resolveModelForAgentCategory("meta")).toBe("google/gemini-2.5-flash");
    expect(resolveModelForAgentCategory("report")).toBe("google/gemini-2.5-flash-lite");
    expect(resolveModelForAgentCategory("ads")).toBe("google/gemini-2.5-flash-lite");
    expect(resolveModelForAgentCategory("blog")).toBe(DEFAULT_SETTINGS.model);
  });

  it("posts agentCategory so the server can stamp the Manager model", async () => {
    await callAgentCategoryOpenRouterChat({
      category: "research",
      apiKey: "test-key",
      system: "sys",
      user: "user",
      maxTokens: 64,
    });
    const url = String(vi.mocked(fetch).mock.calls[0]?.[0]);
    expect(url).toContain("/api/openrouter/chat-completion");
    expect(url).not.toContain("openrouter.ai");
    const init = vi.mocked(fetch).mock.calls[0]?.[1] as RequestInit | undefined;
    const body = JSON.parse(String(init?.body ?? "{}")) as { agentCategory?: string };
    expect(body.agentCategory).toBe("research");
  });
});
