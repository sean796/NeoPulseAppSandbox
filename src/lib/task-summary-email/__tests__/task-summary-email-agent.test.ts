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
  siteCards: [],
  seoUpdates: [
    "November 2026 core update: Rollout finished globally; we are holding steady on helpful client content and monitoring rankings.",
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
      TASK_SUMMARY_EMAIL_JSON_SCHEMA.properties.siteCards.items.properties.doneThisWeek.type,
    ).toBe("array");
  });

  it("rejects string values where arrays are required", () => {
    const bad = {
      ...validModel,
      executiveSummary:
        "Blind Magic reworked blogs. Blind Spot published posts. DM Interiors refreshed titles.",
      lookingAtNext: "Check Blind Magic blogs after they index.",
      siteCards: [
        {
          siteId: "site-blind-magic",
          siteName: "Blind Magic",
          tone: "improving",
          statusLabel: "Update",
          subtitle: "",
          metricLines: [],
          callout: "",
          inHand: [],
          doneThisWeek: "Reworked and optimized Blind Magic's blog posts.",
        },
      ],
    };
    const result = TaskSummaryEmailModelSchema.safeParse(bad);
    expect(result.success).toBe(false);
    if (result.success) return;
    const paths = result.error.issues.map((issue) => issue.path.join("."));
    expect(paths.some((path) => path.startsWith("executiveSummary"))).toBe(true);
    expect(paths.some((path) => path.startsWith("lookingAtNext"))).toBe(true);
    expect(paths.some((path) => path.includes("doneThisWeek"))).toBe(true);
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

  it("accepts array-shaped model output and maps into the draft", () => {
    const baseline = emptyTaskSummaryDraft("2026-11-25", "2026-12-01", "Nov 25, 2026 – Dec 1, 2026");
    baseline.siteCards = [
      {
        id: "card-1",
        siteId: "site-blind-magic",
        siteName: "Blind Magic",
        enabled: true,
        tone: "unclear",
        statusLabel: "Update",
        subtitle: "",
        metricLines: [],
        callout: "",
        inHand: [],
        doneThisWeek: [{ id: "d1", text: "Blog optimization", enabled: true }],
      },
    ];
    const parsed = TaskSummaryEmailModelSchema.parse(validModel);
    const draft = applyAgentDraftToBaseline(baseline, parsed);
    expect(draft.executiveHeadline.length).toBeLessThanOrEqual(90);
    expect(draft.executiveSummary).toHaveLength(3);
    expect(draft.executiveSummary[0]?.text).toContain("Blind Magic");
    expect(draft.lookingAtNext).toHaveLength(1);
    expect(draft.seoUpdates).toHaveLength(1);
    expect(draft.seoUpdates[0]?.text).toContain("November 2026 core update");
    expect(draft.siteCards).toHaveLength(1);
    expect(draft.siteCards[0]?.doneThisWeek[0]?.text).toBe("Blog optimization");
  });

  it("keeps baseline task lists when the model returns empty siteCards", () => {
    const baseline = emptyTaskSummaryDraft("2026-11-25", "2026-12-01", "Nov 25, 2026 – Dec 1, 2026");
    baseline.siteCards = [
      {
        id: "card-1",
        siteId: "site-blind-magic",
        siteName: "Blind Magic",
        enabled: true,
        tone: "unclear",
        statusLabel: "Update",
        subtitle: "",
        metricLines: [],
        callout: "",
        inHand: [],
        doneThisWeek: [{ id: "d1", text: "Blog optimization", enabled: true }],
      },
    ];
    const draft = applyAgentDraftToBaseline(baseline, TaskSummaryEmailModelSchema.parse(validModel));
    expect(draft.siteCards).toHaveLength(1);
    expect(draft.siteCards[0]?.doneThisWeek.map((row) => row.text)).toEqual(["Blog optimization"]);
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
    const draft = await generateTaskSummaryEmailDraft({ packet });
    expect(runSpy).toHaveBeenCalled();
    const context = runSpy.mock.calls[0]?.[1] as { apiKey?: string } | undefined;
    expect(context?.apiKey).toBeUndefined();
    expect(draft.reportHeading).toBe("Neo Digital Weekly");
    runSpy.mockRestore();
  });
});
