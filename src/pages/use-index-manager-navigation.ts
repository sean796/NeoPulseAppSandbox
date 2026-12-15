import { useState, useCallback, useEffect, useLayoutEffect } from "react";
import { useDesignSurface } from "@/contexts/DesignSurfaceContext";
import { useTeam } from "@/contexts/TeamContext";
import { useTeamPermission } from "@/hooks/use-team-permission";
import { resolveSurfaceLayout } from "@/lib/design-surface/design-surface-widgets";
import {
  DEFAULT_APP_HOME_TAB,
  SITES_OVERVIEW_HOME_TAB,
  homeTabPath,
  pathnameHasManagerTab,
  resolveAppHomeTab,
} from "@/lib/design-surface/app-shell-nav";
import type { Location, NavigateFunction } from "react-router-dom";
import type { QueryClient } from "@tanstack/react-query";
import type { WordPressSite } from "@/components/integrations/types";
import { sharedRosterSites } from "@/lib/integrations/shared-roster-sites";
import {
  readStoredManagerSettingsCluster,
  writeStoredManagerSettingsCluster,
  type ManagerSettingsClusterId,
} from "@/components/manager/manager-settings-cluster";
import { executeAssistNavigation } from "@/lib/pulse-assist/navigation";
import { registerAgentRunOptimizerNavigation, type useAgentRunOptimizerScope } from "@/contexts/agent-run-optimizer-scope-context";
import { fetchAgentRun } from "@/lib/agent-runs-api";
import {
  isAgentRunOptimizerPath,
  parseAgentRunIdFromPath,
  parseGeneratorSectionFromPath,
  writeGeneratorSectionPath,
} from "@/lib/agent-runs/agent-run-optimizer-url";
import { managerTabPath } from "@/lib/manager-tab-routes";
import {
  type BlogGeneratorSectionId,
  coerceBlogGeneratorSectionId,
  readStoredBlogGeneratorSection,
  writeStoredBlogGeneratorSection,
} from "@/components/blog-generator/blog-generator-sections";
import { writeStoredStudioEditorMode } from "@/components/keyword-research/bulk/studio-editor-modes";
import {
  NEO_PULSE_OPEN_ORGANIC_REPORTING_EVENT,
  ORGANIC_REPORTING_MANAGER_TAB,
  type OpenOrganicReportingDetail,
} from "@/lib/reporting-nav";
import { NEO_PULSE_OPEN_MASTER_RULES_EVENT } from "@/lib/open-master-rules-settings";
import { NEO_PULSE_OPEN_SKILLS_LIBRARY_EVENT } from "@/lib/open-skills-library";
import { isApiTabPath } from "@/lib/api-docs/api-docs-route";
import { isPulseHostPath } from "@/lib/hosting/pulse-host-route";
import { propertySlugFromDashboardPath } from "@/lib/properties/property-dashboard-slug";
import {
  OVERVIEW_TASK_CLIENT_QUERY,
  parseOverviewClientNameFromSearch,
  resolveSiteIdByClientName,
} from "@/lib/task-manager/overview-restore";

type AgentRunOptimizerScopeApi = ReturnType<typeof useAgentRunOptimizerScope>;

type UseIndexManagerNavigationArgs = {
  navigate: NavigateFunction;
  location: Location;
  queryClient: QueryClient;
  sites: WordPressSite[];
  activeWordPressSiteId: string | null;
  setActiveWordPressSiteId: (siteId: string) => void;
  teamId?: number;
  hydrateScopeFromRun: AgentRunOptimizerScopeApi["hydrateScopeFromRun"];
  clearAgentRunOptimizerScope: AgentRunOptimizerScopeApi["clearAgentRunOptimizerScope"];
  agentRunOptimizerScope: AgentRunOptimizerScopeApi["scope"];
};

