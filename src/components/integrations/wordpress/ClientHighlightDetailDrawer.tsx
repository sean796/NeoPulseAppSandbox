import { useEffect, useState } from "react";
import { AlertCircle } from "lucide-react";
import { PropertySideDrawer } from "./PropertySideDrawer";
import { ClientHighlightSplashOverlay } from "./ClientHighlightSplashOverlay";
import {
  getOrGenerateHighlightExplanation,
  readCachedHighlightExplanation,
  type HighlightExplanation,
} from "@/lib/reporting/reporting-highlight-detail";
import type { TaskSummaryClientCard } from "@/lib/task-summary-email/task-summary-email-types";

export type SelectedHighlightTarget = {
  card: TaskSummaryClientCard;
  text: string;
  kind: "highlight" | "focus";
};

function tagPillClass(tag: string): string {
  const t = tag.toLowerCase();
  if (t.includes("ga4") || t.includes("session") || t.includes("traffic")) {
    return "bg-[#84bd00]/15 text-[#84bd00]";
  }
  if (t.includes("gbp") || t.includes("call") || t.includes("map") || t.includes("local")) {
    return "bg-amber-500/15 text-amber-300";
  }
  if (t.includes("ai")) {
    return "bg-blue-500/20 text-blue-300";
  }
  return "bg-cyan-500/15 text-cyan-300";
}

export function ClientHighlightDetailDrawer({
  target,
  onClose,
}: {
  target: SelectedHighlightTarget | null;
  onClose: () => void;
}) {
  const [explanation, setExplanation] = useState<HighlightExplanation | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!target) {
      setExplanation(null);
      setLoading(false);
      setError(null);
      return;
    }

    const cached = readCachedHighlightExplanation(target.card.siteId, target.kind, target.text);
    if (cached) {
      setExplanation(cached.explanation);
      setLoading(false);
      setError(null);
      return;
    }

    const controller = new AbortController();
    setExplanation(null);
    setLoading(true);
    setError(null);

    void getOrGenerateHighlightExplanation({
      card: target.card,
      text: target.text,
      kind: target.kind,
      signal: controller.signal,
    })
      .then((res) => {
        if (controller.signal.aborted) return;
        setExplanation(res.explanation);
        setLoading(false);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : "Failed to explain highlight.");
        setLoading(false);
      });

    return () => controller.abort();
  }, [target]);

  return (
    <PropertySideDrawer
      open={Boolean(target)}
      onClose={onClose}
      title={target?.kind === "focus" ? "Next Month Focus" : "Client Highlight"}
      badge={target?.card.name}
      badgeClassName="shrink-0 truncate rounded-full bg-[#84bd00]/15 px-2.5 py-0.5 text-base font-semibold text-[#84bd00]"
      contentKey={target ? `${target.card.siteId}:${target.text}` : undefined}
    >
      {target ? (
        <div className="space-y-3">
          <div className="rounded-lg bg-black/75 px-3.5 py-2.5">
            <p className="text-base font-bold leading-snug text-white">{target.text}</p>
          </div>

          {loading ? (
            <ClientHighlightSplashOverlay statusText="Explaining highlight in depth" />
          ) : error ? (
            <div className="flex items-start gap-2 rounded-lg bg-red-500/15 px-3.5 py-2.5 text-base text-red-300">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <span>{error}</span>
            </div>
          ) : explanation ? (
            <>
              <div className="space-y-1.5">
                <h4 className="px-1 text-base font-semibold uppercase tracking-wider text-zinc-400">
                  Key Stats
                </h4>
                <div className="flex flex-wrap gap-1.5">
                  {explanation.keyStats.map((stat, idx) => (
                    <span
                      key={idx}
                      className="inline-flex items-center rounded-full bg-black px-2.5 py-0.5 text-base font-semibold tabular-nums text-white"
                    >
                      {stat}
                    </span>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <h4 className="px-1 text-base font-semibold uppercase tracking-wider text-zinc-400">
                  Overview
                </h4>
                <div className="divide-y divide-white/[0.06] rounded-lg bg-black/75">
                  <div className="px-3.5 py-2.5">
                    <p className="text-base leading-snug text-white">{explanation.whatItMeans}</p>
                  </div>
                  <div className="px-3.5 py-2.5">
                    <p className="text-base font-semibold text-white">Why it matters</p>
                    <p className="mt-0.5 text-base leading-snug text-zinc-200">
                      {explanation.whyItMatters}
                    </p>
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <h4 className="px-1 text-base font-semibold uppercase tracking-wider text-zinc-400">
                  What Drove It
                </h4>
                <div className="divide-y divide-white/[0.06] rounded-lg bg-black/75">
                  {explanation.keyDrivers.map((driver, idx) => (
                    <div key={idx} className="space-y-1 px-3.5 py-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-start gap-2">
                          <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-cyan-500/15 text-base font-bold tabular-nums text-cyan-300">
                            {idx + 1}
                          </span>
                          <span className="min-w-0 text-base font-bold leading-snug text-white">
                            {driver.title}
                          </span>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-base font-semibold ${tagPillClass(
                            driver.tag,
                          )}`}
                        >
                          {driver.tag}
                        </span>
                      </div>
                      <p className="pl-7 text-base leading-snug text-zinc-200">
                        {driver.detail}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <h4 className="px-1 text-base font-semibold uppercase tracking-wider text-zinc-400">
                  What To Watch Next
                </h4>
                <div className="divide-y divide-white/[0.06] rounded-lg bg-black/75">
                  {explanation.whatToWatch.map((item, idx) => (
                    <div key={idx} className="space-y-1 px-3.5 py-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-start gap-2">
                          <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#84bd00]/15 text-base font-bold tabular-nums text-[#84bd00]">
                            {idx + 1}
                          </span>
                          <span className="min-w-0 text-base font-bold leading-snug text-white">
                            {item.title}
                          </span>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-base font-semibold ${tagPillClass(
                            item.tag,
                          )}`}
                        >
                          {item.tag}
                        </span>
                      </div>
                      <p className="pl-7 text-base leading-snug text-zinc-200">{item.detail}</p>
                    </div>
                  ))}
                </div>
              </div>
            </>
          ) : null}
        </div>
      ) : null}
    </PropertySideDrawer>
  );
}
