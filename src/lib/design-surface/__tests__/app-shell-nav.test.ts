import { describe, expect, it } from "vitest";
import type { DesignDocument } from "@/lib/design-surface/design-surface-catalog";
import { factorySurfaceLayout, resolveSurfaceLayout } from "@/lib/design-surface/design-surface-widgets";
import {
  DEFAULT_APP_HOME_TAB,
  SITES_OVERVIEW_HOME_TAB,
  explicitAppShellNavLayout,
  homeTabPath,
  pathnameHasManagerTab,
  reportingOverviewDock,
  resolveAppHomeTab,
} from "@/lib/design-surface/app-shell-nav";

const allowAll = () => true;
const denyProperties = (area: string) => area !== "properties";

describe("app shell home tab", () => {
  it("uses organic-reporting when homeTab is unset", () => {
    const shell = resolveSurfaceLayout(null, "app.shell").shell;
    expect(resolveAppHomeTab(shell, allowAll)).toBe(DEFAULT_APP_HOME_TAB);
    expect(homeTabPath(DEFAULT_APP_HOME_TAB)).toBe("/organic-reporting");
  });

  it("keeps a tab that is already in the URL", () => {
    expect(pathnameHasManagerTab("/")).toBe(false);
    expect(pathnameHasManagerTab("/dashboard")).toBe(true);
    expect(pathnameHasManagerTab("/organic-reporting")).toBe(true);
    expect(pathnameHasManagerTab("/dashboard/advance-blinds")).toBe(true);
  });

  it("opens the portfolio overview for sites-overview and rejects a hidden or blocked tab", () => {
    expect(appShellIncludes(SITES_OVERVIEW_HOME_TAB)).toBe(true);
    expect(resolveAppHomeTab({ homeTab: SITES_OVERVIEW_HOME_TAB }, allowAll)).toBe(
      SITES_OVERVIEW_HOME_TAB,
    );
    expect(homeTabPath(SITES_OVERVIEW_HOME_TAB)).toBe("/dashboard");
    expect(
      resolveAppHomeTab(
        { homeTab: SITES_OVERVIEW_HOME_TAB, hiddenTabs: [SITES_OVERVIEW_HOME_TAB] },
        allowAll,
      ),
    ).toBe(DEFAULT_APP_HOME_TAB);
    expect(resolveAppHomeTab({ homeTab: SITES_OVERVIEW_HOME_TAB }, denyProperties)).toBe(
      DEFAULT_APP_HOME_TAB,
    );
    expect(resolveAppHomeTab({ homeTab: "not-a-tab" }, allowAll)).toBe(DEFAULT_APP_HOME_TAB);
  });
});

describe("app shell nav layout", () => {
  it("leaves the mega menu in place unless this user set navLayout to top", () => {
    expect(factorySurfaceLayout("app.shell").shell?.navLayout).toBe("top");
    expect(explicitAppShellNavLayout(null)).toBeUndefined();
    expect(explicitAppShellNavLayout({ widgets: {} } as DesignDocument)).toBeUndefined();
    const side = {
      widgets: { "app.shell": { surfaceId: "app.shell", shell: { navLayout: "side" }, sections: [] } },
    } as DesignDocument;
    const top = {
      widgets: { "app.shell": { surfaceId: "app.shell", shell: { navLayout: "top" }, sections: [] } },
    } as DesignDocument;
    expect(explicitAppShellNavLayout(side)).toBe("side");
    expect(explicitAppShellNavLayout(top)).toBe("top");
  });
});

describe("reporting overview dock", () => {
  it("stays hidden until dockSide is left or right", () => {
    expect(reportingOverviewDock(undefined)).toBeNull();
    expect(reportingOverviewDock({ dockSide: "hidden" })).toBeNull();
    expect(reportingOverviewDock({ dockSide: "left", dockWidth: 370 })).toEqual({
      side: "left",
      width: 370,
    });
    expect(reportingOverviewDock({ dockSide: "right" })).toEqual({ side: "right", width: 370 });
    expect(reportingOverviewDock({ dockSide: "left", dockWidth: 10 })).toEqual({
      side: "left",
      width: 200,
    });
    expect(reportingOverviewDock({ dockSide: "left", dockWidth: 900 })).toEqual({
      side: "left",
      width: 520,
    });
  });
});

function appShellIncludes(tab: string): boolean {
  return (factorySurfaceLayout("app.shell").shell?.navOrder ?? []).includes(tab);
}
