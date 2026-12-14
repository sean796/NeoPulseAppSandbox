import type { LocalGridScanDocument } from "@/lib/local-grid-studio/local-grid-types";
import { localGridLocationTabKey } from "@/components/organic-dashboard/local-grid/local-grid-panel-helpers";

/** Use the slot scan id, or the saved scan for that place when the id is missing. */
export function whiteLabelLocalGridScanForSlot(
  slot: { scanId?: string; address?: string },
  scans: LocalGridScanDocument[],
): LocalGridScanDocument | null {
  const scanId = slot.scanId?.trim() ?? "";
  if (scanId) {
    const byId = scans.find((scan) => scan.scanId === scanId);
    if (byId) return byId;
  }
  const want = localGridLocationTabKey(slot.address);
  if (!want) return null;
  return scans.find((scan) => localGridLocationTabKey(scan.targetBusiness?.address) === want) ?? null;
}
