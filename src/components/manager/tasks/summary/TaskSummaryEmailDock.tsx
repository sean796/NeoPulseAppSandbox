import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { BULK_HEADER_FIELD } from "@/components/keyword-research/bulk/bulk-workspace-header-styles";
import type { TaskSummaryEmailDraft } from "@/lib/task-summary-email/task-summary-email-types";
import type { TeamMember } from "@/lib/teams-types";
import { cn } from "@/lib/utils";
import { Button, Input } from "@/ui";

const DRAWER_WIDTH_STORAGE_KEY = "neo-pulse-summary-settings-drawer-width:v1";
const DEFAULT_DRAWER_WIDTH = 400;
const MIN_DRAWER_WIDTH = 320;
const MAX_DRAWER_WIDTH = 720;

function readInitialDrawerWidth(): number {
  if (typeof window === "undefined") return DEFAULT_DRAWER_WIDTH;
  try {
    const raw = window.localStorage.getItem(DRAWER_WIDTH_STORAGE_KEY);
    if (!raw) return DEFAULT_DRAWER_WIDTH;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return DEFAULT_DRAWER_WIDTH;
    return Math.min(MAX_DRAWER_WIDTH, Math.max(MIN_DRAWER_WIDTH, Math.round(parsed)));
  } catch {
    return DEFAULT_DRAWER_WIDTH;
  }
}

export type TaskSummaryEmailDockProps = {
  open: boolean;
  onClose: () => void;
  draft: TaskSummaryEmailDraft;
  members: TeamMember[];
  onChange: (next: TaskSummaryEmailDraft) => void;
  onSaveDeliveryDefaults: () => void;
  onSend: () => void;
  sendDisabled?: boolean;
  sendBusy?: boolean;
  statusLine: string;
};

export function TaskSummaryEmailDock({
  open,
  onClose,
  draft,
  members,
  onChange,
  onSaveDeliveryDefaults,
  onSend,
  sendDisabled = false,
  sendBusy = false,
  statusLine,
}: TaskSummaryEmailDockProps): React.ReactElement | null {
  const [drawerWidth, setDrawerWidth] = useState<number>(readInitialDrawerWidth);
  const [isResizing, setIsResizing] = useState(false);
  const dragStartRef = useRef<{ x: number; startWidth: number } | null>(null);
  const widthRef = useRef(drawerWidth);
  widthRef.current = drawerWidth;

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!isResizing) return;
    const onMouseMove = (e: MouseEvent) => {
      const start = dragStartRef.current;
      if (!start) return;
      const maxAllowed = Math.min(MAX_DRAWER_WIDTH, Math.floor(window.innerWidth * 0.92));
      const next = Math.min(maxAllowed, Math.max(MIN_DRAWER_WIDTH, start.startWidth + (e.clientX - start.x)));
      setDrawerWidth(next);
    };
    const onMouseUp = () => {
      setIsResizing(false);
      dragStartRef.current = null;
      try {
        window.localStorage.setItem(DRAWER_WIDTH_STORAGE_KEY, String(widthRef.current));
      } catch {
        // ignore storage errors
      }
    };
    document.body.style.userSelect = "none";
    document.body.style.cursor = "col-resize";
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    return () => {
      document.body.style.userSelect = "";
      document.body.style.cursor = "";
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };
  }, [isResizing]);

  if (typeof document === "undefined") return null;

  const humanMembers = members.filter((m) => !m.isBot && m.email.trim());

  const patch = (partial: Partial<TaskSummaryEmailDraft>) =>
    onChange({ ...draft, ...partial });

  const appendEmail = (field: "to" | "cc" | "bcc", email: string) => {
    const current = draft.delivery[field]
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    if (current.includes(email)) return;
    patch({
      delivery: {
        ...draft.delivery,
        [field]: [...current, email].join(", "),
      },
    });
  };

  return createPortal(
    <aside
      role="dialog"
      aria-label="Email settings"
      aria-hidden={!open}
      style={{ width: `${drawerWidth}px` }}
      className={cn(
        "fixed bottom-12 left-0 top-[var(--neo-pulse-manager-sticky-nav-height,4.25rem)] z-[80] flex max-w-[92vw] flex-col overflow-hidden border-r border-white/10 bg-[hsl(0_0%_6%)] text-base text-foreground shadow-[8px_0_32px_rgba(0,0,0,0.55)]",
        !isResizing && "transition-[transform,opacity] duration-200 ease-out",
        open ? "translate-x-0 opacity-100" : "pointer-events-none invisible -translate-x-full opacity-0",
      )}
    >
      <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-white/10 bg-black px-3">
        <span className="truncate text-base font-semibold text-white">Email settings</span>
        <Button
          type="button"
          size="icon"
          variant="tool"
          icon={X}
          aria-label="Close email settings"
          onClick={onClose}
        />
      </div>

      <div className="neo-pulse-manager-tab-scroll flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overflow-x-hidden bg-black p-3">
        <section className="flex flex-col gap-2">
          <Input
            value={draft.delivery.to}
            onChange={(e) => patch({ delivery: { ...draft.delivery, to: e.target.value } })}
            placeholder="To"
            className={BULK_HEADER_FIELD}
            aria-label="To"
          />
          <Input
            value={draft.delivery.cc}
            onChange={(e) => patch({ delivery: { ...draft.delivery, cc: e.target.value } })}
            placeholder="CC"
            className={BULK_HEADER_FIELD}
            aria-label="CC"
          />
          <Input
            value={draft.delivery.bcc}
            onChange={(e) => patch({ delivery: { ...draft.delivery, bcc: e.target.value } })}
            placeholder="BCC"
            className={BULK_HEADER_FIELD}
            aria-label="BCC"
          />
          <Button
            type="button"
            variant="run"
            disabled={sendDisabled || sendBusy}
            onClick={onSend}
          >
            {sendBusy ? "Sending…" : "Send"}
          </Button>
          <Input
            value={draft.delivery.replyTo}
            onChange={(e) => patch({ delivery: { ...draft.delivery, replyTo: e.target.value } })}
            placeholder="Reply-To"
            className={BULK_HEADER_FIELD}
            aria-label="Reply-To"
          />
          <Input
            value={draft.subject}
            onChange={(e) => patch({ subject: e.target.value })}
            placeholder="Subject"
            className={BULK_HEADER_FIELD}
            aria-label="Subject"
          />
          <Input
            value={draft.hubCtaUrl ?? ""}
            onChange={(e) => patch({ hubCtaUrl: e.target.value })}
            placeholder="Pulse Hub CTA URL (https://pulse.neodigital.ca)"
            className={BULK_HEADER_FIELD}
            aria-label="Pulse Hub CTA URL"
          />
          <div className="flex flex-wrap gap-1.5">
            {humanMembers.map((member) => (
              <Button
                key={member.userId}
                type="button"
                variant="quiet"
                onClick={() => appendEmail("to", member.email.trim())}
              >
                {member.displayName || member.email}
              </Button>
            ))}
          </div>
          <Button type="button" variant="quiet" onClick={onSaveDeliveryDefaults}>
            Save delivery defaults
          </Button>
          <p role="status" className="min-h-6 break-words text-base text-muted-foreground">
            {statusLine}
          </p>
        </section>
      </div>

      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize email settings drawer"
        onMouseDown={(e) => {
          e.preventDefault();
          dragStartRef.current = { x: e.clientX, startWidth: widthRef.current };
          setIsResizing(true);
        }}
        className="absolute inset-y-0 right-0 z-10 w-1.5 cursor-col-resize bg-transparent transition-colors hover:bg-primary/50"
      />
    </aside>,
    document.body,
  );
}
