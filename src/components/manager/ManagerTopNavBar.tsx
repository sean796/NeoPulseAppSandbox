import { useContext } from "react";
import { useLocation } from "react-router-dom";
import { useDesignSurface } from "@/contexts/DesignSurfaceContext";
import { AgentRunsContext } from "@/contexts/agent-runs-react-context";
import { writeSidebarOpen, writeSidebarPanel } from "@/lib/pulse-assist/storage";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
  Field,
  SelectField,
} from "@/ui";
import { cn } from "@/lib/utils";
import {
  isManagerNavItemActive,
  isManagerNavItemSelected,
  topNavSectionLeaves,
  type ManagerNavItem,
  type ManagerNavSection,
} from "@/components/manager/manager-nav-sections";
import {
  MANAGER_NAV_DROPDOWN_ITEM_BASE,
  MANAGER_NAV_DROPDOWN_PANEL,
  managerNavDropdownRowClass,
} from "@/components/manager/manager-top-bar-nav-styles";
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
  const location = useLocation();
  const bridge = usePropertiesToolbarBridge();
  const runs = useContext(AgentRunsContext);
  const ink = design.color.primaryInk;
  const muted = design.color.mutedText;
  const monthOptions = bridge?.editorialMonthOptions ?? [];
  const monthKey = bridge?.editorialSelectedMonthKey ?? "";
  const monthReady = Boolean(bridge && monthKey && monthOptions.some((opt) => opt.key === monthKey));

  const itemClass = (index: number, selected: boolean) =>
    cn(MANAGER_NAV_DROPDOWN_ITEM_BASE, managerNavDropdownRowClass(index, selected));

  const renderMenuItem = (item: ManagerNavItem, index: number) => {
    if (item.children?.length) {
      const subActive = isManagerNavItemActive(managerTab, item, dashboardCluster, activeGeneratorSection);
      return (
        <DropdownMenuSub key={item.id ?? item.value}>
          <DropdownMenuSubTrigger className={itemClass(index, subActive)}>
            <span className="text-base font-normal leading-tight">{item.label}</span>
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent className={cn(MANAGER_NAV_DROPDOWN_PANEL, "min-w-[12rem]")}>
            {item.children.map((child, childIndex) => renderMenuItem(child, childIndex))}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
      );
    }
    const selected = isManagerNavItemSelected(
      managerTab,
      item,
      dashboardCluster,
      activeGeneratorSection,
      location.pathname,
    );
    return (
      <DropdownMenuItem
        key={item.id ?? item.value}
        className={itemClass(index, selected)}
        onSelect={() => onActivate(item)}
      >
        <span className="text-base font-normal leading-tight">{item.label}</span>
      </DropdownMenuItem>
    );
  };

  return (
    <div
      className="flex h-9 min-h-9 w-full min-w-0 items-center gap-1"
      style={{ backgroundColor: design.color.appChromeBg }}
    >
      <div className="flex min-w-0 items-center overflow-x-auto">
        {navSections.map((section) => {
          const sectionActive = section.items.some((item) =>
            isManagerNavItemActive(managerTab, item, dashboardCluster, activeGeneratorSection),
          );
          const leaves = topNavSectionLeaves(section.items);
          const triggerClass = "h-9 shrink-0 bg-transparent px-3 text-base font-medium disabled:opacity-40";
          if (leaves.length > 1) {
            return (
              <DropdownMenu key={section.id}>
                <DropdownMenuTrigger asChild>
                  <button type="button" className={triggerClass} style={{ color: sectionActive ? ink : muted }}>
                    {section.label}
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className={cn(MANAGER_NAV_DROPDOWN_PANEL, "min-w-[14rem]")}>
                  {section.items.map((item, index) => renderMenuItem(item, index))}
                </DropdownMenuContent>
              </DropdownMenu>
            );
          }
          const leaf = leaves[0];
          return (
            <button
              key={section.id}
              type="button"
              disabled={!leaf}
              className={triggerClass}
              style={{ color: sectionActive ? ink : muted }}
              onClick={() => {
                if (leaf) onActivate(leaf);
              }}
            >
              {section.label}
            </button>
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
