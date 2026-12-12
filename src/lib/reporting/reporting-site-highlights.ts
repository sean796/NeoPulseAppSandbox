/**
 * Regenerates one client's Highlights & Focus lines from the live metrics packet.
 * The cached overview brief is updated in place so the client report re-reads new copy.
 */

import { z } from "zod";
import { createPulseAgent } from "@/lib/agent-pipeline";
import {
  baselineClientCards,
  type WeeklySummaryMetrics,
} from "@/lib/task-summary-email/task-summary-email-metrics";
import { persistReportingOverviewBrief } from "@/lib/reporting/reporting-overview-share-api";
import { readScopedStorage, writeScopedStorage } from "@/lib/reporting/user-cache-scope";
import {
  buildSiteMetricsEntry,
  ClientMeetingNotesSchema,
  readLatestCachedReportingOverviewBrief,
  updateCachedSiteMeetingNotes,
  type ClientMeetingNotes,
} from "@/lib/reporting/reporting-overview-brief";

const CLIENT_MEETING_NOTES_JSON_SCHEMA = {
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
} as const;

export const HighlightRowNotesSchema = ClientMeetingNotesSchema.extend({
  siteHighlights: z.array(z.string().min(1).max(96)).min(3).max(5),
  nextMonthFocus: z.array(z.string().min(1).max(96)).min(2).max(4),
});

const SiteHighlightsAgentInputSchema = z.object({
  endDate: z.string(),
  siteMetricsJson: z.string(),
  previousLines: z.array(z.string()),
  completedTasks: z.array(z.string()),
});

type SiteHighlightsAgentInput = z.infer<typeof SiteHighlightsAgentInputSchema>;

const reportingSiteHighlightsAgent = createPulseAgent<SiteHighlightsAgentInput, z.infer<typeof HighlightRowNotesSchema>>({
  id: "reporting.overview.site-highlights",
  label: "Reporting Site Highlights Refresh",
  category: "decision",
  domain: "reporting",
  reason: "Regenerates one client's meeting-note highlights and next-month focus so the Highlights panel can show a new set.",
  inputSchema: SiteHighlightsAgentInputSchema,
  outputSchema: HighlightRowNotesSchema,
  temperature: 0.5,
  responseFormat: {
    type: "json_schema",
    json_schema: {
      name: "reporting_site_highlights_refresh",
      strict: true,
      schema: CLIENT_MEETING_NOTES_JSON_SCHEMA as unknown as Record<string, unknown>,
    },
  },
  buildSystemPrompt: () =>
    [
      "You are a Senior AISEO strategist rewriting one client's meeting notes for the Neo Pulse client report.",
      "Return ONLY valid JSON matching the schema. No markdown, no em dashes, no filler.",
      "Preserve the exact client display name from the metrics JSON.",
      "GROUNDING: every highlight and focus line must cite this site's real numbers, season, or AI visibility. Never invent a metric.",
      "RECENT WEEK: siteHighlights[0] must start with 'Last 7 days' and compare gsc.clicks7d with gsc.clicks7dPrior using gsc.clicks7dPct (search clicks, not sessions). Cite both click counts when both exist. If clicks7dPrior is null, state the 7-day click count and that there is no prior week.",
      "The other siteHighlights stay on the monthly picture: organic sessions, search clicks, impressions, average position, CTR, GBP impressions, calls, clicks, AI visibility, and leads.",
      "nextMonthFocus: 2 to 4 concrete next-30-day AISEO priorities we are leading. Name the page or query when the metrics support it.",
      "ROW LENGTH: each siteHighlights and nextMonthFocus line is one sentence of at most 96 characters. Keep the metric and the point. Do not write a second clause that would clip on one highlights row.",
      "workAndTasks: 2 to 4 bullets on completed work and the ranking, CTR, local, or AI visibility outcome it drives. Use the completed task titles when they are provided.",
      "executiveSummary: 2 to 3 sentences framing this account with exact MoM numbers.",
      "FRESHNESS: write a new set. Do not repeat or paraphrase any line listed as already shown. Change the angle, the metric mix, and the next-month priorities while staying grounded in the same metrics.",
      "NEVER mention form tracking, conversion tracking, key events, analytics setup, or adding LocalBusiness, Organization, or Service schema. Location and service-area pages already exist.",
    ].join(" "),
  buildUserPrompt: (input) =>
    [
      `Reporting period ending: ${input.endDate}`,
      "Client metrics JSON:",
      input.siteMetricsJson,
      input.previousLines.length > 0
        ? `Already shown highlights and focus lines (do NOT repeat these):\n${input.previousLines.map((line) => `- ${line}`).join("\n")}`
        : "",
      input.completedTasks.length > 0
        ? `Completed tasks:\n${input.completedTasks.map((title) => `- ${title}`).join("\n")}`
        : "",
      "Return the fresh meeting notes JSON for this site now.",
    ]
      .filter(Boolean)
      .join("\n\n"),
});

function visibleStoryLines(notes: ClientMeetingNotes): string[] {
  return [...notes.siteHighlights, ...notes.nextMonthFocus].filter(
    (line) => !line.trim().toLowerCase().startsWith("last 7 days"),
  );
}

const PINNED_HIGHLIGHTS_CACHE_KEY = "neo-pulse-reporting-pinned-highlights:v1";

function lineKey(line: string): string {
  return line.trim().toLowerCase();
}

