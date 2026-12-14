import { Button } from "@/ui";

export type DesignHeroCardProps = {
  metric: string;
  context: string;
  fix: string;
  actionLabel?: string;
  onOpen?: () => void;
};

/** Featured metric card. Height stays locked so placing it never shifts neighbors. */
export function DesignHeroCard({
  metric,
  context,
  fix,
  actionLabel = "Open the fix",
  onOpen,
}: DesignHeroCardProps) {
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
