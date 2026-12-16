/**
 * Multi-horizon, sample-weighted recent trend scorer.
 * Combines d7, d14, 4-week OLS slope, d28, and monthly family signals.
 * Direction is deterministic; OpenRouter only writes the ticker.
 */

import type {
  SummaryAi,
  SummaryClient,
  SummaryGbp,
  SummaryPair,
  SummaryTrendHorizon,
  SummaryTrendWindows,
  SummaryWindow,
} from "@/lib/task-summary-email/task-summary-email-metrics";

export type RecentTrendDirection = "up" | "down" | "flat";

export const TREND_HORIZON_WEIGHTS = {
  d7: 0.2,
  d14: 0.25,
  fourWeekSlope: 0.2,
  d28: 0.25,
  monthly: 0.1,
} as const;

export const TREND_FAMILY_WEIGHTS = {
  ga4: 0.25,
  gsc: 0.25,
  gbp: 0.25,
  leads: 0.15,
  ai: 0.1,
} as const;

/** Soft clamp band: +/-25% maps to +/-1 before volume confidence. */
export const TREND_PCT_SOFT_CLAMP = 25;
/** Composite score at or above this → up; at or below negative → down. */
export const TREND_SCORE_MARGIN = 0.12;

const VOLUME_FLOORS = {
  ga4Sessions: 40,
  gscClicks: 40,
  gscImpressions: 2000,
  gbpImpressions: 200,
  gbpCalls: 10,
  gbpWebsiteClicks: 10,
  gbpDirections: 10,
  leadsTotal: 8,
} as const;

export type FamilyScores = {
  ga4: number | null;
  gsc: number | null;
  gbp: number | null;
  leads: number | null;
  ai: number | null;
};

export type ClientTrendScore = {
  recentTrend: RecentTrendDirection;
  improving: boolean;
  trendScore: number;
  familyScores: FamilyScores;
};

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

function pctChange(current: number, prior: number | null | undefined): number | null {
  if (prior == null || prior <= 0) return null;
  return ((current - prior) / prior) * 100;
}

function softUnit(pct: number | null): number | null {
  if (pct == null || !Number.isFinite(pct)) return null;
  return clamp(pct / TREND_PCT_SOFT_CLAMP, -1, 1);
}

function volumeConfidence(current: number, prior: number | null | undefined, floor: number): number {
  const priorSafe = prior != null && Number.isFinite(prior) ? prior : 0;
  return clamp((current + priorSafe) / floor, 0, 1);
}

function weightedMean(parts: Array<{ value: number; weight: number }>): number | null {
  let sum = 0;
  let weight = 0;
  for (const part of parts) {
    if (!Number.isFinite(part.value) || !Number.isFinite(part.weight) || part.weight <= 0) continue;
    sum += part.value * part.weight;
    weight += part.weight;
  }
  if (weight <= 0) return null;
  return sum / weight;
}

function scoreGa4Pair(pair: SummaryPair<{ sessions: number; keyEvents: number }>): number | null {
  if (!pair) return null;
  const pct = softUnit(pctChange(pair.current.sessions, pair.prior?.sessions));
  if (pct == null) return null;
  const conf = volumeConfidence(pair.current.sessions, pair.prior?.sessions, VOLUME_FLOORS.ga4Sessions);
  return pct * conf;
}

function scoreGscPair(
  pair: SummaryPair<{ clicks: number; impressions: number; avgPosition?: number }>,
): number | null {
  if (!pair) return null;
  const clicksPct = softUnit(pctChange(pair.current.clicks, pair.prior?.clicks));
  const imprPct = softUnit(pctChange(pair.current.impressions, pair.prior?.impressions));
  const clicksConf = volumeConfidence(
    pair.current.clicks,
    pair.prior?.clicks,
    VOLUME_FLOORS.gscClicks,
  );
  const imprConf = volumeConfidence(
    pair.current.impressions,
    pair.prior?.impressions,
    VOLUME_FLOORS.gscImpressions,
  );
  return weightedMean([
    clicksPct != null ? { value: clicksPct * clicksConf, weight: 0.7 * Math.max(clicksConf, 0.15) } : null,
    imprPct != null ? { value: imprPct * imprConf, weight: 0.3 * Math.max(imprConf, 0.15) } : null,
  ].filter((row): row is { value: number; weight: number } => row != null));
}

function scoreGbpPair(pair: SummaryPair<SummaryGbp>): number | null {
  if (!pair) return null;
  const metrics: Array<{
    current: number;
    prior: number | null | undefined;
    floor: number;
    weight: number;
  }> = [
    {
      current: pair.current.impressions,
      prior: pair.prior?.impressions,
      floor: VOLUME_FLOORS.gbpImpressions,
      weight: 0.35,
    },
    {
      current: pair.current.calls,
      prior: pair.prior?.calls,
      floor: VOLUME_FLOORS.gbpCalls,
      weight: 0.35,
    },
    {
      current: pair.current.websiteClicks,
      prior: pair.prior?.websiteClicks,
      floor: VOLUME_FLOORS.gbpWebsiteClicks,
      weight: 0.2,
    },
    {
      current: pair.current.directions,
      prior: pair.prior?.directions,
      floor: VOLUME_FLOORS.gbpDirections,
      weight: 0.1,
    },
  ];
  return weightedMean(
    metrics.flatMap((metric) => {
      const unit = softUnit(pctChange(metric.current, metric.prior));
      if (unit == null) return [];
      const conf = volumeConfidence(metric.current, metric.prior, metric.floor);
      return [{ value: unit * conf, weight: metric.weight * Math.max(conf, 0.1) }];
    }),
  );
}

