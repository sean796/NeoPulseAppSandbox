import type { WhiteLabelReportTab } from "@/lib/white-label-report/white-label-report-types";
import type { CustomWidgetDefinition, SurfaceId, WidgetSurfaceLayout } from "@/lib/design-surface/design-surface-widgets";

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
  "cardHoverBg",
  "badgeBg",
  "badgeInk",
  "chartTooltipBg",
  "sectionBarColor",
  "appChromeBg",
  "appSurfaceBg",
  "appPanelBg",
  "appPanelHoverBg",
  "appAccent",
  "appDataAccent",
  "appWarning",
  "appDanger",
  "statusImproving",
  "statusWarming",
  "statusNeutral",
  "statusDeclining",
  "fieldBg",
  "sectionNews",
  "sectionHighlights",
  "sectionImmediate",
] as const;

export const DESIGN_TAB_KEYS = [
  "ai",
  "seo",
  "local-grid",
  "ranked",
  "ppc",
  "spend",
  "tasks",
  "archive",
] as const satisfies readonly Exclude<WhiteLabelReportTab, "all">[];

export const DESIGN_SECTION_VISIBILITY_KEYS = [
  "showDateMeta",
  "showClientLogo",
  "showKpiDeltas",
  "showSectionBadges",
  "showFooter",
] as const;

export const DESIGN_KPI_ACCENT_BAR_KEYS = ["top", "left", "none"] as const;
export const DESIGN_SHADOW_KEYS = ["none", "subtle", "soft", "elevated"] as const;
export const DESIGN_WEIGHT_KEYS = [600, 700, 800] as const;
export const DESIGN_LABEL_CASE_KEYS = ["uppercase", "capitalize", "normal"] as const;
export const DESIGN_LETTER_SPACING_KEYS = ["tight", "normal", "wide"] as const;
export const DESIGN_KPI_SCALE_KEYS = ["compact", "default", "large"] as const;
export const DESIGN_MAX_WIDTH_KEYS = ["5xl", "6xl", "7xl", "full"] as const;
export const DESIGN_DENSITY_KEYS = ["compact", "comfortable", "spacious"] as const;
export const DESIGN_HEADER_STYLE_KEYS = ["solid", "bordered", "minimal"] as const;
export const DESIGN_SECTION_HEADING_STYLE_KEYS = ["bar", "underline", "plain"] as const;
export const DESIGN_TABLE_STYLE_KEYS = ["striped", "bordered", "minimal"] as const;
export const DESIGN_CHART_GRID_STYLE_KEYS = ["both", "horizontal", "none"] as const;
export const DESIGN_CHART_GRID_DASH_KEYS = ["solid", "dashed", "dotted"] as const;

export type DesignColorKey = (typeof DESIGN_COLOR_KEYS)[number];
export type DesignTabKey = (typeof DESIGN_TAB_KEYS)[number];
export type DesignSectionVisibilityKey = (typeof DESIGN_SECTION_VISIBILITY_KEYS)[number];
export type DesignKpiAccentBar = (typeof DESIGN_KPI_ACCENT_BAR_KEYS)[number];
export type DesignShadow = (typeof DESIGN_SHADOW_KEYS)[number];
export type DesignWeight = (typeof DESIGN_WEIGHT_KEYS)[number];
export type DesignLabelCase = (typeof DESIGN_LABEL_CASE_KEYS)[number];
export type DesignLetterSpacing = (typeof DESIGN_LETTER_SPACING_KEYS)[number];
export type DesignKpiScale = (typeof DESIGN_KPI_SCALE_KEYS)[number];
export type DesignMaxWidth = (typeof DESIGN_MAX_WIDTH_KEYS)[number];
export type DesignDensity = (typeof DESIGN_DENSITY_KEYS)[number];
export type DesignHeaderStyle = (typeof DESIGN_HEADER_STYLE_KEYS)[number];
export type DesignSectionHeadingStyle = (typeof DESIGN_SECTION_HEADING_STYLE_KEYS)[number];
export type DesignTableStyle = (typeof DESIGN_TABLE_STYLE_KEYS)[number];
export type DesignChartGridStyle = (typeof DESIGN_CHART_GRID_STYLE_KEYS)[number];
export type DesignChartGridDash = (typeof DESIGN_CHART_GRID_DASH_KEYS)[number];

