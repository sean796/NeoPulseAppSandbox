import type { ReactNode } from "react";
import {
  LEFT_DOCK_DEFAULT_WIDTH,
  useOverviewSitemapLeftDockWidth,
} from "@/components/overview/studio/use-overview-sitemap-left-dock-width";
import { cn } from "@/lib/utils";

/** Row 4 selection / count label (Creator Studio + Task Manager). */
export const STUDIO_DOCK_ROW4_COUNT_CLASS =
  "whitespace-nowrap text-xs font-medium tabular-nums text-zinc-400";

/** Row 4 primary action button (Gen all / New task / Delete). */
export const STUDIO_DOCK_ROW4_BTN_CLASS =
  "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-none border border-white/15 bg-zinc-900 px-2.5 text-xs font-semibold text-zinc-200 transition-colors hover:border-white/30 hover:bg-zinc-800 hover:text-white disabled:cursor-not-allowed disabled:opacity-45";

export type StudioLeftDockFrameProps = {
  /** Accessible name for the aside. */
  ariaLabel: string;
  /** Optional localStorage key for dock width persistence. */
  widthStorageKey?: string;
  /** Row 1: scope / sitemap selector strip (h-11). */
  row1: ReactNode;
  /** Row 2: search strip. */
  row2: ReactNode;
  /** Row 3: menus strip (Filter / Sort). Null hides the row. */
  row3?: ReactNode | null;
  /** Row 4: selection count + primary action. */
  row4: ReactNode;
  /** Optional banner between row 4 and the list. */
  banner?: ReactNode | null;
  /** Scrollable list body. */
  children: ReactNode;
  /** Click empty space in the scrollable list body (deselect active item). */
  onEmptyAreaClick?: () => void;
  className?: string;
};

/**
 * Exact Creator Studio left dock chrome:
 * 4 header rows, scroll body, right-edge resize handle.
 */
export function StudioLeftDockFrame({
  ariaLabel,
  widthStorageKey,
  row1,
  row2,
  row3,
  row4,
  banner,
  children,
  onEmptyAreaClick,
  className,
}: StudioLeftDockFrameProps) {
  const {
    dockWidth,
    isResizing,
    finishResize,
    onResizePointerDown,
    onResizePointerMove,
    onResizePointerUp,
  } = useOverviewSitemapLeftDockWidth(widthStorageKey);

  return (
    <aside
      aria-label={ariaLabel}
      style={{ width: `${dockWidth}px` }}
      className={cn(
        "relative flex h-full min-h-0 shrink-0 flex-col border-r border-white/5 bg-black font-sans text-base text-white",
        className,
      )}
    >
      <div className="flex h-11 shrink-0 items-center gap-2 border-b border-zinc-800 bg-ui-field px-2.5">
        <div className="flex min-h-8 w-[30%] min-w-0 shrink-0 items-center">{row1}</div>
        <div className="flex min-h-8 min-w-0 flex-[0_0_70%] items-center">{row2}</div>
      </div>

      {row3 != null ? (
        <div className="flex h-10 shrink-0 items-center gap-1.5 border-b border-zinc-800 bg-zinc-950/80 px-2.5">
          {row3}
        </div>
      ) : null}

      <div className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-zinc-800 bg-black px-3">
        {row4}
      </div>

      {banner ?? null}

      <div
        className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden"
        onClick={(e) => {
          if (e.target === e.currentTarget) onEmptyAreaClick?.();
        }}
      >
        {children}
      </div>

      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize list"
        onPointerDown={onResizePointerDown}
        onPointerMove={onResizePointerMove}
        onPointerUp={onResizePointerUp}
        onPointerCancel={onResizePointerUp}
        onDoubleClick={() => finishResize(LEFT_DOCK_DEFAULT_WIDTH)}
        className={cn(
          "absolute inset-y-0 -right-1 z-20 w-2 cursor-ew-resize touch-none transition-colors hover:bg-primary/40",
          isResizing && "bg-primary/60",
        )}
      />
    </aside>
  );
}
