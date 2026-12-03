import { useCallback, useMemo, useState } from "react";
import { ChevronDown, Search } from "lucide-react";
import { Button, Checkbox, Field } from "@/ui";
import WhiteLabelReportPage from "@/pages/WhiteLabelReportPage";
import { useActiveWordPressSite } from "@/contexts/active-wordpress-site-context";
import { useWordPressSites } from "@/hooks/use-wordpress-sites";
import {
  isWhiteLabelOk,
  issueWhiteLabelBulkShareSheet,
  issueWhiteLabelShareLink,
} from "@/lib/white-label-report/white-label-report-api";
import { clientReportSitePathSegmentFromDisplayName } from "@/lib/white-label-report/white-label-slug";
import { DASHBOARD_LIST_CHECKBOX_CLASS } from "@/components/shared/workspace-checkbox-styles";
import {
  StudioLeftDock,
  type StudioLeftDockItem,
} from "@/components/overview/studio/StudioLeftDock";
import { STUDIO_DOCK_ROW4_COUNT_CLASS } from "@/components/overview/studio/StudioLeftDockFrame";
import { StudioSplitShell } from "@/components/overview/studio/StudioSplitShell";
import { cn } from "@/lib/utils";
import type { WordPressSite } from "@/components/integrations/types";

function siteLabel(site: WordPressSite): string {
  return (site.name || site.siteUrl || site.id).trim();
}

export function WhiteLabelEmbeddedHub() {
  const { sites } = useWordPressSites();
  const { activeWordPressSiteId, setActiveWordPressSiteId } = useActiveWordPressSite();
  const [siteSearchQuery, setSiteSearchQuery] = useState("");
  const [shareBusy, setShareBusy] = useState(false);
  const [shareLabel, setShareLabel] = useState("Share link");
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkLabel, setBulkLabel] = useState("Bulk share sheet");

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

  const handleShare = useCallback(async () => {
    if (!activeSite?.id || shareBusy || bulkBusy) return;
    setShareBusy(true);
    setShareLabel("Sharing…");
    try {
      const result = await issueWhiteLabelShareLink({ siteId: activeSite.id });
      if (!isWhiteLabelOk(result) || !result.shareUrl) {
        setShareLabel("Share failed");
        return;
      }
      await navigator.clipboard.writeText(result.shareUrl);
      setShareLabel("Copied");
    } catch {
      setShareLabel("Share failed");
    } finally {
      setShareBusy(false);
      window.setTimeout(() => setShareLabel("Share link"), 1800);
    }
  }, [activeSite?.id, bulkBusy, shareBusy]);

  const handleBulkShareSheet = useCallback(async () => {
    if (sites.length === 0 || bulkBusy || shareBusy) return;
    setBulkBusy(true);
    setBulkLabel("Creating sheet…");
    try {
      const result = await issueWhiteLabelBulkShareSheet({
        siteIds: sites.map((site) => site.id),
      });
      if (!isWhiteLabelOk(result) || !result.webViewLink) {
        setBulkLabel("Sheet failed");
        return;
      }
      window.open(result.webViewLink, "_blank", "noopener,noreferrer");
      setBulkLabel("Sheet ready");
    } catch {
      setBulkLabel("Sheet failed");
    } finally {
      setBulkBusy(false);
      window.setTimeout(() => setBulkLabel("Bulk share sheet"), 1800);
    }
  }, [bulkBusy, shareBusy, sites]);

  const items = useMemo((): StudioLeftDockItem[] => {
    return filteredSites.map((site) => {
      const label = siteLabel(site);
      const active = site.id === activeWordPressSiteId;
      return {
        kind: "standard",
        id: site.id,
        selected: active,
        checked: active,
        onToggleChecked: () => setActiveWordPressSiteId(site.id),
        checkboxAriaLabel: `Select ${label}`,
        onSelect: () => setActiveWordPressSiteId(site.id),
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
      };
    });
  }, [activeWordPressSiteId, filteredSites, setActiveWordPressSiteId]);

  const headerEnd = (
    <div className="flex shrink-0 items-center gap-2">
      <Button
        variant="secondary"
        className="min-w-[10.5rem]"
        disabled={sites.length === 0 || bulkBusy || shareBusy}
        onClick={() => void handleBulkShareSheet()}
      >
        {bulkLabel}
      </Button>
      <Button
        variant="run"
        className="min-w-[7.5rem]"
        disabled={!activeSite?.id || shareBusy || bulkBusy}
        onClick={() => void handleShare()}
      >
        {shareLabel}
      </Button>
    </div>
  );

  const dock = (
    <StudioLeftDock
      ariaLabel="Reporting sites"
      listAriaLabel="Sites"
      items={items}
      emptyContent={
        <p className="px-3 py-3 text-base text-muted-foreground">No sites match.</p>
      }
      row1={
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <span className="min-w-0 flex-1 truncate text-base font-semibold text-white">
            Sites
          </span>
          <ChevronDown className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden />
        </div>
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
                  if (first) setActiveWordPressSiteId(first.id);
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
        <WhiteLabelReportPage
          embedded
          embeddedSiteId={activeSite?.id ?? null}
          embeddedClientSlug={clientSlug}
          headerEnd={headerEnd}
        />
      }
    />
  );
}
