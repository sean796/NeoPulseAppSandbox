import type { WhiteLabelReportTab } from "@/lib/white-label-report/white-label-report-types";

/**
 * Design surface catalog. Every design control lives here (TypeScript side).
 * The PHP side mirrors the same ids in `includes/design-surface/class-design-surface-catalog.php`;
 * `design-surface-catalog.test.ts` fails if the two drift.
 */

export const DESIGN_COLOR_KEYS = [
  "topBarBg",
  "topBarInk",
  "primaryInk",
  "accentPrimary",
  "accentSecondary",
  "canvasBg",
  "cardBg",
  "border",
  "gridline",
  "tableStripe",
  "tableHeaderPill",
  "mutedText",
  "dashedSeries",
  "positive",
  "negative",
] as const;

export const DESIGN_TAB_KEYS = [
  "ai",
  "seo",
  "local-grid",
  "ranked",
  "ppc",
  "spend",
  "tasks",
] as const satisfies readonly Exclude<WhiteLabelReportTab, "all">[];

/** Report font choices. `segoe` is the current Pulse and share-link factory. */
export const DESIGN_FONT_KEYS = ["segoe", "inter", "poppins"] as const;

export const DESIGN_FONT_STACKS = {
  segoe: '"Segoe UI Variable", "Segoe UI", -apple-system, BlinkMacSystemFont, system-ui, sans-serif',
  inter: '"Inter", sans-serif',
  poppins: '"Poppins", sans-serif',
} as const;

export type DesignColorKey = (typeof DESIGN_COLOR_KEYS)[number];
export type DesignTabKey = (typeof DESIGN_TAB_KEYS)[number];
export type DesignFontKey = (typeof DESIGN_FONT_KEYS)[number];

export type DesignDocument = {
  color: Record<DesignColorKey, string>;
  shape: { radius: number };
  visibility: Record<DesignTabKey, boolean>;
  type: { fontFamily: DesignFontKey };
};

export const DESIGN_RADIUS_MIN = 0;
export const DESIGN_RADIUS_MAX = 24;

export const DESIGN_COLOR_CONTROLS: readonly { key: DesignColorKey; label: string }[] = [
  { key: "topBarBg", label: "Top bar background" },
  { key: "topBarInk", label: "Top bar text" },
  { key: "primaryInk", label: "Main text" },
  { key: "accentPrimary", label: "Accent" },
  { key: "accentSecondary", label: "Secondary accent" },
  { key: "canvasBg", label: "Page background" },
  { key: "cardBg", label: "Card background" },
  { key: "border", label: "Borders" },
  { key: "gridline", label: "Chart gridlines" },
  { key: "tableStripe", label: "Table stripe" },
  { key: "tableHeaderPill", label: "Table header" },
  { key: "mutedText", label: "Muted text" },
  { key: "dashedSeries", label: "Dashed series" },
  { key: "positive", label: "Positive status" },
  { key: "negative", label: "Negative status" },
];

export const DESIGN_FONT_CONTROLS: readonly { key: DesignFontKey; label: string }[] = [
  { key: "segoe", label: "Segoe" },
  { key: "inter", label: "Inter" },
  { key: "poppins", label: "Poppins" },
];

export const DESIGN_TAB_CONTROLS: readonly { key: DesignTabKey; label: string }[] = [
  { key: "ai", label: "AI" },
  { key: "seo", label: "SEO" },
  { key: "local-grid", label: "Local grid" },
  { key: "ranked", label: "Ranked" },
  { key: "ppc", label: "PPC" },
  { key: "spend", label: "Spend" },
  { key: "tasks", label: "Tasks" },
];

const HEX_COLOR = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const RGBA_COLOR = /^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(,\s*(0|1|0?\.\d+)\s*)?\)$/;

/** Same rule as the server validator: #rgb, #rrggbb, or rgb()/rgba() with plain numbers. */
export function isDesignColor(value: string): boolean {
  return HEX_COLOR.test(value) || RGBA_COLOR.test(value);
}

/** Default reporting design for all users and brands. */
function defaultReportingDesign(): DesignDocument {
  return {
    color: {
      topBarBg: "#02050A",
      topBarInk: "#FFFFFF",
      primaryInk: "#02050A",
      accentPrimary: "#84BD00",
      accentSecondary: "#3F6B00",
      canvasBg: "#EEF2F7",
      cardBg: "#FFFFFF",
      border: "#E3E8EE",
      gridline: "#E3E8EE",
      tableStripe: "#F6F8FA",
      tableHeaderPill: "#EEF2F7",
      mutedText: "#5F6B78",
      dashedSeries: "#9AA4AF",
      positive: "#3F6B00",
      negative: "#B42318",
    },
    shape: { radius: 16 },
    visibility: Object.fromEntries(DESIGN_TAB_KEYS.map((k) => [k, true])) as Record<DesignTabKey, boolean>,
    type: { fontFamily: "poppins" },
  };
}

/** Factory for a logged-in user. */
export function factoryUserDesign(): DesignDocument {
  return defaultReportingDesign();
}

/** Factory for the Agency brand. */
export function factoryAgencyBrandDesign(): DesignDocument {
  return defaultReportingDesign();
}
