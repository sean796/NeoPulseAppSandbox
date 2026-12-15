import { useCallback, useMemo, useState } from "react";
import { formatCanadianNumber } from "@/lib/gsc-reporting/gsc-number-format";
import {
  WL_PANEL,
  WL_PANEL_PAD,
  WL_TABLE,
  WL_TD,
  WL_TH,
  WL_UNAVAILABLE,
} from "@/components/white-label-report/white-label-report-theme";
import {
  WhiteLabelSectionHeading,
  WhiteLabelTableToolbar,
} from "@/components/white-label-report/WhiteLabelPaginatedTableBar";
import { useWhiteLabelPaginatedList } from "@/components/white-label-report/white-label-paginated-list";
import { cn } from "@/lib/utils";

type GscPageRow = {
  page: string;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
};

type Ga4PageRow = {
  page: string;
  views: number;
  users: number;
};

type SortDir = "asc" | "desc";

export function WhiteLabelGscTopPagesTable({ pages }: { pages: GscPageRow[] }) {
  const [sort, setSort] = useState<{ col: keyof GscPageRow; dir: SortDir }>({
    col: "clicks",
    dir: "desc",
  });
  const sorted = useMemo(() => {
    const list = [...pages];
    const mult = sort.dir === "asc" ? 1 : -1;
    list.sort((a, b) => {
      if (sort.col === "page") return a.page.localeCompare(b.page) * mult;
      return ((a[sort.col] as number) - (b[sort.col] as number)) * mult;
    });
    return list;
  }, [pages, sort]);
  const match = useCallback(
    (row: GscPageRow, q: string) => row.page.toLowerCase().includes(q),
    [],
  );
  const pager = useWhiteLabelPaginatedList(sorted, match, 10);
  const toggle = (col: keyof GscPageRow) => {
    setSort((prev) =>
      prev.col === col
        ? { col, dir: prev.dir === "desc" ? "asc" : "desc" }
        : { col, dir: col === "page" || col === "position" ? "asc" : "desc" },
    );
  };
  const mark = (col: keyof GscPageRow) =>
    sort.col === col ? (sort.dir === "asc" ? " ▲" : " ▼") : "";

  return (
    <div className="space-y-2.5">
      <WhiteLabelSectionHeading title="Top Pages" />
      <div className={cn(WL_PANEL, "space-y-3", WL_PANEL_PAD)}>
        <WhiteLabelTableToolbar
          query={pager.query}
          onQueryChange={pager.setQuery}
          searchPlaceholder="Filter pages..."
          pageSize={pager.pageSize}
          onPageSizeChange={pager.setPageSize}
          page={pager.page}
          totalPages={pager.totalPages}
          startIdx={pager.startIdx}
          endIdx={pager.endIdx}
          totalFiltered={pager.totalFiltered}
          onPageChange={pager.setPage}
        />
        {pager.pageRows.length === 0 ? (
          <div className={WL_UNAVAILABLE}>
            {pages.length === 0 ? "No top pages for this period." : "No pages match this filter."}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className={WL_TABLE}>
              <thead>
                <tr>
                  <th className={WL_TH}>
                    <button type="button" onClick={() => toggle("page")} className="font-semibold uppercase tracking-wider">
                      Page{mark("page")}
                    </button>
                  </th>
                  <th className={cn(WL_TH, "text-right")}>
                    <button type="button" onClick={() => toggle("clicks")} className="font-semibold uppercase tracking-wider">
                      Clicks{mark("clicks")}
                    </button>
                  </th>
                  <th className={cn(WL_TH, "text-right")}>
                    <button type="button" onClick={() => toggle("impressions")} className="font-semibold uppercase tracking-wider">
                      Impressions{mark("impressions")}
                    </button>
                  </th>
                  <th className={cn(WL_TH, "text-right")}>
                    <button type="button" onClick={() => toggle("ctr")} className="font-semibold uppercase tracking-wider">
                      CTR{mark("ctr")}
                    </button>
                  </th>
                  <th className={cn(WL_TH, "text-right")}>
                    <button type="button" onClick={() => toggle("position")} className="font-semibold uppercase tracking-wider">
                      Position{mark("position")}
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody>
                {pager.pageRows.map((row) => (
                  <tr key={row.page}>
                    <td className={cn(WL_TD, "max-w-[28rem]")}>
                      <span className="line-clamp-2" title={row.page}>
                        {row.page}
                      </span>
                    </td>
                    <td className={cn(WL_TD, "text-right")}>{formatCanadianNumber(row.clicks, 0)}</td>
                    <td className={cn(WL_TD, "text-right")}>{formatCanadianNumber(row.impressions, 0)}</td>
                    <td className={cn(WL_TD, "text-right")}>{formatCanadianNumber(row.ctr * 100, 2)}%</td>
                    <td className={cn(WL_TD, "text-right")}>{formatCanadianNumber(row.position, 1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export function WhiteLabelGa4TopPagesTable({ pages }: { pages: Ga4PageRow[] }) {
  const [sort, setSort] = useState<{ col: keyof Ga4PageRow; dir: SortDir }>({
    col: "views",
    dir: "desc",
  });
  const sorted = useMemo(() => {
    const list = [...pages];
    const mult = sort.dir === "asc" ? 1 : -1;
    list.sort((a, b) => {
      if (sort.col === "page") return a.page.localeCompare(b.page) * mult;
      return ((a[sort.col] as number) - (b[sort.col] as number)) * mult;
    });
    return list;
  }, [pages, sort]);
  const match = useCallback(
    (row: Ga4PageRow, q: string) => row.page.toLowerCase().includes(q),
    [],
  );
  const pager = useWhiteLabelPaginatedList(sorted, match, 10);
  const toggle = (col: keyof Ga4PageRow) => {
    setSort((prev) =>
      prev.col === col
        ? { col, dir: prev.dir === "desc" ? "asc" : "desc" }
        : { col, dir: col === "page" ? "asc" : "desc" },
    );
  };
  const mark = (col: keyof Ga4PageRow) =>
    sort.col === col ? (sort.dir === "asc" ? " ▲" : " ▼") : "";

  return (
    <div className="space-y-2.5">
      <WhiteLabelSectionHeading title="Top Pages" />
      <div className={cn(WL_PANEL, "space-y-3", WL_PANEL_PAD)}>
        <WhiteLabelTableToolbar
          query={pager.query}
          onQueryChange={pager.setQuery}
          searchPlaceholder="Filter pages..."
          pageSize={pager.pageSize}
          onPageSizeChange={pager.setPageSize}
          page={pager.page}
          totalPages={pager.totalPages}
          startIdx={pager.startIdx}
          endIdx={pager.endIdx}
          totalFiltered={pager.totalFiltered}
          onPageChange={pager.setPage}
        />
        {pager.pageRows.length === 0 ? (
          <div className={WL_UNAVAILABLE}>
            {pages.length === 0 ? "No top pages for this period." : "No pages match this filter."}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className={WL_TABLE}>
              <thead>
                <tr>
                  <th className={WL_TH}>
                    <button type="button" onClick={() => toggle("page")} className="font-semibold uppercase tracking-wider">
                      Page{mark("page")}
                    </button>
                  </th>
                  <th className={cn(WL_TH, "text-right")}>
                    <button type="button" onClick={() => toggle("views")} className="font-semibold uppercase tracking-wider">
                      Views{mark("views")}
                    </button>
                  </th>
                  <th className={cn(WL_TH, "text-right")}>
                    <button type="button" onClick={() => toggle("users")} className="font-semibold uppercase tracking-wider">
                      Users{mark("users")}
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody>
                {pager.pageRows.map((row) => (
                  <tr key={row.page}>
                    <td className={cn(WL_TD, "max-w-[28rem]")}>
                      <span className="line-clamp-2" title={row.page}>
                        {row.page}
                      </span>
                    </td>
                    <td className={cn(WL_TD, "text-right")}>{formatCanadianNumber(row.views, 0)}</td>
                    <td className={cn(WL_TD, "text-right")}>{formatCanadianNumber(row.users, 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
