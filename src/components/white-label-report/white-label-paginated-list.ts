import { useEffect, useMemo, useState } from "react";

export const WL_PAGE_SIZE_OPTIONS = [10, 25, 50, 100] as const;

/**
 * Keep real rows only. Reserve a short empty skeleton when the page has no rows
 * so the empty-state overlay still has a stable height (no trailing phantom rows).
 */
export function padWhiteLabelPageSlots<T>(
  pageRows: readonly T[],
  pageSize: number,
): Array<T | null> {
  if (pageRows.length > 0) {
    return [...pageRows];
  }
  const emptySlots = Math.max(1, Math.min(3, Math.max(1, pageSize)));
  return Array.from({ length: emptySlots }, () => null);
}

export function useWhiteLabelPaginatedList<T>(
  rows: readonly T[],
  matchesQuery: (row: T, normalizedQuery: string) => boolean,
  defaultPageSize = 10,
) {
  const [query, setQuery] = useState("");
  const [pageSize, setPageSize] = useState<number>(defaultPageSize);
  const [page, setPage] = useState<number>(1);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((row) => matchesQuery(row, q));
  }, [matchesQuery, query, rows]);

  const totalFiltered = filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalFiltered / pageSize));
  const safePage = Math.min(page, totalPages);

  useEffect(() => {
    setPage(1);
  }, [query, pageSize]);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const startIdx = totalFiltered === 0 ? 0 : (safePage - 1) * pageSize;
  const endIdx = Math.min(totalFiltered, startIdx + pageSize);
  const pageRows = useMemo(
    () => filtered.slice(startIdx, endIdx),
    [endIdx, filtered, startIdx],
  );

  return {
    query,
    setQuery,
    pageSize,
    setPageSize,
    page: safePage,
    setPage,
    totalFiltered,
    totalPages,
    startIdx,
    endIdx,
    pageRows,
  };
}
