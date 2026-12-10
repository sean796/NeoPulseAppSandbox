import { useEffect } from "react";
import { NotebookPen, X } from "lucide-react";
import type { ClientMeetingNotes } from "@/lib/reporting/reporting-overview-brief";
import { formatCount } from "@/lib/task-summary-email/task-summary-email-card-html";
import {
  toneMeta,
  type TaskSummaryClientCard,
} from "@/lib/task-summary-email/task-summary-email-types";

export function ClientMeetingNotesDrawer({
  card,
  meetingNotes,
  onClose,
}: {
  card: TaskSummaryClientCard | null;
  meetingNotes: ClientMeetingNotes | null;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!card) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [card, onClose]);

  if (!card) return null;

  const tone = toneMeta(card.tone);
  const { sessionsMonthly, sessionsMonthlyPct, aiVisibilityPct, seasonLabel, monthLabel } =
    card.metrics;

  return (
    <div
      className="fixed inset-0 z-50 flex"
      role="dialog"
      aria-modal="true"
      aria-label={`${card.name} AISEO meeting brief`}
    >
      <aside
        className="flex h-full w-full max-w-xl flex-col bg-[#111113] text-white shadow-2xl"
        style={{ borderRight: `2px solid ${tone.border}` }}
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-zinc-800/90 px-6 py-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <NotebookPen className="h-4 w-4 shrink-0 text-primary" aria-hidden />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="truncate text-lg font-bold text-white">{card.name}</h2>
                <span
                  className="shrink-0 rounded-full px-2.5 py-0.5 text-base font-bold"
                  style={{ background: tone.badgeBg, color: tone.badgeText }}
                >
                  {tone.label}
                </span>
              </div>
              <p className="text-base text-zinc-400">AISEO Meeting Brief</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close meeting brief"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded bg-zinc-900 text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>

        <div className="grid shrink-0 grid-cols-3 gap-2 border-b border-zinc-800/80 bg-zinc-950/60 px-6 py-3 tabular-nums">
          <div className="bg-zinc-900/90 px-3 py-2">
            <div className="text-base text-zinc-400">{monthLabel || "Sessions"}</div>
            <div className="text-base font-bold text-white">
              {sessionsMonthly !== null ? formatCount(sessionsMonthly) : "-"}
              {sessionsMonthlyPct !== null ? (
                <span className="ml-1.5 text-base font-semibold text-zinc-400">
                  ({sessionsMonthlyPct > 0 ? "+" : ""}
                  {Math.round(sessionsMonthlyPct)}%)
                </span>
              ) : null}
            </div>
          </div>
          <div className="bg-zinc-900/90 px-3 py-2">
            <div className="text-base text-zinc-400">AI Visibility</div>
            <div className="text-base font-bold text-white">
              {aiVisibilityPct !== null ? `${aiVisibilityPct.toFixed(1)}%` : "Untracked"}
            </div>
          </div>
          <div className="bg-zinc-900/90 px-3 py-2">
            <div className="text-base text-zinc-400">Season</div>
            <div className="truncate text-base font-bold text-white">{seasonLabel || "Normal"}</div>
          </div>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {meetingNotes ? (
            <>
              <section
                className="bg-zinc-900/70 px-4 py-3.5"
                style={{ borderLeft: `3px solid ${tone.border}` }}
              >
                <h3 className="text-base font-semibold uppercase tracking-wider text-zinc-400">
                  Executive Brief
                </h3>
                <p className="mt-1.5 text-base leading-relaxed text-zinc-100">
                  {meetingNotes.executiveSummary}
                </p>
              </section>

              <section className="space-y-2.5">
                <h3 className="text-base font-semibold uppercase tracking-wider text-primary">
                  Site Performance Highlights
                </h3>
                <ul className="space-y-2">
                  {meetingNotes.siteHighlights.map((point, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2.5 bg-zinc-900/60 px-3.5 py-2.5 text-base leading-relaxed text-zinc-200"
                    >
                      <span
                        className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary"
                        aria-hidden
                      />
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
              </section>

              <section className="space-y-2.5">
                <h3 className="text-base font-semibold uppercase tracking-wider text-[#22d3ee]">
                  Work &amp; Tasks Shipped / Active
                </h3>
                <ul className="space-y-2">
                  {meetingNotes.workAndTasks.map((item, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2.5 bg-zinc-900/60 px-3.5 py-2.5 text-base leading-relaxed text-zinc-200"
                    >
                      <span
                        className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#22d3ee]"
                        aria-hidden
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </section>

              <section className="space-y-2.5">
                <h3 className="text-base font-semibold uppercase tracking-wider text-[#f59e0b]">
                  Next 30-Day AISEO Game Plan
                </h3>
                <ul className="space-y-2">
                  {meetingNotes.nextMonthFocus.map((focus, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2.5 bg-zinc-900/60 px-3.5 py-2.5 text-base leading-relaxed text-zinc-200"
                    >
                      <span
                        className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#f59e0b]"
                        aria-hidden
                      />
                      <span>{focus}</span>
                    </li>
                  ))}
                </ul>
              </section>
            </>
          ) : (
            <div className="bg-zinc-900/70 px-4 py-4 text-base text-zinc-400">
              No meeting brief cached for this account yet. Refresh the brief in the Reporting
              Overview Hub and re-share the link to generate client-specific meeting briefs.
            </div>
          )}
        </div>
      </aside>

      <button
        type="button"
        aria-label="Close meeting brief backdrop"
        onClick={onClose}
        className="flex-1 bg-black/60"
      />
    </div>
  );
}
