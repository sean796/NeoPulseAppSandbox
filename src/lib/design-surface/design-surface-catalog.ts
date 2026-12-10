import type { WhiteLabelReportTab } from "@/lib/white-label-report/white-label-report-types";
import {
  DEFAULT_WHITE_LABEL_THEME,
  EMBEDDED_PULSE_THEME,
  type WhiteLabelThemeConfig,
} from "@/components/white-label-report/white-label-report-theme";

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

/** Factory for a logged-in user: today's embedded Pulse look. */
export function factoryUserDesign(): DesignDocument {
  return designFromTheme(EMBEDDED_PULSE_THEME);
}

/** Factory for the Agency brand: today's share-link look. */
export function factoryAgencyBrandDesign(): DesignDocument {
  return designFromTheme(DEFAULT_WHITE_LABEL_THEME);
}

function designFromTheme(theme: WhiteLabelThemeConfig): DesignDocument {
  return {
    color: {
      topBarBg: theme.colors.topBarBg,
      topBarInk: theme.colors.topBarInk,
      primaryInk: theme.colors.primaryInk,
      accentPrimary: theme.colors.accentPrimary,
      accentSecondary: theme.colors.accentSecondary,
      canvasBg: theme.colors.canvasBg,
      cardBg: theme.colors.cardBg,
      border: theme.colors.border,
      gridline: theme.colors.gridline,
      tableStripe: theme.colors.tableStripe,
      tableHeaderPill: theme.colors.tableHeaderPill,
      mutedText: theme.colors.mutedText,
      dashedSeries: theme.colors.dashedSeries,
      positive: theme.colors.statusPositive,
      negative: theme.colors.statusNegative,
    },
    shape: { radius: Number.parseInt(theme.radius, 10) },
    visibility: Object.fromEntries(DESIGN_TAB_KEYS.map((k) => [k, true])) as Record<DesignTabKey, boolean>,
    type: { fontFamily: fontKeyForTheme(theme) },
  };
}

function fontKeyForTheme(theme: WhiteLabelThemeConfig): DesignFontKey {
  const match = DESIGN_FONT_KEYS.find((key) => DESIGN_FONT_STACKS[key] === theme.fontFamily);
  return match ?? "segoe";
}
