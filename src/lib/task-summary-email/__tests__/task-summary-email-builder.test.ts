import { describe, expect, it } from "vitest";
import {
  buildTaskSummaryEmailHtml,
  buildTaskSummaryEmailParts,
  buildTaskSummaryEmailText,
} from "@/lib/task-summary-email/task-summary-email-builder";
import {
  buildBaselineTaskSummaryDraft,
  buildTaskSummaryPacketFromSelection,
  buildTaskSummarySourcePacket,
  managerTasksToSummaryTasks,
} from "@/lib/task-summary-email/task-summary-email-sources";
import {
  DEFAULT_GOOGLE_DOCS_ICON_URL,
  emptyTaskSummaryDraft,
  makeListItem,
  normalizeTaskSummaryDraft,
  type TaskSummaryEmailDraft,
  type TaskSummarySourceTask,
} from "@/lib/task-summary-email/task-summary-email-types";
import type { TeamTask } from "@/lib/tasks-types";
import { METRICS_FIXTURE } from "./task-summary-email-fixtures";

function managerTask(partial: Partial<TeamTask> & Pick<TeamTask, "id" | "title">): TeamTask {
  return {
    teamId: 1,
    projectId: 1,
    sectionId: 1,
    parentTaskId: 0,
    status: "done",
    sortOrder: 0,
    completedAt: "2026-04-28T12:00:00Z",
    createdAt: "2026-04-20T12:00:00Z",
    updatedAt: "2026-04-28T12:00:00Z",
    payload: {},
    keyword: "",
    description: "",
    dueDate: "",
    assigneeIds: [],
    tagIds: [],
    projectTitle: "Tracked Work",
    wordpressSiteId: "site-blind-spot",
    ...partial,
  };
}

function sampleDraft(): TaskSummaryEmailDraft {
  const draft = emptyTaskSummaryDraft("2026-04-22", "2026-04-28", "Apr 22, 2026 – Apr 28, 2026");
  draft.subject = "Neo Digital Weekly · test";
  draft.executiveHeadline = "Steady week across Blind Spot";
  draft.executiveSummary = [
    makeListItem("Blind Spot completed content work and kept reporting in hand.", "e1"),
  ];
  draft.executiveGoogleNews =
    "Google finished its April 2026 core update; focus stays on helpful local content.";
  draft.weeklyHighlights = [makeListItem("Blind Spot: organic clicks up 18% this week.", "wk1")];
  draft.monthlyHighlights = [makeListItem("Portfolio: organic clicks up 5% over 30 days.", "mo1")];
  draft.anomalies = [makeListItem("Blind Magic: AI visibility down 3 points while clicks rose.", "an1")];
  draft.clientCards = [
    {
      id: "client-site-bm",
      siteId: "site-bm",
      name: "Blind Magic",
      tone: "improving",
      subtitle: "Nov clicks +9%, AI visibility 40.4%",
      metrics: {
        sessionsMonthly: 1357,
        sessionsMonthlyPrior: 1138,
        sessionsMonthlyPct: 19,
        sessions7d: 312,
        monthLabel: "Nov",
        priorMonthLabel: "Oct",
        aiVisibilityPct: 40.4,
        aiVisibilityDelta: 3,
      },
      doneTasks: [makeListItem("Blog optimization", "done-1")],
      callout: "Monthly GA4 organic sessions grew to 1,357 with 40.4% AI visibility after the blog pass.",
      enabled: true,
    },
    {
      id: "client-site-bs",
      siteId: "site-bs",
      name: "Blind Spot",
      tone: "neutral",
      subtitle: "Steady baseline",
      metrics: {
        sessionsMonthly: 200,
        sessionsMonthlyPrior: 198,
        sessionsMonthlyPct: 1,
        sessions7d: 50,
        aiVisibilityPct: null,
        aiVisibilityDelta: null,
      },
      doneTasks: [],
      callout: "Search traffic is holding steady month over month.",
      enabled: true,
    },
  ];
  draft.lookingAtNext = [makeListItem("Finish Blind Spot FAQ rewrite", "n1")];
  draft.waitingOnYou = [makeListItem("Approve Custom Shades of London draft", "w1")];
  draft.changelogEntries = [
    {
      id: "cl-1",
      date: "2026-04-28",
      title: "Pulse Tasks Gallery ships",
      summary: "One-click logging for standard Neo Pulse workflows.",
      highlights: ["Tasks Gallery modal", "Summary email writer"],
      sections: [
        {
          heading: "Manager",
          items: ["Append Neo Digital Changelog to weekly Summary emails."],
        },
      ],
    },
  ];
  draft.seoUpdates = [
    makeListItem(
      "April 2026 core update: Google finished its broad core rollout; client focus stays on helpful local depth.",
      "seo-1",
    ),
  ];
  return draft;
}

