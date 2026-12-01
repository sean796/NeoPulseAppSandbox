import {
  WL_PANEL,
  WL_TABLE,
  WL_TD,
  WL_TH,
} from "@/components/white-label-report/white-label-report-theme";
import { WhiteLabelSectionHeading } from "@/components/white-label-report/WhiteLabelPaginatedTableBar";
import type { WhiteLabelMonthCoverage } from "@/lib/white-label-report/white-label-monthly-summary";
import { cn } from "@/lib/utils";

export type WhiteLabelMonthlySummaryColumn<T extends WhiteLabelMonthCoverage> = {
  key: string;
  label: string;
  align?: "left" | "right";
  format: (row: T, isTotal: boolean) => string;
};

export function WhiteLabelMonthlySummaryTable<T extends WhiteLabelMonthCoverage>({
  title = "Monthly Summary",
  rows,
  columns,
  totalRow,
}: {
  title?: string;
  rows: readonly T[];
  columns: readonly WhiteLabelMonthlySummaryColumn<T>[];
  totalRow: T;
}) {
  if (rows.length <= 1) return null;

  return (
    <div className="space-y-2.5">
      <WhiteLabelSectionHeading title={title} />
      <div className={cn(WL_PANEL, "overflow-x-auto p-3.5")}>
        <table className={WL_TABLE}>
          <thead>
            <tr>
              {columns.map((col) => (
                <th
                  key={col.key}
                  className={cn(WL_TH, col.align === "right" ? "text-right" : "text-left")}
                >
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key}>
                {columns.map((col) => (
                  <td
                    key={col.key}
                    className={cn(
                      WL_TD,
                      col.align === "right" ? "text-right" : "text-left",
                      col.key === "month" && "font-medium",
                    )}
                  >
                    {col.key === "month" ? (
                      <MonthCell row={row} />
                    ) : (
                      col.format(row, false)
                    )}
                  </td>
                ))}
              </tr>
            ))}
            <tr>
              {columns.map((col) => (
                <td
                  key={col.key}
                  className={cn(
                    WL_TD,
                    "border-b-0 font-semibold",
                    col.align === "right" ? "text-right" : "text-left",
                  )}
                >
                  {col.key === "month" ? "Total" : col.format(totalRow, true)}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

function MonthCell({ row }: { row: WhiteLabelMonthCoverage }) {
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
      <span>{row.label}</span>
      {row.isPartial ? (
        <span className="text-base font-normal tabular-nums text-[var(--wl-muted)]">
          {row.coveredDays}/{row.totalDays} days ({row.completionPct}%)
        </span>
      ) : null}
    </span>
  );
}
