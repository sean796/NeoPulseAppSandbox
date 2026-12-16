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
  "property-candy-icon-btn inline-flex h-8 w-8 shrink-0 items-center justify-center !rounded-md border-0 text-white shadow-none transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50";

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

/** Fill Posts & Entities / FileStack — PropertyOverviewSection (runs both gap checks) */
export const PROPERTY_CANDY_ICON_FILL_POSTS =
  `${PROPERTY_CANDY_ICON_BASE} bg-violet-500/25 hover:bg-violet-500/35`;

/** Property settings / Settings — PropertyOverviewSection */
export const PROPERTY_CANDY_ICON_SETTINGS =
  `${PROPERTY_CANDY_ICON_BASE} bg-[#f5ff00]/20 hover:bg-[#f5ff00]/30`;

/** Delete property / Trash2 — PropertyOverviewSection */
export const PROPERTY_CANDY_ICON_DELETE =
  `${PROPERTY_CANDY_ICON_BASE} bg-red-500/25 hover:bg-red-500/35`;

/** Bulk import / Upload — PropertiesDockFooterActions */
export const PROPERTY_CANDY_ICON_UPLOAD =
  `${PROPERTY_CANDY_ICON_BASE} bg-blue-500/25 hover:bg-blue-500/35`;

/** Export CSV / Download — PropertiesDockFooterActions */
export const PROPERTY_CANDY_ICON_DOWNLOAD =
  `${PROPERTY_CANDY_ICON_BASE} bg-teal-500/15 hover:bg-teal-500/25`;

/** Refresh counts / RotateCcw — PropertiesWorkspaceToolbar */
export const PROPERTY_CANDY_ICON_REFRESH =
  `${PROPERTY_CANDY_ICON_BASE} bg-yellow-400/15 hover:bg-yellow-400/25`;

/** Add row / Plus — property edit rows, Add client */
export const PROPERTY_CANDY_ICON_ADD =
  `${PROPERTY_CANDY_ICON_BASE} bg-emerald-500/20 hover:bg-emerald-500/30`;

/** Close / X — Add client dock */
export const PROPERTY_CANDY_ICON_CLOSE =
  `${PROPERTY_CANDY_ICON_BASE} bg-zinc-500/25 hover:bg-zinc-500/35`;

/**
 * Compact row actions inside Client Highlights / Priority Fixes (h-7 to match list rows).
 */
export const PROPERTY_CANDY_ICON_ROW_BASE =
  "property-candy-icon-btn inline-flex h-7 w-7 shrink-0 items-center justify-center !rounded-md border-0 text-white shadow-none transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50";

export const PROPERTY_CANDY_ICON_ROW_LIME =
  `${PROPERTY_CANDY_ICON_ROW_BASE} bg-[#84bd00]/15 hover:bg-[#84bd00]/25 text-[#84bd00]`;

export const PROPERTY_CANDY_ICON_ROW_LIME_OPEN =
  `${PROPERTY_CANDY_ICON_ROW_BASE} bg-[#84bd00]/15 hover:bg-[#84bd00]/25`;

export const PROPERTY_CANDY_ICON_ROW_CYAN =
  `${PROPERTY_CANDY_ICON_ROW_BASE} bg-[#22d3ee]/20 hover:bg-[#22d3ee]/30 text-[#22d3ee]`;

export const PROPERTY_CANDY_ICON_ROW_DELETE =
  `${PROPERTY_CANDY_ICON_ROW_BASE} bg-red-500/25 hover:bg-red-500/35 text-red-300 hover:text-red-200`;

export const PROPERTY_CANDY_ICON_ROW_EDIT =
  `${PROPERTY_CANDY_ICON_ROW_BASE} bg-[#f5ff00]/15 hover:bg-[#f5ff00]/25 text-[#f5ff00]`;

export const PROPERTY_CANDY_ICON_ROW_OPEN =
  `${PROPERTY_CANDY_ICON_ROW_BASE} bg-teal-500/15 hover:bg-teal-500/25`;

/**
 * Wider candy pill (same radius + tint recipe) when a control needs a short label
 * (e.g. internal-links count toggle). Still uses `.property-candy-icon-btn`.
 */
export const PROPERTY_CANDY_PILL_BASE =
  "property-candy-icon-btn inline-flex h-8 shrink-0 items-center justify-center gap-1.5 !rounded-md border-0 px-2.5 text-base text-white shadow-none transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50";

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

/**
 * Tasks shell view tabs (Tasks / Board / Calendar / Files / Summary / Archive).
 * Idle is flat; active uses a candy tint. Always `h-8` for zero CLS.
 */
export const PROPERTY_CANDY_TAB_BASE =
  "property-candy-icon-btn inline-flex h-8 shrink-0 items-center !rounded-md border-0 px-2.5 text-base font-semibold shadow-none transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

export const PROPERTY_CANDY_TAB_IDLE =
  `${PROPERTY_CANDY_TAB_BASE} bg-transparent text-zinc-400 hover:bg-white/5 hover:text-white`;

export const PROPERTY_CANDY_TAB_TASKS =
  `${PROPERTY_CANDY_TAB_BASE} bg-orange-500/20 text-orange-100 hover:bg-orange-500/30`;

export const PROPERTY_CANDY_TAB_BOARD =
  `${PROPERTY_CANDY_TAB_BASE} bg-teal-500/20 text-teal-100 hover:bg-teal-500/30`;

export const PROPERTY_CANDY_TAB_CALENDAR =
  `${PROPERTY_CANDY_TAB_BASE} bg-yellow-400/20 text-yellow-100 hover:bg-yellow-400/30`;

export const PROPERTY_CANDY_TAB_FILES =
  `${PROPERTY_CANDY_TAB_BASE} bg-blue-500/25 text-blue-100 hover:bg-blue-500/35`;

export const PROPERTY_CANDY_TAB_SUMMARY =
  `${PROPERTY_CANDY_TAB_BASE} bg-[#84bd00]/20 text-[#84bd00] hover:bg-[#84bd00]/30`;

export const PROPERTY_CANDY_TAB_ARCHIVE =
  `${PROPERTY_CANDY_TAB_BASE} bg-zinc-500/25 text-zinc-100 hover:bg-zinc-500/35`;

/**
 * Docked right-rail Shortcuts (Tasks / Assist).
 * Larger candy wells so the 80px rail reads like property profile icons.
 */
export const PROPERTY_CANDY_RAIL_ICON_BASE =
  "property-candy-icon-btn inline-flex h-10 w-10 shrink-0 items-center justify-center !rounded-md border-0 text-white shadow-none transition-[background-color,box-shadow] focus-visible:outline-none";

/** Tasks shortcut — orange candy (matches Tasks tab) */
export const PROPERTY_CANDY_RAIL_TASKS =
  `${PROPERTY_CANDY_RAIL_ICON_BASE} bg-orange-500/20 hover:bg-orange-500/30`;

/** Assist shortcut — blue candy (matches Skills / Sparkles) */
export const PROPERTY_CANDY_RAIL_ASSIST =
  `${PROPERTY_CANDY_RAIL_ICON_BASE} bg-blue-500/25 hover:bg-blue-500/35`;
