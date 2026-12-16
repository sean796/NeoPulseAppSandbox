/**
 * Multi-horizon recent trend for portfolio clients.
 * Direction is deterministic from d7/d14/4-week slope/d28/month family scores;
 * OpenRouter writes the news-bulletin ticker only. Cached by packet fingerprint
 * so dashboard, property cards, and the hub share one verdict.
 */

import { z } from "zod";
import { createPulseAgent } from "@/lib/agent-pipeline";
import { parseJsonStrict } from "@/lib/model-json";
import { readScopedStorage, writeScopedStorage } from "@/lib/reporting/user-cache-scope";
import {
  baselineClientCards,
  type SummaryPair,
  type SummaryTrendHorizon,
  type SummaryWindow,
  type WeeklySummaryMetrics,
} from "@/lib/task-summary-email/task-summary-email-metrics";
import { GA4_GSC_CHANNEL_SOURCE_PROMPT } from "@/lib/reporting/reporting-overview-brief";
import {
  scoreClientTrend,
  type RecentTrendDirection as ScorerDirection,
} from "@/lib/reporting/reporting-trend-scorer";

export const REPORTING_RECENT_TREND_CACHE_KEY = "neo-pulse-reporting-recent-trend:v4";
export const RECENT_TREND_UNAVAILABLE = "Recent trend unavailable";

export const RecentTrendDirectionSchema = z.enum(["up", "down", "flat"]);
export type RecentTrendDirection = z.infer<typeof RecentTrendDirectionSchema>;

export const ReportingRecentTrendSiteSchema = z
  .object({
    siteId: z.string().min(1),
    recentTrend: RecentTrendDirectionSchema,
    improving: z.boolean(),
    ticker: z.string().min(1).max(180),
  })
  .refine((row) => row.improving === (row.recentTrend === "up"), {
    message: "improving must be true only when recentTrend is up",
  });

export type ReportingRecentTrendSite = z.infer<typeof ReportingRecentTrendSiteSchema>;

export const ReportingRecentTrendSchema = z.object({
  sites: z.array(ReportingRecentTrendSiteSchema),
});

export type ReportingRecentTrend = z.infer<typeof ReportingRecentTrendSchema>;

export type ReportingRecentTrendResult = {
  trend: ReportingRecentTrend;
  fingerprint: string;
  generatedAt: string;
  fromCache: boolean;
};

type CachedReportingRecentTrend = {
  version: 1;
  fingerprint: string;
  generatedAt: string;
  trend: ReportingRecentTrend;
};

const ReportingRecentTrendTickerSchema = z.object({
  sites: z.array(
    z.object({
      siteId: z.string().min(1),
      ticker: z.string().min(1).max(180),
    }),
  ),
});

type ReportingRecentTrendTicker = z.infer<typeof ReportingRecentTrendTickerSchema>;

const REPORTING_RECENT_TREND_TICKER_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["sites"],
  properties: {
    sites: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["siteId", "ticker"],
        properties: {
          siteId: { type: "string", minLength: 1 },
          ticker: { type: "string", minLength: 1, maxLength: 180 },
        },
      },
    },
  },
} as const;

function pctChange(current: number, prior: number | null | undefined): number | null {
  if (prior == null || prior <= 0) return null;
  return Math.round(((current - prior) / prior) * 100);
}

export function lockedRecentTrendForSite(direction: RecentTrendDirection): {
  recentTrend: RecentTrendDirection;
  improving: boolean;
} {
  return { recentTrend: direction, improving: direction === "up" };
}

function pairCounts<T extends Record<string, number>>(
  pair: SummaryPair<T>,
  keys: (keyof T)[],
): Record<string, number | null> | null {
  if (!pair) return null;
  const out: Record<string, number | null> = {};
  for (const key of keys) {
    const name = String(key);
    const current = pair.current[key];
    const prior = pair.prior ? pair.prior[key] : null;
    out[name] = current;
    out[`prior${name.charAt(0).toUpperCase()}${name.slice(1)}`] = prior;
    out[`${name}Pct`] = pctChange(current, prior);
  }
  return out;
}

