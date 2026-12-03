import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

describe("WhiteLabelGbpPerformanceSection chart trim", () => {
  it("trims trailing zero days for the active metric and formats KPI totals fully", () => {
    const src = readFileSync(
      join(process.cwd(), "src/components/white-label-report/WhiteLabelGbpPerformanceSection.tsx"),
      "utf8",
    );
    expect(src).toContain("trimTrailingZeroMetricDays");
    expect(src).toContain("chartSeries");
    expect(src).toContain("formatCanadianNumber(totals[key], 0)");
    expect(src).not.toContain("formatCanadianCompactNumber(totals[key])");
    expect(src).toContain("min-w-0 max-w-full break-all");
  });
});
