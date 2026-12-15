import { useEffect, useMemo, useRef } from "react";
import { FileDown, FileText, Play, RefreshCw, Search, Sparkles, Upload } from "lucide-react";
import { useAgentRunsContext } from "@/contexts/use-agent-runs-context";
import { OverviewDocSectionBlocks } from "@/components/overview/studio/OverviewDocSectionBlock";
import { buildElementorPageHtml } from "@/lib/elementor-page-content/elementor-page-html";
import {
  ensureOpenAccordionFaqDetails,
  upgradeLegacyFloFaqTableHtml,
} from "@/lib/overview/overview-blog-faq-append";
import { overviewStudioRowFromWarmInventory } from "@/lib/overview/overview-studio-row-inventory-merge";
import { isOverviewRowOptimizationActive } from "@/components/overview/overview-tab/overview-bulk-run-helpers";
import { metaDisplayTitle, bulkStudioRowPathLabel, bulkStudioRowPublicUrl, overviewRowUrlPathLabel, overviewTitlePrimarySegment } from "@/lib/overview/overview-tab-display";
import { overviewStudioUrlBoxLabel } from "@/lib/overview/overview-studio-url-box-label";
import { setStudioDocMetaInspectorBridge } from "@/lib/overview/studio-doc-meta-bridge";
import { writeSidebarOpen, writeSidebarPanel } from "@/lib/pulse-assist/storage";
import { useOverviewSiteWarmDetails } from "@/hooks/overview/use-overview-site-warm-details";
import { ContentOptimizerSplashOverlay } from "@/components/overview/studio/ContentOptimizerSplashOverlay";
import { OptWandSplashOverlay } from "@/components/overview/studio/OptWandSplashOverlay";
import { OverviewStudioGeneratedFilesBand } from "@/components/overview/studio/OverviewStudioGeneratedFilesBand";
import { ManagerTopBarDisplayConsole } from "@/components/manager/ManagerTopBarDisplayConsole";
import {
  PROPERTY_CANDY_ICON_MEETING,
  PROPERTY_CANDY_ICON_REPORT,
  PROPERTY_CANDY_ICON_SETTINGS,
  PROPERTY_CANDY_ICON_SHARE,
  PROPERTY_CANDY_ICON_SKILLS,
} from "@/components/integrations/wordpress/property-candy-icon-btn";
import { OverviewStudioDetailsDrawerContent } from "@/components/overview/studio/OverviewStudioDetailsDrawerContent";
import { useOverviewStudioDrawerSteps } from "@/components/overview/studio/use-overview-studio-drawer-steps";
import { UniversalStudioHeader } from "@/components/overview/studio/UniversalStudioHeader";
import { useOverviewStudioAutoSeo, STUDIO_ACTION_STATES, type OverviewVisualDocCanvasProps } from "@/components/overview/studio/use-overview-studio-auto-seo";
import type { BulkSplashVisualKind } from "@/lib/bulk/bulk-splash-status-agent";
import "./opt-wp-paper.css";
import type { RowStatus } from "@/components/overview/overview-meta-row-types";
import { normalizePageUrlKey } from "@/lib/sitemap-optimizer/normalize-page-url";
import { resolveOverviewActiveOrSelectedScopeUrlKeys } from "@/lib/overview/overview-bulk-row-scope";
import type { BulkOptimizationState } from "@/hooks/content-optimization/use-optimization-state";
import {
  FACT_CHECKER_STEP_LABEL,
  NAP_AUDIT_STEP_LABEL,
} from "@/lib/content-generation/product-fact-checker";
import { cn } from "@/lib/utils";
import { ActionButton, Tooltip, TooltipContent, TooltipTrigger } from "@/ui";

function batchStatusForUrl(
  state: BulkOptimizationState | undefined,
  rowUrl: string | undefined,
): BulkOptimizationState["urlStatuses"][string] | undefined {
  if (!state?.urlStatuses || !rowUrl?.trim()) return undefined;
  const direct = state.urlStatuses[rowUrl];
  if (direct) return direct;
  const key = normalizePageUrlKey(rowUrl);
  for (const [url, status] of Object.entries(state.urlStatuses)) {
    if (normalizePageUrlKey(url) === key) return status;
  }
  return undefined;
}

