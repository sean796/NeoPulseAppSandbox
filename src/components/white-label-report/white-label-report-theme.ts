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
    mutedText: "#71717a",
    dashedSeries: "#9ca3af",
    statusPositive: "#4d7c0f",
    statusNegative: "#dc2626",
  },
  radius: "2px",
  fontFamily: '"Lato", "Inter", system-ui, -apple-system, sans-serif',
};

export type WhiteLabelThemeOverrides = {
  brand?: Partial<WhiteLabelThemeConfig["brand"]>;
  colors?: Partial<WhiteLabelThemeConfig["colors"]>;
  radius?: string;
  fontFamily?: string;
};

export function resolveWhiteLabelTheme(
  overrides?: WhiteLabelThemeOverrides,
): WhiteLabelThemeConfig {
  if (!overrides) return DEFAULT_WHITE_LABEL_THEME;
  return {
    brand: { ...DEFAULT_WHITE_LABEL_THEME.brand, ...overrides.brand },
    colors: { ...DEFAULT_WHITE_LABEL_THEME.colors, ...overrides.colors },
    radius: overrides.radius ?? DEFAULT_WHITE_LABEL_THEME.radius,
    fontFamily: overrides.fontFamily ?? DEFAULT_WHITE_LABEL_THEME.fontFamily,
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

/** KPI card: pure white, thin 1px gray border, sharp top lime accent line, flat surface. */
export const WL_KPI_CARD =
  "rounded-[var(--wl-radius)] border border-[var(--wl-border)] border-t-[3px] bg-[var(--wl-card-bg)] shadow-none";
export const WL_KPI_CARD_STYLE = { borderTopColor: "var(--wl-accent)" } as const;

/** Chart / table panel: pure white, thin 1px gray border, sharp minimal corners, no shadow. */
export const WL_PANEL =
  "rounded-[var(--wl-radius)] border border-[var(--wl-border)] bg-[var(--wl-card-bg)] shadow-none";

/** Backwards-compatible aliases used by existing subcomponents. */
export const WL_CARD = WL_KPI_CARD;
export const WL_CARD_STYLE = WL_KPI_CARD_STYLE;

export const WL_CHART_H = "h-[230px]";
export const WL_KPI_VALUE = "text-3xl font-bold tabular-nums tracking-tight text-[var(--wl-ink)]";
export const WL_KPI_LABEL =
  "text-base font-medium uppercase tracking-wider text-[var(--wl-muted)]";
export const WL_SECTION_TITLE =
  "text-base font-bold uppercase tracking-wider text-[var(--wl-ink)]";

export const WL_TABLE =
  "w-full border-collapse text-left text-base text-[var(--wl-ink)]";
export const WL_TH =
  "border-b border-[var(--wl-border)] px-2.5 py-1.5 font-semibold uppercase tracking-wider text-[var(--wl-muted)]";
export const WL_TD =
  "border-b border-zinc-100 px-2.5 py-1.5 tabular-nums text-[var(--wl-ink)]";

export const WL_INPUT =
  "h-8 rounded-[var(--wl-radius)] border border-[var(--wl-border)] bg-white px-2.5 text-base text-[var(--wl-ink)] placeholder:text-[var(--wl-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--wl-accent)]";
export const WL_SELECT =
  "h-8 rounded-[var(--wl-radius)] border border-[var(--wl-border)] bg-white px-2 text-base text-[var(--wl-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--wl-accent)]";
export const WL_UNAVAILABLE =
  "flex min-h-[96px] items-center justify-center rounded-[var(--wl-radius)] border border-[var(--wl-border)] bg-zinc-50 px-4 text-base text-[var(--wl-muted)]";
