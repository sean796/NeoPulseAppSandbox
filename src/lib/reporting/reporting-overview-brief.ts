/**
 * OpenRouter decision-model brief for the Reporting Portfolio Overview Hub.
 * Cached by a deterministic fingerprint of the compact metrics packet so repeat
 * visits cost 0 tokens and regeneration only runs when reporting data changes.
 */

import { z } from "zod";
import { createPulseAgent } from "@/lib/agent-pipeline";
import { readScopedStorage, writeScopedStorage } from "@/lib/reporting/user-cache-scope";
import { fetchWinRatesText } from "@/lib/reporting/reporting-outcomes-api";
import {
  fetchPortfolioStrategyRewards,
  fetchSiteStrategyRewards,
  formatPortfolioStrategyRewardBlock,
  formatSiteStrategyRewardBlock,
} from "@/lib/reporting/strategy-rewards-api";
import {
  baselineClientCards,
  type WeeklySummaryMetrics,
} from "@/lib/task-summary-email/task-summary-email-metrics";
import { persistReportingOverviewBrief } from "@/lib/reporting/reporting-overview-share-api";

export const REPORTING_OVERVIEW_BRIEF_CACHE_KEY = "neo-pulse-reporting-overview-brief:v10";

/** Decision-model rule for every client highlight and every next-month focus line. */
export const HIGHLIGHT_FOCUS_EVIDENCE_WORTH_PROMPT =
  "EVIDENCE WORTH: Before writing every siteHighlights line and every nextMonthFocus line, decide whether that evidence is worth showing and meaningful for this client meeting. Citing a real number is not enough. Do not write a highlight or focus line from a thin sample, a noisy percent, or a count too small to support a claim. This check applies to every metric and every window: organic sessions, search clicks, impressions, average position, CTR, GBP impressions, calls, clicks, Maps views, AI visibility, share of voice, leads, seasonal notes, and every next-month priority. Prefer the strongest meaningful evidence available. A Last 7 days line is allowed only when that week's evidence itself is meaningful. It is not mandatory. Never invent a metric.";

/** Keep GA4 sessions and GSC clicks named as separate sources in client copy. */
export const GA4_GSC_CHANNEL_SOURCE_PROMPT =
  "CHANNEL SOURCE: GA4 and GSC are different metrics. GA4 is organic sessions. GSC is search clicks, impressions, average position, and CTR. Never write a bare clicks or sessions line. Say GA4 sessions or GSC clicks. GBP website clicks are GBP clicks. If GA4 sessions fell while GSC clicks rose, keep those two facts separate. Never treat a GSC click change as a GA4 session change.";

/** Decision-model rule for every optimization action recommendation. */
export const OPTIMIZATION_ACTION_EVIDENCE_WORTH_PROMPT =
  "EVIDENCE WORTH FOR ACTIONS: Before writing every immediateActions line, every recommendations line, and every Priority Fix title, decide whether the supporting evidence is worth acting on and meaningful for this client. Citing a real number is not enough. Do not recommend an optimization action from a thin sample, a noisy percent, or a count too small to support a claim. This check applies to every metric and every window: organic sessions, search clicks, impressions, average position, CTR, GBP impressions, calls, clicks, Maps views, AI visibility, share of voice, leads, and seasonal notes. Prefer actions backed by the strongest meaningful evidence. Never invent a metric.";

export const PriorityFixSchema = z.object({
  title: z.string().min(1).max(100),
  route: z.enum(["neo_mcp", "creator_studio"]),
});

export type PriorityFix = z.infer<typeof PriorityFixSchema>;

export const ClientMeetingNotesSchema = z.object({
  executiveSummary: z.string().min(1).max(600),
  siteHighlights: z.array(z.string().min(1).max(340)).min(3).max(5),
  workAndTasks: z.array(z.string().min(1).max(340)).min(2).max(4),
  nextMonthFocus: z.array(z.string().min(1).max(340)).min(2).max(4),
});

export type ClientMeetingNotes = z.infer<typeof ClientMeetingNotesSchema>;

export const ReportingOverviewBriefSchema = z.object({
  headline: z.string().min(1).max(200),
  notes: z.array(z.string().min(1).max(260)).max(6).optional(),
  highlights: z.array(z.string().min(1).max(240)).max(5),
  warnings: z.array(z.string().min(1).max(240)).max(5),
  immediateActions: z.array(z.string().min(1).max(240)).max(5),
  recommendations: z.array(z.string().min(1).max(240)).max(5),
  siteCallouts: z.array(
    z.object({
      siteId: z.string().min(1),
      fixes: z.array(PriorityFixSchema).max(5),
      meetingNotes: ClientMeetingNotesSchema.optional(),
    }),
  ),
});

export type ReportingOverviewBrief = z.infer<typeof ReportingOverviewBriefSchema>;

export type ReportingOverviewBriefResult = {
  brief: ReportingOverviewBrief;
  fingerprint: string;
  generatedAt: string;
  fromCache: boolean;
};

