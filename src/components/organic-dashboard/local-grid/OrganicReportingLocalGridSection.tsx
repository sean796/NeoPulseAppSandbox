import { useMemo } from "react";
import { getStoredSites } from "@/components/integrations/storage";
import { useActiveWordPressSite } from "@/contexts/active-wordpress-site-context";
import { useManagerErrorLog } from "@/contexts/manager-error-log-context";
import { useWordPressSites } from "@/hooks/use-wordpress-sites";
import { resolveOrganicDashboardSite } from "@/lib/local-grid-studio/resolve-local-grid-site";
import { LocalGridWorkspaceShell } from "./LocalGridWorkspaceShell";
import "./local-grid-studio.css";

export type OrganicReportingLocalGridSectionProps = {
  siteId?: string | null;
};

export function OrganicReportingLocalGridSection({
  siteId,
}: OrganicReportingLocalGridSectionProps = {}) {
  const { sites: sitesFromHook } = useWordPressSites();
  const { activeWordPressSiteId } = useActiveWordPressSite();
  const { reportError } = useManagerErrorLog();

  const sites = useMemo(
    () => (sitesFromHook.length > 0 ? sitesFromHook : getStoredSites()),
    [sitesFromHook],
  );

  const preferredSiteId = siteId !== undefined ? siteId : activeWordPressSiteId;

  const defaultSite = useMemo(
    () => resolveOrganicDashboardSite(sites, undefined, preferredSiteId) ?? null,
    [sites, preferredSiteId],
  );

  if (!defaultSite || sites.length === 0) {
    return (
      <div className="flex flex-1 items-center justify-center bg-background p-8 text-base text-muted-foreground">
        Select a site from the list to open Local Grid.
      </div>
    );
  }

  return (
    <LocalGridWorkspaceShell
      key={defaultSite.id}
      sites={sites}
      defaultSiteId={defaultSite.id}
      reportError={reportError}
    />
  );
}
