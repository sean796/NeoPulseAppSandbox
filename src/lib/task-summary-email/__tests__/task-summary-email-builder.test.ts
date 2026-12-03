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
  emptyTaskSummaryDraft,
  makeListItem,
  type TaskSummaryEmailDraft,
  type TaskSummarySourceTask,
} from "@/lib/task-summary-email/task-summary-email-types";
import type { TeamTask } from "@/lib/tasks-types";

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
  draft.rollupLine = "3 completed · 2 in hand";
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
  draft.doneThisWeek = [
    makeListItem("Motorization guide", "d1", "Blind Spot"),
    makeListItem("Complete data repo for all analytic platforms that updates nightly", "d2", "Neo Pulse"),
    makeListItem("Created a report hub that pulls in all data", "d3", "Neo Pulse"),
  ];
  draft.inProgress = [
    makeListItem("FAQ rewrite (Due May 4, 2026)", "ih1", "Blind Spot"),
  ];
  return draft;
}

describe("task summary email builder", () => {
  it("renders dark-card HTML with grouped Done this week and In progress cards", () => {
    const html = buildTaskSummaryEmailHtml(sampleDraft());
    expect(html).toContain("#0a0a0a");
    expect(html).toContain("#141416");
    expect(html).toContain("In progress");
    expect(html).toContain("Done this week");
    expect(html).toContain("FAQ rewrite (Due May 4, 2026)");
    expect(html).toContain("Waiting on you");
    expect(html).toContain("Neo Digital Changelog");
    expect(html).toContain("Pulse Tasks Gallery ships");
    expect(html).toContain("Google News");
    expect(html).toContain("April 2026 core update:");
    expect(html).toContain("color:#84bd00;line-height:1.55;\">•</td>");
    expect(html).not.toContain("UPDATE");
    expect(html).toContain("color-scheme:dark");
    expect(html).toContain("scrollbar-color: hsl(78 100% 37% / 0.85) hsl(0 0% 8% / 0.95)");
    expect(html).not.toContain("—");
    expect(html).toContain(">Neo Pulse</div>");
    expect(html).toContain(">Blind Spot</div>");
    expect(html).toContain("Motorization guide");
    expect(html).not.toContain("Neo Pulse:");
    expect(html).not.toContain("Blind Spot:");
  });

  it("prints each client heading once in plain text", () => {
    const text = buildTaskSummaryEmailText(sampleDraft());
    expect(text).toContain("DONE THIS WEEK");
    expect(text).toContain("  Neo Pulse");
    expect(text).toContain("  - Complete data repo for all analytic platforms that updates nightly");
    expect(text).toContain("  - Created a report hub that pulls in all data");
    expect(text).not.toContain("Neo Pulse:");
    expect(text).not.toContain("Blind Spot:");
    const doneBlock = text.slice(text.indexOf("DONE THIS WEEK"), text.indexOf("IN PROGRESS"));
    expect(doneBlock.match(/^ {2}Neo Pulse$/m)?.length).toBe(1);
    expect(text).toContain("IN PROGRESS");
    expect(text).toContain("  Blind Spot");
    expect(text).toContain("  - FAQ rewrite (Due May 4, 2026)");
  });

  it("honors section toggles and order", () => {
    const draft = sampleDraft();
    draft.sectionEnabled.waitingOnYou = false;
    draft.sectionOrder = [
      "doneThisWeek",
      "inProgress",
      "executive",
      "lookingAtNext",
      "waitingOnYou",
      "changelog",
      "seoUpdates",
      "footer",
    ];
    const html = buildTaskSummaryEmailHtml(draft);
    expect(html).not.toContain("Waiting on you");
    expect(html).not.toContain("Across all accounts");
    expect(html.indexOf("Done this week")).toBeLessThan(html.indexOf("Executive summary"));
    expect(html.indexOf("Neo Digital Changelog")).toBeLessThan(html.indexOf("April 2026 core update:"));
  });

  it("builds matching plain text and subject parts", () => {
    const parts = buildTaskSummaryEmailParts(sampleDraft());
    expect(parts.subject).toBe("Neo Digital Weekly · test");
    expect(parts.text).toContain("EXECUTIVE SUMMARY");
    expect(parts.text).toContain("- Blind Spot completed content work");
    expect(parts.text).toContain("DONE THIS WEEK");
    expect(parts.text).toContain("IN PROGRESS");
    expect(parts.text).toContain("NEO DIGITAL CHANGELOG");
    expect(parts.text).toContain("GOOGLE NEWS");
    expect(parts.text).toContain("April 2026 core update:");
    expect(buildTaskSummaryEmailText(sampleDraft())).toContain("DONE THIS WEEK");
  });

  it("renders executive summary as divider bullets not a paragraph", () => {
    const draft = sampleDraft();
    draft.executiveSummary = [
      makeListItem("Blind Spot completed content work and kept reporting in hand.", "e1"),
      makeListItem("Neo Pulse shipped the white-label report hub for partner AISEO reporting.", "e2"),
    ];
    const html = buildTaskSummaryEmailHtml(draft);
    expect(html).toContain("border-bottom:1px solid #27272a");
    expect(html).toContain("Blind Spot completed content work");
    expect(html).toContain("white-label report hub");
    expect(html).not.toMatch(/Executive summary[\s\S]*<p[\s>]/i);
  });
});

