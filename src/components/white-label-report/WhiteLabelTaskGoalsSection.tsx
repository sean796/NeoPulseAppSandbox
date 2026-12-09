import { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, ExternalLink, Target } from "lucide-react";
import type { SeoOutcomeEntry } from "@/lib/reporting/reporting-outcomes-api";
import type { WhiteLabelGscTopPageRow } from "@/lib/white-label-report/white-label-report-types";

type WhiteLabelTaskGoalsSectionProps = {
  entries: SeoOutcomeEntry[];
  topPages: WhiteLabelGscTopPageRow[];
  error?: string | null;
};

function normalizePath(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  try {
    const u = trimmed.startsWith("http") ? new URL(trimmed) : new URL(trimmed, "https://example.com");
    const p = u.pathname.replace(/\/+$/, "").toLowerCase();
    return p || "/";
  } catch {
    return trimmed.replace(/\/+$/, "").toLowerCase() || "/";
  }
}

function daysSince(iso: string): number {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return 0;
  return Math.max(0, Math.floor((Date.now() - ts) / 86_400_000));
}

function statusMeta(entry: SeoOutcomeEntry): { label: string; className: string } {
  const s = (entry.status ?? "pending").toLowerCase();
  if (s === "won" || s === "hit" || (typeof entry.bestDeltaPct === "number" && entry.bestDeltaPct >= 10)) {
    return { label: "Hit", className: "bg-[#84bd00]/15 text-[#84bd00]" };
  }
  if (s === "regressed" || (typeof entry.bestDeltaPct === "number" && entry.bestDeltaPct <= -10)) {
    return { label: "Behind", className: "bg-red-500/15 text-red-300" };
  }
  return { label: "Tracking", className: "bg-cyan-500/15 text-cyan-300" };
}

