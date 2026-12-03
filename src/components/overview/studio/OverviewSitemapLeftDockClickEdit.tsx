import { useEffect, useRef, useState } from "react";
import { Calendar, FileText, Link2 } from "lucide-react";
import { Field } from "@/ui";
import { cn } from "@/lib/utils";

export type DockClickEditKind = "title" | "url" | "display";

type OverviewSitemapLeftDockClickEditProps = {
  kind: DockClickEditKind;
  value: string;
  disabled?: boolean;
  ariaLabel: string;
  onChange: (value: string) => void;
  /** Strike-through for completed task titles. */
  done?: boolean;
};

const KIND = {
  title: {
    label: "Title",
    Icon: FileText,
  },
  url: {
    label: "URL",
    Icon: Link2,
  },
  display: {
    label: "Details",
    Icon: Calendar,
  },
} as const;

function isInternalPromptSlot(value: string): boolean {
  return value.includes("__prompt-slot-");
}

/** Idle = icon + simple label only. Field mounts only after click (except display/read-only). */
export function OverviewSitemapLeftDockClickEdit({
  kind,
  value,
  disabled = false,
  ariaLabel,
  onChange,
  done = false,
}: OverviewSitemapLeftDockClickEditProps) {
  const [editing, setEditing] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const { label, Icon } = KIND[kind];
  const trimmed = value.trim();
  const display =
    trimmed && !(kind === "url" && isInternalPromptSlot(trimmed)) ? trimmed : "";
  const readOnly = kind === "display" || disabled;

  useEffect(() => {
    if (!editing) return;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [editing]);

  if (editing && !readOnly) {
    return (
      <Field
        ref={inputRef}
        type="text"
        size="grow"
        placeholder={label}
        aria-label={ariaLabel}
        value={isInternalPromptSlot(value) ? "" : value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => setEditing(false)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === "Escape") {
            e.preventDefault();
            setEditing(false);
          }
        }}
      />
    );
  }

  return (
    <div
      role={readOnly ? "text" : "button"}
      tabIndex={readOnly ? -1 : 0}
      aria-disabled={readOnly || undefined}
      aria-label={readOnly ? ariaLabel : `${ariaLabel}. Click to edit`}
      className={cn(
        "flex h-8 w-full min-w-0 items-center gap-2 rounded-none px-0 text-left text-base",
        readOnly ? "cursor-default" : "cursor-pointer hover:text-primary",
      )}
      onClick={(e) => {
        e.stopPropagation();
        if (!readOnly) setEditing(true);
      }}
      onKeyDown={(e) => {
        if (readOnly) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          e.stopPropagation();
          setEditing(true);
        }
      }}
    >
      <Icon className="h-4 w-4 shrink-0 text-primary" aria-hidden />
      <span
        className={cn(
          "min-w-0 flex-1 truncate font-semibold",
          done && "line-through text-muted-foreground",
          !done && (display ? "text-white" : "text-zinc-300"),
          kind === "display" && "font-medium text-muted-foreground",
        )}
      >
        {display || (kind === "display" ? "-" : label)}
      </span>
      {!display && kind !== "display" ? (
        <span className="shrink-0 text-base font-semibold text-zinc-500">Click to edit</span>
      ) : null}
    </div>
  );
}
