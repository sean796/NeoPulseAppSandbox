/**
 * OpenRouter decision-model recent trend for portfolio clients.
 * Scores last-7-day signals and writes a news-bulletin ticker. Cached by
 * packet fingerprint so dashboard, property cards, and the hub share one verdict.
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

export const REPORTING_RECENT_TREND_CACHE_KEY = "neo-pulse-reporting-recent-trend:v2";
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

const REPORTING_RECENT_TREND_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["sites"],
  properties: {
    sites: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["siteId", "recentTrend", "improving", "ticker"],
        properties: {
          siteId: { type: "string", minLength: 1 },
          recentTrend: { type: "string", enum: ["up", "down", "flat"] },
          improving: { type: "boolean" },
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
  packetJson: string;
} {
  const cards = baselineClientCards(metrics);
  const clientById = new Map(metrics.clients.map((c) => [c.site.id, c]));
  const sites = cards.map((card) => {
    const raw = clientById.get(card.siteId);
    return {
      siteId: card.siteId,
      name: card.name,
      monthlyTone: card.tone,
      warmingPhase: card.tone === "warming",
      monthlyGa4SessionsPct: card.metrics.sessionsMonthlyPct,
      week: raw ? windowSignals(raw.weekly) : null,
      month: raw ? windowSignals(raw.monthly) : null,
    };
  });
  return {
    endDate: metrics.endDate,
    siteIds: sites.map((site) => site.siteId),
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
  return `v2-${(hash >>> 0).toString(16).padStart(8, "0")}-${metrics.clients.length}`;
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

const reportingRecentTrendAgent = createPulseAgent<RecentTrendAgentInput, ReportingRecentTrend>({
  id: "reporting.overview.recent-trend",
  label: "Reporting Recent Trend Decision Engine",
  category: "decision",
  domain: "reporting",
  reason:
    "Scores the full week-plus-month board (GA4, GSC, GBP, AI, leads) for each client, then writes Trending up, Trending down, or Holding plus a news-bulletin ticker.",
  inputSchema: RecentTrendAgentInputSchema,
  outputSchema: ReportingRecentTrendSchema,
  temperature: 0.2,
  responseFormat: {
    type: "json_schema",
    json_schema: {
      name: "reporting_overview_recent_trend",
      strict: true,
      schema: REPORTING_RECENT_TREND_JSON_SCHEMA as unknown as Record<string, unknown>,
    },
  },
  buildSystemPrompt: () =>
    [
      "You are the Neo Pulse Decision Engine scoring client trend from the FULL metric board.",
      "Return ONLY valid JSON matching the schema. No markdown, no em dashes, no filler.",
      "Read every signal in the packet for each client: week AND month windows for GA4 sessions and key events, GSC clicks, impressions, and average position, GBP impressions, calls, website clicks, and directions, AI visibility and sentiment, and leads.",
      "Score five families when present: ga4, gsc, gbp, ai, leads. Mark each family up, down, or flat from its available week and month metrics together.",
      "Weigh meaningful samples. Do not call a move from a thin count or a noisy percent.",
      GA4_GSC_CHANNEL_SOURCE_PROMPT,
      "recentTrend is up, down, or flat. improving is true only when recentTrend is up.",
      "down ONLY when a clear majority of available families are down on the full board. One soft week channel (for example WOW GA4 sessions or WOW clicks alone) with other families up or flat is NEVER down.",
      "up when a clear majority of available families are up on the full board.",
      "flat when the board is mixed, tied, thin, or only partly soft.",
      "When monthlyTone is improving or warming and most month metrics are up, prefer flat over down unless most families are also down in the week window.",
      "A client can stay Declining on the month and still be Trending up when the week board is clearly up. Say that in the ticker when those two facts disagree.",
      "ticker is one news-bulletin sentence, max 180 characters, citing the strongest board facts by name and number. You may note a weekly soft patch, but the verdict must match the full-board majority rule. Never invent a metric.",
      "Return exactly one sites row for every siteId in the packet, using that siteId verbatim.",
    ].join(" "),
  buildUserPrompt: (input) =>
    [
      `Reporting period ending: ${input.endDate}`,
      "Full-board signal packet JSON (every client: week vs prior week, month vs prior month, monthly tone):",
      input.packetJson,
      "Score every family, then write the recent trend JSON now.",
    ].join("\n"),
  parseOutput: (rawContent, input) => {
    const parsed = ReportingRecentTrendSchema.parse(parseJsonStrict(rawContent));
    assertRecentTrendSites(parsed, input.siteIds);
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
    const trend = await reportingRecentTrendAgent.run(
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
