/**
 * Home-page property profile candy icon buttons.
 * Single source of truth — Opt Studio must import these, not invent styles.
 *
 * Profile icons render white because `.properties-overview` locks color to #fff.
 * These constants bake that same white icon + tinted well so Opt Studio matches.
 */

/**
 * `!rounded-md` beats Opt Studio’s shell `[&_button]:rounded-none`
 * (`CONTENT_OPTIMIZER_SQUARE_CONTROLS_CLASS`) so these match the home profile.
 */
export const PROPERTY_CANDY_ICON_BASE =
  "property-candy-icon-btn inline-flex h-8 w-8 shrink-0 items-center justify-center !rounded-md text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50";

/** Report / ChartColumn — PropertyClientReport */
export const PROPERTY_CANDY_ICON_REPORT =
  `${PROPERTY_CANDY_ICON_BASE} bg-orange-500/15 hover:bg-orange-500/25`;

/** Share / Link2 idle — PropertyClientReport */
export const PROPERTY_CANDY_ICON_SHARE =
  `${PROPERTY_CANDY_ICON_BASE} bg-teal-500/15 hover:bg-teal-500/25`;

/** Share copied — PropertyClientReport */
export const PROPERTY_CANDY_ICON_SHARE_COPIED =
  `${PROPERTY_CANDY_ICON_BASE} bg-emerald-500/20`;

/** Meeting brief / Headset idle — MeetingBriefCsrButton */
export const PROPERTY_CANDY_ICON_MEETING =
  `${PROPERTY_CANDY_ICON_BASE} bg-yellow-400/15 hover:bg-yellow-400/25`;

/** Meeting brief active — MeetingBriefCsrButton */
export const PROPERTY_CANDY_ICON_MEETING_ACTIVE =
  `${PROPERTY_CANDY_ICON_BASE} bg-yellow-400/30`;

/** Skills & Integrations / Sparkles — PropertyOverviewSection */
export const PROPERTY_CANDY_ICON_SKILLS =
  `${PROPERTY_CANDY_ICON_BASE} bg-blue-500/25 hover:bg-blue-500/35`;

/** Property settings / Settings — PropertyOverviewSection */
export const PROPERTY_CANDY_ICON_SETTINGS =
  `${PROPERTY_CANDY_ICON_BASE} bg-[#f5ff00]/20 hover:bg-[#f5ff00]/30`;

/** Delete property / Trash2 — PropertyOverviewSection */
export const PROPERTY_CANDY_ICON_DELETE =
  `${PROPERTY_CANDY_ICON_BASE} bg-red-500/25 hover:bg-red-500/35`;

/**
 * Wider candy pill (same radius + tint recipe) when a control needs a short label
 * (e.g. internal-links count toggle). Still uses `.property-candy-icon-btn`.
 */
export const PROPERTY_CANDY_PILL_BASE =
  "property-candy-icon-btn inline-flex h-8 shrink-0 items-center justify-center gap-1.5 !rounded-md px-2.5 text-base text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50";

export const PROPERTY_CANDY_PILL_SHARE =
  `${PROPERTY_CANDY_PILL_BASE} bg-teal-500/15 hover:bg-teal-500/25`;

export const PROPERTY_CANDY_PILL_SKILLS =
  `${PROPERTY_CANDY_PILL_BASE} bg-blue-500/25 hover:bg-blue-500/35`;

export const PROPERTY_CANDY_PILL_SETTINGS =
  `${PROPERTY_CANDY_PILL_BASE} bg-[#f5ff00]/20 hover:bg-[#f5ff00]/30`;

export const PROPERTY_CANDY_PILL_REPORT =
  `${PROPERTY_CANDY_PILL_BASE} bg-orange-500/15 hover:bg-orange-500/25`;

export const PROPERTY_CANDY_PILL_MEETING =
  `${PROPERTY_CANDY_PILL_BASE} bg-yellow-400/15 hover:bg-yellow-400/25`;

export const PROPERTY_CANDY_PILL_DELETE =
  `${PROPERTY_CANDY_PILL_BASE} bg-red-500/25 hover:bg-red-500/35`;
