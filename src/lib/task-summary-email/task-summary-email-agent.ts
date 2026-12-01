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
  executiveHeadline: z.string().min(1),
  executiveSummary: z.string().min(1),
  rollupLine: z.string(),
  lookingAtNext: z.array(z.string()),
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
    executiveHeadline: { type: "string", minLength: 1 },
    executiveSummary: { type: "string", minLength: 1 },
    rollupLine: { type: "string" },
    lookingAtNext: { type: "array", items: { type: "string" } },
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
  const bySiteId = new Map(baseline.siteCards.map((card) => [card.siteId, card]));
  const siteCards = model.siteCards.map((card, index) => {
    const existing = bySiteId.get(card.siteId.trim()) ?? baseline.siteCards[index];
    const tone = card.tone as TaskSummaryHighlightTone;
    return {
      id: existing?.id ?? `site-${card.siteId || index}`,
      siteId: card.siteId.trim() || existing?.siteId || "",
      siteName: card.siteName.trim() || existing?.siteName || "Site",
      enabled: existing?.enabled ?? true,
      tone,
      statusLabel: card.statusLabel.trim() || "Update",
      subtitle: card.subtitle.trim(),
      metricLines: card.metricLines.map((line) => line.trim()).filter(Boolean).slice(0, 6),
      callout: card.callout.trim(),
      inHand: mapStrings(card.inHand, `ai-in-${index}`),
      doneThisWeek: mapStrings(card.doneThisWeek, `ai-done-${index}`),
    };
  });

  return {
    ...baseline,
    subject: model.subject.trim() || baseline.subject,
    reportHeading: model.reportHeading.trim() || baseline.reportHeading,
    executiveHeadline: model.executiveHeadline.trim(),
    executiveSummary: model.executiveSummary.trim(),
    rollupLine: model.rollupLine.trim(),
    lookingAtNext: mapStrings(model.lookingAtNext, "ai-next"),
    waitingOnYou: mapStrings(model.waitingOnYou, "ai-wait"),
    siteCards: siteCards.length > 0 ? siteCards : baseline.siteCards,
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
      "ROLE: You write the Neo Digital Weekly update email like a real account manager speaking plainly to a partner or team lead.",
      "Return one JSON object only with keys: subject, reportHeading, executiveHeadline, executiveSummary, rollupLine, lookingAtNext, waitingOnYou, siteCards, acrossAllAccounts, footerText.",
      "ARRAY CONTRACT (mandatory): lookingAtNext, waitingOnYou, acrossAllAccounts, and every siteCards[].metricLines, siteCards[].inHand, and siteCards[].doneThisWeek MUST be JSON arrays of strings. Use [] when empty. Never return a single string for those keys. siteCards MUST be a JSON array of objects.",
      "siteCards items use: siteId, siteName, tone, statusLabel, subtitle, metricLines, callout, inHand, doneThisWeek.",
      "tone must be one of: improving, declining, mixed, unclear (green/red/amber/gray).",
      "WRITING STYLE (CRITICAL): Write natural, plain-English sentences that sound like a human colleague giving a crisp weekly update, never a raw ticket dump.",
      "Synthesize each task's title, description, and stepSummary into clear natural prose. Expand shorthand like 'BM' to the full client name (for example 'Blind Magic'). Never copy raw task titles verbatim when they read like shorthand or internal run names (such as 'Auto SEO (59)' or 'Optimized Blog Posts For BM'); rewrite them naturally (for example 'Reworked and optimized Blind Magic's blog posts using the new Pulse optimization flow.').",
      "Match this exact voice:",
      "- executiveHeadline: One direct, human takeaway sentence about what moved this week.",
      "- executiveSummary: 2 to 3 natural sentences explaining the real work completed and what is next across these accounts. Avoid robotic tallies like 'Completed 2 and holding 1 across 1 site.'",
      "- lookingAtNext: JSON array of short, action-oriented plain-English sentences (for example [\"Review budgets for accounts running under pace.\", \"Check back on Blind Magic once the updated blogs index.\"]).",
      "- waitingOnYou: JSON array only for items that genuinely need the recipient to act; format each as 'Client Name: clear action sentence.' (or 'All accounts: ...'). Return [] if no blockers exist in the tasks.",
      "- siteCards: Give each site a clear plain-English subtitle (short summary of the week's focus or metric shift), natural prose string arrays in doneThisWeek and inHand, and a helpful one-line callout only if there is a real takeaway.",
      "- acrossAllAccounts: JSON array formatted as 'Topic or Client: plain sentence.' when cross-account work exists; otherwise [].",
      "GROUNDING: Only state metrics, numbers, or facts present in the task records. Leave metricLines as [] when tasks have no numbers. Do not invent spend, leads, rankings, or traffic.",
      "Preserve provided site display names exactly (for example Blind Spot, Custom Shades of London, Blind Magic). Never rename brands from domains.",
      "Separate completed work into doneThisWeek and active work into inHand / lookingAtNext.",
      "No markdown syntax (no ** or #). No em dashes. Keep every sentence short, direct, and easy to skim.",
    ].join(" "),
  buildUserPrompt: (input) =>
    [
      `Date range: ${input.dateRangeLabel}`,
      "Task packet JSON:",
      input.packetJson,
      "Rewrite these tasks into a natural, human Neo Digital Weekly email JSON draft now.",
      "Must-follow: lookingAtNext, waitingOnYou, acrossAllAccounts, metricLines, inHand, and doneThisWeek are arrays of strings only (never a lone string). siteCards is an array of objects.",
    ].join("\n"),
});

export async function generateTaskSummaryEmailDraft(args: {
  packet: TaskSummarySourcePacket;
  apiKey: string;
  delivery?: TaskSummaryEmailDraft["delivery"];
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
