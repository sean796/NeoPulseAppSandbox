import type { CSSProperties } from "react";
import {
  factorySurfaceLayout,
  type SurfaceId,
  type WidgetStyleOverrides,
  type WidgetSurfaceLayout,
} from "@/lib/design-surface/design-surface-widgets";

export const PROFILE_ROW_HEIGHT = 44;
export const PROFILE_VISIBLE_ROWS = 5;
export const PROFILE_METRIC_TILE_HEIGHT = 112;
export const PROFILE_KPI_TILE_HEIGHT = 116;

export type ProfileSizeTokens = {
  rowHeight: number;
  visibleRows: number;
  tileHeight: number;
  fill: boolean;
  listHeight: number;
};

function factoryStyleForWidget(surfaceId: SurfaceId, widgetId: string): WidgetStyleOverrides {
  const layout = factorySurfaceLayout(surfaceId);
  for (const section of layout.sections) {
    for (const row of section.rows) {
      for (const col of row.columns) {
        if (col.widgetId === widgetId) return col.style ?? {};
      }
    }
  }
  return {};
}

export function widgetStyleForId(
  layout: WidgetSurfaceLayout,
  widgetId: string,
): WidgetStyleOverrides {
  for (const section of layout.sections) {
    if (section.hidden) continue;
    for (const row of section.rows) {
      for (const col of row.columns) {
        if (col.widgetId === widgetId && !col.hidden) return col.style ?? {};
      }
    }
  }
  return {};
}

function positiveOr(value: number | undefined, fallback: number): number {
  return typeof value === "number" && value > 0 ? value : fallback;
}

/** Merges a widget's saved style with that surface's factory style for size tokens. */
export function resolveProfileTokens(
  surfaceId: SurfaceId,
  widgetId: string,
  style: WidgetStyleOverrides | undefined,
  defaults: { tileHeight: number },
): ProfileSizeTokens {
  const factory = factoryStyleForWidget(surfaceId, widgetId);
  const rowHeight = positiveOr(style?.rowHeight, positiveOr(factory.rowHeight, PROFILE_ROW_HEIGHT));
  const visibleRows = positiveOr(style?.visibleRows, positiveOr(factory.visibleRows, PROFILE_VISIBLE_ROWS));
  const tileHeight = positiveOr(style?.tileHeight, positiveOr(factory.tileHeight, defaults.tileHeight));
  const fill = style?.fill ?? factory.fill ?? false;
  return {
    rowHeight,
    visibleRows,
    tileHeight,
    fill,
    listHeight: visibleRows * rowHeight,
  };
}

export function profileTokenCss(tokens: ProfileSizeTokens): CSSProperties {
  return {
    ["--widget-row-height" as string]: `${tokens.rowHeight}px`,
    ["--widget-visible-rows" as string]: String(tokens.visibleRows),
    ["--widget-tile-height" as string]: `${tokens.tileHeight}px`,
    ["--widget-list-height" as string]: `${tokens.listHeight}px`,
  };
}
