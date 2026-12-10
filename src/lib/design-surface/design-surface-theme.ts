import type { WhiteLabelThemeConfig } from "@/components/white-label-report/white-label-report-theme";
import type { WhiteLabelReportTab } from "@/lib/white-label-report/white-label-report-types";
import {
  DESIGN_FONT_STACKS,
  DESIGN_GOOGLE_FONT_FAMILIES,
  DESIGN_TAB_KEYS,
  type DesignDocument,
  type DesignFontKey,
} from "@/lib/design-surface/design-surface-catalog";

/** Applies a full design document on top of a base white-label theme. */
export function designToWhiteLabelTheme(
  design: DesignDocument,
  base: WhiteLabelThemeConfig,
): WhiteLabelThemeConfig {
  const c = design.color;
  const bodyFont = DESIGN_FONT_STACKS[design.type.fontFamily];
  const headingFont =
    design.type.headingFontFamily === "inherit"
      ? bodyFont
      : DESIGN_FONT_STACKS[design.type.headingFontFamily];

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
    },
    radius: `${design.shape.radius}px`,
    controlRadius: `${design.shape.controlRadius}px`,
    borderWidth: `${design.shape.borderWidth}px`,
    kpiAccentBar: design.shape.kpiAccentBar,
    kpiAccentWidth: `${design.shape.kpiAccentWidth}px`,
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

/** Builds a Google Fonts stylesheet URL when the design uses web fonts, or null for system fonts. */
export function designGoogleFontHref(design: DesignDocument): string | null {
  const keys = new Set<DesignFontKey>();
  keys.add(design.type.fontFamily);
  if (design.type.headingFontFamily !== "inherit") {
    keys.add(design.type.headingFontFamily);
  }
  const families = [...keys]
    .map((k) => DESIGN_GOOGLE_FONT_FAMILIES[k])
    .filter((f): f is string => Boolean(f));
  if (families.length === 0) return null;
  return `https://fonts.googleapis.com/css2?${families.map((f) => `family=${f}`).join("&")}&display=swap`;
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
