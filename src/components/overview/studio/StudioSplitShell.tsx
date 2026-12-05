import type { ReactNode } from "react";
import { ContentOptimizerSplashOverlay } from "@/components/overview/studio/ContentOptimizerSplashOverlay";
import {
  CONTENT_OPTIMIZER_SQUARE_CONTROLS_CLASS,
  OVERVIEW_TAB_TYPO_CLASS,
} from "@/components/overview/overview-tab/overview-tab-content-constants";
import type { BulkSplashVisualKind } from "@/lib/bulk/bulk-splash-status-agent";
import { cn } from "@/lib/utils";

export type StudioSplitShellProps = {
  /** Left column (dock). */
  dockNode: ReactNode;
  /** Right column: canvas or revisions (direct flex-1 child). */
  main: ReactNode;
  splashVisible?: boolean;
  splashStatusText?: string;
  splashStatusVisual?: BulkSplashVisualKind;
  className?: string;
};

/**
 * Exact Creator Studio outer split-pane shell.
 * Used by OverviewStudioTabShell and Task Manager TasksShell.
 */
export function StudioSplitShell({
  dockNode,
  main,
  splashVisible = false,
  splashStatusText,
  splashStatusVisual,
  className,
}: StudioSplitShellProps) {
  return (
    <div
      className={cn(
        OVERVIEW_TAB_TYPO_CLASS,
        CONTENT_OPTIMIZER_SQUARE_CONTROLS_CLASS,
        "flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden bg-background",
        className,
      )}
    >
      <div className="flex h-full min-h-0 w-full flex-1 flex-row overflow-hidden bg-black">
        {dockNode}
        <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-black">
          <ContentOptimizerSplashOverlay
            visible={splashVisible}
            statusText={splashStatusText}
            statusVisual={splashStatusVisual}
          />
          <div
            className={cn(
              "flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden",
              splashVisible && "invisible pointer-events-none",
            )}
          >
            {main}
          </div>
        </div>
      </div>
    </div>
  );
}
