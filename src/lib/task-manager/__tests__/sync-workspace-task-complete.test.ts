import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getWorkspaceTask,
  registerWorkspaceTask,
  resetWorkspaceTaskRuntimeForTests,
} from "@/lib/task-manager/runtime-store";
import { syncWorkspaceTaskComplete } from "@/lib/task-manager/sync-workspace-task-complete";
import type { TaskProject, TeamTask } from "@/lib/tasks-types";

const fetchTaskProjects = vi.fn();
const createTaskProject = vi.fn();
const fetchProjectSections = vi.fn();
const fetchAllTeamTasks = vi.fn();
const createProjectTask = vi.fn();
const updateTask = vi.fn();

vi.mock("@/lib/tasks-api", () => ({
  fetchTaskProjects: (...args: unknown[]) => fetchTaskProjects(...args),
  createTaskProject: (...args: unknown[]) => createTaskProject(...args),
  fetchProjectSections: (...args: unknown[]) => fetchProjectSections(...args),
  fetchAllTeamTasks: (...args: unknown[]) => fetchAllTeamTasks(...args),
  createProjectTask: (...args: unknown[]) => createProjectTask(...args),
  updateTask: (...args: unknown[]) => updateTask(...args),
}));

function trackedProject(): TaskProject {
  return {
    id: 7,
    teamId: 1,
    keyword: "tracked-work",
    title: "Tracked Work",
    description: "",
    wordpressSiteId: null,
    isAutomation: false,
    sortOrder: 0,
    createdAt: "",
    updatedAt: "",
    payload: {},
  } as TaskProject;
}

function teamTask(partial: Partial<TeamTask> & Pick<TeamTask, "id" | "title">): TeamTask {
  return {
    teamId: 1,
    projectId: 7,
    sectionId: 1,
    parentTaskId: 0,
    status: "done",
    sortOrder: 0,
    completedAt: "2026-04-28T12:00:00Z",
    createdAt: "2026-04-28T12:00:00Z",
    updatedAt: "2026-04-28T12:00:00Z",
    payload: {},
    keyword: "",
    description: "",
    dueDate: "",
    assigneeIds: [],
    tagIds: [],
    projectTitle: "Tracked Work",
    ...partial,
  };
}

beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
  });
  fetchTaskProjects.mockReset();
  createTaskProject.mockReset();
  fetchProjectSections.mockReset();
  fetchAllTeamTasks.mockReset();
  createProjectTask.mockReset();
  updateTask.mockReset();
  fetchTaskProjects.mockResolvedValue([trackedProject()]);
  fetchProjectSections.mockResolvedValue([{ id: 1, title: "General" }]);
  fetchAllTeamTasks.mockResolvedValue([]);
});

afterEach(() => {
  resetWorkspaceTaskRuntimeForTests();
  vi.unstubAllGlobals();
});

describe("syncWorkspaceTaskComplete", () => {
  it("marks the workspace task done and creates a Manager task", async () => {
    const workspace = registerWorkspaceTask({
      id: "tm-sync-1",
      title: "Auto SEO Blind Spot",
      kind: "auto_seo",
      siteId: "site-blind-spot",
      href: "/generator/opt",
    });
    createProjectTask.mockResolvedValue({
      ok: true,
      task: teamTask({
        id: 42,
        title: "Auto SEO Blind Spot",
        keyword: workspace.id,
        wordpressSiteId: "site-blind-spot",
      }),
    });

    const result = await syncWorkspaceTaskComplete({
      teamId: 1,
      taskId: workspace.id,
      assigneeUserId: 9,
      siteNameById: new Map([["site-blind-spot", "Blind Spot"]]),
    });

    expect(result.ok).toBe(true);
    expect(createProjectTask).toHaveBeenCalledTimes(1);
    expect(createProjectTask.mock.calls[0]?.[2]).toMatchObject({
      keyword: workspace.id,
      status: "done",
      wordpressSiteId: "site-blind-spot",
      assigneeIds: [9],
    });
    expect(getWorkspaceTask(workspace.id)?.status).toBe("done");
    expect(getWorkspaceTask(workspace.id)?.syncedTeamTaskId).toBe(42);
    expect(getWorkspaceTask(workspace.id)?.completedAt).toEqual(expect.any(Number));
  });

  it("updates the existing Manager task on repeated Mark Complete", async () => {
    const workspace = registerWorkspaceTask({
      id: "tm-sync-2",
      title: "Reporting run",
      kind: "gsc_reporting",
      siteId: "site-a",
      href: "/reporting",
    });
    fetchAllTeamTasks.mockResolvedValue([
      teamTask({
        id: 55,
        title: "Reporting run",
        keyword: workspace.id,
        wordpressSiteId: "site-a",
      }),
    ]);
    updateTask.mockResolvedValue({
      ok: true,
      task: teamTask({
        id: 55,
        title: "Reporting run",
        keyword: workspace.id,
        wordpressSiteId: "site-a",
      }),
    });

    const first = await syncWorkspaceTaskComplete({
      teamId: 1,
      taskId: workspace.id,
    });
    const second = await syncWorkspaceTaskComplete({
      teamId: 1,
      taskId: workspace.id,
    });

    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    expect(createProjectTask).not.toHaveBeenCalled();
    expect(updateTask).toHaveBeenCalledTimes(2);
    expect(getWorkspaceTask(workspace.id)?.syncedTeamTaskId).toBe(55);
  });

  it("creates Tracked Work when no project exists", async () => {
    fetchTaskProjects.mockResolvedValueOnce([]);
    createTaskProject.mockResolvedValue({
      ok: true,
      project: trackedProject(),
    });
    const workspace = registerWorkspaceTask({
      id: "tm-sync-3",
      title: "Unassigned run",
      kind: "auto_seo",
      href: "/generator/opt",
    });
    createProjectTask.mockResolvedValue({
      ok: true,
      task: teamTask({ id: 70, title: "Unassigned run", keyword: workspace.id }),
    });

    const result = await syncWorkspaceTaskComplete({
      teamId: 1,
      taskId: workspace.id,
    });

    expect(result.ok).toBe(true);
    expect(createTaskProject).toHaveBeenCalledTimes(1);
    expect(createTaskProject.mock.calls[0]?.[1]).toMatchObject({
      keyword: "tracked-work",
      title: "Tracked Work",
    });
  });
});
