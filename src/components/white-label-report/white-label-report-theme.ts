import type { CSSProperties } from "react";
import type {
  DesignChartGridDash,
  DesignChartGridStyle,
  DesignDensity,
  DesignHeaderStyle,
  DesignKpiAccentBar,
  DesignKpiScale,
  DesignLabelCase,
  DesignLetterSpacing,
  DesignMaxWidth,
  DesignSectionHeadingStyle,
  DesignShadow,
  DesignTableStyle,
  DesignWeight,
} from "@/lib/design-surface/design-surface-catalog";

/**
 * Central white-label theme configuration.
 * Swap brand, colors, shape, typography, layout, and chart tokens from this single object.
 */
export type WhiteLabelThemeConfig = {
  brand: {
    name: string;
    accentPrefix: string;
    logoUrl: string | null;
    footerText?: string;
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
    tableStripe: string;
    tableHeaderPill: string;
    mutedText: string;
    dashedSeries: string;
    statusPositive: string;
    statusNegative: string;
    cardHoverBg?: string;
    badgeBg?: string;
    badgeInk?: string;
    chartTooltipBg?: string;
    sectionBarColor?: string;
    statusImproving?: string;
    statusWarming?: string;
    statusNeutral?: string;
    statusDeclining?: string;
    fieldBg?: string;
    sectionNews?: string;
    sectionHighlights?: string;
    sectionImmediate?: string;
  };
  radius: string;
  controlRadius?: string;
  borderWidth?: string;
  kpiAccentBar?: DesignKpiAccentBar;
  kpiAccentWidth?: string;
  kpiAccentLength?: "full" | "stub";
  shadow?: DesignShadow;
  fontFamily: string;
  headingFontFamily?: string;
  kpiWeight?: DesignWeight;
  headingWeight?: DesignWeight;
  labelCase?: DesignLabelCase;
  letterSpacing?: DesignLetterSpacing;
  kpiScale?: DesignKpiScale;
  layout?: {
    maxWidth: DesignMaxWidth;
    density: DesignDensity;
    headerStyle: DesignHeaderStyle;
    sectionHeadingStyle: DesignSectionHeadingStyle;
    tableStyle: DesignTableStyle;
    cardGap?: number;
    cardPadding?: number;
    panelPadding?: number;
  };
  charts?: {
    palette: string[];
    strokeWidth: number;
    barRadius: number;
    gridStyle: DesignChartGridStyle;
    gridDash: DesignChartGridDash;
    fillOpacity: number;
    showDots: boolean;
    ppcKpiAccents?: "fixed" | "design";
  };
};

const NEW_DEFAULT_REPORT_COLORS = {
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
  statusPositive: "#3F6B00",
  statusNegative: "#B42318",
  cardHoverBg: "#F6F8FA",
  badgeBg: "#EEF2F7",
  badgeInk: "#02050A",
  chartTooltipBg: "#FFFFFF",
  sectionBarColor: "#84BD00",
  statusImproving: "#22C55E",
  statusWarming: "#F59E0B",
  statusNeutral: "#64748B",
  statusDeclining: "#EF4444",
  fieldBg: "#FFFFFF",
  sectionNews: "#22D3EE",
  sectionHighlights: "#84BD00",
  sectionImmediate: "#F59E0B",
} as const;

export const DEFAULT_WHITE_LABEL_THEME: WhiteLabelThemeConfig = {
  brand: {
    name: "neodigital",
    accentPrefix: "neo",
    logoUrl: null,
    footerText: "",
  },
  colors: { ...NEW_DEFAULT_REPORT_COLORS },
  radius: "16px",
  controlRadius: "8px",
  borderWidth: "1px",
  kpiAccentBar: "top",
  kpiAccentWidth: "2px",
  shadow: "none",
  fontFamily: '"Poppins", sans-serif',
  headingFontFamily: '"Poppins", sans-serif',
  kpiWeight: 700,
  headingWeight: 700,
  labelCase: "uppercase",
  letterSpacing: "normal",
  kpiScale: "default",
};

/** Default reporting theme for embedded Reporting Studio (matches the default white-label design). */
export const EMBEDDED_PULSE_THEME: WhiteLabelThemeConfig = {
  brand: {
    name: "Reporting",
    accentPrefix: "",
    logoUrl: null,
    footerText: "",
  },
  colors: { ...NEW_DEFAULT_REPORT_COLORS },
  radius: "16px",
  controlRadius: "8px",
  borderWidth: "1px",
  kpiAccentBar: "top",
  kpiAccentWidth: "2px",
  shadow: "none",
  fontFamily: '"Poppins", sans-serif',
  headingFontFamily: '"Poppins", sans-serif',
  kpiWeight: 700,
  headingWeight: 700,
  labelCase: "uppercase",
  letterSpacing: "normal",
  kpiScale: "default",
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
    ...base,
    brand: { ...base.brand, ...overrides.brand },
    colors: { ...base.colors, ...overrides.colors },
    radius: overrides.radius ?? base.radius,
    fontFamily: overrides.fontFamily ?? base.fontFamily,
  };
}

