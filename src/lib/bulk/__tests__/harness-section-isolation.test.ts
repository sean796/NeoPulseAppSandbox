import { describe, expect, it, vi } from "vitest";
import {
  isSkippableFaqHarnessSection,
  runHarnessSectionIsolated,
} from "@/lib/bulk/harness-section-isolation";

describe("isSkippableFaqHarnessSection", () => {
  it("matches FAQ-style titles", () => {
    expect(isSkippableFaqHarnessSection("FAQ")).toBe(true);
    expect(isSkippableFaqHarnessSection("Frequently Asked Questions")).toBe(true);
    expect(isSkippableFaqHarnessSection("Common Questions About Blinds")).toBe(true);
  });

  it("does not match normal body titles", () => {
    expect(isSkippableFaqHarnessSection("Answer")).toBe(false);
    expect(isSkippableFaqHarnessSection("Overview")).toBe(false);
    expect(isSkippableFaqHarnessSection("Corporate Tax Planning Checklist")).toBe(false);
  });
});

describe("runHarnessSectionIsolated", () => {
  it("returns HTML on first success without retry", async () => {
    const run = vi.fn().mockResolvedValue("<h2>Answer</h2><p>Fact one. Fact two.</p>");
    const onProgress = vi.fn();
    const result = await runHarnessSectionIsolated({
      title: "Answer",
      run,
      onProgress,
    });
    expect(result).toEqual({
      html: "<h2>Answer</h2><p>Fact one. Fact two.</p>",
      dropped: false,
    });
    expect(run).toHaveBeenCalledTimes(1);
    expect(onProgress).not.toHaveBeenCalled();
  });

  it("does not retry when a section throws and continues without aborting", async () => {
    const run = vi.fn().mockRejectedValue(new Error('Harness: section "Cost" returned no content'));
    const onProgress = vi.fn();
    const result = await runHarnessSectionIsolated({
      title: "Cost",
      run,
      onProgress,
    });
    expect(result).toEqual({ html: "", dropped: true });
    expect(run).toHaveBeenCalledTimes(1);
    expect(onProgress).not.toHaveBeenCalled();
  });
});
