import type { PortfolioToneCounts } from "@/lib/task-summary-email/task-summary-email-card-html";
import { STATUS_CSS_VAR } from "@/lib/design-surface/design-surface-live-copy";

const SEGMENTS: { key: keyof Omit<PortfolioToneCounts, "total">; label: string }[] = [
  { key: "improving", label: "Improving" },
  { key: "warming", label: "Behind" },
  { key: "neutral", label: "Measuring" },
  { key: "declining", label: "Declining" },
];

export function DesignStatusBar({ counts }: { counts: PortfolioToneCounts }) {
  const total = Math.max(counts.total, 1);
  return (
    <section className="flex h-[5.5rem] w-full flex-col justify-center gap-2 bg-app-panel px-5 py-3">
      <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-zinc-800">
        {SEGMENTS.map((segment) => {
          const n = counts[segment.key];
          if (n <= 0) return null;
          return (
            <div
              key={segment.key}
              style={{
                width: `${Math.max(4, Math.round((n / total) * 100))}%`,
                background: STATUS_CSS_VAR[segment.key],
              }}
            />
          );
        })}
      </div>
      <div className="flex h-6 flex-nowrap items-center gap-4 overflow-hidden text-base font-bold tabular-nums">
        {SEGMENTS.map((segment) => (
          <span key={segment.key} className="shrink-0" style={{ color: STATUS_CSS_VAR[segment.key] }}>
            {counts[segment.key]} {segment.label}
          </span>
        ))}
      </div>
    </section>
  );
}
