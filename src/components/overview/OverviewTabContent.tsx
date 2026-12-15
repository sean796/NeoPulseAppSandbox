import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  isOverviewBulkWorkerActive,
  resolveOverviewOptimizingRowUrl,
} from "@/components/overview/overview-tab/overview-bulk-run-helpers";
import { OverviewStudioRevisionsPage } from "@/components/overview/studio/OverviewStudioRevisionsPage";
import { OverviewStudioTabShell } from "@/components/overview/studio/OverviewStudioTabShell";
import { OverviewVisualDocCanvas } from "@/components/overview/studio/OverviewVisualDocCanvas";
import type { OverviewTabContentProps } from "@/components/overview/overview-tab/overview-tab-content-types";
import { useOverviewTabController } from "@/hooks/overview/use-overview-tab-controller";
import { useOverviewTabShellDerived } from "@/hooks/overview/use-overview-tab-shell-derived";
import { usePulseAssistOverviewBridge } from "@/hooks/use-pulse-assist-overview-bridge";
import { consumeOverviewOptimizedUpload } from "@/lib/overview/overview-content-opt-html-store";
import { setStudioDocRevisionsViewBridge } from "@/lib/overview/studio-doc-revisions-view-bridge";
import { normalizePageUrlKey } from "@/lib/sitemap-optimizer/normalize-page-url";
export type StudioCenterView = "document" | "revisions";

