/**
 * White Label weekly summary metrics (organic only, Google Ads excluded) for the Weekly Summary email.
 * One server call returns every client; metrics and tones here are deterministic from those totals.
 */

import { backendApiUrl } from "@/lib/wordpress-api/connection";
import { neoPulseApiHeaders } from "@/lib/neo-pulse-api-headers";
import type {
  TaskSummaryClientCard,
  TaskSummaryClientMetrics,
  TaskSummaryHighlightTone,
  TaskSummarySeasonLabel,
} from "@/lib/task-summary-email/task-summary-email-types";
import {
  resolveClientSeasonLabel,
  seasonalityProfileForSite,
} from "@/lib/task-summary-email/task-summary-email-seasonality";

export const WEEKLY_WINDOW_LABEL = "7 days";
export const MONTHLY_WINDOW_LABEL = "last full month";
/** Absolute monthly GA4 session change at or under this band (+/-15%) is Neutral (middle ground). */
export const SESSION_TONE_MARGIN = 0.15;

export type SummaryGsc = { clicks: number; impressions: number; avgPosition: number };
export type SummaryGa4 = { sessions: number; keyEvents: number };
export type SummaryGbp = { impressions: number; calls: number; websiteClicks: number; directions: number };
export type SummaryAi = {
  visibilityPct: number;
  visibilityDelta: number | null;
  shareOfVoicePct: number | null;
  sentimentScore?: number | null;
};
export type SummaryLeads = { total: number; organic: number; gbp: number };

/** Null means the channel has no data for the current window (not a zero). */
export type SummaryPair<T> = { current: T; prior: T | null } | null;

export type SummaryWindow = {
  startDate: string;
  endDate: string;
  priorStartDate: string;
  priorEndDate: string;
  comparison?: "yoy" | "mom";
  gsc: SummaryPair<SummaryGsc>;
  ga4: SummaryPair<SummaryGa4>;
  gbp: SummaryPair<SummaryGbp>;
  ai: SummaryAi | null;
  leads: SummaryPair<SummaryLeads>;
};

export type SummaryEditorialItem = {
  id: number;
  title: string;
  url: string;
  date: string;
  status: string;
};

export type SummaryMonthlyEditorial = {
  month: string;
  posts: SummaryEditorialItem[];
  sap: SummaryEditorialItem[];
};

/** One lag-aligned horizon (d7 / d14 / d28) inside trendWindows. */
export type SummaryTrendHorizon = {
  ga4: SummaryPair<SummaryGa4>;
  gsc: SummaryPair<SummaryGsc>;
  gbp: SummaryPair<SummaryGbp>;
  ai: SummaryAi | null;
  leads: SummaryPair<SummaryLeads>;
  asOf?: string | null;
};

export type SummaryWeeklyBuckets = {
  ga4: Array<Pick<SummaryGa4, "sessions" | "keyEvents">> | null;
  gsc: Array<Pick<SummaryGsc, "clicks" | "impressions">> | null;
  gbp: Array<Pick<SummaryGbp, "impressions" | "calls" | "websiteClicks" | "directions">> | null;
};

/** Multi-horizon board built server-side from daily series (optional for older caches). */
export type SummaryTrendWindows = {
  d7: SummaryTrendHorizon;
  d14: SummaryTrendHorizon;
  d28: SummaryTrendHorizon;
  weeklyBuckets: SummaryWeeklyBuckets;
  sourceAsOf?: {
    ga4: string | null;
    gsc: string | null;
    gbp: string | null;
  };
};

export type SummaryClient = {
  site: { id: string; name: string; siteUrl?: string; slug?: string; addedDate?: string | null };
  addedDate?: string | null;
  warmingPhase?: boolean;
  weekly: SummaryWindow;
  monthly: SummaryWindow;
  /** Lag-aligned 7/14/28-day windows plus four weekly buckets. Absent on older snapshots. */
  trendWindows?: SummaryTrendWindows | null;
  nextMonthEditorial?: SummaryMonthlyEditorial | null;
};