function scoreLeadsPair(pair: SummaryPair<{ total: number; organic: number; gbp: number }>): number | null {
  if (!pair) return null;
  const unit = softUnit(pctChange(pair.current.total, pair.prior?.total));
  if (unit == null) return null;
  const conf = volumeConfidence(pair.current.total, pair.prior?.total, VOLUME_FLOORS.leadsTotal);
  return unit * conf;
}

function scoreAi(ai: SummaryAi | null | undefined): number | null {
  const delta = ai?.visibilityDelta;
  if (delta == null || !Number.isFinite(delta)) return null;
  // visibilityDelta is already percentage points; map ~2pp to a full unit.
  return clamp(delta / 2, -1, 1);
}

function scoreHorizonFamilies(horizon: SummaryTrendHorizon | SummaryWindow | null | undefined): FamilyScores {
  if (!horizon) {
    return { ga4: null, gsc: null, gbp: null, leads: null, ai: null };
  }
  return {
    ga4: scoreGa4Pair(horizon.ga4),
    gsc: scoreGscPair(horizon.gsc),
    gbp: scoreGbpPair(horizon.gbp),
    leads: scoreLeadsPair(horizon.leads),
    ai: scoreAi(horizon.ai),
  };
}

/** Ordinary least-squares slope of four weekly totals, normalized by mean level. */
export function fourWeekSlopeScore(values: number[]): number | null {
  if (values.length < 4) return null;
  const xs = [0, 1, 2, 3];
  const meanX = 1.5;
  const meanY = values.reduce((sum, n) => sum + n, 0) / values.length;
  if (meanY <= 0) return null;
  let num = 0;
  let den = 0;
  for (let i = 0; i < 4; i++) {
    const dx = xs[i]! - meanX;
    num += dx * (values[i]! - meanY);
    den += dx * dx;
  }
  if (den <= 0) return null;
  const slope = num / den;
  // Slope per week relative to mean; map +/-20% of mean per week to +/-1.
  return clamp(slope / (meanY * 0.2), -1, 1);
}

function scoreFourWeekBuckets(windows: SummaryTrendWindows | null | undefined): FamilyScores {
  const empty: FamilyScores = { ga4: null, gsc: null, gbp: null, leads: null, ai: null };
  if (!windows?.weeklyBuckets) return empty;
  const ga4 = windows.weeklyBuckets.ga4?.map((row) => row.sessions) ?? null;
  const gsc = windows.weeklyBuckets.gsc?.map((row) => row.clicks) ?? null;
  const gbp =
    windows.weeklyBuckets.gbp?.map(
      (row) => row.impressions + row.calls + row.websiteClicks + row.directions,
    ) ?? null;
  return {
    ga4: ga4 ? fourWeekSlopeScore(ga4) : null,
    gsc: gsc ? fourWeekSlopeScore(gsc) : null,
    gbp: gbp ? fourWeekSlopeScore(gbp) : null,
    leads: null,
    ai: null,
  };
}

function combineFamilyAcrossHorizons(
  family: keyof FamilyScores,
  horizons: Array<{ scores: FamilyScores; weight: number }>,
): number | null {
  return weightedMean(
    horizons.flatMap((horizon) => {
      const value = horizon.scores[family];
      if (value == null) return [];
      return [{ value, weight: horizon.weight }];
    }),
  );
}

function directionFromScore(score: number | null): RecentTrendDirection {
  if (score == null || !Number.isFinite(score)) return "flat";
  if (score >= TREND_SCORE_MARGIN) return "up";
  if (score <= -TREND_SCORE_MARGIN) return "down";
  return "flat";
}

/**
 * Score one client across available multi-horizon windows.
 * When trendWindows is missing, falls back to weekly + monthly only (re-normalized).
 */
export function scoreClientTrend(client: SummaryClient): ClientTrendScore {
  const windows = client.trendWindows ?? null;
  const d7 = scoreHorizonFamilies(windows?.d7 ?? client.weekly);
  const d14 = scoreHorizonFamilies(windows?.d14);
  const d28 = scoreHorizonFamilies(windows?.d28);
  const monthly = scoreHorizonFamilies(client.monthly);
  const slope = scoreFourWeekBuckets(windows);

  const horizons: Array<{ scores: FamilyScores; weight: number }> = [
    { scores: d7, weight: TREND_HORIZON_WEIGHTS.d7 },
    { scores: d14, weight: TREND_HORIZON_WEIGHTS.d14 },
    { scores: slope, weight: TREND_HORIZON_WEIGHTS.fourWeekSlope },
    { scores: d28, weight: TREND_HORIZON_WEIGHTS.d28 },
    { scores: monthly, weight: TREND_HORIZON_WEIGHTS.monthly },
  ];

  const familyScores: FamilyScores = {
    ga4: combineFamilyAcrossHorizons("ga4", horizons),
    gsc: combineFamilyAcrossHorizons("gsc", horizons),
    gbp: combineFamilyAcrossHorizons("gbp", horizons),
    leads: combineFamilyAcrossHorizons("leads", horizons),
    ai: combineFamilyAcrossHorizons("ai", horizons),
  };

  const trendScore =
    weightedMean(
      (Object.keys(TREND_FAMILY_WEIGHTS) as Array<keyof typeof TREND_FAMILY_WEIGHTS>).flatMap(
        (family) => {
          const value = familyScores[family];
          if (value == null) return [];
          return [{ value, weight: TREND_FAMILY_WEIGHTS[family] }];
        },
      ),
    ) ?? 0;

  const recentTrend = directionFromScore(trendScore);
  return {
    recentTrend,
    improving: recentTrend === "up",
    trendScore: Math.round(trendScore * 1000) / 1000,
    familyScores,
  };
}
