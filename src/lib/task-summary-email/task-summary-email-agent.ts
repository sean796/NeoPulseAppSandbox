/**
 * OpenRouter weekly summary writer: grounded JSON draft from task source packet.
 */

import { z } from "zod";
import { createPulseAgent } from "@/lib/agent-pipeline";
import {
  makeListItem,
  type TaskSummaryChangelogEntry,
  type TaskSummaryClientCard,
  type TaskSummaryEmailDraft,
  type TaskSummaryHighlightTone,
  type TaskSummarySourcePacket,
} from "@/lib/task-summary-email/task-summary-email-types";
import { buildBaselineTaskSummaryDraft } from "@/lib/task-summary-email/task-summary-email-sources";
import {
  metricsPacketForPrompt,
  type WeeklySummaryMetrics,
} from "@/lib/task-summary-email/task-summary-email-metrics";

export const TaskSummaryEmailModelSchema = z.object({
  subject: z.string().min(1),
  reportHeading: z.string().min(1),
  executiveGoogleNews: z.string().max(200),
  rollupLine: z.string(),
  weeklyHighlights: z.array(z.string().min(1).max(180)).min(1).max(4),
  monthlyHighlights: z.array(z.string().min(1).max(180)).min(1).max(4),
  anomalies: z.array(z.string().min(1).max(180)).max(6),
  clientCards: z.array(
    z.object({
      siteId: z.string().min(1),
      tone: z.enum(["improving", "warming", "neutral", "declining"]),
      subtitle: z.string().max(90),
      callout: z.string().min(1).max(220),
    }),
  ),
  lookingAtNext: z.array(z.string().min(1).max(140)).max(3),
  waitingOnYou: z.array(z.string()),
  seoUpdates: z.array(z.string().min(1).max(180)).max(3),
  footerText: z.string(),
});

export type TaskSummaryEmailAgentOutput = z.infer<typeof TaskSummaryEmailModelSchema>;

/** Keep the mail subject short. Code owns the title shape. */
export function shortWeeklySubject(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "Neo Digital Weekly";
  const first = trimmed.split(/[:·|]/)[0]?.trim() || "Neo Digital Weekly";
  const words = first.split(/\s+/).filter(Boolean).slice(0, 4);
  const compact = words.join(" ");
  return compact.length > 0 ? compact : "Neo Digital Weekly";
}

/** OpenRouter structured-output schema. Array fields must stay arrays (never a single string). */
export const TASK_SUMMARY_EMAIL_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "subject",
    "reportHeading",
    "executiveGoogleNews",
    "rollupLine",
    "weeklyHighlights",
    "monthlyHighlights",
    "anomalies",
    "clientCards",
    "lookingAtNext",
    "waitingOnYou",
    "seoUpdates",
    "footerText",
  ],
  properties: {
    subject: { type: "string", minLength: 1 },
    reportHeading: { type: "string", minLength: 1 },
    executiveGoogleNews: { type: "string", maxLength: 200 },
    rollupLine: { type: "string" },
    weeklyHighlights: {
      type: "array",
      minItems: 1,
      maxItems: 4,
      items: { type: "string", minLength: 1, maxLength: 180 },
    },
    monthlyHighlights: {
      type: "array",
      minItems: 1,
      maxItems: 4,
      items: { type: "string", minLength: 1, maxLength: 180 },
    },
    anomalies: {
      type: "array",
      maxItems: 6,
      items: { type: "string", minLength: 1, maxLength: 180 },
    },
    clientCards: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["siteId", "tone", "subtitle", "callout"],
        properties: {
          siteId: { type: "string", minLength: 1 },
          tone: { type: "string", enum: ["improving", "warming", "neutral", "declining"] },
          subtitle: { type: "string", maxLength: 90 },
          callout: { type: "string", minLength: 1, maxLength: 220 },
        },
      },
    },
    lookingAtNext: {
      type: "array",
      maxItems: 3,
      items: { type: "string", minLength: 1, maxLength: 140 },
    },
    waitingOnYou: { type: "array", items: { type: "string" } },
    seoUpdates: {
      type: "array",
      maxItems: 3,
      items: { type: "string", minLength: 1, maxLength: 180 },
    },
    footerText: { type: "string" },
  },
} as const;

export const TASK_SUMMARY_EMAIL_RESPONSE_FORMAT = {
  type: "json_schema" as const,
  json_schema: {
    name: "neo_digital_weekly_task_summary",
    strict: true,
    schema: TASK_SUMMARY_EMAIL_JSON_SCHEMA,
  },
};