type CachedReportingOverviewBrief = {
  version: 10;
  fingerprint: string;
  generatedAt: string;
  brief: ReportingOverviewBrief;
};

export const REPORTING_OVERVIEW_BRIEF_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "headline",
    "notes",
    "highlights",
    "warnings",
    "immediateActions",
    "recommendations",
    "siteCallouts",
  ],
  properties: {
    headline: { type: "string", minLength: 1, maxLength: 200 },
    notes: {
      type: "array",
      minItems: 3,
      maxItems: 6,
      items: { type: "string", minLength: 1, maxLength: 260 },
    },
    highlights: {
      type: "array",
      maxItems: 5,
      items: { type: "string", minLength: 1, maxLength: 240 },
    },
    warnings: {
      type: "array",
      maxItems: 5,
      items: { type: "string", minLength: 1, maxLength: 240 },
    },
    immediateActions: {
      type: "array",
      maxItems: 5,
      items: { type: "string", minLength: 1, maxLength: 240 },
    },
    recommendations: {
      type: "array",
      maxItems: 5,
      items: { type: "string", minLength: 1, maxLength: 240 },
    },
    siteCallouts: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["siteId", "fixes", "meetingNotes"],
        properties: {
          siteId: { type: "string", minLength: 1 },
          fixes: {
            type: "array",
            minItems: 2,
            maxItems: 5,
            items: {
              type: "object",
              additionalProperties: false,
              required: ["title", "route"],
              properties: {
                title: { type: "string", minLength: 1, maxLength: 100 },
                route: { type: "string", enum: ["neo_mcp", "creator_studio"] },
              },
            },
          },
          meetingNotes: {
            type: "object",
            additionalProperties: false,
            required: ["executiveSummary", "siteHighlights", "workAndTasks", "nextMonthFocus"],
            properties: {
              executiveSummary: { type: "string", minLength: 1, maxLength: 600 },
              siteHighlights: {
                type: "array",
                minItems: 3,
                maxItems: 5,
                items: { type: "string", minLength: 1, maxLength: 96 },
              },
              workAndTasks: {
                type: "array",
                minItems: 2,
                maxItems: 4,
                items: { type: "string", minLength: 1, maxLength: 340 },
              },
              nextMonthFocus: {
                type: "array",
                minItems: 2,
                maxItems: 4,
                items: { type: "string", minLength: 1, maxLength: 96 },
              },
            },
          },
        },
      },
    },
  },
} as const;

export function buildSiteMetricsEntry(
  c: ReturnType<typeof baselineClientCards>[number],
  raw: WeeklySummaryMetrics["clients"][number] | undefined,
): Record<string, unknown> {
  const m = raw?.monthly;
  const gsc =
    m?.gsc || c.metrics.clicks7d != null
      ? {
          clicks: m?.gsc?.current.clicks ?? null,
          priorClicks: m?.gsc?.prior?.clicks ?? null,
          impressions: m?.gsc?.current.impressions ?? null,
          priorImpressions: m?.gsc?.prior?.impressions ?? null,
          avgPos: m?.gsc ? Number(m.gsc.current.avgPosition.toFixed(1)) : null,
          priorAvgPos: m?.gsc?.prior ? Number(m.gsc.prior.avgPosition.toFixed(1)) : null,
          clicks7d: c.metrics.clicks7d ?? null,
          clicks7dPrior: c.metrics.clicks7dPrior ?? null,
          clicks7dPct: c.metrics.clicks7dPct ?? null,
        }
      : null;
  const gbp = m?.gbp
    ? {
        impressions: m.gbp.current.impressions,
        priorImpressions: m.gbp.prior?.impressions ?? null,
        calls: m.gbp.current.calls,
        priorCalls: m.gbp.prior?.calls ?? null,
        websiteClicks: m.gbp.current.websiteClicks,
      }
    : null;
  const leads = m?.leads
    ? {
        total: m.leads.current.total,
        priorTotal: m.leads.prior?.total ?? null,
        organic: m.leads.current.organic,
        gbp: m.leads.current.gbp,
      }
    : null;
  const siteEntry: Record<string, unknown> = {
    siteId: c.siteId,
    name: c.name,
    tone: c.tone,
    warmingPhase: c.tone === "warming",
    addedDate: c.metrics.addedDate,
    season: c.metrics.seasonLabel,
    month: c.metrics.monthLabel,
    priorMonth: c.metrics.priorMonthLabel,
    ga4: {
      sessions: c.metrics.sessionsMonthly,
      priorSessions: c.metrics.sessionsMonthlyPrior,
      momPct: c.metrics.sessionsMonthlyPct,
      sessions7d: c.metrics.sessions7d,
      sessions7dPrior: c.metrics.sessions7dPrior ?? null,
      sessions7dPct: c.metrics.sessions7dPct ?? null,
      weekStart: c.metrics.weekLabel ?? null,
      priorWeekStart: c.metrics.priorWeekLabel ?? null,
    },
    ai: {
      visibilityPct: c.metrics.aiVisibilityPct,
      visibilityDelta: c.metrics.aiVisibilityDelta,
      shareOfVoicePct: m?.ai?.shareOfVoicePct ?? null,
      sentimentScore: c.metrics.aiSentimentScore ?? null,
    },
  };
  if (gsc) siteEntry.gsc = gsc;
  if (gbp) siteEntry.gbp = gbp;
  if (leads) siteEntry.leads = leads;
  return siteEntry;
}

