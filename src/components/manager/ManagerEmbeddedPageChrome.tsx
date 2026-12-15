import { useCallback, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { LoggedInAsSelect } from "@/components/manager/LoggedInAsSelect";
import { ManagerMegaMenuNav } from "@/components/manager/ManagerMegaMenuNav";
import { ManagerAppFooter } from "@/components/manager/ManagerAppFooter";
import { NeoPulseAppBrand } from "@/components/manager/NeoPulseAppBrand";
import { ManagerErrorLogProvider } from "@/contexts/ManagerErrorLogProvider";
import { ManagerSeedWorkspaceProvider } from "@/contexts/ManagerSeedWorkspaceProvider";
import {
  readStoredManagerSettingsCluster,
  writeStoredManagerSettingsCluster,
  type ManagerSettingsClusterId,
} from "@/components/manager/manager-settings-cluster";
import {
  MANAGER_TOP_BAR_CLASS,
  MANAGER_TOP_BAR_EDGE_INSET_CLASS,
  MANAGER_TOP_BAR_MENU_RAIL_RESERVE_CLASS,
  MANAGER_TOP_BAR_ROW_CLASS,
} from "@/components/manager/manager-top-bar-nav-styles";
import { cn } from "@/lib/utils";

import { managerTabPath } from "@/lib/manager-tab-routes";
import { useDesignSurface, useSurfaceLayout } from "@/contexts/DesignSurfaceContext";
import { useTeam } from "@/contexts/TeamContext";
import { useTeamPermission } from "@/hooks/use-team-permission";
import { explicitAppShellNavLayout, homeTabManagerId, resolveAppHomeTab } from "@/lib/design-surface/app-shell-nav";

/** Same sticky mega menu + footer as the main Index shell (no global site selector). */
export function ManagerEmbeddedPageChrome({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const { design, loaded, loadError } = useDesignSurface();
  const topNav = explicitAppShellNavLayout(design) === "top";
  const { loading: teamLoading } = useTeam();
  const { canRead } = useTeamPermission();
  const appShell = useSurfaceLayout("app.shell").shell;
  const [managerDashboardCluster, setManagerDashboardCluster] = useState<ManagerSettingsClusterId>(() =>
    readStoredManagerSettingsCluster(),
  );

  const onManagerTabChange = useCallback(
    (tab: string) => {
      navigate(managerTabPath(tab));
    },
    [navigate],
  );

  const onManagerDashboardClusterChange = useCallback((id: ManagerSettingsClusterId) => {
    setManagerDashboardCluster(id);
    writeStoredManagerSettingsCluster(id);
  }, []);

  const onDashboardBrandClick = useCallback(() => {
    writeStoredManagerSettingsCluster("properties");
    onManagerTabChange("dashboard");
  }, [onManagerTabChange]);

  const managerTab =
    teamLoading || (!loaded && !loadError)
      ? "organic-reporting"
      : homeTabManagerId(resolveAppHomeTab(appShell, canRead));

  return (
    <ManagerErrorLogProvider>
      <ManagerSeedWorkspaceProvider>
        <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-background">
          <div
            data-neo-pulse-manager-sticky-nav
            className={cn(
              "sticky top-0 z-50",
              MANAGER_TOP_BAR_ROW_CLASS,
              MANAGER_TOP_BAR_CLASS,
              "text-foreground shadow-none",
            )}
          >
            <div
              className={cn(
                "flex h-9 min-h-9 items-center gap-2 overflow-hidden self-center",
                MANAGER_TOP_BAR_EDGE_INSET_CLASS,
                MANAGER_TOP_BAR_MENU_RAIL_RESERVE_CLASS,
              )}
            >
              <div className="flex shrink-0 items-center">
                <NeoPulseAppBrand variant="default" showVersion onClick={onDashboardBrandClick} />
              </div>
              <div className={cn("flex min-w-0 items-center overflow-x-auto", topNav && "flex-1")}>
                <ManagerMegaMenuNav
                  managerTab={managerTab}
                  onManagerTabChange={onManagerTabChange}
                  variant="embedded"
                  dashboardCluster={managerDashboardCluster}
                  onDashboardClusterChange={onManagerDashboardClusterChange}
                />
              </div>
              <LoggedInAsSelect />
            </div>
          </div>

          <div className="flex h-0 min-h-0 w-full max-h-full flex-1 flex-col overflow-x-hidden overscroll-y-contain px-[10%]">
            {children}
          </div>

          <ManagerAppFooter
            onTabChange={onManagerTabChange}
            onDashboardBrandClick={onDashboardBrandClick}
          />
        </div>
      </ManagerSeedWorkspaceProvider>
    </ManagerErrorLogProvider>
  );
}