function formatSummarySchemaError(err: z.ZodError): string {
  const parts = err.issues.slice(0, 4).map((issue) => {
    const path = issue.path.length > 0 ? issue.path.join(".") : "root";
    return `${path}: ${issue.message}`;
  });
  return `Summary JSON shape invalid (${parts.join("; ")}).`;
}

const TaskSummaryEmailAgentInputSchema = z.object({
  packetJson: z.string().min(2),
  metricsPacketJson: z.string().min(2),
  dateRangeLabel: z.string().min(1),
  seoUpdateNewsletterJson: z.string().optional(),
  changelogJson: z.string().optional(),
});

function mapStrings(items: string[], prefix: string) {
  return items
    .map((text) => text.trim())
    .filter(Boolean)
    .map((text, index) => makeListItem(text, `${prefix}-${index}`));
}

import { sortClientCardsByTone } from "@/lib/task-summary-email/task-summary-email-card-html";

/** Tone, metrics, and Done stay from the baseline; the model supplies subtitle and callout per siteId. */
function mergeClientCards(
  baseline: TaskSummaryClientCard[],
  modelCards: TaskSummaryEmailAgentOutput["clientCards"],
): TaskSummaryClientCard[] {
  const bySite = new Map(modelCards.map((card) => [card.siteId, card]));
  const missing = baseline.filter((card) => !bySite.has(card.siteId)).map((card) => card.name);
  if (missing.length > 0) {
    throw new Error(`Summary JSON is missing client cards for: ${missing.join(", ")}.`);
  }
  return sortClientCardsByTone(
    baseline.map((card) => {
      const ai = bySite.get(card.siteId)!;
      return {
        ...card,
        // Monthly GA4 organic sessions +/-15% margin owns tone; model never overrides it.
        tone: card.tone,
        subtitle: ai.subtitle.trim(),
        callout: ai.callout.trim(),
        metrics: card.metrics,
        doneTasks: card.doneTasks,
        openTasks: card.openTasks ?? [],
      };
    }),
  );
}

export function applyAgentDraftToBaseline(
  baseline: TaskSummaryEmailDraft,
  model: TaskSummaryEmailAgentOutput,
): TaskSummaryEmailDraft {
  return {
    ...baseline,
    weeklyHighlights: mapStrings(model.weeklyHighlights, "ai-week"),
    monthlyHighlights: mapStrings(model.monthlyHighlights, "ai-month"),
    anomalies: mapStrings(model.anomalies, "ai-anomaly"),
    clientCards: mergeClientCards(baseline.clientCards, model.clientCards),
    subject: shortWeeklySubject(model.subject.trim() || baseline.subject),
    reportHeading: "Finger On The Pulse",
    executiveHeadline: "",
    executiveSummary: [],
    executiveDocs: [],
    executiveGoogleNews: "",
    rollupLine: "",
    lookingAtNext: mapStrings(model.lookingAtNext, "ai-next"),
    waitingOnYou: mapStrings(model.waitingOnYou, "ai-wait"),
    seoUpdates: mapStrings(model.seoUpdates, "ai-seo"),
    footerText: model.footerText.trim() || baseline.footerText,
  };
}

function packetForPrompt(packet: TaskSummarySourcePacket) {
  return {
    dateRangeLabel: packet.dateRangeLabel,
    rangeStartIso: packet.rangeStartIso,
    rangeEndIso: packet.rangeEndIso,
    uniqueCompletedCount: packet.completedInPeriod.length,
    bySite: packet.bySite.map((site) => ({
      siteId: site.siteId,
      siteName: site.siteName,
      completedInPeriod: site.completedInPeriod.map((task) => ({
        title: task.title,
        status: task.status,
        completedAt: task.completedAt,
        dueDate: task.dueDate,
        description: task.description,
        stepSummary: task.stepSummary ?? "",
        siteIds: task.siteIds ?? (task.siteId ? [task.siteId] : []),
        siteNames: task.siteNames ?? (task.siteName ? [task.siteName] : []),
      })),
      activeInHand: site.activeInHand.map((task) => ({
        title: task.title,
        status: task.status,
        dueDate: task.dueDate,
        description: task.description,
        stepSummary: task.stepSummary ?? "",
        siteIds: task.siteIds ?? (task.siteId ? [task.siteId] : []),
        siteNames: task.siteNames ?? (task.siteName ? [task.siteName] : []),
      })),
    })),
    crossAccount: {
      completedInPeriod: packet.crossAccount.completedInPeriod.map((task) => ({
        title: task.title,
        status: task.status,
        completedAt: task.completedAt,
        dueDate: task.dueDate,
        description: task.description,
        siteIds: task.siteIds ?? [],
        siteNames: task.siteNames ?? [],
      })),
      activeInHand: packet.crossAccount.activeInHand.map((task) => ({
        title: task.title,
        status: task.status,
        dueDate: task.dueDate,
        description: task.description,
        siteIds: task.siteIds ?? [],
        siteNames: task.siteNames ?? [],
      })),
    },
  };
}

