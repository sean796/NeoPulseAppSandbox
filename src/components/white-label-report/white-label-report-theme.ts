import type { CSSProperties } from "react";

/**
 * Central white-label theme configuration.
 * Swap brand name, logo, colors, radius, or font stack per client from this single object.
 */
export type WhiteLabelThemeConfig = {
  brand: {
    name: string;
    accentPrefix: string;
    logoUrl: string | null;
  };
  colors: {
    topBarBg: string;
    topBarInk: string;
    primaryInk: string;
    accentPrimary: string;
    accentSecondary: string;
    canvasBg: string;
    cardBg: string;
    border: string;
    gridline: string;
    /** Subtle even-row zebra fill (no pill wells or cell borders). */
    tableStripe: string;
    /** Header-row pill: one separator band above the body. */
    tableHeaderPill: string;
    mutedText: string;
    dashedSeries: string;
    statusPositive: string;
    statusNegative: string;
  };
  radius: string;
  fontFamily: string;
};

export const DEFAULT_WHITE_LABEL_THEME: WhiteLabelThemeConfig = {
  brand: {
    name: "neodigital",
    accentPrefix: "neo",
    logoUrl: null,
  },
  colors: {
    topBarBg: "#0b0d0e",
    topBarInk: "#ffffff",
    primaryInk: "#111111",
    accentPrimary: "#84bd00",
    accentSecondary: "#4d7c0f",
    canvasBg: "#ffffff",
    cardBg: "#ffffff",
    border: "#e5e7eb",
    gridline: "#e5e7eb",
    tableStripe: "rgba(0,0,0,0.03)",
    tableHeaderPill: "rgba(0,0,0,0.06)",
    mutedText: "#71717a",
    dashedSeries: "#9ca3af",
    statusPositive: "#4d7c0f",
    statusNegative: "#dc2626",
  },
  radius: "2px",
  fontFamily: '"Segoe UI Variable", "Segoe UI", -apple-system, BlinkMacSystemFont, system-ui, sans-serif',
};

/** Pulse manager shell skin for embedded Reporting Studio only. Share links stay light. */
export const EMBEDDED_PULSE_THEME: WhiteLabelThemeConfig = {
  brand: {
    name: "Reporting",
    accentPrefix: "",
    logoUrl: null,
  },
  colors: {
    topBarBg: "#000000",
    topBarInk: "#fafafa",
    primaryInk: "#fafafa",
    accentPrimary: "#84bd00",
    accentSecondary: "#a3e635",
    /** Page canvas black; widget/panel foreground grey for contrast. */
    canvasBg: "#000000",
    cardBg: "#18181b",
    border: "rgba(255,255,255,0.08)",
    /** Visible horizontal chart guides so series are not washed out on solid card fills. */
    gridline: "rgba(255,255,255,0.22)",
    /** Soft zebra only; keep contrast low so rows do not look boxed. */
    tableStripe: "rgba(255,255,255,0.04)",
    /** Header pill separator (stronger than zebra, not a full black well). */
    tableHeaderPill: "rgba(255,255,255,0.08)",
    mutedText: "#a1a1aa",
    dashedSeries: "#71717a",
    statusPositive: "#84bd00",
    statusNegative: "#f87171",
  },
  radius: "0px",
  fontFamily: '"Segoe UI Variable", "Segoe UI", -apple-system, BlinkMacSystemFont, system-ui, sans-serif',
};

export type WhiteLabelThemeOverrides = {
  brand?: Partial<WhiteLabelThemeConfig["brand"]>;
  colors?: Partial<WhiteLabelThemeConfig["colors"]>;
  radius?: string;
  fontFamily?: string;
};

export function resolveWhiteLabelTheme(
  overrides?: WhiteLabelThemeOverrides,
  base: WhiteLabelThemeConfig = DEFAULT_WHITE_LABEL_THEME,
): WhiteLabelThemeConfig {
  if (!overrides) return base;
  return {
    brand: { ...base.brand, ...overrides.brand },
    colors: { ...base.colors, ...overrides.colors },
    radius: overrides.radius ?? base.radius,
    fontFamily: overrides.fontFamily ?? base.fontFamily,
  };
}

