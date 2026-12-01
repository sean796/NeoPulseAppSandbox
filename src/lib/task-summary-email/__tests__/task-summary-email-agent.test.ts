import { describe, expect, it } from "vitest";
import {
  applyAgentDraftToBaseline,
  TASK_SUMMARY_EMAIL_JSON_SCHEMA,
  TASK_SUMMARY_EMAIL_RESPONSE_FORMAT,
  TaskSummaryEmailModelSchema,
} from "@/lib/task-summary-email/task-summary-email-agent";
import { emptyTaskSummaryDraft } from "@/lib/task-summary-email/task-summary-email-types";

const validModel = {
  subject: "Neo Digital Weekly Update - Blind Magic",
  reportHeading: "Weekly Update: Nov 25, 2026 – Dec 1, 2026",
  executiveHeadline: "Blind Magic blog optimization shipped this week.",
  executiveSummary:
    "We reworked and optimized Blind Magic's blog posts using the new Pulse flow. Next we will watch indexing and search movement.",
  rollupLine: "1 completed · 0 in hand",
  lookingAtNext: ["Check Blind Magic blogs after they index."],
  waitingOnYou: [],
  siteCards: [
    {
      siteId: "site-blind-magic",
      siteName: "Blind Magic",
      tone: "improving",
      statusLabel: "Update",
      subtitle: "Blog optimization focus",
      metricLines: [],
      callout: "",
      inHand: [],
      doneThisWeek: ["Reworked and optimized Blind Magic's blog posts."],
    },
  ],
  acrossAllAccounts: [],
  footerText: "Thanks,",
};

describe("task-summary-email-agent contract", () => {
  it("uses strict json_schema response format with array fields", () => {
    expect(TASK_SUMMARY_EMAIL_RESPONSE_FORMAT.type).toBe("json_schema");
    expect(TASK_SUMMARY_EMAIL_RESPONSE_FORMAT.json_schema.strict).toBe(true);
    expect(TASK_SUMMARY_EMAIL_JSON_SCHEMA.properties.lookingAtNext.type).toBe("array");
    expect(TASK_SUMMARY_EMAIL_JSON_SCHEMA.properties.waitingOnYou.type).toBe("array");
    expect(TASK_SUMMARY_EMAIL_JSON_SCHEMA.properties.acrossAllAccounts.type).toBe("array");
    expect(
      TASK_SUMMARY_EMAIL_JSON_SCHEMA.properties.siteCards.items.properties.doneThisWeek.type,
    ).toBe("array");
  });

  it("rejects string values where arrays are required", () => {
    const bad = {
      ...validModel,
      lookingAtNext: "Check Blind Magic blogs after they index.",
      siteCards: [
        {
          ...validModel.siteCards[0],
          doneThisWeek: "Reworked and optimized Blind Magic's blog posts.",
        },
      ],
    };
    const result = TaskSummaryEmailModelSchema.safeParse(bad);
    expect(result.success).toBe(false);
    if (result.success) return;
    const paths = result.error.issues.map((issue) => issue.path.join("."));
    expect(paths.some((path) => path.startsWith("lookingAtNext"))).toBe(true);
    expect(paths.some((path) => path.includes("doneThisWeek"))).toBe(true);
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
        doneThisWeek: [],
      },
    ];
    const parsed = TaskSummaryEmailModelSchema.parse(validModel);
    const draft = applyAgentDraftToBaseline(baseline, parsed);
    expect(draft.executiveHeadline).toContain("Blind Magic");
    expect(draft.lookingAtNext).toHaveLength(1);
    expect(draft.siteCards[0]?.doneThisWeek[0]?.text).toContain("blog posts");
  });
});
