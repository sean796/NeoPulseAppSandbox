import { useState, type ReactNode } from "react";
import { Eye, EyeOff } from "lucide-react";
import { PropertySideDrawer } from "@/components/integrations/wordpress/PropertySideDrawer";

export type DesignWorkspaceProps = {
  /** Top-left section switcher (My design | Templates | Brand designs | Users). */
  tabs: ReactNode;
  /** Top-right action buttons (Discard / Save). Empty on read-only tabs. */
  actions?: ReactNode;
  /** Optional left dock (w-56, own scroll) for Brand designs and Users. */
  dock?: ReactNode;
  /** Main scrolling editor column. */
  editor: ReactNode;
  /** Live preview opened in the left PropertySideDrawer when clicking Preview. */
  preview?: ReactNode;
};

/**
 * Shared Studio shell for all Design tabs:
 * one h-11 top band (tabs left, Preview button + actions right) over optional dock + full-width editor,
 * with Preview rendered in the same left-hand PropertySideDrawer as Client Highlights / Insights.
 */
export function DesignWorkspace({ tabs, actions, dock, editor, preview }: DesignWorkspaceProps) {
  const [previewOpen, setPreviewOpen] = useState(false);

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-black text-white">
      <div className="flex h-11 shrink-0 items-center gap-3 bg-zinc-950 px-4">
        <div className="flex min-w-0 items-center gap-1">{tabs}</div>
        <div className="ml-auto flex shrink-0 items-center gap-2">
          {preview ? (
            <button
              type="button"
              onClick={() => setPreviewOpen((open) => !open)}
              aria-expanded={previewOpen}
              className="inline-flex h-8 w-[7.5rem] shrink-0 items-center justify-center gap-1.5 bg-zinc-900 px-3 text-base font-medium text-zinc-100 hover:bg-zinc-800"
            >
              {previewOpen ? (
                <EyeOff className="h-4 w-4 shrink-0 text-[#84BD00]" />
              ) : (
                <Eye className="h-4 w-4 shrink-0 text-[#84BD00]" />
              )}
              <span>{previewOpen ? "Hide" : "Preview"}</span>
            </button>
          ) : null}
          {actions}
        </div>
      </div>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        {dock ? (
          <aside className="flex h-full min-h-0 w-56 shrink-0 flex-col gap-3 overflow-hidden bg-zinc-950 p-3">
            {dock}
          </aside>
        ) : null}

        <div className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto p-4">{editor}</div>
      </div>

      {preview ? (
        <PropertySideDrawer
          open={previewOpen}
          onClose={() => setPreviewOpen(false)}
          title="Design Preview"
          badge="Live"
        >
          {preview}
        </PropertySideDrawer>
      ) : null}
    </div>
  );
}
