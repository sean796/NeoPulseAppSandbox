/**
 * OpenRouter weekly summary writer: grounded JSON draft from task source packet.
 */

import { z } from "zod";
import { createPulseAgent } from "@/lib/agent-pipeline";
import {
  makeListItem,
  type TaskSummaryEmailDraft,
  type TaskSummaryHighlightTone,
  type TaskSummarySourcePacket,
} from "@/lib/task-summary-email/task-summary-email-types";
import { buildBaselineTaskSummaryDraft } from "@/lib/task-summary-email/task-summary-email-sources";

const HighlightToneSchema = z.enum(["improving", "declining", "mixed", "unclear"]);

export const TaskSummaryEmailModelSchema = z.object({
  subject: z.string().min(1),
  reportHeading: z.string().min(1),
  /** Short thematic title only. Per-site outcomes belong in executiveSummary bullets. */
  executiveHeadline: z.string().min(1).max(90),
  executiveSummary: z.array(z.string().min(1)).min(1),
  rollupLine: z.string(),
  lookingAtNext: z.array(z.string().min(1).max(140)).max(3),
  waitingOnYou: z.array(z.string()),
  siteCards: z.array(
    z.object({
      siteId: z.string(),
      siteName: z.string().min(1),
      tone: HighlightToneSchema,
      statusLabel: z.string().min(1),
      subtitle: z.string(),
      metricLines: z.array(z.string()),
      callout: z.string(),
      inHand: z.array(z.string()),
      doneThisWeek: z.array(z.string()),
    }),
  ),
  acrossAllAccounts: z.array(z.string()),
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
    "executiveHeadline",
    "executiveSummary",
    "rollupLine",
    "lookingAtNext",
    "waitingOnYou",
    "siteCards",
    "acrossAllAccounts",
    "footerText",
  ],
  properties: {
    subject: { type: "string", minLength: 1 },
    reportHeading: { type: "string", minLength: 1 },
    executiveHeadline: { type: "string", minLength: 1, maxLength: 90 },
    executiveSummary: {
      type: "array",
      minItems: 1,
      items: { type: "string", minLength: 1 },
    },
    rollupLine: { type: "string" },
    lookingAtNext: {
      type: "array",
      maxItems: 3,
      items: { type: "string", minLength: 1, maxLength: 140 },
    },
    waitingOnYou: { type: "array", items: { type: "string" } },
    siteCards: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "siteId",
          "siteName",
          "tone",
          "statusLabel",
          "subtitle",
          "metricLines",
          "callout",
          "inHand",
          "doneThisWeek",
        ],
        properties: {
          siteId: { type: "string" },
          siteName: { type: "string", minLength: 1 },
          tone: { type: "string", enum: ["improving", "declining", "mixed", "unclear"] },
          statusLabel: { type: "string", minLength: 1 },
          subtitle: { type: "string" },
          metricLines: { type: "array", items: { type: "string" } },
          callout: { type: "string" },
          inHand: { type: "array", items: { type: "string" } },
          doneThisWeek: { type: "array", items: { type: "string" } },
        },
      },
    },
    acrossAllAccounts: { type: "array", items: { type: "string" } },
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
  dateRangeLabel: z.string().min(1),
  seoUpdateNewsletterJson: z.string().optional(),
});

function mapStrings(items: string[], prefix: string) {
  return items
    .map((text) => text.trim())
    .filter(Boolean)
    .map((text, index) => makeListItem(text, `${prefix}-${index}`));
}

export function applyAgentDraftToBaseline(
  baseline: TaskSummaryEmailDraft,
  model: TaskSummaryEmailAgentOutput,
): TaskSummaryEmailDraft {
  // Task inventory stays from the selected packet (baseline). The model writes narrative only.
  const modelBySiteId = new Map(
    model.siteCards.map((card) => [card.siteId.trim(), card] as const),
  );
  const siteCards = baseline.siteCards.map((card) => {
    const fromModel = modelBySiteId.get(card.siteId.trim());
    if (!fromModel) return card;
    const tone = fromModel.tone as TaskSummaryHighlightTone;
    return {
      ...card,
      tone,
      statusLabel: fromModel.statusLabel.trim() || card.statusLabel,
    };
  });

  return {
    ...baseline,
    subject: shortWeeklySubject(model.subject.trim() || baseline.subject),
    reportHeading: "Neo Digital Weekly",
    executiveHeadline: model.executiveHeadline.trim(),
    executiveSummary: mapStrings(model.executiveSummary, "ai-exec"),
    rollupLine: model.rollupLine
      .trim()
      .replace(/\s*[·|]\s*0\s+in\s+hand\b/i, "")
      .replace(/\b0\s+in\s+hand\b/i, "")
      .trim(),
    lookingAtNext: mapStrings(model.lookingAtNext, "ai-next"),
    waitingOnYou: mapStrings(model.waitingOnYou, "ai-wait"),
    siteCards,
    acrossAllAccounts: mapStrings(model.acrossAllAccounts, "ai-across"),
    footerText: model.footerText.trim() || baseline.footerText,
  };
}

