import { useEffect, useRef, type CSSProperties, type ReactElement, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ChevronRight, Download, Sparkles, Trash2, X } from "lucide-react";
import { useAgentRunsContext } from "@/contexts/use-agent-runs-context";
import { useTaskManagerOptional } from "@/contexts/task-manager-context";
import { cn } from "@/lib/utils";
import { usePulseAssistSidebarResize } from "@/hooks/use-pulse-assist-sidebar-resize";
import { NEO_PULSE_ASSIST_LABEL } from "./PulseAssistBrandTitle";
import { PulseAssistLauncherBrand } from "./PulseAssistLauncherBrand";
import { TaskManagerLauncherBrand } from "@/components/task-manager/TaskManagerLauncherBrand";
import { PulseAssistSidebarResizeHandle } from "./PulseAssistSidebarResizeHandle";
import { PulseAssistClock } from "./PulseAssistClock";
import { PulseAssistHeaderActionsProvider } from "./pulse-assist-header-actions";
import { usePulseAssistHeaderActions } from "./pulse-assist-header-actions-context";
import type { PulseAssistLayout } from "./PulseAssistRoot";
import { type SidebarPanel } from "@/lib/pulse-assist/storage";
import "./pulse-assist-theme.css";

const HEADER_ICON_CHIP =
  "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-zinc-900 text-zinc-300 transition-colors hover:bg-zinc-800 hover:text-white";

const CANDY_PANEL_PILL =
  "inline-flex h-8 shrink-0 items-center rounded-full px-2.5 text-base font-medium transition-colors";

type PulseAssistSidebarShellProps = {
  layout?: PulseAssistLayout;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  panel: SidebarPanel;
  onPanelChange: (panel: SidebarPanel) => void;
  children: ReactNode;
};