export const taskSummaryEmailAgent = createPulseAgent({
  id: "reporting.tasks.weekly-summary-email",
  label: "Weekly Task Summary Email Writer",
  category: "blog",
  domain: "reporting",
  reason:
    "Turns White Label organic metrics for every client plus completed Manager Tasks into a grounded Neo Digital Weekly JSON draft with compact client cards, highlights, and anomalies.",
  temperature: 0.45,
  responseFormat: TASK_SUMMARY_EMAIL_RESPONSE_FORMAT,
  inputSchema: TaskSummaryEmailAgentInputSchema,
  outputSchema: TaskSummaryEmailModelSchema,
  buildSystemPrompt: () =>
    [
      "ROLE: You are a Senior AISEO strategist reporting weekly completed work to agency leadership and partners. Voice: crisp, executive, outcome-first, search-impact aware. Not a ticket dump and never a raw bulletin paste.",
      "Return one JSON object only with keys: subject, reportHeading, executiveGoogleNews, rollupLine, weeklyHighlights, monthlyHighlights, anomalies, clientCards, lookingAtNext, waitingOnYou, seoUpdates, footerText.",
      "METRICS CONTRACT (mandatory): The Client metrics JSON holds every client's organic numbers from GitHub (neo-pulse-seo-data) for the weekly 7-day window and for the last full calendar month compared month-over-month against the previous full calendar month (e.g. Nov vs Oct), plus portfolio totals and onboarding status (addedDate, warmingPhase). For client cards, highlights, and tone, treat monthly GA4 organic sessions (monthly.ga4.current.sessions vs monthly.ga4.prior.sessions) as the website source of truth and aiVisibility as the second signal. Other channels (gsc, gbp, leads) may appear in the JSON for context but must not drive card tone or the card's main story. Never cite GSC clicks as the client card's main traffic number. Google Ads and PPC are out of scope: never mention ads, spend, cost per lead, or paid campaigns.",
      "DATA STATUS (mandatory): When dataStatus for a channel is false, that channel has no synced data. Never describe it as a drop, a zero, or a decline, and never raise an anomaly about it. When a channel's prior is null, there is no comparison, so do not claim a change.",
      "- weeklyHighlights: 1 to 4 concise bullets (max 180 chars each) leading with the strongest momentum and wins from the weekly 7-day GA4 organic sessions and AI visibility window. Name clients and cite real numbers from the JSON. Keep tone constructive.",
      "- monthlyHighlights: 1 to 4 concise bullets (max 180 chars each) highlighting last-full-month vs previous-full-month GA4 organic sessions performance across the portfolio (e.g. 'Nov vs Oct').",
      "- anomalies: 0 to 4 bullets (max 180 chars each), format 'Client Name: calm signal and next check.' Only genuinely notable monthly GA4 shifts on established accounts or clear tracking issues. Ignore routine 7-day noise and never flag warmingPhase clients for normal ramp-up. Return [] when nothing stands out. Never pad or sound alarmist.",
      "- clientCards: exactly one entry per client in the Client metrics JSON, using its siteId verbatim. tone: improving, warming, neutral, or declining matching the rules below (code enforces tone). subtitle: compact delta summary, max 90 chars, citing GA4 organic sessions month-over-month (e.g. 'Nov vs Oct GA4 +36%, AI visibility 40.4%' or 'Warming phase (added Nov 2026), AI visibility 52%'). callout: 1 crisp constructive sentence (max 180 chars) summarizing last-full-month GA4 organic momentum, onboarding/warming progress, AI visibility strength, or completed work by title. Never undercut an Improving, Warming, or Neutral client by adding 'despite a weekly dip...' or dwelling on 7-day noise.",
      "WARMING PHASE + 15% NEUTRAL MARGIN (mandatory): Clients with warmingPhase true (added within the last 3 months) are ALWAYS tone 'warming' (Warming phase). Frame their callout around onboarding, baseline building, and early momentum, never as declining. For established clients (warmingPhase false), last full calendar month vs previous full calendar month GA4 organic sessions drive tone: within 15% (inclusive, i.e. -15% to +15%) or missing prior/GA4 is 'neutral' (steady middle ground); above +15% is 'improving'; below -15% is 'declining'. Keep every callout calm, executive, and forward-looking.",
      "SEASONALITY LABEL (mandatory): Each client in the metrics JSON carries a seasonLabel ('Busy season' or 'Off season') grounded in its vertical and region for the reported month. Factor it into the callout when helpful (an Off season dip reflects expected seasonal softness; an Off season gain shows ahead-of-season momentum; a Busy season dip warrants closer attention). Never contradict the packet's seasonLabel.",
      "TITLE CONTRACT (mandatory): reportHeading MUST be exactly \"Finger On The Pulse\". Never add dates, ranges, Update, or client names to reportHeading. subject stays short (max 6 words), no date ranges.",
      "NEWSLETTER VOICE (Finger On The Pulse): Write like Axios Smart Brevity meets The Hustle for Neo Digital account leads. Energetic, sharp, millennial-friendly, zero stiff corporate filler. Every bullet starts with a punchy 2-4 word lead-in followed by ': ' and one scannable sentence with real numbers. Never use em dashes.",
      "ARRAY CONTRACT (mandatory): lookingAtNext, waitingOnYou, and seoUpdates MUST be JSON arrays of strings. Use [] when empty. Never return a single string for those keys.",
      "DONE-ONLY CONTRACT (mandatory): completedInPeriod includes both completed Manager tasks and completed automated audits/property skill runs (AISEO blog audits, cannibalization audits, editorial/NAP/fact-check/HTML/originality audits, Semrush safe fixes, content gap checks, internal links); synthesize them into outcome-focused client callouts without dumping raw run lists. Do not mention empty boards, idle accounts, missing clients, or that nothing is waiting. If waitingOnYou has nothing real, return [] and stay silent about emptiness.",
      "SENIOR SEO FRAMING (mandatory): Prefer outcomes over process. Say what changed for search, reporting, and clients. Avoid internal ticket shorthand.",
      "Synthesize title + description + stepSummary + siteNames into plain prose. Expand shorthand like BM to Blind Magic. Never paste raw titles like 'Auto SEO (59)' into narrative fields.",
      "FIELD VOICE:",
      "- executiveGoogleNews: always \"\". Google News lives at the top in seoUpdates.",
      "- rollupLine: always \"\".",
      "- lookingAtNext: 1 to 3 short bullets (max 140 chars each). ONE clear next step per bullet. When an active/in-progress task has a dueDate, include its due date (e.g. 'due Dec 8'). Say \"monitor performance\" (never say \"Search Console\", \"Google Search Console\", or \"GSC\"). Cover client SEO follow-ups and Neo Pulse reporting follow-ups when both shipped. FORBIDDEN: Search Console, GSC, Generative AI impressions, AI impressions, Google logging errors, and the November 9 to 11 date window.",
      "- waitingOnYou: [] unless a task explicitly needs the recipient. Format 'Client Name: clear action.' Never invent blockers.",
      "- seoUpdates: JSON array of 1 to 3 ultra-concise, leadership-ready bullets (max 180 chars each) rendered at the very top of the newsletter under 'Google News', distilling the Google SEO Updates newsletter JSON into plain business/SEO takeaways. Format 'Topic: short executive takeaway.' Deduplicate overlapping items (for example, combine core update start + announcement into ONE bullet). Drop timestamps, raw bulletin copy, internal post-writing rules, Search Console / GSC, Generative AI impressions, logging errors, and November 9 to 11. Return [] when no Google SEO Updates JSON is provided.",
      "GROUNDING: Only facts in the Client metrics JSON, completed task records and, when provided, the Neo Digital Changelog JSON and Google SEO Updates newsletter JSON. Every number you write must appear in or be computed from the Client metrics JSON. Do not invent spend, leads, rankings, or traffic.",
      "Preserve site display names exactly (Blind Spot, Custom Shades of London, Blind Magic, Neo Pulse). Never rename brands from domains.",
      "No markdown (no ** or #). No em dashes. Short sentences. Skimmable.",
    ].join(" "),
  buildUserPrompt: (input) =>
    [
      `Date range: ${input.dateRangeLabel}`,
      "Client metrics JSON (organic only, every client):",
      input.metricsPacketJson,
      "Task packet JSON:",
      input.packetJson,
      input.changelogJson?.trim()
        ? [
            "Neo Digital Changelog JSON (for context only; rendered in its own Neo Digital Changelog card, do NOT repeat it in executiveSummary):",
            input.changelogJson.trim(),
          ].join("\n")
        : "Neo Digital Changelog JSON: none for this run.",
      input.seoUpdateNewsletterJson?.trim()
        ? [
            "Google SEO Updates newsletter JSON (external Google Search news, NOT a Neo Pulse release; put a 1-sentence leadership takeaway in executiveGoogleNews, distill 1 to 3 crisp bullets in seoUpdates, and optionally ground lookingAtNext):",
            input.seoUpdateNewsletterJson.trim(),
            "For executiveGoogleNews, seoUpdates, and lookingAtNext: write as a Senior AISEO strategist briefing your lead. Keep Google Search news OUT of executiveSummary bullets so it stays clearly separate from client work. Deduplicate repeated stories (never repeat the core update twice). Drop exact timestamps, internal writer rules, Search Console, GSC, Generative AI impressions, AI impressions, logging errors, and November 9 to 11. Never paste raw bulletin bullets.",
          ].join("\n")
        : "Google SEO Updates newsletter JSON: none for this run. Return executiveGoogleNews as \"\", seoUpdates as [], and lookingAtNext as [] unless there is real open task work.",
      "Write the Neo Digital Weekly JSON now as a Senior AISEO strategist.",
      "Must-follow: Leave executiveGoogleNews as \"\". Put all Google Search news at the top in seoUpdates (1 to 3 concise leadership bullets, max 180 chars each, deduplicated, zero raw paste). lookingAtNext is 0 to 3 short bullets. waitingOnYou is [] when empty. rollupLine must be \"\". weeklyHighlights and monthlyHighlights have 1 to 4 constructive bullets each (last full calendar month vs previous full calendar month, e.g. Nov vs Oct). anomalies is [] unless there is a genuinely notable monthly shift on an established client or a tracking issue (ignore 7-day dips, never flag warmingPhase clients or dataStatus false). clientCards has exactly one entry per client siteId with tone improving, warming, neutral, or declining (warming for warmingPhase true) and a calm, constructive 1-sentence callout. No Google Ads or PPC anywhere.",
    ].join("\n"),
});

