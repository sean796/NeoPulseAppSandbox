import { describe, expect, it } from "vitest";
import type { WhiteLabelSpendPayload } from "@/lib/white-label-report/white-label-report-types";

describe("white-label spend contract", () => {
  it("shapes a configured spend payload without a raw api key", () => {
    const spend: WhiteLabelSpendPayload = {
      configured: true,
      keyHint: "sk-or-v1-abc...def0",
      usageDailyUsd: 1.25,
      usageWeeklyUsd: 8.5,
      usageMonthlyUsd: 42,
      usageLifetimeUsd: 100.5,
      limitUsd: 200,
      limitRemainingUsd: 158,
      limitReset: "monthly",
      fetchedAt: "2026-12-01T18:00:00Z",
    };
    expect(spend.configured).toBe(true);
    expect(JSON.stringify(spend)).not.toContain("sk-or-v1-abcdef");
    expect(spend.keyHint).toContain("...");
  });

  it("shapes an explicit unconfigured fail-fast payload", () => {
    const spend: WhiteLabelSpendPayload = {
      configured: false,
      keyHint: "",
      usageDailyUsd: null,
      usageWeeklyUsd: null,
      usageMonthlyUsd: null,
      usageLifetimeUsd: null,
      limitUsd: null,
      limitRemainingUsd: null,
      limitReset: null,
      fetchedAt: "2026-12-01T18:00:00Z",
      error: "No per-site OpenRouter key configured.",
    };
    expect(spend.configured).toBe(false);
    expect(spend.error).toContain("No per-site OpenRouter key");
  });
});
