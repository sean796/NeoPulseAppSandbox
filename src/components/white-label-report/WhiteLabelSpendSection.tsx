import type { WhiteLabelSpendPayload } from "@/lib/white-label-report/white-label-report-types";
import {
  WL_BORDER,
  WL_INK,
  WL_PANEL,
  WL_UNAVAILABLE,
} from "@/components/white-label-report/white-label-report-theme";
import { WhiteLabelSectionHeading } from "@/components/white-label-report/WhiteLabelPaginatedTableBar";

function formatUsd(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

const METRICS: Array<{ key: keyof WhiteLabelSpendPayload; label: string; hint: string }> = [
  { key: "usageDailyUsd", label: "Today", hint: "UTC day" },
  { key: "usageWeeklyUsd", label: "This week", hint: "UTC Mon–Sun" },
  { key: "usageMonthlyUsd", label: "This month", hint: "UTC calendar month" },
  { key: "usageLifetimeUsd", label: "Lifetime", hint: "All time on this key" },
];

export function WhiteLabelSpendSection({ spend }: { spend?: WhiteLabelSpendPayload | null }) {
  const statusLine =
    spend?.error?.trim() ||
    (!spend
      ? "OpenRouter spend is unavailable."
      : !spend.configured
        ? "No per-site OpenRouter key configured."
        : spend.keyHint
          ? `Key ${spend.keyHint}`
          : "Configured OpenRouter key");

  return (
    <section className="space-y-4" aria-label="OpenRouter spend">
      <WhiteLabelSectionHeading title="OpenRouter spend" />
      <p className="h-5 truncate text-base tabular-nums text-[var(--wl-muted)]" title={statusLine}>
        {statusLine}
      </p>
      <p className="text-base text-[var(--wl-muted)]">
        Credit usage for this client key. Windows are OpenRouter UTC counters, not the report date picker.
      </p>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {METRICS.map((metric) => {
          const raw = spend ? spend[metric.key] : null;
          const value = typeof raw === "number" ? raw : null;
          return (
            <div
              key={metric.key}
              className="min-h-[92px] p-4"
              style={{ backgroundColor: WL_PANEL, border: `1px solid ${WL_BORDER}` }}
            >
              <div className="text-base text-[var(--wl-muted)]">{metric.label}</div>
              <div className="mt-1 text-2xl font-semibold tabular-nums" style={{ color: WL_INK }}>
                {spend?.configured && !spend.error ? formatUsd(value) : "—"}
              </div>
              <div className="mt-1 text-base text-[var(--wl-muted)]">{metric.hint}</div>
            </div>
          );
        })}
      </div>

      <div
        className="min-h-[56px] p-4 text-base"
        style={{ backgroundColor: WL_PANEL, border: `1px solid ${WL_BORDER}` }}
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="text-[var(--wl-muted)]">Key limit</span>
          <span className="tabular-nums font-semibold" style={{ color: WL_INK }}>
            {spend?.configured && !spend.error
              ? `${formatUsd(spend.limitRemainingUsd)} remaining of ${formatUsd(spend.limitUsd)}${
                  spend.limitReset ? ` (${spend.limitReset})` : ""
                }`
              : "—"}
          </span>
        </div>
      </div>

      <div className={`min-h-[48px] ${spend?.error || (spend && !spend.configured) ? WL_UNAVAILABLE : "invisible"}`} role="status">
        {spend?.error || (spend && !spend.configured ? "No per-site OpenRouter key configured." : "\u00a0")}
      </div>
    </section>
  );
}
