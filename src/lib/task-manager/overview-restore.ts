import type { WordPressSite } from "@/components/integrations/types";
import type { OverviewSitemapSource } from "@/lib/overview/overview-sitemap-source";
import {
  wordpressSiteCanonicalName,
  wordpressSiteMenuDisplayName,
} from "@/lib/wordpress-site-display-name";

const KEY = "neo-pulse-task-overview-restore";
/** Selection + auto-start for Restart Auto SEO (survives sitemap consume). */
const AUTO_SEO_RESTART_KEY = "neo-pulse-task-overview-auto-seo-restart";
export const OVERVIEW_TASK_RESTORE_EVENT = "neo-pulse-overview-task-restore";
export const OVERVIEW_TASK_CLIENT_QUERY = "client";

export type OverviewTaskRestoreIntent = {
  siteId?: string;
  sitemapSource?: OverviewSitemapSource;
  /** Human-readable client label for the task URL (never a numeric site id). */
  clientName?: string;
  /** Select these Overview row URLs before optional Auto SEO start. */
  selectUrls?: string[];
  /** Select every row whose `dateModifier` is today's YYYY-MM-DD. */
  selectDateModifierToday?: boolean;
  /** After selection applies, run Auto SEO once. */
  autoStartAutoSeo?: boolean;
};

export type OverviewAutoSeoRestartIntent = {
  selectUrls?: string[];
  selectDateModifierToday?: boolean;
  autoStartAutoSeo?: boolean;
};

function parseSelectUrls(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const urls = value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter(Boolean);
  return urls.length > 0 ? urls : undefined;
}

function parseAutoSeoRestart(raw: unknown): OverviewAutoSeoRestartIntent | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as OverviewAutoSeoRestartIntent;
  const selectUrls = parseSelectUrls(row.selectUrls);
  const selectDateModifierToday = row.selectDateModifierToday === true;
  const autoStartAutoSeo = row.autoStartAutoSeo === true;
  if (!selectUrls && !selectDateModifierToday && !autoStartAutoSeo) return null;
  return {
    selectUrls,
    selectDateModifierToday: selectDateModifierToday || undefined,
    autoStartAutoSeo: autoStartAutoSeo || undefined,
  };
}

function parseIntent(raw: string): OverviewTaskRestoreIntent | null {
  const parsed = JSON.parse(raw) as OverviewTaskRestoreIntent;
  if (!parsed || typeof parsed !== "object") return null;
  const sitemapSource =
    parsed.sitemapSource === "posts" ||
    parsed.sitemapSource === "pages" ||
    parsed.sitemapSource === "sap"
      ? parsed.sitemapSource
      : undefined;
  const siteId = typeof parsed.siteId === "string" ? parsed.siteId.trim() : undefined;
  const clientName = typeof parsed.clientName === "string" ? parsed.clientName.trim() : undefined;
  const autoSeo = parseAutoSeoRestart(parsed);
  if (!sitemapSource && !siteId && !clientName && !autoSeo) return null;
  return {
    siteId: siteId || undefined,
    sitemapSource,
    clientName: clientName || undefined,
    selectUrls: autoSeo?.selectUrls,
    selectDateModifierToday: autoSeo?.selectDateModifierToday,
    autoStartAutoSeo: autoSeo?.autoStartAutoSeo,
  };
}

function writeAutoSeoRestartIntent(intent: OverviewTaskRestoreIntent): void {
  const restart = parseAutoSeoRestart(intent);
  try {
    if (restart) {
      sessionStorage.setItem(AUTO_SEO_RESTART_KEY, JSON.stringify(restart));
    } else {
      sessionStorage.removeItem(AUTO_SEO_RESTART_KEY);
    }
  } catch {
    /* ignore */
  }
}

export function writeOverviewTaskRestoreIntent(intent: OverviewTaskRestoreIntent): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(intent));
  } catch {
    /* ignore */
  }
  writeAutoSeoRestartIntent(intent);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(OVERVIEW_TASK_RESTORE_EVENT, { detail: intent }));
  }
}

/** Consume Restart Auto SEO selection/start flags (independent of sitemap restore). */
export function consumeOverviewAutoSeoRestartIntent(): OverviewAutoSeoRestartIntent | null {
  try {
    const raw = sessionStorage.getItem(AUTO_SEO_RESTART_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(AUTO_SEO_RESTART_KEY);
    return parseAutoSeoRestart(JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
}

/** Read restore intent without clearing it (site-change race with openTask). */
export function peekOverviewTaskRestoreIntent(): OverviewTaskRestoreIntent | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    return parseIntent(raw);
  } catch {
    return null;
  }
}

export function consumeOverviewTaskRestoreIntent(): OverviewTaskRestoreIntent | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    sessionStorage.removeItem(KEY);
    return parseIntent(raw);
  } catch {
    return null;
  }
}

/**
 * Studio task deep link: source bucket + connected client NAME (not site id).
 * Example: `/generator/opt?source=posts&client=In%20the%20Shade`
 */
export function buildAutoSeoTaskHref(
  sitemapSource: OverviewSitemapSource,
  clientName?: string,
): string {
  const params = new URLSearchParams();
  params.set("source", sitemapSource);
  const name = clientName?.trim();
  if (name) params.set(OVERVIEW_TASK_CLIENT_QUERY, name);
  return `/generator/opt?${params.toString()}`;
}

export function parseOverviewSourceFromPath(
  pathname: string,
  search: string,
): OverviewSitemapSource | null {
  try {
    const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
    const fromQuery = params.get("source")?.trim();
    if (fromQuery === "posts" || fromQuery === "pages" || fromQuery === "sap") return fromQuery;
  } catch {
    /* ignore */
  }
  void pathname;
  return null;
}

export function parseOverviewClientNameFromSearch(search: string): string | null {
  try {
    const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
    const client = params.get(OVERVIEW_TASK_CLIENT_QUERY)?.trim();
    return client || null;
  } catch {
    return null;
  }
}

function normalizeClientLabel(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

/** Match Integrations site by display name (never by numeric id string in the URL). */
export function resolveSiteIdByClientName(
  sites: WordPressSite[],
  clientName: string,
): string | null {
  const needle = normalizeClientLabel(clientName);
  if (!needle) return null;
  for (const site of sites) {
    const labels = [
      wordpressSiteMenuDisplayName(site),
      wordpressSiteCanonicalName(site),
      site.name?.trim() ?? "",
      site.napInfo?.name?.trim() ?? "",
    ];
    if (labels.some((label) => label && normalizeClientLabel(label) === needle)) {
      return site.id;
    }
  }
  return null;
}