function splashFromBatchStep(
  step: string | undefined,
  rowStatus: RowStatus | undefined,
  statusMessage?: string,
): { text: string; visual: BulkSplashVisualKind } {
  const message = statusMessage?.trim() ?? "";
  const s = step?.trim() ?? "";
  const stepKey = s.toLowerCase();
  const messageKey = message.toLowerCase();
  if (s === "Reviewing HTML" || messageKey === "reviewing html") {
    return { text: "Reviewing HTML", visual: "publish" };
  }
  if (
    s === "Uploading to WordPress" ||
    s === "Publishing to WordPress" ||
    rowStatus === "uploading"
  ) {
    return {
      text: "Uploading to WordPress",
      visual: "publish",
    };
  }
  const napLabel = NAP_AUDIT_STEP_LABEL.toLowerCase();
  if (stepKey === napLabel || messageKey === napLabel) {
    return { text: NAP_AUDIT_STEP_LABEL, visual: "napaudit" };
  }
  const factLabel = FACT_CHECKER_STEP_LABEL.toLowerCase();
  const isFactCheckerStep =
    stepKey === factLabel ||
    stepKey.startsWith(`${factLabel}:`) ||
    stepKey.startsWith(`${factLabel} `) ||
    messageKey === factLabel ||
    messageKey.startsWith(`${factLabel}:`) ||
    messageKey.startsWith(`${factLabel} `) ||
    stepKey === "fact checker" ||
    stepKey.startsWith("fact checker") ||
    messageKey === "fact checker" ||
    messageKey.startsWith("fact checker") ||
    stepKey === "reviewing content" ||
    messageKey === "reviewing content";
  if (isFactCheckerStep) {
    const reviewing =
      stepKey.includes("reviewing content") ||
      messageKey.includes("reviewing content");
    return {
      text: reviewing
        ? "Reviewing content"
        : s || message || FACT_CHECKER_STEP_LABEL,
      visual: "factchecker",
    };
  }
  if (
    s.toLowerCase() === "fact checking" ||
    message.toLowerCase() === "fact checking"
  ) {
    return { text: "Fact checking", visual: "factcheck" };
  }
  if (s === "Reading Data" || s === "SERP Research Brief") {
    return { text: s || "Reading Data", visual: "research" };
  }
  if (s === "Optimizing content" || rowStatus === "optimizing" || s) {
    return { text: s || "Optimizing content", visual: "writing" };
  }
  return { text: "Optimizing content", visual: "writing" };
}