export type WeeklySummaryMetrics = {
  ok: true;
  endDate: string;
  clients: SummaryClient[];
  fetchedAt: string;
};

/** Hub cold build across all clients can take >45s; allow up to 2 minutes before timing out. */
const WEEKLY_SUMMARY_METRICS_TIMEOUT_MS = 120_000;

function mergeAbortSignals(user?: AbortSignal, timeoutMs = WEEKLY_SUMMARY_METRICS_TIMEOUT_MS): AbortSignal {
  const timeout = AbortSignal.timeout(timeoutMs);
  if (!user) return timeout;
  if (typeof AbortSignal.any === "function") return AbortSignal.any([user, timeout]);
  return timeout;
}

export async function fetchWeeklySummaryMetrics(signal?: AbortSignal): Promise<WeeklySummaryMetrics> {
  let response: Response;
  try {
    response = await fetch(backendApiUrl("/organic-dashboard/white-label/weekly-summary"), {
      method: "GET",
      credentials: "include",
      cache: "no-store",
      headers: neoPulseApiHeaders({ Accept: "application/json" }),
      signal: mergeAbortSignals(signal),
    });
  } catch (err) {
    if (
      err instanceof Error &&
      (err.name === "AbortError" || err.name === "TimeoutError" || err.name === "DOMException")
    ) {
      throw new Error("Client metrics timed out. Try Generate again.");
    }
    throw err;
  }
  const data = (await response.json().catch(() => null)) as
    | (Partial<WeeklySummaryMetrics> & { error?: string })
    | null;
  if (!response.ok || !data?.ok || !Array.isArray(data.clients)) {
    throw new Error(data?.error || `Client metrics failed to load (HTTP ${response.status}).`);
  }
  return data as WeeklySummaryMetrics;
}

/** Signed percent change, or null when there is no prior value to compare against. */
export function percentChange(current: number, prior: number | null | undefined): string | null {
  if (prior === null || prior === undefined || prior <= 0) return null;
  const pct = Math.round(((current - prior) / prior) * 100);
  return `${pct > 0 ? "+" : ""}${pct}%`;
}

function gbpActions(row: SummaryGbp): number {
  return row.calls + row.websiteClicks + row.directions;
}

function shortMonthLabel(ymd: string, includeYear = false): string | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return undefined;
  const parsed = new Date(`${ymd}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return undefined;
  const month = parsed.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" });
  return includeYear ? `${month} '${ymd.slice(2, 4)}` : month;
}

