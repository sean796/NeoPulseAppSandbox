import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, RefreshCw, Search, Sparkles } from "lucide-react";

import { OverviewBulkClusterFlyout } from "@/components/overview/overview-tab/OverviewBulkClusterFlyout";
import {
  CONTENT_OPTIMIZER_ACTIVE_ROW_TEXT_CLASS,
} from "@/components/overview/overview-tab/overview-tab-content-constants";
import { DASHBOARD_LIST_CHECKBOX_CLASS } from "@/components/shared/workspace-checkbox-styles";
import { isOverviewRowOptimizationActive } from "@/components/overview/overview-tab/overview-bulk-run-helpers";
import { buildOverviewBulkActionClusters } from "@/lib/overview/overview-bulk-action-clusters";
import {
  formatOverviewRevisionDateLabel,
  OVERVIEW_REVISIONS_FILTER_OPTIONS,
  overviewRowMatchesRevisionsFilter,
  overviewRowsHaveRevisionMetadata,
  type OverviewRevisionsFilter,
} from "@/lib/overview/overview-revision-filter";
import {
  overviewDisplayRowSelectionKeys,
  overviewPageSelectionState,
} from "@/lib/overview/overview-row-selection";
import {
  isOverviewSapSourceAvailable,
  OVERVIEW_SITEMAP_SOURCE_LABELS,
  type OverviewSitemapSource,
} from "@/lib/overview/overview-sitemap-source";
import {
  bulkStudioRowPathLabel,
  metaDisplayTitle,
  overviewRowUrlPathLabel,
  overviewTitlePrimarySegment,
} from "@/lib/overview/overview-tab-display";
import { normalizePageUrlKey } from "@/lib/sitemap-optimizer/normalize-page-url";
import { cn } from "@/lib/utils";
import { bulkGeneratorSapPathConfigError } from "@/lib/bulk/bulk-generator-studio-rows";
import { rowIndexForOverviewUrl } from "@/lib/bulk/bulk-generator-overview-row-bridge";
import { BulkStudioTitleUrlOptimizingBlock } from "@/components/keyword-research/bulk/BulkStudioTitleUrlOptimizingBlock";
import { Button, Field, SelectField, Checkbox, SwitchField } from "@/ui";
import type { OverviewSitemapLeftDockProps } from "@/components/overview/studio/overview-sitemap-left-dock-types";
import {
  STUDIO_DOCK_ROW4_BTN_CLASS,
  STUDIO_DOCK_ROW4_COUNT_CLASS,
} from "@/components/overview/studio/StudioLeftDockFrame";
import {
  StudioLeftDock,
  type StudioLeftDockItem,
} from "@/components/overview/studio/StudioLeftDock";

function dockSlugFromPathLabel(pathLabel: string): string {
  const trimmed = pathLabel.trim().replace(/^\/+|\/+$/g, "");
  if (!trimmed) return "";
  const parts = trimmed.split("/").filter(Boolean);
  return parts[parts.length - 1] ?? "";
}

