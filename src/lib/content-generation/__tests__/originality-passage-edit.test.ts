import { describe, expect, it } from "vitest";
import { applyOriginalityEdits } from "@/lib/content-generation/originality-passage-edit";

describe("applyOriginalityEdits", () => {
  it("replaces one repeated passage and leaves the first explanation", () => {
    const html = `<h2>First</h2><p>Cellular shades trap still air against cold glass while frame leaks need caulk.</p><h2>Later</h2><p>Cellular shades trap still air against cold glass while frame leaks need caulk.</p>`;
    const quote = "Cellular shades trap still air against cold glass while frame leaks need caulk.";
    const out = applyOriginalityEdits(html, [
      { quote, replacement: "<p>Hold a tissue at the sash on a windy day. Movement means a frame leak.</p>" },
    ]);
    expect(out.indexOf(quote)).toBe(out.lastIndexOf(quote));
    expect(out).toContain("Hold a tissue at the sash");
  });
});
