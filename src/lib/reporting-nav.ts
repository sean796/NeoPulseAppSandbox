import type { NavigateFunction } from "react-router-dom";
import { isManagerTabId } from "@/lib/manager-tab-routes";

export const ORGANIC_REPORTING_MANAGER_TAB = "organic-reporting";

export const NEO_PULSE_OPEN_ORGANIC_REPORTING_EVENT = "neo-pulse-open-organic-reporting";

/** Top-level Reporting menu: show the portfolio Overview hub, even when the tab is already mounted. */
export const NEO_PULSE_OPEN_REPORTING_OVERVIEW_EVENT = "neo-pulse-open-reporting-overview";

export type OpenOrganicReportingDetail = { siteId: string };

/** Index shell paths (`/`, `/dashboard/advance-blinds`, `/organic-reporting`, …). */
export function isIndexShellPath(pathname: string): boolean {
  const base = import.meta.env.BASE_URL.replace(/\/$/, "");
  let path = pathname || "/";
  if (base && (path === base || path.startsWith(`${base}/`))) {
    path = path.slice(base.length) || "/";
  }
  if (!path.startsWith("/")) path = `/${path}`;
  if (path === "/") return true;
  const first = path.split("/").filter(Boolean)[0] ?? "";
  return isManagerTabId(first);
}

/** Deep link into the Reporting Hub tab for a site. */
export function navigateToOrganicReporting(navigate: NavigateFunction, siteId: string): void {
  navigate(`/sites/${encodeURIComponent(siteId)}/organic`, { flushSync: true });
}

/**
 * From the Index shell, switch the Reporting tab in place.
 * Standalone paths use `/sites/:siteId/organic`, which redirects into `/organic-reporting`.
 */
export function openOrganicReporting(
  navigate: NavigateFunction,
  pathname: string,
  siteId: string,
): void {
  if (isIndexShellPath(pathname)) {
    window.dispatchEvent(
      new CustomEvent(NEO_PULSE_OPEN_ORGANIC_REPORTING_EVENT, {
        detail: { siteId } satisfies OpenOrganicReportingDetail,
      }),
    );
    return;
  }
  navigateToOrganicReporting(navigate, siteId);
}
