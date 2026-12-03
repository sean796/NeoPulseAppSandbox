/**
 * Ground weekly Summary email and executive summary in the Google SEO Updates archive.
 */

import type { GoogleSeoArchiveEntry } from "@/lib/google-seo-updates/google-seo-live-prompt";

export function selectLatestGoogleSeoEntryForSummary(
  entries: GoogleSeoArchiveEntry[],
): GoogleSeoArchiveEntry | null {
  const sorted = [...entries]
    .filter((entry) => entry.title.trim().length > 0)
    .sort((a, b) => {
      const byDate = b.date.localeCompare(a.date);
      if (byDate !== 0) return byDate;
      return b.id.localeCompare(a.id);
    });
  return sorted[0] ?? null;
}

/** Compact packet for the weekly Summary writer prompt. */
export function buildGoogleSeoNewsletterPromptContext(
  entry: GoogleSeoArchiveEntry,
): string {
  return JSON.stringify({
    date: entry.date,
    title: entry.title.trim(),
    summary: (entry.summary ?? "").trim(),
    items: entry.items.slice(0, 8).map((item) => ({
      title: item.title.trim(),
      whatChanged: item.whatChanged.trim(),
      postRule: item.postRule.trim(),
    })),
  });
}
