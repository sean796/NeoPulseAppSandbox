import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TeamTask } from "@/lib/tasks-types";

const fetchAllTeamTasks = vi.fn();

vi.mock("@/lib/tasks-api-projects", () => ({
  fetchAllTeamTasks: (...args: unknown[]) => fetchAllTeamTasks(...args),
}));

import {
  prefetchAllTeamTasks,
  readCachedTeamTasks,
} from "@/lib/reporting/client-report-team-tasks-cache";

const store = new Map<string, string>();
const mockLocalStorage = {
  getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
  setItem: (key: string, value: string) => {
    store.set(key, String(value));
  },
  removeItem: (key: string) => {
    store.delete(key);
  },
  clear: () => {
    store.clear();
  },
};

Object.defineProperty(globalThis, "localStorage", {
  value: mockLocalStorage,
  configurable: true,
});

function task(id: number, title: string): TeamTask {
  return {
    id,
    title,
    teamId: 7,
    projectId: 1,
    sectionId: 1,
    parentTaskId: 0,
    status: "todo",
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
  };
}

describe("prefetchAllTeamTasks", () => {
  beforeEach(() => {
    fetchAllTeamTasks.mockReset();
    store.clear();
  });

  it("shares one in-flight fetch and writes the cache", async () => {
    let resolveFetch: ((tasks: TeamTask[]) => void) | undefined;
    fetchAllTeamTasks.mockImplementation(
      () =>
        new Promise<TeamTask[]>((resolve) => {
          resolveFetch = resolve;
        }),
    );

    const first = prefetchAllTeamTasks(7);
    const second = prefetchAllTeamTasks(7);
    expect(fetchAllTeamTasks).toHaveBeenCalledTimes(1);

    const rows = [task(11, "Replace hero")];
    resolveFetch?.(rows);
    await expect(first).resolves.toEqual(rows);
    await expect(second).resolves.toEqual(rows);
    expect(readCachedTeamTasks(7)).toEqual(rows);
  });
});
