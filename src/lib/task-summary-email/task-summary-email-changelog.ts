/**
 * Map Neo Digital Changelog archive entries into the weekly Summary email draft.
 */

import type { ChangelogEntry } from "@/lib/changelog/changelog-api";
import type { TaskSummaryChangelogEntry } from "@/lib/task-summary-email/task-summary-email-types";

function toIsoDay(value: string): string {
  return value.trim().slice(0, 10);
}

export function mapChangelogEntryForSummary(entry: ChangelogEntry): TaskSummaryChangelogEntry {
  const fromHighlights = (entry.highlights ?? []).map((item) => item.trim()).filter(Boolean);
  const fromSections = (entry.sections ?? [])
    .flatMap((section) => section.items ?? [])
    .map((item) => item.trim())
    .filter(Boolean);
  const merged: string[] = [];
  const seen = new Set<string>();
  for (const item of [...fromHighlights, ...fromSections]) {
    const key = item.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(item);
    if (merged.length >= 10) break;
  }
  return {
    id: entry.id,
    date: toIsoDay(entry.date),
    title: entry.title.trim(),
    summary: "",
    highlights: merged,
    sections: [],
  };
}

/**
 * Pick one changelog entry for the weekly Summary.
 *
 * Normally use the newest entry whose date falls inside the task report week.
 * If a newer archive entry was published after the week ended (for example
 * Generate ran on Monday for last week's git pack), show that entry so the
 * Summary matches the latest git summary the user asked for.
 */
export function selectChangelogEntriesForSummary(
  entries: ChangelogEntry[],
  rangeStartIso: string,
  rangeEndIso: string,
): TaskSummaryChangelogEntry[] {
  const start = toIsoDay(rangeStartIso);
  const end = toIsoDay(rangeEndIso);
  const sorted = [...entries].sort((a, b) => {
    const byDate = toIsoDay(b.date).localeCompare(toIsoDay(a.date));
    if (byDate !== 0) return byDate;
    return (b.createdAt ?? "").localeCompare(a.createdAt ?? "");
  });
  if (sorted.length === 0) return [];

  const globalNewest = sorted[0];
  const globalDay = toIsoDay(globalNewest.date);
  const globalRangeFrom = toIsoDay(globalNewest.rangeFrom ?? globalNewest.date);
  // Changelog published after the report week but covering work from that week (git summary).
  if (globalDay > end && globalRangeFrom <= end) {
    const mapped = mapChangelogEntryForSummary(globalNewest);
    return mapped.title.length > 0 ? [mapped] : [];
  }

  const inRange = sorted.filter((entry) => {
    const day = toIsoDay(entry.date);
    return day >= start && day <= end;
  });
  const pick = inRange[0] ?? globalNewest;
  const mapped = mapChangelogEntryForSummary(pick);
  return mapped.title.length > 0 ? [mapped] : [];
}
