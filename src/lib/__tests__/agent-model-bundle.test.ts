import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resolveAgentModelsForSite } from "@/lib/agent-model-bundle";
import {
  resetAgentModelCacheForTests,
  writeGlobalAdsAgentModel,
  writeGlobalBlogAgentModel,
  writeGlobalImageAgentModel,
  writeGlobalMetaAgentModel,
  writeGlobalReportAgentModel,
  writeGlobalResearchAgentModel,
} from "@/lib/global-agent-models";
import { DEFAULT_SETTINGS } from "@/lib/optimization-settings-defaults";
import { DEFAULT_IMAGE_MODEL } from "@/lib/image-model-defaults";

describe("resolveAgentModelsForSite", () => {
  beforeEach(() => {
    resetAgentModelCacheForTests();
    vi.stubGlobal("window", {});
    vi.stubGlobal("localStorage", {
      getItem: vi.fn((key: string) => {
        // Stale site blob with Neon must not win over Manager cache.
        if (key === "optimization_settings_site-1") {
          return JSON.stringify({
            model: "google/gemini-4-neon",
            researchModel: "openai/gpt-5-mini",
            metaModel: "google/gemini-4-neon",
            reportModel: "openai/gpt-5-mini",
            adsModel: "openai/gpt-5-mini",
            imageModel: "google/gemini-2.5-flash-image",
            temperature: 1,
            maxTokens: 4000,
            topP: 0.9,
          });
        }
        return null;
      }),
      setItem: vi.fn(),
      removeItem: vi.fn(),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    resetAgentModelCacheForTests();
  });

  it("ignores per-site localStorage model fields and uses Manager cache", () => {
    writeGlobalBlogAgentModel("openai/gpt-5");
    writeGlobalResearchAgentModel("openai/gpt-5-mini");
    writeGlobalMetaAgentModel("openai/gpt-5-mini");
    writeGlobalReportAgentModel("deepseek/deepseek-v4.1-flash");
    writeGlobalAdsAgentModel("deepseek/deepseek-v4.1-flash");
    writeGlobalImageAgentModel("google/gemini-2.5-flash-image");

    const bundle = resolveAgentModelsForSite("site-1");
    expect(bundle.blog).toBe("openai/gpt-5");
    expect(bundle.research).toBe("openai/gpt-5-mini");
    expect(bundle.meta).toBe("openai/gpt-5-mini");
    expect(bundle.image).toBe("google/gemini-2.5-flash-image");
    expect(bundle.report).toBe("deepseek/deepseek-v4.1-flash");
    expect(bundle.ads).toBe("deepseek/deepseek-v4.1-flash");
  });

  it("returns code defaults when cache is reset", () => {
    const bundle = resolveAgentModelsForSite("site-without-stored-overrides");
    expect(bundle.blog).toBe(DEFAULT_SETTINGS.model);
    expect(bundle.research).toBe(DEFAULT_SETTINGS.researchModel);
    expect(bundle.image).toBe(DEFAULT_IMAGE_MODEL);
    expect(bundle.meta).toBe(DEFAULT_SETTINGS.metaModel);
    expect(bundle.report).toBe(DEFAULT_SETTINGS.reportModel);
    expect(bundle.ads).toBe(DEFAULT_SETTINGS.adsModel);
  });

  it("returns global defaults when no site id", () => {
    const bundle = resolveAgentModelsForSite();
    expect(bundle.blog).toBe(DEFAULT_SETTINGS.model);
    expect(bundle.research).toBe(DEFAULT_SETTINGS.researchModel);
  });
});
