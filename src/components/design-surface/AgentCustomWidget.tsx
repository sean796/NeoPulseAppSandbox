import { useState, type ReactNode } from "react";
import type {
  CustomBlock,
  CustomWidgetDefinition,
  SurfaceId,
  WidgetColumnNode,
  WidgetStyleOverrides,
} from "@/lib/design-surface/design-surface-widgets";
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

type AgentCustomWidgetProps = {
  surfaceId: SurfaceId;
  definition: CustomWidgetDefinition;
  node: WidgetColumnNode;
  customWidgets: Record<string, CustomWidgetDefinition>;
  widgets: Record<string, (node?: WidgetColumnNode) => ReactNode>;
  renderCore: (col: WidgetColumnNode) => ReactNode;
};

function safeHref(href: string): boolean {
  return href.startsWith("https://") || href.startsWith("/");
}

function listMaxHeight(style?: WidgetStyleOverrides): number | undefined {
  if (typeof style?.visibleRows === "number" && typeof style?.rowHeight === "number") {
    return style.visibleRows * style.rowHeight;
  }
  return undefined;
}

function renderBlock(block: CustomBlock, style?: WidgetStyleOverrides): ReactNode {
  switch (block.type) {
    case "heading": {
      const align = block.align === "center" ? "text-center" : block.align === "right" ? "text-right" : "text-left";
      return block.level === "h3" ? (
        <h3 className={cn("text-lg font-semibold tracking-tight", align)}>{block.text}</h3>
      ) : (
        <h2 className={cn("text-xl font-bold tracking-tight", align)}>{block.text}</h2>
      );
    }
    case "text":
      return <p className="text-base text-muted-foreground">{block.text}</p>;
    case "stat": {
      const tone = block.tone === "warning" ? "text-amber-300" : block.tone === "accent" ? "text-primary" : "text-foreground";
      return (
        <div className="flex flex-col gap-1 bg-zinc-900 p-3">
          <div className="text-base text-muted-foreground">{block.label}</div>
          <div className={cn("text-xl font-semibold tabular-nums", tone)}>{block.value}</div>
          {block.delta ? <div className="text-base text-muted-foreground">{block.delta}</div> : null}
          {typeof block.barPct === "number" ? (
            <div className="h-1 w-full bg-zinc-800">
              <div className="h-1 bg-primary" style={{ width: `${Math.max(0, Math.min(100, block.barPct))}%` }} />
            </div>
          ) : null}
        </div>
      );
    }
    case "list": {
      const maxH = listMaxHeight(style);
      const ListTag = block.ordered ? "ol" : "ul";
      return (
        <ListTag className="flex flex-col gap-1 overflow-y-auto text-base" style={maxH ? { maxHeight: maxH } : undefined}>
          {block.items.map((item, i) => (
            <li key={`${item}-${i}`} className="tabular-nums">
              {item}
            </li>
          ))}
        </ListTag>
      );
    }
    case "badges":
      return (
        <div className="flex flex-wrap gap-2">
          {block.items.map((item) => (
            <span key={item} className="bg-zinc-900 px-2 py-1 text-base">
              {item}
            </span>
          ))}
        </div>
      );
    case "link":
      return safeHref(block.href) ? (
        <a className="text-base text-primary" href={block.href}>
          {block.label}
        </a>
      ) : null;
    case "divider":
      return <hr className="border-0 border-t border-white/10" />;
    case "spacer":
      return <div aria-hidden style={{ height: `${typeof block.height === "number" ? block.height : 24}px` }} />;
    default:
      return null;
  }
}

function childNode(childId: string, widgetId: string, props?: Record<string, unknown>, style?: WidgetStyleOverrides): WidgetColumnNode {
  return { id: childId, widgetId, colSpan: 12, props, style };
}

export function AgentCustomWidget({
  surfaceId,
  definition,
  node,
  customWidgets,
  widgets,
  renderCore,
}: AgentCustomWidgetProps) {
  const [tab, setTab] = useState(0);
  const gap = typeof definition.gap === "number" ? definition.gap : 12;
  const style = { ...definition.style, ...node.style };
  const header = definition.header;

  const renderChild = (widgetId: string, childId: string, props?: Record<string, unknown>, childStyle?: WidgetStyleOverrides): ReactNode => {
    if (widgetId.startsWith("core.")) return renderCore(childNode(childId, widgetId, props, childStyle));
    const nested = customWidgets[widgetId];
    if (nested) {
      return (
        <AgentCustomWidget
          surfaceId={surfaceId}
          definition={nested}
          node={childNode(childId, widgetId, props, childStyle)}
          customWidgets={customWidgets}
          widgets={widgets}
          renderCore={renderCore}
        />
      );
    }
    return widgets[widgetId]?.(childNode(childId, widgetId, props, childStyle)) ?? null;
  };

  const body = (() => {
    if (definition.kind === "blocks") {
      const cols = definition.layout === "grid" ? Math.min(4, Math.max(1, definition.columns ?? 2)) : 1;
      return (
        <div
          className={cn(
            "grid w-full grid-cols-1",
            cols === 2 && "lg:grid-cols-2",
            cols === 3 && "lg:grid-cols-3",
            cols === 4 && "lg:grid-cols-4",
          )}
          style={{ gap }}
        >
          {(definition.blocks ?? []).map((block, i) => (
            <div key={`${block.type}-${i}`}>{renderBlock(block, style)}</div>
          ))}
        </div>
      );
    }
    const children = definition.children ?? [];
    if (definition.layout === "tabs") {
      const active = children[Math.min(tab, Math.max(0, children.length - 1))];
      return (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex h-9 shrink-0 items-center gap-1">
            {children.map((child, i) => (
              <button
                key={child.id}
                type="button"
                className={cn(
                  "inline-flex h-9 items-center px-3 text-base font-semibold",
                  i === tab ? "bg-primary text-black" : "bg-zinc-900 text-zinc-300",
                )}
                onClick={() => setTab(i)}
              >
                {child.tabLabel || child.widgetId}
              </button>
            ))}
          </div>
          <div className="min-h-0 flex-1">{active ? renderChild(active.widgetId, active.id, active.props, active.style) : null}</div>
        </div>
      );
    }
    if (definition.layout === "columns") {
      return (
        <div className="grid w-full grid-cols-1 lg:grid-cols-12" style={{ gap }}>
          {children.map((child) => {
            const span = Math.min(12, Math.max(1, child.colSpan ?? 6));
            return (
              <div key={child.id} className={cn("min-w-0", COL_SPAN_LG[span] ?? "lg:col-span-6")}>
                {renderChild(child.widgetId, child.id, child.props, child.style)}
              </div>
            );
          })}
        </div>
      );
    }
    return (
      <div className="flex w-full flex-col" style={{ gap }}>
        {children.map((child) => (
          <div key={child.id}>{renderChild(child.widgetId, child.id, child.props, child.style)}</div>
        ))}
      </div>
    );
  })();

  return (
    <div className="flex min-h-0 w-full flex-col gap-2 bg-zinc-900 p-3">
      {header?.title || header?.subtitle || header?.badge ? (
        <div className="flex min-h-9 items-center justify-between gap-2">
          <div>
            {header.title ? <div className="text-base font-semibold tracking-tight">{header.title}</div> : null}
            {header.subtitle ? <div className="text-base text-muted-foreground">{header.subtitle}</div> : null}
          </div>
          {header.badge ? <span className="bg-zinc-800 px-2 py-1 text-base">{header.badge}</span> : null}
        </div>
      ) : null}
      {body}
    </div>
  );
}
