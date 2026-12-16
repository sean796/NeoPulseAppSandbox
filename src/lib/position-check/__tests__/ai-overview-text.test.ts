import { describe, expect, it } from "vitest";
import { cleanAiOverviewText } from "@/lib/position-check/ai-overview-text";

describe("cleanAiOverviewText", () => {
  it("strips DFS highlight markers and backticks", () => {
    const raw =
      "`[Highlight start] Blind Magic Window Coverings [Highlight end]` offers **certified** work.";
    expect(cleanAiOverviewText(raw)).toBe(
      "Blind Magic Window Coverings offers **certified** work.",
    );
  });

  it("strips truncated map markdown and expand crumbs", () => {
    const raw =
      "[Highlight start] Blind Magic Window Coverings [Highlight end] offers **certified** work, while Novo Blinds provides factory-direct manufacturing and Bold Blinds specializes in custom zebra and blackout blinds. Blind Magic Window Coverings +3** Expand map![Map](//";
    const cleaned = cleanAiOverviewText(raw);
    expect(cleaned).not.toContain("Highlight");
    expect(cleaned).not.toContain("Expand map");
    expect(cleaned).not.toContain("![Map]");
    expect(cleaned).not.toContain("//");
    expect(cleaned).not.toContain("+3");
    expect(cleaned).toContain("Blind Magic Window Coverings offers **certified** work");
    expect(cleaned).toContain("Bold Blinds specializes");
  });

  it("keeps paired bold markers", () => {
    expect(cleanAiOverviewText("See **Novo Blinds** today.")).toBe(
      "See **Novo Blinds** today.",
    );
  });
});
