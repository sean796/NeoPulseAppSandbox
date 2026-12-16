import type { WhiteLabelSpendPayload } from "@/lib/white-label-report/white-label-report-types";
import {
  WL_CHART_AMBER,
  WL_CHART_SKY,
  WL_CHART_VIOLET,
  WL_GREEN,
  WL_KPI_CARD,
  WL_KPI_GAP,
  WL_KPI_PAD,
  wlKpiCardAccentStyle,
  WL_KPI_LABEL,
  WL_KPI_VALUE,
  WL_PANEL,
  WL_UNAVAILABLE,
} from "@/components/white-label-report/white-label-report-theme";
import { WhiteLabelSectionHeading } from "@/components/white-label-report/WhiteLabelPaginatedTableBar";
import { cn } from "@/lib/utils";

function formatUsd(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

const METRICS: Array<{
  key: keyof WhiteLabelSpendPayload;
  label: string;
  hint: string;
  accent: string;
}> = [
  { key: "periodUsd", label: "Selected period", hint: "Date range above", accent: WL_GREEN },
  { key: "usageDailyUsd", label: "Today", hint: "UTC day", accent: WL_GREEN },
  { key: "usageWeeklyUsd", label: "This week", hint: "UTC Mon-Sun", accent: WL_CHART_SKY },
  { key: "usageMonthlyUsd", label: "This month", hint: "UTC calendar month", accent: WL_CHART_AMBER },
  { key: "usageLifetimeUsd", label: "Lifetime", hint: "All time on this key", accent: WL_CHART_VIOLET },
];

export function WhiteLabelSpendSection({ spend }: { spend?: WhiteLabelSpendPayload | null }) {
  const statusLine =
    spend?.error?.trim() ||
    (!spend
      ? "OpenRouter spend is unavailable."
      : !spend.configured
        ? "No per-site OpenRouter key configured."
        : spend.keyHint
          ? `Client key ${spend.keyHint}`
          : "Configured OpenRouter key");

  const showUnavailable = Boolean(spend?.error || (spend && !spend.configured));

  return (
    <section className="space-y-4" aria-label="OpenRouter spend">
      <div className="space-y-1">
        <WhiteLabelSectionHeading title="OpenRouter spend" />
        <p className="h-6 truncate text-base tabular-nums text-[var(--wl-muted)]" title={statusLine}>
          {statusLine}
        </p>
      </div>

      <div className={cn("grid sm:grid-cols-2 lg:grid-cols-5", WL_KPI_GAP)}>
        {METRICS.map((metric) => {
          const raw = spend ? spend[metric.key] : null;
          const value = typeof raw === "number" ? raw : null;
          return (
            <div
              key={metric.key}
              className={cn(WL_KPI_CARD, "flex min-h-[112px] flex-col justify-between text-left", WL_KPI_PAD)}
              style={wlKpiCardAccentStyle(metric.accent)}
            >
              <span className={cn(WL_KPI_LABEL, "flex min-h-5 items-center gap-2")}>
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: metric.accent }}
                  aria-hidden
                />
                <span>{metric.label}</span>
              </span>
              <div className={WL_KPI_VALUE}>
                {spend?.configured && !spend.error ? formatUsd(value) : "—"}
              </div>
              <div className="truncate text-base tabular-nums text-[var(--wl-muted)]">
                {metric.key === "periodUsd" && spend?.periodCoverageStart
                  ? `Since ${spend.periodCoverageStart}`
                  : metric.hint}
              </div>
            </div>
          );
        })}
      </div>

      <div className={cn(WL_PANEL, "flex min-h-[56px] flex-wrap items-center justify-between gap-2 px-4 py-3.5 text-base")}>
        <span className={WL_KPI_LABEL}>Key limit</span>
        <span className="font-bold tabular-nums text-[var(--wl-ink)]">
          {spend?.configured && !spend.error
            ? `${formatUsd(spend.limitRemainingUsd)} remaining of ${formatUsd(spend.limitUsd)}${
                spend.limitReset ? ` (${spend.limitReset})` : ""
              }`
            : "—"}
        </span>
      </div>

      <div className={showUnavailable ? WL_UNAVAILABLE : "invisible min-h-[48px]"} role="status">
        {spend?.error || (spend && !spend.configured ? "No per-site OpenRouter key configured." : "\u00a0")}
      </div>
    </section>
  );
}
