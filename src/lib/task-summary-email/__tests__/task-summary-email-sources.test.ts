import { describe, expect, it } from "vitest";
import {
  buildBaselineTaskSummaryDraft,
  buildTaskSummaryPacketFromSelection,
} from "@/lib/task-summary-email/task-summary-email-sources";
import type { TaskSummarySourceTask } from "@/lib/task-summary-email/task-summary-email-types";
import { METRICS_FIXTURE } from "./task-summary-email-fixtures";

function task(partial: Partial<TaskSummarySourceTask> & Pick<TaskSummarySourceTask, "id" | "title">): TaskSummarySourceTask {
  return {
    source: "manager",
    description: "",
    status: "done",
    siteId: "",
    siteName: "",
    completedAt: "2026-12-01",
    dueDate: null,
    ...partial,
  };
}

describe("task-summary-email-sources multi-client", () => {
  it("buckets one multi-client task into each site", () => {
    const packet = buildTaskSummaryPacketFromSelection({
      selectedTasks: [
        task({
          id: "manager-1",
          title: "Shared SEO pass",
          siteId: "site-a",
          siteName: "Client A",
          siteIds: ["site-a", "site-b"],
          siteNames: ["Client A", "Client B"],
        }),
      ],
      rangeStartIso: "2026-11-25",
      rangeEndIso: "2026-12-01",
    });
    expect(packet.completedInPeriod).toHaveLength(1);
    expect(packet.bySite.map((s) => s.siteName).sort()).toEqual(["Client A", "Client B"]);
    expect(packet.bySite.every((s) => s.completedInPeriod.length === 1)).toBe(true);
    const draft = buildBaselineTaskSummaryDraft({ packet });
    expect(draft.rollupLine).toBe("");
    expect(draft.executiveSummary.map((row) => row.text)).toEqual([
      "Client A: 1 completed.",
      "Client B: 1 completed.",
    ]);
  });

  it("attaches completed task titles onto matching client cards", () => {
    const packet = buildTaskSummaryPacketFromSelection({
      selectedTasks: [
        task({
          id: "manager-10",
          title: "Blog optimization",
          siteId: "site-bm",
          siteName: "Blind Magic",
        }),
        task({
          id: "manager-11",
          title: "Title refresh",
          siteId: "site-bm",
          siteName: "Blind Magic",
        }),
        task({
          id: "manager-12",
          title: "Unrelated draft",
          siteId: "site-other",
          siteName: "Other",
        }),
      ],
      rangeStartIso: "2026-11-25",
      rangeEndIso: "2026-12-01",
    });
    const draft = buildBaselineTaskSummaryDraft({ packet, metrics: METRICS_FIXTURE });
    const magic = draft.clientCards.find((card) => card.siteId === "site-bm");
    const spot = draft.clientCards.find((card) => card.siteId === "site-bs");
    expect(magic?.doneTasks.map((row) => row.text)).toEqual(["Blog optimization", "Title refresh"]);
    expect(spot?.doneTasks).toEqual([]);
  });

  it("includes formatted due dates on lookingAtNext", () => {
    const packet = buildTaskSummaryPacketFromSelection({
      selectedTasks: [
        task({
          id: "manager-2",
          title: "Blog audit and optimize",
          status: "in_progress",
          completedAt: null,
          dueDate: "2026-12-08",
          siteId: "site-blind-spot",
          siteName: "Blind Spot",
        }),
        task({
          id: "manager-3",
          title: "FAQ refresh",
          status: "todo",
          completedAt: null,
          dueDate: "2026-12-10",
          siteId: "site-blind-spot",
          siteName: "Blind Spot",
        }),
      ],
      rangeStartIso: "2026-12-01",
      rangeEndIso: "2026-12-07",
    });
    const draft = buildBaselineTaskSummaryDraft({ packet });
    expect(draft.lookingAtNext.map((row) => row.text)).toEqual([
      "Blog audit and optimize (Due Dec 8, 2026)",
      "FAQ refresh (Due Dec 10, 2026)",
    ]);
  });

  it("attaches more than 3 completed tasks and audit runs onto matching client cards", () => {
    const packet = buildTaskSummaryPacketFromSelection({
      selectedTasks: [
        task({ id: "manager-1", title: "Task 1", siteId: "site-bm", siteName: "Blind Magic" }),
        task({ id: "manager-2", title: "Task 2", siteId: "site-bm", siteName: "Blind Magic" }),
        task({ id: "manager-3", title: "Task 3", siteId: "site-bm", siteName: "Blind Magic" }),
        task({
          id: "agent-run-4",
          source: "agent_run",
          title: "AISEO Blog Audit (10 pages)",
          siteId: "site-bm",
          siteName: "Blind Magic",
        }),
        task({
          id: "agent-run-5",
          source: "agent_run",
          title: "Cannibalization Audit (4 redirects)",
          siteId: "site-bm",
          siteName: "Blind Magic",
        }),
      ],
      rangeStartIso: "2026-11-25",
      rangeEndIso: "2026-12-01",
    });
    const draft = buildBaselineTaskSummaryDraft({ packet, metrics: METRICS_FIXTURE });
    const magic = draft.clientCards.find((card) => card.siteId === "site-bm");
    expect(magic?.doneTasks.map((row) => row.text)).toEqual([
      "Task 1",
      "Task 2",
      "Task 3",
      "AISEO Blog Audit (10 pages)",
      "Cannibalization Audit (4 redirects)",
    ]);
  });

  it("propagates Google Doc links onto client Done tasks and unmapped tasks into executiveDocs", () => {
    const bmDoc = "https://docs.google.com/document/d/doc-bm-218/edit";
    const pulseDoc = "https://docs.google.com/document/d/doc-pulse-155/edit";
    const packet = buildTaskSummaryPacketFromSelection({
      selectedTasks: [
        task({
          id: "manager-218",
          title: "Cellular Shade Buyer Questions",
          siteId: "site-bm",
          siteName: "Blind Magic",
          links: [
            { url: "https://blindmagic.com/blog/honeycomb-shades-vs-solera-soft/", label: "Live post" },
            { url: bmDoc, label: "Executive Hand-Off Report" },
          ],
        }),
        task({
          id: "manager-155",
          title: "Weekly Summary Email GA4 and Seasonality",
          siteId: "neo-pulse-internal",
          siteName: "NEO Pulse",
          links: [{ url: pulseDoc, label: "Hand-Off Doc" }],
        }),
      ],
      rangeStartIso: "2026-12-05",
      rangeEndIso: "2026-12-11",
    });

    const draft = buildBaselineTaskSummaryDraft({ packet, metrics: METRICS_FIXTURE });
    const magic = draft.clientCards.find((card) => card.siteId === "site-bm");
    expect(magic?.doneTasks[0]?.url).toBe(bmDoc);
    expect(draft.executiveDocs).toHaveLength(1);
    expect(draft.executiveDocs?.[0]?.text).toBe("NEO Pulse: Weekly Summary Email GA4 and Seasonality");
    expect(draft.executiveDocs?.[0]?.url).toBe(pulseDoc);
  });
});
