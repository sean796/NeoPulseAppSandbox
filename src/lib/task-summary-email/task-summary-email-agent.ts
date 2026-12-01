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

const TaskSummaryEmailModelSchema = z.object({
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
  temperature: 0.3,
  responseFormat: { type: "json_object" },
  inputSchema: TaskSummaryEmailAgentInputSchema,
  outputSchema: TaskSummaryEmailModelSchema,
  buildSystemPrompt: () =>
    [
      "ROLE: You write Neo Digital Weekly executive email drafts for agency operators.",
      "Return JSON only with keys: subject, reportHeading, executiveHeadline, executiveSummary, rollupLine, lookingAtNext, waitingOnYou, siteCards, acrossAllAccounts, footerText.",
      "siteCards items use: siteId, siteName, tone, statusLabel, subtitle, metricLines, callout, inHand, doneThisWeek.",
      "tone must be one of: improving, declining, mixed, unclear (green/red/amber/gray).",
      "GROUNDING: Only state metrics or facts present in the task records. Leave metricLines empty when tasks have no numbers. Do not invent spend, leads, rankings, or traffic.",
      "Preserve provided site display names exactly (for example Blind Spot, Custom Shades of London). Never rename brands from domains.",
      "Separate completed work into doneThisWeek and active work into inHand / lookingAtNext.",
      "waitingOnYou is only for blockers that clearly need the recipient; otherwise return [].",
      "No markdown. No em dashes. Keep copy concise and operator-ready.",
    ].join(" "),
  buildUserPrompt: (input) =>
    [
      `Date range: ${input.dateRangeLabel}`,
      "Task packet JSON:",
      input.packetJson,
      "Write the weekly summary JSON now.",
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

  const model = await taskSummaryEmailAgent.run(
    {
      packetJson: JSON.stringify(packetForPrompt(args.packet)),
      dateRangeLabel: args.packet.dateRangeLabel,
    },
    {
      apiKey: key,
      temperature: 0.3,
      signal: args.signal,
    },
  );

  return applyAgentDraftToBaseline(baseline, model);
}
