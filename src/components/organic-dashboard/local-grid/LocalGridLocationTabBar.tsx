import { cn } from "@/lib/utils";

export type LocalGridLocationTab = {
  id: string;
  label: string;
};

export type LocalGridLocationTabBarProps = {
  tabs: LocalGridLocationTab[];
  activeId: string;
  onSelect: (id: string) => void;
  /** White-label client report styling */
  variant?: "studio" | "report";
};

export function LocalGridLocationTabBar({
  tabs,
  activeId,
  onSelect,
  variant = "studio",
}: LocalGridLocationTabBarProps) {
  if (tabs.length <= 1) {
    return null;
  }

  const report = variant === "report";

  return (
    <nav
      className={cn(
        "flex min-h-11 shrink-0 flex-wrap items-stretch gap-0 border-b",
        report ? "border-[var(--wl-border)] bg-transparent" : "border-border bg-zinc-950",
      )}
      aria-label="Grid locations"
    >
      {tabs.map((tab) => {
        const active = tab.id === activeId;
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onSelect(tab.id)}
            aria-current={active ? "page" : undefined}
            className={cn(
              "inline-flex max-w-full items-center border-b-[3px] px-4 py-2.5 text-base font-semibold transition-colors",
              report
                ? active
                  ? "border-[var(--wl-accent)] text-[var(--wl-ink)]"
                  : "border-transparent text-[var(--wl-muted)] hover:text-[var(--wl-ink)]"
                : active
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            <span className="truncate">{tab.label}</span>
          </button>
        );
      })}
    </nav>
  );
}