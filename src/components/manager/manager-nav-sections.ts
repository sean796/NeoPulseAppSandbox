import type { LucideIcon } from "lucide-react";
import {
  Building2,
  Clapperboard,
  Film,
  Image,
  Users,
  LayoutDashboard,
  MessageCircle,
  CheckSquare,
  Search,
  LineChart,
  Link2,
  Wrench,
  Settings2,
} from "lucide-react";
import type { ManagerSettingsClusterId } from "@/components/manager/manager-settings-cluster";
import {
  BLOG_GENERATOR_SECTION_DEFS,
  type BlogGeneratorSectionId,
} from "@/components/blog-generator/blog-generator-sections";

const GENERATOR_NAV_DESCRIPTIONS: Partial<Record<BlogGeneratorSectionId, string>> = {
  opt: "Pages grid, AISEO, meta, and WordPress publish",
  "creator-studio": "Creator Studio for ideas, CSV, and file imports",
  "position-check": "Google SERP simulator with client rank highlight and snapshot",
  research: "Citation and backlink research skill on the client profile",
};

function buildSeoGeneratorNavItems(): ManagerNavItem[] {
  return BLOG_GENERATOR_SECTION_DEFS.map((def) => ({
    id: `generator-${def.id}`,
    value: "generator",
    label: def.label,
    description: GENERATOR_NAV_DESCRIPTIONS[def.id] ?? def.label,
    icon: def.icon,
    generatorSection: def.id,
  }));
}

export type ManagerNavItem = {
  /** Stable key when multiple items share the same `value` (e.g. Generator sections). */
  id?: string;
  value: string;
  label: string;
  description: string;
  icon: LucideIcon;
  /** Opens Generator tab on this inner mode (Tools → SEO mega menu). */
  generatorSection?: BlogGeneratorSectionId;
  /** Nested mega menu rows (parent is a submenu trigger only). */
  children?: ManagerNavItem[];
  /** Selects Dashboard tab and this settings section (in-page nav hidden). */
  dashboardCluster?: ManagerSettingsClusterId;
  /** Opens Dashboard in Settings studio mode (last dock item, or API Keys). */
  openSettingsStudio?: boolean;
  /** Opens a React Router path outside manager tabs (e.g. /docs). */
  docsPath?: string;
  /** Opens the property-scoped organic dashboard for the active (or first) site. */
  organicDashboard?: boolean;
  /** Opens the all-clients report grid in a new tab. */
  shareHub?: boolean;
};

export type ManagerNavSection = {
  id: string;
  label: string;
  /** Shown on the top nav trigger (neon semantic green when section is active). */
  icon: LucideIcon;
  items: ManagerNavItem[];
};

export const MANAGER_NAV_SECTIONS: ManagerNavSection[] = [
  {
    id: "dashboard",
    label: "Dashboard",
    icon: LayoutDashboard,
    items: [
      {
        value: "dashboard-properties",
        label: "Properties",
        description: "WordPress sites and integrations",
        icon: Building2,
        dashboardCluster: "properties",
      },
      {
        value: "dashboard-settings",
        label: "Settings",
        description: "API keys, models, Google, Pulse Host, Users, Agent Library, Skills Library, and Changelog",
        icon: Settings2,
        openSettingsStudio: true,
      },
    ],
  },
  {
    id: "teams",
    label: "Teams",
    icon: Users,
    items: [
      {
        value: "chat",
        label: "Chat",
        description: "Team channels and direct messages",
        icon: MessageCircle,
      },
      {
        value: "tasks",
        label: "Tasks",
        description: "Team projects, tasks, and notes",
        icon: CheckSquare,
      },
    ],
  },
  {
    id: "reporting",
    label: "Reporting",
    icon: LineChart,
    items: [
      {
        id: "reporting-overview",
        value: "organic-reporting",
        label: "Reporting",
        description: "AI visibility, SEO performance, Local Grid, and spend per client",
        icon: LineChart,
        organicDashboard: true,
      },
      {
        id: "reporting-share-hub",
        value: "reporting-share-hub",
        label: "Share hub",
        description: "Open the all-clients report grid in a new tab",
        icon: Link2,
        shareHub: true,
      },
    ],
  },
  {
    id: "tools",
    label: "Tools",
    icon: Wrench,
    items: [
      {
        id: "tools-seo",
        value: "seo",
        label: "SEO",
        description: "Search engine optimization and sitemaps",
        icon: Search,
        children: [...buildSeoGeneratorNavItems()],
      },
      {
        id: "tools-video",
        value: "media",
        label: "Media",
        description: "Image and video studio generation",
        icon: Clapperboard,
        children: [
          {
            value: "image-generator",
            label: "Image",
            description: "AI image studio with grounded references and scene checklist",
            icon: Image,
          },
          {
            value: "video-generator",
            label: "Video",
            description: "Brief, storyboard, HeyGen render with narration",
            icon: Film,
          },
        ],
      },
    ],
  },
];

/** Nav sections for the active build. */
export function getManagerNavSections(): ManagerNavSection[] {
  return MANAGER_NAV_SECTIONS;
}

/** Pages a section can open. Parents with children count their children, not themselves. */
export function topNavSectionLeaves(items: ManagerNavItem[]): ManagerNavItem[] {
  const leaves: ManagerNavItem[] = [];
  for (const item of items) {
    if (item.children?.length) leaves.push(...topNavSectionLeaves(item.children));
    else leaves.push(item);
  }
  return leaves;
}

/** True when the item or any nested child matches the active workspace tab. */
export function isManagerNavItemActive(
  managerTab: string,
  item: ManagerNavItem,
  dashboardCluster: ManagerSettingsClusterId | undefined,
  activeGeneratorSection?: BlogGeneratorSectionId,
): boolean {
  if (item.children?.length) {
    return item.children.some((child) =>
      isManagerNavItemActive(managerTab, child, dashboardCluster, activeGeneratorSection),
    );
  }
  return isManagerNavItemSelected(managerTab, item, dashboardCluster, activeGeneratorSection);
}

function isOrganicPerformanceNavPath(pathname: string): boolean {
  return /^\/sites\/[^/]+\/organic\/?$/.test(pathname);
}

/** Mega menu: dashboard rows use `dashboardCluster`; generator rows use `generatorSection`. */
export function isManagerNavItemSelected(
  managerTab: string,
  item: ManagerNavItem,
  dashboardCluster: ManagerSettingsClusterId | undefined,
  activeGeneratorSection?: BlogGeneratorSectionId,
  pathname?: string,
): boolean {
  if (item.openSettingsStudio) {
    return (
      managerTab === "dashboard" &&
      Boolean(dashboardCluster) &&
      dashboardCluster !== "properties"
    );
  }
  if (item.dashboardCluster) {
    return managerTab === "dashboard" && dashboardCluster === item.dashboardCluster;
  }
  if (item.organicDashboard) {
    return managerTab === "organic-reporting" || (pathname ? isOrganicPerformanceNavPath(pathname) : false);
  }
  if (item.generatorSection) {
    return managerTab === "generator" && activeGeneratorSection === item.generatorSection;
  }
  return managerTab === item.value;
}
