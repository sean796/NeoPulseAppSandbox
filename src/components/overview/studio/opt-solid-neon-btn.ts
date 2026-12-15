/**
 * Opt Studio paper / floating toolbar buttons.
 * Same recipe as profile candy (`property-candy-icon-btn.ts`): tinted wells + white icons.
 * Solid jewel look comes from dark toolbar chrome (same as profile on black).
 * Profile tokens stay re-exported; Opt-only hues live here so the floating bar
 * can avoid repeating the same six candy colors.
 */

import {
  PROPERTY_CANDY_ICON_BASE,
  PROPERTY_CANDY_ICON_DELETE,
  PROPERTY_CANDY_ICON_MEETING,
  PROPERTY_CANDY_ICON_REPORT,
  PROPERTY_CANDY_ICON_SETTINGS,
  PROPERTY_CANDY_ICON_SHARE,
  PROPERTY_CANDY_ICON_SKILLS,
  PROPERTY_CANDY_PILL_BASE,
  PROPERTY_CANDY_PILL_DELETE,
  PROPERTY_CANDY_PILL_MEETING,
  PROPERTY_CANDY_PILL_REPORT,
  PROPERTY_CANDY_PILL_SETTINGS,
  PROPERTY_CANDY_PILL_SHARE,
  PROPERTY_CANDY_PILL_SKILLS,
} from "@/components/integrations/wordpress/property-candy-icon-btn";

export {
  PROPERTY_CANDY_ICON_DELETE as OPT_SOLID_ICON_DELETE,
  PROPERTY_CANDY_ICON_MEETING as OPT_SOLID_ICON_MEETING,
  PROPERTY_CANDY_ICON_REPORT as OPT_SOLID_ICON_REPORT,
  PROPERTY_CANDY_ICON_SETTINGS as OPT_SOLID_ICON_SETTINGS,
  PROPERTY_CANDY_ICON_SHARE as OPT_SOLID_ICON_SHARE,
  PROPERTY_CANDY_ICON_SKILLS as OPT_SOLID_ICON_SKILLS,
  PROPERTY_CANDY_PILL_DELETE as OPT_SOLID_PILL_DELETE,
  PROPERTY_CANDY_PILL_MEETING as OPT_SOLID_PILL_MEETING,
  PROPERTY_CANDY_PILL_REPORT as OPT_SOLID_PILL_REPORT,
  PROPERTY_CANDY_PILL_SETTINGS as OPT_SOLID_PILL_SETTINGS,
  PROPERTY_CANDY_PILL_SHARE as OPT_SOLID_PILL_SHARE,
  PROPERTY_CANDY_PILL_SKILLS as OPT_SOLID_PILL_SKILLS,
};

/** Measured profile candy wells on dark chrome (reference only). */
export const OPT_PROFILE_CANDY_HEX = {
  report: "#4D4215",
  share: "#143D39",
} as const;

const ICON = PROPERTY_CANDY_ICON_BASE;
const PILL = PROPERTY_CANDY_PILL_BASE;

/** Opt-only icon wells (muted jewel tints, same /15–/25 recipe). */
export const OPT_SOLID_ICON_EMERALD = `${ICON} bg-emerald-600/20 hover:bg-emerald-600/30`;
export const OPT_SOLID_ICON_CYAN = `${ICON} bg-cyan-600/20 hover:bg-cyan-600/30`;
export const OPT_SOLID_ICON_SKY = `${ICON} bg-sky-600/20 hover:bg-sky-600/30`;
export const OPT_SOLID_ICON_INDIGO = `${ICON} bg-indigo-500/25 hover:bg-indigo-500/35`;
export const OPT_SOLID_ICON_VIOLET = `${ICON} bg-violet-600/25 hover:bg-violet-600/35`;
export const OPT_SOLID_ICON_FUCHSIA = `${ICON} bg-fuchsia-700/20 hover:bg-fuchsia-700/30`;
export const OPT_SOLID_ICON_ROSE = `${ICON} bg-rose-700/25 hover:bg-rose-700/35`;
export const OPT_SOLID_ICON_AMBER = `${ICON} bg-amber-600/20 hover:bg-amber-600/30`;
export const OPT_SOLID_ICON_LIME = `${ICON} bg-lime-600/20 hover:bg-lime-600/30`;
export const OPT_SOLID_ICON_STONE = `${ICON} bg-stone-500/30 hover:bg-stone-500/40`;
export const OPT_SOLID_ICON_SLATE = `${ICON} bg-slate-500/30 hover:bg-slate-500/40`;
export const OPT_SOLID_ICON_PURPLE = `${ICON} bg-purple-700/25 hover:bg-purple-700/35`;

/** Opt-only pill wells for AI row. */
export const OPT_SOLID_PILL_EMERALD = `${PILL} bg-emerald-600/20 hover:bg-emerald-600/30`;
export const OPT_SOLID_PILL_CYAN = `${PILL} bg-cyan-600/20 hover:bg-cyan-600/30`;
export const OPT_SOLID_PILL_SKY = `${PILL} bg-sky-600/20 hover:bg-sky-600/30`;
export const OPT_SOLID_PILL_INDIGO = `${PILL} bg-indigo-500/25 hover:bg-indigo-500/35`;
export const OPT_SOLID_PILL_VIOLET = `${PILL} bg-violet-600/25 hover:bg-violet-600/35`;
export const OPT_SOLID_PILL_FUCHSIA = `${PILL} bg-fuchsia-700/20 hover:bg-fuchsia-700/30`;
export const OPT_SOLID_PILL_ROSE = `${PILL} bg-rose-700/25 hover:bg-rose-700/35`;
export const OPT_SOLID_PILL_AMBER = `${PILL} bg-amber-600/20 hover:bg-amber-600/30`;
export const OPT_SOLID_PILL_LIME = `${PILL} bg-lime-600/20 hover:bg-lime-600/30`;
export const OPT_SOLID_PILL_PURPLE = `${PILL} bg-purple-700/25 hover:bg-purple-700/35`;
