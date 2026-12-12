import React, { useEffect, useMemo, useRef, useState } from "react";
import { OverviewStudioRevisionsPage } from "@/components/overview/studio/OverviewStudioRevisionsPage";
import { OverviewStudioTabShell } from "@/components/overview/studio/OverviewStudioTabShell";
import { OverviewVisualDocCanvas } from "@/components/overview/studio/OverviewVisualDocCanvas";
import type { BulkGeneratorStudioAction } from "@/components/overview/studio/use-overview-studio-auto-seo";
import type { BulkGeneratorWorkspaceBindings } from "@/components/keyword-research/bulk/bulk-generator-workspace-bindings";
import { useOverviewTabController } from "@/hooks/overview/use-overview-tab-controller";
import { useBulkGeneratorOverviewRowSync } from "@/hooks/bulk/use-bulk-generator-overview-row-sync";
import { defaultSplashStatusForStep } from "@/hooks/bulk/use-bulk-splash-ai-status";
import { usePulseAssistOverviewBridge } from "@/hooks/use-pulse-assist-overview-bridge";
import type { BulkGeneratorOverviewTabContentProps } from "@/components/keyword-research/bulk/bulk-generator-overview-tab-content-types";
import { BulkGeneratorOverviewTabBody } from "@/components/keyword-research/bulk/BulkGeneratorOverviewTabBody";
import { setStudioDocRevisionsViewBridge } from "@/lib/overview/studio-doc-revisions-view-bridge";
import type { BulkGeneratorStudioVariant } from "@/lib/bulk/bulk-generator-studio-rows";
import { PROMPT_LOG_FILE_TYPE } from "@/lib/openrouter-prompt-trace";
import type { WordPressSite } from "@/components/integrations/types";
import type { OverviewRow } from "@/components/overview/overview-meta-row-types";
import type { OverviewSitemapLeftDockBulkGeneratorDock } from "@/components/overview/studio/overview-sitemap-left-dock-types";
import { bulkGeneratorPushBindingsFromFiles } from "@/lib/bulk/bulk-generator-overview-row-bridge";
import type { OverviewSitemapSource } from "@/lib/overview/overview-sitemap-source";
import { getSitePrefetchOverviewRowsForSourceSync } from "@/lib/local-analysis/entity-site-warm-cache";
import { normalizePageUrlKey } from "@/lib/sitemap-optimizer/normalize-page-url";
import { bulkGeneratorDetailsPanelId } from "@/components/keyword-research/bulk/bulk-generator-studio-helpers";
import type { BulkGeneratorDetailsPanelProps } from "@/components/keyword-research/bulk/BulkGeneratorDetailsPanel";
import type { StudioEditorModeId } from "@/components/keyword-research/bulk/studio-editor-modes";
import {
  overviewSitemapSourceToScopeTag,
  overviewSitemapSourceToUploadConfig,
} from "@/lib/bulk/bulk-sitemap-mode";
import { editorialPackageScheduleFieldsForSite } from "@/lib/bulk/editorial-bulk-schedule-presets";
import type { MetaBulkMicroSnapshot } from "@/components/overview/overview-bulk-micro-progress-helpers";
import type { ContentOptimizerSectionId } from "@/components/content-optimizer/content-optimizer-sections";
import type { ReactNode } from "react";
import { importStudioLoadSplashStep } from "@/components/keyword-research/bulk/bulk-compose-splash-visibility";
import { buildRawImportCsvRowFromPaste } from "@/lib/bulk/blog-import-direct";
import { publishBulkRowToWordPressSites } from "@/lib/bulk/bulk-wordpress-publish-row";
import { BulkFileManager } from "@/lib/bulk-file-manager";
import { slugifyFocusKeywordToRelativePath } from "@/lib/pulse-redirect-redirect-csv";
import { getProductionModel } from "@/lib/optimization-settings-storage";
import { notify } from "@/lib/app-notifications";


