import type { DesignDocument } from "@/lib/design-surface/design-surface-catalog";
import {
  DESIGN_WIDGET_CATALOG,
  factorySurfaceLayout,
  type SurfaceShellConfig,
} from "@/lib/design-surface/design-surface-widgets";
import { managerTabPath } from "@/lib/manager-tab-routes";
import { managerTabToArea } from "@/hooks/use-team-permission";
import type { TeamPermissionArea } from "@/lib/teams-types";

/** Start tab when app.shell homeTab is unset. Matches today's post-login reporting tab. */
export const DEFAULT_APP_HOME_TAB = "organic-reporting";

/**
 * Portfolio overview: Sites tab, no client open (sites.overview on /dashboard).
 * A distinct id so homeTab can mean that view rather than the last settings cluster.
 */
export const SITES_OVERVIEW_HOME_TAB = "sites-overview";

/** Factory dock width on sites.property. Used when a reporting dock is shown without dockWidth. */
export const SITES_PROPERTY_DOCK_WIDTH = 370;

export function appShellTabIds(): readonly string[] {
  const order = factorySurfaceLayout("app.shell").shell?.navOrder ?? [];
  return order.filter((id) => id.trim() !== "");
}

/** True only when this user's app.shell document sets navLayout. Factory "top" is not a choice. */
export function explicitAppShellNavLayout(
  design: DesignDocument | null | undefined,
): "top" | "side" | undefined {
  const value = design?.widgets?.["app.shell"]?.shell?.navLayout;
  if (value === "top" || value === "side") return value;
  return undefined;
}

export function pathnameHasManagerTab(pathname: string): boolean {
  return pathname.split("/").filter(Boolean).length > 0;
}

type CanRead = (area: TeamPermissionArea) => boolean;

function homeTabAllowed(tab: string, canRead: CanRead): boolean {
  if (!appShellTabIds().includes(tab)) return false;
  const area = tab === SITES_OVERVIEW_HOME_TAB ? "properties" : managerTabToArea(tab);
  if (!area) return true;
  return canRead(area);
}

/**
 * homeTab from the resolved app.shell. Unset, hidden, unknown, or not allowed
 * for this user falls back to organic-reporting. A URL tab is applied by the caller.
 */
export function resolveAppHomeTab(
  shell: SurfaceShellConfig | undefined,
  canRead: CanRead,
): string {
  const requested = shell?.homeTab?.trim() || DEFAULT_APP_HOME_TAB;
  if (requested === DEFAULT_APP_HOME_TAB) return DEFAULT_APP_HOME_TAB;
  const hidden = new Set(shell?.hiddenTabs ?? []);
  if (hidden.has(requested) || !homeTabAllowed(requested, canRead)) {
    return DEFAULT_APP_HOME_TAB;
  }
  return requested;
}

/** Route for a resolved home tab. sites-overview is the bare Sites page. */
export function homeTabPath(tab: string): string {
  if (tab === SITES_OVERVIEW_HOME_TAB) return "/dashboard";
  return managerTabPath(tab);
}

/** Nav highlight id. sites-overview lights the Dashboard section. */
export function homeTabManagerId(tab: string): string {
  if (tab === SITES_OVERVIEW_HOME_TAB) return "dashboard";
  return tab;
}

export type ReportingOverviewDock = {
  side: "left" | "right";
  width: number;
};

/** reporting.overview shell. Unset and "hidden" keep today's page with no dock. */
export function reportingOverviewDock(
  shell: SurfaceShellConfig | undefined,
): ReportingOverviewDock | null {
  const side = shell?.dockSide;
  if (side !== "left" && side !== "right") return null;
  const min = DESIGN_WIDGET_CATALOG.limits.dockWidthMin;
  const max = DESIGN_WIDGET_CATALOG.limits.dockWidthMax;
  const raw = shell?.dockWidth;
  const width =
    typeof raw === "number" && Number.isInteger(raw) ? Math.min(max, Math.max(min, raw)) : SITES_PROPERTY_DOCK_WIDTH;
  return { side, width };
}
