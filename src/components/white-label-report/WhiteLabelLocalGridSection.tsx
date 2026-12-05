import { useMemo, useState } from "react";
import type { WhiteLabelLocalGridPayload } from "@/lib/white-label-report/white-label-report-types";
import { aggregateLocalGridScan } from "@/lib/local-grid-studio/local-grid-aggregator";
import { LocalGridMapCanvas } from "@/components/organic-dashboard/local-grid/LocalGridMapCanvas";
import { formatCanadianNumber } from "@/lib/gsc-reporting/gsc-number-format";
import {
  WL_KPI_CARD,
  WL_KPI_LABEL,
  WL_KPI_VALUE,
  WL_PANEL,
  WL_TABLE,
  WL_TABLE_HEAD_ROW,
  WL_TABLE_ROW,
  WL_TD,
  WL_TH,
  WL_UNAVAILABLE,
} from "@/components/white-label-report/white-label-report-theme";
import { WhiteLabelSectionHeading } from "@/components/white-label-report/WhiteLabelPaginatedTableBar";
import { cn } from "@/lib/utils";
import "@/components/organic-dashboard/local-grid/local-grid-studio.css";

const COMPETITOR_SLOTS = 10;

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <div className={cn(WL_KPI_CARD, "flex min-h-[96px] flex-col justify-between p-3.5 text-left")}>
      <span className={WL_KPI_LABEL}>{label}</span>
      <p className={WL_KPI_VALUE}>{value}</p>
    </div>
  );
}

export function WhiteLabelLocalGridSection({ localGrid }: { localGrid?: WhiteLabelLocalGridPayload | null }) {
  const [selectedPointId, setSelectedPointId] = useState<string | null>(null);
  const scan = localGrid?.scan;
  const view = useMemo(
    () => (scan && scan.points.length > 0 ? aggregateLocalGridScan(scan.points, scan.targetBusiness) : null),
    [scan],
  );

  if (!scan || !view) {
    return (
      <section className="space-y-3" aria-label="Local Grid">
        <WhiteLabelSectionHeading title="Local Grid" />
        <div className={WL_UNAVAILABLE} role="status">
          {localGrid?.error?.trim() || "No Local Grid scan for this property yet."}
        </div>
      </section>
    );
  }

  const { summary } = view;
  const competitors = view.competitors.slice(0, COMPETITOR_SLOTS);
  const padded = [...competitors, ...Array(Math.max(0, COMPETITOR_SLOTS - competitors.length)).fill(null)];

  return (
    <section className="space-y-6" aria-label="Local Grid">
      <div className="space-y-1">
        <WhiteLabelSectionHeading title="Local Grid" />
        <p className="h-6 truncate text-base tabular-nums text-[var(--wl-muted)]">
          {scan.keyword} · {scan.scanDateLabel} · {scan.scanSize} grid, {scan.distance} {scan.distanceMeasure}
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Kpi
          label="Average Rank"
          value={summary.rankedPoints > 0 ? formatCanadianNumber(summary.avgRank, 1) : "20+"}
        />
        <Kpi label="Top 3 Coverage" value={`${formatCanadianNumber(summary.highPct, 0)}%`} />
        <Kpi
          label="Pins Ranked"
          value={`${formatCanadianNumber(summary.rankedPoints, 0)} / ${formatCanadianNumber(summary.totalPoints, 0)}`}
        />
      </div>

      <div className={cn(WL_PANEL, "local-grid-leaflet-shell h-[32rem]")}>
        <LocalGridMapCanvas
          evaluatedPins={view.evaluatedPins}
          previewNodes={[]}
          selectedPointId={selectedPointId}
          onSelectPin={setSelectedPointId}
          readOnly
          viewportProfile="report"
          reportGridMeta={{
            centerLat: scan.centerLat,
            centerLng: scan.centerLng,
            scanSize: scan.scanSize,
            shape: scan.shape,
            distance: scan.distance,
            distanceMeasure: scan.distanceMeasure,
          }}
        />
      </div>

      <div className="space-y-2.5">
        <WhiteLabelSectionHeading title="Top Competitors in This Grid" />
        <div className={cn(WL_PANEL, "p-3.5")}>
          <table className={cn(WL_TABLE, "table-fixed")}>
            <thead>
              <tr className={WL_TABLE_HEAD_ROW}>
                <th className={cn(WL_TH, "text-left")}>Business</th>
                <th className={cn(WL_TH, "w-[7rem] text-right")}>Avg Rank</th>
                <th className={cn(WL_TH, "w-[7rem] text-right")}>Top 3</th>
                <th className={cn(WL_TH, "w-[6rem] text-right")}>Rating</th>
                <th className={cn(WL_TH, "w-[6rem] text-right")}>Reviews</th>
              </tr>
            </thead>
            <tbody>
              {padded.map((c, i) =>
                c ? (
                  <tr key={c.key} className={WL_TABLE_ROW}>
                    <td
                      className={cn(WL_TD, "truncate text-left", c.key === view.activeBusiness.key && "font-semibold")}
                      title={c.business}
                    >
                      {c.business}
                    </td>
                    <td className={cn(WL_TD, "text-right tabular-nums")}>
                      {c.summary.rankedPoints > 0 ? formatCanadianNumber(c.summary.avgRank, 1) : "20+"}
                    </td>
                    <td className={cn(WL_TD, "text-right tabular-nums")}>
                      {formatCanadianNumber(c.shareOfVoicePct, 0)}%
                    </td>
                    <td className={cn(WL_TD, "text-right tabular-nums")}>
                      {c.rating == null ? "—" : formatCanadianNumber(c.rating, 1)}
                    </td>
                    <td className={cn(WL_TD, "text-right tabular-nums")}>
                      {c.reviews == null ? "—" : formatCanadianNumber(c.reviews, 0)}
                    </td>
                  </tr>
                ) : (
                  <tr key={`pad-${i}`} className={WL_TABLE_ROW} aria-hidden>
                    <td className={WL_TD} colSpan={5}>
                      {" "}
                    </td>
                  </tr>
                ),
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