function shortDayLabel(ymd: string): string | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return undefined;
  const parsed = new Date(`${ymd}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return undefined;
  return parsed.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

function formatWholeCount(value: number): string {
  return value.toLocaleString("en-US");
}

/** One highlight sentence for last 7 days of search clicks vs the prior 7 days. */
export function recentWeekClicksHighlight(
  current: number | null | undefined,
  prior: number | null | undefined,
): string | null {
  if (current == null) return null;
  if (prior == null || prior <= 0) {
    return `Last 7 days: ${formatWholeCount(current)} search clicks, with no prior week to compare.`;
  }
  const pct = Math.round(((current - prior) / prior) * 100);
  if (pct === 0) return `Last 7 days, search clicks held at ${formatWholeCount(current)}.`;
  const verb = pct > 0 ? "rose" : "fell";
  const signed = `${pct > 0 ? "+" : ""}${pct}%`;
  return `Last 7 days, search clicks ${verb} from ${formatWholeCount(prior)} to ${formatWholeCount(current)} (${signed}).`;
}

/** Numeric snapshot for each client's graphical tiles (last full month GA4 organic sessions YoY/MoM + AI). */
export function buildClientMetrics(
  weekly: SummaryWindow,
  monthly: SummaryWindow,
  onboarding?: {
    addedDate?: string | null;
    warmingPhase?: boolean;
    seasonLabel?: TaskSummarySeasonLabel | null;
  },
): TaskSummaryClientMetrics {
  const sessionsMonthly = monthly.ga4 ? monthly.ga4.current.sessions : null;
  const sessionsMonthlyPrior = monthly.ga4?.prior ? monthly.ga4.prior.sessions : null;
  const sessionsMonthlyPct =
    sessionsMonthly !== null && sessionsMonthlyPrior !== null && sessionsMonthlyPrior > 0
      ? Math.round(((sessionsMonthly - sessionsMonthlyPrior) / sessionsMonthlyPrior) * 100)
      : null;
  const sessions7d = weekly.ga4 ? weekly.ga4.current.sessions : null;
  const sessions7dPrior = weekly.ga4?.prior ? weekly.ga4.prior.sessions : null;
  const sessions7dPct =
    sessions7d !== null && sessions7dPrior !== null && sessions7dPrior > 0
      ? Math.round(((sessions7d - sessions7dPrior) / sessions7dPrior) * 100)
      : null;
  const clicks7d = weekly.gsc ? weekly.gsc.current.clicks : null;
  const clicks7dPrior = weekly.gsc?.prior ? weekly.gsc.prior.clicks : null;
  const clicks7dPct =
    clicks7d !== null && clicks7dPrior !== null && clicks7dPrior > 0
      ? Math.round(((clicks7d - clicks7dPrior) / clicks7dPrior) * 100)
      : null;
  const ai = monthly.ai ?? weekly.ai;
  const spansDifferentYears =
    monthly.startDate.slice(0, 4) !== monthly.priorStartDate.slice(0, 4);
  return {
    sessionsMonthly,
    sessionsMonthlyPrior,
    sessionsMonthlyPct,
    sessions7d,
    sessions7dPrior,
    sessions7dPct,
    clicks7d,
    clicks7dPrior,
    clicks7dPct,
    weekLabel: shortDayLabel(weekly.startDate),
    priorWeekLabel: shortDayLabel(weekly.priorStartDate),
    monthLabel: shortMonthLabel(monthly.startDate, spansDifferentYears),
    priorMonthLabel: shortMonthLabel(monthly.priorStartDate, spansDifferentYears),
    comparison: monthly.comparison,
    addedDate: onboarding?.addedDate ?? null,
    warmingPhase: Boolean(onboarding?.warmingPhase),
    seasonLabel: onboarding?.seasonLabel ?? null,
    aiVisibilityPct: ai ? ai.visibilityPct : null,
    aiVisibilityDelta: ai ? ai.visibilityDelta : null,
    aiSentimentScore:
      ai && typeof ai.sentimentScore === "number" && Number.isFinite(ai.sentimentScore)
        ? ai.sentimentScore
        : null,
  };
}

/**
 * Tone from onboarding status + monthly GA4 organic sessions.
 * Clients added within the last 3 months are always in Warming phase.
 * Otherwise: within +/-15% (or missing prior/GA4) is Neutral, > +15% is Improving, < -15% is Declining.
 */
export function toneFromMonthlyGa4(
  monthly: SummaryWindow,
  warmingPhase = false,
): TaskSummaryHighlightTone {
  if (warmingPhase) return "warming";
  const pair = monthly.ga4;
  if (!pair?.prior || pair.prior.sessions <= 0) return "neutral";
  const pct = (pair.current.sessions - pair.prior.sessions) / pair.prior.sessions;
  if (Math.abs(pct) <= SESSION_TONE_MARGIN) return "neutral";
  return pct > 0 ? "improving" : "declining";
}

/** Cards before the summary agent adds subtitle and callout. Tone is deterministic. */
export function baselineClientCards(metrics: WeeklySummaryMetrics): TaskSummaryClientCard[] {
  return metrics.clients.map((client) => {
    const addedDate = client.addedDate ?? client.site.addedDate ?? null;
    const warmingPhase = Boolean(client.warmingPhase);
    const seasonLabel = resolveClientSeasonLabel(
      client.site.siteUrl,
      client.site.name,
      client.monthly.startDate,
    );
    return {
      id: `client-${client.site.id}`,
      siteId: client.site.id,
      siteUrl: client.site.siteUrl,
      name: client.site.name,
      tone: toneFromMonthlyGa4(client.monthly, warmingPhase),
      subtitle: "",
      metrics: buildClientMetrics(client.weekly, client.monthly, {
        addedDate,
        warmingPhase,
        seasonLabel,
      }),
      doneTasks: [],
      openTasks: [],
      callout: "",
      enabled: true,
    };
  });
}

type Totals = Record<"clicks" | "sessions" | "gbpActions" | "leads", { current: number; prior: number }>;

/** Sum channels where both windows have data, so a missing prior never inflates growth. */
function portfolioTotals(clients: SummaryClient[], key: "weekly" | "monthly"): Totals {
  const totals: Totals = {
    clicks: { current: 0, prior: 0 },
    sessions: { current: 0, prior: 0 },
    gbpActions: { current: 0, prior: 0 },
    leads: { current: 0, prior: 0 },
  };
  for (const client of clients) {
    const w = client[key];
    if (w.gsc?.prior) {
      totals.clicks.current += w.gsc.current.clicks;
      totals.clicks.prior += w.gsc.prior.clicks;
    }
    if (w.ga4?.prior) {
      totals.sessions.current += w.ga4.current.sessions;
      totals.sessions.prior += w.ga4.prior.sessions;
    }
    if (w.gbp?.prior) {
      totals.gbpActions.current += gbpActions(w.gbp.current);
      totals.gbpActions.prior += gbpActions(w.gbp.prior);
    }
    if (w.leads?.prior) {
      totals.leads.current += w.leads.current.total;
      totals.leads.prior += w.leads.prior.total;
    }
  }
  return totals;
}

function windowForPrompt(w: SummaryWindow) {
  return {
    period: `${w.startDate} to ${w.endDate} vs ${w.priorStartDate} to ${w.priorEndDate}`,
    comparison: w.comparison ?? null,
    dataStatus: {
      gsc: Boolean(w.gsc),
      ga4: Boolean(w.ga4),
      gbp: Boolean(w.gbp),
      aiVisibility: Boolean(w.ai),
      leads: Boolean(w.leads),
    },
    gsc: w.gsc,
    ga4: w.ga4,
    gbp: w.gbp,
    aiVisibility: w.ai,
    leads: w.leads,
  };
}

/** Grounded packet for the summary agent: portfolio totals plus every client's two windows. */
export function metricsPacketForPrompt(metrics: WeeklySummaryMetrics): string {
  return JSON.stringify({
    endDate: metrics.endDate,
    windows: { weekly: WEEKLY_WINDOW_LABEL, monthly: MONTHLY_WINDOW_LABEL },
    portfolio: {
      weekly: portfolioTotals(metrics.clients, "weekly"),
      monthly: portfolioTotals(metrics.clients, "monthly"),
    },
    clients: metrics.clients.map((client) => {
      const profile = seasonalityProfileForSite(client.site.siteUrl, client.site.name);
      const seasonLabel = resolveClientSeasonLabel(
        client.site.siteUrl,
        client.site.name,
        client.monthly.startDate,
      );
      return {
        siteId: client.site.id,
        name: client.site.name,
        addedDate: client.addedDate ?? client.site.addedDate ?? null,
        warmingPhase: Boolean(client.warmingPhase),
        seasonLabel,
        vertical: profile?.vertical ?? null,
        region: profile?.region ?? null,
        weekly: windowForPrompt(client.weekly),
        monthly: windowForPrompt(client.monthly),
      };
    }),
  });
}
