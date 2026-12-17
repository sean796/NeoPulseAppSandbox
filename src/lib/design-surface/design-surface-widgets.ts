import rawCatalog from "../../../wordpress-plugins/neo-pulse-app/includes/design-surface/design-surface-widgets.json";
import type { DesignDocument } from "@/lib/design-surface/design-surface-catalog";

export type SurfaceId = keyof typeof rawCatalog.surfaces;
export type WidgetId = keyof typeof rawCatalog.widgets;

export type WidgetStyleOverrides = {
  minHeight?: number;
  maxHeight?: number;
  aspectRatio?: "auto" | "16/9" | "4/3" | "1/1";
  radius?: number;
  padding?: number;
  borderWidth?: number;
  shadow?: "inherit" | "none" | "subtle" | "soft" | "elevated";
  density?: "inherit" | "compact" | "comfortable" | "spacious";
  bg?: string;
  borderColor?: string;
  accentColor?: string;
  accentBar?: "inherit" | "top" | "left" | "none";
  titleOverride?: string;
  hideHeader?: boolean;
  rowHeight?: number;
  visibleRows?: number;
  tileHeight?: number;
  fill?: boolean;
  /** AI visibility KPI tab horizontal padding in px. Default 14 (today's px-3.5). */
  tabPaddingX?: number;
  /** AI visibility unselected KPI tab fill. Default "canvas" (today). */
  tabInactiveFill?: "canvas" | "card";
  /** AI visibility KPI row. strip is today's joined row. cards splits each tab and the mentions box. */
  tabLayout?: "strip" | "cards";
  /** overview.hero_card. default is today's card. spotlight is the large metric layout. */
  heroStyle?: "default" | "spotlight";
  /** sites.overview_clients. cards is today's list. rows is one line per site. */
  listStyle?: "cards" | "rows";
};

export type WidgetColumnNode = {
  id: string;
  widgetId: string;
  colSpan: number;
  mdColSpan?: number;
  hidden?: boolean;
  style?: WidgetStyleOverrides;
  props?: Record<string, unknown>;
};

export type WidgetRowNode = {
  id: string;
  gap?: number;
  align?: "stretch" | "start" | "center";
  columns: WidgetColumnNode[];
};

export type WidgetSectionNode = {
  id: string;
  title?: string;
  hidden?: boolean;
  gap?: number;
  padding?: number;
  background?: string;
  radius?: number;
  borderWidth?: number;
  maxWidth?: "inherit" | "5xl" | "6xl" | "7xl" | "full";
  rows: WidgetRowNode[];
};

export type SurfaceShellConfig = {
  dockWidth?: number;
  dockSide?: "left" | "right" | "hidden";
  paneOrder?: "dock-first" | "main-first";
  homeTab?: string;
  navLayout?: "top" | "side";
  navOrder?: string[];
  hiddenTabs?: string[];
  rightRailWidth?: number;
};

export type WidgetSurfaceLayout = {
  surfaceId: SurfaceId;
  shell?: SurfaceShellConfig;
  sections: WidgetSectionNode[];
};

export type CustomWidgetHeader = {
  title?: string;
  subtitle?: string;
  badge?: string;
};

export type CustomCompositeChild = {
  id: string;
  widgetId: string;
  colSpan?: number;
  tabLabel?: string;
  style?: WidgetStyleOverrides;
  props?: Record<string, unknown>;
};

export type CustomBlock =
  | { type: "heading"; text: string; level?: "h2" | "h3"; align?: "left" | "center" | "right" }
  | { type: "text"; text: string }
  | { type: "stat"; label: string; value: string; delta?: string; tone?: "neutral" | "accent" | "warning"; barPct?: number }
  | { type: "list"; items: string[]; ordered?: boolean }
  | { type: "badges"; items: string[] }
  | { type: "link"; label: string; href: string }
  | { type: "divider" }
  | { type: "spacer"; height?: number };