function windowSignals(window: SummaryWindow): Record<string, unknown> {
  return {
    startDate: window.startDate,
    endDate: window.endDate,
    priorStartDate: window.priorStartDate,
    priorEndDate: window.priorEndDate,
    ga4: pairCounts(window.ga4, ["sessions", "keyEvents"]),
    gsc: window.gsc
      ? {
          clicks: window.gsc.current.clicks,
          priorClicks: window.gsc.prior?.clicks ?? null,
          clicksPct: pctChange(window.gsc.current.clicks, window.gsc.prior?.clicks),
          impressions: window.gsc.current.impressions,
          priorImpressions: window.gsc.prior?.impressions ?? null,
          impressionsPct: pctChange(window.gsc.current.impressions, window.gsc.prior?.impressions),
          avgPosition: Number(window.gsc.current.avgPosition.toFixed(1)),
          priorAvgPosition: window.gsc.prior
            ? Number(window.gsc.prior.avgPosition.toFixed(1))
            : null,
        }
      : null,
    gbp: pairCounts(window.gbp, ["impressions", "calls", "websiteClicks", "directions"]),
    ai: window.ai
      ? {
          visibilityPct: window.ai.visibilityPct,
          visibilityDelta: window.ai.visibilityDelta,
          shareOfVoicePct: window.ai.shareOfVoicePct,
          sentimentScore: window.ai.sentimentScore ?? null,
        }
      : null,
    leads: pairCounts(window.leads, ["total", "organic", "gbp"]),
  };
}

function horizonSignals(horizon: SummaryTrendHorizon | null | undefined): Record<string, unknown> | null {
  if (!horizon) return null;
  return {
    asOf: horizon.asOf ?? null,
    ga4: pairCounts(horizon.ga4, ["sessions", "keyEvents"]),
    gsc: horizon.gsc
      ? {
          clicks: horizon.gsc.current.clicks,
          priorClicks: horizon.gsc.prior?.clicks ?? null,
          clicksPct: pctChange(horizon.gsc.current.clicks, horizon.gsc.prior?.clicks),
          impressions: horizon.gsc.current.impressions,
          priorImpressions: horizon.gsc.prior?.impressions ?? null,
          impressionsPct: pctChange(horizon.gsc.current.impressions, horizon.gsc.prior?.impressions),
        }
      : null,
    gbp: pairCounts(horizon.gbp, ["impressions", "calls", "websiteClicks", "directions"]),
    ai: horizon.ai
      ? {
          visibilityPct: horizon.ai.visibilityPct,
          visibilityDelta: horizon.ai.visibilityDelta,
          shareOfVoicePct: horizon.ai.shareOfVoicePct,
          sentimentScore: horizon.ai.sentimentScore ?? null,
        }
      : null,
    leads: pairCounts(horizon.leads, ["total", "organic", "gbp"]),
  };
}

export function buildRecentTrendPacket(metrics: WeeklySummaryMetrics): {
  endDate: string;
  siteIds: string[];
  lockedBySiteId: Map<string, { recentTrend: RecentTrendDirection; improving: boolean }>;
  packetJson: string;
} {
  const cards = baselineClientCards(metrics);
  const clientById = new Map(metrics.clients.map((c) => [c.site.id, c]));
  const lockedBySiteId = new Map<
    string,
    { recentTrend: RecentTrendDirection; improving: boolean }
  >();
  const sites = cards.map((card) => {
    const raw = clientById.get(card.siteId);
    const scored = raw
      ? scoreClientTrend(raw)
      : { recentTrend: "flat" as ScorerDirection, improving: false, trendScore: 0, familyScores: {
          ga4: null,
          gsc: null,
          gbp: null,
          leads: null,
          ai: null,
        } };
    const locked = lockedRecentTrendForSite(scored.recentTrend as RecentTrendDirection);
    lockedBySiteId.set(card.siteId, locked);
    return {
      siteId: card.siteId,
      name: card.name,
      monthlyTone: card.tone,
      warmingPhase: card.tone === "warming",
      monthlyGa4SessionsPct: card.metrics.sessionsMonthlyPct,
      lockedRecentTrend: locked.recentTrend,
      lockedImproving: locked.improving,
      trendScore: scored.trendScore,
      familyScores: scored.familyScores,
      d7: horizonSignals(raw?.trendWindows?.d7) ?? (raw ? windowSignals(raw.weekly) : null),
      d14: horizonSignals(raw?.trendWindows?.d14),
      d28: horizonSignals(raw?.trendWindows?.d28),
      weeklyBuckets: raw?.trendWindows?.weeklyBuckets ?? null,
      sourceAsOf: raw?.trendWindows?.sourceAsOf ?? null,
      week: raw ? windowSignals(raw.weekly) : null,
      month: raw ? windowSignals(raw.monthly) : null,
    };
  });
  return {
    endDate: metrics.endDate,
    siteIds: sites.map((site) => site.siteId),
    lockedBySiteId,
    packetJson: JSON.stringify({
      endDate: metrics.endDate,
      siteCount: sites.length,
      sites,
    }),
  };
}