function packetForPrompt(packet: TaskSummarySourcePacket) {
  return {
    dateRangeLabel: packet.dateRangeLabel,
    rangeStartIso: packet.rangeStartIso,
    rangeEndIso: packet.rangeEndIso,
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
      })),
      activeInHand: site.activeInHand.map((task) => ({
        title: task.title,
        status: task.status,
        dueDate: task.dueDate,
        description: task.description,
        stepSummary: task.stepSummary ?? "",
      })),
    })),
    crossAccount: {
      completedInPeriod: packet.crossAccount.completedInPeriod.map((task) => ({
        title: task.title,
        status: task.status,
        completedAt: task.completedAt,
        description: task.description,
      })),
      activeInHand: packet.crossAccount.activeInHand.map((task) => ({
        title: task.title,
        status: task.status,
        description: task.description,
      })),
    },
  };
}

export const taskSummaryEmailAgent = createPulseAgent({
  id: "reporting.tasks.weekly-summary-email",
  label: "Weekly Task Summary Email Writer",
  category: "report",
  domain: "reporting",
  reason:
    "Turns completed and in-progress Manager Tasks plus Task Manager runs into a grounded Neo Digital Weekly JSON draft.",
  temperature: 0.45,
  responseFormat: TASK_SUMMARY_EMAIL_RESPONSE_FORMAT,
  inputSchema: TaskSummaryEmailAgentInputSchema,
  outputSchema: TaskSummaryEmailModelSchema,
  buildSystemPrompt: () =>
    [
      "ROLE: You are a senior AISEO strategist writing Neo Digital Weekly for partners. Voice: crisp, outcome-first, search-intent aware. Not a ticket dump, not a marketing brochure.",
      "Return one JSON object only with keys: subject, reportHeading, executiveHeadline, executiveSummary, rollupLine, lookingAtNext, waitingOnYou, siteCards, acrossAllAccounts, footerText.",
      "TITLE CONTRACT (mandatory): reportHeading MUST be exactly \"Neo Digital Weekly\". Never add dates, ranges, Update, or client names to reportHeading. subject stays short (max 6 words), no date ranges.",
      "ARRAY CONTRACT (mandatory): executiveSummary, lookingAtNext, waitingOnYou, acrossAllAccounts, and every siteCards[].metricLines, siteCards[].inHand, and siteCards[].doneThisWeek MUST be JSON arrays of strings. Use [] when empty (executiveSummary must have at least one bullet when there is completed work). Never return a single string for those keys. siteCards MUST be a JSON array of objects.",
      "siteCards items use: siteId, siteName, tone, statusLabel, subtitle, metricLines, callout, inHand, doneThisWeek.",
      "tone must be one of: improving, declining, mixed, unclear (green/red/amber/gray).",
      "DONE-ONLY CONTRACT (mandatory): Talk only about work completed this week. Do not mention empty boards, idle accounts, missing clients, or that nothing is waiting. If waitingOnYou or inHand have nothing real, return [] and stay silent about emptiness.",
      "COVER EVERY COMPLETED SITE (mandatory): executiveSummary must cover every site with completedInPeriod work. Do not drop a client.",
      "OVERVIEW EVERY COMPLETED TASK (mandatory): Count completedInPeriod across the packet. executiveSummary MUST include one short overview bullet for EACH completed task (same count). Use title + description + stepSummary to say what it delivered. Do not collapse four Neo Pulse tasks into one vague reporting line. Do not skip Email Generator, Report Hub + API, Github AISEO Data Storage, OpenRouter spend keys, or any other completed Neo Pulse task.",
      "TASK LIST OWNERSHIP (mandatory): Return siteCards as []. The app attaches Done this week / In hand task lists from the selected packet. Do not invent, omit, or rewrite those task titles in siteCards.",
      "LAYER SPLIT (mandatory): executiveSummary = one overview sentence (or two short ones) per completed task. siteCards (app-owned) = the exact task titles. Narrative overview + title list together. Never leave Neo Pulse as titles-only with no executive overview.",
      "SENIOR AISEO FRAMING (mandatory): Prefer outcomes over process. Say what changed for search, reporting, and operators (rewrites for answer quality, white-label report hub, weekly summary email, AISEO data storage, spend tracking keys, title/meta clarity, entity/SAP coverage). Avoid ticket shorthand unless the tool is the actual deliverable.",
      "Synthesize title + description + stepSummary into plain prose for executiveSummary and lookingAtNext. Expand shorthand like BM to Blind Magic. Never paste raw titles like 'Auto SEO (59)' or 'Optimized Blog Posts For BM' into those narrative fields.",
      "FIELD VOICE:",
      "- executiveHeadline: MAX 12 words and MAX 90 characters. One short thematic title for the week. Do NOT list every client. Good: \"Reporting hub and client content shipped.\" Bad: a long sentence that chains every client with commas.",
      "- executiveSummary: JSON array of bullet strings only. NEVER one long paragraph. Length must match completed task count (one overview bullet per completed task). Start each bullet with the site name. Overview what that task delivered in plain language. Example for this week: [\"Blind Magic reworked blog posts for stronger answer coverage and clearer reader intent.\", \"Neo Pulse set OpenRouter keys so model spend can be tracked per client.\", \"Neo Pulse built the weekly Summary email path so completed tasks roll into a partner update.\", \"Neo Pulse shipped the white-label report hub and API for partner-facing AISEO reporting.\", \"Neo Pulse added Github AISEO data storage so reporting inputs stay versioned and reusable.\"]. Bad: only Blind Magic, or one Neo Pulse catch-all that hides the other tasks.",
      "- rollupLine: Completed-only tally such as '5 completed'. Never write '0 in hand'.",
      "- lookingAtNext: 1 to 3 short bullets (max 140 chars each). ONE clear next step per bullet. Cover both client SEO follow-ups AND Neo Pulse reporting follow-ups when both shipped (example: settle Blind Magic blogs; start using the report hub / Summary email for partner handoff). Complete the sentence. FORBIDDEN in every field, especially lookingAtNext: Generative AI impressions, AI impressions, Google logging errors, and the November 9 to 11 date window. Do not quote or paraphrase those bulletin lines. Only cite a newsletter update when it is a ranking settle window that matches rewritten blogs. If no newsletter JSON, still write next steps from the finished work. Good: \"Give Blind Magic's reworked blogs a week past the November core update before judging rankings.\" / \"Use the new report hub and Summary email for the next partner reporting handoff.\" Bad: \"Flag Nov 9 to 11 Generative AI impressions as incomplete.\"",
      "- waitingOnYou: [] unless a task explicitly needs the recipient. Format 'Client Name: clear action.' Never invent blockers.",
      "- siteCards: always []. The app fills Done this week from the selected tasks.",
      "- acrossAllAccounts: [] unless the same completed work truly spans multiple sites.",
      "GROUNDING: Only facts in completed task records and, when provided, the Google SEO Updates newsletter JSON. Do not invent spend, leads, rankings, or traffic.",
      "Preserve site display names exactly (Blind Spot, Custom Shades of London, Blind Magic, Neo Pulse). Never rename brands from domains.",
      "No markdown (no ** or #). No em dashes. Short sentences. Skimmable.",
    ].join(" "),
  buildUserPrompt: (input) =>
    [
      `Date range: ${input.dateRangeLabel}`,
      "Task packet JSON:",
      input.packetJson,
      input.seoUpdateNewsletterJson?.trim()
        ? [
            "Google SEO Updates newsletter JSON (optional grounding for lookingAtNext only):",
            input.seoUpdateNewsletterJson.trim(),
            "lookingAtNext: pick at most one related update per bullet, only when it truly fits the finished work. One idea per bullet. Never mention Generative AI impressions, AI impressions, logging errors, or November 9 to 11. Do not paste the newsletter.",
          ].join("\n")
        : "Google SEO Updates newsletter JSON: none for this run. lookingAtNext should be [] unless there is real open task work.",
      "Write the Neo Digital Weekly JSON now as a senior AISEO.",
      "Must-follow: executiveHeadline max 12 words / 90 chars, thematic only. executiveSummary MUST have one overview bullet per completedInPeriod task (including every Neo Pulse task), never a paragraph and never a single Neo Pulse catch-all. siteCards must be []. lookingAtNext is max 3 short bullets (max 140 chars, one idea each) and must not ignore Neo Pulse reporting follow-ups when those tasks shipped. waitingOnYou and acrossAllAccounts are [] when empty.",
    ].join("\n"),
});

export async function generateTaskSummaryEmailDraft(args: {
  packet: TaskSummarySourcePacket;
  apiKey: string;
  delivery?: TaskSummaryEmailDraft["delivery"];
  seoUpdateNewsletterJson?: string;
  signal?: AbortSignal;
}): Promise<TaskSummaryEmailDraft> {
  const baseline = buildBaselineTaskSummaryDraft({
    packet: args.packet,
    delivery: args.delivery,
  });
  const key = args.apiKey.trim();
  if (!key) {
    throw new Error("OpenRouter API key required to auto-generate the summary.");
  }

  try {
    const model = await taskSummaryEmailAgent.run(
      {
        packetJson: JSON.stringify(packetForPrompt(args.packet)),
        dateRangeLabel: args.packet.dateRangeLabel,
        seoUpdateNewsletterJson: args.seoUpdateNewsletterJson?.trim() || undefined,
      },
      {
        apiKey: key,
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
