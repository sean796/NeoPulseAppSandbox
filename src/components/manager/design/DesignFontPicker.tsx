import { useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/ui";
import { cn } from "@/lib/utils";
import { searchDesignFonts } from "@/lib/design-surface/design-surface-fonts";

/** Rows shown at once. Typing narrows the full Google Fonts list (about 2,000 families). */
const MAX_ROWS = 100;
/** Stored value for headings that follow the body font. */
const INHERIT = "inherit";

export type DesignFontPickerProps = {
  /** Field name. Used as the trigger label, the search placeholder, and the aria label. */
  label: string;
  value: string;
  onChange: (family: string) => void;
  disabled?: boolean;
  /** Adds a "Same as body" row (heading font only). */
  allowInherit?: boolean;
};

/** Searchable dropdown over every Google Font family the server knows (same list the MCP tool lists). */
export function DesignFontPicker({ label, value, onChange, disabled = false, allowInherit = false }: DesignFontPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const { total, fonts } = useMemo(() => searchDesignFonts(query, MAX_ROWS), [query]);

  const pick = (next: string) => {
    onChange(next);
    setOpen(false);
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setQuery("");
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={label}
          disabled={disabled}
          className="flex h-8 w-full min-w-0 items-center justify-between gap-2 bg-black px-2 text-left text-base text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-500 disabled:opacity-60"
        >
          <span className="min-w-0 truncate">{value === INHERIT ? "Same as body" : value}</span>
          <ChevronDown aria-hidden className="size-4 shrink-0 text-zinc-500" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 rounded-none bg-zinc-900 p-2">
        <input
          autoFocus
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={`Search ${label.toLowerCase()}`}
          aria-label={`Search ${label.toLowerCase()}`}
          className="h-8 w-full min-w-0 rounded-none border-0 bg-black px-2 text-base text-zinc-100 placeholder:text-zinc-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-500"
        />
        <ul className="mt-2 flex max-h-72 flex-col overflow-y-auto">
          {allowInherit && query.trim() === "" ? (
            <li>
              <button
                type="button"
                aria-pressed={value === INHERIT}
                onClick={() => pick(INHERIT)}
                className={cn(
                  "flex h-8 w-full items-center px-2 text-left text-base",
                  value === INHERIT ? "bg-zinc-800 text-zinc-100" : "text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100",
                )}
              >
                Same as body
              </button>
            </li>
          ) : null}
          {fonts.map((font) => {
            const selected = font.family === value;
            return (
              <li key={font.family}>
                <button
                  type="button"
                  aria-pressed={selected}
                  onClick={() => pick(font.family)}
                  className={cn(
                    "flex h-8 w-full items-center justify-between gap-2 px-2 text-left text-base",
                    selected ? "bg-zinc-800 text-zinc-100" : "text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100",
                  )}
                >
                  <span className="min-w-0 truncate">{font.family}</span>
                  <span className="shrink-0 text-zinc-500">{font.category}</span>
                </button>
              </li>
            );
          })}
        </ul>
        <p className="mt-2 text-base tabular-nums text-zinc-500">
          {total > fonts.length ? `Showing ${fonts.length} of ${total}. Keep typing to narrow.` : `${total} families`}
        </p>
      </PopoverContent>
    </Popover>
  );
}