describe("task summary email sources", () => {
  it("converts Manager tasks only (no workspace merge)", () => {
    const manager = [
      managerTask({
        id: 10,
        title: "Synced Auto SEO",
        keyword: "tm-abc",
        wordpressSiteId: "site-blind-spot",
      }),
      managerTask({
        id: 11,
        title: "FAQ rewrite",
        status: "in_progress",
        completedAt: null,
        wordpressSiteId: "site-blind-spot",
      }),
    ];
    const converted = managerTasksToSummaryTasks(
      manager,
      new Map([["site-blind-spot", "Blind Spot"]]),
    );
    expect(converted).toHaveLength(2);
    expect(converted.every((row) => row.source === "manager")).toBe(true);
    expect(converted.find((row) => row.id === "manager-10")?.siteName).toBe("Blind Spot");
  });

  it("builds a baseline draft with doneThisWeek and inProgress groups", () => {
    const packet = buildTaskSummarySourcePacket({
      managerTasks: [
        managerTask({
          id: 1,
          title: "Publish Blind Spot post",
          status: "done",
          completedAt: "2026-04-25T10:00:00Z",
          wordpressSiteId: "site-blind-spot",
        }),
        managerTask({
          id: 2,
          title: "Draft next week",
          status: "in_progress",
          completedAt: null,
          wordpressSiteId: "site-blind-spot",
        }),
      ],
      rangeStartIso: "2026-04-22",
      rangeEndIso: "2026-04-28",
      siteNameById: new Map([["site-blind-spot", "Blind Spot"]]),
    });
    const draft = buildBaselineTaskSummaryDraft({ packet });
    expect(packet.completedInPeriod).toHaveLength(1);
    expect(packet.activeInHand).toHaveLength(1);
    expect(draft.doneThisWeek).toHaveLength(1);
    expect(draft.doneThisWeek[0]?.group).toBe("Blind Spot");
    expect(draft.doneThisWeek[0]?.text).toBe("Publish Blind Spot post");
    expect(draft.inProgress).toHaveLength(1);
    expect(draft.inProgress[0]?.group).toBe("Blind Spot");
    expect(draft.rollupLine).toBe("");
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
    expect(packet.bySite[0]?.siteName).toBe("Blind Magic");
    expect(packet.crossAccount.activeInHand).toHaveLength(1);
    const draft = buildBaselineTaskSummaryDraft({ packet });
    expect(draft.rollupLine).toBe("");
    expect(draft.doneThisWeek[0]?.group).toBe("Blind Magic");
    expect(draft.doneThisWeek[0]?.text).toBe("Optimized Blog Posts For BM");
  });

  it("keeps description context on task text under a client group heading", () => {
    const packet = buildTaskSummaryPacketFromSelection({
      selectedTasks: [
        {
          id: "manager-127",
          source: "manager",
          title: "Blog optimization",
          description: "Reworked and optimized the client's blog posts using the new Pulse optimization flow.",
          status: "done",
          siteId: "wp-1791924906059-1",
          siteName: "Blind Magic",
          completedAt: "2026-12-01",
          dueDate: "2026-12-01",
        },
      ],
      rangeStartIso: "2026-11-25",
      rangeEndIso: "2026-12-01",
    });
    const draft = buildBaselineTaskSummaryDraft({ packet });
    expect(draft.doneThisWeek[0]?.group).toBe("Blind Magic");
    expect(draft.doneThisWeek[0]?.text).toBe(
      "Blog optimization: Reworked and optimized the client's blog posts using the new Pulse optimization flow.",
    );
    const html = buildTaskSummaryEmailHtml(draft);
    expect(html).toContain(">Blind Magic</div>");
    expect(html).toContain("Blog optimization: Reworked and optimized");
    expect(html).not.toContain(">Blind Magic:</");
    expect(html).not.toContain("Blind Magic: Blog optimization");
  });
});
