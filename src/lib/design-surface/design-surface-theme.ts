import type { WhiteLabelThemeConfig } from "@/components/white-label-report/white-label-report-theme";
import type { WhiteLabelReportTab } from "@/lib/white-label-report/white-label-report-types";
import { DESIGN_TAB_KEYS, type DesignDocument } from "@/lib/design-surface/design-surface-catalog";
import { designFontStack, findDesignFont } from "@/lib/design-surface/design-surface-fonts";

/** Applies a full design document on top of a base white-label theme. */
export function designToWhiteLabelTheme(
  design: DesignDocument,
  base: WhiteLabelThemeConfig,
): WhiteLabelThemeConfig {
  const c = design.color;
  const bodyFont = designFontStack(design.type.fontFamily);
  const headingFont =
    design.type.headingFontFamily === "inherit" ? bodyFont : designFontStack(design.type.headingFontFamily);

  return {
    brand: {
      name: design.brand?.name ? design.brand.name : base.brand.name,
      accentPrefix: design.brand?.name ? design.brand.accentPrefix : base.brand.accentPrefix,
      logoUrl: design.brand?.logoUrl ? design.brand.logoUrl : base.brand.logoUrl,
      footerText: design.brand?.footerText ?? base.brand.footerText ?? "",
    },
    colors: {
      topBarBg: c.topBarBg,
      topBarInk: c.topBarInk,
      primaryInk: c.primaryInk,
      accentPrimary: c.accentPrimary,
      accentSecondary: c.accentSecondary,
      canvasBg: c.canvasBg,
      cardBg: c.cardBg,
      border: c.border,
      gridline: c.gridline,
      tableStripe: c.tableStripe,
      tableHeaderPill: c.tableHeaderPill,
      mutedText: c.mutedText,
      dashedSeries: c.dashedSeries,
      statusPositive: c.positive,
      statusNegative: c.negative,
      cardHoverBg: c.cardHoverBg,
      badgeBg: c.badgeBg,
      badgeInk: c.badgeInk,
      chartTooltipBg: c.chartTooltipBg,
      sectionBarColor: c.sectionBarColor,
      statusImproving: c.statusImproving,
      statusWarming: c.statusWarming,
      statusNeutral: c.statusNeutral,
      statusDeclining: c.statusDeclining,
      fieldBg: c.fieldBg,
      sectionNews: c.sectionNews,
      sectionHighlights: c.sectionHighlights,
      sectionImmediate: c.sectionImmediate,
    },
    radius: `${design.shape.radius}px`,
    controlRadius: `${design.shape.controlRadius}px`,
    borderWidth: `${design.shape.borderWidth}px`,
    kpiAccentBar: design.shape.kpiAccentBar,
    kpiAccentWidth: `${design.shape.kpiAccentWidth}px`,
    kpiAccentLength: design.shape.kpiAccentLength,
    shadow: design.shape.shadow,
    fontFamily: bodyFont,
    headingFontFamily: headingFont,
    kpiWeight: design.type.kpiWeight,
    headingWeight: design.type.headingWeight,
    labelCase: design.type.labelCase,
    letterSpacing: design.type.letterSpacing,
    kpiScale: design.type.kpiScale,
    layout: design.layout,
    charts: design.charts,
  };
}

/** Builds a Google Fonts stylesheet URL for the body and heading families, or null when neither loads from Google. */
export function designGoogleFontHref(design: DesignDocument): string | null {
  const families = new Set<string>([design.type.fontFamily]);
  if (design.type.headingFontFamily !== "inherit") {
    families.add(design.type.headingFontFamily);
  }
  const specs = [...families]
    .map((family) => findDesignFont(family)?.spec)
    .filter((spec): spec is string => Boolean(spec));
  if (specs.length === 0) return null;
  return `https://fonts.googleapis.com/css2?${specs.map((spec) => `family=${spec}`).join("&")}&display=swap`;
}

/** Tabs the design shows. The "all" tab is never hidden. */
export function visibleReportTabs<T extends WhiteLabelReportTab>(
  tabs: readonly T[],
  design: DesignDocument,
): T[] {
  return tabs.filter((tab) => {
    if (!(DESIGN_TAB_KEYS as readonly string[]).includes(tab)) return true;
    return design.visibility[tab as (typeof DESIGN_TAB_KEYS)[number]] !== false;
  });
}

/** Applies the app-wide design-surface tokens to `:root` so all main screens respond live. */
export function applyAppDesignTokens(design: DesignDocument): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement.style;
  const c = design.color;
  root.setProperty("--app-chrome-bg", c.appChromeBg);
  root.setProperty("--app-surface-bg", c.appSurfaceBg);
  root.setProperty("--app-panel-bg", c.appPanelBg);
  root.setProperty("--app-panel-hover-bg", c.appPanelHoverBg);
  root.setProperty("--app-accent", c.appAccent);
  root.setProperty("--app-data-accent", c.appDataAccent);
  root.setProperty("--app-warning", c.appWarning);
  root.setProperty("--app-danger", c.appDanger);
  root.setProperty("--app-status-improving", c.statusImproving);
  root.setProperty("--app-status-warming", c.statusWarming);
  root.setProperty("--app-status-neutral", c.statusNeutral);
  root.setProperty("--app-status-declining", c.statusDeclining);
  root.setProperty("--app-field-bg", c.fieldBg);
  root.setProperty("--app-section-news", c.sectionNews);
  root.setProperty("--app-section-highlights", c.sectionHighlights);
  root.setProperty("--app-section-immediate", c.sectionImmediate);
}