export function whiteLabelThemeCssVars(theme: WhiteLabelThemeConfig): CSSProperties {
  return {
    "--wl-topbar-bg": theme.colors.topBarBg,
    "--wl-topbar-ink": theme.colors.topBarInk,
    "--wl-ink": theme.colors.primaryInk,
    "--wl-accent": theme.colors.accentPrimary,
    "--wl-accent-secondary": theme.colors.accentSecondary,
    "--wl-canvas": theme.colors.canvasBg,
    "--wl-card-bg": theme.colors.cardBg,
    "--wl-border": theme.colors.border,
    "--wl-grid": theme.colors.gridline,
    "--wl-table-stripe": theme.colors.tableStripe,
    "--wl-table-header-pill": theme.colors.tableHeaderPill,
    "--wl-muted": theme.colors.mutedText,
    "--wl-dashed": theme.colors.dashedSeries,
    "--wl-positive": theme.colors.statusPositive,
    "--wl-negative": theme.colors.statusNegative,
    "--wl-radius": theme.radius,
    fontFamily: theme.fontFamily,
    backgroundColor: theme.colors.canvasBg,
    color: theme.colors.primaryInk,
  } as CSSProperties;
}

export const WL_GREEN = DEFAULT_WHITE_LABEL_THEME.colors.accentPrimary;
export const WL_OLIVE = DEFAULT_WHITE_LABEL_THEME.colors.accentSecondary;
export const WL_BLACK = DEFAULT_WHITE_LABEL_THEME.colors.topBarBg;
export const WL_INK = DEFAULT_WHITE_LABEL_THEME.colors.primaryInk;
export const WL_BORDER = DEFAULT_WHITE_LABEL_THEME.colors.border;
export const WL_MUTED = DEFAULT_WHITE_LABEL_THEME.colors.mutedText;
export const WL_POSITIVE = DEFAULT_WHITE_LABEL_THEME.colors.statusPositive;
export const WL_NEGATIVE = DEFAULT_WHITE_LABEL_THEME.colors.statusNegative;
export const WL_PAGE_BG = DEFAULT_WHITE_LABEL_THEME.colors.canvasBg;

/**
 * Chart / KPI series colors for grey card fills (#18181b).
 * Never use black, near-black, or DEFAULT primaryInk (#111) as a stroke.
 */
export const WL_CHART_SKY = "#38bdf8";
export const WL_CHART_BLUE = "#60a5fa";
export const WL_CHART_VIOLET = "#c084fc";
export const WL_CHART_AMBER = "#fbbf24";
export const WL_CHART_ROSE = "#fb7185";
export const WL_CHART_CYAN = "#22d3ee";
export const WL_CHART_ZINC = "#e4e4e7";
export const WL_CHART_SERIES = [
  WL_GREEN,
  WL_CHART_SKY,
  WL_OLIVE,
  WL_CHART_BLUE,
  WL_CHART_VIOLET,
  WL_CHART_AMBER,
  WL_CHART_ROSE,
  WL_CHART_CYAN,
  WL_CHART_ZINC,
] as const;

/** KPI card: card surface, thin border, sharp top lime accent line, flat surface. */
export const WL_KPI_CARD =
  "wl-kpi-card rounded-[var(--wl-radius)] border border-[var(--wl-border)] border-t-2 bg-[var(--wl-card-bg)] shadow-none";
export const WL_KPI_CARD_STYLE = { borderTopColor: "var(--wl-accent)" } as const;

/** Chart / table panel: card surface, thin border, sharp minimal corners, no shadow. */
export const WL_PANEL =
  "wl-panel rounded-[var(--wl-radius)] border border-[var(--wl-border)] bg-[var(--wl-card-bg)] shadow-none";

