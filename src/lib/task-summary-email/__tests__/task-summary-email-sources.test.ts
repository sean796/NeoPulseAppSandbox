import { describe, expect, it } from "vitest";
import {
  buildBaselineTaskSummaryDraft,
  buildTaskSummaryPacketFromSelection,
} from "@/lib/task-summary-email/task-summary-email-sources";
import type { TaskSummarySourceTask } from "@/lib/task-summary-email/task-summary-email-types";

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
  it("buckets one multi-client task into each site card", () => {
    const selected: TaskSummarySourceTask[] = [
      task({
        id: "manager-1",
        title: "Shared SEO pass",
        siteId: "site-a",
        siteName: "Client A",
        siteIds: ["site-a", "site-b"],
        siteNames: ["Client A", "Client B"],
      }),
    ];
    const packet = buildTaskSummaryPacketFromSelection({
      selectedTasks: selected,
      rangeStartIso: "2026-11-25",
      rangeEndIso: "2026-12-01",
    });
    expect(packet.completedInPeriod).toHaveLength(1);
    expect(packet.bySite).toHaveLength(2);
    expect(packet.bySite.map((s) => s.siteName).sort()).toEqual(["Client A", "Client B"]);
    expect(packet.bySite.every((s) => s.completedInPeriod.length === 1)).toBe(true);
  });

  it("stores client names once in group with clean task text", () => {
    const selected: TaskSummarySourceTask[] = [
      task({
        id: "manager-1",
        title: "Shared SEO pass",
        siteId: "site-a",
        siteName: "Client A",
        siteIds: ["site-a", "site-b", "site-c"],
        siteNames: ["Client A", "Client B", "Client C"],
      }),
    ];
    const packet = buildTaskSummaryPacketFromSelection({
      selectedTasks: selected,
      rangeStartIso: "2026-11-25",
      rangeEndIso: "2026-12-01",
    });
    const draft = buildBaselineTaskSummaryDraft({ packet });
    expect(packet.bySite).toHaveLength(3);
    expect(draft.rollupLine).toBe("");
    expect(draft.doneThisWeek).toHaveLength(1);
    expect(draft.doneThisWeek[0]?.group).toBe("Client A, Client B, Client C");
    expect(draft.doneThisWeek[0]?.text).toBe("Shared SEO pass");
  });

  it("includes formatted due date on inProgress items and lookingAtNext", () => {
    const selected: TaskSummarySourceTask[] = [
      task({
        id: "manager-2",
        title: "Blog audit and optimize",
        status: "in_progress",
        completedAt: null,
        dueDate: "2026-12-08",
        siteId: "site-blind-spot",
        siteName: "Blind Spot",
        siteIds: ["site-blind-spot", "site-blinds-west"],
        siteNames: ["Blind Spot", "Blinds West"],
      }),
      task({
        id: "manager-3",
        title: "FAQ refresh",
        description: "Update schema and headings",
        status: "todo",
        completedAt: null,
        dueDate: "2026-12-10",
        siteId: "site-blind-spot",
        siteName: "Blind Spot",
        siteIds: ["site-blind-spot"],
        siteNames: ["Blind Spot"],
      }),
    ];
    const packet = buildTaskSummaryPacketFromSelection({
      selectedTasks: selected,
      rangeStartIso: "2026-12-01",
      rangeEndIso: "2026-12-07",
    });
    const draft = buildBaselineTaskSummaryDraft({ packet });
    expect(draft.inProgress.map((row) => ({ group: row.group, text: row.text }))).toEqual([
      {
        group: "Blind Spot",
        text: "FAQ refresh: Update schema and headings (Due Dec 10, 2026)",
      },
      {
        group: "Blind Spot, Blinds West",
        text: "Blog audit and optimize (Due Dec 8, 2026)",
      },
    ]);
    expect(draft.lookingAtNext.map((row) => row.text)).toEqual([
      "Blog audit and optimize (Due Dec 8, 2026)",
      "FAQ refresh (Due Dec 10, 2026)",
    ]);
  });
});
