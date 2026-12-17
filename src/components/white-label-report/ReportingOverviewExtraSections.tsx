import type { GoogleSeoArchiveEntry } from "@/lib/google-seo-updates/google-seo-live-prompt";
import type { TaskSummaryChangelogEntry } from "@/lib/task-summary-email/task-summary-email-types";

function firstShortSentence(raw: string | undefined, maxLen = 150): string {
  const cleaned = (raw ?? "")
    .replace(/^\s*[-•*]\s+/, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "";
  const dotIdx = cleaned.indexOf(". ");
  const sentence = dotIdx > 18 && dotIdx < maxLen ? cleaned.slice(0, dotIdx + 1) : cleaned;
  return sentence.length > maxLen ? `${sentence.slice(0, maxLen - 1).trimEnd()}…` : sentence;
}

/** Highlights for the sites overview. Hidden when there is nothing to show. */
export function SitesOverviewHighlights({ items }: { items: string[] }) {
  if (items.length === 0) return null;
  return (
    <section
      aria-label="Highlights"
      className="flex flex-col gap-2 bg-zinc-900/60 px-5 py-4"
      style={{ borderTop: "2px solid var(--app-section-highlights, #84bd00)" }}
    >
      <h3 className="text-base font-semibold" style={{ color: "var(--app-section-highlights, #84bd00)" }}>
        Highlights
      </h3>
      <ul className="flex flex-col gap-2">
        {items.map((item) => (
          <li key={item} className="text-base leading-snug text-zinc-200">
            {item}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function GoogleNewsReportSection({
  entry,
}: {
  entry: GoogleSeoArchiveEntry | null;
}) {
  if (!entry) return null;
  const bullets = entry.items.slice(0, 4);
  return (
    <section
      aria-label="Google News report"
      className="flex flex-col gap-2.5 rounded-md bg-[#141416] px-5 py-3.5"
      style={{ borderTop: "2px solid #22d3ee" }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="shrink-0 text-base font-semibold uppercase tracking-wider text-[#22d3ee]">
            Google News
          </span>
          <span className="truncate text-base font-semibold text-white">{entry.title}</span>
        </div>
        {entry.date ? (
          <span className="shrink-0 text-base tabular-nums text-zinc-400">{entry.date}</span>
        ) : null}
      </div>

      {bullets.length > 0 ? (
        <ul className="space-y-1.5">
          {bullets.map((item, idx) => {
            const blurb = firstShortSentence(item.whatChanged);
            return (
              <li
                key={`${item.title}-${idx}`}
                className="flex items-start gap-2.5 text-base leading-snug text-zinc-300"
              >
                <span
                  className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#22d3ee]"
                  aria-hidden
                />
                <span className="min-w-0">
                  <strong className="font-semibold text-white">{item.title}</strong>
                  {blurb ? `: ${blurb}` : ""}
                </span>
              </li>
            );
          })}
        </ul>
      ) : entry.summary?.trim() ? (
        <p className="text-base leading-snug text-zinc-300">
          {firstShortSentence(entry.summary, 220)}
        </p>
      ) : null}
    </section>
  );
}

export function PulseChangelogSection({
  entry,
}: {
  entry: TaskSummaryChangelogEntry | null;
}) {
  if (!entry) return null;
  const bullets =
    entry.highlights.length > 0
      ? entry.highlights.slice(0, 5)
      : entry.sections.flatMap((s) => s.items).slice(0, 5);
  return (
    <section
      aria-label="Pulse Changelog"
      className="flex flex-col gap-2.5 rounded-md bg-[#141416] px-5 py-3.5"
      style={{ borderTop: "2px solid #84bd00" }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="shrink-0 text-base font-semibold uppercase tracking-wider text-[#84bd00]">
            Pulse Changelog
          </span>
          <span className="truncate text-base font-semibold text-white">{entry.title}</span>
        </div>
        {entry.date ? (
          <span className="shrink-0 text-base tabular-nums text-zinc-400">{entry.date}</span>
        ) : null}
      </div>

      {bullets.length > 0 ? (
        <ul className="space-y-1.5">
          {bullets.map((item, idx) => (
            <li key={idx} className="flex items-start gap-2.5 text-base leading-snug text-zinc-200">
              <span
                className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#84bd00]"
                aria-hidden
              />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      ) : entry.summary ? (
        <p className="text-base leading-snug text-zinc-300">
          {firstShortSentence(entry.summary, 220)}
        </p>
      ) : null}
    </section>
  );
}