/** Root skin for embedded Pulse reporting (pure black widget fills). */
export const WL_REPORT_PULSE_SKIN_ATTR = "data-wl-skin";
export const WL_REPORT_PULSE_SKIN_VALUE = "pulse";

/** Backwards-compatible aliases used by existing subcomponents. */
export const WL_CARD = WL_KPI_CARD;
export const WL_CARD_STYLE = WL_KPI_CARD_STYLE;

export const WL_CHART_H = "h-[230px]";
export const WL_KPI_VALUE = "text-3xl font-bold tabular-nums tracking-tight text-[var(--wl-ink)]";
export const WL_KPI_LABEL =
  "text-base font-medium uppercase tracking-wider text-[var(--wl-muted)]";
export const WL_SECTION_TITLE =
  "text-base font-bold uppercase tracking-wider text-[var(--wl-ink)]";

/** Collapsed table; header pill separator + subtle even-row stripe. */
export const WL_TABLE =
  "w-full border-collapse text-left text-base text-[var(--wl-ink)] [&_tbody_tr:nth-child(even)_td]:bg-[var(--wl-table-stripe)]";
/** First row = separator pill; white ink headers. */
export const WL_TH =
  "bg-[var(--wl-table-header-pill)] px-2.5 py-1.5 font-semibold uppercase tracking-wider text-[var(--wl-ink)] first:rounded-l-[var(--wl-radius)] last:rounded-r-[var(--wl-radius)]";
export const WL_TD =
  "px-2.5 py-1.5 tabular-nums text-[var(--wl-ink)]";
/** Fixed table row box so empty/filter/page swaps cannot change panel height (zero CLS). */
export const WL_TABLE_ROW =
  "h-9 align-middle";
/** Header row matches body row height for stable thead+tbody math. */
export const WL_TABLE_HEAD_ROW =
  "h-9 align-middle";

export const WL_INPUT =
  "h-8 rounded-[var(--wl-radius)] border border-[var(--wl-border)] bg-[var(--wl-card-bg)] px-2.5 text-base text-[var(--wl-ink)] placeholder:text-[var(--wl-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--wl-accent)]";
export const WL_SELECT =
  "h-8 rounded-[var(--wl-radius)] border border-[var(--wl-border)] bg-[var(--wl-card-bg)] px-2 text-base text-[var(--wl-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--wl-accent)]";
export const WL_UNAVAILABLE =
  "flex min-h-[96px] items-center justify-center rounded-[var(--wl-radius)] border border-[var(--wl-border)] bg-[var(--wl-card-bg)] px-4 text-base text-[var(--wl-muted)]";

/** Metric / series tiles that toggle active state. */
export const WL_TILE_ACTIVE = "bg-[var(--wl-card-bg)]";
export const WL_TILE_IDLE =
  "bg-[var(--wl-canvas)] opacity-75 hover:bg-[var(--wl-card-bg)] hover:opacity-100";
export const WL_SKELETON = "animate-pulse bg-[var(--wl-border)]";
export const WL_HOVER_ROW = "hover:bg-white/5";

/** Axis tick/label color follows the active theme (light share or dark studio). */
export const WL_CHART_GRID = "var(--wl-grid)";
export const WL_CHART_AXIS = "var(--wl-muted)";

/** Shared Recharts full grid (horizontal + vertical) for reporting charts. */
export const WL_CARTESIAN_GRID_PROPS = {
  stroke: WL_CHART_GRID,
  strokeWidth: 1,
  horizontal: true as const,
  vertical: true as const,
};

/** Shared Recharts tooltip styling (follows active dark Pulse studio or light share theme). */
export const WL_CHART_TOOLTIP_PROPS = {
  cursor: false as const,
  contentStyle: {
    borderRadius: "var(--wl-radius)",
    border: "1px solid var(--wl-border)",
    backgroundColor: "var(--wl-canvas)",
    color: "var(--wl-ink)",
    fontSize: "1rem",
  },
  labelStyle: {
    color: "var(--wl-ink)",
  },
};
