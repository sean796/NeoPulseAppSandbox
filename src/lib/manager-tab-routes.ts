/**
 * One registration point for manager workspaces: tab id, route segment,
 * and the legacy hash that used to select the tab. The Index shell, the
 * mega menu, and the legacy redirect all read this table.
 */
export interface ManagerTabRoute {
  id: string;
  segment: string;
}

const TAB_IDS = [
  "dashboard",
  "integrations",
  "knowledge",
  "generator",
  "chat",
  "tasks",
  "users",
  "sitemap-optimizer",
  "vertical-benchmarks",
  "api",
  "organic-reporting",
  "local-dominator",
  "pulse-host",
  "agent-library",
  "changelog",
  "image-generator",
  "video-generator",
] as const;

export const MANAGER_TAB_ROUTES: ManagerTabRoute[] = TAB_IDS.map((id) => ({
  id,
  segment: id,
}));

const TAB_ID_SET = new Set<string>(TAB_IDS);

export function isManagerTabId(value: string): boolean {
  return TAB_ID_SET.has(value);
}

/** Tab id for a pathname (first segment). Unknown paths land on dashboard. */
export function managerTabFromPathname(pathname: string): string {
  const first = pathname.split("/").filter(Boolean)[0] ?? "";
  if (first === "" ) return "dashboard";
  return TAB_ID_SET.has(first) ? first : "dashboard";
}

/** Route path for a tab. Generator needs its section; retired tabs redirect to their studio host. */
export function managerTabPath(tabId: string, generatorSection?: string): string {
  if (tabId === "vertical-benchmarks" || tabId === "sitemap-optimizer") {
    return "/generator/creator-studio";
  }
  if (tabId === "local-dominator") return "/organic-reporting?tab=local-grid";
  if (tabId === "generator") return `/generator/${generatorSection || "creator-studio"}`;
  if (TAB_ID_SET.has(tabId)) return `/${tabId}`;
  return "/dashboard";
}

/**
 * Map a pre-Wave-4 hash (without or with the leading #) to its route path.
 * Returns null for hashes that are not tab routing (OAuth payloads and the
 * register invite shim are handled by their own code).
 */
export function legacyHashToPath(rawHash: string): string | null {
  const body = rawHash.replace(/^#/, "").trim();
  if (body.startsWith("register")) return null;
  if (body === "" || body === "settings" || body === "dashboard" || body === "neo-emcp-legacy") {
    return "/dashboard";
  }
  if (body === "local-grid" || body === "local-dominator") return "/organic-reporting?tab=local-grid";
  if (
    body === "vertical-benchmarks" ||
    body === "generator/vertical-benchmarks" ||
    body === "sitemap-optimizer" ||
    body === "generator/flow" ||
    body === "generator/bulk-press-release" ||
    body === "generator/bulk-prompt" ||
    body === "generator/bulk-csv" ||
    body === "generator/bulk-blog-import" ||
    body === "generator/research"
  ) {
    return "/generator/creator-studio";
  }
  const chatMessage = /^m(\d+)$/.exec(body);
  if (chatMessage) return `/chat?message=${chatMessage[1]}`;
  if (body === "generator" || body.startsWith("generator/")) return `/${body}`;
  if (body === "api" || body === "api-docs") return "/api";
  if (body.startsWith("api/")) return `/${body}`;
  if (body.startsWith("api-docs/")) return `/api/${body.slice("api-docs/".length)}`;
  if (body === "pulse-forge" || body.startsWith("pulse-forge/")) return "/dashboard";
  if (body === "pulse-host" || body.startsWith("pulse-host/")) return `/${body}`;
  if (TAB_ID_SET.has(body)) return `/${body}`;
  return null;
}
