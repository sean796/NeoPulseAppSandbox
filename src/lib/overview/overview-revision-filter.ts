import type { OverviewRow } from "@/components/overview/overview-meta-row-types";

export type OverviewRevisionsFilter = "all" | "stale" | "fresh";

export const OVERVIEW_REVISIONS_FRESH_WINDOW_DAYS = 7;
export const OVERVIEW_REVISIONS_FRESH_WINDOW_MS =
  OVERVIEW_REVISIONS_FRESH_WINDOW_DAYS * 24 * 60 * 60 * 1000;

export const OVERVIEW_REVISIONS_FILTER_OPTIONS: ReadonlyArray<{
  value: OverviewRevisionsFilter;
  label: string;
}> = [
  { value: "all", label: "All" },
  { value: "stale", label: "Stale posts" },
  { value: "fresh", label: "Fresh" },
];

/**
 * Parse a WordPress GMT timestamp (`YYYY-MM-DD HH:MM:SS`, `YYYY-MM-DDTHH:MM:SS`, or ISO UTC)
 * into UTC epoch milliseconds. Returns null for empty, zero-date, or invalid inputs.
 */
export function parseWpGmtTimestampMs(raw?: string | null): number | null {
  const s = (raw ?? "").trim();
  if (!s || s.startsWith("0000-00-00")) return null;

  let normalized = s;
  if (s.includes(" ") && !s.includes("T")) {
    normalized = s.replace(" ", "T");
  }
  const hasZone =
    normalized.endsWith("Z") ||
    normalized.endsWith("z") ||
    /[+-]\d{2}:?\d{2}$/.test(normalized);
  if (!hasZone) {
    normalized = `${normalized}Z`;
  }

  const ms = Date.parse(normalized);
  return Number.isFinite(ms) && ms > 0 ? ms : null;
}

/** True when the row carries real WordPress revision metadata from inventory. */
export function overviewRowHasRevisionMetadata(row: OverviewRow): boolean {
  return (
    row.wpRevisionCount !== undefined || row.wpLastRevisionGmt !== undefined
  );
}

/** True when at least one row in the list already has WordPress revision metadata loaded. */
export function overviewRowsHaveRevisionMetadata(rows: OverviewRow[]): boolean {
  return rows.some(overviewRowHasRevisionMetadata);
}

/**
 * True when the post has an actual WordPress revision within the last 7 days.
 * Uses only real WordPress revision data (`wpRevisionCount` + `wpLastRevisionGmt`).
 */
export function isOverviewRowFreshByRevisions(
  row: OverviewRow,
  nowMs: number = Date.now(),
): boolean {
  if (row.wpRevisionCount !== undefined) {
    if (row.wpRevisionCount <= 0) return false;
    const revMs = parseWpGmtTimestampMs(row.wpLastRevisionGmt);
    if (revMs === null) return false;
    return nowMs - revMs <= OVERVIEW_REVISIONS_FRESH_WINDOW_MS;
  }

  if (row.wpLastRevisionGmt !== undefined) {
    const revMs = parseWpGmtTimestampMs(row.wpLastRevisionGmt);
    if (revMs === null) return false;
    return nowMs - revMs <= OVERVIEW_REVISIONS_FRESH_WINDOW_MS;
  }

  return false;
}

export function overviewRowMatchesRevisionsFilter(
  row: OverviewRow,
  filter: OverviewRevisionsFilter,
  nowMs: number = Date.now(),
): boolean {
  if (filter === "all") return true;
  const fresh = isOverviewRowFreshByRevisions(row, nowMs);
  return filter === "fresh" ? fresh : !fresh;
}

/**
 * Short label for the dock row showing the last WordPress revision date.
 * Uses YYYY-MM-DD from `wpLastRevisionGmt`, or "No revisions" when count is 0 / date missing.
 */
export function formatOverviewRevisionDateLabel(row: OverviewRow): string {
  if (row.wpRevisionCount !== undefined && row.wpRevisionCount <= 0) {
    return "No revisions";
  }
  const revMs = parseWpGmtTimestampMs(row.wpLastRevisionGmt);
  if (revMs === null) {
    if (row.wpLastRevisionGmt !== undefined || row.wpRevisionCount !== undefined) {
      return "No revisions";
    }
    return "Revision…";
  }
  return new Date(revMs).toISOString().slice(0, 10);
}