export function WhiteLabelTaskGoalsSection({
  entries,
  topPages,
  error,
}: WhiteLabelTaskGoalsSectionProps) {
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const topPageByPath = useMemo(() => {
    const map = new Map<string, WhiteLabelGscTopPageRow>();
    for (const row of topPages) {
      const key = normalizePath(row.page);
      if (key && !map.has(key)) {
        map.set(key, row);
      }
    }
    return map;
  }, [topPages]);

  if (error) {
    return (
      <section className="bg-zinc-900/60 px-5 py-4" style={{ borderTop: "2px solid #22d3ee" }}>
        <div className="flex items-center gap-2 text-base font-semibold text-white">
          <Target className="h-4 w-4 text-cyan-400" />
          <span>Task Goal Tracking</span>
        </div>
        <p className="mt-2 text-base text-red-300">Unable to load task goals: {error}</p>
      </section>
    );
  }

  if (entries.length === 0) {
    return null;
  }

  const toggle = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <section
      className="bg-zinc-900/60 px-5 py-4"
      style={{ borderTop: "2px solid #22d3ee" }}
      aria-label="Task Goal Tracking"
    >
      <div className="flex items-center justify-between gap-3 border-b border-zinc-800/80 pb-3">
        <div className="flex items-center gap-2">
          <Target className="h-4 w-4 shrink-0 text-cyan-400" />
          <h2 className="text-base font-semibold text-white">Task Goal Tracking</h2>
        </div>
        <span className="text-base tabular-nums text-zinc-400">
          {entries.length} {entries.length === 1 ? "goal" : "goals"}
        </span>
      </div>

      <ol className="divide-y divide-zinc-800/70">
        {entries.map((entry) => {
          const isOpen = Boolean(expandedIds[entry.id]);
          const badge = statusMeta(entry);
          const elapsed = daysSince(entry.recordedAt);
          const matchedRows = (entry.targetPages ?? [])
            .map((raw) => ({ raw, row: topPageByPath.get(normalizePath(raw)) ?? null }))
            .filter((item) => item.raw.trim().length > 0);
          const totalClicks = matchedRows.reduce((sum, item) => sum + (item.row?.clicks ?? 0), 0);
          const totalImpr = matchedRows.reduce((sum, item) => sum + (item.row?.impressions ?? 0), 0);
          const hasLiveMatch = matchedRows.some((item) => item.row !== null);

          return (
            <li key={entry.id} className="py-2.5">
              <button
                type="button"
                onClick={() => toggle(entry.id)}
                className="flex w-full items-center justify-between gap-3 px-2 py-1.5 text-left transition-colors hover:bg-zinc-900"
                aria-expanded={isOpen}
              >
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  {isOpen ? (
                    <ChevronDown className="h-4 w-4 shrink-0 text-zinc-400" />
                  ) : (
                    <ChevronRight className="h-4 w-4 shrink-0 text-zinc-400" />
                  )}
                  <span
                    className={`inline-flex w-24 shrink-0 items-center justify-center px-2 py-0.5 text-base font-medium ${badge.className}`}
                  >
                    {badge.label}
                  </span>
                  <span className="min-w-0 flex-1 text-base font-medium text-white">
                    {entry.title}
                  </span>
                </div>

                <div className="flex shrink-0 items-center gap-4 text-base tabular-nums text-zinc-400">
                  {hasLiveMatch ? (
                    <span className="text-zinc-200">
                      {totalClicks.toLocaleString()} clicks · {totalImpr.toLocaleString()} impr
                    </span>
                  ) : null}
                  <span>Day {elapsed} / 30</span>
                </div>
              </button>

              {isOpen ? (
                <div className="mt-2 space-y-3 bg-black/50 px-4 py-3.5 text-base">
                  {entry.reasoning?.successMetric ? (
                    <div>
                      <div className="font-semibold text-white">Success Metric</div>
                      <p className="mt-1 leading-relaxed text-[#84bd00]">
                        {entry.reasoning.successMetric}
                      </p>
                    </div>
                  ) : null}

                  {entry.reasoning?.hypothesis ? (
                    <div>
                      <div className="font-semibold text-white">Hypothesis</div>
                      <p className="mt-1 leading-relaxed text-zinc-300">
                        {entry.reasoning.hypothesis}
                      </p>
                    </div>
                  ) : null}

                  {entry.reasoning?.observations && entry.reasoning.observations.length > 0 ? (
                    <div>
                      <div className="font-semibold text-white">Observations &amp; Evidence</div>
                      <ul className="mt-1 list-disc space-y-1 pl-5 text-zinc-300">
                        {entry.reasoning.observations.map((obs, idx) => (
                          <li key={idx} className="leading-relaxed">
                            {obs}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  {matchedRows.length > 0 ? (
                    <div>
                      <div className="font-semibold text-white">
                        Target Pages (Current Report Window)
                      </div>
                      <ul className="mt-1.5 divide-y divide-zinc-800/70 bg-zinc-900/60 px-3">
                        {matchedRows.map(({ raw, row }) => (
                          <li
                            key={raw}
                            className="flex flex-wrap items-center justify-between gap-2 py-2 text-base"
                          >
                            <span className="font-mono text-zinc-200">{raw}</span>
                            {row ? (
                              <span className="tabular-nums text-zinc-300">
                                {row.clicks.toLocaleString()} clicks ·{" "}
                                {row.impressions.toLocaleString()} impr ·{" "}
                                {(row.ctr * 100).toFixed(1)}% CTR · pos {row.position.toFixed(1)}
                              </span>
                            ) : (
                              <span className="text-zinc-500">Not in top pages window</span>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-800/70 pt-2.5 text-base text-zinc-400">
                    <span>
                      Recorded {new Date(entry.recordedAt).toLocaleDateString()} · Route:{" "}
                      {entry.route === "creator_studio" ? "Creator Studio" : "Neo MCP"}
                      {typeof entry.taskId === "number" ? ` · Task #${entry.taskId}` : ""}
                    </span>
                    {entry.receiptDocUrl ? (
                      <a
                        href={entry.receiptDocUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-cyan-400 underline underline-offset-4 hover:opacity-80"
                      >
                        <span>View Plan Receipt Doc</span>
                        <ExternalLink className="h-4 w-4" />
                      </a>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
