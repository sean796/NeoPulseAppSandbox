import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  NEO_PULSE_OPEN_ORGANIC_REPORTING_EVENT,
  NEO_PULSE_OPEN_REPORTING_OVERVIEW_EVENT,
  type OpenOrganicReportingDetail,
} from "@/lib/reporting-nav";
import { ExternalLink, LayoutGrid, Search } from "lucide-react";
import { Button, Checkbox, Field } from "@/ui";
import WhiteLabelReportPage from "@/pages/WhiteLabelReportPage";
import { ReportingTaskSummaryList } from "@/components/white-label-report/ReportingTaskSummaryList";
import { OrganicReportingLocalGridSection } from "@/components/organic-dashboard/local-grid/OrganicReportingLocalGridSection";
import { useActiveWordPressSite } from "@/contexts/active-wordpress-site-context";
import { useWordPressSites } from "@/hooks/use-wordpress-sites";
import {
  isWhiteLabelOk,
  issueWhiteLabelShareLink,
} from "@/lib/white-label-report/white-label-report-api";
import { clientReportSitePathSegmentFromDisplayName } from "@/lib/white-label-report/white-label-slug";
import { DASHBOARD_LIST_CHECKBOX_CLASS } from "@/components/shared/workspace-checkbox-styles";
import {
  StudioLeftDock,
  type StudioLeftDockItem,
} from "@/components/overview/studio/StudioLeftDock";
import { STUDIO_DOCK_ROW4_COUNT_CLASS } from "@/components/overview/studio/StudioLeftDockFrame";
import {
  MANAGER_NAV_TRIGGER_ACTIVE,
  MANAGER_NAV_TRIGGER_BASE,
  MANAGER_NAV_TRIGGER_INACTIVE,
} from "@/components/manager/manager-top-bar-nav-styles";
import { StudioSplitShell } from "@/components/overview/studio/StudioSplitShell";
import { cn } from "@/lib/utils";
import type { WordPressSite } from "@/components/integrations/types";

function siteLabel(site: WordPressSite): string {
  return (site.name || site.siteUrl || site.id).trim();
}

