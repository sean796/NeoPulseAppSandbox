import type { ReactNode, DragEventHandler, Ref } from "react";
import { cn } from "@/lib/utils";

/** Creator Studio action pill (black well, primary icon). */
export const STUDIO_ACTION_PILL_CLASS =
  "inline-flex h-8 items-center gap-1.5 rounded-none bg-black px-3 text-base font-bold text-zinc-200 transition-colors hover:text-white disabled:opacity-50";

export const STUDIO_ACTION_PILL_ACTIVE_CLASS = "bg-primary text-black hover:text-black";

/** Idea / subtask row surface. */
export const STUDIO_ROW_CLASS = "flex items-center gap-2.5 bg-zinc-900/75 px-3 py-1.5";

/** Compact attachment / file chip. */
export const STUDIO_CHIP_CLASS =
  "inline-flex max-w-full items-center gap-1.5 truncate bg-black px-2.5 py-1 text-base font-semibold text-zinc-200 hover:text-white";

/** Flat metadata grid field surface. */
export const STUDIO_META_WELL_CLASS =
  "[&_button]:bg-zinc-800/90 [&_input]:bg-zinc-800/90 [&_[role=combobox]]:bg-zinc-800/90 [&_button]:font-semibold [&_input]:font-semibold";

/** Full-bleed black canvas (Creator Studio compose scroll host). */
export const STUDIO_COMPOSE_CANVAS_CLASS =
  "flex h-full min-h-0 w-full flex-col overflow-y-auto overscroll-y-contain bg-black px-4 py-6 sm:px-8";

/** Centered column for studio pages that reuse card surfaces outside compose. */
export const STUDIO_COMPOSE_CENTER_CLASS = "mx-auto flex w-full flex-col gap-5";

/** Outer compose card shell. */
export const STUDIO_COMPOSE_CARD_SHELL_CLASS =
  "relative flex w-full flex-col overflow-hidden rounded-lg bg-zinc-900/70 transition-colors";

/** Fixed-height Creator Studio compose well. */
export const STUDIO_COMPOSE_FIXED_WELL_CLASS =
  "relative h-[26rem] shrink-0 overflow-hidden bg-zinc-950";

/** Flexible dark well (board / files / gallery). */
export const STUDIO_COMPOSE_WELL_CLASS = "relative flex flex-col gap-3 bg-zinc-950 px-4 py-4";

/** Footer / metadata bar under the well. */
export const STUDIO_COMPOSE_FOOTER_CLASS =
  "relative z-[2] flex flex-col gap-2 bg-zinc-900/90 px-3 pb-3 pt-2";

/** Centered studio page title above a card. */
export const STUDIO_COMPOSE_HERO_TITLE_CLASS =
  "text-center text-4xl font-bold tracking-tight text-white sm:text-5xl";

export type StudioComposeCardProps = {
  /** Page hero title above the card. */
  title: ReactNode;
  /** Max width of the centered column. */
  maxWidthClassName?: string;
  /** Vertically center the column (Creator Studio empty/compose mode). */
  centerVertically?: boolean;
  /** Card shell ref (for outside-click handlers). */
  cardRef?: Ref<HTMLDivElement>;
  /** Extra classes on the card shell (e.g. drag ring). */
  cardClassName?: string;
  dragActive?: boolean;
  disabled?: boolean;
  onDragEnter?: DragEventHandler<HTMLDivElement>;
  onDragOver?: DragEventHandler<HTMLDivElement>;
  onDragLeave?: DragEventHandler<HTMLDivElement>;
  onDrop?: DragEventHandler<HTMLDivElement>;
  /** Primary scrollable content inside the fixed well. */
  well: ReactNode;
  /** Optional frosted-glass splash over the well. */
  splash?: ReactNode;
  /** Optional in-well overlay (z-[3]), e.g. clients / verticals. */
  overlay?: ReactNode;
  /** Whether the overlay is visible (controls pointer-events / opacity). */
  overlayOpen?: boolean;
  /** Exact 2-row footer bar content. */
  footer: ReactNode;
  /** Content after the card (hidden file input, etc.). */
  afterCard?: ReactNode;
  /** Fires when clicking the empty black canvas outside the card (deselect item). */
  onCanvasClick?: () => void;
  className?: string;
};

/**
 * Exact Creator Studio centered compose card:
 * hero title, rounded card, h-[26rem] well, splash/overlay slots, 2-row footer.
 */
export function StudioComposeCard({
  title,
  maxWidthClassName = "max-w-7xl",
  centerVertically = true,
  cardRef,
  cardClassName,
  dragActive = false,
  disabled = false,
  onDragEnter,
  onDragOver,
  onDragLeave,
  onDrop,
  well,
  splash,
  overlay,
  overlayOpen = false,
  footer,
  afterCard,
  onCanvasClick,
  className,
}: StudioComposeCardProps) {
  return (
    <div
      className={cn(
        STUDIO_COMPOSE_CANVAS_CLASS,
        centerVertically && "justify-center",
        className,
      )}
      onClick={(e) => {
        if (!onCanvasClick) return;
        const target = e.target as HTMLElement | null;
        if (!target) return;
        const cardEl =
          cardRef && typeof cardRef !== "function" ? cardRef.current : null;
        if (cardEl && cardEl.contains(target)) return;
        if (
          target.closest(
            "[data-radix-popper-content-wrapper], [role='listbox'], [role='dialog'], [role='menu'], [role='option']",
          )
        ) {
          return;
        }
        onCanvasClick();
      }}
    >
      <div className={cn(STUDIO_COMPOSE_CENTER_CLASS, maxWidthClassName)}>
        <section className="flex w-full flex-col gap-5">
          <header className="flex flex-col items-center gap-2 text-center">
            {typeof title === "string" ? (
              <h1 className={STUDIO_COMPOSE_HERO_TITLE_CLASS}>{title}</h1>
            ) : (
              title
            )}
          </header>

          <div
            ref={cardRef}
            className={cn(
              STUDIO_COMPOSE_CARD_SHELL_CLASS,
              dragActive && "ring-2 ring-primary",
              disabled && "opacity-50",
              cardClassName,
            )}
            onDragEnter={onDragEnter}
            onDragOver={onDragOver}
            onDragLeave={onDragLeave}
            onDrop={onDrop}
          >
            <div className={STUDIO_COMPOSE_FIXED_WELL_CLASS}>
              <div className="flex h-full flex-col overflow-y-auto px-4 py-4">{well}</div>
              {splash ?? null}
              {overlay != null ? (
                <div
                  className={cn(
                    "absolute inset-0 z-[3] bg-zinc-950",
                    overlayOpen
                      ? "pointer-events-auto opacity-100"
                      : "pointer-events-none opacity-0",
                  )}
                  aria-hidden={!overlayOpen}
                >
                  {overlayOpen ? overlay : null}
                </div>
              ) : null}
            </div>

            <div className={STUDIO_COMPOSE_FOOTER_CLASS}>{footer}</div>
          </div>

          {afterCard ?? null}
        </section>
      </div>
    </div>
  );
}
