import React, { useState } from "react";
import { Check, Pencil, Plus, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";

function renderTextWithLeadIn(text: string, boldLeadIn: boolean): React.ReactNode {
  if (!boldLeadIn) return text;
  const trimmed = text.trim();
  const colonIdx = trimmed.indexOf(": ");
  if (colonIdx > 0 && colonIdx <= 160 && colonIdx < trimmed.length - 2) {
    return (
      <>
        <strong className="font-bold text-white">{trimmed.slice(0, colonIdx + 1)}</strong>
        <span className="text-zinc-300">{trimmed.slice(colonIdx + 1)}</span>
      </>
    );
  }
  return text;
}

export function CardHeaderActions({
  editing,
  onToggleEdit,
  onAdd,
  addLabel,
}: {
  editing: boolean;
  onToggleEdit: () => void;
  onAdd?: () => void;
  addLabel?: string;
}) {
  return (
    <div
      className={cn(
        "flex h-7 shrink-0 items-center justify-end gap-2",
        onAdd ? "w-[114px]" : "w-[78px]",
      )}
    >
      {onAdd ? (
        <button
          type="button"
          tabIndex={editing ? 0 : -1}
          aria-hidden={!editing}
          aria-label={addLabel || "Add item"}
          title={addLabel || "Add item"}
          className={cn(
            "inline-flex h-7 w-7 shrink-0 items-center justify-center text-primary hover:bg-black/60",
            !editing && "invisible pointer-events-none",
          )}
          onClick={onAdd}
        >
          <Plus className="h-4 w-4" aria-hidden />
        </button>
      ) : null}
      <button
        type="button"
        aria-label={editing ? "Done editing card" : "Edit card"}
        title={editing ? "Done" : "Edit card"}
        className={cn(
          "inline-flex h-7 w-[78px] shrink-0 items-center justify-end gap-1 whitespace-nowrap px-1.5 text-base font-medium transition-colors hover:bg-black/60",
          editing ? "text-primary" : "text-zinc-400 hover:text-white",
        )}
        onClick={onToggleEdit}
      >
        {editing ? (
          <>
            <Check className="h-4 w-4 shrink-0" aria-hidden />
            <span>Done</span>
          </>
        ) : (
          <Pencil className="h-4 w-4 shrink-0" aria-hidden />
        )}
      </button>
    </div>
  );
}

export function EditableRow({
  text,
  marker,
  markerColor,
  textClassName,
  bordered = false,
  boldLeadIn = false,
  cardEditing,
  onCommit,
  onDelete,
}: {
  text: string;
  marker?: string;
  markerColor?: string;
  textClassName?: string;
  bordered?: boolean;
  boldLeadIn?: boolean;
  cardEditing: boolean;
  onCommit: (text: string) => void;
  onDelete?: () => void;
}) {
  const [editing, setEditing] = useState(false);

  return (
    <div
      className={cn(
        "flex items-start gap-2 py-2.5",
        bordered ? "border-b border-zinc-800" : "",
      )}
    >
      {marker ? (
        <span
          className="w-6 shrink-0 leading-6 font-semibold text-primary"
          style={markerColor ? { color: markerColor } : undefined}
        >
          {marker}
        </span>
      ) : null}
      {cardEditing && editing ? (
        <div
          className={cn("min-w-0 flex-1 text-base leading-6 text-white outline-none", textClassName)}
          contentEditable
          suppressContentEditableWarning
          role="textbox"
          aria-label="Edit report line"
          onBlur={(e) => {
            onCommit((e.currentTarget.textContent ?? "").trim());
            setEditing(false);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              e.currentTarget.blur();
            }
          }}
          ref={(node) => {
            if (node && document.activeElement !== node) {
              node.textContent = text;
              node.focus();
            }
          }}
        />
      ) : (
        <p className={cn("min-w-0 flex-1 text-base leading-6 text-white", textClassName)}>
          {renderTextWithLeadIn(text, boldLeadIn)}
        </p>
      )}
      <div
        className={cn(
          "flex h-6 w-[54px] shrink-0 items-center justify-end gap-1.5",
          !cardEditing && "invisible pointer-events-none",
        )}
        aria-hidden={!cardEditing}
      >
        <button
          type="button"
          tabIndex={cardEditing ? 0 : -1}
          aria-label="Edit row"
          title="Edit"
          className="inline-flex h-6 w-6 shrink-0 items-center justify-center text-zinc-400 hover:text-white"
          onClick={() => setEditing(true)}
        >
          <Pencil className="h-4 w-4" aria-hidden />
        </button>
        {onDelete ? (
          <button
            type="button"
            tabIndex={cardEditing ? 0 : -1}
            aria-label="Delete row"
            title="Delete"
            className="inline-flex h-6 w-6 shrink-0 items-center justify-center text-zinc-400 hover:text-red-400"
            onClick={onDelete}
          >
            <Trash2 className="h-4 w-4" aria-hidden />
          </button>
        ) : (
          <span className="h-6 w-6 shrink-0" aria-hidden />
        )}
      </div>
    </div>
  );
}
