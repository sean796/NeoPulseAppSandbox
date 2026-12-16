import type { Dispatch, SetStateAction } from "react";
import { Download, LayoutGrid, Plus, RotateCcw, Upload } from "lucide-react";
import {
  PROPERTY_CANDY_ICON_DOWNLOAD,
  PROPERTY_CANDY_ICON_REFRESH,
  PROPERTY_CANDY_ICON_UPLOAD,
} from "@/components/integrations/wordpress/property-candy-icon-btn";
import { OPTIMIZATION_TILE_COUNTS_ENABLED } from "@/lib/wordpress-optimization-tile-counts";
import { Field, SelectField } from "@/ui";

export type PropertiesWorkspaceToolbarProps = {
  portfolioOverviewActive?: boolean;
  onOpenPortfolioOverview?: () => void;
  siteSearchQuery: string;
  onSearchChange: (query: string) => void;
  editorialPackageFilter: "all" | "standard" | "lite" | "unassigned";
  setEditorialPackageFilter: Dispatch<SetStateAction<"all" | "standard" | "lite" | "unassigned">>;
  editorialMonthOptions?: Array<{ key: string; label: string }>;
  editorialSelectedMonthKey?: string;
  setEditorialSelectedMonthKey: Dispatch<SetStateAction<string>>;
  credentialedSiteCount: number;
  isRefreshingAllQuarterCounts: boolean;
  isRefreshingAllOptimizationCounts: boolean;
  refreshAllQuarterCounts: () => Promise<unknown>;
  refreshAllOptimizationCounts: () => Promise<unknown>;
  /** Search, tier, and month sit on the top bar when app.shell navLayout is top. */
  filtersInTopBar?: boolean;
};

export type PropertiesDockFooterActionsProps = {
  sitesCount: number;
  onExportAllSitesCsv: () => void;
  onBulkImport: () => void;
  onAddSite: () => void;
};

/** Dock head: filters on top, search full-width underneath. */
export function PropertiesWorkspaceToolbar({
  portfolioOverviewActive = false,
  onOpenPortfolioOverview,
  siteSearchQuery,
  onSearchChange,
  editorialPackageFilter,
  setEditorialPackageFilter,
  editorialMonthOptions = [],
  editorialSelectedMonthKey = "",
  setEditorialSelectedMonthKey,
  credentialedSiteCount,
  isRefreshingAllQuarterCounts: _isRefreshingAllQuarterCounts,
  isRefreshingAllOptimizationCounts: _isRefreshingAllOptimizationCounts,
  refreshAllQuarterCounts,
  refreshAllOptimizationCounts,
  filtersInTopBar = false,
}: PropertiesWorkspaceToolbarProps) {
  const monthOptions = editorialMonthOptions ?? [];

  return (
    <div className="neo-pulse-properties-dock-head flex w-full min-w-0 shrink-0 flex-col gap-0 bg-zinc-950 pt-0 pb-1.5 z-10">
      {onOpenPortfolioOverview ? (
        <button
          type="button"
          onClick={onOpenPortfolioOverview}
          aria-current={portfolioOverviewActive ? "page" : undefined}
          className={`flex h-9 w-full items-center gap-2 px-3 text-left text-base font-semibold transition-colors ${
            portfolioOverviewActive
              ? "bg-black text-zinc-200"
              : "bg-zinc-900 text-zinc-200 hover:bg-zinc-800 hover:text-white"
          }`}
        >
          <LayoutGrid className="h-4 w-4 shrink-0" aria-hidden />
          <span className="truncate">Portfolio Summary</span>
        </button>
      ) : null}
      <div className="flex h-8 w-full min-w-0 items-center gap-1.5">
        {filtersInTopBar ? null : (
          <div className="min-w-0 flex-1">
            <SelectField
              tone="data"
              width="full"
              placeholder="All tiers"
              value={editorialPackageFilter}
              onValueChange={(v) =>
                setEditorialPackageFilter(v as "all" | "standard" | "lite" | "unassigned")
              }
              options={[
                { value: "all", label: "All tiers" },
                { value: "standard", label: "Standard" },
                { value: "lite", label: "Lite" },
                { value: "unassigned", label: "Unassigned" },
              ]}
            />
          </div>
        )}
        {filtersInTopBar || monthOptions.length === 0 || !editorialSelectedMonthKey ? null : (
          <div className="min-w-0 flex-1">
            <SelectField
              tone="data"
              width="full"
              placeholder="Month"
              value={editorialSelectedMonthKey}
              onValueChange={setEditorialSelectedMonthKey}
              contentClassName="max-h-none"
              options={monthOptions.map((opt) => ({ value: opt.key, label: opt.label }))}
            />
          </div>
        )}
        <button
          type="button"
          disabled={credentialedSiteCount === 0}
          onClick={() =>
            void (OPTIMIZATION_TILE_COUNTS_ENABLED
              ? Promise.all([refreshAllQuarterCounts(), refreshAllOptimizationCounts()])
              : refreshAllQuarterCounts())
          }
          title={
            OPTIMIZATION_TILE_COUNTS_ENABLED
              ? "Refresh editorial and optimization counts for all properties"
              : "Refresh editorial counts for all properties"
          }
          aria-label={
            OPTIMIZATION_TILE_COUNTS_ENABLED
              ? "Refresh editorial and optimization counts for all properties"
              : "Refresh editorial counts for all properties"
          }
          className={PROPERTY_CANDY_ICON_REFRESH}
        >
          <RotateCcw className="h-4 w-4 shrink-0" aria-hidden />
        </button>
      </div>
      {filtersInTopBar ? null : (
        <div className="mt-1.5 w-full min-w-0">
          <Field
            placeholder="Search sites"
            value={siteSearchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            aria-label="Search sites by name"
          />
        </div>
      )}
    </div>
  );
}

/** Dock footer: Add Site / Import / Export pinned under the site list. */
export function PropertiesDockFooterActions({
  sitesCount,
  onExportAllSitesCsv,
  onBulkImport,
  onAddSite,
}: PropertiesDockFooterActionsProps) {
  return (
    <div className="neo-pulse-properties-dock-foot z-10 flex h-10 w-full min-w-0 shrink-0 items-center gap-1.5 bg-app-surface px-1 py-1">
      <div className="min-w-0 flex-1">
        <button
          type="button"
          onClick={onAddSite}
          title="Add Site"
          aria-label="Add Site"
          className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-none border-0 bg-transparent px-3 text-base font-medium text-white shadow-none transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Plus className="h-4 w-4 shrink-0" aria-hidden />
          <span>Add Site</span>
        </button>
      </div>
      <button
        type="button"
        onClick={onBulkImport}
        title="Bulk import properties from CSV"
        aria-label="Import properties"
        className={PROPERTY_CANDY_ICON_UPLOAD}
      >
        <Upload className="h-4 w-4 shrink-0" aria-hidden />
      </button>
      <button
        type="button"
        onClick={onExportAllSitesCsv}
        disabled={sitesCount === 0}
        title="Download all properties as a CSV spreadsheet (includes credentials - store securely)"
        aria-label="Export all properties"
        className={PROPERTY_CANDY_ICON_DOWNLOAD}
      >
        <Download className="h-4 w-4 shrink-0" aria-hidden />
      </button>
    </div>
  );
}