export type CustomWidgetDefinition = {
  kind: "composite" | "blocks";
  label?: string;
  layout?: "stack" | "columns" | "tabs" | "grid";
  gap?: number;
  columns?: number;
  header?: CustomWidgetHeader;
  style?: WidgetStyleOverrides;
  children?: CustomCompositeChild[];
  blocks?: CustomBlock[];
  allowedSurfaces?: string[];
  defaultColSpan?: number;
  minColSpan?: number;
  maxColSpan?: number;
};

export const DESIGN_WIDGET_CATALOG = rawCatalog;
export const DESIGN_SURFACE_IDS = Object.keys(rawCatalog.surfaces) as SurfaceId[];
export const DESIGN_WIDGET_IDS = Object.keys(rawCatalog.widgets) as WidgetId[];

/** Returns the factory layout for one registered surface. */
export function factorySurfaceLayout(surfaceId: SurfaceId): WidgetSurfaceLayout {
  const entry = rawCatalog.surfaces[surfaceId];
  return entry.factory as unknown as WidgetSurfaceLayout;
}

/** Resolves a surface layout from a DesignDocument (user/brand override merged with factory). */
export function resolveSurfaceLayout(
  design: DesignDocument | null | undefined,
  surfaceId: SurfaceId,
): WidgetSurfaceLayout {
  const factory = factorySurfaceLayout(surfaceId);
  const override = design?.widgets?.[surfaceId];
  if (!override) return factory;
  return {
    ...factory,
    ...override,
    surfaceId,
    shell: override.shell ? { ...factory.shell, ...override.shell } : factory.shell,
    sections: Array.isArray(override.sections) ? override.sections : factory.sections,
  };
}

/**
 * Returns the set of reporting data domains (ai, seo, local-grid, ppc, tasks, spend)
 * referenced by visible widgets on a reporting surface so cross-tab moved widgets load data.
 */
export function requiredReportDomainsForSurface(
  layout: WidgetSurfaceLayout,
  customWidgets: Record<string, CustomWidgetDefinition> = {},
): string[] {
  const domains = new Set<string>();
  const widgetMap = rawCatalog.widgets as Record<string, { dataDomain?: string }>;
  const walk = (widgetId: string, seen: Set<string>) => {
    const domain = widgetMap[widgetId]?.dataDomain;
    if (domain) domains.add(domain);
    const custom = customWidgets[widgetId];
    if (!custom || custom.kind !== "composite" || seen.has(widgetId)) return;
    seen.add(widgetId);
    for (const child of custom.children ?? []) walk(child.widgetId, seen);
  };
  for (const sec of layout.sections ?? []) {
    if (sec.hidden) continue;
    for (const row of sec.rows ?? []) {
      for (const col of row.columns ?? []) {
        if (col.hidden) continue;
        walk(col.widgetId, new Set());
      }
    }
  }
  return [...domains];
}

/** Clip a widget frame when radius is above 0 so an inner square fill cannot square the corners. */
export function widgetFrameShouldClip(style?: WidgetStyleOverrides): boolean {
  return typeof style?.radius === "number" && style.radius > 0;
}

/** Widget ids placed on a layout, including children of a composite. Hidden nodes are skipped. */
export function widgetIdsInLayout(
  layout: WidgetSurfaceLayout,
  customWidgets: Record<string, CustomWidgetDefinition> = {},
): Set<string> {
  const ids = new Set<string>();
  const walk = (widgetId: string, seen: Set<string>) => {
    if (seen.has(widgetId)) return;
    seen.add(widgetId);
    ids.add(widgetId);
    const custom = customWidgets[widgetId];
    if (!custom || custom.kind !== "composite") return;
    for (const child of custom.children ?? []) walk(child.widgetId, seen);
  };
  for (const sec of layout.sections ?? []) {
    if (sec.hidden) continue;
    for (const row of sec.rows ?? []) {
      for (const col of row.columns ?? []) {
        if (col.hidden) continue;
        walk(col.widgetId, new Set());
      }
    }
  }
  return ids;
}