export type DesignDocument = {
  color: Record<DesignColorKey, string>;
  brand: {
    name: string;
    accentPrefix: string;
    logoUrl: string;
    footerText: string;
    /** Share links: creator keeps the login that issued the link. brand uses this brand. Unset is creator. */
    shareLinkDesign?: "creator" | "brand";
    /** logo keeps today's wordmark. icon shows the site square icon. Unset is logo. */
    clientLogoPrefer?: "logo" | "icon";
  };
  shape: {
    radius: number;
    controlRadius: number;
    borderWidth: number;
    kpiAccentBar: DesignKpiAccentBar;
    kpiAccentWidth: number;
    /** full keeps the top accent line. stub is a 32px bar. Unset is full. */
    kpiAccentLength?: "full" | "stub";
    shadow: DesignShadow;
  };
  type: {
    /** A Google Font family name (or Segoe UI). Headings also accept "inherit". */
    fontFamily: string;
    headingFontFamily: string;
    kpiWeight: DesignWeight;
    headingWeight: DesignWeight;
    labelCase: DesignLabelCase;
    letterSpacing: DesignLetterSpacing;
    kpiScale: DesignKpiScale;
  };
  layout: {
    maxWidth: DesignMaxWidth;
    density: DesignDensity;
    headerStyle: DesignHeaderStyle;
    sectionHeadingStyle: DesignSectionHeadingStyle;
    tableStyle: DesignTableStyle;
    /** KPI grid gap in px. Unset keeps today's gap-3. */
    cardGap?: number;
    /** Padding inside KPI cards in px. Unset keeps today's p-3.5. */
    cardPadding?: number;
    /** Padding inside report panels in px. Unset keeps today's panel padding. */
    panelPadding?: number;
  };
  charts: {
    palette: string[];
    strokeWidth: number;
    barRadius: number;
    gridStyle: DesignChartGridStyle;
    gridDash: DesignChartGridDash;
    fillOpacity: number;
    showDots: boolean;
    /** fixed keeps factory PPC KPI colours. design maps them onto colour controls. Unset is fixed. */
    ppcKpiAccents?: "fixed" | "design";
  };
  visibility: Record<DesignTabKey | DesignSectionVisibilityKey, boolean>;
  widgets?: Partial<Record<SurfaceId, WidgetSurfaceLayout>>;
  customWidgets?: Record<string, CustomWidgetDefinition>;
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
  { key: "appChromeBg", label: "App top bar & footer" },
  { key: "appSurfaceBg", label: "App inset surface" },
  { key: "appPanelBg", label: "App panel" },
  { key: "appPanelHoverBg", label: "App panel hover" },
  { key: "appAccent", label: "App brand accent" },
  { key: "appDataAccent", label: "App data accent" },
  { key: "appWarning", label: "App warning" },
  { key: "appDanger", label: "App danger" },
  { key: "statusImproving", label: "Improving status" },
  { key: "statusWarming", label: "Warming status" },
  { key: "statusNeutral", label: "Neutral status" },
  { key: "statusDeclining", label: "Declining status" },
  { key: "fieldBg", label: "Input and dropdown background" },
  { key: "sectionNews", label: "News section accent" },
  { key: "sectionHighlights", label: "Highlights section accent" },
  { key: "sectionImmediate", label: "Immediate actions accent" },
];

export const DESIGN_TAB_CONTROLS: readonly { key: DesignTabKey; label: string }[] = [
  { key: "ai", label: "AI" },
  { key: "seo", label: "SEO" },
  { key: "local-grid", label: "Local grid" },
  { key: "ranked", label: "Ranked" },
  { key: "ppc", label: "PPC" },
  { key: "spend", label: "Spend" },
  { key: "tasks", label: "Tasks" },
  { key: "archive", label: "Archive Library" },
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
      cardHoverBg: "#F6F8FA",
      badgeBg: "#EEF2F7",
      badgeInk: "#02050A",
      chartTooltipBg: "#FFFFFF",
      sectionBarColor: "#84BD00",
      appChromeBg: "#09090B",
      appSurfaceBg: "#0D0D0F",
      appPanelBg: "#141416",
      appPanelHoverBg: "#1A1A1E",
      appAccent: "#84BD00",
      appDataAccent: "#22D3EE",
      appWarning: "#F59E0B",
      appDanger: "#EF4444",
      statusImproving: "#22C55E",
      statusWarming: "#F59E0B",
      statusNeutral: "#64748B",
      statusDeclining: "#EF4444",
      fieldBg: "#FFFFFF",
      sectionNews: "#22D3EE",
      sectionHighlights: "#84BD00",
      sectionImmediate: "#F59E0B",
    },
    brand: {
      name: "",
      accentPrefix: "",
      logoUrl: "",
      footerText: "",
    },
    shape: {
      radius: 16,
      controlRadius: 8,
      borderWidth: 1,
      kpiAccentBar: "top",
      kpiAccentWidth: 2,
      shadow: "none",
    },
    type: {
      fontFamily: "Poppins",
      headingFontFamily: "inherit",
      kpiWeight: 700,
      headingWeight: 700,
      labelCase: "uppercase",
      letterSpacing: "normal",
      kpiScale: "default",
    },
    layout: {
      maxWidth: "6xl",
      density: "comfortable",
      headerStyle: "solid",
      sectionHeadingStyle: "bar",
      tableStyle: "striped",
    },
    charts: {
      palette: [
        "#84BD00",
        "#38BDF8",
        "#3F6B00",
        "#60A5FA",
        "#C084FC",
        "#FBBF24",
        "#FB7185",
        "#22D3EE",
      ],
      strokeWidth: 2,
      barRadius: 4,
      gridStyle: "both",
      gridDash: "solid",
      fillOpacity: 0.15,
      showDots: false,
    },
    visibility: {
      ai: true,
      seo: true,
      "local-grid": true,
      ranked: true,
      ppc: true,
      spend: true,
      tasks: true,
      archive: true,
      showDateMeta: true,
      showClientLogo: true,
      showKpiDeltas: true,
      showSectionBadges: true,
      showFooter: true,
    },
    widgets: {},
    customWidgets: {},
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
