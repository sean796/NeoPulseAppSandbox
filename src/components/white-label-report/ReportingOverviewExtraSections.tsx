import type { GoogleSeoArchiveEntry } from "@/lib/google-seo-updates/google-seo-live-prompt";
import type { TaskSummaryChangelogEntry } from "@/lib/task-summary-email/task-summary-email-types";

export function GoogleNewsReportSection({
  entry,
}: {
  entry: GoogleSeoArchiveEntry | null;
}) {
  if (!entry) return null;
  return (
    <section
      aria-label="Google News report"
      className="flex flex-col gap-3 rounded-md bg-[#141416] px-5 py-4"
      style={{ borderTop: "2px solid #22d3ee" }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-base font-semibold uppercase tracking-wider text-[#22d3ee]">
          Google News
        </span>
        {entry.date ? (
          <span className="text-base tabular-nums text-zinc-400">{entry.date}</span>
        ) : null}
      </div>

      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-bold text-white">{entry.title}</h2>
        {entry.summary?.trim() ? (
          <p className="text-base leading-relaxed text-zinc-300">{entry.summary.trim()}</p>
        ) : null}
      </div>

      {entry.items.length > 0 ? (
        <ul className="divide-y divide-zinc-800/70">
          {entry.items.slice(0, 6).map((item, idx) => (
            <li key={`${item.title}-${idx}`} className="flex flex-col gap-1 py-2.5 first:pt-1 last:pb-0">
              <div className="flex items-start gap-2.5">
                <span
                  className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#22d3ee]"
                  aria-hidden
                />
                <div className="min-w-0 flex-1">
                  <div className="text-base font-semibold text-white">{item.title}</div>
                  {item.whatChanged?.trim() ? (
                    <p className="text-base leading-snug text-zinc-300">{item.whatChanged.trim()}</p>
                  ) : null}
                  {item.postRule?.trim() ? (
                    <p className="mt-0.5 text-base leading-snug text-[#84bd00]">
                      Action: {item.postRule.trim()}
                    </p>
                  ) : null}
                </div>
              </div>
            </li>
          ))}
        </ul>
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
  return (
    <section
      aria-label="Pulse Changelog"
      className="flex flex-col gap-3 rounded-md bg-[#141416] px-5 py-4"
      style={{ borderTop: "2px solid #84bd00" }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-base font-semibold uppercase tracking-wider text-[#84bd00]">
          Pulse Changelog
        </span>
        {entry.date ? (
          <span className="text-base tabular-nums text-zinc-400">{entry.date}</span>
        ) : null}
      </div>

      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-bold text-white">{entry.title}</h2>
        {entry.summary ? (
          <p className="text-base leading-relaxed text-zinc-300">{entry.summary}</p>
        ) : null}
      </div>

      {entry.highlights.length > 0 ? (
        <ul className="space-y-1.5">
          {entry.highlights.map((item, idx) => (
            <li key={idx} className="flex items-start gap-2.5 text-base leading-snug text-zinc-200">
              <span
                className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#84bd00]"
                aria-hidden
              />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      ) : null}

      {entry.sections.length > 0 ? (
        <div className="grid grid-cols-1 gap-3 pt-1 lg:grid-cols-2">
          {entry.sections.map((section, idx) => (
            <div key={`${section.heading}-${idx}`} className="rounded-md bg-black/50 px-4 py-3">
              <h3 className="mb-1.5 text-base font-semibold text-white">{section.heading}</h3>
              <ul className="space-y-1">
                {section.items.map((item, itemIdx) => (
                  <li key={itemIdx} className="flex items-start gap-2 text-base leading-snug text-zinc-300">
                    <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-zinc-500" aria-hidden />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}
