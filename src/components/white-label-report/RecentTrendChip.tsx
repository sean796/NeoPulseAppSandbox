import type { RecentTrendDirection } from "@/lib/reporting/reporting-recent-trend";
import { toneMeta, type TaskSummaryHighlightTone } from "@/lib/task-summary-email/task-summary-email-types";

const WEEK_LABEL: Record<RecentTrendDirection, string> = {
  up: "Trending up",
  down: "Trending down",
  flat: "Holding",
};

const WEEK_BG: Record<RecentTrendDirection, string> = {
  up: "#14532d",
  down: "#7f1d1d",
  flat: "#27272a",
};

const HALF =
  "flex h-7 shrink-0 items-center justify-center whitespace-nowrap px-2.5 text-base font-bold";

/** One reserved-width pill: left is last month, right is last week. */
export function RecentTrendChip({
  tone,
  trend,
  onMonthClick,
  monthTitle,
}: {
  tone: TaskSummaryHighlightTone | null;
  trend: RecentTrendDirection | null;
  onMonthClick?: () => void;
  monthTitle?: string;
}) {
  const month = tone ? toneMeta(tone) : null;
  const monthLabel = month?.label ?? "";
  const weekLabel = trend ? WEEK_LABEL[trend] : "";
  const full = [
    month ? `Last month ${month.label}` : null,
    trend ? `Recent trend ${WEEK_LABEL[trend]}` : null,
  ]
    .filter(Boolean)
    .join(". ");

  const monthStyle = {
    background: month ? month.badge : "#27272a",
    color: month ? "#ffffff" : "transparent",
  };
  const weekStyle = {
    background: trend ? WEEK_BG[trend] : "#27272a",
    color: trend ? "#ffffff" : "transparent",
  };

  return (
    <span
      className="inline-flex h-7 w-[17.25rem] shrink-0 overflow-hidden rounded-full"
      aria-label={full || "Status unavailable"}
      title={full || undefined}
    >
      {onMonthClick && tone ? (
        <button
          type="button"
          onClick={onMonthClick}
          title={monthTitle}
          className={`${HALF} w-[8.5rem] cursor-pointer transition hover:brightness-125`}
          style={monthStyle}
        >
          {monthLabel}
        </button>
      ) : (
        <span className={`${HALF} w-[8.5rem]`} style={monthStyle}>
          {monthLabel}
        </span>
      )}
      <span className={`${HALF} w-[8.75rem]`} style={weekStyle}>
        {weekLabel}
      </span>
    </span>
  );
}
