/**
 * Week-first recent trend for portfolio clients.
 * Direction is deterministic from last-7-day family votes; OpenRouter writes
 * the news-bulletin ticker only. Cached by packet fingerprint so dashboard,
 * property cards, and the hub share one verdict.
 */

import { z } from "zod";
import { createPulseAgent } from "@/lib/agent-pipeline";
import { parseJsonStrict } from "@/lib/model-json";
import { readScopedStorage, writeScopedStorage } from "@/lib/reporting/user-cache-scope";
import {
  baselineClientCards,
  type SummaryPair,
  type SummaryWindow,
  type WeeklySummaryMetrics,
} from "@/lib/task-summary-email/task-summary-email-metrics";
import { GA4_GSC_CHANNEL_SOURCE_PROMPT } from "@/lib/reporting/reporting-overview-brief";

export const REPORTING_RECENT_TREND_CACHE_KEY = "neo-pulse-reporting-recent-trend:v3";
export const RECENT_TREND_UNAVAILABLE = "Recent trend unavailable";

/** Absolute week pct at or above this band counts as an up/down vote (flat abstains). */
export const WEEK_TREND_VOTE_MARGIN = 10;
/** Absolute AI visibilityDelta under this band is a flat (abstain) vote. */
export const WEEK_TREND_AI_DELTA_FLAT = 0.5;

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

type FamilyVote = "up" | "down" | "flat";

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

function voteFromPct(pct: number | null | undefined): FamilyVote | null {
  if (pct == null || !Number.isFinite(pct)) return null;
  if (pct >= WEEK_TREND_VOTE_MARGIN) return "up";
  if (pct <= -WEEK_TREND_VOTE_MARGIN) return "down";
  return "flat";
}

function averagePct(values: Array<number | null | undefined>): number | null {
  const nums = values.filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  if (nums.length === 0) return null;
  return Math.round(nums.reduce((sum, n) => sum + n, 0) / nums.length);
}

function majorityDirection(votes: Array<FamilyVote | null>): RecentTrendDirection {
  let upVotes = 0;
  let downVotes = 0;
  for (const vote of votes) {
    if (vote === "up") upVotes += 1;
    else if (vote === "down") downVotes += 1;
  }
  if (upVotes > downVotes) return "up";
  if (downVotes > upVotes) return "down";
  return "flat";
}

/**
 * Week-only family majority: ga4 sessions, gsc clicks (else impressions), gbp
 * average of available channel pcts, leads total, AI visibilityDelta.
 * Month metrics never vote. Flat abstains; tie or no votes → flat.
 */
export function scoreRecentTrendFromWeek(weekly: SummaryWindow): RecentTrendDirection {
  const ga4Pct = weekly.ga4
    ? pctChange(weekly.ga4.current.sessions, weekly.ga4.prior?.sessions)
    : null;
  const gscPct = weekly.gsc
    ? pctChange(weekly.gsc.current.clicks, weekly.gsc.prior?.clicks) ??
      pctChange(weekly.gsc.current.impressions, weekly.gsc.prior?.impressions)
    : null;
  const gbpPct = weekly.gbp
    ? averagePct([
        pctChange(weekly.gbp.current.impressions, weekly.gbp.prior?.impressions),
        pctChange(weekly.gbp.current.calls, weekly.gbp.prior?.calls),
        pctChange(weekly.gbp.current.websiteClicks, weekly.gbp.prior?.websiteClicks),
        pctChange(weekly.gbp.current.directions, weekly.gbp.prior?.directions),
      ])
    : null;
  const leadsPct = weekly.leads
    ? pctChange(weekly.leads.current.total, weekly.leads.prior?.total)
    : null;
  const aiDelta = weekly.ai?.visibilityDelta;
  const aiVote: FamilyVote | null =
    aiDelta == null || !Number.isFinite(aiDelta)
      ? null
      : Math.abs(aiDelta) < WEEK_TREND_AI_DELTA_FLAT
        ? "flat"
        : aiDelta > 0
          ? "up"
          : "down";

  return majorityDirection([
    voteFromPct(ga4Pct),
    voteFromPct(gscPct),
    voteFromPct(gbpPct),
    voteFromPct(leadsPct),
    aiVote,
  ]);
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
    const recentTrend = raw ? scoreRecentTrendFromWeek(raw.weekly) : "flat";
    const locked = lockedRecentTrendForSite(recentTrend);
    lockedBySiteId.set(card.siteId, locked);
    return {
      siteId: card.siteId,
      name: card.name,
      monthlyTone: card.tone,
      warmingPhase: card.tone === "warming",
      monthlyGa4SessionsPct: card.metrics.sessionsMonthlyPct,
      lockedRecentTrend: locked.recentTrend,
      lockedImproving: locked.improving,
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
  return `v3-${(hash >>> 0).toString(16).padStart(8, "0")}-${metrics.clients.length}`;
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
    "Writes a news-bulletin ticker for each client under a locked week-first Trending up, Trending down, or Holding verdict (direction is scored in code from last-7-day family votes).",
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
      "Each site in the packet already has lockedRecentTrend (up, down, or flat) and lockedImproving.",
      "Do NOT choose or change the trend. Echo nothing except siteId and ticker.",
      "ticker must match the locked direction: up = Trending up story, down = Trending down story, flat = Holding story.",
      "Cite the strongest week facts by name and number. Month metrics and monthlyTone are context only.",
      "When monthlyTone is declining (or soft) and lockedRecentTrend is up, say that disagreement in the ticker.",
      "ticker is one sentence, max 180 characters. Never invent a metric.",
      GA4_GSC_CHANNEL_SOURCE_PROMPT,
      "Return exactly one sites row for every siteId in the packet, using that siteId verbatim.",
    ].join(" "),
  buildUserPrompt: (input) =>
    [
      `Reporting period ending: ${input.endDate}`,
      "Signal packet JSON (lockedRecentTrend is already decided; write tickers only):",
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