export function BulkGeneratorOverviewTabContent({
  site,
  bindings,
  variant,
  studioEditorMode,
  onStudioEditorModeChange,
  workspaceBusy,
  apiKey,
  selectedModel,
  temperature,
  maxTokens,
  topP,
  bulkGeneratorDock,
  bulkGeneratorDetailsPanel,
  customDrawerContent,
  progressSnapshot,
  bulkGeneratorBand2Toolbar,
  optimizerSection,
  onOptimizerSectionChange,
  pressReleaseComposeProps,
  verticalBenchmarkComposeProps,
}: BulkGeneratorOverviewTabContentProps) {
  const [followRunRow, setFollowRunRow] = useState(true);
  const [studioCenterView, setStudioCenterView] = useState<"document" | "revisions">("document");
  const [inFlightAutoSeoUrl, setInFlightAutoSeoUrl] = useState<string | null>(null);
  const [showingStudioModeScreen, setShowingStudioModeScreen] = useState(true);

  const patchHandlerRef = React.useRef<(displayIndex: number, patch: Partial<OverviewRow>) => void>(() => {});

  const bulkGeneratorPushContextRef = useRef<{
    displayRows: BulkGeneratorWorkspaceBindings["displayRows"];
    filesByRow: BulkGeneratorWorkspaceBindings["filesByRow"];
    siteBaseUrl: string | null;
    sitemapSource: OverviewSitemapSource;
    site: WordPressSite;
    sapInventoryRows: ReturnType<typeof getSitePrefetchOverviewRowsForSourceSync>;
  }>({
    displayRows: bindings.displayRows,
    filesByRow: bindings.filesByRow,
    siteBaseUrl: bindings.connectedSite?.siteUrl ?? site.siteUrl ?? null,
    sitemapSource: "posts",
    site,
    sapInventoryRows: [],
  });

  const ctrl = useOverviewTabController({
    site,
    apiKey,
    selectedModel,
    temperature,
    maxTokens,
    topP,
    optimizerSection,
    onOptimizerSectionChange,
    paginationLayoutTotal: Math.max(bindings.displayRows.length, bindings.numberOfBlogs, 1),
    studioRowSource: "bulk-generator",
    onBulkGeneratorOverviewRowPatched: (index, patch) => {
      patchHandlerRef.current(index, patch);
    },
    getBulkGeneratorPushBindings: () =>
      bulkGeneratorPushBindingsFromFiles(bulkGeneratorPushContextRef.current),
  });

  bulkGeneratorPushContextRef.current = {
    displayRows: bindings.displayRows,
    filesByRow: bindings.filesByRow,
    siteBaseUrl: bindings.connectedSite?.siteUrl ?? site.siteUrl ?? null,
    sitemapSource: ctrl.sitemapSource,
    site,
    sapInventoryRows: site?.id ? getSitePrefetchOverviewRowsForSourceSync(site, "sap") : [],
  };

  const sync = useBulkGeneratorOverviewRowSync({
    ctrl,
    bindings,
    variant,
    followRunRow,
    onFollowRunRowChange: setFollowRunRow,
  });

  patchHandlerRef.current = sync.onBulkGeneratorOverviewRowPatched;

  // When a batch starts processing, switch to document view so the user sees live streaming
  useEffect(() => {
    if (bindings.isProcessing) {
      setShowingStudioModeScreen(false);
    }
  }, [bindings.isProcessing]);

  useEffect(() => {
    if (variant !== "csv" && variant !== "blog-import") return;
    if (ctrl.displayRows.length === 0) return;
    if (ctrl.selectedCount > 0) return;
    ctrl.toggleSelectPageRows(ctrl.displayRows);
  }, [
    variant,
    bindings.csvFileName,
    ctrl,
    ctrl.displayRows,
    ctrl.displayRows.length,
    ctrl.selectedCount,
    ctrl.toggleSelectPageRows,
  ]);

  const prevEditorialScheduleKeyRef = useRef("");
  const bindingsRef = useRef(bindings);
  bindingsRef.current = bindings;

  // Left dock Posts / Pages / SAP → site upload config (only when source or site changes).
  useEffect(() => {
    const siteId = bindings.wordPressSite?.id;
    if (!siteId) return;
    const upload = overviewSitemapSourceToUploadConfig(ctrl.sitemapSource);
    const scopeTag = overviewSitemapSourceToScopeTag(ctrl.sitemapSource);
    bindings.setSiteConfigs((prev) => {
      const cur = prev[siteId];
      if (
        cur?.sitemapType === upload.sitemapType &&
        cur?.wordpressRestEndpoint === upload.wordpressRestEndpoint &&
        cur?.scopeTags?.[0] === scopeTag
      ) {
        return prev;
      }
      return {
        ...prev,
        [siteId]: {
          ...cur,
          sitemapType: upload.sitemapType,
          wordpressRestEndpoint: upload.wordpressRestEndpoint,
          scopeTags: [scopeTag],
        },
      };
    });

    const editorialKey = `${siteId}:${scopeTag}`;
    if (prevEditorialScheduleKeyRef.current !== editorialKey) {
      prevEditorialScheduleKeyRef.current = editorialKey;
      const fields = editorialPackageScheduleFieldsForSite(
        site,
        scopeTag,
        bindings.customStartDate,
      );
      if (fields) {
        bindings.setScheduleFrequency(fields.scheduleFrequency);
        bindings.setCustomInterval(fields.customInterval);
        bindings.setDayOfWeek(1);
        bindings.setStartDateOption(fields.startDateOption);
        bindings.setCustomStartDate(fields.customStartDate);
        bindings.setStartTime(fields.startTime);
      }
    }
  }, [ctrl.sitemapSource, bindings, bindings.wordPressSite?.id, bindings.setSiteConfigs, site, site?.id, site?.siteUrl]);

  useEffect(() => {
    if (
      (variant === "prompt" && !bindings.hasGeneratedChecklist) ||
      (variant === "blog-import" && !bulkGeneratorDock.importedFileName) ||
      (variant === "csv" && !bulkGeneratorDock.csvFileName)
    ) {
      ctrl.setExpandedPageUrl(null);
      return;
    }
    if (ctrl.expandedPageUrl) {
      const activeKey = normalizePageUrlKey(ctrl.expandedPageUrl);
      const exists = ctrl.displayRows.some((r) => normalizePageUrlKey(r.url) === activeKey);
      if (exists) return;
    }
    const firstUrl = ctrl.displayRows[0]?.url;
    if (firstUrl) ctrl.setExpandedPageUrl(firstUrl);
  }, [
    ctrl,
    ctrl.expandedPageUrl,
    ctrl.displayRows,
    ctrl.setExpandedPageUrl,
    variant,
    bindings.hasGeneratedChecklist,
    bulkGeneratorDock.importedFileName,
    bulkGeneratorDock.csvFileName,
  ]);

  const activeRowIndex = useMemo(() => sync.resolveActiveDocRowIndex(), [sync]);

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

  const bulkWorkspaceBusy = workspaceBusy || bindings.isProcessing;

  const bulkSplashStatus = useMemo(
    () =>
      defaultSplashStatusForStep(
        bindings.processingStepLog.at(-1) ?? bindings.status ?? "",
      ),
    [bindings.processingStepLog, bindings.status],
  );

  const ideasSplashStatus = useMemo(
    () =>
      defaultSplashStatusForStep(
        bindings.checklistPhase || "Generating blog ideas",
      ),
    [bindings.checklistPhase],
  );

  const hasImportFile = Boolean(
    bulkGeneratorDock.importedFileName || bulkGeneratorDock.csvFileName,
  );
  const importSplashStep = importStudioLoadSplashStep({
    importParsing: Boolean(bulkGeneratorDock.importParsing),
    csvLoading: Boolean(bulkGeneratorDock.csvLoading),
    csvEnrichingTitlesUrls: Boolean(bulkGeneratorDock.csvEnrichingTitlesUrls),
    hasImportFile,
  });
  const importSplashStatus = useMemo(
    () => defaultSplashStatusForStep(importSplashStep || "Creating posts"),
    [importSplashStep],
  );

  const canGenerateContent = useMemo(() => {
    if (bulkWorkspaceBusy) return false;
    if (studioEditorMode === "press-release") return false;
    if (studioEditorMode === "creator") {
      if (hasImportFile) return (bindings.displayRows.length ?? 0) > 0 || (bindings.rows.length ?? 0) > 0;
      return bindings.hasGeneratedChecklist && (bindings.generatedRows.length ?? 0) > 0;
    }
    if (variant === "csv") return (bindings.rows.length ?? 0) > 0;
    if (variant === "prompt") return bindings.hasGeneratedChecklist;
    return (bindings.displayRows.length ?? 0) > 0;
  }, [
    bulkWorkspaceBusy,
    studioEditorMode,
    hasImportFile,
    variant,
    bindings.rows.length,
    bindings.hasGeneratedChecklist,
    bindings.displayRows.length,
    bindings.generatedRows.length,
  ]);

  const activeRowPublishable =
    activeRowIndex >= 0 &&
    Boolean((activeRow?.postContentOptimized || activeRow?.postContent || "").trim());

  const promptLogFile = useMemo(() => {
    if (activeRowIndex < 0) return null;
    const logs = (bindings.filesByRow.get(activeRowIndex) ?? []).filter(
      (f) => f.status === "completed" && f.fileName.startsWith(`${PROMPT_LOG_FILE_TYPE}-`),
    );
    const newest = logs.reduce<(typeof logs)[number] | null>(
      (best, f) => (!best || f.timestamp > best.timestamp ? f : best),
      null,
    );
    return newest ? { name: newest.fileName, content: newest.content, mimeType: newest.mimeType } : null;
  }, [activeRowIndex, bindings.filesByRow]);

  const verticalPeersSelected =
    (verticalBenchmarkComposeProps?.selectedSiteIds.size ?? 0) > 0;

  const ideationMode = studioEditorMode === "creator" && !hasImportFile;

  const bulkGeneratorStudioActions = useMemo((): BulkGeneratorStudioAction | undefined => {
    if (studioEditorMode === "press-release" && pressReleaseComposeProps) {
      return {
        stage: "generate",
        running: pressReleaseComposeProps.isProcessing,
        canRun: pressReleaseComposeProps.canRun,
        onRun: pressReleaseComposeProps.onRun,
      };
    }
    if (studioEditorMode === "press-release") return undefined;

    const startImportPath = (overrideRows?: typeof bindings.generatedRows) => {
      setShowingStudioModeScreen(false);
      const firstUrl = ctrl.displayRows[0]?.url;
      if (firstUrl && !ctrl.expandedPageUrl) {
        ctrl.setExpandedPageUrl(firstUrl);
      }
      void bindings.handleStartProcessing(overrideRows);
    };

    // CSV / file import starts from the file pick. No green Generate / Generating button.
    if (studioEditorMode === "creator" && hasImportFile) {
      return undefined;
    }

    if (
      studioEditorMode === "creator" &&
      !hasImportFile &&
      !bindings.hasGeneratedChecklist &&
      bindings.generalIntent.trim() &&
      !verticalPeersSelected
    ) {
      const pasteBody = bindings.generalIntent.trim();
      const paragraphCount = pasteBody.split(/\n\s*\n/).filter((p) => p.trim().length > 0).length;
      const looksLikeDraft =
        pasteBody.length >= 400 || (paragraphCount >= 3 && pasteBody.length >= 200);
      if (looksLikeDraft) {
        return {
          stage: "generate",
          running: bulkWorkspaceBusy,
          canRun: !bulkWorkspaceBusy,
          onRun: () => {
            try {
              const featuredImageMode = bindings.featuredImagePerBlog
                ? bindings.featuredImageType === "google-maps"
                  ? "google-maps"
                  : "y"
                : "n";
              const row = {
                ...buildRawImportCsvRowFromPaste(
                  pasteBody,
                  {
                    focusKeyword: "",
                    titleOverride: "",
                    featuredImageMode,
                    entity: "",
                  },
                  bindings.bulkPostDestination ?? "wordpress",
                ),
                import_raw: false,
              };
              bindings.onLoadImportRows?.([row]);
              startImportPath([row]);
            } catch (err) {
              notify.error(err instanceof Error ? err.message : "Paste content is empty");
            }
          },
        };
      }
    }

    // Idea gen: no green Ideas / Approve / Publish. Graphic starts ideas; blogs auto-run.
    if (ideationMode) {
      return undefined;
    }

    if (activeRowPublishable && !bulkWorkspaceBusy) {
      return { stage: "publish", running: false, canRun: true, onRun: () => {} };
    }

    return {
      stage: "generate",
      running: bulkWorkspaceBusy,
      canRun: canGenerateContent,
      onRun: () => startImportPath(),
    };
  }, [
    studioEditorMode,
    pressReleaseComposeProps,
    ideationMode,
    hasImportFile,
    bindings,
    verticalPeersSelected,
    bulkWorkspaceBusy,
    activeRowPublishable,
    canGenerateContent,
    ctrl,
  ]);

  const ideaGenAutoBlogsKeyRef = useRef("");
  useEffect(() => {
    if (!ideationMode) return;
    if (!bindings.hasGeneratedChecklist) return;
    if (bindings.isGeneratingChecklist) return;
    if (bulkWorkspaceBusy || bindings.isProcessing) return;
    const ideas = bindings.generatedRows;
    if (ideas.length === 0) return;
    const key = ideas
      .map((r) => `${r.keyword ?? ""}|${r.title ?? ""}|${r.target_slug ?? ""}`)
      .join(";;");
    if (!key || ideaGenAutoBlogsKeyRef.current === key) return;
    ideaGenAutoBlogsKeyRef.current = key;
    bindings.onLoadImportRows?.(ideas);
    setShowingStudioModeScreen(false);
    const firstUrl = ctrl.displayRows[0]?.url;
    if (firstUrl && !ctrl.expandedPageUrl) {
      ctrl.setExpandedPageUrl(firstUrl);
    }
    void bindings.handleStartProcessing(ideas);
  }, [
    ideationMode,
    bindings.hasGeneratedChecklist,
    bindings.isGeneratingChecklist,
    bindings.generatedRows,
    bindings,
    bulkWorkspaceBusy,
    ctrl,
  ]);

  const ideaGenAutoPublishedKeysRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!ideationMode || !site) return;
    if (bulkWorkspaceBusy || bindings.isProcessing) return;
    if (bindings.bulkPostDestination === "local") return;
    for (let i = 0; i < ctrl.displayRows.length; i++) {
      const row = ctrl.displayRows[i];
      if (!row) continue;
      const htmlBody = (row.postContentOptimized || row.postContent || "").trim();
      if (!htmlBody || row.status === "uploading") continue;
      if (row.postId != null && Number.isFinite(row.postId) && row.postId > 0) continue;
      const rowFiles = bindings.filesByRow.get(i) ?? [];
      if (rowFiles.some((f) => f.status === "completed" && /wordpress|published/i.test(f.fileName))) continue;
      const key = normalizePageUrlKey(row.url) || `idx:${i}`;
      if (ideaGenAutoPublishedKeysRef.current.has(key)) continue;
      ideaGenAutoPublishedKeysRef.current.add(key);
      const kw = row.focusKeyword?.trim() || row.title?.trim() || "post";
      const title = row.aiTitle?.trim() || row.title?.trim() || kw;
      const targetSlug =
        slugifyFocusKeywordToRelativePath(kw || title).replace(/^\/+|\/+$/g, "") || `post-${i + 1}`;
      const csvRow = { keyword: kw, title, featuredImage: "n" as const, target_slug: targetSlug };
      ctrl.updateRow(i, { status: "uploading" });
      void publishBulkRowToWordPressSites({
        options: {
          apiKey,
          openRouterApiKey: apiKey,
          wordPressPosting: {
            enabled: true,
            site,
            sitemapType: "post",
            frequency: "immediately",
            startDate: new Date(),
            startTime: "00:00",
            totalRows: ctrl.displayRows.length,
          },
          onRowPublished: (published) => {
            ctrl.updateRow(i, {
              postId: published.postId,
              title: published.title,
              postContentOptimized: published.htmlContent,
              postContent: published.htmlContent,
              status: "idle",
            });
          },
        },
        rowIndex: i,
        row: csvRow,
        enrichedRow: csvRow,
        markdownContent: htmlBody,
        generatedFiles: [],
        fileManager: new BulkFileManager(),
        timestamp: Date.now(),
        bulkPrimaryKwResolved: kw,
        bulkResolvedPostTitle: title,
        blueprintResult: { agents: [], title },
        keywordData: {
          keyword: kw,
          difficulty: 0,
          searchVolume: 0,
          cpc: 0,
          competition: "LOW",
          intent: "informational",
          relatedKeywords: [],
          serpFeatures: [],
        },
        postsForInternalLinks: [],
        rowExplicitExternalPairs: [],
        pipelineBlogModel: selectedModel || getProductionModel(site.id),
        useGoogleMaps: false,
        useAiImagePath: false,
        precomputedAcfSeoBundle: null,
        semrushCitationForAcf: null,
        intelligentMergeForAcf: null,
        semrushSnapshotForAcf: null,
        rowExternalUrlsForSanitize: [],
      }).catch(() => {
        ctrl.updateRow(i, { status: "error" });
        ideaGenAutoPublishedKeysRef.current.delete(key);
      });
    }
  }, [
    ideationMode,
    site,
    apiKey,
    selectedModel,
    bulkWorkspaceBusy,
    bindings.isProcessing,
    bindings.bulkPostDestination,
    bindings.filesByRow,
    ctrl,
    ctrl.displayRows,
  ]);

  const handleSelectStudioEditorMode = (nextMode: StudioEditorModeId) => {
    setShowingStudioModeScreen(true);
    onStudioEditorModeChange(nextMode);
  };

  const handleSelectDockUrl = (url: string) => {
    setShowingStudioModeScreen(false);
    sync.selectDocUrl(url);
  };

  return (
    <BulkGeneratorOverviewTabBody
      bindings={bindings}
      variant={variant}
      studioEditorMode={studioEditorMode}
      bulkGeneratorDock={bulkGeneratorDock}
      bulkGeneratorDetailsPanel={bulkGeneratorDetailsPanel}
      customDrawerContent={customDrawerContent}
      progressSnapshot={progressSnapshot}
      bulkGeneratorBand2Toolbar={bulkGeneratorBand2Toolbar}
      optimizerSection={optimizerSection}
      onOptimizerSectionChange={onOptimizerSectionChange}
      pressReleaseComposeProps={pressReleaseComposeProps}
      verticalBenchmarkComposeProps={verticalBenchmarkComposeProps}
      ctrl={ctrl}
      sync={sync}
      site={site}
      activeRow={activeRow}
      activeRowIndex={activeRowIndex}
      bulkWorkspaceBusy={bulkWorkspaceBusy}
      studioCenterView={studioCenterView}
      setStudioCenterView={setStudioCenterView}
      setShowingStudioModeScreen={setShowingStudioModeScreen}
      setInFlightAutoSeoUrl={setInFlightAutoSeoUrl}
      showingStudioModeScreen={showingStudioModeScreen}
      ideationMode={ideationMode}
      bulkSplashStatusText={bulkSplashStatus.status}
      bulkSplashStatusVisual={bulkSplashStatus.visual}
      ideasSplashStatusText={ideasSplashStatus.status}
      ideasSplashStatusVisual={ideasSplashStatus.visual}
      importSplashStatusText={importSplashStatus.status}
      importSplashStatusVisual={importSplashStatus.visual}
      bulkGeneratorStudioActions={bulkGeneratorStudioActions}
      promptLogFile={promptLogFile}
      handleSelectStudioEditorMode={handleSelectStudioEditorMode}
      handleSelectDockUrl={handleSelectDockUrl}
    />
  );
}
