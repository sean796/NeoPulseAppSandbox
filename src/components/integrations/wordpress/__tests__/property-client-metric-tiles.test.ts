import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

describe("Property client metric tiles", () => {
  it("shows GA4 clicks month and week on the top row, and keeps GSC clicks on the KPI row", () => {
    const report = readFileSync(
      join(process.cwd(), "src/components/integrations/wordpress/PropertyClientReport.tsx"),
      "utf8",
    );
    expect(report).toContain('heading="MOM - GA4 Clicks"');
    expect(report).toContain('heading="WOW - GA4 Clicks"');
    expect(report).not.toContain('heading="MOM - GA4 Sessions"');
    expect(report).not.toContain('heading="WOW - GSC Clicks"');
    expect(report).toContain("current={m?.sessions7d ?? null}");
    expect(report).toContain("prior={m?.sessions7dPrior ?? null}");
    expect(report).toContain("weekDeltaPill(m?.sessions7dPct ?? null)");
    expect(report).toContain("RecentTrendChip");
    expect(report).toContain("tone={clientCard?.tone ?? null}");
    expect(report).not.toContain("RecentTrendTicker");
    expect(report).toContain("grid-cols-3");
    expect(report).toContain("overflow-hidden");
    expect(report).not.toContain("{tone.label}");
    expect(report).not.toContain("current={m?.clicks7d ?? null}");
    expect(report).not.toContain("overflow-y-auto");

    const kpi = readFileSync(
      join(process.cwd(), "src/components/integrations/wordpress/PropertyClientLowerPanels.tsx"),
      "utf8",
    );
    expect(kpi).toContain("GSC Clicks");
    expect(kpi).toContain("gsc?.current.clicks");
  });
});