describe("task summary email builder", () => {
  it("renders portfolio pulse bar, 2-tile visual metric graphs, and Done tasks without em dashes", () => {
    const html = buildTaskSummaryEmailHtml(sampleDraft());
    expect(html).toContain("#0a0a0a");
    expect(html).toContain("#141416");
    expect(html).toContain('bgcolor="#0a0a0a"');
    expect(html).toContain('bgcolor="#141416"');
    expect(html).toContain("Weekly highlights");
    expect(html).toContain("Monthly highlights");
    expect(html).toContain("Anomalies to watch");
    expect(html).toContain("Client highlights");
    expect(html).toContain("Client pulse (2 sites)");
    expect(html).toContain("1 Improving");
    expect(html).toContain("1 Neutral");
    expect(html).toContain("Blind Magic");
    expect(html).toContain("Improving");
    expect(html).toContain("Nov vs Oct GA4 sessions");
    expect(html).toContain("1,357");
    expect(html).toContain("+19%");
    expect(html).not.toContain("font-size:24px;font-weight:700");
    expect(html).toContain("1,357</span><span");
    expect(html).toContain("AI visibility");
    expect(html).toContain("40.4%");
    expect(html).toContain(">Visibility</td>");
    expect(html).toContain(">Sentiment</td>");
    expect(html).toContain(">40.4%</td>");
    expect(html).toContain(">Done</div>");
    expect(html).toContain("Blog optimization");
    expect(html).toContain("background-color:#0d0d0f");
    expect(html).toContain('bgcolor="#0d0d0f"');
    expect(html).toContain("border-left:4px solid #22c55e");
    expect(html).not.toContain("Done this week");
    expect(html).not.toContain("In progress");
    expect(html).not.toContain("UNCLEAR");
    expect(html).not.toContain("—");
    expect(html).toContain("Waiting on you");
    expect(html).toContain("Neo Digital Changelog");
    expect(html).toContain("Google News");
    expect(html).toContain("color-scheme:dark");
  });

  it("omits Done block and anomalies when empty", () => {
    const draft = sampleDraft();
    draft.anomalies = [];
    draft.clientCards = draft.clientCards.map((card) => ({ ...card, doneTasks: [] }));
    const html = buildTaskSummaryEmailHtml(draft);
    expect(html).not.toContain("Anomalies to watch");
    expect(html).not.toContain(">Done</div>");
    expect(buildTaskSummaryEmailText(draft)).not.toContain("ANOMALIES");
  });

  it("prints portfolio pulse, metrics, and Done tasks in plain text", () => {
    const text = buildTaskSummaryEmailText(sampleDraft());
    expect(text).toContain("WEEKLY HIGHLIGHTS");
    expect(text).toContain("MONTHLY HIGHLIGHTS");
    expect(text).toContain("ANOMALIES TO WATCH");
    expect(text).toContain("CLIENT HIGHLIGHTS");
    expect(text).toContain("Portfolio pulse: 1 Improving, 0 Warming phase, 1 Neutral, 0 Declining");
    expect(text).toContain("Blind Magic - IMPROVING");
    expect(text).toContain("Nov GA4 organic sessions: 1,357 (+19%) vs 1,138 Oct | 7d: 312");
    expect(text).toContain("AI visibility: 40.4% (+3 pts)");
    expect(text).toContain("Done");
    expect(text).toContain("- Blog optimization");
    expect(text).not.toContain("DONE THIS WEEK");
    expect(text).not.toContain("IN PROGRESS");
  });

  it("honors section toggles and order", () => {
    const draft = sampleDraft();
    draft.sectionEnabled.waitingOnYou = false;
    draft.sectionOrder = [
      "clientCards",
      "seoUpdates",
      "weeklyHighlights",
      "monthlyHighlights",
      "anomalies",
      "lookingAtNext",
      "waitingOnYou",
      "changelog",
      "footer",
    ];
    const html = buildTaskSummaryEmailHtml(draft);
    expect(html).not.toContain("Waiting on you");
    expect(html.indexOf("Client highlights")).toBeLessThan(html.indexOf("Google News"));
    expect(html.indexOf("April 2026 core update:")).toBeLessThan(html.indexOf("Neo Digital Changelog"));
  });

  it("builds matching plain text and subject parts", () => {
    const parts = buildTaskSummaryEmailParts(sampleDraft());
    expect(parts.subject).toBe("Neo Digital Weekly · test");
    expect(parts.text).not.toContain("EXECUTIVE SUMMARY");
    expect(parts.text).toContain("NEO DIGITAL CHANGELOG");
    expect(parts.text).toContain("GOOGLE NEWS");
  });

  it("places full Google News (seoUpdates) at the very top with no smaller duplicate and renders simple flat changelog highlights", () => {
    const draft = sampleDraft();
    const html = buildTaskSummaryEmailHtml(draft);
    expect(html).not.toContain("Executive summary");
    expect(html).not.toContain("Steady week across Blind Spot");
    expect(html).not.toContain("Google finished its April 2026 core update;");
    expect(html).toContain("Google News");
    expect(html).toContain("April 2026 core update:");
    expect(html.indexOf("Google News")).toBeLessThan(html.indexOf("Weekly highlights"));
    expect(html.split("Google News").length - 1).toBe(1);
    expect(html).toContain("Neo Digital Changelog");
    expect(html).toContain("Tasks Gallery modal");
    expect(html).not.toContain("2026-04-28");
  });

  it("drops legacy task dump sections and moves Google News (seoUpdates) to the top on normalize", () => {
    const legacy = {
      ...sampleDraft(),
      sectionOrder: ["executive", "lookingAtNext", "doneThisWeek", "inProgress", "changelog", "seoUpdates", "footer"],
      doneThisWeek: [makeListItem("Old task", "d1")],
    } as unknown as TaskSummaryEmailDraft;
    const draft = normalizeTaskSummaryDraft(legacy);
    expect(draft.sectionOrder).toEqual([
      "seoUpdates",
      "weeklyHighlights",
      "monthlyHighlights",
      "anomalies",
      "clientCards",
      "lookingAtNext",
      "changelog",
      "footer",
    ]);
    expect(draft.executiveGoogleNews).toBe("");
    expect("doneThisWeek" in draft).toBe(false);
  });

  it("renders Warming phase cards with YoY month labels and preserves warming tone on normalize", () => {
    const draft = sampleDraft();
    draft.clientCards[1] = {
      id: "client-site-cs",
      siteId: "site-cs",
      name: "Custom Shades of London",
      tone: "warming",
      subtitle: "Warming phase (added Nov 2026), AI visibility 52%",
      metrics: {
        sessionsMonthly: 240,
        sessionsMonthlyPrior: 125,
        sessionsMonthlyPct: 92,
        sessions7d: 58,
        monthLabel: "Nov '26",
        priorMonthLabel: "Nov '25",
        comparison: "yoy",
        addedDate: "2026-11-10",
        warmingPhase: true,
        aiVisibilityPct: 52,
        aiVisibilityDelta: 4,
      },
      doneTasks: [],
      callout: "Onboarding underway with strong early year-over-year baseline.",
      enabled: true,
    };
    const normalized = normalizeTaskSummaryDraft(draft);
    expect(normalized.clientCards[1]?.tone).toBe("warming");
    const html = buildTaskSummaryEmailHtml(normalized);
    expect(html).toContain("1 Warming phase");
    expect(html).toContain("border-left:4px solid #f59e0b");
    expect(html).toContain("Nov &#39;26 vs Nov &#39;25 GA4 sessions");
    expect(html).toContain("Added Nov 2026");
  });

  it("renders blue Google Doc icon to the left of tasks without Open Doc text, strips redundant client prefix, omits Pulse documents from Executive Summary, and uses black row-separated list", () => {
    const docUrl = "https://docs.google.com/document/d/1IzHpVas4j3EQ3ejpvgcjIkGRIyhdXaPaXfsEKgmr0rs/edit";
    const docUrl2 = "https://docs.google.com/document/d/1SecondDocIdForLineSepTest/edit";
    const pulseDocUrl = "https://docs.google.com/document/d/1ki83Pa5itnx-5Lhv_vQjPC1iB6JEDXTP8EEWnLwD3sQ/edit";
    const nextDocUrl = "https://docs.google.com/document/d/1NextTaskDocUrl/edit";
    const draft = sampleDraft();
    draft.clientCards[0] = {
      ...draft.clientCards[0]!,
      doneTasks: [
        makeListItem("Blind Magic: Cellular Shade Buyer Questions", "done-218", docUrl),
        makeListItem("Blind Magic: Refresh title tags on core product pages", "done-219", docUrl2),
      ],
    };
    draft.executiveDocs = [
      makeListItem("NEO Pulse: Weekly Summary Email GA4 and Seasonality", "exec-doc-155", pulseDocUrl),
    ];
    draft.lookingAtNext = [
      makeListItem("Finish Blind Spot FAQ rewrite", "n1", nextDocUrl),
    ];

    const normalized = normalizeTaskSummaryDraft(draft);
    expect(normalized.clientCards[0]?.doneTasks[0]?.url).toBe(docUrl);
    expect(normalized.executiveDocs).toEqual([]);

    const html = buildTaskSummaryEmailHtml(normalized);
    expect(html).toContain(`href="${docUrl}"`);
    expect(html).toContain(DEFAULT_GOOGLE_DOCS_ICON_URL);
    expect(html).toContain("Cellular Shade Buyer Questions");
    expect(html).not.toContain("Blind Magic: Cellular Shade Buyer Questions");
    expect(html).not.toContain("Open Doc");
    expect(html).not.toContain("View &rarr;");
    expect(html).toContain('bgcolor="#000000"');
    expect(html).toContain("border-bottom:1px solid #27272a");
    expect(html.indexOf(DEFAULT_GOOGLE_DOCS_ICON_URL)).toBeLessThan(
      html.indexOf("Cellular Shade Buyer Questions"),
    );
    expect(html).not.toContain("Documents");
    expect(html).not.toContain(`href="${pulseDocUrl}"`);
    expect(html).toContain(`href="${nextDocUrl}"`);

    const text = buildTaskSummaryEmailText(normalized);
    expect(text).toContain(`- Cellular Shade Buyer Questions (${docUrl})`);
    expect(text).not.toContain("Blind Magic: Cellular Shade Buyer Questions");
    expect(text).not.toContain("DOCUMENTS");
    expect(text).not.toContain(pulseDocUrl);
  });

  it("renders per-client Up next open tasks with Google Doc links in HTML and plain text", () => {
    const auditDoc = "https://docs.google.com/document/d/1AuditUpNextDoc/edit";
    const draft = sampleDraft();
    draft.clientCards[0] = {
      ...draft.clientCards[0]!,
      openTasks: [
        makeListItem("Blind Magic: AISEO audit (Due Dec 15, 2026)", "open-256", auditDoc),
      ],
    };
    const html = buildTaskSummaryEmailHtml(draft);
    expect(html).toContain(">Up next</div>");
    expect(html).toContain("AISEO audit (Due Dec 15, 2026)");
    expect(html).not.toContain("Blind Magic: AISEO audit");
    expect(html).toContain(`href="${auditDoc}"`);
    const text = buildTaskSummaryEmailText(draft);
    expect(text).toContain("Up next");
    expect(text).toContain(`- AISEO audit (Due Dec 15, 2026) (${auditDoc})`);
  });
});

