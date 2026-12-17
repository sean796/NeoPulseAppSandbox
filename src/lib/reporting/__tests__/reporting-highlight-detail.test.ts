import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { HIGHLIGHT_INTENT_CHANNEL_PROMPT } from "@/lib/reporting/reporting-highlight-detail";

describe("highlight detail intent/channel prompt", () => {
  it("forbids mixing Search CTR with AI Visibility causation", () => {
    expect(HIGHLIGHT_INTENT_CHANNEL_PROMPT).toContain("INTENT LOCK");
    expect(HIGHLIGHT_INTENT_CHANNEL_PROMPT).toContain(
      "Google Search CTR does not raise AI visibility",
    );
    expect(HIGHLIGHT_INTENT_CHANNEL_PROMPT).toContain(
      "Never put an AI Visibility tag on a GSC CTR or click sentence",
    );
    expect(HIGHLIGHT_INTENT_CHANNEL_PROMPT).toContain(
      "Never recommend a CTR title/meta rewrite as the DO NEXT for an AI visibility statement",
    );
  });

  it("wires the intent lock into both highlight agents", () => {
    const source = readFileSync(
      resolve(process.cwd(), "src/lib/reporting/reporting-highlight-detail.ts"),
      "utf8",
    );
    expect(source).toContain("HIGHLIGHT_INTENT_CHANNEL_PROMPT");
    expect(source).toContain("neo-pulse-highlight-detail:v7:");
    expect(source.match(/HIGHLIGHT_INTENT_CHANNEL_PROMPT/g)?.length ?? 0).toBeGreaterThanOrEqual(3);
  });
});
