import type { CSSProperties, ReactNode } from "react";
import { useDesignSurface, useSurfaceLayout } from "@/contexts/DesignSurfaceContext";
import type { DesignDocument } from "@/lib/design-surface/design-surface-catalog";
import { profileTokenCss, resolveProfileTokens } from "@/lib/design-surface/design-surface-profile-tokens";
import {
  widgetFrameShouldClip,
  type CustomWidgetDefinition,
  type SurfaceId,
  type WidgetColumnNode,
  type WidgetSectionNode,
  type WidgetStyleOverrides,
} from "@/lib/design-surface/design-surface-widgets";
import { AgentCustomWidget } from "@/components/design-surface/AgentCustomWidget";
import { cn } from "@/lib/utils";

const COL_SPAN_LG: Record<number, string> = {
  1: "lg:col-span-1",
  2: "lg:col-span-2",
  3: "lg:col-span-3",
  4: "lg:col-span-4",
  5: "lg:col-span-5",
  6: "lg:col-span-6",
  7: "lg:col-span-7",
  8: "lg:col-span-8",
  9: "lg:col-span-9",
  10: "lg:col-span-10",
  11: "lg:col-span-11",
  12: "lg:col-span-12",
};

const SHADOW_VALUE: Record<string, string> = {
  none: "none",
  subtle: "0 1px 2px rgba(0,0,0,0.08)",
  soft: "0 4px 12px rgba(0,0,0,0.12)",
  elevated: "0 10px 28px rgba(0,0,0,0.22)",
};

const MAX_WIDTH_CLASS: Record<string, string> = {
  "5xl": "max-w-5xl mx-auto",
  "6xl": "max-w-6xl mx-auto",
  "7xl": "max-w-7xl mx-auto",
  full: "max-w-none",
};

function widgetFrameStyle(
  surfaceId: SurfaceId,
  widgetId: string,
  style?: WidgetStyleOverrides,
): CSSProperties | undefined {
  const tokens = resolveProfileTokens(surfaceId, widgetId, style, { tileHeight: 112 });
  const out: CSSProperties = { ...profileTokenCss(tokens) };
  if (!style) return out;
  if (typeof style.minHeight === "number" && style.minHeight > 0) out.minHeight = `${style.minHeight}px`;
  if (typeof style.maxHeight === "number" && style.maxHeight > 0) {
    out.maxHeight = `${style.maxHeight}px`;
    out.overflowY = "auto";
  }
  if (style.aspectRatio && style.aspectRatio !== "auto") out.aspectRatio = style.aspectRatio;
  if (typeof style.radius === "number") out.borderRadius = `${style.radius}px`;
  if (typeof style.padding === "number") out.padding = `${style.padding}px`;
  if (typeof style.borderWidth === "number") {
    out.borderWidth = `${style.borderWidth}px`;
    out.borderStyle = style.borderWidth > 0 ? "solid" : "none";
  }
  if (style.borderColor && style.borderColor !== "inherit") out.borderColor = style.borderColor;
  if (style.bg && style.bg !== "inherit") out.backgroundColor = style.bg;
  if (style.shadow && style.shadow !== "inherit" && SHADOW_VALUE[style.shadow]) {
    out.boxShadow = SHADOW_VALUE[style.shadow];
  }
  if (style.accentColor && style.accentColor !== "inherit" && style.accentBar && style.accentBar !== "none" && style.accentBar !== "inherit") {
    if (style.accentBar === "top") {
      out.borderTopWidth = "3px";
      out.borderTopStyle = "solid";
      out.borderTopColor = style.accentColor;
    } else if (style.accentBar === "left") {
      out.borderLeftWidth = "3px";
      out.borderLeftStyle = "solid";
      out.borderLeftColor = style.accentColor;
    }
  }
  return out;
}

function mergedWidgetStyle(
  colStyle: WidgetStyleOverrides | undefined,
  customWidgets: Record<string, CustomWidgetDefinition>,
  widgetId: string,
): WidgetStyleOverrides | undefined {
  const custom = customWidgets[widgetId];
  if (!custom?.style && !colStyle) return colStyle;
  return { ...custom?.style, ...colStyle };
}