export function readPinnedHighlightLines(siteId: string): string[] {
  try {
    const raw = readScopedStorage(PINNED_HIGHLIGHTS_CACHE_KEY);
    if (!raw) return [];
    const valid = z.record(z.string(), z.array(z.string())).safeParse(JSON.parse(raw));
    if (!valid.success) return [];
    return (valid.data[siteId] ?? []).map((line) => line.trim()).filter(Boolean);
  } catch {
    return [];
  }
}

export function writePinnedHighlightLines(siteId: string, lines: string[]): void {
  try {
    const raw = readScopedStorage(PINNED_HIGHLIGHTS_CACHE_KEY);
    const parsed = raw ? z.record(z.string(), z.array(z.string())).safeParse(JSON.parse(raw)) : null;
    const current = parsed?.success ? parsed.data : {};
    writeScopedStorage(
      PINNED_HIGHLIGHTS_CACHE_KEY,
      JSON.stringify({
        ...current,
        [siteId]: lines.map((line) => line.trim()).filter(Boolean),
      }),
    );
  } catch {
    // Ignore storage quota or private-mode failures.
  }
}

/** Keep pinned lines first so the visible slice cannot drop them, then fill from the new set. */
export function keepPinnedHighlightLines(
  previous: string[],
  next: string[],
  pinnedLines: string[],
  minItems: number,
  maxItems: number,
): string[] {
  const pinned = new Set(pinnedLines.map(lineKey));
  const kept = previous.filter((line) => pinned.has(lineKey(line)));
  const seen = new Set(kept.map(lineKey));
  const filled = [...kept];
  for (const line of next) {
    const key = lineKey(line);
    if (!key || seen.has(key)) continue;
    filled.push(line);
    seen.add(key);
    if (filled.length >= maxItems) break;
  }
  if (filled.length < minItems) {
    for (const line of previous) {
      const key = lineKey(line);
      if (!key || seen.has(key)) continue;
      filled.push(line);
      seen.add(key);
      if (filled.length >= minItems) break;
    }
  }
  return filled.slice(0, maxItems);
}

export function mergePinnedMeetingNotes(
  previous: ClientMeetingNotes,
  next: ClientMeetingNotes,
  pinnedLines: string[],
): ClientMeetingNotes {
  return {
    ...next,
    siteHighlights: keepPinnedHighlightLines(previous.siteHighlights, next.siteHighlights, pinnedLines, 3, 5),
    nextMonthFocus: keepPinnedHighlightLines(previous.nextMonthFocus, next.nextMonthFocus, pinnedLines, 2, 4),
  };
}

export async function refreshSiteHighlights(args: {
  metrics: WeeklySummaryMetrics;
  siteId: string;
  previousLines?: string[];
  completedTasks?: string[];
  signal?: AbortSignal;
}): Promise<{ meetingNotes: ClientMeetingNotes; generatedAt: string }> {
  const cards = baselineClientCards(args.metrics);
  const card = cards.find((c) => c.siteId === args.siteId);
  if (!card) {
    throw new Error(`Site ${args.siteId} not found in reporting metrics.`);
  }
  const raw = args.metrics.clients.find((c) => c.site.id === args.siteId);
  const previousLines = (args.previousLines ?? []).map((line) => line.trim()).filter(Boolean);
  const pinnedLines = readPinnedHighlightLines(args.siteId);
  const previousNotes = readLatestCachedReportingOverviewBrief()?.brief.siteCallouts.find(
    (callout) => callout.siteId === args.siteId,
  )?.meetingNotes;
  const pinnedKeys = new Set(pinnedLines.map(lineKey));
  const replaceable = previousLines.filter((line) => !pinnedKeys.has(lineKey(line)));
  if (previousNotes && previousLines.length > 0 && replaceable.length === 0) {
    return {
      meetingNotes: previousNotes,
      generatedAt: readLatestCachedReportingOverviewBrief()?.generatedAt ?? new Date().toISOString(),
    };
  }
  const generated = await reportingSiteHighlightsAgent.run(
    {
      endDate: args.metrics.endDate,
      siteMetricsJson: JSON.stringify(buildSiteMetricsEntry(card, raw)),
      previousLines,
      completedTasks: (args.completedTasks ?? []).map((title) => title.trim()).filter(Boolean),
    },
    {
      signal: args.signal,
      reasoning: { effort: "low", exclude: true },
    },
  );
  const previousKeys = new Set(
    replaceable
      .filter((line) => !line.toLowerCase().startsWith("last 7 days"))
      .map((line) => line.toLowerCase()),
  );
  const changed = visibleStoryLines(generated).some((line) => !previousKeys.has(line.trim().toLowerCase()));
  if (previousKeys.size > 0 && !changed) {
    throw new Error("Refresh returned the same highlights.");
  }
  const meetingNotes = previousNotes
    ? mergePinnedMeetingNotes(previousNotes, generated, pinnedLines)
    : generated;
  const generatedAt = new Date().toISOString();
  updateCachedSiteMeetingNotes(args.siteId, meetingNotes, generatedAt);
  const cached = readLatestCachedReportingOverviewBrief();
  if (!cached) {
    throw new Error("Client highlights are not loaded yet.");
  }
  const persisted = await persistReportingOverviewBrief({
    brief: cached.brief,
    generatedAt,
    fingerprint: cached.fingerprint,
  });
  if (!persisted.ok) {
    throw new Error(persisted.error || "Could not save the Reporting Overview brief on the Hub.");
  }
  return { meetingNotes, generatedAt };
}
