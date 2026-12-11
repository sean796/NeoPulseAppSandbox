import type { ReactNode } from "react";
import { OverviewSitemapLeftDock } from "@/components/overview/studio/OverviewSitemapLeftDock";
import type { OverviewSitemapLeftDockProps } from "@/components/overview/studio/overview-sitemap-left-dock-types";
import { StudioSplitShell } from "@/components/overview/studio/StudioSplitShell";
import type { BulkSplashVisualKind } from "@/lib/bulk/bulk-splash-status-agent";

export type OverviewStudioTabShellProps = {
  dock: OverviewSitemapLeftDockProps;
  /** Right column: canvas or revisions (direct flex-1 child, OPT parity). */
  main: ReactNode;
  splashVisible?: boolean;
  splashStatusText?: string;
  splashStatusVisual?: BulkSplashVisualKind;
};

export function OverviewStudioTabShell({
  dock,
  main,
  splashVisible = false,
  splashStatusText,
  splashStatusVisual,
}: OverviewStudioTabShellProps) {
  return (
    <StudioSplitShell
      surfaceId="studio.optimizer"
      dockNode={<OverviewSitemapLeftDock {...dock} />}
      main={main}
      splashVisible={splashVisible}
      splashStatusText={splashStatusText}
      splashStatusVisual={splashStatusVisual}
    />
  );
}
