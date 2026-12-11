import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, ChevronLeft } from "lucide-react";

const DEFAULT_WIDTH = 620;
const MIN_WIDTH = 560;
const MAX_WIDTH = 820;

export function PropertySideDrawer({
  open,
  onClose,
  title,
  badge,
  badgeClassName,
  headerAction,
  contentKey,
  bleed = false,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  badge?: string;
  badgeClassName?: string;
  headerAction?: ReactNode;
  contentKey?: string;
  /** Full-bleed body: no padding, pure black, for splash overlays. */
  bleed?: boolean;
  children: ReactNode;
}) {
  const [drawerWidth, setDrawerWidth] = useState(DEFAULT_WIDTH);
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef<{ x: number; width: number } | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const handleResizeStart = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      dragStartRef.current = { x: e.clientX, width: drawerWidth };
      setDragging(true);
    },
    [drawerWidth],
  );

  const handleResizeMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const start = dragStartRef.current;
    if (!start) return;
    const maxW = Math.min(MAX_WIDTH, window.innerWidth - 48);
    const next = Math.max(MIN_WIDTH, Math.min(maxW, Math.round(start.width + (e.clientX - start.x))));
    setDrawerWidth(next);
  }, []);

  const handleResizeEnd = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return;
    dragStartRef.current = null;
    e.currentTarget.releasePointerCapture(e.pointerId);
    setDragging(false);
  }, []);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <aside
      role="dialog"
      aria-modal="false"
      aria-label={title}
      style={{ width: `${Math.max(drawerWidth, MIN_WIDTH)}px` }}
      className={`fixed bottom-12 left-0 top-[var(--neo-pulse-manager-sticky-nav-height,4.25rem)] z-[80] flex max-w-[92vw] flex-col overflow-visible border-r border-white/10 text-white shadow-[8px_0_32px_rgba(0,0,0,0.55)] animate-profile-fade ${
        bleed ? "bg-black" : "bg-[hsl(0_0%_6%)]"
      } ${dragging ? "select-none" : ""}`}
    >
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={`Resize ${title} drawer`}
        onPointerDown={handleResizeStart}
        onPointerMove={handleResizeMove}
        onPointerUp={handleResizeEnd}
        className="absolute inset-y-0 right-0 z-50 w-2 cursor-col-resize bg-transparent transition-colors hover:bg-primary/40 active:bg-primary/70"
      />

      <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-zinc-900 bg-black px-4">
        <div key={contentKey} className="flex min-w-0 items-center gap-2 overflow-hidden animate-profile-fade">
          <h3 className="truncate text-base font-bold text-white">{title}</h3>
          {badge ? (
            <span
              className={
                badgeClassName ??
                "shrink-0 truncate rounded-full bg-zinc-900 px-2.5 py-0.5 text-base font-medium text-zinc-300"
              }
            >
              {badge}
            </span>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {headerAction}
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-zinc-900 text-zinc-300 transition-colors hover:bg-zinc-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            aria-label={`Close ${title}`}
            title={`Close ${title}`}
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
          </button>
        </div>
      </header>

      {bleed ? (
        <div className="relative min-h-0 flex-1 overflow-hidden bg-black">
          <div key={contentKey} className="h-full animate-profile-fade">
            {children}
          </div>
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3.5">
          <div key={contentKey} className="animate-profile-fade">
            {children}
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={onClose}
        title={`Collapse ${title}`}
        aria-label={`Collapse ${title}`}
        className="absolute left-full top-1/2 z-40 flex h-11 w-4 -translate-y-1/2 items-center justify-center rounded-r-md border border-l-0 border-white/10 bg-zinc-900/95 text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-white"
      >
        <ChevronLeft className="h-3.5 w-3.5" aria-hidden />
      </button>
    </aside>,
    document.body,
  );
}
