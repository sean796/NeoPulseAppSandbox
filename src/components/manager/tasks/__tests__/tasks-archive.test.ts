import { describe, expect, it } from "vitest";
import {
  archivedSummariesToTasks,
  buildArchiveCsv,
  daysRemainingUntilCompaction,
  mergeManagerTasksById,
  retentionLabel,
  type TaskArchiveSummary,
} from "@/lib/tasks-archive-types";
import type { TeamTask } from "@/lib/tasks-types";

function task(partial: Partial<TeamTask> & Pick<TeamTask, "id" | "title">): TeamTask {
  return {
    teamId: 1,
    projectId: 1,
    sectionId: 0,
    parentTaskId: 0,
    status: "done",
    sortOrder: 0,
    completedAt: "2026-12-01",
    createdAt: "2026-11-20",
    updatedAt: "2026-12-01",
    payload: {},
    keyword: "task",
    description: "",
    dueDate: "",
    assigneeIds: [],
    tagIds: [],
    projectTitle: "Ops",
    ...partial,
  };
}

const archiveRow = (partial: Partial<TaskArchiveSummary> = {}): TaskArchiveSummary => ({
  id: 9,
  teamId: 1,
  taskId: 44,
  projectId: 1,
  parentTaskId: 0,
  ownerUserId: 2,
  visibility: "shared",
  title: "Archived SEO pass",
  status: "done",
  archivedBy: 2,
  archivedAt: "2026-06-01 00:00:00",
  completedAt: "2026-05-30",
  periodKey: "202606",
  scopeKey: "shared",
  daysRemaining: 170,
  projectTitle: "Ops",
  wordpressSiteId: "site-a",
  wordpressSiteIds: ["site-a"],
  task: task({ id: 44, title: "Archived SEO pass" }),
  ...partial,
});

describe("task archive helpers", () => {
  it("counts remaining retention days from the archive date", () => {
    const now = Date.parse("2026-12-01T00:00:00Z");
    expect(daysRemainingUntilCompaction("2026-06-01 00:00:00", now)).toBe(182);
    expect(daysRemainingUntilCompaction("2025-11-01 00:00:00", now)).toBe(0);
    expect(retentionLabel(12)).toBe("12 days left");
  });

  it("writes a CSV sheet of live archived tasks", () => {
    const csv = buildArchiveCsv([archiveRow()]);
    expect(csv.split("\n")[0]).toContain("daysRemaining");
    expect(csv).toContain("Archived SEO pass");
    expect(csv).toContain('"44"');
  });

  it("merges archived completed tasks into Weekly Summary by task id", () => {
    const active = [task({ id: 1, title: "Live" })];
    const archived = archivedSummariesToTasks([
      archiveRow(),
      archiveRow({ id: 10, taskId: 1, task: task({ id: 1, title: "Duplicate" }) }),
    ]);
    const merged = mergeManagerTasksById(active, archived);
    expect(merged.map((row) => row.id)).toEqual([1, 44]);
  });
});
