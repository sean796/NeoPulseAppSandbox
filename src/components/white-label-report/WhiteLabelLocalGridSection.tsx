import { useEffect, useMemo, useState } from "react";
import type { LocalGridScanDocument } from "@/lib/local-grid-studio/local-grid-types";
import type { WhiteLabelLocalGridPayload } from "@/lib/white-label-report/white-label-report-types";
import { whiteLabelLocalGridScanForSlot } from "@/lib/white-label-report/white-label-local-grid-scan";
import { aggregateLocalGridScan } from "@/lib/local-grid-studio/local-grid-aggregator";
import {
  localGridLocationTabKey,
  localGridLocationTabLabel,
} from "@/components/organic-dashboard/local-grid/local-grid-panel-helpers";
import { LocalGridLocationTabBar } from "@/components/organic-dashboard/local-grid/LocalGridLocationTabBar";
import { LocalGridMapCanvas } from "@/components/organic-dashboard/local-grid/LocalGridMapCanvas";
import { formatCanadianNumber } from "@/lib/gsc-reporting/gsc-number-format";
import {
  WL_KPI_CARD,
  WL_KPI_GAP,
  WL_KPI_LABEL,
  WL_KPI_PAD,
  WL_KPI_VALUE,
  WL_PANEL,
  WL_PANEL_PAD,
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
    <div className={cn(WL_KPI_CARD, "flex min-h-[96px] flex-col justify-between text-left", WL_KPI_PAD)}>
      <span className={WL_KPI_LABEL}>{label}</span>
      <p className={WL_KPI_VALUE}>{value}</p>
    </div>
  );
}

function scansFromPayload(localGrid?: WhiteLabelLocalGridPayload | null): LocalGridScanDocument[] {
  if (!localGrid) return [];
  if (Array.isArray(localGrid.scans) && localGrid.scans.length > 0) {
    return localGrid.scans.filter((s) => s.points.length > 0);
  }
  if (localGrid.scan && localGrid.scan.points.length > 0) {
    return [localGrid.scan];
  }
  return [];
}

function WhiteLabelLocalGridScanBlock({ scan }: { scan: LocalGridScanDocument }) {
  const [selectedPointId, setSelectedPointId] = useState<string | null>(null);
  const view = useMemo(
    () => (scan.points.length > 0 ? aggregateLocalGridScan(scan.points, scan.targetBusiness) : null),
    [scan],
  );

  if (!view) return null;

  const { summary } = view;
  const competitors = view.competitors.slice(0, COMPETITOR_SLOTS);
  const padded = [...competitors, ...Array(Math.max(0, COMPETITOR_SLOTS - competitors.length)).fill(null)];

  return (
    <article className="space-y-6" aria-label={scan.keyword}>
      <div className="space-y-1">
        <p className="h-6 truncate text-base font-semibold tabular-nums text-[var(--wl-ink)]">
          {scan.keyword}
        </p>
        {scan.targetBusiness?.address?.trim() ? (
          <p className="truncate text-base text-[var(--wl-muted)]">{scan.targetBusiness.address.trim()}</p>
        ) : null}
        <p className="h-6 truncate text-base tabular-nums text-[var(--wl-muted)]">
          {scan.scanDateLabel} · {scan.scanSize} grid, {scan.distance} {scan.distanceMeasure}
        </p>
      </div>

      <div className={cn("grid sm:grid-cols-3", WL_KPI_GAP)}>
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
        <div className={cn(WL_PANEL, WL_PANEL_PAD)}>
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
    </article>
  );
}

export function WhiteLabelLocalGridSection({ localGrid }: { localGrid?: WhiteLabelLocalGridPayload | null }) {
  const scans = useMemo(() => scansFromPayload(localGrid), [localGrid]);
  const scanById = useMemo(() => new Map(scans.map((s) => [s.scanId, s] as const)), [scans]);
  const [activeLocationId, setActiveLocationId] = useState<string>("");

  const locationSlots = useMemo(() => {
    const fromWorkspace = localGrid?.locations?.filter((loc) => loc.id.trim() !== "") ?? [];
    const raw =
      fromWorkspace.length >= 2
        ? fromWorkspace
        : scans.map((scan) => ({
            id: scan.scanId,
            scanId: scan.scanId,
            address: scan.targetBusiness?.address,
          }));
    // Same street stays one tab. Two stores in one city keep separate tabs.
    const seen = new Set<string>();
    const unique: typeof raw = [];
    for (const slot of raw) {
      const address = slot.address?.trim() || scanById.get(slot.scanId)?.targetBusiness?.address;
      const key = localGridLocationTabKey(address) || slot.scanId || slot.id;
      if (!key || seen.has(key)) continue;
      seen.add(key);
      unique.push(slot);
    }
    return unique;
  }, [localGrid?.locations, scans, scanById]);

  const locationTabs = useMemo(
    () =>
      locationSlots.map((slot, index) => {
        const scan = scanById.get(slot.scanId);
        const named = "label" in slot ? slot.label?.trim() : "";
        return {
          id: slot.id,
          label:
            named ||
            localGridLocationTabLabel({
              address: slot.address?.trim() || scan?.targetBusiness?.address,
              scanIndex: index,
            }),
        };
      }),
    [locationSlots, scanById],
  );

  useEffect(() => {
    if (locationSlots.length === 0) {
      setActiveLocationId("");
      return;
    }
    if (!locationSlots.some((slot) => slot.id === activeLocationId)) {
      setActiveLocationId(locationSlots[0]!.id);
    }
  }, [locationSlots, activeLocationId]);

  const activeSlot =
    locationSlots.find((slot) => slot.id === activeLocationId) ?? locationSlots[0] ?? null;
  const activeScan = activeSlot
    ? whiteLabelLocalGridScanForSlot(activeSlot, scans)
    : scans[0] ?? null;

  if (scans.length === 0) {
    return (
      <section className="space-y-3" aria-label="Local Grid">
        <WhiteLabelSectionHeading title="Local Grid" />
        <div className={WL_UNAVAILABLE} role="status">
          {localGrid?.error?.trim() || "No Local Grid scan for this property yet."}
        </div>
      </section>
    );
  }

  return (
    <section className="space-y-6" aria-label="Local Grid">
      <WhiteLabelSectionHeading title="Local Grid" />
      {locationTabs.length >= 2 ? (
        <LocalGridLocationTabBar
          variant="report"
          tabs={locationTabs}
          activeId={activeSlot?.id ?? ""}
          onSelect={setActiveLocationId}
        />
      ) : null}
      {activeScan ? (
        <WhiteLabelLocalGridScanBlock key={activeScan.scanId} scan={activeScan} />
      ) : (
        <div className={WL_UNAVAILABLE} role="status">
          No grid scan saved for this location yet.
        </div>
      )}
    </section>
  );
}