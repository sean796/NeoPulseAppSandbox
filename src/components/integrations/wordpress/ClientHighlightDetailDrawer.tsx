import { useEffect, useState, type ReactNode } from "react";
import { AlertCircle, RefreshCw } from "lucide-react";
import { PropertySideDrawer } from "./PropertySideDrawer";
import { ClientHighlightSplashOverlay } from "./ClientHighlightSplashOverlay";
import { PROPERTY_CANDY_ICON_ROW_LIME_OPEN } from "./property-candy-icon-btn";
import {
  getOrGenerateHighlightExplanation,
  readCachedHighlightExplanation,
  reshuffleHighlightNextTask,
  type HighlightExplanation,
} from "@/lib/reporting/reporting-highlight-detail";
import type { TaskSummaryClientCard } from "@/lib/task-summary-email/task-summary-email-types";

export type SelectedHighlightTarget = {
  card: TaskSummaryClientCard;
  text: string;
  kind: "highlight" | "focus";
};

const STAT_TOKEN = /(\d[\d,]*(?:\.\d+)?%?)/g;

function withBoldStats(text: string): ReactNode[] {
  return text.split(STAT_TOKEN).map((part, index) =>
    index % 2 === 1 ? (
      <strong key={index} className="font-bold tabular-nums text-white">
        {part}
      </strong>
    ) : (
      part
    ),
  );
}

function pathHref(siteUrl: string | undefined, token: string): string | null {
  if (token.startsWith("http")) return token;
  if (!siteUrl) return null;
  const base = siteUrl.endsWith("/") ? siteUrl.slice(0, -1) : siteUrl;
  return `${base}${token.startsWith("/") ? token : `/${token}`}`;
}

function scanLines(text: string): string[] {
  const lines = text.split(/(?<=[.!?])\s+(?=[A-Z])/);
  const cleaned = lines.map((line) => line.trim()).filter(Boolean);
  return cleaned.length > 0 ? cleaned : [text];
}

function ScanCopy({ text, className }: { text: string; className: string }) {
  const lines = scanLines(text);
  return (
    <div className="divide-y divide-white/[0.06]">
      {lines.map((line, index) => (
        <p key={index} className={className}>
          {withBoldStats(line)}
        </p>
      ))}
    </div>
  );
}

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
  existingTaskTitles,
  reshuffleVersion = 0,
  onApproveTask,
  onClose,
}: {
  target: SelectedHighlightTarget | null;
  existingTaskTitles: string[];
  reshuffleVersion?: number;
  onApproveTask: (task: { title: string; detail: string; pages: string[] }) => Promise<boolean>;
  onClose: () => void;
}) {
  const [explanation, setExplanation] = useState<HighlightExplanation | null>(null);
  const [loading, setLoading] = useState(false);
  const [reshuffling, setReshuffling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [approveState, setApproveState] = useState<"idle" | "saving" | "saved">("idle");

  useEffect(() => {
    if (!target) {
      setExplanation(null);
      setLoading(false);
      setReshuffling(false);
      setError(null);
      setApproveState("idle");
      return;
    }
    setApproveState("idle");
    setReshuffling(false);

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
  }, [target, reshuffleVersion]);

  return (
    <PropertySideDrawer
      open={Boolean(target)}
      onClose={onClose}
      title={target?.kind === "focus" ? "Next Month Focus" : "Client Highlight"}
      badge={target?.card.name}
      badgeClassName="shrink-0 truncate rounded-full bg-[#84bd00]/15 px-2.5 py-0.5 text-base font-semibold text-[#84bd00]"
      contentKey={target ? `${target.card.siteId}:${target.text}` : undefined}
      bleed={loading}
    >
      {target ? (
        loading ? (
          <ClientHighlightSplashOverlay statusText="Explaining highlight in depth" />
        ) : (
        <div className="space-y-3">
          <div className="rounded-lg bg-black/75 px-3.5 py-2.5">
            <p className="text-base font-bold leading-snug text-white">{target.text}</p>
          </div>

          {error ? (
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
                  <ScanCopy
                    text={explanation.whatItMeans}
                    className="px-3.5 py-2.5 text-base leading-snug text-zinc-200"
                  />
                  <div className="px-3.5 py-2.5">
                    <p className="text-base font-semibold text-white">Why it matters</p>
                    <ScanCopy
                      text={explanation.whyItMatters}
                      className="mt-1 text-base leading-snug text-zinc-200"
                    />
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
                        {withBoldStats(driver.detail)}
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
                      <p className="pl-7 text-base leading-snug text-zinc-200">{withBoldStats(item.detail)}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <h4 className="px-1 text-base font-semibold uppercase tracking-wider text-zinc-400">
                  Do next
                </h4>
                <div className="rounded-lg bg-black/75 px-3.5 py-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <span className="min-w-0 text-base font-bold leading-snug text-white">
                      {explanation.nextTask.title}
                    </span>
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        aria-label="New task"
                        aria-busy={reshuffling}
                        disabled={reshuffling}
                        onClick={() => {
                          setReshuffling(true);
                          setError(null);
                          void reshuffleHighlightNextTask({
                            card: target.card,
                            text: target.text,
                            kind: target.kind,
                            excludeTaskTitles: [
                              ...existingTaskTitles,
                              explanation.nextTask.title,
                            ],
                          })
                            .then((res) => {
                              setExplanation(res.explanation);
                              setApproveState("idle");
                              setReshuffling(false);
                            })
                            .catch((err) => {
                              setError(
                                err instanceof Error
                                  ? err.message
                                  : "Failed to generate a new task.",
                              );
                              setReshuffling(false);
                            });
                        }}
                        className={`${PROPERTY_CANDY_ICON_ROW_LIME_OPEN}${
                          reshuffling ? " animate-meta-opt-breathe" : ""
                        }`}
                      >
                        <RefreshCw className="h-4 w-4" aria-hidden />
                      </button>
                      <button
                        type="button"
                        aria-busy={approveState === "saving"}
                        disabled={approveState === "saving"}
                        onClick={() => {
                          if (approveState === "saving") return;
                          setApproveState("saving");
                          void onApproveTask(explanation.nextTask)
                            .then(() => {
                              setApproveState("idle");
                            })
                            .catch(() => {
                              setApproveState("idle");
                            });
                        }}
                        className={`inline-flex h-7 w-[6.5rem] shrink-0 items-center justify-center rounded-md bg-white text-base font-semibold text-black disabled:opacity-100 ${
                          approveState === "saving"
                            ? "animate-approve-white-breathe"
                            : "hover:bg-zinc-200"
                        }`}
                      >
                        Approve
                      </button>
                    </div>
                  </div>
                  <ul className="mt-2 list-disc space-y-1 pl-5">
                    {explanation.nextTask.pages.map((page) => {
                      const href = pathHref(target.card.siteUrl, page);
                      const className = "font-semibold text-[#22d3ee] hover:underline";
                      return (
                        <li key={page} className="text-base leading-snug">
                          {href ? (
                            <a href={href} target="_blank" rel="noopener noreferrer" className={className}>
                              {page}
                            </a>
                          ) : (
                            <span className={className}>{page}</span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                  <p className="mt-1 text-base leading-snug text-zinc-200">
                    {withBoldStats(explanation.nextTask.detail)}
                  </p>
                </div>
              </div>
            </>
          ) : null}
        </div>
        )
      ) : null}
    </PropertySideDrawer>
  );
}
