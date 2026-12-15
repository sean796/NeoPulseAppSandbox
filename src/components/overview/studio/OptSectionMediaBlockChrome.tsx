import type { ReactNode } from "react";
import { NodeViewWrapper } from "@tiptap/react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

/** Shared paper chrome for section image/video: fixed-slot remove (X), no CLS. */
export function OptSectionMediaBlockChrome({
  selected,
  removeLabel,
  onRemove,
  children,
  className,
}: {
  selected?: boolean;
  removeLabel: string;
  onRemove: () => void;
  children: ReactNode;
  className?: string;
}) {
  return (
    <NodeViewWrapper
      as="figure"
      className={cn(
        "opt-section-media-block relative mx-auto my-3 w-fit max-w-full bg-zinc-100 px-2 pb-2 pt-8",
        selected && "opt-section-media-block--selected",
        className,
      )}
      data-drag-handle=""
    >
      <button
        type="button"
        className="absolute right-1 top-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-none bg-zinc-800 text-zinc-100 hover:bg-zinc-700"
        aria-label={removeLabel}
        title={removeLabel}
        contentEditable={false}
        onMouseDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onRemove();
        }}
      >
        <X className="h-3.5 w-3.5" aria-hidden />
      </button>
      {children}
    </NodeViewWrapper>
  );
}