/** Compact portfolio SEO repo packet (~4KB vs ~27KB) with GA4, GSC, GBP, AI visibility, leads, and completed tasks so the model can prescribe concrete ranking fixes and detailed meeting briefs. */
function buildCompactOverviewPacket(
  metrics: WeeklySummaryMetrics,
  completedTasksBySite?: Record<string, string[]>,
): string {
  const cards = baselineClientCards(metrics);
  const clientById = new Map(metrics.clients.map((c) => [c.site.id, c]));
  return JSON.stringify({
    endDate: metrics.endDate,
    siteCount: cards.length,
    sites: cards.map((c) => {
      const entry = buildSiteMetricsEntry(c, clientById.get(c.siteId));
      const completed = completedTasksBySite?.[c.siteId];
      if (completed && completed.length > 0) {
        entry.completedTasks = completed.slice(0, 8);
      }
      return entry;
    }),
  });
}

/** Deterministic FNV-1a 32-bit hex hash of the compact metrics payload. */
export function computeReportingMetricsFingerprint(metrics: WeeklySummaryMetrics): string {
  const payload = buildCompactOverviewPacket(metrics);
  let hash = 0x811c9dc5;
  for (let i = 0; i < payload.length; i++) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `v10-${(hash >>> 0).toString(16).padStart(8, "0")}-${metrics.clients.length}`;
}

