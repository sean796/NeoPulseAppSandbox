import { RECENT_TREND_UNAVAILABLE } from "@/lib/reporting/reporting-recent-trend";

export function RecentTrendTicker({
  text,
  unavailable,
}: {
  text: string | null;
  unavailable?: boolean;
}) {
  const shown = unavailable ? RECENT_TREND_UNAVAILABLE : (text ?? "");
  return (
    <p
      className="flex h-8 w-full items-center truncate text-base text-zinc-300"
      aria-live="polite"
      title={shown || undefined}
    >
      {shown}
    </p>
  );
}
