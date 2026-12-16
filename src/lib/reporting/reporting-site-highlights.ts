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
  fetchHighlightWorkEvidence,
  formatHighlightWorkEvidenceText,
  highlightFocusNeedsWorkEvidence,
} from "@/lib/reporting/reporting-highlight-work-evidence";
import {
  buildSiteMetricsEntry,
  ClientMeetingNotesSchema,
  computeReportingMetricsFingerprint,
  GA4_GSC_CHANNEL_SOURCE_PROMPT,
  HIGHLIGHT_FOCUS_EVIDENCE_WORTH_PROMPT,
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

export const HIGHLIGHT_CATEGORY_IDS = [
  "all",
  "gsc",
  "ga4",
  "ai",
  "gscClicks",
  "impressions",
  "calls",
  "mapsViews",
  "leads",
  "position",
  "ctr",
  "multimedia",
  "schema",
] as const;

export type HighlightCategoryId = (typeof HIGHLIGHT_CATEGORY_IDS)[number];

export const HIGHLIGHT_CATEGORY_LABELS: Record<HighlightCategoryId, string> = {
  all: "All",
  gsc: "GSC",
  ga4: "GA4",
  ai: "AI",
  gscClicks: "GSC clicks",
  impressions: "Impressions",
  calls: "Calls",
  mapsViews: "Maps views",
  leads: "Leads",
  position: "Position",
  ctr: "CTR",
  multimedia: "Multimedia",
  schema: "Schema",
};

const HIGHLIGHT_CATEGORY_ID_SET = new Set<string>(HIGHLIGHT_CATEGORY_IDS);

export function normalizeHighlightCategoryFocus(raw: unknown): HighlightCategoryId[] {
  if (!Array.isArray(raw)) return ["all"];
  const picked = [...new Set(raw.map((item) => String(item).trim()).filter((id) => HIGHLIGHT_CATEGORY_ID_SET.has(id)))] as HighlightCategoryId[];
  const categories = picked.filter((id) => id !== "all");
  if (categories.length === 0) return ["all"];
  return categories.slice().sort();
}

export function highlightCategoryFocusKey(raw: unknown): string {
  return normalizeHighlightCategoryFocus(raw).join(",");
}

export function toggleHighlightCategoryFocus(
  current: unknown,
  clicked: string,
): HighlightCategoryId[] {
  if (clicked === "all") return ["all"];
  const id = HIGHLIGHT_CATEGORY_ID_SET.has(clicked) ? (clicked as HighlightCategoryId) : null;
  if (!id) return normalizeHighlightCategoryFocus(current);
  const selected = new Set(
    normalizeHighlightCategoryFocus(current).filter(
      (item): item is Exclude<HighlightCategoryId, "all"> => item !== "all",
    ),
  );
  if (selected.has(id)) selected.delete(id);
  else selected.add(id);
  return normalizeHighlightCategoryFocus([...selected]);
}

export function highlightCategoryFocusTriggerLabel(raw: unknown): string {
  const focus = normalizeHighlightCategoryFocus(raw);
  if (focus.includes("all")) return "All";
  const ordered = HIGHLIGHT_CATEGORY_IDS.filter((id) => focus.includes(id));
  const first = ordered[0];
  if (!first) return "All";
  const extra = ordered.length - 1;
  const label = HIGHLIGHT_CATEGORY_LABELS[first];
  return extra > 0 ? `${label} +${extra}` : label;
}

export function buildSiteHighlightsCategoryFocusPrompt(categoryFocus: unknown): string {
  const focus = normalizeHighlightCategoryFocus(categoryFocus);
  if (focus.includes("all")) {
    return "Category focus: All. Keep the mixed strongest-evidence rule across GSC, GA4, AI, GSC clicks, impressions, position, CTR, calls, Maps views, leads, multimedia, and schema. Multimedia means images, galleries, and this client's own on-site videos. Schema means page-level markup such as FAQ, Product, Article, HowTo, or VideoObject. Never invent video views, image counts, schema coverage, or rich-result counts. Never recommend third-party video embeds. Do not recommend adding LocalBusiness, Organization, or Service schema.";
  }
  const labels = focus.map((id) => HIGHLIGHT_CATEGORY_LABELS[id]).join(", ");
  const extras: string[] = [];
  if (focus.includes("multimedia")) {
    extras.push(
      "Multimedia means images, galleries, and this client's own on-site videos. Every siteHighlights and nextMonthFocus line must write one page-specific observation: this listed media fact, on this listed page, produced this listed GSC or GA4 result. Matching a video or gallery label to a traffic number is not enough. Do not paste a general multimedia slogan onto a page. A traffic line with no media fact is not a Multimedia highlight. The client metrics JSON is identity and period only. Do not write sitewide last-7-days clicks, GBP calls, AI visibility, or total GA4 sessions. Keep every line at most 96 characters. If a page path is long, name that path and drop extra clauses. Never invent video views or image counts. Never recommend third-party video embeds.",
    );
  }
  if (focus.includes("schema")) {
    extras.push(
      "Schema means page-level markup such as FAQ, Product, Article, HowTo, or VideoObject. Every siteHighlights and nextMonthFocus line must write one page-specific observation: this listed schema type on this listed page produced this listed GSC or GA4 result, or this page's listed schema gap is why that page result looks the way it does. Matching FAQPage or VideoObject to a click count is not enough. Do not paste a general schema slogan, and do not recommend a schema type the packet did not already show on that page. A traffic line with no schema observation is not a Schema highlight. The client metrics JSON is identity and period only. Do not write sitewide last-7-days clicks, GBP calls, AI visibility, or total GA4 sessions. Keep every line at most 96 characters. If a page path is long, name that path and drop extra clauses. Never invent schema coverage or rich-result counts. Do not recommend adding LocalBusiness, Organization, or Service schema.",
    );
  }
  return `Category focus: ${labels}. Every siteHighlights and nextMonthFocus line must stay on these categories only. CATEGORY GOAL: think why. Every line must say what the selected category fact caused or explains on that page, then the matching stat. Matching a label to a number is not enough. Do not hardcode a general insight. Write the specific observation from this packet. Still pass EVIDENCE WORTH and CHANNEL SOURCE. Name GA4 sessions vs GSC clicks when those channels are in the focus. Do not write lines about other channels.${extras.length > 0 ? ` ${extras.join(" ")}` : ""}`;
}

export function buildSiteHighlightsMetricsJson(
  card: ReturnType<typeof baselineClientCards>[number],
  raw: WeeklySummaryMetrics["clients"][number] | undefined,
  categoryFocus: unknown,
): string {
  if (highlightFocusNeedsWorkEvidence(normalizeHighlightCategoryFocus(categoryFocus))) {
    return JSON.stringify({
      siteId: card.siteId,
      name: card.name,
      season: card.metrics.seasonLabel,
      month: card.metrics.monthLabel,
      priorMonth: card.metrics.priorMonthLabel,
    });
  }
  return JSON.stringify(buildSiteMetricsEntry(card, raw));
}

export function highlightRefreshParseError(err: unknown): Error {
  if (err instanceof z.ZodError) {
    const tooLong = err.issues.some(
      (issue) => issue.code === "too_big" && issue.type === "string" && issue.maximum === 96,
    );
    if (tooLong) {
      return new Error("A highlight line was longer than 96 characters.");
    }
    return new Error("Highlight refresh returned notes that did not match the required shape.");
  }
  return err instanceof Error ? err : new Error("Could not refresh highlights.");
}

const SiteHighlightsAgentInputSchema = z.object({
  endDate: z.string(),
  siteMetricsJson: z.string(),
  previousLines: z.array(z.string()),
  completedTasks: z.array(z.string()),
  categoryFocus: z.array(z.string()),
  workEvidenceText: z.string(),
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
  // Short JSON notes only. Do not reserve 200k completion tokens (OpenRouter 402s that hold).
  maxTokens: 4096,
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
      "GROUNDING: every highlight and focus line must cite this site's real numbers, season, or AI visibility. Never invent a metric. When the user message includes work evidence, the client metrics JSON is identity and period only. Cite only those named pages and those page stats.",
      HIGHLIGHT_FOCUS_EVIDENCE_WORTH_PROMPT,
      GA4_GSC_CHANNEL_SOURCE_PROMPT,
      "siteHighlights: 3 to 5 lines. Every line must pass EVIDENCE WORTH and CHANNEL SOURCE. Stay on the strongest meaningful evidence: GA4 sessions, GSC clicks, impressions, average position, CTR, GBP impressions, calls, clicks, AI visibility, leads, multimedia, and schema. Multimedia is this client's own images, galleries, and on-site videos. Schema is page-level FAQ, Product, Article, HowTo, or VideoObject markup. Never invent video views, image counts, schema coverage, or rich-result counts.",
      "nextMonthFocus: 2 to 4 concrete next-30-day AISEO priorities we are leading. Every line must pass EVIDENCE WORTH and CHANNEL SOURCE. Name the page or query when the metrics support it.",
      "ROW LENGTH: each siteHighlights and nextMonthFocus line is one sentence of at most 96 characters. Keep the metric and the point. Do not write a second clause that would clip on one highlights row. If a page path is long, name that path and drop extra clauses so the line still fits.",
      "workAndTasks: 2 to 4 bullets on completed work and the ranking, CTR, local, or AI visibility outcome it drives. Use the completed task titles when they are provided.",
      "executiveSummary: 2 to 3 sentences framing this account. When work evidence is absent, keep exact MoM GA4 sessions and GSC clicks separate. When work evidence is present, frame the listed page set with those page totals.",
      "FRESHNESS: write a new set. Do not repeat or paraphrase any line listed as already shown. Change the angle, the metric mix, and the next-month priorities while staying grounded in the same metrics.",
      "CATEGORY FOCUS: follow the category focus block in the user message. If the focus is All, keep the mixed strongest-evidence rule. If one or more categories are selected, every siteHighlights and nextMonthFocus line must stay on those categories only, think why, and write the specific observation from that category fact and the matching stat. Matching a label to a number is not enough. Do not hardcode a general insight. If Multimedia or Schema is selected, every siteHighlights and nextMonthFocus line must say what the listed media or schema fact on that listed page produced, using a number from that packet. Do not write sitewide last-7-days clicks, GBP calls, AI visibility, or total GA4 sessions for those categories. Do not repeat the same metric fact on two lines.",
      "NEVER mention form tracking, conversion tracking, key events, analytics setup, or adding LocalBusiness, Organization, or Service schema. Location and service-area pages already exist.",
    ].join(" "),
  buildUserPrompt: (input) =>
    [
      `Reporting period ending: ${input.endDate}`,
      "Client metrics JSON:",
      input.siteMetricsJson,
      buildSiteHighlightsCategoryFocusPrompt(input.categoryFocus),
      input.workEvidenceText,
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
const HIGHLIGHT_CATEGORY_FOCUS_KEY = "neo-pulse-reporting-highlight-category-focus:v1";
const HIGHLIGHT_FOCUS_NOTES_KEY = "neo-pulse-reporting-highlight-focus-notes:v5";

const HighlightFocusNotesEntrySchema = z.object({
  meetingNotes: ClientMeetingNotesSchema,
  generatedAt: z.string(),
});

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

export function readHighlightCategoryFocus(siteId: string): HighlightCategoryId[] {
  try {
    const raw = readScopedStorage(HIGHLIGHT_CATEGORY_FOCUS_KEY);
    if (!raw) return ["all"];
    const valid = z.record(z.string(), z.array(z.string())).safeParse(JSON.parse(raw));
    if (!valid.success) return ["all"];
    return normalizeHighlightCategoryFocus(valid.data[siteId]);
  } catch {
    return ["all"];
  }
}

export function writeHighlightCategoryFocus(siteId: string, categoryFocus: unknown): void {
  try {
    const raw = readScopedStorage(HIGHLIGHT_CATEGORY_FOCUS_KEY);
    const parsed = raw ? z.record(z.string(), z.array(z.string())).safeParse(JSON.parse(raw)) : null;
    const current = parsed?.success ? parsed.data : {};
    writeScopedStorage(
      HIGHLIGHT_CATEGORY_FOCUS_KEY,
      JSON.stringify({
        ...current,
        [siteId]: normalizeHighlightCategoryFocus(categoryFocus),
      }),
    );
  } catch {
    // Ignore storage quota or private-mode failures.
  }
}

function highlightFocusNotesCacheId(siteId: string, fingerprint: string, categoryFocus: unknown): string {
  return `${siteId}:${fingerprint}:${highlightCategoryFocusKey(categoryFocus)}`;
}

export function hasCachedHighlightFocusNotesForSite(siteId: string, fingerprint: string): boolean {
  try {
    const raw = readScopedStorage(HIGHLIGHT_FOCUS_NOTES_KEY);
    if (!raw) return false;
    const parsed = z.record(z.string(), HighlightFocusNotesEntrySchema).safeParse(JSON.parse(raw));
    if (!parsed.success) return false;
    const prefix = `${siteId}:${fingerprint}:`;
    return Object.keys(parsed.data).some((key) => key.startsWith(prefix));
  } catch {
    return false;
  }
}

export function readCachedHighlightFocusNotes(
  siteId: string,
  fingerprint: string,
  categoryFocus: unknown,
): { meetingNotes: ClientMeetingNotes; generatedAt: string } | null {
  try {
    const raw = readScopedStorage(HIGHLIGHT_FOCUS_NOTES_KEY);
    if (!raw) return null;
    const parsed = z.record(z.string(), HighlightFocusNotesEntrySchema).safeParse(JSON.parse(raw));
    if (!parsed.success) return null;
    return parsed.data[highlightFocusNotesCacheId(siteId, fingerprint, categoryFocus)] ?? null;
  } catch {
    return null;
  }
}

export function writeCachedHighlightFocusNotes(
  siteId: string,
  fingerprint: string,
  categoryFocus: unknown,
  meetingNotes: ClientMeetingNotes,
  generatedAt: string,
): void {
  try {
    const raw = readScopedStorage(HIGHLIGHT_FOCUS_NOTES_KEY);
    const parsed = raw
      ? z.record(z.string(), HighlightFocusNotesEntrySchema).safeParse(JSON.parse(raw))
      : null;
    const current = parsed?.success ? parsed.data : {};
    writeScopedStorage(
      HIGHLIGHT_FOCUS_NOTES_KEY,
      JSON.stringify({
        ...current,
        [highlightFocusNotesCacheId(siteId, fingerprint, categoryFocus)]: { meetingNotes, generatedAt },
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
  categoryFocus?: string[];
  signal?: AbortSignal;
}): Promise<{ meetingNotes: ClientMeetingNotes; generatedAt: string }> {
  const cards = baselineClientCards(args.metrics);
  const card = cards.find((c) => c.siteId === args.siteId);
  if (!card) {
    throw new Error(`Site ${args.siteId} not found in reporting metrics.`);
  }
  const raw = args.metrics.clients.find((c) => c.site.id === args.siteId);
  const categoryFocus = normalizeHighlightCategoryFocus(args.categoryFocus);
  const fingerprint = computeReportingMetricsFingerprint(args.metrics);
  const previousLines = (args.previousLines ?? []).map((line) => line.trim()).filter(Boolean);
  const pinnedLines = readPinnedHighlightLines(args.siteId);
  const cachedCategoryNotes = readCachedHighlightFocusNotes(args.siteId, fingerprint, categoryFocus);
  const previousNotes =
    cachedCategoryNotes?.meetingNotes ??
    (categoryFocus.includes("all")
      ? readLatestCachedReportingOverviewBrief()?.brief.siteCallouts.find(
          (callout) => callout.siteId === args.siteId,
        )?.meetingNotes
      : undefined);
  const pinnedKeys = new Set(pinnedLines.map(lineKey));
  const replaceable = previousLines.filter((line) => !pinnedKeys.has(lineKey(line)));
  if (previousNotes && previousLines.length > 0 && replaceable.length === 0) {
    return {
      meetingNotes: previousNotes,
      generatedAt:
        cachedCategoryNotes?.generatedAt ??
        readLatestCachedReportingOverviewBrief()?.generatedAt ??
        new Date().toISOString(),
    };
  }
  const workEvidenceText = highlightFocusNeedsWorkEvidence(categoryFocus)
    ? formatHighlightWorkEvidenceText(
        await fetchHighlightWorkEvidence(args.siteId, categoryFocus, args.signal),
        categoryFocus,
      )
    : "";
  let generated: ClientMeetingNotes;
  try {
    generated = await reportingSiteHighlightsAgent.run(
      {
        endDate: args.metrics.endDate,
        siteMetricsJson: buildSiteHighlightsMetricsJson(card, raw, categoryFocus),
        previousLines,
        completedTasks: (args.completedTasks ?? []).map((title) => title.trim()).filter(Boolean),
        categoryFocus,
        workEvidenceText,
      },
      {
        signal: args.signal,
        reasoning: { effort: "low", exclude: true },
      },
    );
  } catch (err) {
    throw highlightRefreshParseError(err);
  }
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
  writeCachedHighlightFocusNotes(args.siteId, fingerprint, categoryFocus, meetingNotes, generatedAt);
  updateCachedSiteMeetingNotes(args.siteId, meetingNotes, generatedAt, {
    siteName: card.name,
    fingerprint,
  });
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
