import { beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_OUTPUT_TOKENS } from "@/lib/openrouter-stream-token-limits";

const { callOpenRouterChatCompletionMock } = vi.hoisted(() => ({
  callOpenRouterChatCompletionMock: vi.fn(),
}));

vi.mock("@/lib/competitor-research/competitor-report-openrouter", () => ({
  callOpenRouterChatCompletion: (...args: unknown[]) =>
    callOpenRouterChatCompletionMock(...args),
}));

import {
  deriveSerpH2Outline,
  formatSerpH2OutlineBlock,
  validateSerpH2OutlineTitles,
} from "@/lib/content-optimization/serp-h2-outline";

describe("serp-h2-outline", () => {
  beforeEach(() => {
    callOpenRouterChatCompletionMock.mockReset();
  });

  it("formats dynamic outline block", () => {
    const block = formatSerpH2OutlineBlock(["Alpha", "Beta", "Gamma", "Delta", "Epsilon"]);
    expect(block).toContain("SERP H2 OUTLINE");
    expect(block).toContain("1. Alpha");
    expect(block).toContain("5. Epsilon");
  });

  it("accepts valid outline titles", () => {
    const titles = validateSerpH2OutlineTitles([
      "Smart Blinds Cost Factors",
      "Motorization Options",
      "Install Steps",
      "Local Example",
      "Our Pick",
    ]);
    expect(titles).toHaveLength(5);
  });

  it("rejects live post H2 reuse on optimize", () => {
    expect(() =>
      validateSerpH2OutlineTitles(
        ["Smart Blinds Cost Factors", "Motorization Options", "Install Steps", "Local Example", "Our Pick"],
        ["Smart Blinds Cost Factors"],
      ),
    ).toThrow(/live post H2/i);
  });

  it("sends maxed maxTokens and includes forbiddenLiveH2s in the prompt", async () => {
    callOpenRouterChatCompletionMock.mockResolvedValue({
      raw: {},
      content: JSON.stringify({
        h2Titles: [
          "Repair Cost Thresholds for Custom Blinds",
          "Mechanical Cord and Gear Failures",
          "Stuart Showroom Versus On-Site Diagnostics",
          "Humidity Impact in Coastal Homes",
          "Selecting Certified Window Treatment Technicians",
        ],
      }),
    });

    const titles = await deriveSerpH2Outline({
      apiKey: "test-key",
      primaryKeyword: "window blinds repair services",
      title: "What To Expect From Professional Window Blinds Repair Services",
      siteName: "In the Shade",
      siteUrl: "https://intheshadeflorida.com",
      forbiddenLiveH2s: ["Why Glue Fails on Blind Cords", "Repair Versus Replacement"],
    });

    expect(titles).toHaveLength(5);
    expect(callOpenRouterChatCompletionMock).toHaveBeenCalledTimes(1);
    const call = callOpenRouterChatCompletionMock.mock.calls[0]![0] as {
      maxTokens: number;
      user: string;
    };
    expect(call.maxTokens).toBe(MAX_OUTPUT_TOKENS);
    expect(call.user).toContain("Forbidden live post H2 headings");
    expect(call.user).toContain("Why Glue Fails on Blind Cords");
    expect(call.user).toContain("Repair Versus Replacement");
  });
});