const SHADOW_CSS: Record<DesignShadow, string> = {
  none: "none",
  subtle: "0 1px 2px rgba(0, 0, 0, 0.06)",
  soft: "0 4px 12px rgba(0, 0, 0, 0.08)",
  elevated: "0 10px 28px rgba(0, 0, 0, 0.14)",
};

const LETTER_SPACING_CSS: Record<DesignLetterSpacing, string> = {
  tight: "-0.02em",
  normal: "0em",
  wide: "0.06em",
};

const KPI_SIZE_CSS: Record<DesignKpiScale, string> = {
  compact: "1.625rem",
  default: "1.875rem",
  large: "2.25rem",
};

const DENSITY_GAP_CSS: Record<DesignDensity, string> = {
  compact: "0.75rem",
  comfortable: "1.25rem",
  spacious: "1.75rem",
};

export function whiteLabelThemeCssVars(theme: WhiteLabelThemeConfig): CSSProperties {
  const shadow = SHADOW_CSS[theme.shadow ?? "none"];
  const tracking = LETTER_SPACING_CSS[theme.letterSpacing ?? "normal"];
  const kpiSize = KPI_SIZE_CSS[theme.kpiScale ?? "default"];
  const densityGap = DENSITY_GAP_CSS[theme.layout?.density ?? "comfortable"];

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
    "--wl-card-hover": theme.colors.cardHoverBg ?? theme.colors.tableStripe,
    "--wl-badge-bg": theme.colors.badgeBg ?? theme.colors.tableHeaderPill,
    "--wl-badge-ink": theme.colors.badgeInk ?? theme.colors.primaryInk,
    "--wl-tooltip-bg": theme.colors.chartTooltipBg ?? theme.colors.cardBg,
    "--wl-section-bar": theme.colors.sectionBarColor ?? theme.colors.accentPrimary,
    "--wl-status-improving": theme.colors.statusImproving ?? "#22C55E",
    "--wl-status-warming": theme.colors.statusWarming ?? "#F59E0B",
    "--wl-status-neutral": theme.colors.statusNeutral ?? "#64748B",
    "--wl-status-declining": theme.colors.statusDeclining ?? "#EF4444",
    "--wl-field": theme.colors.fieldBg ?? theme.colors.cardBg,
    "--wl-section-news": theme.colors.sectionNews ?? "#22D3EE",
    "--wl-section-highlights": theme.colors.sectionHighlights ?? theme.colors.accentPrimary,
    "--wl-section-immediate": theme.colors.sectionImmediate ?? "#F59E0B",
    "--wl-radius": theme.radius,
    "--wl-control-radius": theme.controlRadius ?? theme.radius,
    "--wl-border-width": theme.borderWidth ?? "1px",
    "--wl-kpi-accent-width": theme.kpiAccentWidth ?? "2px",
    "--wl-shadow": shadow,
    "--wl-heading-font": theme.headingFontFamily ?? theme.fontFamily,
    "--wl-kpi-weight": String(theme.kpiWeight ?? 700),
    "--wl-heading-weight": String(theme.headingWeight ?? 700),
    "--wl-label-case": theme.labelCase ?? "uppercase",
    "--wl-letter-spacing": tracking,
    "--wl-kpi-size": kpiSize,
    "--wl-section-gap": densityGap,
    ...(typeof theme.layout?.cardGap === "number" ? { "--wl-card-gap": `${theme.layout.cardGap}px` } : {}),
    ...(typeof theme.layout?.cardPadding === "number"
      ? { "--wl-card-padding": `${theme.layout.cardPadding}px` }
      : {}),
    ...(typeof theme.layout?.panelPadding === "number"
      ? { "--wl-panel-padding": `${theme.layout.panelPadding}px` }
      : {}),
    ...(theme.charts?.ppcKpiAccents === "design"
      ? {
          "--wl-ppc-accent-green": "var(--wl-accent)",
          "--wl-ppc-accent-olive": "var(--wl-accent-secondary)",
          "--wl-ppc-accent-sky": "var(--wl-section-news)",
          "--wl-ppc-accent-amber": "var(--wl-section-immediate)",
        }
      : {}),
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

/** KPI card: card surface, configurable border/radius/shadow/accent. */
export const WL_KPI_CARD =
  "wl-kpi-card rounded-[var(--wl-radius)] border-[length:var(--wl-border-width,1px)] border-[var(--wl-border)] border-t-[length:var(--wl-kpi-accent-width,2px)] bg-[var(--wl-card-bg)] [box-shadow:var(--wl-shadow,none)]";
export const WL_KPI_CARD_STYLE = {
  borderTopColor: "var(--wl-accent)",
  "--wl-kpi-card-accent": "var(--wl-accent)",
} as CSSProperties;

/** Per-card accent. Width follows kpiAccentWidth (default 2px, today's PPC hard-code). */
export function wlKpiCardAccentStyle(accent: string): CSSProperties {
  return {
    borderTopWidth: "var(--wl-kpi-accent-width, 2px)",
    borderTopColor: accent,
    "--wl-kpi-card-accent": accent,
  } as CSSProperties;
}

/** Unset cardGap keeps today's gap-3 (0.75rem). */
export const WL_KPI_GAP = "gap-[var(--wl-card-gap,0.75rem)]";
/** Unset cardPadding keeps today's p-3.5 (0.875rem). */
export const WL_KPI_PAD = "p-[var(--wl-card-padding,0.875rem)]";
/** Unset panelPadding keeps today's p-3.5 (0.875rem). */
export const WL_PANEL_PAD = "p-[var(--wl-panel-padding,0.875rem)]";
/** Unset panelPadding keeps today's p-4 (1rem) on chart and brand-list panes. */
export const WL_PANEL_PAD_ROOMY = "p-[var(--wl-panel-padding,1rem)]";

/** Chart / table panel: card surface, configurable border/radius/shadow. */
export const WL_PANEL =
  "wl-panel rounded-[var(--wl-radius)] border-[length:var(--wl-border-width,1px)] border-[var(--wl-border)] bg-[var(--wl-card-bg)] [box-shadow:var(--wl-shadow,none)]";

export const WL_CARD = WL_KPI_CARD;
export const WL_CARD_STYLE = WL_KPI_CARD_STYLE;

export const WL_CHART_H = "h-[230px]";
export const WL_KPI_VALUE =
  "text-[length:var(--wl-kpi-size,1.875rem)] font-[number:var(--wl-kpi-weight,700)] tabular-nums tracking-tight text-[var(--wl-ink)]";
export const WL_KPI_LABEL =
  "text-base font-medium [text-transform:var(--wl-label-case,uppercase)] [letter-spacing:var(--wl-letter-spacing,0.05em)] text-[var(--wl-muted)]";
export const WL_SECTION_TITLE =
  "text-base font-[number:var(--wl-heading-weight,700)] [font-family:var(--wl-heading-font,inherit)] [text-transform:var(--wl-label-case,uppercase)] [letter-spacing:var(--wl-letter-spacing,0.05em)] text-[var(--wl-ink)]";

export const WL_TABLE =
  "w-full border-collapse text-left text-base text-[var(--wl-ink)] [&_tbody_tr:nth-child(even)_td]:bg-[var(--wl-table-stripe)]";
export const WL_TH =
  "bg-[var(--wl-table-header-pill)] px-2.5 py-1.5 font-semibold [text-transform:var(--wl-label-case,uppercase)] tracking-wider text-[var(--wl-ink)] first:rounded-l-[var(--wl-control-radius,var(--wl-radius))] last:rounded-r-[var(--wl-control-radius,var(--wl-radius))]";
export const WL_TD = "px-2.5 py-1.5 tabular-nums text-[var(--wl-ink)]";
export const WL_TABLE_ROW = "h-9 align-middle";
export const WL_TABLE_HEAD_ROW = "h-9 align-middle";

export const WL_INPUT =
  "h-8 rounded-[var(--wl-control-radius,var(--wl-radius))] border-[length:var(--wl-border-width,1px)] border-[var(--wl-border)] bg-[var(--wl-card-bg)] px-2.5 text-base text-[var(--wl-ink)] placeholder:text-[var(--wl-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--wl-accent)]";
export const WL_SELECT =
  "h-8 rounded-[var(--wl-control-radius,var(--wl-radius))] border-[length:var(--wl-border-width,1px)] border-[var(--wl-border)] bg-[var(--wl-card-bg)] px-2 text-base text-[var(--wl-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--wl-accent)]";
export const WL_UNAVAILABLE =
  "flex min-h-[96px] items-center justify-center rounded-[var(--wl-radius)] border-[length:var(--wl-border-width,1px)] border-[var(--wl-border)] bg-[var(--wl-card-bg)] px-4 text-base text-[var(--wl-muted)]";

export const WL_TILE_ACTIVE = "bg-[var(--wl-card-bg)]";
export const WL_TILE_IDLE =
  "bg-[var(--wl-canvas)] opacity-75 hover:bg-[var(--wl-card-hover,var(--wl-card-bg))] hover:opacity-100";
export const WL_SKELETON = "animate-pulse bg-[var(--wl-border)]";
export const WL_HOVER_ROW = "hover:bg-[var(--wl-card-hover,rgba(255,255,255,0.05))]";

export const WL_CHART_GRID = "var(--wl-grid)";
export const WL_CHART_AXIS = "var(--wl-muted)";

export const WL_CARTESIAN_GRID_PROPS = {
  stroke: WL_CHART_GRID,
  strokeWidth: 1,
  horizontal: true as const,
  vertical: true as const,
};

export const WL_CHART_TOOLTIP_PROPS = {
  cursor: false as const,
  contentStyle: {
    borderRadius: "var(--wl-control-radius, var(--wl-radius))",
    border: "var(--wl-border-width, 1px) solid var(--wl-border)",
    backgroundColor: "var(--wl-tooltip-bg, var(--wl-card-bg))",
    color: "var(--wl-ink)",
    fontSize: "1rem",
  },
  labelStyle: {
    color: "var(--wl-ink)",
  },
};
