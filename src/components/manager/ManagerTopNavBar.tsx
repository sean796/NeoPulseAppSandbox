import { useContext } from "react";
import { useDesignSurface } from "@/contexts/DesignSurfaceContext";
import { AgentRunsContext } from "@/contexts/agent-runs-react-context";
import { writeSidebarOpen, writeSidebarPanel } from "@/lib/pulse-assist/storage";
import { Button, Field, SelectField } from "@/ui";
import { cn } from "@/lib/utils";
import {
  isManagerNavItemActive,
  type ManagerNavItem,
  type ManagerNavSection,
} from "@/components/manager/manager-nav-sections";
import type { ManagerSettingsClusterId } from "@/components/manager/manager-settings-cluster";
import type { BlogGeneratorSectionId } from "@/components/blog-generator/blog-generator-sections";
import { usePropertiesToolbarBridge } from "@/components/manager/properties-toolbar-bridge";

const TOP_NAV_SEARCH_CLASS = "w-52 shrink-0";
const TOP_NAV_TIER_WIDTH = "9rem";
const TOP_NAV_MONTH_WIDTH = "10rem";
const TOP_NAV_ASSIST_CLASS = "h-8 w-[5.5rem] shrink-0 justify-center";

const TIER_OPTIONS = [
  { value: "all", label: "All tiers" },
  { value: "standard", label: "Standard" },
  { value: "lite", label: "Lite" },
  { value: "unassigned", label: "Unassigned" },
] as const;

function findByValue(item: ManagerNavItem, value: string): ManagerNavItem | null {
  if (item.value === value && !item.children?.length) return item;
  for (const child of item.children ?? []) {
    const hit = findByValue(child, value);
    if (hit) return hit;
  }
  return null;
}

function firstLeaf(item: ManagerNavItem): ManagerNavItem | null {
  if (item.children?.length) {
    for (const child of item.children) {
      const leaf = firstLeaf(child);
      if (leaf) return leaf;
    }
    return null;
  }
  return item;
}

export function ManagerTopNavBar({
  navSections,
  managerTab,
  dashboardCluster,
  activeGeneratorSection,
  onActivate,
}: {
  navSections: ManagerNavSection[];
  managerTab: string;
  dashboardCluster: ManagerSettingsClusterId;
  activeGeneratorSection: BlogGeneratorSectionId | undefined;
  onActivate: (item: ManagerNavItem) => void;
}) {
  const { design } = useDesignSurface();
  const bridge = usePropertiesToolbarBridge();
  const runs = useContext(AgentRunsContext);
  const ink = design.color.primaryInk;
  const muted = design.color.mutedText;
  const monthOptions = bridge?.editorialMonthOptions ?? [];
  const monthKey = bridge?.editorialSelectedMonthKey ?? "";
  const monthReady = Boolean(bridge && monthKey && monthOptions.some((opt) => opt.key === monthKey));

  return (
    <div
      className="flex h-9 min-h-9 w-full min-w-0 items-center gap-1"
      style={{ backgroundColor: design.color.appChromeBg }}
    >
      <div className="flex min-w-0 items-center overflow-x-auto">
        {navSections.map((section) => {
          const sectionActive =
            section.items.some((item) =>
              isManagerNavItemActive(managerTab, item, dashboardCluster, activeGeneratorSection),
            ) && !(section.id === "teams" && managerTab === "tasks");
          const leaf = section.items.map(firstLeaf).find((item): item is ManagerNavItem => Boolean(item));
          const tasksLeaf =
            section.id === "teams"
              ? section.items.map((item) => findByValue(item, "tasks")).find((item): item is ManagerNavItem => Boolean(item))
              : null;
          return (
            <span key={section.id} className="contents">
              <button
                type="button"
                disabled={!leaf}
                className="h-9 shrink-0 bg-transparent px-3 text-base font-medium disabled:opacity-40"
                style={{ color: sectionActive ? ink : muted }}
                onClick={() => {
                  if (leaf) onActivate(leaf);
                }}
              >
                {section.label}
              </button>
              {tasksLeaf ? (
                <button
                  type="button"
                  className="h-9 shrink-0 bg-transparent px-3 text-base font-medium"
                  style={{ color: managerTab === "tasks" ? ink : muted }}
                  onClick={() => onActivate(tasksLeaf)}
                >
                  Tasks
                </button>
              ) : null}
            </span>
          );
        })}
      </div>
      <div className="ml-auto flex shrink-0 items-center gap-2 pr-2">
        <div className={TOP_NAV_SEARCH_CLASS}>
          <Field
            size="grow"
            placeholder="Search sites"
            value={bridge?.siteSearchQuery ?? ""}
            disabled={!bridge}
            onChange={(event) => bridge?.onSearchChange(event.target.value)}
          />
        </div>
        <SelectField
          placeholder="All tiers"
          width="sm"
          disabled={!bridge}
          value={bridge?.editorialPackageFilter ?? "all"}
          onValueChange={(value) =>
            bridge?.setEditorialPackageFilter(value as "all" | "standard" | "lite" | "unassigned")
          }
          options={TIER_OPTIONS}
          triggerStyle={{ width: TOP_NAV_TIER_WIDTH, minWidth: TOP_NAV_TIER_WIDTH }}
        />
        {monthReady && bridge ? (
          <SelectField
            placeholder="Month"
            width="md"
            value={monthKey}
            onValueChange={bridge.setEditorialSelectedMonthKey}
            options={monthOptions.map((opt) => ({ value: opt.key, label: opt.label }))}
            triggerStyle={{ width: TOP_NAV_MONTH_WIDTH, minWidth: TOP_NAV_MONTH_WIDTH }}
            contentClassName="max-h-none"
          />
        ) : (
          <div
            className="flex h-8 shrink-0 items-center bg-ui-field px-2 text-base text-muted-foreground"
            style={{ width: TOP_NAV_MONTH_WIDTH, minWidth: TOP_NAV_MONTH_WIDTH }}
            aria-hidden
          >
            Month
          </div>
        )}
        <Button
          type="button"
          variant="tool"
          className={cn(TOP_NAV_ASSIST_CLASS)}
          disabled={!runs}
          onClick={() => {
            if (!runs) return;
            runs.setSidebarPanel("assist");
            writeSidebarPanel("assist");
            runs.setSidebarOpen(true);
            writeSidebarOpen(true);
          }}
        >
          Assist
        </Button>
      </div>
    </div>
  );
}
