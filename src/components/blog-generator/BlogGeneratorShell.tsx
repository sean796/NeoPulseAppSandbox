import React, { useCallback, useEffect, useMemo, useState } from "react";
import { BulkBlogGenerationTab } from "@/components/keyword-research/BulkBlogGenerationTab";
import { AgentWidgetCanvas } from "@/components/design-surface/AgentWidgetCanvas";
import type { GeneratorFreeFlowBindings } from "@/components/generator/generator-free-flow-bindings";
import { ContentOptimizerTabContent } from "@/components/content-optimizer/ContentOptimizerTabContent";
import { PositionCheckStudio } from "@/components/position-check/PositionCheckStudio";
import { setRuntimeDataForSeoApiKey } from "@/lib/integration-api-keys-runtime";
import { loadDataForSEOApiKey } from "@/lib/api";
import {
  coerceBlogGeneratorSectionId,
  type BlogGeneratorSectionId,
  readStoredBlogGeneratorSection,
  registerBlogGeneratorSectionListener,
  unregisterBlogGeneratorSectionListener,
  writeStoredBlogGeneratorSection,
} from "./blog-generator-sections";

export interface BlogGeneratorShellProps {
  flowPurpose?: string;
  /** Bulk generator tabs (CSV, Prompt, Blog import) and Press release. */
  dataForSEOApiKey?: string;
  openRouterApiKey: string;
  selectedModel?: string;
  temperature?: number;
  maxTokens?: number;
  topP?: number;
  freeFlowBindings?: GeneratorFreeFlowBindings;
  onResetBlueprint?: () => void;
}

export const BlogGeneratorShell: React.FC<BlogGeneratorShellProps> = ({
  flowPurpose,
  dataForSEOApiKey,
  openRouterApiKey,
  selectedModel,
  temperature,
  maxTokens,
  topP,
}) => {
  const [section, setSectionState] = useState<BlogGeneratorSectionId>(() =>
    coerceBlogGeneratorSectionId(readStoredBlogGeneratorSection()),
  );

  const setSection = useCallback((id: BlogGeneratorSectionId) => {
    const next = coerceBlogGeneratorSectionId(id);
    setSectionState(next);
    writeStoredBlogGeneratorSection(next);
  }, []);

  useEffect(() => {
    const onExternalSection = (id: BlogGeneratorSectionId) => {
      setSectionState(coerceBlogGeneratorSectionId(id));
    };
    registerBlogGeneratorSectionListener(onExternalSection);
    return () => unregisterBlogGeneratorSectionListener(onExternalSection);
  }, []);

  useEffect(() => {
    const key = dataForSEOApiKey?.trim() || loadDataForSEOApiKey()?.trim() || "";
    setRuntimeDataForSeoApiKey(key);
  }, [dataForSEOApiKey]);

  const sharedTabProps = useMemo(
    () => ({
      openRouterApiKey,
      dataForSEOApiKey,
      pressReleaseDataForSeoApiKey: dataForSEOApiKey,
      selectedModel,
      temperature,
      maxTokens,
      topP,
      flowPurpose,
      activeSection: section,
      onSectionChange: setSection,
    }),
    [dataForSEOApiKey, openRouterApiKey, selectedModel, temperature, maxTokens, topP, flowPurpose, section, setSection],
  );

  if (section === "opt") {
    return (
      <div className="flex min-h-0 w-full min-w-0 flex-1 flex-col overflow-hidden">
        <ContentOptimizerTabContent
          apiKey={openRouterApiKey}
          selectedModel={selectedModel ?? ""}
          temperature={temperature ?? 0.7}
          maxTokens={maxTokens ?? 4096}
          topP={topP ?? 1}
          generatorChrome={{ activeSection: section, onSectionChange: setSection }}
        />
      </div>
    );
  }

  if (section === "position-check") {
    return (
      <div className="flex min-h-0 w-full min-w-0 flex-1 flex-col overflow-hidden">
        <PositionCheckStudio />
      </div>
    );
  }

  return (
    <div className="flex min-h-0 w-full min-w-0 flex-1 flex-col overflow-hidden">
      <AgentWidgetCanvas
        surfaceId="studio.blog"
        className="flex min-h-0 flex-1 flex-col overflow-hidden"
        widgets={{
          "studio.blog.workspace": () => <BulkBlogGenerationTab variant="prompt" {...sharedTabProps} />,
        }}
      />
    </div>
  );
};