export function computeRecentTrendFingerprint(metrics: WeeklySummaryMetrics): string {
  const payload = buildRecentTrendPacket(metrics).packetJson;
  let hash = 0x811c9dc5;
  for (let i = 0; i < payload.length; i++) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `v4-${(hash >>> 0).toString(16).padStart(8, "0")}-${metrics.clients.length}`;
}

export function assertRecentTrendSites(trend: ReportingRecentTrend, siteIds: string[]): void {
  const expected = new Set(siteIds);
  const seen = new Set<string>();
  for (const row of trend.sites) {
    if (!expected.has(row.siteId) || seen.has(row.siteId)) {
      throw new Error("Recent trend JSON site list does not match the metrics packet.");
    }
    seen.add(row.siteId);
  }
  if (seen.size !== expected.size) {
    throw new Error("Recent trend JSON is missing a client from the metrics packet.");
  }
}

function assertTickerSites(tickers: ReportingRecentTrendTicker, siteIds: string[]): void {
  const expected = new Set(siteIds);
  const seen = new Set<string>();
  for (const row of tickers.sites) {
    if (!expected.has(row.siteId) || seen.has(row.siteId)) {
      throw new Error("Recent trend ticker site list does not match the metrics packet.");
    }
    seen.add(row.siteId);
  }
  if (seen.size !== expected.size) {
    throw new Error("Recent trend ticker JSON is missing a client from the metrics packet.");
  }
}

export function mergeLockedTrendWithTickers(
  lockedBySiteId: Map<string, { recentTrend: RecentTrendDirection; improving: boolean }>,
  tickers: ReportingRecentTrendTicker,
  siteIds: string[],
): ReportingRecentTrend {
  assertTickerSites(tickers, siteIds);
  const tickerById = new Map(tickers.sites.map((row) => [row.siteId, row.ticker]));
  const sites: ReportingRecentTrendSite[] = siteIds.map((siteId) => {
    const locked = lockedBySiteId.get(siteId);
    const ticker = tickerById.get(siteId);
    if (!locked || !ticker) {
      throw new Error("Recent trend merge is missing a locked direction or ticker.");
    }
    return {
      siteId,
      recentTrend: locked.recentTrend,
      improving: locked.improving,
      ticker,
    };
  });
  return ReportingRecentTrendSchema.parse({ sites });
}

export function recentTrendBySiteId(
  trend: ReportingRecentTrend | null,
): Map<string, ReportingRecentTrendSite> {
  const map = new Map<string, ReportingRecentTrendSite>();
  if (!trend) return map;
  for (const row of trend.sites) map.set(row.siteId, row);
  return map;
}

