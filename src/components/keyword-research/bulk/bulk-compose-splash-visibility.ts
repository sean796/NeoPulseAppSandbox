import type { StudioEditorModeId } from "@/components/keyword-research/bulk/studio-editor-modes";

export type BulkComposeSplashVisibilityInput = {
  showModeComposeScreen: boolean;
  studioEditorMode: StudioEditorModeId;
  isGeneratingChecklist: boolean;
  hasGeneratedChecklist: boolean;
  filesByRowEmpty: boolean;
  importParsing: boolean;
  csvLoading: boolean;
  csvEnrichingTitlesUrls: boolean;
  /** Creator: a CSV or draft file is already loaded (rows ready to Generate). */
  hasImportFile: boolean;
  /** True when any row in the current batch has failed (never trap user behind splash). */
  hasFailedRows?: boolean;
};

/**
 * Compose overlay visibility for Creator Studio.
 * Idea generation and import load both cover compose with the splash logo screen.
 */
export function bulkComposeSplashVisible(input: BulkComposeSplashVisibilityInput): boolean {
  if (!input.showModeComposeScreen) return false;
  if (input.studioEditorMode === "creator") {
    if (input.isGeneratingChecklist) return true;
    const loadBusy =
      input.importParsing || input.csvLoading || input.csvEnrichingTitlesUrls;
    if (loadBusy) return true;
    if (input.hasFailedRows) return false;
    if (input.hasImportFile && input.filesByRowEmpty) return true;
    return false;
  }
  return false;
}

export function importStudioLoadSplashStep(input: {
  importParsing: boolean;
  csvLoading: boolean;
  csvEnrichingTitlesUrls: boolean;
  hasImportFile?: boolean;
}): string {
  if (input.csvEnrichingTitlesUrls) return "Optimizing titles & URLs";
  if (input.csvLoading) return "Reading CSV";
  if (input.importParsing) return "Parsing draft articles";
  if (input.hasImportFile) return "Creating posts";
  return "";
}
