import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ChevronLeft, ChevronRight, ExternalLink, GripVertical, Target } from "lucide-react";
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

export function WhiteLabelTaskGoalsSection({
  entries,
  topPages,
  error,
}: WhiteLabelTaskGoalsSectionProps) {
  const [selectedEntry, setSelectedEntry] = useState<SeoOutcomeEntry | null>(null);
  const [drawerWidth, setDrawerWidth] = useState<number>(() => {
    if (typeof window === "undefined") return 672;
    const saved = Number(window.localStorage.getItem("neo-pulse.meeting-brief.width"));
    return Number.isFinite(saved) && saved >= 420 && saved <= 1200 ? saved : 672;
  });
  const dragStartRef = useRef<{ x: number; width: number } | null>(null);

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

  useEffect(() => {
    if (!selectedEntry) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelectedEntry(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedEntry]);

  const handleResizePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      dragStartRef.current = { x: e.clientX, width: drawerWidth };
    },
    [drawerWidth],
  );

  const handleResizePointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const start = dragStartRef.current;
    if (!start) return;
    const maxW = Math.min(1200, window.innerWidth - 48);
    const next = Math.max(420, Math.min(maxW, Math.round(start.width + (e.clientX - start.x))));
    setDrawerWidth(next);
  }, []);

  const handleResizePointerUp = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return;
    dragStartRef.current = null;
    e.currentTarget.releasePointerCapture(e.pointerId);
    setDrawerWidth((current) => {
      try {
        window.localStorage.setItem("neo-pulse.meeting-brief.width", String(current));
      } catch {
        // ignore storage errors
      }
      return current;
    });
  }, []);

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

  if (uniqueEntries.length === 0) {
    return null;
  }

  const selectedBadge = selectedEntry ? statusMeta(selectedEntry) : null;
  const selectedElapsed = selectedEntry ? daysSince(selectedEntry.recordedAt) : 0;
  const selectedMatchedRows = selectedEntry
    ? (selectedEntry.targetPages ?? [])
        .map((raw) => ({ raw, row: topPageByPath.get(normalizePath(raw)) ?? null }))
        .filter((item) => item.raw.trim().length > 0)
    : [];

  return (
    <>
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
            {uniqueEntries.length} {uniqueEntries.length === 1 ? "goal" : "goals"}
          </span>
        </div>

        <ol className="divide-y divide-zinc-800/70">
          {uniqueEntries.map((entry) => {
            const badge = statusMeta(entry);
            const elapsed = daysSince(entry.recordedAt);
            const matchedRows = (entry.targetPages ?? [])
              .map((raw) => ({ raw, row: topPageByPath.get(normalizePath(raw)) ?? null }))
              .filter((item) => item.raw.trim().length > 0);
            const totalClicks = matchedRows.reduce((sum, item) => sum + (item.row?.clicks ?? 0), 0);
            const totalImpr = matchedRows.reduce((sum, item) => sum + (item.row?.impressions ?? 0), 0);
            const hasLiveMatch = matchedRows.some((item) => item.row !== null);
            const isSelected = selectedEntry?.id === entry.id;

            return (
              <li key={entry.id} className="py-2">
                <button
                  type="button"
                  onClick={() => setSelectedEntry(entry)}
                  className={`flex w-full items-center justify-between gap-3 px-2 py-1.5 text-left transition-colors ${
                    isSelected ? "bg-zinc-900" : "hover:bg-zinc-900/80"
                  }`}
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    <ChevronRight className="h-4 w-4 shrink-0 text-zinc-400" />
                    <span
                      className={`inline-flex w-24 shrink-0 items-center justify-center px-2 py-0.5 text-base font-medium ${badge.className}`}
                    >
                      {badge.label}
                    </span>
                    <span className="min-w-0 flex-1 text-base font-normal text-white">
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
              </li>
            );
          })}
        </ol>
      </section>

      {selectedEntry && selectedBadge ? (
        <div
          className="fixed inset-0 z-[80] flex"
          role="dialog"
          aria-modal="true"
          aria-label={`Task goal plan: ${selectedEntry.title}`}
        >
          <aside
            className="relative flex h-full shrink-0 flex-col bg-[#111113] text-white shadow-2xl"
            style={{
              width: `${drawerWidth}px`,
              maxWidth: "calc(100vw - 2rem)",
              borderRight: `2px solid ${selectedBadge.border}`,
            }}
          >
            <button
              type="button"
              onClick={() => setSelectedEntry(null)}
              title="Collapse plan"
              aria-label="Collapse plan"
              className="absolute right-0 top-1/2 z-30 flex h-10 w-6 -translate-y-[4.5rem] translate-x-1/2 items-center justify-center rounded-full bg-zinc-900 text-zinc-200 shadow-lg ring-1 ring-zinc-700 transition-colors hover:bg-zinc-800 hover:text-primary"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden />
            </button>
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Drag to resize plan"
              title="Drag to resize"
              onPointerDown={handleResizePointerDown}
              onPointerMove={handleResizePointerMove}
              onPointerUp={handleResizePointerUp}
              onPointerCancel={handleResizePointerUp}
              className="group absolute bottom-0 right-0 top-0 z-20 flex w-4 translate-x-1/2 cursor-col-resize select-none items-center justify-center touch-none"
            >
              <div className="flex h-12 w-3.5 items-center justify-center rounded-full bg-zinc-900 text-zinc-400 shadow ring-1 ring-zinc-700/80 transition-colors group-hover:bg-zinc-800 group-hover:text-primary">
                <GripVertical className="h-3.5 w-3.5" aria-hidden />
              </div>
            </div>

            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-zinc-800/90 px-6 py-4">
              <div className="flex min-w-0 items-center gap-2.5">
                <Target className="h-4 w-4 shrink-0 text-cyan-400" aria-hidden />
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-bold text-white">{selectedEntry.title}</h2>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-0.5 text-base font-bold ${selectedBadge.className}`}
                    >
                      {selectedBadge.label}
                    </span>
                  </div>
                  <p className="text-base text-zinc-400">Task Goal Plan</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedEntry(null)}
                title="Collapse plan"
                aria-label="Collapse plan"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded bg-zinc-900 text-zinc-300 transition-colors hover:bg-zinc-800 hover:text-white"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden />
              </button>
            </div>

            <div className="grid shrink-0 grid-cols-3 gap-2 border-b border-zinc-800/80 bg-zinc-950/60 px-6 py-3 tabular-nums">
              <div className="bg-zinc-900/90 px-3 py-2">
                <div className="text-base text-zinc-400">Window</div>
                <div className="text-base font-bold text-white">Day {selectedElapsed} / 30</div>
              </div>
              <div className="bg-zinc-900/90 px-3 py-2">
                <div className="text-base text-zinc-400">Route</div>
                <div className="text-base font-bold text-white">
                  {selectedEntry.route === "creator_studio" ? "Creator Studio" : "Neo MCP"}
                </div>
              </div>
              <div className="bg-zinc-900/90 px-3 py-2">
                <div className="text-base text-zinc-400">Recorded</div>
                <div className="text-base font-bold text-white">
                  {new Date(selectedEntry.recordedAt).toLocaleDateString()}
                </div>
              </div>
            </div>

            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5">
              {selectedEntry.reasoning?.successMetric ? (
                <section
                  className="bg-black/50 px-5 py-4"
                  style={{ borderLeft: "3px solid #84bd00" }}
                >
                  <h3 className="text-base font-bold uppercase tracking-wider text-white">
                    Success Metric
                  </h3>
                  <p className="mt-2.5 text-base leading-relaxed text-[#84bd00]">
                    {selectedEntry.reasoning.successMetric}
                  </p>
                </section>
              ) : null}

              {selectedEntry.reasoning?.hypothesis ? (
                <section
                  className="bg-black/50 px-5 py-4"
                  style={{ borderLeft: "3px solid #22d3ee" }}
                >
                  <h3 className="text-base font-bold uppercase tracking-wider text-white">
                    Hypothesis
                  </h3>
                  <p className="mt-2.5 text-base leading-relaxed text-zinc-200">
                    {selectedEntry.reasoning.hypothesis}
                  </p>
                </section>
              ) : null}

              {selectedEntry.reasoning?.observations &&
              selectedEntry.reasoning.observations.length > 0 ? (
                <section
                  className="bg-black/50 px-5 py-4"
                  style={{ borderLeft: "3px solid #a855f7" }}
                >
                  <h3 className="text-base font-bold uppercase tracking-wider text-white">
                    Observations &amp; Evidence
                  </h3>
                  <ul className="mt-3 divide-y divide-zinc-800/70">
                    {selectedEntry.reasoning.observations.map((obs, idx) => (
                      <li key={idx} className="py-2.5 text-base leading-relaxed text-zinc-200 first:pt-0 last:pb-0">
                        {obs}
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}

              {selectedMatchedRows.length > 0 ? (
                <section
                  className="bg-black/50 px-5 py-4"
                  style={{ borderLeft: "3px solid #f59e0b" }}
                >
                  <h3 className="text-base font-bold uppercase tracking-wider text-white">
                    Target Pages (Current Report Window)
                  </h3>
                  <ul className="mt-3 divide-y divide-zinc-800/70">
                    {selectedMatchedRows.map(({ raw, row }) => (
                      <li
                        key={raw}
                        className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-base first:pt-0 last:pb-0"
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
                </section>
              ) : null}

              {selectedEntry.receiptDocUrl || typeof selectedEntry.taskId === "number" ? (
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-800/70 pt-3 text-base text-zinc-400">
                  <span>
                    {typeof selectedEntry.taskId === "number" ? `Task #${selectedEntry.taskId}` : ""}
                  </span>
                  {selectedEntry.receiptDocUrl ? (
                    <a
                      href={selectedEntry.receiptDocUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-cyan-400 underline underline-offset-4 hover:opacity-80"
                    >
                      <span>View Plan Receipt Doc</span>
                      <ExternalLink className="h-4 w-4" />
                    </a>
                  ) : null}
                </div>
              ) : null}
            </div>
          </aside>
          <button
            type="button"
            aria-label="Close plan"
            onClick={() => setSelectedEntry(null)}
            className="flex-1 bg-black/55"
          />
        </div>
      ) : null}
    </>
  );
}
