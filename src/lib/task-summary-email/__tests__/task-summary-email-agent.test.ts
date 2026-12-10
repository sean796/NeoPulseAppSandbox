import { describe, expect, it, vi } from "vitest";
import {
  applyAgentDraftToBaseline,
  generateTaskSummaryEmailDraft,
  TASK_SUMMARY_EMAIL_JSON_SCHEMA,
  TASK_SUMMARY_EMAIL_RESPONSE_FORMAT,
  TaskSummaryEmailModelSchema,
  taskSummaryEmailAgent,
} from "@/lib/task-summary-email/task-summary-email-agent";
import { emptyTaskSummaryDraft } from "@/lib/task-summary-email/task-summary-email-types";
import type { TaskSummarySourcePacket } from "@/lib/task-summary-email/task-summary-email-types";
import { baselineClientCards } from "@/lib/task-summary-email/task-summary-email-metrics";
import { METRICS_FIXTURE } from "./task-summary-email-fixtures";

function baselineWithCards() {
  const baseline = emptyTaskSummaryDraft("2026-11-25", "2026-12-01", "Nov 25, 2026 – Dec 1, 2026");
  baseline.clientCards = baselineClientCards(METRICS_FIXTURE);
  return baseline;
}

const validModel = {
  subject: "Neo Digital Weekly",
  reportHeading: "Weekly Update: Nov 25, 2026 – Dec 1, 2026",
  executiveHeadline: "Content and on-page SEO shipped across three accounts.",
  executiveSummary: [
    "Blind Magic reworked blog posts for stronger answer coverage and clearer reader intent.",
    "Blind Spot published new blog posts to widen topical depth.",
    "DM Interiors refreshed titles and meta descriptions so key pages read cleaner in search snippets.",
  ],
  executiveGoogleNews:
    "The November 2026 core update finished rolling out alongside Gemini 4 Hydrogen in Search.",
  rollupLine: "3 completed",
  lookingAtNext: ["Let Blind Magic's reworked blogs settle through the core update window."],
  waitingOnYou: [],
  seoUpdates: [
    "November 2026 core update: Rollout finished globally; we are holding steady on helpful client content and monitoring rankings.",
  ],
  weeklyHighlights: ["Blind Magic: organic clicks up 18% to 118 this week."],
  monthlyHighlights: ["Portfolio organic clicks up 5% over 30 days, led by Blind Magic."],
  anomalies: [],
  clientCards: [
    {
      siteId: "site-bm",
      tone: "improving",
      subtitle: "organic clicks +18%, AI visibility -3 pts",
      callout: "Blind Magic search traffic is climbing after the blog rework; watch AI visibility.",
    },
    {
      siteId: "site-bs",
      tone: "neutral",
      subtitle: "",
      callout: "Blind Spot baseline is building.",
    },
  ],
  footerText: "Thanks,",
};

