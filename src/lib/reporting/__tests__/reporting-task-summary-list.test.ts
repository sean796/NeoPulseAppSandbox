import { describe, expect, it } from "vitest";
import type { WordPressSite } from "@/components/integrations/types";
import { groupReportingTaskSummaryClients } from "@/lib/reporting/reporting-task-summary-list";
import type { TeamTask } from "@/lib/tasks-types";

function site(id: string, name: string, enabled = true): WordPressSite {
  return {
    id,
    name,
    siteUrl: `https://${id}.example`,
    username: "u",
    appPassword: "p",
    connectedAt: 1,
    enabled,
  };
}

function task(partial: Partial<TeamTask> & Pick<TeamTask, "id" | "title">): TeamTask {
  return {
    teamId: 1,
    projectId: 1,
    sectionId: 1,
    parentTaskId: 0,
    status: "open",
    sortOrder: 0,
    completedAt: null,
    createdAt: "",
    updatedAt: "",
    payload: {},
    keyword: "",
    description: "",
    dueDate: "",
    assigneeIds: [],
    tagIds: [],
    projectTitle: "P",
    ...partial,
  };
}

describe("groupReportingTaskSummaryClients", () => {
  it("groups non-archived tasks by site id and keeps multi-client tasks under each client", () => {
    const grouped = groupReportingTaskSummaryClients(
      [site("b", "Beta"), site("a", "Alpha"), site("off", "Disabled", false)],
      [
        task({ id: 1, title: "Alpha: Open audit", wordpressSiteId: "a", status: "todo" }),
        task({ id: 2, title: "Alpha: Done audit", wordpressSiteId: "a", status: "done" }),
        task({ id: 3, title: "Shared work", wordpressSiteIds: ["a", "b"], status: "in_progress" }),
        task({
          id: 4,
          title: "Gone",
          wordpressSiteId: "a",
          archivedAt: "2026-01-01T00:00:00Z",
        }),
      ],
    );

    expect(grouped.map((row) => row.siteId)).toEqual(["a", "b", "off"]);
    expect(grouped[0]?.tasks.map((row) => row.title)).toEqual(["Open audit", "Shared work", "Done audit"]);
    expect(grouped[0]?.tasks[0]?.done).toBe(false);
    expect(grouped[0]?.tasks[2]?.done).toBe(true);
    expect(grouped[1]?.tasks.map((row) => row.title)).toEqual(["Shared work"]);
  });

  it("still lists a client with no attached tasks", () => {
    const grouped = groupReportingTaskSummaryClients([site("a", "Alpha")], []);
    expect(grouped).toHaveLength(1);
    expect(grouped[0]?.tasks).toEqual([]);
  });

  it("still lists a disabled client", () => {
    const grouped = groupReportingTaskSummaryClients([site("off", "Disabled", false)], []);
    expect(grouped).toEqual([{ siteId: "off", siteName: "Disabled", tasks: [] }]);
  });
});