function nodeHasFill(
  surfaceId: SurfaceId,
  widgetId: string,
  style: WidgetStyleOverrides | undefined,
  customWidgets: Record<string, CustomWidgetDefinition>,
  seen: string[],
): boolean {
  if (resolveProfileTokens(surfaceId, widgetId, mergedWidgetStyle(style, customWidgets, widgetId), { tileHeight: 112 }).fill) {
    return true;
  }
  const custom = customWidgets[widgetId];
  if (!custom || custom.kind !== "composite" || seen.includes(widgetId)) return false;
  const nextSeen = [...seen, widgetId];
  return (custom.children ?? []).some((child) =>
    nodeHasFill(surfaceId, child.widgetId, child.style, customWidgets, nextSeen),
  );
}

function rowHasFill(
  surfaceId: SurfaceId,
  columns: WidgetColumnNode[],
  customWidgets: Record<string, CustomWidgetDefinition>,
): boolean {
  return columns.some((col) => nodeHasFill(surfaceId, col.widgetId, col.style, customWidgets, []));
}

function sectionStyle(sec: WidgetSectionNode): CSSProperties {
  const out: CSSProperties = {
    gap: typeof sec.gap === "number" ? `${sec.gap}px` : "16px",
  };
  if (typeof sec.padding === "number" && sec.padding > 0) out.padding = `${sec.padding}px`;
  if (typeof sec.radius === "number" && sec.radius > 0) out.borderRadius = `${sec.radius}px`;
  if (typeof sec.borderWidth === "number" && sec.borderWidth > 0) {
    out.borderWidth = `${sec.borderWidth}px`;
    out.borderStyle = "solid";
    out.borderColor = "var(--wl-border, rgba(255,255,255,0.12))";
  }
  if (sec.background && sec.background !== "transparent") {
    out.backgroundColor =
      sec.background === "surface"
        ? "var(--app-surface-bg, #0d0d0f)"
        : sec.background === "panel"
          ? "var(--app-panel-bg, #141416)"
          : sec.background;
  }
  return out;
}

function renderCoreWidget(col: WidgetColumnNode): ReactNode {
  const props = col.props ?? {};
  switch (col.widgetId) {
    case "core.heading": {
      const text = typeof props.text === "string" ? props.text : "";
      if (!text) return null;
      const subtitle = typeof props.subtitle === "string" ? props.subtitle : "";
      const align = props.align === "center" ? "text-center" : props.align === "right" ? "text-right" : "text-left";
      const heading =
        props.level === "h3" ? (
          <h3 className={cn("text-lg font-semibold tracking-tight", align)}>{text}</h3>
        ) : (
          <h2 className={cn("text-xl font-bold tracking-tight", align)}>{text}</h2>
        );
      return (
        <div className={align}>
          {heading}
          {subtitle ? <p className="text-base text-muted-foreground">{subtitle}</p> : null}
        </div>
      );
    }
    case "core.note": {
      const title = typeof props.title === "string" ? props.title : "";
      const text = typeof props.text === "string" ? props.text : "";
      const tone = props.tone === "warning" ? "bg-amber-500/10" : props.tone === "accent" ? "bg-primary/10" : "bg-zinc-900/80";
      return (
        <div className={cn("flex flex-col gap-1 p-3.5 text-base", tone)}>
          {title ? <div className="font-semibold">{title}</div> : null}
          {text ? <p className="text-muted-foreground">{text}</p> : null}
        </div>
      );
    }
    case "core.divider": {
      const spacing = typeof props.spacing === "number" ? props.spacing : 12;
      return <hr className="border-0 border-t border-white/10" style={{ marginBlock: `${spacing}px` }} />;
    }
    case "core.spacer": {
      const height = typeof props.height === "number" ? props.height : 24;
      return <div aria-hidden style={{ height: `${height}px` }} />;
    }
    default:
      return null;
  }
}

export type AgentWidgetCanvasProps = {
  surfaceId: SurfaceId;
  /** Optional explicit design (e.g. public share link brand design). Defaults to signed-in user design. */
  design?: DesignDocument | null;
  /** Map of widgetId -> renderer. Omitted or null-returning widgets are skipped cleanly. */
  widgets: Record<string, (node?: WidgetColumnNode) => ReactNode>;
  className?: string;
};

/**
 * Pure runtime renderer for the agent-controlled Elementor-style widget layout.
 * Zero builder chrome, flat CSS Grid, locked heights for zero CLS.
 */
