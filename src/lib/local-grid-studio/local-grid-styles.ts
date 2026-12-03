import { cn } from "@/lib/utils";

export const ORGANIC_DASHBOARD_PANEL_SHELL_CLASS =
  "overflow-hidden rounded-lg border-0 border-l-[length:var(--tile-accent-width)] border-l-primary bg-card shadow-tile";

export const ORGANIC_DASHBOARD_SECTION_PANEL_CLASS = cn(
  ORGANIC_DASHBOARD_PANEL_SHELL_CLASS,
  "flex min-h-0 flex-col gap-3 p-4",
);

export const ORGANIC_DASHBOARD_SECTION_TITLE_CLASS = "text-lg font-semibold leading-snug text-white";

export const ORGANIC_DASHBOARD_ICON_BADGE_CLASS =
  "flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary";
