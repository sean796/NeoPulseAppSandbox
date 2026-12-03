import { describe, expect, it } from "vitest";
import { isIndexShellPath, ORGANIC_REPORTING_MANAGER_TAB } from "@/lib/reporting-nav";

describe("reporting-nav", () => {
  it("keeps the organic-reporting manager tab id", () => {
    expect(ORGANIC_REPORTING_MANAGER_TAB).toBe("organic-reporting");
  });

  it("treats manager tab paths as index shell paths", () => {
    expect(isIndexShellPath("/")).toBe(true);
    expect(isIndexShellPath("/organic-reporting")).toBe(true);
    expect(isIndexShellPath("/dashboard/advance-blinds")).toBe(true);
  });
});