export function AgentWidgetCanvas({
  surfaceId,
  design,
  widgets,
  className,
}: AgentWidgetCanvasProps) {
  const layout = useSurfaceLayout(surfaceId, design);
  const { loadError, design: signedInDesign } = useDesignSurface();
  const customWidgets = ((design ?? signedInDesign).customWidgets ?? {}) as Record<string, CustomWidgetDefinition>;
  const surfaceFills = layout.sections.some((sec) =>
    sec.rows.some((row) => rowHasFill(surfaceId, row.columns.filter((c) => !c.hidden), customWidgets)),
  );

  const renderColumn = (col: WidgetColumnNode): ReactNode => {
    if (col.widgetId.startsWith("core.")) {
      return widgets[col.widgetId]?.(col) ?? renderCoreWidget(col);
    }
    const custom = customWidgets[col.widgetId];
    if (custom) {
      return (
        <AgentCustomWidget
          surfaceId={surfaceId}
          definition={custom}
          node={col}
          customWidgets={customWidgets}
          widgets={widgets}
          renderCore={renderCoreWidget}
        />
      );
    }
    return widgets[col.widgetId]?.(col) ?? null;
  };

  return (
    <div
      data-agent-surface={surfaceId}
      className={cn("flex w-full min-w-0 flex-col gap-5", surfaceFills && "min-h-0 flex-1", className)}
    >
      {!design && loadError ? (
        <p className="shrink-0 text-base text-red-300">Saved layout could not load: {loadError}</p>
      ) : null}
      {layout.sections.map((sec) => {
        if (sec.hidden) return null;
        const mw = sec.maxWidth && sec.maxWidth !== "inherit" ? MAX_WIDTH_CLASS[sec.maxWidth] : undefined;
        const sectionFills = sec.rows.some((row) =>
          rowHasFill(surfaceId, row.columns.filter((c) => !c.hidden), customWidgets),
        );
        return (
          <section
            key={sec.id}
            data-agent-section={sec.id}
            className={cn("flex w-full min-w-0 flex-col", sectionFills && "min-h-0 flex-1", mw)}
            style={sectionStyle(sec)}
          >
            {sec.title ? (
              <h2 className="text-lg font-semibold tracking-tight">{sec.title}</h2>
            ) : null}
            {sec.rows.map((row) => {
              const visibleCols = row.columns.filter((c) => !c.hidden);
              if (visibleCols.length === 0) return null;
              const renderedCols = visibleCols.flatMap((col) => {
                const content = renderColumn(col);
                return content == null ? [] : [{ col, content }];
              });
              if (renderedCols.length === 0) return null;
              const alignClass =
                row.align === "center"
                  ? "items-center"
                  : row.align === "start"
                    ? "items-start"
                    : "items-stretch";
              const fills = rowHasFill(surfaceId, visibleCols, customWidgets);
              return (
                <div
                  key={row.id}
                  data-agent-row={row.id}
                  className={cn("grid w-full min-w-0 grid-cols-1 lg:grid-cols-12", fills && "min-h-0 flex-1", alignClass)}
                  style={{ gap: typeof row.gap === "number" ? `${row.gap}px` : "16px" }}
                >
                  {renderedCols.map(({ col, content }) => {
                    const spanClass = COL_SPAN_LG[col.colSpan] ?? "lg:col-span-12";
                    const mergedStyle = mergedWidgetStyle(col.style, customWidgets, col.widgetId);
                    const frameStyle = widgetFrameStyle(surfaceId, col.widgetId, mergedStyle);
                    const fill = nodeHasFill(surfaceId, col.widgetId, col.style, customWidgets, []);
                    const clip = widgetFrameShouldClip(mergedStyle);
                    return (
                      <div
                        key={col.id}
                        data-agent-node={col.id}
                        data-agent-widget={col.widgetId}
                        className={cn(
                          "min-w-0",
                          fill && "flex min-h-0 flex-1 flex-col overflow-hidden",
                          !fill && clip && "overflow-hidden",
                          spanClass,
                        )}
                        style={frameStyle}
                      >
                        {col.style?.titleOverride && !col.style?.hideHeader ? (
                          <div className="mb-2 text-base font-semibold tracking-tight">
                            {col.style.titleOverride}
                          </div>
                        ) : null}
                        {content}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </section>
        );
      })}
    </div>
  );
}
