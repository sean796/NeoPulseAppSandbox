import { useCallback, useEffect, useState } from "react";
import {
  readStoredContentOptimizerSection,
  writeStoredContentOptimizerSection,
  type ContentOptimizerSectionId,
} from "@/components/content-optimizer/content-optimizer-sections";
import type { BlogGeneratorSectionId } from "@/components/blog-generator/blog-generator-sections";
import {
  blogGeneratorSectionForStudioMode,
  PRESS_RELEASE_COMPOSE_REQUEST_KEY,
  readStoredStudioEditorMode,
  STUDIO_EDITOR_MODE_CHANGE_EVENT,
  writeStoredStudioEditorMode,
  type StudioEditorModeId,
} from "@/components/keyword-research/bulk/studio-editor-modes";

export function useBulkStudioEditor(
  activeSection: BlogGeneratorSectionId,
  onSectionChange: (id: BlogGeneratorSectionId) => void,
) {
  const [studioEditorMode, setStudioEditorModeState] = useState<StudioEditorModeId>(() =>
    readStoredStudioEditorMode(activeSection),
  );

  useEffect(() => {
    const onModeEvent = (event: Event) => {
      const detail = (event as CustomEvent<StudioEditorModeId>).detail;
      if (detail === "press-release" || detail === "creator") {
        setStudioEditorModeState(detail);
      }
    };
    window.addEventListener(STUDIO_EDITOR_MODE_CHANGE_EVENT, onModeEvent as EventListener);
    return () =>
      window.removeEventListener(STUDIO_EDITOR_MODE_CHANGE_EVENT, onModeEvent as EventListener);
  }, []);

  useEffect(() => {
    if (activeSection === "bulk-press-release" && studioEditorMode !== "press-release") {
      setStudioEditorModeState("press-release");
      writeStoredStudioEditorMode("press-release");
      return;
    }
    if (
      (activeSection === "creator-studio" || activeSection === "bulk-prompt") &&
      studioEditorMode === "press-release"
    ) {
      try {
        if (sessionStorage.getItem(PRESS_RELEASE_COMPOSE_REQUEST_KEY) === "1") return;
        if (sessionStorage.getItem("neo-pulse:studio-editor-mode:v1") === "press-release") return;
      } catch {
        /* ignore */
      }
      setStudioEditorModeState("creator");
      writeStoredStudioEditorMode("creator");
    }
  }, [activeSection, studioEditorMode]);

  const handleStudioEditorModeChange = useCallback(
    (nextMode: StudioEditorModeId) => {
      setStudioEditorModeState(nextMode);
      writeStoredStudioEditorMode(nextMode);
      const nextSection = blogGeneratorSectionForStudioMode(nextMode);
      if (nextSection !== activeSection) {
        onSectionChange(nextSection);
      }
    },
    [activeSection, onSectionChange],
  );

  const [optimizerSection, setOptimizerSection] = useState<ContentOptimizerSectionId>(() =>
    readStoredContentOptimizerSection(),
  );

  const handleOptimizerSectionChange = useCallback((id: ContentOptimizerSectionId) => {
    setOptimizerSection(id);
    writeStoredContentOptimizerSection(id);
  }, []);

  const isPressRelease = studioEditorMode === "press-release";
  /** Industry verticals no longer a studio mode; Ideas uses peer selection from the modal. */
  const isVerticalBenchmark = false;

  return {
    studioEditorMode,
    handleStudioEditorModeChange,
    optimizerSection,
    handleOptimizerSectionChange,
    isPressRelease,
    isVerticalBenchmark,
  };
}
