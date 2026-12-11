import type { ReactNode } from "react";
import { comparisonBarWidths, formatCount } from "@/lib/task-summary-email/task-summary-email-card-html";

/** Fixed-height GA4 session comparison (month or week). Height stays put when prior is missing. */
export function SessionCompareTile({
  heading,
  headerExtra,
  delta,
  nowLabel,
  priorLabel,
  current,
  prior,
  barColor,
  emptyLabel,
}: {
  heading: string;
  headerExtra?: ReactNode;
  delta?: ReactNode;
  nowLabel: string;
  priorLabel: string;
  current: number | null;
  prior: number | null;
  barColor: string;
  emptyLabel: string;
}) {
  const hasPrior = current !== null && prior !== null && prior > 0;
  const bars =
    current !== null
      ? hasPrior
        ? comparisonBarWidths(current, prior)
        : { nowPct: 100, priorPct: 0 }
      : null;

  return (
    <div className="flex h-[6.5rem] flex-col justify-center rounded bg-zinc-900/90 px-3.5 py-2.5">
      <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-2">
        <span className="truncate text-base font-medium text-zinc-400">{heading}</span>
        <span className="flex items-center gap-2 whitespace-nowrap">{headerExtra}</span>
        <span className="justify-self-end">{delta}</span>
      </div>
      {bars && current !== null ? (
        <div className="mt-2 space-y-1.5 tabular-nums">
          <div className="flex items-center gap-2.5 text-base">
            <span className="w-14 shrink-0 text-zinc-300">{nowLabel}</span>
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-800">
              <div className="h-full rounded-full" style={{ width: `${bars.nowPct}%`, background: barColor }} />
            </div>
            <span className="w-14 shrink-0 text-right font-bold text-white">{formatCount(current)}</span>
          </div>
          {hasPrior && prior !== null ? (
            <div className="flex items-center gap-2.5 text-base text-zinc-400">
              <span className="w-14 shrink-0">{priorLabel}</span>
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-800">
                <div className="h-full rounded-full bg-zinc-600" style={{ width: `${bars.priorPct}%` }} />
              </div>
              <span className="w-14 shrink-0 text-right">{formatCount(prior)}</span>
            </div>
          ) : null}
        </div>
      ) : (
        <p className="mt-1.5 text-base text-muted-foreground">{emptyLabel}</p>
      )}
    </div>
  );
}
