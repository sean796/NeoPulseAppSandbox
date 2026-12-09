import { describe, expect, it } from "vitest";
import {
  countHarnessH2Tags,
  isHarnessCompletionTruncated,
  validateHarnessSectionOrThrow,
} from "@/lib/bulk/harness-section-validate";

describe("isHarnessCompletionTruncated", () => {
  it("detects length and max_tokens finish reasons", () => {
    expect(isHarnessCompletionTruncated("length")).toBe(true);
    expect(isHarnessCompletionTruncated("max_tokens")).toBe(true);
    expect(isHarnessCompletionTruncated("stop")).toBe(false);
  });
});

describe("countHarnessH2Tags", () => {
  it("counts only h2 tags", () => {
    expect(countHarnessH2Tags('<h2>A</h2><p>x</p><h3>B</h3><h2>C</h2>')).toBe(2);
  });
});

describe("validateHarnessSectionOrThrow", () => {
  it("commits sections without an h2 or a closing sentence (shape is prompt-enforced)", () => {
    expect(() =>
      validateHarnessSectionOrThrow("<p>Only paragraph.</p>", {
        title: "Missing",
        isOverview: false,
      }),
    ).not.toThrow();
    expect(() =>
      validateHarnessSectionOrThrow('<h2>T</h2><p>Cut off mid sentence without ending', {
        title: "T",
        isOverview: false,
      }),
    ).not.toThrow();
  });

  it("rejects sections truncated by the token limit", () => {
    expect(() =>
      validateHarnessSectionOrThrow('<h2>T</h2><p>Complete sentence here.</p>', {
        title: "T",
        finishReason: "length",
        isOverview: false,
      }),
    ).toThrow(/truncated/);
  });

  it("accepts a complete body section", () => {
    expect(() =>
      validateHarnessSectionOrThrow('<h2>T</h2><p>Complete sentence here.</p>', {
        title: "T",
        finishReason: "stop",
        isOverview: false,
      }),
    ).not.toThrow();
  });
});
