import type { WhiteLabelThemeConfig } from "@/components/white-label-report/white-label-report-theme";
import type { WhiteLabelReportTab } from "@/lib/white-label-report/white-label-report-types";
import { DESIGN_FONT_STACKS, DESIGN_TAB_KEYS, type DesignDocument } from "@/lib/design-surface/design-surface-catalog";

/** Applies a design document on top of a base white-label theme (brand name and logo stay from base). */
export function designToWhiteLabelTheme(
  design: DesignDocument,
  base: WhiteLabelThemeConfig,
): WhiteLabelThemeConfig {
  const c = design.color;
  return {
    brand: base.brand,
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
    },
    radius: `${design.shape.radius}px`,
    fontFamily: DESIGN_FONT_STACKS[design.type.fontFamily],
  };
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
