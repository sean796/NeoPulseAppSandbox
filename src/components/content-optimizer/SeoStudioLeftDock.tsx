import { useCallback, useEffect, useRef, useState } from "react";
import type React from "react";
import { FileDown, Search, X } from "lucide-react";
import { WorkspacePill } from "@/components/shared/WorkspacePill";
import { PulseEngineInspectorPanel } from "@/components/pulse-assist/PulseEngineInspectorPanel";
import { useDetailsDock } from "@/components/pulse-assist/details-dock-context";
import { cn } from "@/lib/utils";
import { Button } from "@/ui";

type SeoStudioTab = "seo" | "details";

const RAIL: Array<{ id: SeoStudioTab; label: string; icon: typeof Search }> = [
  { id: "seo", label: "SEO", icon: Search },
  { id: "details", label: "Details", icon: FileDown },
];

const SEO_DOCK_WIDTH_KEY = "neo-pulse:seo-studio-left-dock-width:v1";
const SEO_DOCK_DEFAULT_WIDTH = 720;
const SEO_DOCK_MIN_WIDTH = 420;
const SEO_DOCK_MAX_WIDTH = 1100;

function clampSeoDockWidth(width: number): number {
  const maxByViewport =
    typeof window !== "undefined"
      ? Math.max(SEO_DOCK_MIN_WIDTH, Math.min(SEO_DOCK_MAX_WIDTH, window.innerWidth - 280))
      : SEO_DOCK_MAX_WIDTH;
  return Math.round(Math.min(maxByViewport, Math.max(SEO_DOCK_MIN_WIDTH, width)));
}

function readSeoDockWidth(): number {
  if (typeof window === "undefined") return SEO_DOCK_DEFAULT_WIDTH;
  try {
    const raw = window.localStorage.getItem(SEO_DOCK_WIDTH_KEY);
    if (!raw) return SEO_DOCK_DEFAULT_WIDTH;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return SEO_DOCK_DEFAULT_WIDTH;
    return clampSeoDockWidth(parsed);
  } catch {
    return SEO_DOCK_DEFAULT_WIDTH;
  }
}

/** Left rail for the Content Optimizer, same pattern as Image Studio. */
export function SeoStudioLeftDock() {
  const [tab, setTab] = useState<SeoStudioTab>("seo");
  const [open, setOpen] = useState(false);
  const [dockWidth, setDockWidth] = useState<number>(readSeoDockWidth);
  const [isResizing, setIsResizing] = useState(false);
  const drawerRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ startX: number; startWidth: number } | null>(null);
  const dock = useDetailsDock();
  const setStudioOpen = dock?.setStudioOpen;

  useEffect(() => {
    const el = drawerRef.current;
    if (!el) return;
    if (!open && el.contains(document.activeElement)) {
      (document.activeElement as HTMLElement | null)?.blur();
    }
    el.inert = !open;
  }, [open]);

  useEffect(() => {
    setStudioOpen?.(open && tab === "details");
    return () => setStudioOpen?.(false);
  }, [open, setStudioOpen, tab]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && open) setOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  useEffect(() => {
    const onResize = () => setDockWidth((prev) => clampSeoDockWidth(prev));
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useEffect(() => {
    if (!isResizing) return;
    document.body.style.userSelect = "none";
    document.body.style.cursor = "ew-resize";
    return () => {
      document.body.style.userSelect = "";
      document.body.style.cursor = "";
    };
  }, [isResizing]);

  const finishResize = useCallback((nextWidth: number) => {
    const clamped = clampSeoDockWidth(nextWidth);
    setDockWidth(clamped);
    try {
      window.localStorage.setItem(SEO_DOCK_WIDTH_KEY, String(clamped));
    } catch {
      // Ignore storage errors
    }
    setIsResizing(false);
    dragRef.current = null;
  }, []);

  const onResizePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      e.preventDefault();
      dragRef.current = { startX: e.clientX, startWidth: dockWidth };
      setIsResizing(true);
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    [dockWidth],
  );

  const onResizePointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    setDockWidth(clampSeoDockWidth(drag.startWidth + (e.clientX - drag.startX)));
  }, []);

  const onResizePointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const drag = dragRef.current;
      if (!drag) return;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      finishResize(drag.startWidth + (e.clientX - drag.startX));
    },
    [finishResize],
  );

  const openTab = (next: SeoStudioTab) => {
    if (open && tab === next) {
      setOpen(false);
      return;
    }
    setTab(next);
    setOpen(true);
  };

  return (
    <div className="relative flex h-full w-20 shrink-0 select-none text-base">
      <aside
        aria-label="SEO studio"
        className="z-20 flex h-full w-20 flex-col items-center justify-center gap-3 border-r border-white/10 bg-zinc-950"
      >
        {RAIL.map((item) => {
          const selected = open && tab === item.id;
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={selected}
              aria-label={`Open ${item.label}`}
              aria-expanded={selected}
              onClick={() => openTab(item.id)}
              className={cn(
                "flex min-h-[4.5rem] w-full flex-col items-center justify-center gap-2.5 bg-transparent px-1 py-3 text-base text-zinc-400",
                "hover:bg-white/5 hover:text-primary",
                selected && "bg-white/5 text-primary",
              )}
            >
              <Icon className="h-7 w-7 shrink-0" aria-hidden />
              <span className="whitespace-nowrap leading-none">{item.label}</span>
            </button>
          );
        })}
      </aside>

      <div
        ref={drawerRef}
        role="dialog"
        aria-modal="false"
        aria-label="SEO studio"
        style={{ width: dockWidth }}
        className={cn(
          "absolute inset-y-0 left-0 z-40 flex max-w-[92vw] flex-col bg-[hsl(0_0%_6%)] text-foreground shadow-[8px_0_32px_rgba(0,0,0,0.55)]",
          !isResizing && "transition-[transform,opacity] duration-200 ease-out",
          open
            ? "pointer-events-auto visible translate-x-0 opacity-100"
            : "pointer-events-none invisible -translate-x-full opacity-0",
        )}
      >
        <div role="tablist" aria-label="SEO studio sections" className="flex h-8 shrink-0 items-center gap-1 bg-black px-1">
          {RAIL.map((item) => (
            <WorkspacePill
              key={item.id}
              label={item.label}
              active={tab === item.id}
              square
              className="h-8 w-auto min-w-0 flex-1 px-2"
              onClick={() => setTab(item.id)}
            />
          ))}
          <Button size="icon" icon={X} variant="quiet" onClick={() => setOpen(false)} aria-label="Close sidebar" />
        </div>
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {tab === "seo" ? (
            <PulseEngineInspectorPanel />
          ) : (
            <div ref={dock?.setTarget} className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-black" />
          )}
        </div>

        {open ? (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize SEO sidebar"
            title="Drag to resize"
            onPointerDown={onResizePointerDown}
            onPointerMove={onResizePointerMove}
            onPointerUp={onResizePointerUp}
            onPointerCancel={onResizePointerUp}
            onDoubleClick={() => finishResize(SEO_DOCK_DEFAULT_WIDTH)}
            className={cn(
              "absolute inset-y-0 -right-1 z-50 w-2 cursor-ew-resize touch-none transition-colors hover:bg-primary/40",
              isResizing && "bg-primary/60",
            )}
          />
        ) : null}
      </div>
    </div>
  );
}
