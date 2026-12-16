import type { ReactElement, ReactNode } from "react";
import { Calendar, CalendarDays, Sparkles } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/ui";
import { comparisonBarWidths, formatCount, gaugeWidthPct } from "@/lib/task-summary-email/task-summary-email-card-html";

/** MOM and WOW click tiles take more of the row; the AI tile stays the third column. */
export const CLIENT_METRIC_TILE_GRID =
  "grid w-full grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1.5fr)_minmax(0,1fr)]";

/** Whole-box hover explainer. Overlay only, so the tile size stays put. */
export function MetricBoxTooltip({
  points,
  children,
}: {
  points: string[];
  children: ReactElement;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent
        side="top"
        collisionPadding={{ top: 8, right: 88, bottom: 8, left: 8 }}
        className="z-[9999] overflow-hidden rounded-md border border-white/15 bg-[#141416] px-5 py-3.5 text-base text-white shadow-[0_0_8px_rgba(255,255,255,0.35),0_0_22px_rgba(255,255,255,0.28)]"
      >
        <div
          className="rounded bg-black/50 px-3.5 py-2.5"
          style={{ borderLeft: "2px solid #84bd00" }}
        >
          <ul className="divide-y divide-zinc-800/70">
            {points.map((point) => (
              <li
                key={point}
                className="flex h-[var(--widget-row-height,2.75rem)] items-center px-1 text-base font-normal text-white"
              >
                {point}
              </li>
            ))}
          </ul>
        </div>
      </TooltipContent>
    </Tooltip>
  );
}

const MOM_TILE_POINTS = [
  "Last full month of GA4 organic sessions",
  "Now vs the month before",
];
const WOW_TILE_POINTS = [
  "Latest 7 days of Search Console clicks",
  "Now vs the 7 days before",
];
const AI_TILE_POINTS = [
  "Vis: share of tracked prompts that mention this brand",
  "Sent: how favorably models talk about the brand, 0 to 100",
];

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
  period,
  tooltipPoints,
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
  period?: "month" | "week";
  tooltipPoints?: string[];
}) {
  const hasPrior = current !== null && prior !== null && prior > 0;
  const bars =
    current !== null
      ? hasPrior
        ? comparisonBarWidths(current, prior)
        : { nowPct: 100, priorPct: 0 }
      : null;

  const tile = (
    <div
      className={`flex ${className ?? "h-[6.5rem]"} flex-col justify-center rounded-md bg-black/60 px-3.5 py-2.5`}
      aria-label={ariaLabel}
    >
      <div className="flex min-h-7 items-center gap-2">
        {period ? (
          <span
            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md"
            style={{ background: `${barColor}26`, color: barColor }}
            aria-hidden
          >
            {period === "month" ? (
              <Calendar className="h-3.5 w-3.5" aria-hidden />
            ) : (
              <CalendarDays className="h-3.5 w-3.5" aria-hidden />
            )}
          </span>
        ) : null}
        {heading ? (
          <span className="min-w-0 truncate whitespace-nowrap text-base font-medium text-zinc-300">{heading}</span>
        ) : null}
        {headerExtra ? <span className="flex shrink-0 items-center gap-2 whitespace-nowrap">{headerExtra}</span> : null}
        {delta ? <span className="ml-auto shrink-0">{delta}</span> : null}
      </div>
      {bars && current !== null ? (
        <div className="mt-2 space-y-1.5 tabular-nums">
          <div className="flex items-center gap-2.5 text-base">
            <span className="w-12 shrink-0 text-zinc-300">{nowLabel}</span>
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-800">
              <div className="h-full rounded-full" style={{ width: `${bars.nowPct}%`, background: barColor }} />
            </div>
            <span className="w-14 shrink-0 text-right font-bold text-white">{formatCount(current)}</span>
          </div>
          {hasPrior && prior !== null ? (
            <div className="flex items-center gap-2.5 text-base text-zinc-400">
              <span className="w-12 shrink-0">{priorLabel}</span>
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

  if (period === "month") {
    return <MetricBoxTooltip points={tooltipPoints ?? MOM_TILE_POINTS}>{tile}</MetricBoxTooltip>;
  }
  if (period === "week") {
    return <MetricBoxTooltip points={tooltipPoints ?? WOW_TILE_POINTS}>{tile}</MetricBoxTooltip>;
  }
  return tile;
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
    <MetricBoxTooltip points={AI_TILE_POINTS}>
      <div
        className={`flex ${className ?? "h-[6.5rem]"} flex-col justify-center rounded-md bg-black/60 px-3.5 py-2.5`}
        aria-label="AI visibility and sentiment"
      >
        <div className="flex min-h-7 items-center gap-2">
          <span
            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md"
            style={{ background: "#22d3ee26", color: "#22d3ee" }}
            aria-hidden
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden />
          </span>
          <span className="min-w-0 truncate whitespace-nowrap text-base font-medium text-zinc-300">AI</span>
          {delta ? <span className="ml-auto shrink-0">{delta}</span> : null}
        </div>
        <div className="mt-2 space-y-1.5 tabular-nums">
          <div className="flex items-center gap-2.5 text-base">
            <span className="w-12 shrink-0 text-zinc-300">Vis</span>
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-800">
              <div className="h-full rounded-full bg-app-data" style={{ width: `${visibilityWidth}%` }} />
            </div>
            <span className="w-14 shrink-0 text-right font-bold text-white">
              {formatAiScore(visibilityPct, "%")}
            </span>
          </div>
          <div className="flex items-center gap-2.5 text-base text-zinc-400">
            <span className="w-12 shrink-0">Sent</span>
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-800">
              <div className="h-full rounded-full bg-app-accent" style={{ width: `${sentimentWidth}%` }} />
            </div>
            <span className="w-14 shrink-0 text-right">{formatAiScore(sentimentScore, "")}</span>
          </div>
        </div>
      </div>
    </MetricBoxTooltip>
  );
}
