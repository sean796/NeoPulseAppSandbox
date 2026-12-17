import { useDesignSurface } from "@/contexts/DesignSurfaceContext";
import type { SpotlightDirection } from "@/lib/design-surface/design-surface-live-copy";
import { Button } from "@/ui";

export type DesignHeroSpotlight = {
  label: string;
  value: string;
  unit: string;
  direction: SpotlightDirection;
};

export type DesignHeroCardProps = {
  metric: string;
  context: string;
  fix: string;
  actionLabel?: string;
  onOpen?: () => void;
  /** Unset and "default" keep today's card. */
  heroStyle?: "default" | "spotlight";
  spotlight?: DesignHeroSpotlight;
};

/** Featured metric card. Height stays locked so placing it never shifts neighbors. */
export function DesignHeroCard({
  metric,
  context,
  fix,
  actionLabel = "Open the fix",
  onOpen,
  heroStyle = "default",
  spotlight,
}: DesignHeroCardProps) {
  const { design } = useDesignSurface();
  if (heroStyle === "spotlight" && spotlight) {
    const numberColor =
      spotlight.direction === "down"
        ? design.color.statusDeclining
        : spotlight.direction === "up"
          ? design.color.statusImproving
          : design.color.primaryInk;
    return (
      <section
        className="flex h-[13.5rem] w-full items-center gap-6 px-8 py-10"
        style={{ backgroundColor: design.color.appPanelBg, color: design.color.primaryInk }}
      >
        <div className="flex min-w-0 flex-1 flex-col justify-center gap-1">
          <p className="truncate text-base" style={{ color: design.color.mutedText }}>
            {spotlight.label}
          </p>
          <p className="flex min-w-0 items-baseline gap-3">
            <span
              className="text-[4rem] font-bold leading-none tabular-nums"
              style={{ color: numberColor }}
            >
              {spotlight.value}
            </span>
            <span className="truncate text-base">{spotlight.unit}</span>
          </p>
          <p className="line-clamp-2 min-h-[2.75rem] text-base">{fix}</p>
        </div>
        <div className="h-8 shrink-0">
          <button
            type="button"
            className="inline-flex h-8 items-center justify-center rounded-full px-4 text-base font-medium disabled:opacity-40"
            style={{ backgroundColor: design.color.appAccent, color: "#111111" }}
            disabled={!onOpen}
            onClick={onOpen}
          >
            {actionLabel}
          </button>
        </div>
      </section>
    );
  }
  return (
    <section className="flex h-[12.5rem] w-full flex-col justify-between bg-app-panel px-5 py-4">
      <p className="truncate text-3xl font-bold tabular-nums tracking-tight text-white">{metric}</p>
      <p className="line-clamp-2 min-h-[2.75rem] text-base text-zinc-300">{context}</p>
      <p className="line-clamp-2 min-h-[2.75rem] text-base text-zinc-100">{fix}</p>
      <div className="h-8">
        <Button type="button" variant="tool" disabled={!onOpen} onClick={onOpen}>
          {actionLabel}
        </Button>
      </div>
    </section>
  );
}
