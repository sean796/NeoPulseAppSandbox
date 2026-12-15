import { cn } from "@/lib/utils";
import type { ReactNode } from "react";

/** WP paper block frame. Title + body + toolbar live in OverviewSectionProseEditor. */
export function StudioDocSectionShell({
  id,
  ariaLabel,
  active = false,
  children,
}: {
  id: string;
  ariaLabel: string;
  active?: boolean;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      className={cn(
        "group flex scroll-mt-6 flex-col gap-1 border-l-2 border-transparent px-1 py-2",
        "hover:border-zinc-300",
        active && "border-primary animate-meta-opt-breathe",
      )}
      aria-label={ariaLabel}
    >
      {children}
    </section>
  );
}
