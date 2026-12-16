import { useMemo, useState } from "react";
import { CheckCircle2, ChevronDown, Circle, ExternalLink, Target } from "lucide-react";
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

function statusMeta(entry: SeoOutcomeEntry): { label: string; className: string; border: string } {
  const s = (entry.status ?? "pending").toLowerCase();
  if (s === "won" || s === "hit" || (typeof entry.bestDeltaPct === "number" && entry.bestDeltaPct >= 10)) {
    return { label: "Hit", className: "bg-[#84bd00]/15 text-[#84bd00]", border: "#84bd00" };
  }
  if (s === "regressed" || (typeof entry.bestDeltaPct === "number" && entry.bestDeltaPct <= -10)) {
    return { label: "Behind", className: "bg-red-500/15 text-red-300", border: "#ef4444" };
  }
  return { label: "Tracking", className: "bg-cyan-500/15 text-cyan-300", border: "#22d3ee" };
}

function GoalStatusIcon({ hit }: { hit: boolean }) {
  return hit ? (
    <CheckCircle2 className="h-5 w-5 shrink-0 text-[#84bd00]" aria-hidden />
  ) : (
    <Circle className="h-5 w-5 shrink-0 text-[#22d3ee]" aria-hidden />
  );
}

export function WhiteLabelTaskGoalsSection({
  entries,
  topPages,
  error,
}: WhiteLabelTaskGoalsSectionProps) {
  const [openIds, setOpenIds] = useState<Set<string>>(() => new Set());

  const uniqueEntries = useMemo(() => {
    const seen = new Set<string>();
    const out: SeoOutcomeEntry[] = [];
    for (const entry of entries) {
      const key = (entry.title ?? "").trim().toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push(entry);
    }
    return out;
  }, [entries]);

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

  const toggle = (id: string) => {
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  if (error) {
    return (
      <section className="space-y-4">
        <div className="flex items-center gap-2 border-l-2 border-[#22d3ee] pl-3">
          <Target className="h-4 w-4 shrink-0 text-cyan-400" />
          <h2 className="text-base font-bold uppercase tracking-wider text-[var(--wl-ink)]">
            Task Goal Tracking
          </h2>
        </div>
        <p className="rounded-md bg-[#141416] px-4 py-3 text-base text-red-300">
          Unable to load task goals: {error}
        </p>
      </section>
    );
  }

  if (uniqueEntries.length === 0) {
    return null;
  }

  return (
    <section className="space-y-4" aria-label="Task Goal Tracking">
      <div className="flex items-center justify-between gap-3 border-l-2 border-[#22d3ee] pl-3">
        <div className="flex items-center gap-2">
          <Target className="h-4 w-4 shrink-0 text-cyan-400" />
          <h2 className="text-base font-bold uppercase tracking-wider text-[var(--wl-ink)]">
            Task Goal Tracking
          </h2>
        </div>
        <span className="text-base tabular-nums text-[var(--wl-ink)]">
          {uniqueEntries.length} {uniqueEntries.length === 1 ? "goal" : "goals"}
        </span>
      </div>

      <div className="rounded-md bg-[#141416]">
        <ul className="divide-y divide-zinc-800">
          {uniqueEntries.map((entry) => {
            const badge = statusMeta(entry);
            const elapsed = daysSince(entry.recordedAt);
            const open = openIds.has(entry.id);
            const matchedRows = (entry.targetPages ?? [])
              .map((raw) => ({ raw, row: topPageByPath.get(normalizePath(raw)) ?? null }))
              .filter((item) => item.raw.trim().length > 0);
            const totalClicks = matchedRows.reduce((sum, item) => sum + (item.row?.clicks ?? 0), 0);
            const totalImpr = matchedRows.reduce((sum, item) => sum + (item.row?.impressions ?? 0), 0);
            const hasLiveMatch = matchedRows.some((item) => item.row !== null);
            const isHit = badge.label === "Hit";

            return (
              <li key={entry.id} className="text-base">
                <button
                  type="button"
                  onClick={() => toggle(entry.id)}
                  aria-expanded={open}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-[#1a1a1e]"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <GoalStatusIcon hit={isHit} />
                    <span className="truncate font-medium text-zinc-100">{entry.title}</span>
                    <span
                      className={`inline-flex shrink-0 items-center rounded px-2 py-0.5 text-base font-medium ${badge.className}`}
                    >
                      {badge.label}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-3 tabular-nums text-zinc-400">
                    {hasLiveMatch ? (
                      <span className="hidden text-zinc-300 sm:inline">
                        {totalClicks.toLocaleString()} clicks · {totalImpr.toLocaleString()} impr
                      </span>
                    ) : null}
                    <span>Day {elapsed} / 30</span>
                    <ChevronDown
                      className={`h-5 w-5 shrink-0 text-zinc-400 transition-transform ${open ? "rotate-180" : ""}`}
                      aria-hidden
                    />
                  </div>
                </button>

                {open ? (
                  <div className="space-y-3 px-4 pb-4 pl-12">
                    <div className="grid grid-cols-3 gap-2 tabular-nums">
                      <div className="rounded bg-zinc-900 px-3 py-2">
                        <div className="text-zinc-400">Window</div>
                        <div className="font-bold text-white">Day {elapsed} / 30</div>
                      </div>
                      <div className="rounded bg-zinc-900 px-3 py-2">
                        <div className="text-zinc-400">Route</div>
                        <div className="font-bold text-white">
                          {entry.route === "creator_studio" ? "Creator Studio" : "Neo MCP"}
                        </div>
                      </div>
                      <div className="rounded bg-zinc-900 px-3 py-2">
                        <div className="text-zinc-400">Recorded</div>
                        <div className="font-bold text-white">
                          {new Date(entry.recordedAt).toLocaleDateString()}
                        </div>
                      </div>
                    </div>

                    {entry.reasoning?.successMetric ? (
                      <div className="rounded bg-zinc-900 px-3 py-2">
                        <div className="font-semibold text-zinc-300">Success metric</div>
                        <p className="mt-1 text-[#84bd00]">{entry.reasoning.successMetric}</p>
                      </div>
                    ) : null}

                    {entry.reasoning?.hypothesis ? (
                      <div className="rounded bg-zinc-900 px-3 py-2">
                        <div className="font-semibold text-zinc-300">Hypothesis</div>
                        <p className="mt-1 text-zinc-200">{entry.reasoning.hypothesis}</p>
                      </div>
                    ) : null}

                    {entry.reasoning?.observations && entry.reasoning.observations.length > 0 ? (
                      <div className="rounded bg-zinc-900 px-3 py-2">
                        <div className="font-semibold text-zinc-300">Observations</div>
                        <ul className="mt-1 space-y-1 text-zinc-200">
                          {entry.reasoning.observations.map((obs, idx) => (
                            <li key={idx}>{obs}</li>
                          ))}
                        </ul>
                      </div>
                    ) : null}

                    {matchedRows.length > 0 ? (
                      <div className="rounded bg-zinc-900 px-3 py-2">
                        <div className="font-semibold text-zinc-300">Target pages</div>
                        <ul className="mt-1 space-y-1">
                          {matchedRows.map(({ raw, row }) => (
                            <li
                              key={raw}
                              className="flex flex-wrap items-center justify-between gap-2 font-mono text-zinc-200"
                            >
                              <span>{raw}</span>
                              {row ? (
                                <span className="tabular-nums text-zinc-400">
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

                    {entry.receiptDocUrl ? (
                      <a
                        href={entry.receiptDocUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-cyan-400 underline underline-offset-4"
                      >
                        <span>View plan receipt</span>
                        <ExternalLink className="h-4 w-4" />
                      </a>
                    ) : null}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