export function useIndexManagerNavigation({
  navigate,
  location,
  queryClient,
  sites,
  activeWordPressSiteId,
  setActiveWordPressSiteId,
  teamId,
  hydrateScopeFromRun,
  clearAgentRunOptimizerScope,
  agentRunOptimizerScope,
}: UseIndexManagerNavigationArgs) {
  const { design, loaded, loadError } = useDesignSurface();
  const { loading: teamLoading } = useTeam();
  const { canRead } = useTeamPermission();
  const landingTabId =
    teamLoading || (!loaded && !loadError)
      ? DEFAULT_APP_HOME_TAB
      : resolveAppHomeTab(resolveSurfaceLayout(design, "app.shell").shell, canRead);
  const [managerDashboardCluster, setManagerDashboardCluster] = useState<ManagerSettingsClusterId>(() =>
    readStoredManagerSettingsCluster(),
  );

  useLayoutEffect(() => {
    if (teamLoading || (!loaded && !loadError)) return;
    if (pathnameHasManagerTab(location.pathname)) return;
    const tab = landingTabId;
    if (tab === SITES_OVERVIEW_HOME_TAB) {
      setManagerDashboardCluster("properties");
      writeStoredManagerSettingsCluster("properties");
    }
    const path = homeTabPath(tab);
    if (path === location.pathname) return;
    navigate({ pathname: path, search: location.search, hash: location.hash }, { replace: true });
  }, [landingTabId, loadError, loaded, location.hash, location.pathname, location.search, navigate, teamLoading]);

  const handleManagerDashboardClusterChange = useCallback(
    (id: ManagerSettingsClusterId) => {
      setManagerDashboardCluster(id);
      writeStoredManagerSettingsCluster(id);
      if (id === "pulse-host") {
        if (!isPulseHostPath(location.pathname)) {
          navigate("/pulse-host");
        }
        return;
      }
      if (
        isPulseHostPath(location.pathname) ||
        location.pathname === "/users" ||
        location.pathname === "/agent-library" ||
        location.pathname === "/changelog"
      ) {
        navigate("/dashboard");
        return;
      }
      // Properties home = bare /dashboard; Settings clears any client slug.
      if (id === "properties" || propertySlugFromDashboardPath(location.pathname)) {
        navigate("/dashboard");
      } else if (!location.pathname.startsWith("/dashboard")) {
        navigate("/dashboard");
      }
    },
    [location.pathname, navigate],
  );

  useEffect(() => {
    const onOpenMasterRules = () => {
      navigate("/dashboard");
      handleManagerDashboardClusterChange("master-rules");
    };
    const onOpenSkillsLibrary = () => {
      handleManagerDashboardClusterChange("skills-library");
    };
    window.addEventListener(NEO_PULSE_OPEN_MASTER_RULES_EVENT, onOpenMasterRules as EventListener);
    window.addEventListener(NEO_PULSE_OPEN_SKILLS_LIBRARY_EVENT, onOpenSkillsLibrary as EventListener);
    return () => {
      window.removeEventListener(NEO_PULSE_OPEN_MASTER_RULES_EVENT, onOpenMasterRules as EventListener);
      window.removeEventListener(NEO_PULSE_OPEN_SKILLS_LIBRARY_EVENT, onOpenSkillsLibrary as EventListener);
    };
  }, [handleManagerDashboardClusterChange, navigate]);

  /** Legacy Studio / Flow / PR / Sitemap / Industry / Local Grid URLs → their studio hosts. */
  useEffect(() => {
    if (location.pathname === "/local-dominator") {
      const params = new URLSearchParams(location.search);
      params.set("tab", "local-grid");
      navigate(`/organic-reporting?${params.toString()}${location.hash}`, { replace: true });
      return;
    }
    if (
      location.pathname === "/sitemap-optimizer" ||
      location.pathname === "/vertical-benchmarks"
    ) {
      navigate(`/generator/creator-studio${location.search}${location.hash}`, { replace: true });
      return;
    }
    const section = parseGeneratorSectionFromPath(location.pathname);
    if (
      section === "bulk-prompt" ||
      section === "bulk-csv" ||
      section === "bulk-blog-import" ||
      section === "bulk-press-release" ||
      section === "flow" ||
      section === "vertical-benchmarks"
    ) {
      const rest = location.pathname.replace(/^\/generator\/[^/]+/, "");
      navigate(`/generator/creator-studio${rest}${location.search}${location.hash}`, {
        replace: true,
      });
    }
  }, [location.pathname, location.search, location.hash, navigate]);

  /** Settings studio aliases: keep Pulse Host URLs; fold Agent Library / Changelog into /dashboard. */
  useEffect(() => {
    if (isPulseHostPath(location.pathname)) {
      if (managerDashboardCluster !== "pulse-host") {
        setManagerDashboardCluster("pulse-host");
        writeStoredManagerSettingsCluster("pulse-host");
      }
      return;
    }
    if (location.pathname === "/users") {
      setManagerDashboardCluster("users");
      writeStoredManagerSettingsCluster("users");
      navigate("/dashboard", { replace: true });
      return;
    }
    if (location.pathname === "/agent-library") {
      setManagerDashboardCluster("agent-library");
      writeStoredManagerSettingsCluster("agent-library");
      navigate("/dashboard", { replace: true });
      return;
    }
    if (location.pathname === "/changelog") {
      setManagerDashboardCluster("changelog");
      writeStoredManagerSettingsCluster("changelog");
      navigate("/dashboard", { replace: true });
    }
  }, [location.pathname, managerDashboardCluster, navigate]);

  const handleManagerTabChange = useCallback(
    (tab: string) => {
      if (tab === "local-dominator") {
        clearAgentRunOptimizerScope();
        navigate("/organic-reporting?tab=local-grid");
        return;
      }
      if (tab === "vertical-benchmarks" || tab === "sitemap-optimizer") {
        clearAgentRunOptimizerScope();
        writeStoredStudioEditorMode("creator");
        writeStoredBlogGeneratorSection("creator-studio");
        navigate("/generator/creator-studio");
        return;
      }
      if (tab !== "generator") {
        clearAgentRunOptimizerScope();
      }
      if (tab === "generator") {
        navigate(managerTabPath("generator", readStoredBlogGeneratorSection()));
        return;
      }
      if (tab === "api") {
        navigate(isApiTabPath(location.pathname) ? location.pathname : "/api");
        return;
      }
      if (tab === "pulse-host") {
        setManagerDashboardCluster("pulse-host");
        writeStoredManagerSettingsCluster("pulse-host");
        navigate(isPulseHostPath(location.pathname) ? location.pathname : "/pulse-host");
        return;
      }
      if (tab === "users") {
        setManagerDashboardCluster("users");
        writeStoredManagerSettingsCluster("users");
        navigate("/dashboard");
        return;
      }
      if (tab === "agent-library") {
        setManagerDashboardCluster("agent-library");
        writeStoredManagerSettingsCluster("agent-library");
        navigate("/dashboard");
        return;
      }
      if (tab === "changelog") {
        setManagerDashboardCluster("changelog");
        writeStoredManagerSettingsCluster("changelog");
        navigate("/dashboard");
        return;
      }
      navigate(managerTabPath(tab));
    },
    [clearAgentRunOptimizerScope, navigate, location.pathname]
  );

  const handleNavigateToSapGenerator = useCallback(
    (site: WordPressSite, _sitemapUrl: string) => {
      if (site?.id) {
        setActiveWordPressSiteId(site.id);
      }
      handleManagerTabChange("local-dominator");
    },
    [setActiveWordPressSiteId, handleManagerTabChange]
  );

  const openOrganicReportingTab = useCallback(
    (siteId: string) => {
      const site = sites.find((s) => s.id === siteId);
      if (!site) return;
      setActiveWordPressSiteId(site.id);
      navigate(`/organic-reporting?site=${encodeURIComponent(site.id)}`);
    },
    [sites, setActiveWordPressSiteId, navigate],
  );

  useEffect(() => {
    const onOpen = (event: Event) => {
      const detail = (event as CustomEvent<OpenOrganicReportingDetail>).detail;
      if (detail?.siteId) openOrganicReportingTab(detail.siteId);
    };
    window.addEventListener(NEO_PULSE_OPEN_ORGANIC_REPORTING_EVENT, onOpen);
    return () => window.removeEventListener(NEO_PULSE_OPEN_ORGANIC_REPORTING_EVENT, onOpen);
  }, [openOrganicReportingTab]);

  const navigateToOrganicReporting = useCallback(() => {
    const roster = sharedRosterSites(sites);
    const site =
      (activeWordPressSiteId
        ? roster.find((s) => s.id === activeWordPressSiteId)
        : undefined) ?? roster[0];
    if (site) {
      openOrganicReportingTab(site.id);
      return;
    }
    handleManagerDashboardClusterChange("properties");
    handleManagerTabChange("dashboard");
  }, [
    sites,
    activeWordPressSiteId,
    openOrganicReportingTab,
    handleManagerDashboardClusterChange,
    handleManagerTabChange,
  ]);

  const navigateToGeneratorSection = useCallback(
    (section: BlogGeneratorSectionId, options?: { keepAgentScope?: boolean }) => {
      const coerced = coerceBlogGeneratorSectionId(section);
      try {
        writeStoredBlogGeneratorSection(coerced);
        if (coerced === "creator-studio") {
          writeStoredStudioEditorMode("creator");
          window.dispatchEvent(
            new CustomEvent("neo-pulse:studio-editor-mode", { detail: "creator" }),
          );
        }
      } catch {
        /* ignore */
      }
      if (!options?.keepAgentScope) {
        clearAgentRunOptimizerScope();
        writeGeneratorSectionPath(coerced);
      }
    },
    [clearAgentRunOptimizerScope],
  );

  const syncAgentRunScopeFromPath = useCallback(async () => {
    const runId = parseAgentRunIdFromPath(location.pathname);
    if (runId && teamId) {
      const section = parseGeneratorSectionFromPath(location.pathname);
      if (section) {
        const coerced = coerceBlogGeneratorSectionId(section);
        if (readStoredBlogGeneratorSection() !== coerced) {
          try {
            writeStoredBlogGeneratorSection(coerced);
          } catch {
            /* ignore */
          }
        }
      }
      if (agentRunOptimizerScope?.runId === runId) {
        return;
      }
      const run = await fetchAgentRun(teamId, runId);
      if (run) {
        hydrateScopeFromRun(run);
        return;
      }
    }
    if (!isAgentRunOptimizerPath(location.pathname)) {
      clearAgentRunOptimizerScope();
    }
  }, [
    location.pathname,
    teamId,
    hydrateScopeFromRun,
    clearAgentRunOptimizerScope,
    agentRunOptimizerScope?.runId,
  ]);

  useLayoutEffect(() => {
    void syncAgentRunScopeFromPath();
  }, [syncAgentRunScopeFromPath]);

  // Task deep links: ?client=In%20the%20Shade switches the connected Integrations site by name.
  // Consume the param after apply so it cannot fight the header site picker (flip-flop / stuck refresh).
  useEffect(() => {
    const clientName = parseOverviewClientNameFromSearch(location.search);
    if (!clientName) return;
    const siteId = resolveSiteIdByClientName(sites, clientName);
    if (!siteId) return;
    if (siteId !== activeWordPressSiteId) {
      setActiveWordPressSiteId(siteId);
    }
    const params = new URLSearchParams(
      location.search.startsWith("?") ? location.search.slice(1) : location.search,
    );
    if (!params.has(OVERVIEW_TASK_CLIENT_QUERY)) return;
    params.delete(OVERVIEW_TASK_CLIENT_QUERY);
    const nextSearch = params.toString();
    navigate(
      {
        pathname: location.pathname,
        search: nextSearch ? `?${nextSearch}` : "",
        hash: location.hash,
      },
      { replace: true },
    );
  }, [
    location.search,
    location.pathname,
    location.hash,
    sites,
    activeWordPressSiteId,
    setActiveWordPressSiteId,
    navigate,
  ]);

  useEffect(() => {
    registerAgentRunOptimizerNavigation({
      onManagerTabChange: handleManagerTabChange,
      onGeneratorSectionChange: (section, options) =>
        navigateToGeneratorSection(section as BlogGeneratorSectionId, options),
    });
    return () => registerAgentRunOptimizerNavigation(null);
  }, [handleManagerTabChange, navigateToGeneratorSection]);

  const handleAssistNavigate = useCallback(
    (target: Parameters<typeof executeAssistNavigation>[0]) => {
      executeAssistNavigation(target, {
        onManagerTabChange: handleManagerTabChange,
        onGeneratorSectionChange: (section) =>
          navigateToGeneratorSection(section as BlogGeneratorSectionId),
        onDashboardClusterChange: (cluster) =>
          handleManagerDashboardClusterChange(cluster as ManagerSettingsClusterId),
        onOrganicReporting: navigateToOrganicReporting,
      });
    },
    [
      handleManagerTabChange,
      navigateToGeneratorSection,
      handleManagerDashboardClusterChange,
      navigateToOrganicReporting,
    ],
  );

  return {
    landingTabId,
    managerDashboardCluster,
    handleManagerDashboardClusterChange,
    handleManagerTabChange,
    handleNavigateToSapGenerator,
    handleAssistNavigate,
    navigateToGeneratorSection,
  };
}
