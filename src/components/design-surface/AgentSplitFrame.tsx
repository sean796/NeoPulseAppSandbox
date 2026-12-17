import type { ReactNode } from "react";
import { useSurfaceLayout } from "@/contexts/DesignSurfaceContext";
import type { SurfaceId } from "@/lib/design-surface/design-surface-widgets";
import { cn } from "@/lib/utils";

export type AgentSplitFrameProps = {
  surfaceId: SurfaceId;
  dock: ReactNode;
  main: ReactNode;
  className?: string;
  /** Drop the dock for this render. Used when another surface asks to hide it. */
  hideDock?: boolean;
};

/**
 * Agent-controlled split-pane shell wrapper (dock width, dock side, hidden dock, pane order).
 * Zero builder chrome and zero layout shift.
 */
export function AgentSplitFrame({ surfaceId, dock, main, className, hideDock = false }: AgentSplitFrameProps) {
  const layout = useSurfaceLayout(surfaceId);
  const shell = layout.shell;
  const dockSide = shell?.dockSide ?? "left";
  const dockWidth = typeof shell?.dockWidth === "number" ? shell.dockWidth : undefined;
  const reverse = dockSide === "right" || shell?.paneOrder === "main-first";

  const dockNode =
    hideDock || dockSide === "hidden" ? null : dockWidth ? (
      <div
        data-agent-dock={surfaceId}
        className="agent-split-dock flex h-full min-h-0 shrink-0 flex-col"
        style={{
          ["--agent-dock-width" as string]: `${dockWidth}px`,
          minWidth: `${dockWidth}px`,
          width: "max-content",
        }}
      >
        {dock}
      </div>
    ) : (
      dock
    );

  return (
    <div
      data-agent-surface={surfaceId}
      className={cn(
        "flex h-full min-h-0 w-full flex-1 overflow-hidden",
        reverse ? "flex-row-reverse" : "flex-row",
        className,
      )}
    >
      {dockNode}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">{main}</div>
    </div>
  );
}
