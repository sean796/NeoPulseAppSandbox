import { cn } from "@/lib/utils";

import {
  PROPERTIES_OVERVIEW_PANEL_CLASS,
} from "@/components/integrations/wordpress/wordpress-properties-surfaces";

/**
 * Settings studio tokens share Properties dock chrome, but the content stack
 * must NOT use `.properties-overview` (that CSS forces all text to white).
 */
export {
  PROPERTIES_SHELL as SETTINGS_STUDIO_SHELL_OUTER_CLASS,
  PROPERTIES_DOCK_CLASS as SETTINGS_STUDIO_DOCK_CLASS,
  PROPERTIES_LIST_SCROLL_CLASS as SETTINGS_STUDIO_DOCK_LIST_CLASS,
  PROPERTIES_DOCK_ROW_CLASS as SETTINGS_STUDIO_DOCK_ROW_CLASS,
  PROPERTIES_DOCK_ACTIVE_ROW_CLASS as SETTINGS_STUDIO_DOCK_ACTIVE_ROW_CLASS,
  propertiesDockRowStripeClass as settingsDockRowStripeClass,
  PROPERTIES_OVERVIEW_PANEL_TITLE_CLASS as SETTINGS_STUDIO_PANEL_TITLE_CLASS,
  PROPERTIES_OVERVIEW_CTA_CLASS as SETTINGS_STUDIO_CTA_CLASS,
} from "@/components/integrations/wordpress/wordpress-properties-surfaces";

/** Panel inside SETTINGS_STUDIO_STACK_CLASS: shrink-0 so the stack scrolls instead of clipping rows. */
export const SETTINGS_STUDIO_PANEL_CLASS = cn(PROPERTIES_OVERVIEW_PANEL_CLASS, "shrink-0");

/** Fixed dock head row (matches Properties toolbar band height; no clip). */
export const SETTINGS_STUDIO_DOCK_HEAD_CLASS =
  "neo-pulse-properties-dock-head flex h-11 w-full shrink-0 items-center border-b border-white/10 bg-zinc-950 px-3 text-base font-semibold text-white";

/** Right column: flush black canvas (no grey inset). */
export const SETTINGS_STUDIO_MAIN_CLASS =
  "relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden border-l border-white/10 bg-black";

/** Content host: no extra grey padding frame. */
export const SETTINGS_STUDIO_PANE_INSET_CLASS =
  "flex min-h-0 w-full flex-1 flex-col overflow-hidden font-sans text-base";

/**
 * Settings content stack on black (same rhythm as Properties overview, without
 * the `.properties-overview` forced-white CSS class).
 */
export const SETTINGS_STUDIO_STACK_CLASS =
  "flex h-full min-h-0 w-full flex-col gap-4 overflow-y-auto bg-black p-4 text-white";

/** Inner black well inside a zinc-900 panel (so Field / tool buttons pop). */
export const SETTINGS_STUDIO_SUBPANEL_CLASS =
  "flex w-full min-w-0 flex-col gap-2 rounded-none border-0 bg-black p-3 shadow-none";

/** Flat key-value / status row on black. */
export const SETTINGS_STUDIO_ROW_CLASS =
  "flex h-11 w-full min-w-0 items-center justify-between gap-2 rounded-none border-0 bg-black px-3";

/** Secondary description copy (explicit zinc; muted-foreground is near-white). */
export const SETTINGS_STUDIO_DESC_CLASS = "text-base text-zinc-400";

/** Inline code chip (zinc-900 so it pops on black wells). */
export const SETTINGS_STUDIO_CODE_CLASS = cn(
  "inline-flex items-center rounded-none bg-zinc-900 px-1.5 py-0.5 font-mono text-base text-white",
);
