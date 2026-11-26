import { describe, expect, it } from "vitest";
import {
  bulkComposeSplashVisible,
  importStudioLoadSplashStep,
} from "../bulk-compose-splash-visibility";
import { defaultSplashStatusForStep } from "@/hooks/bulk/use-bulk-splash-ai-status";

describe("bulkComposeSplashVisible", () => {
  const base = {
    showModeComposeScreen: true,
    isGeneratingChecklist: false,
    hasGeneratedChecklist: false,
    filesByRowEmpty: true,
    importParsing: false,
    csvLoading: false,
    csvEnrichingTitlesUrls: false,
    hasImportFile: false,
  };

  it("shows Creator splash logo while checklist generates", () => {
    expect(
      bulkComposeSplashVisible({
        ...base,
        studioEditorMode: "creator",
        isGeneratingChecklist: true,
      }),
    ).toBe(true);
  });

  it("keeps the Creator compose panel after checklist until files exist", () => {
    expect(
      bulkComposeSplashVisible({
        ...base,
        studioEditorMode: "creator",
        hasGeneratedChecklist: true,
        filesByRowEmpty: true,
      }),
    ).toBe(false);
    expect(
      bulkComposeSplashVisible({
        ...base,
        studioEditorMode: "creator",
        hasGeneratedChecklist: true,
        filesByRowEmpty: false,
      }),
    ).toBe(false);
  });

  it("shows Creator import splash during CSV read, enrich, and draft parse", () => {
    expect(
      bulkComposeSplashVisible({
        ...base,
        studioEditorMode: "creator",
        csvLoading: true,
      }),
    ).toBe(true);
    expect(
      bulkComposeSplashVisible({
        ...base,
        studioEditorMode: "creator",
        csvEnrichingTitlesUrls: true,
      }),
    ).toBe(true);
    expect(
      bulkComposeSplashVisible({
        ...base,
        studioEditorMode: "creator",
        importParsing: true,
      }),
    ).toBe(true);
  });

  it("keeps Creator import splash after file is ready until row files exist", () => {
    expect(
      bulkComposeSplashVisible({
        ...base,
        studioEditorMode: "creator",
        hasImportFile: true,
        filesByRowEmpty: true,
      }),
    ).toBe(true);
    expect(
      bulkComposeSplashVisible({
        ...base,
        studioEditorMode: "creator",
        hasImportFile: true,
        filesByRowEmpty: false,
      }),
    ).toBe(false);
  });

  it("hides Creator splash when idle with no file and no ideas", () => {
    expect(
      bulkComposeSplashVisible({
        ...base,
        studioEditorMode: "creator",
      }),
    ).toBe(false);
  });

  it("never shows compose splash when compose screen is hidden", () => {
    expect(
      bulkComposeSplashVisible({
        ...base,
        showModeComposeScreen: false,
        studioEditorMode: "creator",
        hasImportFile: true,
        csvLoading: true,
      }),
    ).toBe(false);
  });
});

describe("importStudioLoadSplashStep", () => {
  it("prefers enrich, then CSV read, then draft parse, then hold", () => {
    expect(
      importStudioLoadSplashStep({
        importParsing: true,
        csvLoading: true,
        csvEnrichingTitlesUrls: true,
      }),
    ).toBe("Optimizing titles & URLs");
    expect(
      importStudioLoadSplashStep({
        importParsing: true,
        csvLoading: true,
        csvEnrichingTitlesUrls: false,
      }),
    ).toBe("Reading CSV");
    expect(
      importStudioLoadSplashStep({
        importParsing: true,
        csvLoading: false,
        csvEnrichingTitlesUrls: false,
      }),
    ).toBe("Parsing draft articles");
    expect(
      importStudioLoadSplashStep({
        importParsing: false,
        csvLoading: false,
        csvEnrichingTitlesUrls: false,
        hasImportFile: true,
      }),
    ).toBe("Creating posts");
  });
});

describe("defaultSplashStatusForStep import heuristics", () => {
  it("maps CSV and draft parse steps to writing visuals", () => {
    expect(defaultSplashStatusForStep("Reading CSV").visual).toBe("writing");
    expect(defaultSplashStatusForStep("Parsing draft articles").visual).toBe("writing");
  });

  it("maps title/URL enrich to meta visual", () => {
    expect(defaultSplashStatusForStep("Optimizing titles & URLs").visual).toBe("meta");
  });
});
