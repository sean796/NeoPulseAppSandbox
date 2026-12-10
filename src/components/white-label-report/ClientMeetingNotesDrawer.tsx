import { useCallback, useEffect, useState } from "react";
import { AlertCircle, ExternalLink, NotebookPen, RefreshCw, X } from "lucide-react";
import type { PriorityFix } from "@/lib/reporting/reporting-overview-brief";
import {
  fetchClientMeetingBrief,
  type DeepClientMeetingBrief,
  type MonthlyEditorialSummary,
} from "@/lib/reporting/reporting-overview-share-api";
import { formatCount } from "@/lib/task-summary-email/task-summary-email-card-html";
import {
  toneMeta,
  type TaskSummaryClientCard,
} from "@/lib/task-summary-email/task-summary-email-types";

const briefCacheBySiteId = new Map<string, DeepClientMeetingBrief>();

export function ClientMeetingNotesDrawer({
  card,
  shareToken,
  fixes,
  monthlyEditorial,
  onClose,
}: {
  card: TaskSummaryClientCard | null;
  shareToken?: string;
  fixes?: PriorityFix[];
  monthlyEditorial?: MonthlyEditorialSummary | null;
  onClose: () => void;
}) {
  const [brief, setBrief] = useState<DeepClientMeetingBrief | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadBrief = useCallback(
    async (target: TaskSummaryClientCard, forceRefresh: boolean, signal?: AbortSignal) => {
      if (!forceRefresh) {
        const mem = briefCacheBySiteId.get(target.siteId);
        if (mem) {
          setBrief(mem);
          setError(null);
          setLoading(false);
          return;
        }
      }
      setLoading(true);
      setError(null);
      try {
        const res = await fetchClientMeetingBrief({
          siteId: target.siteId,
          siteName: target.name,
          wlk: shareToken,
          forceRefresh,
          cardMetrics: target.metrics as unknown as Record<string, unknown>,
          fixes,
          monthlyEditorial,
          signal,
        });
        if (signal?.aborted) return;
        if (res.brief) {
          briefCacheBySiteId.set(target.siteId, res.brief);
          setBrief(res.brief);
        }
      } catch (err) {
        if (!signal?.aborted) {
          setError(err instanceof Error ? err.message : "Failed to load meeting brief.");
        }
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
        }
      }
    },
    [fixes, monthlyEditorial, shareToken],
  );

  useEffect(() => {
    if (!card) return;
    const ctrl = new AbortController();
    setBrief(briefCacheBySiteId.get(card.siteId) ?? null);
    void loadBrief(card, false, ctrl.signal);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      ctrl.abort();
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [card, loadBrief, onClose]);

  if (!card) return null;

  const tone = toneMeta(card.tone);
  const { sessionsMonthly, sessionsMonthlyPct, aiVisibilityPct, seasonLabel, monthLabel } =
    card.metrics;
  const publishedPosts = [
    ...(monthlyEditorial?.posts ?? []),
    ...(monthlyEditorial?.sap ?? []),
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex"
      role="dialog"
      aria-modal="true"
      aria-label={`${card.name} AISEO meeting brief`}
    >
      <aside
        className="flex h-full w-full max-w-2xl flex-col bg-[#111113] text-white shadow-2xl"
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
              <p className="text-base text-zinc-400">AISEO Meeting Brief (Lead Handoff)</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadBrief(card, true)}
              title="Regenerate detailed meeting brief"
              aria-label="Regenerate meeting brief"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded bg-zinc-900 text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-white disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} aria-hidden />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close meeting brief"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded bg-zinc-900 text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-white"
            >
              <X className="h-4 w-4" aria-hidden />
            </button>
          </div>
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

        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {error ? (
            <div
              className="flex items-center justify-between gap-3 bg-zinc-900/80 px-4 py-3.5 text-base text-zinc-200"
              style={{ borderLeft: "3px solid #ef4444" }}
            >
              <div className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 text-[#ef4444]" aria-hidden />
                <span>{error}</span>
              </div>
              <button
                type="button"
                onClick={() => void loadBrief(card, true)}
                className="shrink-0 bg-zinc-800 px-3 py-1 text-base font-medium text-white hover:bg-zinc-700"
              >
                Retry
              </button>
            </div>
          ) : null}

          {loading && !brief ? (
            <div className="space-y-4">
              <div className="bg-zinc-900/70 px-4 py-4">
                <div className="text-base font-semibold text-primary">
                  Building full AISEO Meeting Brief from live GSC, GA4, GBP, AI visibility, and Tasks...
                </div>
                <div className="mt-3 space-y-2">
                  <div className="h-4 w-full animate-pulse bg-zinc-800" />
                  <div className="h-4 w-11/12 animate-pulse bg-zinc-800/70" />
                  <div className="h-4 w-4/5 animate-pulse bg-zinc-800/60" />
                </div>
              </div>
              <div className="space-y-2.5">
                <div className="h-20 w-full animate-pulse bg-zinc-900/60" />
                <div className="h-20 w-full animate-pulse bg-zinc-900/60" />
                <div className="h-20 w-full animate-pulse bg-zinc-900/60" />
              </div>
            </div>
          ) : brief ? (
            <>
              <section
                className="bg-zinc-900/60"
                style={{ borderLeft: `3px solid ${tone.border}` }}
              >
                <div className="px-4 pt-3.5 pb-2">
                  <span className="inline-block bg-black px-3 py-1 text-base font-semibold uppercase tracking-wider text-zinc-200">
                    Executive Brief
                  </span>
                </div>
                <ul className="divide-y divide-zinc-800/80 px-4 pb-2">
                  {brief.executiveBullets.map((item, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2.5 py-2.5 text-base leading-relaxed text-zinc-100"
                    >
                      <span
                        className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full"
                        style={{ background: tone.border }}
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </section>

              {brief.channelDeepDive.length > 0 ? (
                <section className="space-y-3">
                  {brief.channelDeepDive.map((item, idx) => (
                    <div key={idx} className="bg-zinc-900/60">
                      <div className="px-4 pt-3.5 pb-2">
                        <span className="inline-block bg-black px-3 py-1 text-base font-semibold uppercase tracking-wider text-primary">
                          {item.channel}
                        </span>
                      </div>
                      <ul className="divide-y divide-zinc-800/80 px-4 pb-2">
                        {item.bullets.map((bullet, bulletIdx) => (
                          <li
                            key={bulletIdx}
                            className="flex items-start gap-2.5 py-2.5 text-base leading-relaxed text-zinc-200"
                          >
                            <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-zinc-500" />
                            <span>{bullet}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </section>
              ) : null}

              {brief.workCompletedAndImpact.length > 0 || publishedPosts.length > 0 ? (
                <section className="bg-zinc-900/60">
                  <div className="px-4 pt-3.5 pb-2">
                    <span className="inline-block bg-black px-3 py-1 text-base font-semibold uppercase tracking-wider text-[#22d3ee]">
                      Work Completed
                    </span>
                  </div>
                  {brief.workCompletedAndImpact.length > 0 ? (
                    <ul className="divide-y divide-zinc-800/80 px-4 pb-2">
                      {brief.workCompletedAndImpact.map((item, idx) => (
                        <li
                          key={idx}
                          className="flex items-start gap-2.5 py-2.5 text-base leading-relaxed text-zinc-200"
                        >
                          <span
                            className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#22d3ee]"
                            aria-hidden
                          />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {publishedPosts.length > 0 ? (
                    <div className="border-t border-zinc-800/80 px-4 py-3">
                      <span className="inline-block bg-black px-3 py-1 text-base font-semibold uppercase tracking-wider text-zinc-300">
                        Published ({monthlyEditorial?.month ?? "This Month"})
                      </span>
                      <ul className="mt-2 divide-y divide-zinc-800/80">
                        {publishedPosts.map((post) => (
                          <li
                            key={post.id}
                            className="flex items-center justify-between gap-2 py-2 text-base"
                          >
                            <a
                              href={post.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex min-w-0 items-center gap-1.5 text-zinc-200 underline decoration-zinc-700 hover:text-primary"
                            >
                              <span className="truncate">{post.title}</span>
                              <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden />
                            </a>
                            <span className="shrink-0 text-base text-zinc-500">{post.date}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </section>
              ) : null}

              {brief.next30DayPlan.length > 0 ? (
                <section className="bg-zinc-900/60">
                  <div className="px-4 pt-3.5 pb-2">
                    <span className="inline-block bg-black px-3 py-1 text-base font-semibold uppercase tracking-wider text-[#f59e0b]">
                      Next 30-Day Plan
                    </span>
                  </div>
                  <ul className="divide-y divide-zinc-800/80 px-4 pb-2">
                    {brief.next30DayPlan.map((step, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-2.5 py-2.5 text-base leading-relaxed text-zinc-200"
                      >
                      <span
                        className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#f59e0b]"
                        aria-hidden
                      />
                      <span>{step}</span>
                    </li>
                    ))}
                  </ul>
                </section>
              ) : null}

              {brief.clientCallScript.length > 0 ? (
                <section className="bg-zinc-900/60" style={{ borderLeft: "3px solid #84bd00" }}>
                  <div className="px-4 pt-3.5 pb-2">
                    <span className="inline-block bg-black px-3 py-1 text-base font-semibold uppercase tracking-wider text-zinc-200">
                      Call Talking Points
                    </span>
                  </div>
                  <ul className="divide-y divide-zinc-800/80 px-4 pb-2">
                    {brief.clientCallScript.map((line, idx) => (
                      <li
                        key={idx}
                        className="py-2.5 text-base leading-relaxed text-zinc-100"
                      >
                        &ldquo;{line}&rdquo;
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
            </>
          ) : null}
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
