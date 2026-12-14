import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useWordPressSites } from "@/hooks/use-wordpress-sites";
import { useWordPressOptimization } from "@/contexts/wordpress-optimization-context";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/ui";

import { OverviewTabContent } from "@/components/overview/OverviewTabContent";
import { SeoStudioLeftDock } from "@/components/content-optimizer/SeoStudioLeftDock";
import {
  type ContentOptimizerSectionId,
  readStoredContentOptimizerSection,
  writeStoredContentOptimizerSection,
} from "./content-optimizer-sections";
import type { ContentOptimizerGeneratorChrome } from "./content-optimizer-generator-chrome";
import { resolveActiveIntegrationSite } from "@/lib/integrations/resolve-active-integration-site";
import { sharedRosterSites } from "@/lib/integrations/shared-roster-sites";
import { resolveOverviewGridPaginationLayoutTotal } from "@/lib/overview/overview-grid-pagination-layout-total";

const CONTENT_OPTIMIZER_SHELL_FRAME_CLASS =
  "flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden";

export interface ContentOptimizerShellProps {
  apiKey: string;
  selectedModel: string;
  temperature: number;
  maxTokens: number;
  topP: number;
  generatorChrome?: ContentOptimizerGeneratorChrome;
}

export const ContentOptimizerShell: React.FC<ContentOptimizerShellProps> = ({
  apiKey,
  selectedModel,
  temperature,
  maxTokens,
  topP,
  generatorChrome,
}) => {
  const { sites } = useWordPressSites();
  const { activeWordPressSiteId, setActiveWordPressSiteId } = useWordPressOptimization();

  const [section, setSectionState] = useState<ContentOptimizerSectionId>(() =>
    readStoredContentOptimizerSection()
  );

  const setSection = useCallback((id: ContentOptimizerSectionId) => {
    setSectionState(id);
    writeStoredContentOptimizerSection(id);
  }, []);

  const rosterSites = useMemo(() => sharedRosterSites(sites), [sites]);

  useEffect(() => {
    if (rosterSites.length === 0) return;
    if (!activeWordPressSiteId || !rosterSites.some((s) => s.id === activeWordPressSiteId)) {
      setActiveWordPressSiteId(rosterSites[0].id);
    }
  }, [rosterSites, activeWordPressSiteId, setActiveWordPressSiteId]);

  const site = sites.find((s) => s.id === activeWordPressSiteId) ?? null;

  const paginationLayoutTotal = useMemo(
    () => resolveOverviewGridPaginationLayoutTotal(sites.map((s) => s.id)),
    [sites],
  );

  if (sites.length === 0) {
    return (
      <div className="flex h-full min-h-0 w-full flex-1 flex-row overflow-hidden">
        <SeoStudioLeftDock />
      <Card variant="neonFlat" className="w-full">
        <CardHeader>
          <CardTitle className="text-base text-primary">Content Optimizer</CardTitle>
          <CardDescription>
            Add a WordPress site under Integrations, then pick it here for sitemap SEO, per-page content runs, and bulk
            multi-URL optimization.
          </CardDescription>
        </CardHeader>
        <CardContent />
      </Card>
      </div>
    );
  }

  if (!site) {
    return (
      <div className="flex h-full min-h-0 w-full flex-1 flex-row overflow-hidden">
        <SeoStudioLeftDock />
        <div className={CONTENT_OPTIMIZER_SHELL_FRAME_CLASS} />
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 w-full flex-1 flex-row overflow-hidden">
      <SeoStudioLeftDock />
    <div className={CONTENT_OPTIMIZER_SHELL_FRAME_CLASS}>
      <OverviewTabContent
        site={site}
        apiKey={apiKey}
        selectedModel={selectedModel}
        temperature={temperature}
        maxTokens={maxTokens}
        topP={topP}
        optimizerSection={section}
        onOptimizerSectionChange={setSection}
        paginationLayoutTotal={paginationLayoutTotal}
        generatorChrome={generatorChrome}
      />
    </div>
    </div>
  );
};
