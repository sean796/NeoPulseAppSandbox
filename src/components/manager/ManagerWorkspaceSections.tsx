import { LoggedInAsSelect } from "@/components/manager/LoggedInAsSelect";
import { useDesignSurface } from "@/contexts/DesignSurfaceContext";
import { explicitAppShellNavLayout } from "@/lib/design-surface/app-shell-nav";
import { ManagerMegaMenuNav } from "@/components/manager/ManagerMegaMenuNav";
import { ManagerSettingsContent } from "@/components/manager/ManagerSettingsContent";
import { saveDataForSEOApiKey, saveSemrushApiKey } from "@/lib/api";
import { cn } from "@/lib/utils";
import {
  MANAGER_TOP_BAR_CLASS,
  MANAGER_TOP_BAR_EDGE_INSET_CLASS,
  MANAGER_TOP_BAR_MENU_RAIL_RESERVE_CLASS,
  MANAGER_TOP_BAR_ROW_CLASS,
} from "@/components/manager/manager-top-bar-nav-styles";
import { TabsContent } from "@/ui";
import type {
  ManagerWorkspaceSettingsTabProps,
  ManagerWorkspaceStickyHeaderProps,
} from "@/components/manager/manager-workspace-props";

export function ManagerWorkspaceStickyHeader({
  managerTab,
  onManagerTabChange,
  onGeneratorSectionChange,
  managerDashboardCluster,
  onManagerDashboardClusterChange,
  embeddedTopBarStart,
  embeddedTopBarProgress,
}: ManagerWorkspaceStickyHeaderProps) {
  const { design } = useDesignSurface();
  const topNav = explicitAppShellNavLayout(design) === "top";
  return (
      <div className="neo-pulse-embedded-sticky-chrome sticky top-0 z-[60] w-full shrink-0 bg-app-chrome">
        <div
          data-neo-pulse-manager-sticky-nav
          className={cn(MANAGER_TOP_BAR_ROW_CLASS, MANAGER_TOP_BAR_CLASS, "text-foreground shadow-none")}
        >
          <div
            className={cn(
              "flex h-9 min-h-9 items-center gap-2 overflow-hidden self-center",
              MANAGER_TOP_BAR_EDGE_INSET_CLASS,
              MANAGER_TOP_BAR_MENU_RAIL_RESERVE_CLASS,
            )}
          >
            {embeddedTopBarStart ? (
              <div className="flex shrink-0 items-center">{embeddedTopBarStart}</div>
            ) : null}
            <div className={cn("flex min-w-0 items-center overflow-x-auto", topNav && "flex-1")}>
              <ManagerMegaMenuNav
                managerTab={managerTab}
                onManagerTabChange={onManagerTabChange}
                onGeneratorSectionChange={onGeneratorSectionChange}
                variant="embedded"
                dashboardCluster={managerDashboardCluster}
                onDashboardClusterChange={onManagerDashboardClusterChange}
              />
            </div>
            <LoggedInAsSelect />
          </div>
        </div>
        {embeddedTopBarProgress ? (
          <div className="relative z-[1] shrink-0 bg-ui-field px-3 py-1.5 md:px-5 md:py-2">
            {embeddedTopBarProgress}
          </div>
        ) : null}
      </div>
  );
}

export function ManagerWorkspaceSettingsTab({
  embeddedTabPanelTopClass,
  embeddedTabPanelStretch,
  managerTab,
  apiKey,
  setApiKey,
  saveApiKey,
  dataForSEOApiKey,
  setDataForSEOApiKey,
  semrushApiKey,
  setSemrushApiKey,
  selectedModel,
  setSelectedModel,
  agentResearchModel,
  setAgentResearchModel,
  agentImageModel,
  setAgentImageModel,
  agentMetaModel,
  setAgentMetaModel,
  agentReportModel,
  setAgentReportModel,
  agentAdsModel,
  setAgentAdsModel,
  temperature,
  setTemperature,
  maxTokens,
  setMaxTokens,
  topP,
  setTopP,
  managerDashboardCluster,
  onManagerDashboardClusterChange,
}: ManagerWorkspaceSettingsTabProps) {
  const settingsContent = (
    <ManagerSettingsContent
      apiKey={apiKey}
      setApiKey={setApiKey}
      saveApiKey={saveApiKey}
      dataForSEOApiKey={dataForSEOApiKey}
      setDataForSEOApiKey={setDataForSEOApiKey}
      saveDataForSEOApiKeyToStorage={saveDataForSEOApiKey}
      semrushApiKey={semrushApiKey}
      setSemrushApiKey={setSemrushApiKey}
      saveSemrushApiKeyToStorage={saveSemrushApiKey}
      selectedModel={selectedModel}
      setSelectedModel={setSelectedModel}
      agentResearchModel={agentResearchModel}
      setAgentResearchModel={setAgentResearchModel}
      agentImageModel={agentImageModel}
      setAgentImageModel={setAgentImageModel}
      agentMetaModel={agentMetaModel}
      setAgentMetaModel={setAgentMetaModel}
      agentReportModel={agentReportModel}
      setAgentReportModel={setAgentReportModel}
      agentAdsModel={agentAdsModel}
      setAgentAdsModel={setAgentAdsModel}
      temperature={temperature}
      setTemperature={setTemperature}
      maxTokens={maxTokens}
      setMaxTokens={setMaxTokens}
      topP={topP}
      setTopP={setTopP}
      settingsCluster={managerDashboardCluster}
      onSettingsClusterChange={onManagerDashboardClusterChange}
    />
  );

  const panelClass = cn(
    embeddedTabPanelTopClass,
    "shadow-none ring-0 ring-offset-0 outline-none focus-visible:ring-0 focus-visible:ring-offset-0 data-[state=inactive]:hidden",
    embeddedTabPanelStretch,
  );

  return (
    <>
      <TabsContent value="dashboard" className={panelClass}>
        {managerTab === "dashboard" ? settingsContent : null}
      </TabsContent>
      <TabsContent value="pulse-host" className={panelClass}>
        {managerTab === "pulse-host" ? settingsContent : null}
      </TabsContent>
    </>
  );
}