describe("task-summary-email-agent contract", () => {
  it("routes weekly summary through blog category (Gemini 4 Hydrogen)", () => {
    expect(taskSummaryEmailAgent.category).toBe("blog");
  });

  it("uses strict json_schema response format with array fields", () => {
    expect(TASK_SUMMARY_EMAIL_RESPONSE_FORMAT.type).toBe("json_schema");
    expect(TASK_SUMMARY_EMAIL_RESPONSE_FORMAT.json_schema.strict).toBe(true);
    expect(TASK_SUMMARY_EMAIL_JSON_SCHEMA.properties.lookingAtNext.type).toBe("array");
    expect(TASK_SUMMARY_EMAIL_JSON_SCHEMA.properties.waitingOnYou.type).toBe("array");
    expect(TASK_SUMMARY_EMAIL_JSON_SCHEMA.properties.seoUpdates.type).toBe("array");
    expect(TASK_SUMMARY_EMAIL_JSON_SCHEMA.properties.seoUpdates.maxItems).toBe(3);
    expect(
      Object.prototype.hasOwnProperty.call(TASK_SUMMARY_EMAIL_JSON_SCHEMA.properties, "siteCards"),
    ).toBe(false);
  });

  it("rejects string values where arrays are required", () => {
    const bad = {
      ...validModel,
      executiveSummary:
        "Blind Magic reworked blogs. Blind Spot published posts. DM Interiors refreshed titles.",
      lookingAtNext: "Check Blind Magic blogs after they index.",
    };
    const result = TaskSummaryEmailModelSchema.safeParse(bad);
    expect(result.success).toBe(false);
    if (result.success) return;
    const paths = result.error.issues.map((issue) => issue.path.join("."));
    expect(paths.some((path) => path.startsWith("executiveSummary"))).toBe(true);
    expect(paths.some((path) => path.startsWith("lookingAtNext"))).toBe(true);
  });

  it("rejects executive headlines longer than 90 characters", () => {
    const longHeadline =
      "Blind Magic's blogs went through the new Pulse optimization flow, Blind Spot published fresh posts, and DM Interiors refreshed its page titles and meta descriptions.";
    expect(longHeadline.length).toBeGreaterThan(90);
    const result = TaskSummaryEmailModelSchema.safeParse({
      ...validModel,
      executiveHeadline: longHeadline,
    });
    expect(result.success).toBe(false);
  });

  it("rejects lookingAtNext bullets longer than 140 characters", () => {
    const longNext =
      "Neo Pulse reporting now surfaces performance data; label Generative AI impressions for November 9 to 11 as affected by Google's logging error, not as a visibility loss, and also review Gemini 4 Hydrogen coverage.";
    expect(longNext.length).toBeGreaterThan(140);
    const result = TaskSummaryEmailModelSchema.safeParse({
      ...validModel,
      lookingAtNext: [longNext],
    });
    expect(result.success).toBe(false);
  });

  it("requires highlights, anomalies, and client cards in the strict schema", () => {
    for (const key of ["weeklyHighlights", "monthlyHighlights", "anomalies", "clientCards"]) {
      expect(TASK_SUMMARY_EMAIL_JSON_SCHEMA.required).toContain(key);
    }
    expect(TASK_SUMMARY_EMAIL_JSON_SCHEMA.properties.anomalies.maxItems).toBe(6);
    expect(TASK_SUMMARY_EMAIL_JSON_SCHEMA.properties.clientCards.items.properties.tone.enum).toEqual([
      "improving",
      "warming",
      "neutral",
      "declining",
    ]);
    expect(
      TaskSummaryEmailModelSchema.safeParse({
        ...validModel,
        clientCards: [{ ...validModel.clientCards[0], tone: "great" }],
      }).success,
    ).toBe(false);
    expect(TaskSummaryEmailModelSchema.safeParse({ ...validModel, weeklyHighlights: [] }).success).toBe(
      false,
    );
  });

  it("merges model narrative onto baseline cards and keeps stat rows and Done tasks", () => {
    const baseline = baselineWithCards();
    baseline.clientCards = baseline.clientCards.map((card) =>
      card.siteId === "site-bm"
        ? {
            ...card,
            doneTasks: [{ id: "done-1", text: "Blog optimization", enabled: true }],
          }
        : card,
    );
    const parsed = TaskSummaryEmailModelSchema.parse(validModel);
    const draft = applyAgentDraftToBaseline(baseline, parsed);
    expect(draft.executiveHeadline.length).toBeLessThanOrEqual(90);
    expect(draft.executiveSummary).toHaveLength(3);
    expect(draft.lookingAtNext).toHaveLength(1);
    expect(draft.seoUpdates[0]?.text).toContain("November 2026 core update");
    expect(draft.weeklyHighlights).toHaveLength(1);
    expect(draft.monthlyHighlights).toHaveLength(1);
    expect(draft.anomalies).toHaveLength(0);
    // Baseline monthly GA4 sessions +5% -> Neutral, missing prior -> Neutral; model tone cannot override margin.
    expect(draft.clientCards.map((card) => ({ name: card.name, tone: card.tone }))).toEqual([
      { name: "Blind Magic", tone: "neutral" },
      { name: "Blind Spot", tone: "neutral" },
    ]);
    expect(draft.clientCards[0]?.metrics.sessionsMonthly).toBe(1050);
    expect(draft.clientCards[0]?.metrics.sessionsMonthlyPct).toBe(5);
    expect(draft.clientCards[0]?.metrics.aiVisibilityPct).toBe(34);
    expect(draft.clientCards[0]?.doneTasks.map((task) => task.text)).toEqual(["Blog optimization"]);
    expect(draft.clientCards[0]?.callout).toContain("Blind Magic");
  });

  it("fails loudly when the model skips a client card", () => {
    const parsed = TaskSummaryEmailModelSchema.parse({
      ...validModel,
      clientCards: [validModel.clientCards[0]],
    });
    expect(() => applyAgentDraftToBaseline(baselineWithCards(), parsed)).toThrow(/Blind Spot/);
  });

  it("calls the agent without a local API key (server key path)", async () => {
    const packet: TaskSummarySourcePacket = {
      rangeStartIso: "2026-11-25",
      rangeEndIso: "2026-12-01",
      dateRangeLabel: "Nov 25, 2026 – Dec 1, 2026",
      completedInPeriod: [],
      activeInHand: [],
      bySite: [],
      crossAccount: { completedInPeriod: [], activeInHand: [] },
    };
    const runSpy = vi.spyOn(taskSummaryEmailAgent, "run").mockResolvedValue(validModel as never);
    const draft = await generateTaskSummaryEmailDraft({ packet, metrics: METRICS_FIXTURE });
    expect(runSpy).toHaveBeenCalled();
    const input = runSpy.mock.calls[0]?.[0] as { metricsPacketJson: string };
    expect(JSON.parse(input.metricsPacketJson).clients).toHaveLength(2);
    const context = runSpy.mock.calls[0]?.[1] as { apiKey?: string } | undefined;
    expect(context?.apiKey).toBeUndefined();
    expect(draft.clientCards).toHaveLength(2);
    expect(draft.reportHeading).toBe("Finger On The Pulse");
    runSpy.mockRestore();
  });
});
