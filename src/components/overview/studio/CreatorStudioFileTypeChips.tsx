import { BLOG_IMPORT_ACCEPT_EXT } from "@/lib/bulk/blog-import-parser";
import { cn } from "@/lib/utils";

export type CreatorStudioFileTypeChipId = "csv" | "docx" | "md" | "html" | "txt";

/** Chips derived from real accept list + CSV for ideas (never invent PDF etc.). */
export const CREATOR_STUDIO_FILE_TYPE_CHIPS: readonly {
  id: CreatorStudioFileTypeChipId;
  label: string;
}[] = [
  { id: "csv", label: "CSV" },
  { id: "docx", label: "DOCX" },
  { id: "md", label: "MD" },
  { id: "html", label: "HTML" },
  { id: "txt", label: "TXT" },
] as const;

function chipSupported(id: CreatorStudioFileTypeChipId): boolean {
  if (id === "csv") return true;
  if (id === "md") return BLOG_IMPORT_ACCEPT_EXT.has("md") || BLOG_IMPORT_ACCEPT_EXT.has("markdown");
  if (id === "html") return BLOG_IMPORT_ACCEPT_EXT.has("html") || BLOG_IMPORT_ACCEPT_EXT.has("htm");
  return BLOG_IMPORT_ACCEPT_EXT.has(id);
}

/**
 * Fixed-height file-type row for the Creator drop panel (zero CLS).
 * Zinc + silver sheen language matches CreatorStudioSplashVisual.
 */
export function CreatorStudioFileTypeChips({ className }: { className?: string }) {
  const chips = CREATOR_STUDIO_FILE_TYPE_CHIPS.filter((c) => chipSupported(c.id));

  return (
    <div
      className={cn(
        "flex w-full shrink-0 flex-col items-center justify-center gap-1",
        className,
      )}
      aria-label="Supported file types"
    >
      <div className="flex flex-wrap items-center justify-center gap-2">
        {chips.map((chip) => (
          <span
            key={chip.id}
            className="relative inline-flex h-7 min-w-[3.25rem] items-center justify-center overflow-hidden rounded-none bg-zinc-800 px-2 text-base font-bold tracking-wide text-zinc-100"
          >
            <span
              className="creator-file-chip-sheen pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/15 to-transparent"
              aria-hidden
              style={{ animation: "creatorFileChipSheen 2.8s ease-in-out infinite" }}
            />
            <span className="relative z-[1]">{chip.label}</span>
          </span>
        ))}
      </div>
      <style>{`
        @keyframes creatorFileChipSheen {
          0% { transform: translateX(-140%); }
          100% { transform: translateX(220%); }
        }
        @media (prefers-reduced-motion: reduce) {
          .creator-file-chip-sheen { animation: none !important; }
        }
      `}</style>
    </div>
  );
}