export function WhiteLabelEmbeddedHub({ urlSyncActive = true }: { urlSyncActive?: boolean }) {
  const { sites } = useWordPressSites();
  const { activeWordPressSiteId, setActiveWordPressSiteId } = useActiveWordPressSite();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialSiteParam = searchParams.get("site");
  const siteQuery = (searchParams.get("site") || "").trim();
  const [viewMode, setViewMode] = useState<"overview" | "site">(
    initialSiteParam ? "site" : "overview",
  );
  const [siteSearchQuery, setSiteSearchQuery] = useState("");
  const activeSite = useMemo(
    () => sites.find((s) => s.id === activeWordPressSiteId) ?? null,
    [activeWordPressSiteId, sites],
  );

  const filteredSites = useMemo(() => {
    const q = siteSearchQuery.trim().toLowerCase();
    if (!q) return sites;
    return sites.filter((site) => {
      const hay = `${site.name} ${site.siteUrl} ${site.id}`.toLowerCase();
      return hay.includes(q);
    });
  }, [siteSearchQuery, sites]);

  const clientSlug = useMemo(() => {
    if (!activeSite) return null;
    return clientReportSitePathSegmentFromDisplayName(siteLabel(activeSite));
  }, [activeSite]);

  useEffect(() => {
    if (!urlSyncActive) return;
    if (!siteQuery) return;
    setActiveWordPressSiteId(siteQuery);
    setViewMode("site");
  }, [siteQuery, setActiveWordPressSiteId, urlSyncActive]);

  useEffect(() => {
    const showOverview = () => setViewMode("overview");
    const openSite = (event: Event) => {
      const detail = (event as CustomEvent<OpenOrganicReportingDetail>).detail;
      if (detail?.siteId) {
        setActiveWordPressSiteId(detail.siteId);
        setViewMode("site");
      }
    };
    window.addEventListener(NEO_PULSE_OPEN_REPORTING_OVERVIEW_EVENT, showOverview);
    window.addEventListener(NEO_PULSE_OPEN_ORGANIC_REPORTING_EVENT, openSite);
    return () => {
      window.removeEventListener(NEO_PULSE_OPEN_REPORTING_OVERVIEW_EVENT, showOverview);
      window.removeEventListener(NEO_PULSE_OPEN_ORGANIC_REPORTING_EVENT, openSite);
    };
  }, [setActiveWordPressSiteId]);

  const openClientReport = useCallback((siteId: string) => {
    const popup = window.open("", "_blank");
    void issueWhiteLabelShareLink({ siteId })
      .then((result) => {
        if (!isWhiteLabelOk(result) || !result.shareUrl) {
          popup?.close();
          return;
        }
        if (popup) popup.location.href = result.shareUrl;
      })
      .catch(() => {
        popup?.close();
      });
  }, []);

  const handleSelectSite = useCallback(
    (siteId: string) => {
      setActiveWordPressSiteId(siteId);
      setViewMode("site");
      if (!urlSyncActive) return;
      if (siteQuery === siteId) return;
      const next = new URLSearchParams(searchParams);
      next.set("site", siteId);
      setSearchParams(next, { replace: true });
    },
    [searchParams, setActiveWordPressSiteId, setSearchParams, siteQuery, urlSyncActive],
  );

  const items = useMemo((): StudioLeftDockItem[] => {
    return filteredSites.map((site) => {
      const label = siteLabel(site);
      const active = viewMode === "site" && site.id === activeWordPressSiteId;
      return {
        kind: "standard",
        id: site.id,
        selected: active,
        checked: active,
        onToggleChecked: () => handleSelectSite(site.id),
        checkboxAriaLabel: `Select ${label}`,
        onSelect: () => handleSelectSite(site.id),
        children: (
          <div className="flex min-w-0 flex-1 flex-col items-start gap-1 text-left">
            <span
              className={cn(
                "text-base font-medium leading-snug",
                active ? "text-primary" : "text-white group-hover:text-primary/90",
              )}
            >
              {label}
            </span>
            <span className="w-full truncate text-base text-muted-foreground">
              {site.siteUrl || site.id}
            </span>
          </div>
        ),
        trailing: (
          <Button
            type="button"
            variant="tool"
            size="icon"
            icon={ExternalLink}
            aria-label={`Open report for ${label}`}
            title={`Open report for ${label}`}
            onClick={() => openClientReport(site.id)}
          />
        ),
      };
    });
  }, [activeWordPressSiteId, filteredSites, handleSelectSite, openClientReport, viewMode]);

  const dock = (
    <StudioLeftDock
      ariaLabel="Reporting sites"
      listAriaLabel="Sites"
      items={items}
      emptyContent={
        <p className="px-3 py-3 text-base text-muted-foreground">No sites match.</p>
      }
      row1={
        <button
          type="button"
          onClick={() => setViewMode("overview")}
          aria-current={viewMode === "overview" ? "page" : undefined}
          className={cn(
            MANAGER_NAV_TRIGGER_BASE,
            viewMode === "overview" ? MANAGER_NAV_TRIGGER_ACTIVE : MANAGER_NAV_TRIGGER_INACTIVE,
            "h-8 min-h-8 w-full min-w-0 justify-start border-0 shadow-none",
          )}
        >
          <LayoutGrid className="h-4 w-4 shrink-0" aria-hidden />
          <span className="truncate">Overview</span>
        </button>
      }
      row2={
        <div className="relative flex w-full items-center">
          <Search
            className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-zinc-400"
            aria-hidden
          />
          <Field
            size="search"
            value={siteSearchQuery}
            onChange={(e) => setSiteSearchQuery(e.target.value)}
            placeholder={`Search ${sites.length} items…`}
            aria-label="Search sites"
          />
        </div>
      }
      row3={null}
      row4={
        <>
          <div className="flex min-w-0 items-center gap-2">
            <Checkbox
              checked={Boolean(activeWordPressSiteId)}
              disabled={filteredSites.length === 0}
              onCheckedChange={(checked) => {
                if (checked === true) {
                  const first = filteredSites[0];
                  if (first) handleSelectSite(first.id);
                  return;
                }
                setActiveWordPressSiteId(null);
              }}
              aria-label={
                activeWordPressSiteId ? "Clear site selection" : "Select first site"
              }
              className={DASHBOARD_LIST_CHECKBOX_CLASS}
            />
            <span className={STUDIO_DOCK_ROW4_COUNT_CLASS}>
              <span>{filteredSites.length} items</span>
            </span>
          </div>
        </>
      }
    />
  );

  return (
    <StudioSplitShell
      dockNode={dock}
      main={
        viewMode === "overview" ? (
          <ReportingTaskSummaryList onSelectSite={handleSelectSite} />
        ) : (
          <WhiteLabelReportPage
            embedded
            embeddedSiteId={activeSite?.id ?? null}
            embeddedClientSlug={clientSlug}
            localGridContent={
              <OrganicReportingLocalGridSection siteId={activeSite?.id ?? null} />
            }
          />
        )
      }
    />
  );
}