export function OverviewVisualDocCanvas({
  ctrl: c,
  row,
  rowIndex,
  bulkWorkspaceBusy,
  bulkMicroSnapshot,
  batchBulkState,
  optimizingRowUrl,
  onInFlightAutoSeoUrlChange,
  onOpenRevisions,
  bulkGeneratorStudioActions,
  promptLogFile = null,
  bulkGeneratorDetailsPanel,
  customDrawerContent,
  bulkGeneratedFilesPanelId = "bulk-generator-generated-files-panel",
  bulkGeneratorBand2Toolbar,
  studioBody,
  studioEditorMode,
  onStudioEditorModeChange,
  bulkTitleUrlOptimizing = false,
  bulkSplashStatusText,
  bulkSplashStatusVisual,
  composeSplashVisible = false,
  composeSplashStatusText,
  composeSplashStatusVisual,
  listSplashVisible = false,
  listSplashStatusText,
  listSplashStatusVisual,
}: OverviewVisualDocCanvasProps) {
  const isBulkGeneratorStudio = Boolean(bulkGeneratorStudioActions || studioEditorMode);
  const siteWarm = useOverviewSiteWarmDetails(c.site ?? undefined);
  const hasRow = Boolean(row && rowIndex >= 0);
  const { setSidebarOpen, setSidebarPanel } = useAgentRunsContext();
  const studioRow = useMemo(() => {
    if (!row || !c.site) return row ?? null;
    return overviewStudioRowFromWarmInventory(row, c.site, c.sitemapSource);
  }, [row, c.site, c.sitemapSource]);

  const isElementorRow = Boolean(
    !isBulkGeneratorStudio &&
      studioRow &&
      (c.sitemapSource === "pages" ||
        studioRow.contentFormat === "elementor" ||
        Boolean(studioRow.elementorDataJson?.trim())),
  );

  // One path: studio body is the row's post HTML. Pages may render Elementor JSON.
  const bodyHtml = useMemo(() => {
    if (!studioRow) return "";
    const liveHtml = studioRow.postContentOptimized?.trim() || studioRow.postContent?.trim() || "";
    if (isElementorRow && studioRow.elementorDataJson?.trim() && !liveHtml) {
      return buildElementorPageHtml(studioRow.elementorDataJson);
    }
    return liveHtml ? ensureOpenAccordionFaqDetails(upgradeLegacyFloFaqTableHtml(liveHtml)) : "";
  }, [studioRow, isElementorRow]);

  const siteId = c.site?.id ?? "";
  const batchKey = siteId ? `${siteId}-batch` : "";
  const activeBatchState =
    batchBulkState ?? (batchKey ? c.opt.bulkOptimizationState[batchKey] : undefined);
  const singleProgress = siteId ? c.opt.optimizationProgress[siteId] : undefined;
  const batchProgress = batchKey ? c.opt.optimizationProgress[batchKey] : undefined;
  const isViewedRowOptimizing = Boolean(
    row && isOverviewRowOptimizationActive(row.url, optimizingRowUrl),
  );
  const busy = isViewedRowOptimizing;

  const { site, handleScrapeRow } = c;
  const syncedUrlRef = useRef("");
  // Open a row with no saved body → one Sync. List stays cached until Refresh.
  useEffect(() => {
    if (isBulkGeneratorStudio) return;
    if (!site || !row?.url?.trim() || rowIndex < 0) return;
    if (row.status === "scraping") return;
    if ((row.postContentOptimized || row.postContent || "").trim()) return;
    const urlKey = normalizePageUrlKey(row.url);
    if (!urlKey || syncedUrlRef.current === urlKey) return;
    syncedUrlRef.current = urlKey;
    void handleScrapeRow(rowIndex);
  }, [isBulkGeneratorStudio, site, row?.url, row?.status, row?.postContent, row?.postContentOptimized, rowIndex, handleScrapeRow]);

  const { handleAutoSeo, fullAutoRunning, passageStatus, setPassageStatus } =
    useOverviewStudioAutoSeo({
      c,
      row,
      bodyHtml,
      onInFlightAutoSeoUrlChange,
      isViewedRowOptimizing,
    });

  const { drawerStepRows, effectiveSnapshot, activeOptimizingSectionTitle } =
    useOverviewStudioDrawerSteps({
      c,
      row,
      isBulkGeneratorStudio,
      activeBatchState,
      busy,
      isViewedRowOptimizing,
      bulkMicroSnapshot,
      passageStatus,
      fullAutoRunning,
      studioRow,
      isElementorRow,
      bodyHtml,
      siteId,
    });


  const rowPipelineActive = Boolean(
    row?.status &&
      row.status !== "idle" &&
      row.status !== "error" &&
      row.status !== "scraping",
  );
  const batchWorkerOn = Boolean(siteId && c.opt.isOptimizingContent[batchKey]);
  const viewedBatchStatus = batchStatusForUrl(activeBatchState, row?.url);
  const rowNotFinished =
    viewedBatchStatus !== "completed" &&
    viewedBatchStatus !== "error" &&
    viewedBatchStatus !== "skipped";
  const rowInThisBatch = Boolean(
    row?.url &&
      activeBatchState?.urls?.some(
        (url) => normalizePageUrlKey(url) === normalizePageUrlKey(row.url),
      ),
  );
  const isActiveBatchUrl = Boolean(
    row?.url &&
      activeBatchState?.currentUrl &&
      normalizePageUrlKey(row.url) === normalizePageUrlKey(activeBatchState.currentUrl),
  );
  const autoSeoSplash = Boolean(
    !isBulkGeneratorStudio &&
      hasRow &&
      batchWorkerOn &&
      rowInThisBatch &&
      rowNotFinished,
  );
  const bandBusy = isBulkGeneratorStudio
    ? bulkWorkspaceBusy || busy || bulkTitleUrlOptimizing
    : busy && rowNotFinished;

  const rawTitleForSplash = hasRow && row ? metaDisplayTitle(row, c.wpTitlesByUrl) : "";

  const bulkContentSplashVisible =
    hasRow &&
    row?.status !== "error" &&
    (isBulkGeneratorStudio
      ? !studioBody && (bulkWorkspaceBusy || busy || rowPipelineActive)
      : autoSeoSplash);

  const optimizerSplash = isActiveBatchUrl
    ? splashFromBatchStep(
        activeBatchState?.currentStep,
        row?.status,
        activeBatchState?.currentStepProgress?.message
          ?? singleProgress?.message
          ?? batchProgress?.message,
      )
    : { text: "Queued", visual: "writing" as BulkSplashVisualKind };
  const effectiveSplashStatusText = isBulkGeneratorStudio
    ? bulkSplashStatusText
    : optimizerSplash.text;
  const effectiveSplashStatusVisual = isBulkGeneratorStudio
    ? bulkSplashStatusVisual
    : optimizerSplash.visual;

  const bodySplashVisible =
    listSplashVisible ||
    (studioBody ? composeSplashVisible : bulkContentSplashVisible);
  const bodySplashStatusText = listSplashVisible
    ? listSplashStatusText
    : studioBody
      ? composeSplashStatusText
      : effectiveSplashStatusText;
  const bodySplashStatusVisual = listSplashVisible
    ? listSplashStatusVisual
    : studioBody
      ? composeSplashStatusVisual
      : effectiveSplashStatusVisual;
  const uploadSplashVisible =
    !isBulkGeneratorStudio && hasRow && row?.status === "uploading";
  const wandSplashVisible = Boolean(passageStatus) || uploadSplashVisible;
  const wandSplashStatusText = passageStatus?.label?.trim()
    ? passageStatus.label.trim()
    : uploadSplashVisible
      ? "Uploading to WordPress"
      : "Running wand action";
  const wandSplashVisual = passageStatus?.visual ?? (uploadSplashVisible ? "publish" : undefined);
  const hideBodyUnderSplash =
    listSplashVisible ||
    (!studioBody && bulkContentSplashVisible) ||
    wandSplashVisible;

  // Sync the active row's SERP & Meta inspector into the existing right-hand Pulse Engine sidebar
  useEffect(() => {
    if (!row || rowIndex < 0) {
      setStudioDocMetaInspectorBridge(null);
      return;
    }
    setStudioDocMetaInspectorBridge({
      row,
      rowIndex,
      busy,
      onUpdateRow: c.updateRow,
      onAiKeyword: c.handleAiKeywordRow,
      onAiUrl: c.handleAiUrlRow,
      onAiTitle: c.handleAiTitleRow,
      onAiMeta: c.handleAiMetaRow,
      onAiAllMeta: c.handleAiAllMetaRow,
      onResearchRow: c.handleDataForSeoResearch,
      onSetDateToday: c.handleSetDateToday,
      onCommitDateModifier: c.commitRowDateModifier,
    });
  }, [
    row,
    rowIndex,
    busy,
    c.updateRow,
    c.handleAiKeywordRow,
    c.handleAiUrlRow,
    c.handleAiTitleRow,
    c.handleAiMetaRow,
    c.handleAiAllMetaRow,
    c.handleDataForSeoResearch,
    c.handleSetDateToday,
    c.commitRowDateModifier,
  ]);

  useEffect(() => {
    return () => {
      setStudioDocMetaInspectorBridge(null);
    };
  }, []);

  const openMastraSidebar = () => {
    setSidebarPanel("assist");
    writeSidebarPanel("assist");
    setSidebarOpen(true);
    writeSidebarOpen(true);
  };

  const rawTitle = hasRow && row ? metaDisplayTitle(row, c.wpTitlesByUrl) : "";
  const displayTitle =
    hasRow && row
      ? overviewTitlePrimarySegment(rawTitle) ||
        (isBulkGeneratorStudio ? bulkStudioRowPathLabel(row) : overviewRowUrlPathLabel(row.url)) ||
        row.url
      : isBulkGeneratorStudio
        ? "Blog batch studio"
        : "Visual document studio";

  const drawerBody = (
    <OverviewStudioDetailsDrawerContent
      customDrawerContent={customDrawerContent}
      bulkGeneratorDetailsPanel={bulkGeneratorDetailsPanel}
      hasSite={Boolean(c.site)}
      site={c.site}
      siteWarm={siteWarm}
      drawerStepRows={drawerStepRows}
    />
  );

  // Nothing checked → open document only (1), not the whole sitemap grid.
  const autoSeoCount =
    c.selectedCount > 0 ? c.selectedCount : hasRow && row?.url ? 1 : 0;
  const autoSeoLabel = `Auto SEO (${autoSeoCount})`;
  const autoResearchLabel = `Auto Research (${autoSeoCount})`;
  const publishLabel = "Publish";
  const syncLabel = "Refresh sitemap and post";
  const syncBusy =
    busy ||
    c.overviewSitemapLoadBusy ||
    !c.site?.siteUrl?.trim() ||
    !hasRow;

  const studioTitleActions = (
    <>
      {!isBulkGeneratorStudio ? (
        <>
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                className={cn(
                  PROPERTY_CANDY_ICON_SHARE,
                  syncBusy && "opacity-50",
                )}
                disabled={syncBusy}
                onClick={() => {
                  void (async () => {
                    await c.handleRefreshSitemap();
                    await c.handleScrapeRow(rowIndex);
                  })();
                }}
                aria-label={syncLabel}
              >
                <RefreshCw className="h-4 w-4 shrink-0" aria-hidden />
              </button>
            </TooltipTrigger>
            <TooltipContent>{syncLabel}</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                className={cn(
                  PROPERTY_CANDY_ICON_SETTINGS,
                  (busy || autoSeoCount === 0) && "opacity-50",
                )}
                disabled={busy || autoSeoCount === 0}
                onClick={() => {
                  const scopeUrlKeys = resolveOverviewActiveOrSelectedScopeUrlKeys(
                    c.selectedUrlKeys,
                    c.displayRows,
                    row?.url,
                  );
                  void c.handleResearchAll({ scopeUrlKeys });
                }}
                aria-label={autoResearchLabel}
              >
                <Search className="h-4 w-4 shrink-0" aria-hidden />
              </button>
            </TooltipTrigger>
            <TooltipContent>{autoResearchLabel}</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                className={cn(
                  PROPERTY_CANDY_ICON_SKILLS,
                  (busy || autoSeoCount === 0) && "opacity-50",
                )}
                disabled={busy || autoSeoCount === 0}
                onClick={handleAutoSeo}
                aria-label={autoSeoLabel}
              >
                <Sparkles className="h-4 w-4 shrink-0" aria-hidden />
              </button>
            </TooltipTrigger>
            <TooltipContent>{autoSeoLabel}</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                className={cn(
                  PROPERTY_CANDY_ICON_MEETING,
                  (busy || !hasRow || !row || row?.status === "uploading") && "opacity-50",
                )}
                disabled={busy || !hasRow || !row || row?.status === "uploading"}
                onClick={() => {
                  if (!row) return;
                  void c.handleUpdateWordPressForRow(row, { rowIndex });
                }}
                aria-label={publishLabel}
              >
                <Upload className="h-4 w-4 shrink-0" aria-hidden />
              </button>
            </TooltipTrigger>
            <TooltipContent>{publishLabel}</TooltipContent>
          </Tooltip>
        </>
      ) : null}

      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            className={cn(PROPERTY_CANDY_ICON_REPORT, !promptLogFile && "opacity-50")}
            disabled={!promptLogFile}
            onClick={() => {
              if (!promptLogFile) return;
              const blob = new Blob([promptLogFile.content], {
                type: promptLogFile.mimeType || "text/plain;charset=utf-8",
              });
              const url = URL.createObjectURL(blob);
              const a = document.createElement("a");
              a.href = url;
              a.download = promptLogFile.name;
              document.body.appendChild(a);
              a.click();
              document.body.removeChild(a);
              URL.revokeObjectURL(url);
            }}
            aria-label="Download prompt log"
          >
            <FileDown className="h-4 w-4 shrink-0" aria-hidden />
          </button>
        </TooltipTrigger>
        <TooltipContent>
          {promptLogFile
            ? "Download prompt log (every model call for this row)"
            : "Prompt log available after generation"}
        </TooltipContent>
      </Tooltip>
    </>
  );

  // Creator idea path: no green Ideas / Approve / Publish. Graphic + auto-run instead.
  const studioActionButtons =
    bulkGeneratorStudioActions &&
    bulkGeneratorStudioActions.stage !== "ideas" &&
    bulkGeneratorStudioActions.stage !== "approve" &&
    bulkGeneratorStudioActions.stage !== "publish"
      ? (() => {
          const a = bulkGeneratorStudioActions;
          const running = a.running;
          const label = running ? "Generating" : "Generate";

          return (
            <ActionButton
              states={STUDIO_ACTION_STATES}
              state={label}
              icon={Play}
              disabled={busy || !a.canRun || running}
              onClick={() => {
                a.onRun();
              }}
            />
          );
        })()
      : null;

  return (
    <div className="flex h-full min-h-0 min-w-0 w-full flex-1 flex-col overflow-hidden bg-ui-field font-sans text-base text-white">
      {/* Universal Stacked Studio Header: Row 1 (Studio Mode + External URL Link Out + Drawer Toggle), Row 2 (Filters + Actions), Details Drawer */}
      <UniversalStudioHeader
        studioEditorMode={studioEditorMode}
        onStudioEditorModeChange={onStudioEditorModeChange}
        bulkWorkspaceBusy={bulkWorkspaceBusy}
        band1Start={<ManagerTopBarDisplayConsole variant="studio" />}
        activeUrl={row?.url ?? null}
        publicUrl={(() => {
          if (!row) return c.site?.siteUrl ?? null;
          const path = overviewStudioUrlBoxLabel({
            pathLabel: bulkStudioRowPathLabel(row) || overviewRowUrlPathLabel(row.url) || row.url,
            sitemapSource: c.sitemapSource,
          });
          const base = c.site?.siteUrl?.trim();
          if (base && path.startsWith("/")) {
            try {
              const withProto = /^https?:\/\//i.test(base) ? base : `https://${base}`;
              return `${new URL(withProto).origin.replace(/\/$/, "")}${path}`;
            } catch {
              /* fall through */
            }
          }
          return bulkStudioRowPublicUrl(row, c.site?.siteUrl);
        })()}
        titleUrlOptimizing={bulkTitleUrlOptimizing}
        urlDisplayLabel={
          bulkTitleUrlOptimizing
            ? null
            : overviewStudioUrlBoxLabel({
                pathLabel: row
                  ? bulkStudioRowPathLabel(row) || overviewRowUrlPathLabel(row.url) || row.url
                  : "/",
                sitemapSource: c.sitemapSource,
              })
        }
        siteUrl={c.site?.siteUrl ?? null}
        titleActions={studioTitleActions}
        filters={isBulkGeneratorStudio ? bulkGeneratorBand2Toolbar : undefined}
        actions={studioActionButtons || undefined}
        busy={bandBusy}
        drawerContent={drawerBody}
        detailsPanelId={
          isBulkGeneratorStudio ? bulkGeneratedFilesPanelId : "opt-generated-files-panel"
        }
      />

      <div className="relative min-h-0 flex-1 overflow-hidden">
        <ContentOptimizerSplashOverlay
          visible={bodySplashVisible && !wandSplashVisible}
          statusText={bodySplashStatusText}
          statusVisual={bodySplashStatusVisual}
        />
        <OptWandSplashOverlay
          visible={wandSplashVisible}
          statusText={wandSplashStatusText}
          visual={wandSplashVisual}
          ariaLabel={wandSplashStatusText}
        />
        <div
          className={cn(
            "flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden",
            hideBodyUnderSplash && "invisible pointer-events-none",
          )}
        >
          {studioBody ? (
            studioBody
          ) : !hasRow || !row ? (
            <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 overflow-hidden bg-black p-8 text-center text-base text-muted-foreground">
              <FileText className="h-8 w-8 shrink-0 text-primary" aria-hidden />
              <p className="max-w-md text-white">
                {isBulkGeneratorStudio
                  ? "Select a row from the left list to open it in the studio editor."
                  : "Select an article from the left list to open it in the studio editor."}
              </p>
            </div>
          ) : (
            <div className="opt-wp-chrome min-h-0 flex-1 overflow-y-auto overscroll-y-contain bg-ui-field px-3 pt-2 pb-6">
              <div className="opt-wp-paper mx-auto flex w-full min-w-0 max-w-[52rem] flex-col px-8 py-6 shadow-sm">
                <OverviewDocSectionBlocks
                  row={studioRow ?? row}
                  rowIndex={rowIndex}
                  sitemapSource={c.sitemapSource}
                  site={c.site}
                  siteId={c.site?.id}
                  siteUrl={c.site?.siteUrl}
                  businessName={c.site?.name}
                  isElementorRow={isElementorRow}
                  bodyHtml={bodyHtml}
                  busy={busy}
                  onUpdateRow={c.updateRow}
                  onAiAnswer={c.handleAiAnswerRow}
                  onAiOverview={c.handleAiOverviewRow}
                  onAiHeaders={c.handleAiHeadersRow}
                  onAiLinks={c.handleAiLinksRow}
                  onAiWikipediaLink={c.handleAiWikipediaLinkRow}
                  onAiScenario={c.handleAiScenarioRow}
                  onAiInContentImage={c.handleAiInContentImageRow}
                  onAiFaqAll={c.handleAiFaqRowAll}
                  onAiFaqQuestion={c.handleAiFaqQuestion}
                  onAiFaqAnswer={c.handleAiFaqAnswer}
                  onPassageStatusChange={setPassageStatus}
                  activeOptimizingSectionTitle={activeOptimizingSectionTitle}
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}