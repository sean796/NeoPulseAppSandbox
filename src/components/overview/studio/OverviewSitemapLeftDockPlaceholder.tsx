import { Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";

export type OverviewSitemapLeftDockPlaceholderProps = {
  slotNum: number;
  /** Slot is waiting for the generated idea. */
  loading?: boolean;
  /** Site inventory / GSC ready for generate. */
  canGenerate?: boolean;
  /** Click the graphic to start idea generation. */
  onGenerate?: () => void;
  /** Badge prefix before slot number (default Idea; Task Manager uses Task). */
  badgePrefix?: string;
  /** Ready-state status line when canGenerate (default Click to generate). */
  readyLabel?: string;
  /** Idle status when not ready (default Waiting for site data). */
  waitingLabel?: string;
};

/** Same compact height idle and while loading. */
const IDEA_ROW_SHELL_CLASS =
  "relative h-[5.75rem] min-w-0 flex-1 overflow-hidden";

/** One placeholder graphic. Click starts idea generation when site data is ready. */
export function OverviewSitemapLeftDockPlaceholder({
  slotNum,
  loading = false,
  canGenerate = false,
  onGenerate,
  badgePrefix = "Idea",
  readyLabel = "Click to generate",
  waitingLabel = "Waiting for site data",
}: OverviewSitemapLeftDockPlaceholderProps) {
  const status = loading ? "Loading" : canGenerate ? readyLabel : waitingLabel;
  const badge = `${badgePrefix} ${slotNum}`;

  return (
    <div
      className={IDEA_ROW_SHELL_CLASS}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div
        role="button"
        tabIndex={canGenerate && !loading ? 0 : -1}
        aria-disabled={!canGenerate || loading}
        aria-label={
          loading
            ? `${badge}. Loading`
            : canGenerate
              ? `${badge}. ${readyLabel}`
              : `${badge}. ${waitingLabel}`
        }
        className={cn(
          "group absolute inset-0 flex items-center gap-3 rounded-none px-2.5 text-left",
          (!canGenerate || loading) && "opacity-80",
        )}
        onClick={(e) => {
          e.stopPropagation();
          if (!canGenerate || loading || !onGenerate) return;
          onGenerate();
        }}
        onKeyDown={(e) => {
          if (e.key !== "Enter" && e.key !== " ") return;
          e.preventDefault();
          e.stopPropagation();
          if (!canGenerate || loading || !onGenerate) return;
          onGenerate();
        }}
      >
        <div
          className={cn(
            "relative flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-border/60 bg-gradient-to-b from-muted-foreground to-muted-foreground shadow-inner transition-colors group-hover:border-primary/40",
            loading && "animate-pulse",
          )}
        >
          <svg
            viewBox="0 0 28 28"
            fill="none"
            className="h-6 w-6 text-muted-foreground transition-colors group-hover:text-primary"
            stroke="currentColor"
            strokeWidth="1.5"
            aria-hidden
          >
            <rect
              x="2"
              y="2"
              width="24"
              height="24"
              rx="3"
              strokeDasharray="2.5 2.5"
              className="stroke-muted-foreground group-hover:stroke-primary/50"
            />
            <rect
              x="6"
              y="6"
              width="6"
              height="6"
              rx="1.5"
              className="fill-muted-foreground/50 stroke-muted-foreground group-hover:fill-primary/20 group-hover:stroke-primary/60"
            />
            <line
              x1="15"
              y1="7"
              x2="22"
              y2="7"
              strokeLinecap="round"
              className="stroke-muted-foreground group-hover:stroke-primary/70"
            />
            <line
              x1="15"
              y1="10.5"
              x2="20"
              y2="10.5"
              strokeLinecap="round"
              className="stroke-muted-foreground"
            />
            <line
              x1="6"
              y1="16"
              x2="22"
              y2="16"
              strokeLinecap="round"
              className="stroke-muted-foreground"
            />
            <line
              x1="6"
              y1="19.5"
              x2="17"
              y2="19.5"
              strokeLinecap="round"
              className="stroke-muted-foreground"
            />
          </svg>
          <span className="absolute -top-1 -right-1 flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary/80 opacity-40" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-primary/80" />
          </span>
        </div>
        <span className="flex min-w-0 flex-col items-start gap-0.5">
          <span className="inline-flex items-center gap-1 rounded bg-ui-field-hover/90 px-1.5 py-0.5 text-base font-semibold uppercase tracking-wider text-foreground transition-colors group-hover:bg-primary/20 group-hover:text-primary">
            <Sparkles className="h-2.5 w-2.5 text-primary" aria-hidden />
            {badge}
          </span>
          <span className="max-w-full truncate text-base font-semibold text-zinc-500 group-hover:text-zinc-300">
            {status}
          </span>
        </span>
      </div>
    </div>
  );
}
