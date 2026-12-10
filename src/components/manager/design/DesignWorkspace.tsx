import type { ReactNode } from "react";

export type DesignWorkspaceProps = {
  /** Top-left section switcher (My design | Brand designs | Users). */
  tabs: ReactNode;
  /** Top-right action buttons (Discard / Save). Empty on read-only tabs. */
  actions?: ReactNode;
  /** Optional left dock (w-56, own scroll) for Brand designs and Users. */
  dock?: ReactNode;
  /** Main scrolling editor column. */
  editor: ReactNode;
  /** Right preview column (22rem). */
  preview?: ReactNode;
};

/**
 * Shared Studio shell for all Design tabs:
 * one h-11 top band (tabs left, actions right) over dock + scrolling editor + 22rem preview.
 */
export function DesignWorkspace({ tabs, actions, dock, editor, preview }: DesignWorkspaceProps) {
  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-black text-white">
      <div className="flex h-11 shrink-0 items-center gap-3 bg-zinc-950 px-4">
        <div className="flex min-w-0 items-center gap-1">{tabs}</div>
        <div className="ml-auto flex shrink-0 items-center gap-2">{actions}</div>
      </div>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        {dock ? (
          <aside className="flex h-full min-h-0 w-56 shrink-0 flex-col gap-3 overflow-hidden bg-zinc-950 p-3">
            {dock}
          </aside>
        ) : null}

        <div className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto p-4">{editor}</div>

        <aside className="flex h-full min-h-0 w-[22rem] shrink-0 flex-col gap-3 overflow-y-auto bg-black p-4">
          <h3 className="text-base font-semibold text-zinc-100">Preview</h3>
          {preview}
        </aside>
      </div>
    </div>
  );
}
