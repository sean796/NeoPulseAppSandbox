import { backendApiUrl } from "@/lib/wordpress-api/connection";
import { neoPulseApiHeaders } from "@/lib/neo-pulse-api-headers";
import { clientReportSitePathSegmentFromDisplayName } from "@/lib/white-label-report/white-label-slug";
import type {
  WhiteLabelAccountsOverview,
  WhiteLabelApiError,
  WhiteLabelBulkShareSheetResult,
  WhiteLabelClientReport,
  WhiteLabelIssueLinkResult,
} from "@/lib/white-label-report/white-label-report-types";

/** Query key for the signed white-label share token (avoid single-letter `k`). */
export const WHITE_LABEL_TOKEN_PARAM = "wlk";

/** When `1`, hide the agency hub back link (copied client-facing share URLs only). */
export const WHITE_LABEL_CLIENT_SHARE_PARAM = "clientShare";

export function readWhiteLabelCustomHost(): string {
  const raw =
    typeof import.meta.env !== "undefined" && typeof import.meta.env.VITE_WHITE_LABEL_CUSTOM_HOST === "string"
      ? import.meta.env.VITE_WHITE_LABEL_CUSTOM_HOST.trim().toLowerCase()
      : "";
  return raw.replace(/^https?:\/\//, "").replace(/\/+$/, "");
}

export function isWhiteLabelCustomHost(hostname?: string): boolean {
  const configured = readWhiteLabelCustomHost();
  if (!configured) return false;
  const host = (hostname ?? (typeof window !== "undefined" ? window.location.hostname : "")).toLowerCase();
  return host !== "" && host === configured;
}

export function readWhiteLabelPublicOrigin(): string {
  const raw =
    typeof import.meta.env !== "undefined" && typeof import.meta.env.VITE_WHITE_LABEL_PUBLIC_ORIGIN === "string"
      ? import.meta.env.VITE_WHITE_LABEL_PUBLIC_ORIGIN.trim()
      : "";
  if (raw) return raw.replace(/\/+$/, "");
  if (typeof window !== "undefined" && window.location?.origin) return window.location.origin;
  return "https://neo-pulse-static.onrender.com";
}

export function buildWhiteLabelClientPath(clientSlug: string): string {
  const slug = clientSlug.trim().toLowerCase() || "client";
  if (isWhiteLabelCustomHost()) {
    return `/${encodeURIComponent(slug)}`;
  }
  return `/client/${encodeURIComponent(slug)}`;
}

export function buildWhiteLabelAccountsPath(): string {
  if (isWhiteLabelCustomHost()) return "/";
  return "/white-label";
}

export function buildWhiteLabelClientShareUrl(args: {
  siteDisplayName: string;
  token: string;
  startDate?: string;
  endDate?: string;
  adsUrl?: string | null;
  origin?: string;
}): string {
  const slug = clientReportSitePathSegmentFromDisplayName(args.siteDisplayName);
  const origin = (args.origin ?? readWhiteLabelPublicOrigin()).replace(/\/+$/, "");
  const path = isWhiteLabelCustomHost(new URL(origin).hostname)
    ? `/${encodeURIComponent(slug)}`
    : `/client/${encodeURIComponent(slug)}`;
  const params = new URLSearchParams();
  params.set(WHITE_LABEL_TOKEN_PARAM, args.token);
  params.set(WHITE_LABEL_CLIENT_SHARE_PARAM, "1");
  if (args.startDate) params.set("startDate", args.startDate);
  if (args.endDate) params.set("endDate", args.endDate);
  if (args.adsUrl?.trim()) params.set("adsUrl", args.adsUrl.trim());
  return `${origin}${path}?${params.toString()}`;
}

export function buildWhiteLabelAccountsShareUrl(args: {
  agencyToken: string;
  startDate?: string;
  endDate?: string;
  origin?: string;
}): string {
  const origin = (args.origin ?? readWhiteLabelPublicOrigin()).replace(/\/+$/, "");
  const path = isWhiteLabelCustomHost(new URL(origin).hostname)
    ? "/"
    : "/white-label";
  const params = new URLSearchParams();
  params.set(WHITE_LABEL_TOKEN_PARAM, args.agencyToken);
  if (args.startDate) params.set("startDate", args.startDate);
  if (args.endDate) params.set("endDate", args.endDate);
  return `${origin}${path}?${params.toString()}`;
}

export function readWhiteLabelTokenFromSearch(search: string): string {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  return (
    params.get(WHITE_LABEL_TOKEN_PARAM)?.trim() ||
    params.get("k")?.trim() ||
    params.get("token")?.trim() ||
    ""
  );
}

async function parseJson<T>(response: Response): Promise<T | WhiteLabelApiError> {
  const data = (await response.json().catch(() => ({}))) as T | WhiteLabelApiError;
  if (!response.ok) {
    const err = data as WhiteLabelApiError;
    return {
      ok: false,
      error:
        typeof err.error === "string" && err.error.trim()
          ? err.error.trim()
          : `White Label HTTP ${response.status}`,
    };
  }
  return data;
}

export async function issueWhiteLabelShareLink(args: {
  siteId: string;
  startDate?: string;
  endDate?: string;
}): Promise<WhiteLabelIssueLinkResult | WhiteLabelApiError> {
  const response = await fetch(backendApiUrl("/organic-dashboard/white-label/issue-link"), {
    method: "POST",
    credentials: "include",
    headers: neoPulseApiHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({
      siteId: args.siteId,
      startDate: args.startDate,
      endDate: args.endDate,
    }),
  });
  const parsed = await parseJson<WhiteLabelIssueLinkResult>(response);
  if (!isWhiteLabelOk(parsed)) return parsed;

  // Always compose the public URL in the browser so local Vite keeps host + token intact.
  const origin = readWhiteLabelPublicOrigin();
  const shareUrl = buildWhiteLabelClientShareUrl({
    siteDisplayName: parsed.siteName || parsed.clientSlug,
    token: parsed.token,
    startDate: args.startDate,
    endDate: args.endDate,
    adsUrl: parsed.adsUrl,
    origin,
  });
  const accountsUrl = buildWhiteLabelAccountsShareUrl({
    agencyToken: parsed.agencyToken,
    startDate: args.startDate,
    endDate: args.endDate,
    origin,
  });

  return {
    ...parsed,
    shareUrl,
    accountsUrl,
  };
}

export async function issueWhiteLabelBulkShareSheet(args: {
  siteIds: string[];
  startDate?: string;
  endDate?: string;
}): Promise<WhiteLabelBulkShareSheetResult | WhiteLabelApiError> {
  const siteIds = args.siteIds.map((id) => id.trim()).filter(Boolean);
  if (siteIds.length === 0) {
    return { ok: false, error: "siteIds is required." };
  }
  const response = await fetch(backendApiUrl("/organic-dashboard/white-label/bulk-share-sheet"), {
    method: "POST",
    credentials: "include",
    headers: neoPulseApiHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({
      siteIds,
      startDate: args.startDate,
      endDate: args.endDate,
    }),
  });
  return parseJson<WhiteLabelBulkShareSheetResult>(response);
}

const CACHE_TTL_MS = 5 * 60 * 1000;
/** Bump when report payload shape/fields change so stale session rows cannot hide new scores. */
const SESSION_PREFIX = "wl-report-cache:v10:";

type CacheEntry<T> = { data: T; expiresAt: number };

const clientReportCache = new Map<string, CacheEntry<WhiteLabelClientReport>>();
const clientReportInflight = new Map<
  string,
  Promise<WhiteLabelClientReport | WhiteLabelApiError>
>();
const accountsOverviewCache = new Map<string, CacheEntry<WhiteLabelAccountsOverview>>();
const accountsOverviewInflight = new Map<
  string,
  Promise<WhiteLabelAccountsOverview | WhiteLabelApiError>
>();

function clientCacheKey(args: {
  token?: string;
  clientSlug: string;
  siteId?: string;
  startDate?: string;
  endDate?: string;
  tab?: string | null;
}): string {
  return [
    args.token?.trim() || "session",
    args.clientSlug.trim().toLowerCase(),
    args.siteId ?? "",
    args.startDate ?? "",
    args.endDate ?? "",
    (args.tab ?? "").trim().toLowerCase(),
  ].join("|");
}

function accountsCacheKey(args: {
  token?: string;
  startDate?: string;
  endDate?: string;
}): string {
  return [args.token?.trim() || "session", args.startDate ?? "", args.endDate ?? ""].join("|");
}

function readSessionCache<T>(key: string): CacheEntry<T> | null {
  if (typeof sessionStorage === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(SESSION_PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEntry<T>;
    if (!parsed?.data || typeof parsed.expiresAt !== "number") return null;
    if (Date.now() > parsed.expiresAt) {
      sessionStorage.removeItem(SESSION_PREFIX + key);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function writeSessionCache<T>(key: string, entry: CacheEntry<T>): void {
  if (typeof sessionStorage === "undefined") return;
  try {
    sessionStorage.setItem(SESSION_PREFIX + key, JSON.stringify(entry));
  } catch {
    // quota / private mode: memory cache still works
  }
}

function writeClientReportEntry(key: string, data: WhiteLabelClientReport): void {
  const entry = { data, expiresAt: Date.now() + CACHE_TTL_MS };
  clientReportCache.set(key, entry);
  writeSessionCache(key, entry);
}

/** Persist a client report. `tab=all` also seeds per-tab keys so tab switches stay warm. */
function rememberClientReport(
  args: {
    token?: string;
    clientSlug: string;
    siteId?: string;
    startDate?: string;
    endDate?: string;
    tab?: string | null;
  },
  data: WhiteLabelClientReport,
): void {
  const tab = (args.tab ?? "").trim().toLowerCase();
  writeClientReportEntry(clientCacheKey(args), data);
  if (tab === "all" || tab === "") {
    for (const sibling of ["ai", "seo", "local-grid", "ranked", "ppc", "spend", "all"] as const) {
      writeClientReportEntry(clientCacheKey({ ...args, tab: sibling }), data);
    }
  }
}

function rememberAccountsOverview(key: string, data: WhiteLabelAccountsOverview): void {
  const entry = { data, expiresAt: Date.now() + CACHE_TTL_MS };
  accountsOverviewCache.set(key, entry);
  writeSessionCache(key, entry);
}

export function getCachedWhiteLabelClientReport(args: {
  token?: string;
  clientSlug: string;
  siteId?: string;
  startDate?: string;
  endDate?: string;
  tab?: string | null;
}): WhiteLabelClientReport | null {
  // Tasks tab always refetches: task rows and their repo stats change outside this browser session.
  const cacheTab = (args.tab ?? "").trim().toLowerCase();
  if (cacheTab === "tasks" || cacheTab === "archive") return null;
  const key = clientCacheKey(args);
  const entry = clientReportCache.get(key);
  if (entry) {
    if (Date.now() > entry.expiresAt) {
      clientReportCache.delete(key);
    } else {
      return entry.data;
    }
  }
  const session = readSessionCache<WhiteLabelClientReport>(key);
  if (!session) return null;
  clientReportCache.set(key, session);
  return session.data;
}

export function getCachedWhiteLabelAccountsOverview(args: {
  token?: string;
  startDate?: string;
  endDate?: string;
}): WhiteLabelAccountsOverview | null {
  const key = accountsCacheKey(args);
  const entry = accountsOverviewCache.get(key);
  if (entry) {
    if (Date.now() > entry.expiresAt) {
      accountsOverviewCache.delete(key);
    } else {
      return entry.data;
    }
  }
  const session = readSessionCache<WhiteLabelAccountsOverview>(key);
  if (!session) return null;
  accountsOverviewCache.set(key, session);
  return session.data;
}

export async function fetchWhiteLabelClientReport(args: {
  token?: string;
  clientSlug: string;
  siteId?: string;
  startDate?: string;
  endDate?: string;
  tab?: string | null;
}): Promise<WhiteLabelClientReport | WhiteLabelApiError> {
  const params = new URLSearchParams();
  const token = args.token?.trim() || "";
  if (token) params.set(WHITE_LABEL_TOKEN_PARAM, token);
  params.set("clientSlug", args.clientSlug);
  if (args.siteId) params.set("siteId", args.siteId);
  if (args.startDate) params.set("startDate", args.startDate);
  if (args.endDate) params.set("endDate", args.endDate);
  if (args.tab?.trim()) params.set("tab", args.tab.trim().toLowerCase());
  const headers: Record<string, string> = { Accept: "application/json" };
  if (token) headers["X-White-Label-Token"] = token;
  const response = await fetch(
    backendApiUrl(`/organic-dashboard/white-label/client?${params.toString()}`),
    {
      method: "GET",
      credentials: token ? "omit" : "include",
      cache: "no-store",
      headers: token ? headers : neoPulseApiHeaders(headers),
    },
  );
  const parsed = await parseJson<WhiteLabelClientReport>(response);
  if (isWhiteLabelOk(parsed)) {
    rememberClientReport(args, parsed);
  }
  return parsed;
}

export function loadWhiteLabelClientReport(args: {
  token?: string;
  clientSlug: string;
  siteId?: string;
  startDate?: string;
  endDate?: string;
  tab?: string | null;
}): Promise<WhiteLabelClientReport | WhiteLabelApiError> {
  const cached = getCachedWhiteLabelClientReport(args);
  if (cached) return Promise.resolve(cached);
  const key = clientCacheKey(args);
  const existing = clientReportInflight.get(key);
  if (existing) return existing;
  const req = fetchWhiteLabelClientReport(args).finally(() => {
    clientReportInflight.delete(key);
  });
  clientReportInflight.set(key, req);
  return req;
}

export function preloadWhiteLabelClientReport(args: {
  token?: string;
  clientSlug: string;
  siteId?: string;
  startDate?: string;
  endDate?: string;
  tab?: string | null;
}): void {
  if (!args.clientSlug) return;
  if (!args.token?.trim() && !args.siteId) return;
  void loadWhiteLabelClientReport(args).catch(() => {});
}

export async function fetchWhiteLabelAccountsOverview(args: {
  token?: string;
  startDate?: string;
  endDate?: string;
}): Promise<WhiteLabelAccountsOverview | WhiteLabelApiError> {
  const params = new URLSearchParams();
  const token = args.token?.trim() || "";
  if (token) params.set(WHITE_LABEL_TOKEN_PARAM, token);
  if (args.startDate) params.set("startDate", args.startDate);
  if (args.endDate) params.set("endDate", args.endDate);
  const headers: Record<string, string> = { Accept: "application/json" };
  if (token) headers["X-White-Label-Token"] = token;
  const response = await fetch(
    backendApiUrl(`/organic-dashboard/white-label/accounts?${params.toString()}`),
    {
      method: "GET",
      credentials: token ? "omit" : "include",
      cache: "no-store",
      headers: token ? headers : neoPulseApiHeaders(headers),
    },
  );
  const parsed = await parseJson<WhiteLabelAccountsOverview>(response);
  if (isWhiteLabelOk(parsed)) {
    rememberAccountsOverview(accountsCacheKey(args), parsed);
  }
  return parsed;
}

export function loadWhiteLabelAccountsOverview(args: {
  token?: string;
  startDate?: string;
  endDate?: string;
}): Promise<WhiteLabelAccountsOverview | WhiteLabelApiError> {
  const cached = getCachedWhiteLabelAccountsOverview(args);
  if (cached) return Promise.resolve(cached);
  const key = accountsCacheKey(args);
  const existing = accountsOverviewInflight.get(key);
  if (existing) return existing;
  const req = fetchWhiteLabelAccountsOverview(args).finally(() => {
    accountsOverviewInflight.delete(key);
  });
  accountsOverviewInflight.set(key, req);
  return req;
}

export function preloadWhiteLabelAccountsOverview(args: {
  token?: string;
  startDate?: string;
  endDate?: string;
}): void {
  void loadWhiteLabelAccountsOverview(args).catch(() => {});
}

export function isWhiteLabelOk<T extends { ok: true }>(
  value: T | WhiteLabelApiError,
): value is T {
  return Boolean(value && (value as { ok?: boolean }).ok === true);
}
