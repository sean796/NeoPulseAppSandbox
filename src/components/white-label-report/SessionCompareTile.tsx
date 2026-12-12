import type { ReactNode } from "react";
import { comparisonBarWidths, formatCount, gaugeWidthPct } from "@/lib/task-summary-email/task-summary-email-card-html";

/** MOM and WOW click tiles take more of the row; the AI tile stays the third column. */
export const CLIENT_METRIC_TILE_GRID =
  "grid w-full grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1.5fr)_minmax(0,1fr)]";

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
  ariaLabel,
  className,
}: {
  heading?: string;
  headerExtra?: ReactNode;
  delta?: ReactNode;
  nowLabel: string;
  priorLabel: string;
  current: number | null;
  prior: number | null;
  barColor: string;
  emptyLabel: string;
  ariaLabel?: string;
  className?: string;
}) {
  const hasPrior = current !== null && prior !== null && prior > 0;
  const bars =
    current !== null
      ? hasPrior
        ? comparisonBarWidths(current, prior)
        : { nowPct: 100, priorPct: 0 }
      : null;

  return (
    <div
      className={`flex ${className ?? "h-[6.5rem]"} flex-col justify-center rounded-md bg-black/60 px-3.5 py-2.5`}
      aria-label={ariaLabel}
    >
      <div className="flex min-h-7 items-center gap-2">
        {heading ? (
          <span className="shrink-0 whitespace-nowrap text-base font-medium text-zinc-300">{heading}</span>
        ) : null}
        {headerExtra ? <span className="flex shrink-0 items-center gap-2 whitespace-nowrap">{headerExtra}</span> : null}
        {delta ? <span className="shrink-0">{delta}</span> : null}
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

function formatAiScore(value: number | null, suffix: string): string {
  if (value === null) return "-";
  const rounded = suffix === "%" ? value.toFixed(1) : String(Math.round(value));
  return `${rounded}${suffix}`;
}

/** Visibility and sentiment stacked so the AI tile matches the two-row click tiles. */
export function AiVisibilitySentimentTile({
  visibilityPct,
  sentimentScore,
  delta,
  className,
}: {
  visibilityPct: number | null;
  sentimentScore: number | null;
  delta?: ReactNode;
  className?: string;
}) {
  const visibilityWidth = visibilityPct === null ? 0 : gaugeWidthPct(visibilityPct);
  const sentimentWidth = sentimentScore === null ? 0 : gaugeWidthPct(sentimentScore);
  return (
    <div
      className={`flex ${className ?? "h-[6.5rem]"} flex-col justify-center rounded-md bg-black/60 px-3.5 py-2`}
      aria-label="AI visibility and sentiment"
    >
      <div className="flex h-7 items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-base font-medium text-zinc-300">AI visibility</span>
        <span className="w-14 shrink-0 text-right text-base font-bold tabular-nums text-white">
          {formatAiScore(visibilityPct, "%")}
        </span>
        {delta ? <span className="flex h-7 shrink-0 items-center">{delta}</span> : null}
      </div>
      <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-zinc-800">
        <div className="h-full rounded-full bg-app-data" style={{ width: `${visibilityWidth}%` }} />
      </div>
      <div className="mt-2 flex h-7 items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-base font-medium text-zinc-300">AI sentiment</span>
        <span className="w-14 shrink-0 text-right text-base font-bold tabular-nums text-white">
          {formatAiScore(sentimentScore, "")}
        </span>
      </div>
      <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-zinc-800">
        <div className="h-full rounded-full bg-app-accent" style={{ width: `${sentimentWidth}%` }} />
      </div>
    </div>
  );
}
