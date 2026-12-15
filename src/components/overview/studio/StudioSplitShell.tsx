import type { ReactNode } from "react";
import { ContentOptimizerSplashOverlay } from "@/components/overview/studio/ContentOptimizerSplashOverlay";
import { AgentSplitFrame } from "@/components/design-surface/AgentSplitFrame";
import type { SurfaceId } from "@/lib/design-surface/design-surface-widgets";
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
  /** Optional design-surface id so agents can control dock width, dock side, and pane order. */
  surfaceId?: SurfaceId;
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
  surfaceId,
  className,
}: StudioSplitShellProps) {
  const mainPane = (
    <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-ui-field">
      <ContentOptimizerSplashOverlay
        visible={splashVisible}
        statusText={splashStatusText}
        statusVisual={splashStatusVisual}
      />
      <div
        className={cn(
          "flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-ui-field",
          splashVisible && "invisible pointer-events-none",
        )}
      >
        {main}
      </div>
    </div>
  );

  return (
    <div
      className={cn(
        OVERVIEW_TAB_TYPO_CLASS,
        CONTENT_OPTIMIZER_SQUARE_CONTROLS_CLASS,
        "flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden bg-ui-field",
        className,
      )}
    >
      {surfaceId ? (
        <AgentSplitFrame surfaceId={surfaceId} dock={dockNode} main={mainPane} className="bg-ui-field" />
      ) : (
        <div className="flex h-full min-h-0 w-full flex-1 flex-row overflow-hidden bg-ui-field">
          {dockNode}
          {mainPane}
        </div>
      )}
    </div>
  );
}
