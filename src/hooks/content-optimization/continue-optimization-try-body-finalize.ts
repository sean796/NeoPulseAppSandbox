import type { OptimizationFileManager } from "@/lib/optimization-file-manager";
import type { PendingOptimization } from "./use-optimization-state";
import { markContentPrepHarnessSection } from "@/lib/overview/overview-content-prep-harness-run";
import type { ContentPrepHarnessSetters } from "@/lib/overview/overview-content-prep-harness-run";
import { buildContentOptimizePipelineTitles } from "@/lib/overview/overview-content-optimize-pipeline";

export async function completeContinueOptimizationAfterUpload(args: {
  contentPrepHarnessSetters: ContentPrepHarnessSetters | null;
  url: string;
  contentHtmlIndex: number;
  contentMdIndex: number;
  implReportIndex: number;
  wpUploadIndex: number;
  pipelineTitlesForContent: ReturnType<typeof buildContentOptimizePipelineTitles>;
  flushGeneratedFiles: () => void;
  changes?: Record<string, unknown> | null;
  setPendingOptimization: (prev: unknown) => unknown;
  siteId: string;
  setOptimizationFileManagers: (prev: unknown) => unknown;
  optimizationFileManagers: Record<string, OptimizationFileManager>;
  fileManager: OptimizationFileManager;
  optimizationStartTime: number;
}): Promise<{ fileCount: number; timeString: string }> {
  const {
    contentPrepHarnessSetters,
    url,
    contentHtmlIndex,
    contentMdIndex,
    implReportIndex,
    wpUploadIndex,
    pipelineTitlesForContent,
    flushGeneratedFiles,
    changes,
    setPendingOptimization,
    siteId,
    setOptimizationFileManagers,
    optimizationFileManagers,
    fileManager,
    optimizationStartTime,
  } = args;

  if (contentPrepHarnessSetters) {
    for (const stepIdx of [contentHtmlIndex, contentMdIndex, implReportIndex, wpUploadIndex]) {
      if (stepIdx >= 0) {
        markContentPrepHarnessSection(
          url,
          stepIdx,
          "done",
          contentPrepHarnessSetters,
          0,
          undefined,
          pipelineTitlesForContent,
        );
      }
    }
    flushGeneratedFiles();
  }

  if (changes) {
    setPendingOptimization((prev: Record<string, PendingOptimization>) => {
      const pend = prev[siteId];
      if (!pend) return prev;
      return {
        ...prev,
        [siteId]: { ...pend, optimizationChanges: changes, url },
      };
    });
    await new Promise((resolve) => setTimeout(resolve, 200));
  }

  setPendingOptimization((prev: Record<string, PendingOptimization>) => {
    const updated = { ...prev };
    delete updated[siteId];
    return updated;
  });

  setOptimizationFileManagers((prev: Record<string, OptimizationFileManager>) => ({ ...prev }));

  const finalFileManager = optimizationFileManagers[siteId] || fileManager;
  const fileCount = finalFileManager.getFileCount();
  const totalOptimizationTime = Math.floor((Date.now() - optimizationStartTime) / 1000);
  const minutes = Math.floor(totalOptimizationTime / 60);
  const seconds = totalOptimizationTime % 60;
  const timeString = minutes > 0 ? `${minutes}m ${seconds}s` : `${seconds}s`;

  return { fileCount, timeString };
}
