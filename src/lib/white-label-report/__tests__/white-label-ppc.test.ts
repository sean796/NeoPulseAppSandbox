import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { clientReportCoversTab } from "@/lib/white-label-report/white-label-report-cover";
import type { WhiteLabelClientReport } from "@/lib/white-label-report/white-label-report-types";

describe("white-label PPC reporting", () => {
  it("PPC tab covers when ppc payload is present", () => {
    const report = {
      ok: true,
      site: { id: "x", name: "Test", siteUrl: "https://example.com", slug: "test", clientLogoUrl: null },
      period: { startDate: "2026-11-28", endDate: "2026-12-04" },
      sources: {},
      fetchedAt: "2026-12-05T00:00:00.000Z",
      ppc: { success: true, customerId: "1234567890", account: { impressions: 1, clicks: 1, costMicros: 1e6, ctr: 0.01, averageCpc: 1e6, conversions: 0, conversionsValue: 0 } },
    } as WhiteLabelClientReport;
    expect(clientReportCoversTab(report, "ppc")).toBe(true);
  });

  it("exposes a dedicated PPC tab in Reporting studio", () => {
    const page = readFileSync(join(process.cwd(), "src/pages/WhiteLabelReportPage.tsx"), "utf8");
    expect(page).toContain("WhiteLabelPpcSection");
    expect(page).toContain('{ id: "ppc", label: "PPC" }');
    expect(page).toContain('urlTab === "ppc"');
    expect(page).toContain("reportingSurfaceIdForTab(activeTab)");
  });

  it("includes ppc tab section on the white-label server", () => {
    const schema = readFileSync(
      join(
        process.cwd(),
        "wordpress-plugins/neo-pulse-app/includes/organic-dashboard/class-organic-dashboard-white-label-schema.php",
      ),
      "utf8",
    );
    expect(schema).toContain("'ppc'");
    expect(schema).toMatch(/if \( \$tab === 'ppc' \)/);
  });
});