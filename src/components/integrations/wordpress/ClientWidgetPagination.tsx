import { useEffect, useRef, useState } from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/ui";
import { PROFILE_VISIBLE_ROWS } from "@/lib/design-surface/design-surface-profile-tokens";
import { propertiesDockRowStripeClass } from "./wordpress-properties-surfaces";

export function clampClientWidgetPage(pageIndex: number, totalCount: number, pageSize: number): number {
  const size = Math.max(1, pageSize);
  const pageCount = Math.max(1, Math.ceil(Math.max(0, totalCount) / size));
  return Math.min(Math.max(0, pageIndex), pageCount - 1);
}

export function useClientWidgetPageSize() {
  const listRef = useRef<HTMLOListElement | null>(null);
  const [pageSize, setPageSize] = useState(PROFILE_VISIBLE_ROWS);
  useEffect(() => {
    const node = listRef.current;
    if (!node) return;
    const next = Number.parseInt(getComputedStyle(node).getPropertyValue("--widget-visible-rows"), 10);
    if (Number.isFinite(next) && next > 0) setPageSize(next);
  }, []);
  return { listRef, pageSize };
}

export function ClientWidgetPagination({
  pageIndex,
  totalCount,
  pageSize,
  accent,
  onPageChange,
}: {
  pageIndex: number;
  totalCount: number;
  pageSize: number;
  accent: "lime" | "cyan";
  onPageChange: (pageIndex: number) => void;
}) {
  const pageCount = Math.max(1, Math.ceil(Math.max(0, totalCount) / Math.max(1, pageSize)));
  const safePage = clampClientWidgetPage(pageIndex, totalCount, pageSize);
  const lime = accent === "lime";
  const buttonClass = lime
    ? "highlight-candy-btn inline-flex h-8 w-[6.75rem] shrink-0 items-center justify-center rounded-full bg-[#84bd00]/15 text-base text-[#84bd00] hover:bg-[#84bd00]/25 hover:text-[#84bd00] disabled:opacity-50"
    : "priority-task-page-btn inline-flex h-8 w-[6.75rem] shrink-0 items-center justify-center rounded-full bg-[#22d3ee]/15 text-base text-[#22d3ee] hover:bg-[#22d3ee]/25 hover:text-[#22d3ee] disabled:opacity-50";
  const selectClass = lime
    ? "highlight-candy-btn inline-flex h-8 w-[3.5rem] shrink-0 items-center justify-center rounded-full bg-[#84bd00]/15 text-base tabular-nums text-[#84bd00] hover:bg-[#84bd00]/25 hover:text-[#84bd00]"
    : "priority-task-page-btn inline-flex h-8 w-[3.5rem] shrink-0 items-center justify-center rounded-full bg-[#22d3ee]/15 text-base tabular-nums text-[#22d3ee] hover:bg-[#22d3ee]/25 hover:text-[#22d3ee]";

  return (
    <nav
      aria-label={lime ? "Highlights pages" : "Task pages"}
      className="flex h-11 shrink-0 items-center justify-start gap-2"
    >
      <button
        type="button"
        className={buttonClass}
        disabled={safePage <= 0}
        onClick={() => onPageChange(safePage - 1)}
      >
        Previous
      </button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button type="button" aria-label="Page" className={selectClass}>
            {safePage + 1}
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="min-w-[3.5rem] overflow-hidden rounded-2xl bg-zinc-900 p-0">
          {Array.from({ length: pageCount }, (_, index) => (
            <DropdownMenuItem
              key={index}
              aria-current={index === safePage ? "page" : undefined}
              onSelect={() => onPageChange(index)}
              className={`h-8 cursor-pointer rounded-none px-3 text-base focus:bg-ui-field-hover focus:text-inherit data-[highlighted]:bg-ui-field-hover data-[highlighted]:text-inherit ${propertiesDockRowStripeClass(index)} ${
                index === safePage ? (lime ? "text-[#84bd00]" : "text-[#22d3ee]") : "text-zinc-100"
              }`}
            >
              {index + 1}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <button
        type="button"
        className={buttonClass}
        disabled={safePage >= pageCount - 1}
        onClick={() => onPageChange(safePage + 1)}
      >
        Next
      </button>
    </nav>
  );
}