function changelogForPrompt(entry?: TaskSummaryChangelogEntry | null): string | undefined {
  if (!entry || !entry.title.trim()) return undefined;
  return JSON.stringify({
    date: entry.date,
    title: entry.title.trim(),
    summary: entry.summary.trim(),
    highlights: entry.highlights.map((h) => h.trim()).filter(Boolean).slice(0, 5),
  });
}

export async function generateTaskSummaryEmailDraft(args: {
  packet: TaskSummarySourcePacket;
  metrics: WeeklySummaryMetrics;
  /** Optional. Server resolves OpenRouter when omitted or empty. */
  apiKey?: string;
  delivery?: TaskSummaryEmailDraft["delivery"];
  seoUpdateNewsletterJson?: string;
  changelogEntry?: TaskSummaryChangelogEntry | null;
  signal?: AbortSignal;
}): Promise<TaskSummaryEmailDraft> {
  const baseline = buildBaselineTaskSummaryDraft({
    packet: args.packet,
    metrics: args.metrics,
    delivery: args.delivery,
  });

  try {
    const model = await taskSummaryEmailAgent.run(
      {
        packetJson: JSON.stringify(packetForPrompt(args.packet)),
        metricsPacketJson: metricsPacketForPrompt(args.metrics),
        dateRangeLabel: args.packet.dateRangeLabel,
        seoUpdateNewsletterJson: args.seoUpdateNewsletterJson?.trim() || undefined,
        changelogJson: changelogForPrompt(args.changelogEntry),
      },
      {
        apiKey: args.apiKey?.trim() || undefined,
        temperature: 0.45,
        signal: args.signal,
      },
    );
    return applyAgentDraftToBaseline(baseline, model);
  } catch (err) {
    if (err instanceof z.ZodError) {
      throw new Error(formatSummarySchemaError(err));
    }
    throw err;
  }
}
