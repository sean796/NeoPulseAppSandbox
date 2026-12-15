/**
 * Opt Studio paper / floating toolbar buttons.
 * Same recipe as profile candy (`property-candy-icon-btn.ts`): tinted wells + white icons.
 * Solid jewel look comes from dark toolbar chrome (same as profile on black).
 * Do not edit property-candy-icon-btn.ts — re-export those tokens here for Opt imports.
 */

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
} from "@/components/integrations/wordpress/property-candy-icon-btn";

/** Measured profile candy wells on dark chrome (reference only). */
export const OPT_PROFILE_CANDY_HEX = {
  report: "#4D4215",
  share: "#143D39",
} as const;