function MobileAssistCircle({ onOpen }: { onOpen: () => void }): ReactElement | null {
  if (typeof document === "undefined") return null;
  return createPortal(
    <button
      type="button"
      className="pulse-assist-mobile-circle"
      onClick={onOpen}
      aria-label={`Open ${NEO_PULSE_ASSIST_LABEL}`}
      aria-controls="neo-pulse-sidebar-panel"
      style={{
        position: "fixed",
        right: "16px",
        bottom: "24px",
        zIndex: 2147483000,
        width: "56px",
        height: "56px",
        margin: 0,
        padding: 0,
        border: "none",
        borderRadius: "50%",
        background: "#000",
        color: "#4ade80",
        boxShadow: "0 4px 24px rgba(0,0,0,0.45)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Sparkles className="pulse-assist-mobile-circle__icon" aria-hidden width={26} height={26} />
    </button>,
    document.body,
  );
}

function ShortcutLaunchers({
  docked,
  onOpenTasks,
  onOpenAssist,
  tasksHasRunning = false,
  tasksShowDone = false,
}: {
  docked: boolean;
  onOpenTasks: () => void;
  onOpenAssist: () => void;
  tasksHasRunning?: boolean;
  tasksShowDone?: boolean;
}): ReactElement {
  const launcherClass = cn("pulse-assist-launcher", docked && "pulse-assist-launcher--docked");

  const tasksButton = (
    <button type="button"
      onClick={onOpenTasks}
      className={launcherClass}
      aria-label="Open Task Manager"
      aria-expanded={false}
      aria-controls="neo-pulse-sidebar-panel"
    >
      <TaskManagerLauncherBrand hasRunning={tasksHasRunning} showDone={tasksShowDone} />
    </button>
  );

  const assistButton = (
    <button type="button"
      onClick={onOpenAssist}
      className={launcherClass}
      aria-label={`Open ${NEO_PULSE_ASSIST_LABEL}`}
      aria-expanded={false}
      aria-controls="neo-pulse-sidebar-panel"
    >
      <PulseAssistLauncherBrand />
    </button>
  );

  if (docked) {
    return (
      <aside className="pulse-assist-shortcut-rail" aria-label="Sidebar shortcuts">
        {tasksButton}
        {assistButton}
      </aside>
    );
  }

  return (
    <>
      {tasksButton}
      {assistButton}
    </>
  );
}

export function PulseAssistSidebarShell({
  layout = "overlay",
  open,
  onOpenChange,
  panel,
  onPanelChange,
  children,
}: PulseAssistSidebarShellProps): ReactElement {
  const panelRef = useRef<HTMLDivElement>(null);
  const { width, isResizing, isMobile, handleProps } = usePulseAssistSidebarResize(open);
  const panelLabel =
    panel === "tasks" ? "Tasks" : NEO_PULSE_ASSIST_LABEL;
  const { clearHistory } = useAgentRunsContext();
  const taskManager = useTaskManagerOptional();
  const tasksHasRunning = Boolean(taskManager?.hasRunning);
  const tasksShowDone = Boolean(!tasksHasRunning && taskManager?.latestTerminal?.status === "done");
  const clearingTasks = useRef(false);
  const docked = layout === "docked";
  const useDockedChrome = docked && !isMobile;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && open) onOpenChange(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, onOpenChange]);

  useEffect(() => {
    if (useDockedChrome) return;
    document.documentElement.classList.toggle("pulse-assist-scroll-lock", open);
    document.body.classList.toggle("pulse-assist-scroll-lock", open);
    return () => {
      document.documentElement.classList.remove("pulse-assist-scroll-lock");
      document.body.classList.remove("pulse-assist-scroll-lock");
    };
  }, [open, useDockedChrome]);

  useEffect(() => {
    document.documentElement.style.setProperty("--neo-pulse-assist-panel-width", "0px");
    return () => {
      document.documentElement.style.setProperty("--neo-pulse-assist-panel-width", "0px");
    };
  }, []);

  useEffect(() => {
    const el = panelRef.current;
    if (!el) return;
    const shouldInert = useDockedChrome ? false : !open;
    if (shouldInert && el.contains(document.activeElement)) {
      (document.activeElement as HTMLElement | null)?.blur();
    }
    el.inert = shouldInert;
  }, [open, useDockedChrome]);

  const openPanel = (next: SidebarPanel) => {
    onPanelChange(next);
    onOpenChange(true);
  };

  return (
    <PulseAssistHeaderActionsProvider>
    <div
      className={cn(
        "fai-sidebar-root fai-sidebar-root--right pulse-assist-root",
        useDockedChrome && "pulse-assist-root--docked",
        open && "fai-sidebar-root--open pulse-assist-root--open",
        isResizing && "pulse-assist-root--resizing",
      )}
      style={{ "--fai-sidebar-width": `${width}px` } as CSSProperties}
    >
      {!open ? <MobileAssistCircle onOpen={() => openPanel("assist")} /> : null}
      {!open && !isMobile ? (
        <ShortcutLaunchers
          docked={useDockedChrome}
          onOpenTasks={() => openPanel("tasks")}
          onOpenAssist={() => openPanel("assist")}
          tasksHasRunning={tasksHasRunning}
          tasksShowDone={tasksShowDone}
        />
      ) : null}

      <div
        id="neo-pulse-sidebar-panel"
        ref={panelRef}
        className={cn("fai-sidebar-panel pulse-assist-panel", open && "fai-sidebar-panel--open")}
        role="dialog"
        aria-modal="true"
        aria-label={panelLabel}
      >
        {open && !isMobile ? <PulseAssistSidebarResizeHandle {...handleProps} /> : null}
        {open ? (
          <header className="pulse-assist-drawer-header flex h-14 shrink-0 items-center justify-between gap-2 border-b border-zinc-900 bg-black px-4">
            <div className="flex min-w-0 items-center gap-2 overflow-hidden">
              <div className="flex min-w-0 items-center gap-1.5" role="tablist" aria-label="Sidebar panel">
                <button
                  type="button"
                  role="tab"
                  aria-selected={panel === "assist"}
                  className={cn(
                    CANDY_PANEL_PILL,
                    panel === "assist"
                      ? "bg-zinc-600 text-white"
                      : "bg-zinc-900 text-zinc-300 hover:bg-zinc-800 hover:text-white",
                  )}
                  onClick={() => onPanelChange("assist")}
                >
                  Assist
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={panel === "tasks"}
                  className={cn(
                    CANDY_PANEL_PILL,
                    panel === "tasks"
                      ? "bg-zinc-600 text-white"
                      : "bg-zinc-900 text-zinc-300 hover:bg-zinc-800 hover:text-white",
                  )}
                  onClick={() => onPanelChange("tasks")}
                >
                  Tasks
                </button>
              </div>
            </div>
            <SidebarIconCluster
              panel={panel}
              isMobile={isMobile}
              onClose={() => onOpenChange(false)}
              onClearTasks={() => {
                if (clearingTasks.current) return;
                clearingTasks.current = true;
                taskManager?.clearAllTasks();
                void clearHistory().finally(() => {
                  clearingTasks.current = false;
                });
              }}
            />
          </header>
        ) : null}
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {open ? children : null}
        </div>
        {open && !isMobile ? (
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            title="Collapse sidebar"
            aria-label="Collapse sidebar"
            className="pulse-assist-panel-close-tab absolute right-full top-1/2 z-40 flex h-11 w-4 -translate-y-1/2 items-center justify-center rounded-l-md border border-r-0 border-white/10 bg-zinc-900/95 text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-white"
          >
            <ChevronRight className="h-3.5 w-3.5" aria-hidden />
          </button>
        ) : null}
      </div>
    </div>
    </PulseAssistHeaderActionsProvider>
  );
}

/** Clock, help, download, and clear. Same four slots on Assist and Tasks. */
function SidebarIconCluster({
  panel,
  isMobile,
  onClose,
  onClearTasks,
}: {
  panel: SidebarPanel;
  isMobile: boolean;
  onClose: () => void;
  onClearTasks: () => void;
}): ReactElement {
  const actions = usePulseAssistHeaderActions();

  return (
    <div className="pulse-assist-drawer-header__actions flex h-8 shrink-0 items-center gap-1.5">
      <PulseAssistClock className="shrink-0" />
      <button
        type="button"
        className={HEADER_ICON_CHIP}
        aria-label="Download debug log"
        title="Download debug log"
        onClick={() => actions?.get().downloadDebug()}
      >
        <Download className="h-4 w-4" aria-hidden />
      </button>
      <button
        type="button"
        className={HEADER_ICON_CHIP}
        aria-label={panel === "tasks" ? "Delete all tasks" : "Clear chat history"}
        title={panel === "tasks" ? "Delete all tasks" : "Clear chat history"}
        onClick={() => {
          if (panel === "tasks") {
            onClearTasks();
            return;
          }
          actions?.get().clearChat();
        }}
      >
        <Trash2 className="h-4 w-4" aria-hidden />
      </button>
      {isMobile ? (
        <button
          type="button"
          className={HEADER_ICON_CHIP}
          onClick={onClose}
          aria-label="Close sidebar"
          title="Close sidebar"
        >
          <X className="h-4 w-4" aria-hidden />
        </button>
      ) : null}
    </div>
  );
}