export function readCachedReportingOverviewBrief(
  fingerprint: string,
): CachedReportingOverviewBrief | null {
  try {
    const raw = readScopedStorage(REPORTING_OVERVIEW_BRIEF_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedReportingOverviewBrief>;
    if (parsed.version !== 10 || parsed.fingerprint !== fingerprint) return null;
    const valid = ReportingOverviewBriefSchema.safeParse(parsed.brief);
    if (!valid.success) return null;
    return {
      version: 10,
      fingerprint,
      generatedAt: typeof parsed.generatedAt === "string" ? parsed.generatedAt : "",
      brief: valid.data,
    };
  } catch {
    return null;
  }
}

export function readLatestCachedReportingOverviewBrief(): CachedReportingOverviewBrief | null {
  try {
    const raw = readScopedStorage(REPORTING_OVERVIEW_BRIEF_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedReportingOverviewBrief>;
    if (parsed.version !== 10 || typeof parsed.fingerprint !== "string") return null;
    const valid = ReportingOverviewBriefSchema.safeParse(parsed.brief);
    if (!valid.success) return null;
    return {
      version: 10,
      fingerprint: parsed.fingerprint,
      generatedAt: typeof parsed.generatedAt === "string" ? parsed.generatedAt : "",
      brief: valid.data,
    };
  } catch {
    return null;
  }
}

const DONE_PRIORITY_FIXES_CACHE_KEY = "neo-pulse-reporting-done-priority-fixes:v1";

export type DonePriorityFixesBySite = Record<string, PriorityFix[]>;

/** Completed Priority Fixes per site, kept so a regenerated brief never drops checked work. */
export function readDonePriorityFixesBySite(): DonePriorityFixesBySite {
  try {
    const raw = readScopedStorage(DONE_PRIORITY_FIXES_CACHE_KEY);
    if (!raw) return {};
    const valid = z.record(z.string(), z.array(PriorityFixSchema)).safeParse(JSON.parse(raw));
    return valid.success ? valid.data : {};
  } catch {
    return {};
  }
}

export function writeDonePriorityFixesBySite(next: DonePriorityFixesBySite): void {
  try {
    writeScopedStorage(DONE_PRIORITY_FIXES_CACHE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota or private-mode failures.
  }
}

const DISMISSED_PRIORITY_FIXES_CACHE_KEY = "neo-pulse-reporting-dismissed-priority-fixes:v1";

export function readDismissedPriorityFixTitles(): Record<string, string[]> {
  try {
    const raw = readScopedStorage(DISMISSED_PRIORITY_FIXES_CACHE_KEY);
    if (!raw) return {};
    const valid = z.record(z.string(), z.array(z.string())).safeParse(JSON.parse(raw));
    return valid.success ? valid.data : {};
  } catch {
    return {};
  }
}

export function writeDismissedPriorityFixTitles(next: Record<string, string[]>): void {
  try {
    writeScopedStorage(DISMISSED_PRIORITY_FIXES_CACHE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota or private-mode failures.
  }
}

export function priorityFixTitleKey(title: string): string {
  return title.trim().toLowerCase();
}

export function dismissedPriorityFixCounts(titles: string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const title of titles) {
    const key = priorityFixTitleKey(title);
    if (!key) continue;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

/** Keep one copy of a repeated title for each dismiss that has not been recorded yet. */
export function takeUndismissedPriorityFixes<T>(
  fixes: T[],
  titles: string[],
  titleOf: (fix: T) => string,
): T[] {
  const remaining = dismissedPriorityFixCounts(titles);
  return fixes.filter((fix) => {
    const key = priorityFixTitleKey(titleOf(fix));
    const hidden = remaining.get(key) ?? 0;
    if (hidden <= 0) return true;
    remaining.set(key, hidden - 1);
    return false;
  });
}

export function dismissOnePriorityFixTitle(titles: string[], title: string): string[] {
  const key = priorityFixTitleKey(title);
  if (!key) return titles;
  return [...titles, title.trim()];
}

const CUSTOM_PRIORITY_FIXES_CACHE_KEY = "neo-pulse-reporting-custom-priority-fixes:v1";

export type CustomPriorityFixesBySite = Record<string, PriorityFix[]>;

/** User-added Priority Fixes per site. Plans are generated only when the row is opened. */
export function readCustomPriorityFixesBySite(): CustomPriorityFixesBySite {
  try {
    const raw = readScopedStorage(CUSTOM_PRIORITY_FIXES_CACHE_KEY);
    if (!raw) return {};
    const valid = z.record(z.string(), z.array(PriorityFixSchema)).safeParse(JSON.parse(raw));
    return valid.success ? valid.data : {};
  } catch {
    return {};
  }
}

export function writeCustomPriorityFixesBySite(next: CustomPriorityFixesBySite): void {
  try {
    writeScopedStorage(CUSTOM_PRIORITY_FIXES_CACHE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota or private-mode failures.
  }
}

const PRIORITY_FIX_TITLE_OVERRIDES_CACHE_KEY = "neo-pulse-reporting-priority-fix-title-overrides:v1";

export const PriorityFixTitleOverrideSchema = z.object({
  from: z.string().min(1).max(100),
  title: z.string().min(1).max(100),
});

export type PriorityFixTitleOverride = z.infer<typeof PriorityFixTitleOverrideSchema>;
export type PriorityFixTitleOverridesBySite = Record<string, PriorityFixTitleOverride[]>;

/** Renamed generated Priority Fix titles. Keyed by the original brief title so a brief refresh keeps the new name. */
export function readPriorityFixTitleOverrides(): PriorityFixTitleOverridesBySite {
  try {
    const raw = readScopedStorage(PRIORITY_FIX_TITLE_OVERRIDES_CACHE_KEY);
    if (!raw) return {};
    const valid = z
      .record(z.string(), z.array(PriorityFixTitleOverrideSchema))
      .safeParse(JSON.parse(raw));
    return valid.success ? valid.data : {};
  } catch {
    return {};
  }
}

export function writePriorityFixTitleOverrides(next: PriorityFixTitleOverridesBySite): void {
  try {
    writeScopedStorage(PRIORITY_FIX_TITLE_OVERRIDES_CACHE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota or private-mode failures.
  }
}

/** Bump when the weekly-summary payload gains a field the tiles require. */
export const REPORTING_OVERVIEW_SNAPSHOT_VERSION = 3;

const REPORTING_OVERVIEW_SNAPSHOT_CACHE_KEY = `neo-pulse-reporting-overview-snapshot:v${REPORTING_OVERVIEW_SNAPSHOT_VERSION}`;

export type CachedReportingOverviewSnapshot = {
  version: typeof REPORTING_OVERVIEW_SNAPSHOT_VERSION;
  savedAt: string;
  metrics: WeeklySummaryMetrics;
};

function snapshotCarriesAiSentiment(metrics: WeeklySummaryMetrics): boolean {
  for (const client of metrics.clients) {
    for (const ai of [client.monthly?.ai, client.weekly?.ai]) {
      if (!ai) continue;
      if (!Object.prototype.hasOwnProperty.call(ai, "sentimentScore")) return false;
    }
  }
  return true;
}

function snapshotCarriesTrendWindows(metrics: WeeklySummaryMetrics): boolean {
  if (metrics.clients.length === 0) return true;
  return metrics.clients.every(
    (client) =>
      client.trendWindows != null &&
      typeof client.trendWindows === "object" &&
      "d7" in client.trendWindows &&
      "d14" in client.trendWindows &&
      "d28" in client.trendWindows,
  );
}

export function readCachedReportingOverviewSnapshot(): CachedReportingOverviewSnapshot | null {
  try {
    const raw = readScopedStorage(REPORTING_OVERVIEW_SNAPSHOT_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedReportingOverviewSnapshot>;
    if (
      parsed.version !== REPORTING_OVERVIEW_SNAPSHOT_VERSION ||
      !parsed.metrics ||
      !Array.isArray(parsed.metrics.clients) ||
      !snapshotCarriesAiSentiment(parsed.metrics) ||
      !snapshotCarriesTrendWindows(parsed.metrics)
    ) {
      return null;
    }
    return {
      version: REPORTING_OVERVIEW_SNAPSHOT_VERSION,
      savedAt: typeof parsed.savedAt === "string" ? parsed.savedAt : "",
      metrics: parsed.metrics,
    };
  } catch {
    return null;
  }
}

export function writeCachedReportingOverviewSnapshot(metrics: WeeklySummaryMetrics): void {
  try {
    const entry: CachedReportingOverviewSnapshot = {
      version: REPORTING_OVERVIEW_SNAPSHOT_VERSION,
      savedAt: new Date().toISOString(),
      metrics,
    };
    writeScopedStorage(REPORTING_OVERVIEW_SNAPSHOT_CACHE_KEY, JSON.stringify(entry));
  } catch {
    // Ignore storage quota or private-mode failures.
  }
}

export function writeCachedReportingOverviewBrief(entry: CachedReportingOverviewBrief): void {
  try {
    writeScopedStorage(REPORTING_OVERVIEW_BRIEF_CACHE_KEY, JSON.stringify(entry));
  } catch {
    // Ignore storage quota or private-mode failures.
  }
}

const BriefAgentInputSchema = z.object({
  endDate: z.string(),
  metricsPacketJson: z.string(),
  winRatesText: z.string(),
});

type BriefAgentInput = z.infer<typeof BriefAgentInputSchema>;

const reportingOverviewBriefAgent = createPulseAgent<BriefAgentInput, ReportingOverviewBrief>({
  id: "reporting.overview.portfolio-brief",
  label: "Reporting Portfolio Overview Brief",
  category: "decision",
  domain: "reporting",
  reason:
    "Synthesizes portfolio-wide highlights, anomalies, warnings, immediate actions, recommendations, and 1-sentence site callouts from weekly summary metrics.",
  inputSchema: BriefAgentInputSchema,
  outputSchema: ReportingOverviewBriefSchema,
  temperature: 0.2,
  responseFormat: {
    type: "json_schema",
    json_schema: {
      name: "reporting_overview_portfolio_brief",
      strict: true,
      schema: REPORTING_OVERVIEW_BRIEF_JSON_SCHEMA as unknown as Record<string, unknown>,
    },
  },
  buildSystemPrompt: () =>
    [
      "You are a Senior AISEO strategist writing a sharp, client-specific portfolio brief for the Neo Pulse Reporting Hub.",
      "Return ONLY valid JSON matching the schema. No markdown, no em dashes, no filler, no generic SEO textbook advice.",
      "GROUNDING: Every single bullet across ALL four sections (highlights, warnings, immediateActions, recommendations) MUST start with a specific 'Client Name:' from the metrics JSON and tie directly to that client's real numbers, season, or AI visibility gap. Never write generic advice like 'use clear site navigation', 'build firsthand guides', or 'evaluate post-update data'.",
      "Preserve exact site display names (for example Blind Spot, Custom Shades of London, Blind Magic).",
      "HIGHEST-IMPACT SEO/AISEO ONLY (STRICT): NEVER mention form tracking, conversion tracking, key events, GA4 setup, Search Console setup, analytics configuration, or enabling tracking. All tracking and repos are already connected. Prescribe ONLY the highest-impact organic ranking, CTR, content, entity/service-area page, internal linking, GBP, and AI visibility tasks.",
      "Schema is already installed on Neo Digital client sites (sitewide LocalBusiness, Organization, and Service). Do not recommend adding those schema types as a fix.",
      "LOCATION PAGES ALREADY EXIST: Do not recommend creating, publishing, or drafting a city, neighbourhood, or service-area page. Client sites already have those pages. Recommend rewriting or expanding an existing page, or a new blog post that is not a location page.",
      "WARMING PHASE RULE: Never flag clients with warmingPhase true as warnings or anomalies. Note them constructively as warming/ramping.",
      "FIELD RULES:",
      "- headline: 1 crisp sentence (max 140 chars) summarizing overall portfolio momentum with concrete counts or leaders.",
      "- notes: 4 to 6 crisp, meeting-ready executive key points summarizing the whole portfolio (overall momentum, biggest wins, urgent declines, seasonal context, and what account leads should align on in the meeting).",
      "- highlights: 1 to 4 client-specific wins (format 'Client Name: concrete win with exact metric.').",
      "- warnings: 0 to 4 client-specific anomalies, steep drops, or busy-season declines on established clients (format 'Client Name: specific drop/issue with exact metric.'). Return [] if none.",
      "- immediateActions: 1 to 4 highest-impact client-specific SEO/AISEO tasks to execute right now (format 'Client Name: concrete ranking/visibility task tied to their drop or gap.'). Every line must pass EVIDENCE WORTH FOR ACTIONS. Never stop at 'audit' and never mention tracking/setup.",
      "- recommendations: 1 to 4 highest-impact client-specific AISEO growth plays (format 'Client Name: specific AISEO/GEO, entity, content-cluster, or AI visibility task tailored to their metrics.'). Every line must pass EVIDENCE WORTH FOR ACTIONS. Never generic.",
      HIGHLIGHT_FOCUS_EVIDENCE_WORTH_PROMPT,
      GA4_GSC_CHANNEL_SOURCE_PROMPT,
      OPTIMIZATION_ACTION_EVIDENCE_WORTH_PROMPT,
      "- siteCallouts: for every siteId in the metrics packet, return 'fixes' and 'meetingNotes'. For 'fixes' (highest impact first. Every Priority Fix title must pass EVIDENCE WORTH FOR ACTIONS. Ground each title in this site's meaningful numbers: GSC avgPos, GSC clicks vs impressions CTR gap, GA4 sessions, GBP calls/impressions, AI visibility/SOV). COUNT RULE: for declining sites (tone === 'down'), ALWAYS return 3 to 5 distinct fixes (use 4 or 5 when the drop is steep or multiple channels/signals are weak; NEVER stop at 2 for a declining site). For growing, neutral, or warming sites, return 2 to 3 fixes (up to 4 if data warrants it). Never exceed 5 fixes per site. Each fix has ONLY: title (max 96 chars, action-first headline that ALWAYS names at least one specific target page AND the concrete goal, e.g. 'Add FAQ blocks to Homepage & Stuart FL page to lift CTR' or 'Refresh titles on Silhouette & Aria pages for higher CTR', NEVER a generic title without a specific page and goal); route ('neo_mcp' for mechanical on-page edits: title/meta tags, H1, internal links, FAQ block insertion, GBP-linked content; 'creator_studio' for writing new or long-form copy: service-area pages, blog posts, product/service page copy expansions). Detailed steps are generated on demand later when the user opens a fix. Focus ONLY on high-leverage SEO execution. NEVER write 'audit', 'connect', 'configure', 'set up', 'form tracking', 'conversion tracking', 'GSC', 'GA4', or 'key events'. For 'meetingNotes' (write a detailed, authoritative AISEO Meeting Brief from OUR agency perspective using 'we' for our account leads to present in client meetings. WE are the SEO/AISEO experts who already know their products, services, and markets; NEVER ask the client basic questions like 'which products or areas should we prioritize?'): executiveSummary (2 to 3 substantive sentences framing the full account performance story with exact MoM GA4, GSC, GBP, AI visibility, and seasonal context plus our strategic focus); siteHighlights (3 to 5 highlights. Every line must pass EVIDENCE WORTH and CHANNEL SOURCE. Use only meaningful evidence across GA4 sessions, GSC clicks/impressions/avgPos/CTR, local GBP impressions/calls/clicks, AI visibility/SOV, and leads); workAndTasks (2 to 4 detailed bullets explaining the completed tasks from completedTasks if present and the active Priority Fixes we are executing, tying each piece of work to the specific ranking, CTR, local, or AI visibility outcome it drives); nextMonthFocus (2 to 4 concrete, expert next-30-day AISEO priorities we are leading for this account. Every line must pass EVIDENCE WORTH.). Each siteHighlights and nextMonthFocus line is one sentence of at most 96 characters so the client highlights row can show the full line.",
    ].join(" "),
  buildUserPrompt: (input) =>
    [
      `Reporting period ending: ${input.endDate}`,
      "Client metrics JSON (every client, weekly + monthly):",
      input.metricsPacketJson,
      "Agency historical win rates by fix type (use to prioritize highest-ROI fixes first):",
      input.winRatesText,
      "Write the Reporting Portfolio Overview Brief JSON now.",
    ].join("\n"),
});

export async function getOrGenerateReportingOverviewBrief(args: {
  metrics: WeeklySummaryMetrics;
  completedTasksBySite?: Record<string, string[]>;
  forceRefresh?: boolean;
  signal?: AbortSignal;
}): Promise<ReportingOverviewBriefResult> {
  const fingerprint = computeReportingMetricsFingerprint(args.metrics);
  if (!args.forceRefresh) {
    const cached = readCachedReportingOverviewBrief(fingerprint);
    if (cached) {
      return {
        brief: cached.brief,
        fingerprint,
        generatedAt: cached.generatedAt,
        fromCache: true,
      };
    }
  }

  const metricsPacketJson = buildCompactOverviewPacket(args.metrics, args.completedTasksBySite);
  const [baseWinRatesText, portfolioRewards] = await Promise.all([
    fetchWinRatesText(args.signal),
    fetchPortfolioStrategyRewards(1),
  ]);
  const siteNames = Object.fromEntries(args.metrics.clients.map((c) => [c.site.id, c.site.name]));
  const rewardBlock = formatPortfolioStrategyRewardBlock(portfolioRewards, siteNames);
  const winRatesText = [baseWinRatesText, rewardBlock].filter(Boolean).join("\n\n");
  const data = await reportingOverviewBriefAgent.run(
    {
      endDate: args.metrics.endDate,
      metricsPacketJson,
      winRatesText,
    },
    {
      signal: args.signal,
      reasoning: { effort: "low", exclude: true },
    },
  );

  const generatedAt = new Date().toISOString();
  writeCachedReportingOverviewBrief({
    version: 10,
    fingerprint,
    generatedAt,
    brief: data,
  });
  const persisted = await persistReportingOverviewBrief({
    brief: data,
    generatedAt,
    fingerprint,
  });
  if (!persisted.ok) {
    throw new Error(persisted.error || "Could not save the Reporting Overview brief on the Hub.");
  }

  return {
    brief: data,
    fingerprint,
    generatedAt,
    fromCache: false,
  };
}

export const SitePriorityFixesSchema = z.object({
  fixes: z.array(PriorityFixSchema).min(2).max(5),
});

export type SitePriorityFixesResponse = z.infer<typeof SitePriorityFixesSchema>;

export const SITE_PRIORITY_FIXES_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["fixes"],
  properties: {
    fixes: {
      type: "array",
      minItems: 2,
      maxItems: 5,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["title", "route"],
              properties: {
                title: { type: "string", minLength: 1, maxLength: 100 },
                route: { type: "string", enum: ["neo_mcp", "creator_studio"] },
              },
      },
    },
  },
} as const;

const SiteFixesAgentInputSchema = z.object({
  endDate: z.string(),
  siteMetricsJson: z.string(),
  winRatesText: z.string(),
  previousTitles: z.array(z.string()),
  doneTitles: z.array(z.string()),
});

type SiteFixesAgentInput = z.infer<typeof SiteFixesAgentInputSchema>;

const reportingSiteFixesAgent = createPulseAgent<SiteFixesAgentInput, SitePriorityFixesResponse>({
  id: "reporting.overview.site-fixes",
  label: "Reporting Site Priority Fixes",
  category: "decision",
  domain: "reporting",
  reason: "Generates a fresh set of high-impact Priority Fixes for one client site.",
  inputSchema: SiteFixesAgentInputSchema,
  outputSchema: SitePriorityFixesSchema,
  temperature: 0.4,
  responseFormat: {
    type: "json_schema",
    json_schema: {
      name: "reporting_site_priority_fixes",
      strict: true,
      schema: SITE_PRIORITY_FIXES_JSON_SCHEMA as unknown as Record<string, unknown>,
    },
  },
  buildSystemPrompt: () =>
    [
      "You are a Senior AISEO strategist generating a fresh set of high-impact Priority Fixes for ONE client site in the Neo Pulse Reporting Hub.",
      "Return ONLY valid JSON matching the schema. No markdown, no em dashes, no filler, no generic SEO textbook advice.",
      "Preserve the exact client display name from the metrics JSON.",
      "HIGHEST-IMPACT SEO/AISEO ONLY (STRICT): NEVER write 'audit', 'connect', 'configure', 'set up', 'form tracking', 'conversion tracking', 'GSC', 'GA4', or 'key events'.",
      OPTIMIZATION_ACTION_EVIDENCE_WORTH_PROMPT,
      "COUNT RULE: for declining sites (tone === 'declining'), ALWAYS return 3 to 5 distinct fixes (use 4 or 5 when the drop is steep or multiple signals are weak; NEVER stop at 2 for a declining site). For improving, neutral, or warming sites, return 2 to 3 fixes (up to 4 if data warrants it). Never exceed 5 fixes. Every title must still pass EVIDENCE WORTH FOR ACTIONS.",
      "FRESHNESS RULE: Do NOT repeat or paraphrase any title listed under already-shown or completed tasks. Propose distinct, next-best high-leverage organic ranking, CTR, content, entity/service-area page, internal linking, GBP, or AI visibility fixes grounded in this site's meaningful numbers.",
      "Schema is already installed on Neo Digital client sites (sitewide LocalBusiness, Organization, and Service). Do not propose adding those schema types as a fix.",
      "Each fix has ONLY: title (max 96 chars, action-first headline that ALWAYS names at least one specific target page AND the concrete goal, e.g. 'Add FAQ blocks to Homepage & Stuart FL page to lift CTR' or 'Refresh titles on Silhouette & Aria pages for higher CTR', NEVER write a generic title without a specific page and goal); route ('neo_mcp' for ANY change to an existing page: service-area/location pages, product/service pages, home page, title/meta tags, H1, internal links, FAQ block insertion, GBP-linked content; 'creator_studio' ONLY for brand-new blog posts or articles that do not exist yet. Never use 'creator_studio' for existing pages, even when the fix rewrites or expands their copy). City, neighbourhood, and service-area pages already exist. Never title a fix as publishing or creating those pages.",
    ].join(" "),
  buildUserPrompt: (input) =>
    [
      `Reporting period ending: ${input.endDate}`,
      "Client metrics JSON:",
      input.siteMetricsJson,
      "Agency historical win rates by fix type:",
      input.winRatesText,
      input.previousTitles.length > 0
        ? `Already shown fixes (do NOT repeat these; generate fresh tasks):\n${input.previousTitles.map((t) => `- ${t}`).join("\n")}`
        : "",
      input.doneTitles.length > 0
        ? `Completed fixes in Tasks (do NOT repeat these):\n${input.doneTitles.map((t) => `- ${t}`).join("\n")}`
        : "",
      "Return the fresh Priority Fixes JSON for this site now.",
    ]
      .filter(Boolean)
      .join("\n\n"),
});

export function updateCachedSiteMeetingNotes(
  siteId: string,
  meetingNotes: ClientMeetingNotes,
  generatedAt = new Date().toISOString(),
  stub?: { siteName: string; fingerprint: string },
): void {
  const cached = readLatestCachedReportingOverviewBrief();
  if (!cached) {
    if (!stub) {
      throw new Error("Client highlights are not loaded yet.");
    }
    writeCachedReportingOverviewBrief({
      version: 10,
      fingerprint: stub.fingerprint,
      generatedAt,
      brief: {
        headline: `${stub.siteName} highlights`,
        highlights: [],
        warnings: [],
        immediateActions: [],
        recommendations: [],
        siteCallouts: [{ siteId, fixes: [], meetingNotes }],
      },
    });
    return;
  }
  const hasCallout = cached.brief.siteCallouts.some((c) => c.siteId === siteId);
  const nextCallouts = hasCallout
    ? cached.brief.siteCallouts.map((c) => (c.siteId === siteId ? { ...c, meetingNotes } : c))
    : [...cached.brief.siteCallouts, { siteId, fixes: [], meetingNotes }];
  writeCachedReportingOverviewBrief({
    version: 10,
    fingerprint: stub?.fingerprint ?? cached.fingerprint,
    generatedAt,
    brief: { ...cached.brief, siteCallouts: nextCallouts },
  });
}

export function updateCachedSitePriorityFixes(
  metrics: WeeklySummaryMetrics,
  siteId: string,
  fixes: PriorityFix[],
  generatedAt = new Date().toISOString(),
): void {
  const fingerprint = computeReportingMetricsFingerprint(metrics);
  const cached = readCachedReportingOverviewBrief(fingerprint);
  if (!cached) return;
  const hasCallout = cached.brief.siteCallouts.some((c) => c.siteId === siteId);
  const nextCallouts = hasCallout
    ? cached.brief.siteCallouts.map((c) => (c.siteId === siteId ? { ...c, fixes } : c))
    : [...cached.brief.siteCallouts, { siteId, fixes }];
  const nextBrief = { ...cached.brief, siteCallouts: nextCallouts };
  writeCachedReportingOverviewBrief({
    version: 10,
    fingerprint,
    generatedAt,
    brief: nextBrief,
  });
}

export async function refreshSitePriorityFixes(args: {
  metrics: WeeklySummaryMetrics;
  siteId: string;
  previousTitles?: string[];
  doneTitles?: string[];
  keptDoneFixes?: PriorityFix[];
  signal?: AbortSignal;
}): Promise<{ fixes: PriorityFix[]; generatedAt: string }> {
  const cards = baselineClientCards(args.metrics);
  const card = cards.find((c) => c.siteId === args.siteId);
  if (!card) {
    throw new Error(`Site ${args.siteId} not found in reporting metrics.`);
  }
  const keptDone = args.keptDoneFixes ?? [];
  const raw = args.metrics.clients.find((c) => c.site.id === args.siteId);
  const siteMetricsJson = JSON.stringify(buildSiteMetricsEntry(card, raw));
  const [baseWinRatesText, siteRewardSummary] = await Promise.all([
    fetchWinRatesText(args.signal),
    fetchSiteStrategyRewards(1, args.siteId),
  ]);
  const rewardBlock = formatSiteStrategyRewardBlock(siteRewardSummary, card.name);
  const winRatesText = [baseWinRatesText, rewardBlock].filter(Boolean).join("\n\n");
  const data = await reportingSiteFixesAgent.run(
    {
      endDate: args.metrics.endDate,
      siteMetricsJson,
      winRatesText,
      previousTitles: (args.previousTitles ?? []).map((t) => t.trim()).filter(Boolean),
      doneTitles: (args.doneTitles ?? []).map((t) => t.trim()).filter(Boolean),
    },
    {
      signal: args.signal,
      reasoning: { effort: "low", exclude: true },
    },
  );
  const keptKeys = new Set(keptDone.map((f) => f.title.trim().toLowerCase()));
  const remainingSlots = Math.max(0, 5 - keptDone.length);
  const freshFixes = data.fixes
    .filter((f) => !keptKeys.has(f.title.trim().toLowerCase()))
    .slice(0, remainingSlots);
  const mergedFixes = [...keptDone, ...freshFixes];
  const generatedAt = new Date().toISOString();
  updateCachedSitePriorityFixes(args.metrics, args.siteId, mergedFixes, generatedAt);
  const fingerprint = computeReportingMetricsFingerprint(args.metrics);
  const cached = readCachedReportingOverviewBrief(fingerprint);
  if (cached) {
    const persisted = await persistReportingOverviewBrief({
      brief: cached.brief,
      generatedAt,
      fingerprint,
    });
    if (!persisted.ok) {
      throw new Error(persisted.error || "Could not save the Reporting Overview brief on the Hub.");
    }
  }
  return { fixes: mergedFixes, generatedAt };
}
