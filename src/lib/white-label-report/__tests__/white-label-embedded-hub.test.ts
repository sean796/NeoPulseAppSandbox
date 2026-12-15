import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

describe("WhiteLabelEmbeddedHub wiring", () => {
  it("is mounted from ManagerWorkspace organic-reporting tab without a separate local-dominator panel", () => {
    const workspace = readFileSync(
      join(process.cwd(), "src/components/manager/ManagerWorkspace.tsx"),
      "utf8",
    );
    expect(workspace).toContain("WhiteLabelEmbeddedHub");
    expect(workspace).toContain("forceMount");
    expect(workspace).toContain('urlSyncActive={managerTab === "organic-reporting"}');
    expect(workspace).not.toContain('managerTab === "organic-reporting" ? <WhiteLabelEmbeddedHub /> : null');
    expect(workspace).not.toContain("OrganicReportingEmbeddedPanel");
    expect(workspace).not.toContain('value="local-dominator"');
    expect(workspace).not.toContain("OrganicReportingLocalGridSection");
  });

  it("uses StudioLeftDock site chrome, the saved report design, and Local Grid tab next to SEO", () => {
    const hub = readFileSync(
      join(process.cwd(), "src/components/white-label-report/WhiteLabelEmbeddedHub.tsx"),
      "utf8",
    );
    expect(hub).toContain("StudioLeftDock");
    expect(hub).toContain("StudioSplitShell");
    expect(hub).toContain("OrganicReportingLocalGridSection");
    expect(hub).toContain("localGridContent=");
    expect(hub).toContain("Search ${sites.length} items…");
    expect(hub).toContain("setActiveWordPressSiteId");
    expect(hub).toContain('next.set("site", siteId)');
    expect(hub).toContain("ReportingTaskSummaryList");
    expect(hub).not.toContain("ReportingOverviewHub");
    expect(hub).toContain("[siteQuery, setActiveWordPressSiteId, urlSyncActive]");
    expect(hub).toContain("handleSelectSite(first.id)");
    expect(hub).not.toContain("[searchParams, setActiveWordPressSiteId]");
    expect(hub).not.toContain("issueWhiteLabelBulkShareSheet");
    expect(hub).not.toContain("Bulk share sheet");
    expect(hub).toContain("icon={ExternalLink}");
    expect(hub).toContain("variant=\"tool\"");
    expect(hub).toContain("result.shareUrl");
    expect(hub).not.toContain("Share hub");
    const nav = readFileSync(join(process.cwd(), "src/components/manager/manager-nav-sections.ts"), "utf8");
    expect(nav).toContain('id: "reporting"');
    expect(nav).toContain('label: "Share hub"');
    const app = readFileSync(join(process.cwd(), "src/App.tsx"), "utf8");
    expect(app).toContain('path="/client/:clientSlug"');
    expect(app).toContain('path="/white-label/:clientSlug"');
    expect(app).toContain("<ReportingOverviewHub shareToken={token || \"missing\"} />");
    const list = readFileSync(
      join(process.cwd(), "src/components/white-label-report/ReportingTaskSummaryList.tsx"),
      "utf8",
    );
    expect(list).toContain("readCachedTeamTasks");
    expect(list).toContain("fetchAllTeamTasks");
    expect(list).not.toContain("ReportingStudioSplashOverlay");
    expect(list).not.toContain("metricsLoading");
    expect(list).not.toContain("briefLoading");
    expect(list).toContain("No tasks for this client.");
    expect(list).not.toContain("Loader2");
    expect(list).not.toContain("animate-spin");
    expect(hub).not.toContain("headerEnd={headerEnd}");
    expect(hub).not.toContain("PROPERTIES_DOCK_CLASS");
    expect(hub).not.toContain("bg-white");
    expect(hub).not.toContain("forceAccounts");
    expect(hub).not.toContain("onEmbeddedShowAccounts");

    const page = readFileSync(join(process.cwd(), "src/pages/WhiteLabelReportPage.tsx"), "utf8");
    const pageLf = page.replace(/\r\n/g, "\n");
    expect(page).toContain("embedded?: boolean");
    expect(page).toContain("embeddedSiteId");
    expect(page).toContain("localGridContent?: ReactNode");
    expect(pageLf).toContain('{ id: "seo", label: "SEO" },\n  { id: "local-grid", label: "Local Grid" },\n  { id: "ppc", label: "PPC" },');
    expect(page).toContain('{ id: "archive", label: "Archive Library" }');
    expect(page).toContain("archiveCompletedTasks");
    expect(page).toContain("useReportDesign");
    expect(page).toContain("style={themeVars}");
    expect(page).not.toContain('backgroundColor: "#09090B"');
    expect(page).not.toContain("data-wl-skin");

    const reportDesignHook = readFileSync(
      join(process.cwd(), "src/lib/design-surface/use-report-design.ts"),
      "utf8",
    );
    expect(reportDesignHook).toContain("useDesignSurface");
    const myDesignPanel = readFileSync(
      join(process.cwd(), "src/components/manager/design/DesignMyPanel.tsx"),
      "utf8",
    );
    expect(myDesignPanel).toContain("setDesignLocal(res.design)");
    expect(page).not.toContain("UniversalStudioHeader");
    expect(page).not.toContain('title="/reporting"');
    expect(page).toContain("reportingSplashVisible");
    expect(page).toContain("clientReportMatchesRequest");
    expect(page).not.toContain("WhiteLabelStudioToolbar");
    expect(page).not.toContain("onEmbeddedSelectAccount");
    expect(page).not.toContain("embeddedForceAccounts");
    expect(page).not.toContain("onEmbeddedShowAccounts");
    expect(page).toContain('embedded ? false : forceAccounts');

    const theme = readFileSync(
      join(process.cwd(), "src/components/white-label-report/white-label-report-theme.ts"),
      "utf8",
    );
    expect(theme).toContain("EMBEDDED_PULSE_THEME");
    expect(theme).toContain('canvasBg: "#EEF2F7"');
    expect(theme).toContain('cardBg: "#FFFFFF"');
    expect(theme).not.toContain("WL_REPORT_PULSE_SKIN_VALUE");
    const css = readFileSync(join(process.cwd(), "src/index.css"), "utf8");
    expect(css).not.toContain('[data-wl-skin="pulse"]');
    expect(theme).toContain('gridline: "#E3E8EE"');
    expect(theme).toContain("WL_CARTESIAN_GRID_PROPS");
    expect(theme).toContain("WL_CHART_SKY");
    expect(theme).toContain("WL_CHART_SERIES");
    expect(theme).toContain('"wl-panel ');
    expect(theme).not.toContain("WL_CANVAS_GRID_STYLE");
    expect(theme).not.toContain("WL_REPORT_NO_CHART_GRID_CLASS");
  });
});

describe("Reporting chart series colors", () => {
  it("does not use near-black ink as a GBP or GSC stroke", () => {
    const gbp = readFileSync(
      join(process.cwd(), "src/components/white-label-report/WhiteLabelGbpPerformanceSection.tsx"),
      "utf8",
    );
    expect(gbp).toContain("WL_CHART_SKY");
    expect(gbp).not.toContain("color: WL_INK");
    expect(gbp).not.toContain("#111111");
    expect(gbp).not.toContain("#000000");

    const gsc = readFileSync(
      join(process.cwd(), "src/components/white-label-report/WhiteLabelLeadsAndGscSection.tsx"),
      "utf8",
    );
    expect(gsc).toContain("WL_CHART_SKY");
    expect(gsc).not.toContain("color: WL_INK");
    expect(gsc).not.toContain("accentColor={WL_INK}");
  });
});

