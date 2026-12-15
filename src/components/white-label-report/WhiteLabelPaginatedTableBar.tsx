import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  WL_INPUT,
  WL_SECTION_TITLE,
  WL_SELECT,
} from "@/components/white-label-report/white-label-report-theme";
import { WL_PAGE_SIZE_OPTIONS } from "@/components/white-label-report/white-label-paginated-list";
import { cn } from "@/lib/utils";

export function WhiteLabelSectionHeading({
  title,
  right,
}: {
  title: string;
  right?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2
        className={cn(WL_SECTION_TITLE, "border-l-[3px] pl-2.5 leading-tight")}
        style={{ borderLeftColor: "var(--wl-section-bar, var(--wl-accent))" }}
      >
        {title}
      </h2>
      {right ? <div className="flex items-center gap-2">{right}</div> : null}
    </div>
  );
}

export function WhiteLabelTableToolbar({
  query,
  onQueryChange,
  searchPlaceholder,
  pageSize,
  onPageSizeChange,
  page,
  totalPages,
  startIdx,
  endIdx,
  totalFiltered,
  onPageChange,
  inline = false,
}: {
  query: string;
  onQueryChange: (value: string) => void;
  searchPlaceholder: string;
  pageSize: number;
  onPageSizeChange: (size: number) => void;
  page: number;
  totalPages: number;
  startIdx: number;
  endIdx: number;
  totalFiltered: number;
  onPageChange: (page: number) => void;
  inline?: boolean;
}) {
  const rangeLabel =
    totalFiltered === 0 ? "0 of 0" : `${startIdx + 1}-${endIdx} of ${totalFiltered}`;

  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-2",
        !inline && "border-b border-[var(--wl-border)] pb-2.5",
      )}
    >
      <input
        type="search"
        value={query}
        onChange={(e) => onQueryChange(e.target.value)}
        placeholder={searchPlaceholder}
        aria-label={searchPlaceholder}
        className={cn(WL_INPUT, inline ? "w-48" : "w-full sm:w-64")}
      />

      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="Rows per page"
          value={pageSize}
          onChange={(e) => onPageSizeChange(Number(e.target.value))}
          className={cn(WL_SELECT, "w-[7.5rem] tabular-nums")}
        >
          {WL_PAGE_SIZE_OPTIONS.map((size) => (
            <option key={size} value={size}>
              Show {size}
            </option>
          ))}
        </select>

        <span className="min-w-[6.5rem] text-right text-base tabular-nums text-[var(--wl-muted)]">
          {rangeLabel}
        </span>

        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => onPageChange(Math.max(1, page - 1))}
            aria-label="Previous page"
            className="inline-flex h-8 w-8 items-center justify-center rounded-[var(--wl-radius)] border border-[var(--wl-border)] bg-[var(--wl-card-bg)] text-[var(--wl-ink)] hover:bg-[var(--wl-card-hover)] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden />
          </button>
          <span className="min-w-[3.5rem] text-center text-base tabular-nums text-[var(--wl-ink)]">
            {page}/{totalPages}
          </span>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => onPageChange(Math.min(totalPages, page + 1))}
            aria-label="Next page"
            className="inline-flex h-8 w-8 items-center justify-center rounded-[var(--wl-radius)] border border-[var(--wl-border)] bg-[var(--wl-card-bg)] text-[var(--wl-ink)] hover:bg-[var(--wl-card-hover)] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronRight className="h-4 w-4" aria-hidden />
          </button>
        </div>
      </div>
    </div>
  );
}
