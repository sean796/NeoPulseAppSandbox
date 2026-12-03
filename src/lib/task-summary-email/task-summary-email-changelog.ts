/**
 * Map Neo Digital Changelog archive entries into the weekly Summary email draft.
 */

import type { ChangelogEntry } from "@/lib/changelog/changelog-api";
import type { TaskSummaryChangelogEntry } from "@/lib/task-summary-email/task-summary-email-types";

function toIsoDay(value: string): string {
  return value.trim().slice(0, 10);
}

export function mapChangelogEntryForSummary(entry: ChangelogEntry): TaskSummaryChangelogEntry {
  return {
    id: entry.id,
    date: toIsoDay(entry.date),
    title: entry.title.trim(),
    summary: (entry.summary ?? "").trim(),
    highlights: (entry.highlights ?? []).map((item) => item.trim()).filter(Boolean),
    sections: (entry.sections ?? [])
      .map((section) => ({
        heading: section.heading.trim(),
        items: (section.items ?? []).map((item) => item.trim()).filter(Boolean),
      }))
      .filter((section) => section.heading.length > 0 && section.items.length > 0),
  };
}

/**
 * Pick the single newest changelog entry inside the weekly range.
 * If none overlap, append the newest entry overall so the weekly still includes Pulse product news.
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
  const inRange = sorted.filter((entry) => {
    const day = toIsoDay(entry.date);
    return day >= start && day <= end;
  });
  const candidates = (inRange.length > 0 ? inRange : sorted)
    .map(mapChangelogEntryForSummary)
    .filter((entry) => entry.title.length > 0);
  return candidates.slice(0, 1);
}