export function OverviewTabContent(props: OverviewTabContentProps) {
  const ctrl = useOverviewTabController(props);
  const derived = useOverviewTabShellDerived(ctrl);
  const [inFlightAutoSeoUrl, setInFlightAutoSeoUrl] = useState<string | null>(null);
  const [studioCenterView, setStudioCenterView] = useState<StudioCenterView>("document");

  const batchRunning = useMemo(
    () =>
      ctrl.site
        ? isOverviewBulkWorkerActive(
            ctrl.opt.isOptimizingContent,
            derived.bulkBatchKey,
            ctrl.site.id,
            derived.batchBulkState,
          )
        : false,
    [
      ctrl.site,
      ctrl.opt.isOptimizingContent,
      derived.bulkBatchKey,
      derived.batchBulkState,
    ],
  );

  const optimizingRowUrl = useMemo(
    () =>
      resolveOverviewOptimizingRowUrl({
        batchBulkState: derived.batchBulkState,
        batchRunning,
        siteId: ctrl.site?.id,
        isOptimizingContent: ctrl.opt.isOptimizingContent,
        pendingOptimization: ctrl.opt.pendingOptimization,
        optimizationProgress: ctrl.opt.optimizationProgress,
        inFlightAutoSeoUrl,
      }),
    [
      derived.batchBulkState,
      batchRunning,
      ctrl.site?.id,
      ctrl.opt.isOptimizingContent,
      ctrl.opt.pendingOptimization,
      ctrl.opt.optimizationProgress,
      inFlightAutoSeoUrl,
    ],
  );

  // Apply newly generated AISEO Content HTML to rows as each post in a batch completes
  useEffect(() => {
    const statuses = derived.batchBulkState?.urlStatuses;
    if (!statuses) return;
    for (const [url, status] of Object.entries(statuses)) {
      if (status !== "completed") continue;
      const payload = consumeOverviewOptimizedUpload(url);
      if (!payload?.html?.trim()) continue;
      const urlKey = normalizePageUrlKey(url);
      const rowIdx = ctrl.rowsRef.current.findIndex(
        (r) => normalizePageUrlKey(r.url) === urlKey,
      );
      if (rowIdx >= 0) {
        ctrl.updateRow(rowIdx, {
          postContent: payload.html,
          postContentOptimized: payload.html,
          ...(payload.link?.trim() ? { url: payload.link.trim() } : {}),
        });
      }
    }
  }, [derived.batchBulkState?.urlStatuses, ctrl]);

  const ctrlSitemapSource = ctrl.sitemapSource;
  const ctrlExpandedPageUrl = ctrl.expandedPageUrl;
  const ctrlDisplayRows = ctrl.displayRows;
  const ctrlSetExpandedPageUrl = ctrl.setExpandedPageUrl;
  const prevSitemapSourceRef = useRef(ctrlSitemapSource);
  // Auto-select the first available article when none is selected so the Visual Doc Studio is immediately active
  useEffect(() => {
    const sitemapSourceChanged = prevSitemapSourceRef.current !== ctrlSitemapSource;
    prevSitemapSourceRef.current = ctrlSitemapSource;

    if (sitemapSourceChanged) {
      const firstUrl = ctrlDisplayRows[0]?.url;
      if (firstUrl) {
        ctrlSetExpandedPageUrl(firstUrl);
        return;
      }
      ctrlSetExpandedPageUrl(null);
      return;
    }

    if (ctrlExpandedPageUrl) {
      const activeKey = normalizePageUrlKey(ctrlExpandedPageUrl);
      const exists = ctrlDisplayRows.some(
        (r) => normalizePageUrlKey(r.url) === activeKey,
      );
      if (exists) return;
    }
    const firstUrl = ctrlDisplayRows[0]?.url;
    if (firstUrl) {
      ctrlSetExpandedPageUrl(firstUrl);
    }
  }, [
    ctrlSitemapSource,
    ctrlExpandedPageUrl,
    ctrlDisplayRows,
    ctrlSetExpandedPageUrl,
  ]);

  const activeRowIndex = useMemo(() => {
    if (!ctrl.expandedPageUrl) return -1;
    const activeKey = normalizePageUrlKey(ctrl.expandedPageUrl);
    return ctrl.rows.findIndex((r) => normalizePageUrlKey(r.url) === activeKey);
  }, [ctrl.expandedPageUrl, ctrl.rows]);

  const activeRow = activeRowIndex >= 0 ? ctrl.rows[activeRowIndex] ?? null : null;

  const expandedPageTitle = useMemo(() => {
    if (!activeRow) return null;
    return activeRow.title || ctrl.wpTitlesByUrl[activeRow.url] || null;
  }, [activeRow, ctrl.wpTitlesByUrl]);

  usePulseAssistOverviewBridge({
    sitemapSource: ctrl.sitemapSource,
    expandedPageUrl: activeRow?.url ?? ctrl.expandedPageUrl,
    expandedPageTitle,
    postId: activeRow?.postId ?? 0,
  });

  useEffect(() => {
    setStudioDocRevisionsViewBridge({
      openRevisions: () => setStudioCenterView("revisions"),
    });
    return () => setStudioDocRevisionsViewBridge(null);
  }, []);

  useEffect(() => {
    setStudioCenterView("document");
  }, [activeRow?.url]);

  const splashVisible =
    props.studioRowSource !== "bulk-generator" &&
    Boolean(ctrl.site?.id) &&
    ctrl.overviewSitemapLoadBusy;

  const selectDocUrl = (url: string) => {
    if (normalizePageUrlKey(ctrl.expandedPageUrl ?? "") === normalizePageUrlKey(url)) {
      return;
    }
    ctrl.setExpandedPageUrl(url);
  };

  return (
    <OverviewStudioTabShell
      dock={{
        ctrl,
        activeUrl: activeRow?.url ?? ctrl.expandedPageUrl,
        optimizingRowUrl,
        batchBulkState: derived.batchBulkState,
        batchRunning,
        onSelectUrl: selectDocUrl,
        bulkWorkspaceBusy: derived.bulkWorkspaceBusy,
        optimizerSection: props.optimizerSection,
        onOptimizerSectionChange: props.onOptimizerSectionChange,
      }}
      main={
        studioCenterView === "revisions" && activeRow ? (
          <OverviewStudioRevisionsPage
            row={activeRow}
            wpTitlesByUrl={ctrl.wpTitlesByUrl}
            siteId={ctrl.site?.id ?? null}
            onBackToEditor={() => setStudioCenterView("document")}
          />
        ) : (
          <OverviewVisualDocCanvas
            ctrl={ctrl}
            row={activeRow}
            rowIndex={activeRowIndex}
            bulkWorkspaceBusy={derived.bulkWorkspaceBusy}
            bulkMicroSnapshot={derived.bulkMicroSnapshot}
            batchBulkState={derived.batchBulkState}
            optimizingRowUrl={optimizingRowUrl}
            onInFlightAutoSeoUrlChange={setInFlightAutoSeoUrl}
            onOpenRevisions={() => setStudioCenterView("revisions")}
            listSplashVisible={splashVisible}
            listSplashStatusText="Refreshing post list"
            listSplashStatusVisual="writing"
          />
        )
      }
    />
  );
}