export function OverviewSitemapLeftDock({
  ctrl: c,
  activeUrl,
  optimizingRowUrl,
  batchBulkState,
  batchRunning = false,
  onSelectUrl,
  bulkWorkspaceBusy,
  optimizerSection,
  onOptimizerSectionChange,
  bulkGeneratorDock,
}: OverviewSitemapLeftDockProps) {
  void batchBulkState;
  void batchRunning;
  void optimizerSection;
  void onOptimizerSectionChange;

  const [searchQuery, setSearchQuery] = useState("");
  const [revisionsFilter, setRevisionsFilter] = useState<OverviewRevisionsFilter>("all");
  const revisionRefreshInflightRef = useRef(false);
  const rowRefs = useRef<Map<string, HTMLLIElement>>(new Map());
  const hasDetectedSitemaps = Boolean(c.site?.sitemaps?.mainSitemapUrl);
  const isBulkGeneratorDock = Boolean(bulkGeneratorDock);

  const siteId = c.site?.id;
  const hasSiteCreds = Boolean(c.site?.username?.trim() && c.site?.appPassword?.trim());
  const refreshSitemapRef = useRef(c.handleRefreshSitemap);
  refreshSitemapRef.current = c.handleRefreshSitemap;

  const hasRevisionMetadata = useMemo(
    () => overviewRowsHaveRevisionMetadata(c.displayRows),
    [c.displayRows],
  );
  const revisionsFilterPending =
    !isBulkGeneratorDock &&
    revisionsFilter !== "all" &&
    c.displayRows.length > 0 &&
    !hasRevisionMetadata;

  useEffect(() => {
    if (isBulkGeneratorDock) return;
    if (c.overviewSitemapLoadBusy || c.displayRows.length === 0) return;
    if (hasRevisionMetadata) {
      revisionRefreshInflightRef.current = false;
      return;
    }
    if (!siteId || !hasSiteCreds) return;
    if (revisionRefreshInflightRef.current) return;
    revisionRefreshInflightRef.current = true;
    void Promise.resolve(refreshSitemapRef.current()).finally(() => {
      revisionRefreshInflightRef.current = false;
    });
  }, [
    isBulkGeneratorDock,
    c.overviewSitemapLoadBusy,
    c.displayRows.length,
    hasRevisionMetadata,
    siteId,
    hasSiteCreds,
    c.sitemapSource,
  ]);

  const sourceOptions = useMemo(
    () =>
      (["pages", "posts", "sap"] as OverviewSitemapSource[])
        .filter((source) => source !== "sap" || isOverviewSapSourceAvailable(c.site))
        .map((source) => ({
          id: source,
          label: OVERVIEW_SITEMAP_SOURCE_LABELS[source],
        })),
    [c.site],
  );

  const sitemapSelectValue = useMemo(() => {
    if (sourceOptions.some((opt) => opt.id === c.sitemapSource)) {
      return c.sitemapSource;
    }
    return sourceOptions[0]?.id ?? "pages";
  }, [c.sitemapSource, sourceOptions]);

  const filteredRows = useMemo(() => {
    if (revisionsFilterPending) return [];
    const q = searchQuery.trim().toLowerCase();
    const filterByRevisions = !isBulkGeneratorDock && revisionsFilter !== "all";
    if (!q && !filterByRevisions) return c.displayRows;
    const nowMs = Date.now();
    return c.displayRows.filter((row) => {
      if (
        filterByRevisions &&
        !overviewRowMatchesRevisionsFilter(row, revisionsFilter, nowMs)
      ) {
        return false;
      }
      if (!q) return true;
      const title = (
        row.title ||
        row.aiTitle ||
        c.wpTitlesByUrl[row.url] ||
        ""
      ).toLowerCase();
      const url = (row.url || "").toLowerCase();
      const kw = (row.focusKeyword || "").toLowerCase();
      return title.includes(q) || url.includes(q) || kw.includes(q);
    });
  }, [
    c.displayRows,
    c.wpTitlesByUrl,
    searchQuery,
    isBulkGeneratorDock,
    revisionsFilter,
    revisionsFilterPending,
  ]);

  const pageKeys = useMemo(() => overviewDisplayRowSelectionKeys(filteredRows), [filteredRows]);
  const { allSelected, someSelected } = overviewPageSelectionState(
    c.selectedUrlKeys,
    pageKeys,
  );

  const clusters = useMemo(
    () =>
      buildOverviewBulkActionClusters(c, {
        hasDetectedSitemaps,
        bulkWorkspaceBusy,
      }),
    [c, hasDetectedSitemaps, bulkWorkspaceBusy],
  );

  const activeUrlKey = normalizePageUrlKey(activeUrl ?? "");

  useEffect(() => {
    if (!optimizingRowUrl) return;
    const key = normalizePageUrlKey(optimizingRowUrl);
    if (!key) return;
    const el = rowRefs.current.get(key);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [optimizingRowUrl]);

  const generatorSelectableIndices = useMemo(() => {
    if (!bulkGeneratorDock) return [];
    return filteredRows
      .map((row) => rowIndexForOverviewUrl(c.displayRows, row.url))
      .filter((index, i) => {
        if (index < 0) return false;
        const row = filteredRows[i];
        const title = row.title.trim();
        if (
          title === "New blog slot" ||
          /^Blog slot \d+$/i.test(title) ||
          title.toLowerCase().startsWith("blog slot") ||
          row.url.includes("__prompt-slot-")
        ) {
          return false;
        }
        return true;
      });
  }, [bulkGeneratorDock, filteredRows, c.displayRows]);

  const generatorAllSelected =
    Boolean(bulkGeneratorDock) &&
    generatorSelectableIndices.length > 0 &&
    generatorSelectableIndices.every((i) => bulkGeneratorDock!.selectedBlogIndices.has(i));
  const generatorSomeSelected =
    Boolean(bulkGeneratorDock) &&
    !generatorAllSelected &&
    generatorSelectableIndices.some((i) => bulkGeneratorDock!.selectedBlogIndices.has(i));

  const toggleGeneratorSelectAll = () => {
    if (!bulkGeneratorDock) return;
    if (generatorAllSelected) {
      bulkGeneratorDock.setSelectedBlogIndices(new Set());
      return;
    }
    bulkGeneratorDock.setSelectedBlogIndices(new Set(generatorSelectableIndices));
  };

  const toggleGeneratorRowSelected = (displayIndex: number) => {
    if (!bulkGeneratorDock) return;
    bulkGeneratorDock.setSelectedBlogIndices((prev) => {
      const next = new Set(prev);
      if (next.has(displayIndex)) next.delete(displayIndex);
      else next.add(displayIndex);
      return next;
    });
  };

  const hasPlaceholderSlots =
    isBulkGeneratorDock &&
    !bulkGeneratorDock?.promptSelection &&
    filteredRows.some(
      (r) =>
        r.url.includes("__prompt-slot-") ||
        /^Blog slot \d+$/i.test(r.title.trim()) ||
        r.title.trim().toLowerCase().startsWith("blog slot") ||
        r.title.trim() === "New blog slot",
    );

  const items = useMemo((): StudioLeftDockItem[] => {
    return filteredRows.map((row, rowIdx) => {
      const displayIndex = rowIndexForOverviewUrl(c.displayRows, row.url);
      const rowKey = normalizePageUrlKey(row.url);
      const itemId = `${rowKey || row.url}::${rowIdx}`;
      const isSelected = Boolean(rowKey && c.selectedUrlKeys?.has(rowKey));
      const isActive = Boolean(rowKey && rowKey === activeUrlKey);
      const isBlogSlotLabel =
        /^Blog slot \d+$/i.test(row.title.trim()) ||
        row.title.trim().toLowerCase().startsWith("blog slot") ||
        row.title.trim() === "New blog slot";
      const isPromptPlaceholder =
        isBulkGeneratorDock && bulkGeneratorDock!.promptSelection && isBlogSlotLabel;
      const isPreIdeasPlaceholder =
        isBulkGeneratorDock && !bulkGeneratorDock!.promptSelection && isBlogSlotLabel;
      const isPromptSlotUrl = row.url.includes("__prompt-slot-");
      const isPlaceholderRow =
        isBlogSlotLabel ||
        isPromptSlotUrl ||
        Boolean(isPromptPlaceholder) ||
        Boolean(isPreIdeasPlaceholder);

      const slotMatch = row.title.match(/\d+/) || row.url.match(/__prompt-slot-(\d+)/);
      let slotNum = 1;
      if (slotMatch) {
        const parsed = parseInt(slotMatch[1] ?? slotMatch[0], 10);
        slotNum = row.url.includes("__prompt-slot-") && !row.title.match(/\d+/) ? parsed + 1 : parsed;
        if (slotNum === 0) slotNum = 1;
      } else if (displayIndex >= 0) {
        slotNum = displayIndex + 1;
      }

      const rawTitle = metaDisplayTitle(row, c.wpTitlesByUrl);
      const displayTitle =
        overviewTitlePrimarySegment(rawTitle) ||
        overviewRowUrlPathLabel(row.url) ||
        row.url;
      const pathLabel = isBulkGeneratorDock
        ? bulkStudioRowPathLabel(row)
        : overviewRowUrlPathLabel(row.url, { source: c.sitemapSource });
      const isRowStatusBusy =
        row.status !== "idle" &&
        row.status !== "error" &&
        row.status !== "scraping";
      const isOptimizingRow = isOverviewRowOptimizationActive(row.url, optimizingRowUrl);
      const isBusy = isOptimizingRow || (!optimizingRowUrl && isRowStatusBusy);
      const isTitleUrlOptimizing =
        Boolean(isBulkGeneratorDock && bulkGeneratorDock!.csvEnrichingTitlesUrls) &&
        !isPlaceholderRow;
      const showImportRawSwitch =
        isBulkGeneratorDock &&
        !isPlaceholderRow &&
        displayIndex >= 0 &&
        Boolean(bulkGeneratorDock!.rowHasImportSource?.[displayIndex]);
      const importRawChecked = Boolean(
        displayIndex >= 0 && bulkGeneratorDock?.rowImportRaw?.[displayIndex],
      );
      const isEditableGeneratorRow =
        !isPlaceholderRow &&
        !isTitleUrlOptimizing &&
        isBulkGeneratorDock &&
        Boolean(bulkGeneratorDock?.onDisplayRowChange) &&
        displayIndex >= 0;

      if (isPlaceholderRow) {
        return {
          kind: "placeholder",
          id: itemId,
          slotNum,
          loading: Boolean(bulkGeneratorDock?.ideasLoading),
          canGenerate: Boolean(bulkGeneratorDock?.canGenerateIdeas),
          onGenerate: bulkGeneratorDock?.onGenerateIdeas,
        };
      }

      const rawSwitch = showImportRawSwitch ? (
        <div
          className={cn(
            "flex w-14 shrink-0 items-center justify-end",
            isEditableGeneratorRow ? "pr-1" : "items-start pt-1",
          )}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
        >
          <SwitchField
            label="Raw"
            title="On: format and upload as-is. Off: Pulse rewrites and expands from this source."
            checked={importRawChecked}
            disabled={bulkWorkspaceBusy}
            onCheckedChange={(checked) => {
              if (displayIndex < 0) return;
              bulkGeneratorDock!.onDisplayRowChange?.(displayIndex, {
                import_raw: checked,
              });
            }}
          />
        </div>
      ) : null;

      if (isEditableGeneratorRow) {
        return {
          kind: "editable",
          id: itemId,
          selected: isActive,
          busy: isBusy,
          checked: displayIndex >= 0 && bulkGeneratorDock!.selectedBlogIndices.has(displayIndex),
          checkboxDisabled: displayIndex < 0 || bulkWorkspaceBusy,
          onToggleChecked: () => {
            if (displayIndex >= 0) toggleGeneratorRowSelected(displayIndex);
          },
          checkboxAriaLabel: `Select ${displayTitle}`,
          titleValue: row.title?.trim() || row.aiTitle?.trim() || "",
          titleAriaLabel: `Title for ${displayTitle}`,
          onTitleChange: (value) => {
            bulkGeneratorDock!.onDisplayRowChange?.(displayIndex, { title: value });
          },
          titleDisabled: bulkWorkspaceBusy || isBusy,
          secondaryMode: "url",
          secondaryValue: dockSlugFromPathLabel(pathLabel),
          secondaryAriaLabel: `URL for ${displayTitle}`,
          onSecondaryChange: (value) => {
            const slug = dockSlugFromPathLabel(value);
            bulkGeneratorDock!.onDisplayRowChange?.(displayIndex, {
              target_slug: slug || undefined,
            });
          },
          secondaryDisabled: bulkWorkspaceBusy || isBusy,
          trailing: rawSwitch,
          onOpen: () => onSelectUrl(row.url),
          openAriaLabel: `Open ${displayTitle}`,
        };
      }

      return {
        kind: "standard",
        id: itemId,
        selected: isActive,
        busy: isBusy,
        checked: isBulkGeneratorDock
          ? displayIndex >= 0 && bulkGeneratorDock!.selectedBlogIndices.has(displayIndex)
          : isSelected,
        checkboxDisabled: isBulkGeneratorDock
          ? displayIndex < 0 || bulkWorkspaceBusy
          : !row.url,
        onToggleChecked: () => {
          if (isBulkGeneratorDock) {
            if (displayIndex >= 0) toggleGeneratorRowSelected(displayIndex);
            return;
          }
          if (row.url) c.toggleSelectedUrlKey(row.url, false, pageKeys);
        },
        onCheckboxClick: (e) => {
          if (!isBulkGeneratorDock && e.shiftKey && row.url) {
            e.preventDefault();
            c.toggleSelectedUrlKey(row.url, true, pageKeys);
          }
        },
        checkboxAriaLabel: `Select ${displayTitle}`,
        onSelect: (e) => {
          if (e.shiftKey) {
            e.preventDefault();
            c.toggleSelectedUrlKey(row.url, true, pageKeys);
            return;
          }
          onSelectUrl(row.url);
        },
        trailing: showImportRawSwitch && !isEditableGeneratorRow ? rawSwitch : null,
        children: isTitleUrlOptimizing ? (
          <BulkStudioTitleUrlOptimizingBlock />
        ) : (
          <div className="flex min-w-0 flex-1 flex-col items-start gap-1 text-left [animation:creatorIdeaIn_0.45s_ease]">
            <div className="flex w-full items-center justify-between gap-2">
              <span
                className={cn(
                  "text-base font-medium leading-snug",
                  isBusy
                    ? CONTENT_OPTIMIZER_ACTIVE_ROW_TEXT_CLASS
                    : isPreIdeasPlaceholder
                      ? "text-muted-foreground"
                      : isActive
                        ? "text-primary"
                        : "text-white group-hover:text-primary/90",
                )}
              >
                {displayTitle}
              </span>
            </div>
            <span
              className={cn(
                "w-full break-words text-base",
                isBusy
                  ? CONTENT_OPTIMIZER_ACTIVE_ROW_TEXT_CLASS
                  : "text-muted-foreground",
              )}
            >
              {pathLabel}
            </span>
            {!isBulkGeneratorDock ? (
              <span
                className={cn(
                  "min-h-5 w-full tabular-nums text-base",
                  isBusy
                    ? CONTENT_OPTIMIZER_ACTIVE_ROW_TEXT_CLASS
                    : "text-muted-foreground",
                )}
              >
                {formatOverviewRevisionDateLabel(row)}
              </span>
            ) : null}
          </div>
        ),
      };
    });
  }, [
    filteredRows,
    c,
    activeUrlKey,
    isBulkGeneratorDock,
    bulkGeneratorDock,
    optimizingRowUrl,
    bulkWorkspaceBusy,
    pageKeys,
    onSelectUrl,
  ]);

  return (
    <StudioLeftDock
      ariaLabel={isBulkGeneratorDock ? "Generator rows" : "Sitemap article navigator"}
      listAriaLabel={isBulkGeneratorDock ? "Generator rows" : "Sitemap articles"}
      loading={
        filteredRows.length === 0 &&
        (c.overviewSitemapLoadBusy || revisionsFilterPending)
      }
      items={items}
      setRowRef={(id, el) => {
        const key = id.split("::")[0] ?? id;
        if (!key) return;
        if (el) rowRefs.current.set(key, el);
        else rowRefs.current.delete(key);
      }}
      row1={
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <div className="relative flex min-w-0 flex-1 items-center">
            <SelectField
              placeholder="Sitemap source"
              tone="data"
              value={sitemapSelectValue}
              onValueChange={(v) => c.setSitemapSource(v as OverviewSitemapSource)}
              options={sourceOptions.map((opt) => ({ value: opt.id, label: opt.label }))}
              width="full"
            />
            <ChevronDown className="pointer-events-none absolute right-2 h-4 w-4 text-zinc-400" aria-hidden />
          </div>
          {!isBulkGeneratorDock ? (
            <Button
              variant="tool"
              size="icon"
              icon={RefreshCw}
              aria-label="Refresh post list"
              disabled={
                c.overviewSitemapLoadBusy ||
                !c.site?.username?.trim() ||
                !c.site?.appPassword?.trim()
              }
              onClick={() => void c.handleRefreshSitemap()}
            />
          ) : null}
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
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              isBulkGeneratorDock
                ? `Search ${c.displayRows.length} items…`
                : `Search ${c.displayRows.length} articles…`
            }
            aria-label={isBulkGeneratorDock ? "Search generator rows" : "Search sitemap articles"}
          />
        </div>
      }
      row3={
        clusters.length > 0 ? (
          <>
            {clusters.map((cluster) => (
              <OverviewBulkClusterFlyout
                key={cluster.id}
                cluster={cluster}
                workspaceBusy={cluster.id === "wordpress" ? false : bulkWorkspaceBusy}
              />
            ))}
          </>
        ) : null
      }
      row4={
        <>
          <div className="flex min-w-0 items-center gap-2">
            {isBulkGeneratorDock ? (
              <>
                <Checkbox
                  checked={generatorAllSelected ? true : generatorSomeSelected ? "indeterminate" : false}
                  onCheckedChange={toggleGeneratorSelectAll}
                  disabled={generatorSelectableIndices.length === 0 || bulkWorkspaceBusy}
                  aria-label={generatorAllSelected ? "Deselect all rows" : "Select all rows"}
                  className={DASHBOARD_LIST_CHECKBOX_CLASS}
                />
                <span className={STUDIO_DOCK_ROW4_COUNT_CLASS}>
                  {bulkGeneratorDock!.selectedBlogIndices.size > 0 ? (
                    <span className="text-zinc-100">
                      {bulkGeneratorDock!.selectedBlogIndices.size} selected
                    </span>
                  ) : (
                    <span>{filteredRows.length} items</span>
                  )}
                </span>
              </>
            ) : (
              <>
                <Checkbox
                  checked={allSelected ? true : someSelected ? "indeterminate" : false}
                  onCheckedChange={() => c.toggleSelectPageRows(filteredRows)}
                  disabled={pageKeys.length === 0}
                  aria-label={allSelected ? "Deselect all visible articles" : "Select all visible articles"}
                  className={DASHBOARD_LIST_CHECKBOX_CLASS}
                />
                <span className={STUDIO_DOCK_ROW4_COUNT_CLASS}>
                  {c.selectedCount > 0 ? (
                    <span className="text-zinc-100">{c.selectedCount} selected</span>
                  ) : (c.overviewSitemapLoadBusy || revisionsFilterPending) &&
                    filteredRows.length === 0 ? (
                    <span>Loading…</span>
                  ) : (
                    <span>{filteredRows.length} items</span>
                  )}
                </span>
              </>
            )}
          </div>

          {!isBulkGeneratorDock ? (
            <SelectField
              placeholder="Revisions"
              value={revisionsFilter}
              onValueChange={(v) => setRevisionsFilter(v as OverviewRevisionsFilter)}
              options={OVERVIEW_REVISIONS_FILTER_OPTIONS}
              width="auto"
              triggerStyle={{ minWidth: "8.25rem" }}
            />
          ) : hasPlaceholderSlots && bulkGeneratorDock?.onGenerateIdeas ? (
            <button
              type="button"
              disabled={!bulkGeneratorDock.canGenerateIdeas || Boolean(bulkGeneratorDock.ideasLoading)}
              onClick={() => bulkGeneratorDock.onGenerateIdeas?.()}
              className={STUDIO_DOCK_ROW4_BTN_CLASS}
            >
              <Sparkles className="h-3.5 w-3.5 text-zinc-400" aria-hidden />
              <span>
                {bulkGeneratorDock.ideasLoading ? "Generating…" : "Gen all"}
              </span>
            </button>
          ) : null}
        </>
      }
      banner={
        isBulkGeneratorDock && bulkGeneratorSapPathConfigError(c.site, c.sitemapSource) ? (
          <p className="border-b border-white/10 bg-black px-2.5 py-1 text-xs text-destructive" role="status">
            {bulkGeneratorSapPathConfigError(c.site, c.sitemapSource)}
          </p>
        ) : null
      }
    />
  );
}
