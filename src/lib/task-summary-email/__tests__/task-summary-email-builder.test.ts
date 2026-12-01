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
  mergeSummarySourceTasks,
} from "@/lib/task-summary-email/task-summary-email-sources";
import {
  emptyTaskSummaryDraft,
  makeListItem,
  type TaskSummaryEmailDraft,
  type TaskSummarySourceTask,
} from "@/lib/task-summary-email/task-summary-email-types";
import type { TeamTask } from "@/lib/tasks-types";
import type { WorkspaceTask } from "@/lib/task-manager/types";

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

function workspaceTask(
  partial: Partial<WorkspaceTask> & Pick<WorkspaceTask, "id" | "title">,
): WorkspaceTask {
  return {
    kind: "auto_seo",
    status: "done",
    href: "/generator/opt",
    createdAt: Date.parse("2026-04-27T12:00:00Z"),
    updatedAt: Date.parse("2026-04-28T12:00:00Z"),
    completedAt: Date.parse("2026-04-28T12:00:00Z"),
    siteId: "site-blind-spot",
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
  draft.rollupLine = "3 completed · 2 in hand";
  draft.lookingAtNext = [makeListItem("Finish Blind Spot FAQ rewrite", "n1")];
  draft.waitingOnYou = [makeListItem("Approve Custom Shades of London draft", "w1")];
  draft.acrossAllAccounts = [makeListItem("Shared reporting template update", "a1")];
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
  draft.siteCards = [
    {
      id: "card-1",
      siteId: "site-blind-spot",
      siteName: "Blind Spot",
      enabled: true,
      tone: "improving",
      statusLabel: "Improving",
      subtitle: "Content and local pages",
      metricLines: ["2 posts optimized"],
      callout: "Keep FAQ live this week.",
      inHand: [makeListItem("FAQ rewrite", "ih1")],
      doneThisWeek: [makeListItem("Motorization guide", "d1")],
    },
  ];
  return draft;
}

describe("task summary email builder", () => {
  it("renders dark-card HTML with site highlight colors and lists", () => {
    const html = buildTaskSummaryEmailHtml(sampleDraft());
    expect(html).toContain("#0a0a0a");
    expect(html).toContain("#141416");
    expect(html).toContain("Blind Spot");
    expect(html).toContain("In hand");
    expect(html).toContain("Done this week");
    expect(html).toContain("FAQ rewrite");
    expect(html).toContain("Waiting on you");
    expect(html).toContain("Neo Digital Changelog");
    expect(html).toContain("Pulse Tasks Gallery ships");
    expect(html).toContain("color:#84bd00;line-height:1.55;\">•</td>");
    expect(html).not.toContain("Content and local pages");
    expect(html).not.toContain("Keep FAQ live this week.");
    expect(html).not.toContain("2 posts optimized");
    expect(html).not.toContain("UPDATE");
    expect(html).toContain("color-scheme:dark");
    expect(html).toContain("scrollbar-color: hsl(78 100% 37% / 0.85) hsl(0 0% 8% / 0.95)");
    expect(html).not.toContain("—");
  });

  it("honors section toggles and order", () => {
    const draft = sampleDraft();
    draft.sectionEnabled.waitingOnYou = false;
    draft.sectionOrder = [
      "siteCards",
      "executive",
      "lookingAtNext",
      "waitingOnYou",
      "acrossAllAccounts",
      "changelog",
      "footer",
    ];
    const html = buildTaskSummaryEmailHtml(draft);
    expect(html).not.toContain("Waiting on you");
    expect(html.indexOf("Blind Spot")).toBeLessThan(html.indexOf("Executive summary"));
    expect(html.indexOf("Across all accounts")).toBeLessThan(html.indexOf("Neo Digital Changelog"));
  });

  it("builds matching plain text and subject parts", () => {
    const parts = buildTaskSummaryEmailParts(sampleDraft());
    expect(parts.subject).toBe("Neo Digital Weekly · test");
    expect(parts.text).toContain("EXECUTIVE SUMMARY");
    expect(parts.text).toContain("- Blind Spot completed content work");
    expect(parts.text).toContain("Blind Spot · Improving");
    expect(parts.text).toContain("NEO DIGITAL CHANGELOG");
    expect(buildTaskSummaryEmailText(sampleDraft())).toContain("Done this week:");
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
  it("dedupes workspace tasks already synced into Manager Tasks", () => {
    const manager = [
      managerTask({
        id: 10,
        title: "Synced Auto SEO",
        keyword: "tm-abc",
        wordpressSiteId: "site-blind-spot",
      }),
    ];
    const workspace = [
      workspaceTask({
        id: "tm-abc",
        title: "Synced Auto SEO",
        syncedTeamTaskId: 10,
      }),
      workspaceTask({
        id: "tm-extra",
        title: "Unsynced run",
        syncedTeamTaskId: undefined,
      }),
    ];
    const merged = mergeSummarySourceTasks(manager, workspace, new Map([["site-blind-spot", "Blind Spot"]]));
    expect(merged).toHaveLength(2);
    expect(merged.some((row) => row.id === "workspace-tm-abc")).toBe(false);
    expect(merged.some((row) => row.id === "workspace-tm-extra")).toBe(true);
    expect(merged.find((row) => row.id === "manager-10")?.siteName).toBe("Blind Spot");
  });

  it("builds a baseline draft grouped by site for the date range", () => {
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
      workspaceTasks: [],
      rangeStartIso: "2026-04-22",
      rangeEndIso: "2026-04-28",
      siteNameById: new Map([["site-blind-spot", "Blind Spot"]]),
    });
    const draft = buildBaselineTaskSummaryDraft({ packet });
    expect(packet.completedInPeriod).toHaveLength(1);
    expect(packet.activeInHand).toHaveLength(1);
    expect(draft.siteCards).toHaveLength(1);
    expect(draft.siteCards[0]?.siteName).toBe("Blind Spot");
    expect(draft.siteCards[0]?.doneThisWeek[0]?.text).toBe("Publish Blind Spot post");
    expect(draft.rollupLine).toContain("1 completed");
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
    expect(draft.rollupLine).toBe("1 completed · 2 in hand");
    expect(draft.siteCards[0]?.doneThisWeek[0]?.text).toBe("Optimized Blog Posts For BM");
  });

  it("includes task description context on site cards and renders bold lead-in", () => {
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
    expect(draft.siteCards[0]?.doneThisWeek[0]?.text).toBe(
      "Blog optimization: Reworked and optimized the client's blog posts using the new Pulse optimization flow.",
    );
    const html = buildTaskSummaryEmailHtml(draft);
    expect(html).toContain(">Blog optimization:</strong> Reworked and optimized");
  });
});