export function readCachedReportingRecentTrend(
  fingerprint: string,
): CachedReportingRecentTrend | null {
  try {
    const raw = readScopedStorage(REPORTING_RECENT_TREND_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedReportingRecentTrend>;
    if (parsed.version !== 1 || parsed.fingerprint !== fingerprint) return null;
    const valid = ReportingRecentTrendSchema.safeParse(parsed.trend);
    if (!valid.success) return null;
    return {
      version: 1,
      fingerprint,
      generatedAt: typeof parsed.generatedAt === "string" ? parsed.generatedAt : "",
      trend: valid.data,
    };
  } catch {
    return null;
  }
}

export function writeCachedReportingRecentTrend(next: CachedReportingRecentTrend): void {
  try {
    writeScopedStorage(REPORTING_RECENT_TREND_CACHE_KEY, JSON.stringify(next));
  } catch {
    // Storage quota or private mode: the next visit regenerates.
  }
}

const RecentTrendAgentInputSchema = z.object({
  endDate: z.string(),
  siteIds: z.array(z.string().min(1)),
  packetJson: z.string(),
});

type RecentTrendAgentInput = z.infer<typeof RecentTrendAgentInputSchema>;

const reportingRecentTrendTickerAgent = createPulseAgent<
  RecentTrendAgentInput,
  ReportingRecentTrendTicker
>({
  id: "reporting.overview.recent-trend",
  label: "Reporting Recent Trend Decision Engine",
  category: "decision",
  domain: "reporting",
  reason:
    "Writes a news-bulletin ticker for each client under a locked multi-horizon Trending up, Trending down, or Holding verdict (direction is scored in code from d7, d14, 4-week slope, d28, and month family votes).",
  inputSchema: RecentTrendAgentInputSchema,
  outputSchema: ReportingRecentTrendTickerSchema,
  temperature: 0.2,
  responseFormat: {
    type: "json_schema",
    json_schema: {
      name: "reporting_overview_recent_trend_ticker",
      strict: true,
      schema: REPORTING_RECENT_TREND_TICKER_JSON_SCHEMA as unknown as Record<string, unknown>,
    },
  },
  buildSystemPrompt: () =>
    [
      "You are the Neo Pulse Decision Engine writing news-bulletin tickers for portfolio clients.",
      "Return ONLY valid JSON matching the schema. No markdown, no em dashes, no filler.",
      "Each site in the packet already has lockedRecentTrend (up, down, or flat), lockedImproving, trendScore, and familyScores.",
      "Do NOT choose or change the trend. Echo nothing except siteId and ticker.",
      "ticker must match the locked direction: up = Trending up story, down = Trending down story, flat = Holding story.",
      "Cite the strongest multi-window facts by name and number from d28, d14, weeklyBuckets, month, or d7. Prefer meaningful samples over thin noisy percents.",
      "When monthlyTone disagrees with lockedRecentTrend, say that disagreement in the ticker.",
      "Do not lead with a single soft 7-day dip when longer windows are up.",
      "ticker is one sentence, max 180 characters. Never invent a metric.",
      GA4_GSC_CHANNEL_SOURCE_PROMPT,
      "Return exactly one sites row for every siteId in the packet, using that siteId verbatim.",
    ].join(" "),
  buildUserPrompt: (input) =>
    [
      `Reporting period ending: ${input.endDate}`,
      "Multi-horizon signal packet JSON (lockedRecentTrend is already decided; write tickers only):",
      input.packetJson,
      "Write one ticker per site now. Do not change lockedRecentTrend.",
    ].join("\n"),
  parseOutput: (rawContent, input) => {
    const parsed = ReportingRecentTrendTickerSchema.parse(parseJsonStrict(rawContent));
    assertTickerSites(parsed, input.siteIds);
    return parsed;
  },
});

const inflight = new Map<string, Promise<ReportingRecentTrendResult>>();

export async function getOrGenerateReportingRecentTrend(args: {
  metrics: WeeklySummaryMetrics;
  forceRefresh?: boolean;
  signal?: AbortSignal;
}): Promise<ReportingRecentTrendResult> {
  const fingerprint = computeRecentTrendFingerprint(args.metrics);
  if (!args.forceRefresh) {
    const cached = readCachedReportingRecentTrend(fingerprint);
    if (cached) {
      return {
        trend: cached.trend,
        fingerprint,
        generatedAt: cached.generatedAt,
        fromCache: true,
      };
    }
    const pending = inflight.get(fingerprint);
    if (pending) return pending;
  }

  const packet = buildRecentTrendPacket(args.metrics);
  const run = (async (): Promise<ReportingRecentTrendResult> => {
    if (packet.siteIds.length === 0) {
      const generatedAt = new Date().toISOString();
      const trend = { sites: [] };
      writeCachedReportingRecentTrend({ version: 1, fingerprint, generatedAt, trend });
      return { trend, fingerprint, generatedAt, fromCache: false };
    }
    const tickers = await reportingRecentTrendTickerAgent.run(
      {
        endDate: packet.endDate,
        siteIds: packet.siteIds,
        packetJson: packet.packetJson,
      },
      {
        signal: args.signal,
        reasoning: { effort: "low", exclude: true },
      },
    );
    const trend = mergeLockedTrendWithTickers(
      packet.lockedBySiteId,
      tickers,
      packet.siteIds,
    );
    const generatedAt = new Date().toISOString();
    writeCachedReportingRecentTrend({
      version: 1,
      fingerprint,
      generatedAt,
      trend,
    });
    return { trend, fingerprint, generatedAt, fromCache: false };
  })();

  inflight.set(fingerprint, run);
  try {
    return await run;
  } finally {
    inflight.delete(fingerprint);
  }
}
