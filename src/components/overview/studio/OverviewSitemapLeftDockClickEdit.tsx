import { useEffect, useRef, useState } from "react";
import { FileText, Link2 } from "lucide-react";
import { Field } from "@/ui";
import { cn } from "@/lib/utils";

export type DockClickEditKind = "title" | "url";

type OverviewSitemapLeftDockClickEditProps = {
  kind: DockClickEditKind;
  value: string;
  disabled?: boolean;
  ariaLabel: string;
  onChange: (value: string) => void;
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
} as const;

function isInternalPromptSlot(value: string): boolean {
  return value.includes("__prompt-slot-");
}

/** Idle = icon + simple label only. Field mounts only after click. */
export function OverviewSitemapLeftDockClickEdit({
  kind,
  value,
  disabled = false,
  ariaLabel,
  onChange,
}: OverviewSitemapLeftDockClickEditProps) {
  const [editing, setEditing] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const { label, Icon } = KIND[kind];
  const trimmed = value.trim();
  const display =
    trimmed && !(kind === "url" && isInternalPromptSlot(trimmed)) ? trimmed : "";

  useEffect(() => {
    if (!editing) return;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [editing]);

  if (editing && !disabled) {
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
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled || undefined}
      aria-label={`${ariaLabel}. Click to edit`}
      className={cn(
        "flex h-8 w-full min-w-0 cursor-pointer items-center gap-2 rounded-none px-0 text-left text-base",
        disabled ? "cursor-default" : "hover:text-primary",
      )}
      onClick={(e) => {
        e.stopPropagation();
        if (!disabled) setEditing(true);
      }}
      onKeyDown={(e) => {
        if (disabled) return;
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
          display ? "text-white" : "text-zinc-300",
        )}
      >
        {display || label}
      </span>
      {!display ? (
        <span className="shrink-0 text-base font-semibold text-zinc-500">Click to edit</span>
      ) : null}
    </div>
  );
}