describe("task summary email sources", () => {
  it("converts Manager tasks only (no workspace merge)", () => {
    const manager = [
      managerTask({ id: 10, title: "Synced Auto SEO", keyword: "tm-abc" }),
      managerTask({ id: 11, title: "FAQ rewrite", status: "in_progress", completedAt: null }),
    ];
    const converted = managerTasksToSummaryTasks(
      manager,
      new Map([["site-blind-spot", "Blind Spot"]]),
    );
    expect(converted).toHaveLength(2);
    expect(converted.every((row) => row.source === "manager")).toBe(true);
    expect(converted.find((row) => row.id === "manager-10")?.siteName).toBe("Blind Spot");
  });

  it("builds a baseline draft with one client card per client and no task dumps", () => {
    const packet = buildTaskSummarySourcePacket({
      managerTasks: [
        managerTask({ id: 1, title: "Publish Blind Spot post", completedAt: "2026-04-25T10:00:00Z" }),
        managerTask({ id: 2, title: "Draft next week", status: "in_progress", completedAt: null }),
      ],
      rangeStartIso: "2026-04-22",
      rangeEndIso: "2026-04-28",
      siteNameById: new Map([["site-blind-spot", "Blind Spot"]]),
    });
    const draft = buildBaselineTaskSummaryDraft({ packet, metrics: METRICS_FIXTURE });
    expect(packet.completedInPeriod).toHaveLength(1);
    expect(packet.activeInHand).toHaveLength(1);
    expect(draft.clientCards.map((card) => card.name)).toEqual(["Blind Magic", "Blind Spot"]);
    expect(draft.rollupLine).toBe("");
    expect("doneThisWeek" in draft).toBe(false);
  });

  it("builds a packet from checked tasks without requiring completedAt", () => {
    const selected: TaskSummarySourceTask[] = [
      {
        id: "manager-1",
        source: "manager",
        title: "Optimized Blog Posts For BM",
        description: "",
        status: "done",
        siteId: "site-blind-magic",
        siteName: "Blind Magic",
        completedAt: null,
        dueDate: "2026-12-01",
      },
      {
        id: "manager-2",
        source: "manager",
        title: "Next FAQ pass",
        description: "",
        status: "in_progress",
        siteId: "site-blind-magic",
        siteName: "Blind Magic",
        completedAt: null,
        dueDate: null,
      },
      {
        id: "manager-3",
        source: "manager",
        title: "Cross account note",
        description: "",
        status: "todo",
        siteId: "",
        siteName: "Across accounts",
        completedAt: null,
        dueDate: null,
      },
    ];
    const packet = buildTaskSummaryPacketFromSelection({
      selectedTasks: selected,
      rangeStartIso: "2026-11-25",
      rangeEndIso: "2026-12-01",
    });
    expect(packet.completedInPeriod).toHaveLength(1);
    expect(packet.completedInPeriod[0]?.title).toBe("Optimized Blog Posts For BM");
    expect(packet.activeInHand).toHaveLength(2);
    expect(packet.bySite).toHaveLength(1);
    expect(packet.crossAccount.activeInHand).toHaveLength(1);
    expect(buildBaselineTaskSummaryDraft({ packet }).clientCards).toEqual([]);
  });
});
