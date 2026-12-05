import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { clientReportCoversTab } from "@/lib/white-label-report/white-label-report-cover";
import type { WhiteLabelClientReport } from "@/lib/white-label-report/white-label-report-types";

const base = {
  ok: true,
  site: { id: "x", name: "Test", siteUrl: "https://example.com", slug: "test", clientLogoUrl: null },
  period: { startDate: "2026-11-28", endDate: "2026-12-04" },
  sources: {},
  fetchedAt: "2026-12-05T00:00:00.000Z",
} as const;

describe("white-label Ranked (Semrush) reporting", () => {
  it("Ranked tab covers only when ranked payload is present", () => {
    expect(clientReportCoversTab({ ...base } as WhiteLabelClientReport, "ranked")).toBe(false);
    const report = {
      ...base,
      ranked: {
        success: true,
        domain: "example.com",
        metrics: { organicKeywords: 339, organicTraffic: 381, trafficCost: 1000 },
        positions: [],
      },
    } as WhiteLabelClientReport;
    expect(clientReportCoversTab(report, "ranked")).toBe(true);
  });

  it("exposes a dedicated Ranked tab in Reporting studio", () => {
    const page = readFileSync(join(process.cwd(), "src/pages/WhiteLabelReportPage.tsx"), "utf8");
    expect(page).toContain("WhiteLabelRankedSection");
    expect(page).toContain('{ id: "ranked", label: "Ranked" }');
    expect(page).toContain('activeTab === "ranked"');
  });

  it("routes tab=ranked to the ranked section on the white-label server", () => {
    const schema = readFileSync(
      join(
        process.cwd(),
        "wordpress-plugins/neo-pulse-app/includes/organic-dashboard/class-organic-dashboard-white-label-schema.php",
      ),
      "utf8",
    );
    expect(schema).toMatch(/if \( \$tab === 'ranked' \)/);
    const resolver = readFileSync(
      join(
        process.cwd(),
        "wordpress-plugins/neo-pulse-app/includes/organic-dashboard/class-organic-dashboard-white-label.php",
      ),
      "utf8",
    );
    expect(resolver).toContain("Neo_Pulse_App_White_Label_Store::ranked_payload");
    expect(resolver).not.toContain("Semrush_White_Label_Ranked");
  });
});
