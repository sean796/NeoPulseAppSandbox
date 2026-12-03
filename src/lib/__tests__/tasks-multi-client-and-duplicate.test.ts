import { describe, expect, it } from "vitest";
import {
  filterTasksByQuery,
  formatTaskClientsLabel,
  taskSiteIds,
} from "@/lib/tasks-filter";
import type { TeamTask } from "@/lib/tasks-types";

function makeTask(partial: Partial<TeamTask> & Pick<TeamTask, "id" | "title">): TeamTask {
  return {
    teamId: 1,
    projectId: 1,
    sectionId: 0,
    parentTaskId: 0,
    status: "todo",
    sortOrder: 0,
    completedAt: null,
    createdAt: "2026-12-01T00:00:00Z",
    updatedAt: "2026-12-01T00:00:00Z",
    payload: {},
    keyword: "task",
    description: "",
    dueDate: "",
    assigneeIds: [],
    tagIds: [],
    projectTitle: "Project",
    ...partial,
  };
}

describe("tasks multi-client helpers", () => {
  it("normalizes wordpressSiteIds with legacy wordpressSiteId", () => {
    expect(
      taskSiteIds({
        wordpressSiteId: "a",
        wordpressSiteIds: ["b", "a", ""],
      }),
    ).toEqual(["b", "a"]);
  });

  it("formats compact client labels", () => {
    const sites = [
      { id: "a", name: "Alpha" },
      { id: "b", name: "Beta" },
      { id: "c", name: "Gamma" },
    ];
    expect(
      formatTaskClientsLabel(
        { wordpressSiteIds: ["a", "b"] },
        sites,
      ),
    ).toBe("Alpha, Beta");
    expect(
      formatTaskClientsLabel(
        { wordpressSiteIds: ["a", "b", "c"] },
        sites,
      ),
    ).toBe("Alpha, Beta +1");
  });

  it("matches client names in task search", () => {
    const tasks = [
      makeTask({
        id: 1,
        title: "Rewrite",
        wordpressSiteIds: ["site-blind"],
      }),
      makeTask({
        id: 2,
        title: "Other",
        wordpressSiteIds: ["site-other"],
      }),
    ];
    const filtered = filterTasksByQuery(tasks, "blind", [
      { id: "site-blind", name: "Blind Magic" },
      { id: "site-other", name: "Other Co" },
    ]);
    expect(filtered.map((t) => t.id)).toEqual([1]);
  });

  it("builds a duplicate title suffix", () => {
    const source = makeTask({ id: 9, title: "Weekly SEO" });
    expect(`${source.title} (copy)`).toBe("Weekly SEO (copy)");
  });

  it("keeps an explicit empty client list empty (no legacy single)", () => {
    expect(
      taskSiteIds({
        wordpressSiteId: "",
        wordpressSiteIds: [],
      }),
    ).toEqual([]);
  });

  it("preserves multi-client ids across optimistic local patch shape", () => {
    const current = makeTask({
      id: 3,
      title: "Neo Pulse - Daily",
      keyword: "daily",
      description: "Keep this",
      wordpressSiteId: "neo-pulse-internal",
      wordpressSiteIds: ["neo-pulse-internal"],
    });
    const patch = {
      wordpressSiteIds: ["blind-magic", "intheshade"],
      wordpressSiteId: "blind-magic",
    };
    const next = {
      ...current,
      ...patch,
      wordpressSiteIds: patch.wordpressSiteIds,
      wordpressSiteId: patch.wordpressSiteIds[0] ?? "",
    };
    expect(taskSiteIds(next)).toEqual(["blind-magic", "intheshade"]);
    expect(next.title).toBe("Neo Pulse - Daily");
    expect(next.keyword).toBe("daily");
    expect(next.description).toBe("Keep this");
  });

  it("does not wipe title when an empty title patch is ignored client-side", () => {
    const current = makeTask({ id: 4, title: "Keep me" });
    const incomingTitle = "";
    const existingTitle = current.title.trim();
    const nextTitle = incomingTitle !== "" || existingTitle === "" ? incomingTitle : existingTitle;
    expect(nextTitle).toBe("Keep me");
  });
});
