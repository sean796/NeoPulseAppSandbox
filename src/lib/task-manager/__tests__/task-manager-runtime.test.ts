import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cancelWorkspaceTask,
  clearCompletedWorkspaceTasks,
  dismissWorkspaceTask,
  getWorkspaceTask,
  hasLiveWorkspaceTaskController,
  hasRunningWorkspaceTasks,
  listWorkspaceTasks,
  patchWorkspaceTask,
  resetWorkspaceTaskRuntimeForTests,
  startWorkspaceTask,
} from "@/lib/task-manager/runtime-store";
import { buildTaskViewPath, parseTaskIdFromPath, resolveTaskHref } from "@/lib/task-manager/task-url";
import {
  refreshTrackedAgentRuns,
  syncActiveAgentRunsToTasks,
  trackStartedAgentRun,
} from "@/lib/task-manager/adapt-agent-run";
import type { AgentRun } from "@/lib/agent-runs-types";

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
});

afterEach(() => {
  resetWorkspaceTaskRuntimeForTests();
  vi.unstubAllGlobals();
});

describe("task-manager runtime", () => {
  it("starts a task, runs work in background, and marks done", async () => {
    let resolveWork: (() => void) | undefined;
    const work = new Promise<void>((resolve) => {
      resolveWork = resolve;
    });

    const task = await startWorkspaceTask({
      title: "Auto SEO (50)",
      kind: "auto_seo",
      siteId: "site-a",
      href: "/generator/opt",
      run: async (ctx) => {
        ctx.patch({ step: "Optimizing content", progress: 40 });
        await work;
      },
    });

    expect(task.status).toBe("running");
    expect(hasRunningWorkspaceTasks()).toBe(true);
    expect(getWorkspaceTask(task.id)?.step).toBe("Optimizing content");
    expect(getWorkspaceTask(task.id)?.progress).toBe(40);

    resolveWork?.();
    await vi.waitFor(() => {
      expect(getWorkspaceTask(task.id)?.status).toBe("done");
    });
    expect(hasRunningWorkspaceTasks()).toBe(false);
  });

  it("cancelling auto seo aborts the live run", async () => {
    const live = { __neoPulseOptimizeAllRunId: 7 } as Window & {
      __neoPulseOptimizeAllRunId?: number;
    };
    vi.stubGlobal("window", live);
    let signal: AbortSignal | undefined;
    const task = await startWorkspaceTask({
      title: "Auto SEO (45)",
      kind: "auto_seo",
      run: async (ctx) => {
        signal = ctx.signal;
        await new Promise(() => {
          /* stays running until cancel */
        });
      },
    });
    await vi.waitFor(() => {
      expect(signal).toBeDefined();
    });

    cancelWorkspaceTask(task.id);

    expect(signal!.aborted).toBe(true);
    expect(live.__neoPulseOptimizeAllRunId).toBe(8);
    expect(getWorkspaceTask(task.id)?.status).toBe("cancelled");
  });

  it("keeps the task listed after cancel and supports dismiss", async () => {
    const task = await startWorkspaceTask({
      title: "Long job",
      kind: "report",
      run: async () => {
        await new Promise(() => {
          /* never resolves unless cancelled */
        });
      },
    });

    cancelWorkspaceTask(task.id);
    await vi.waitFor(() => {
      expect(getWorkspaceTask(task.id)?.status).toBe("cancelled");
    });

    dismissWorkspaceTask(task.id);
    expect(listWorkspaceTasks().find((item) => item.id === task.id)).toBeUndefined();
  });

  it("patches progress while running", async () => {
    const task = await startWorkspaceTask({
      title: "Patch me",
      kind: "optimize",
    });
    patchWorkspaceTask(task.id, { step: "Uploading", progress: 90 });
    expect(getWorkspaceTask(task.id)?.step).toBe("Uploading");
    expect(getWorkspaceTask(task.id)?.progress).toBe(90);
  });

  it("clearCompletedWorkspaceTasks keeps running Auto SEO controllers alive", async () => {
    let resolveWork: (() => void) | undefined;
    const work = new Promise<void>((resolve) => {
      resolveWork = resolve;
    });
    const running = await startWorkspaceTask({
      title: "Auto SEO (12)",
      kind: "auto_seo",
      run: async () => {
        await work;
      },
    });
    const finished = await startWorkspaceTask({
      title: "Old report",
      kind: "report",
    });
    patchWorkspaceTask(finished.id, { status: "done", progress: 100 });

    clearCompletedWorkspaceTasks();

    expect(getWorkspaceTask(running.id)?.status).toBe("running");
    expect(hasLiveWorkspaceTaskController(running.id)).toBe(true);
    expect(getWorkspaceTask(finished.id)).toBeUndefined();

    resolveWork?.();
    await vi.waitFor(() => {
      expect(getWorkspaceTask(running.id)?.status).toBe("done");
    });
  });
});

describe("task-manager urls", () => {
  it("builds and parses workspace-task paths", () => {
    const href = buildTaskViewPath("tm-abc");
    expect(href).toBe("/workspace-task/tm-abc");
    expect(parseTaskIdFromPath(href)).toBe("tm-abc");
    expect(resolveTaskHref("tm-abc", "/generator/opt")).toBe("/generator/opt");
  });
});

describe("adapt-agent-run", () => {
  const sampleRun = {
    id: 42,
    teamId: 1,
    createdBy: 1,
    title: "Bulk optimize",
    recipeKey: "content_optimizer_bulk",
    recipeTitle: "Content optimizer",
    status: "running",
    source: "task_manager",
    taskId: 0,
    taskTitle: "",
    context: { siteId: "site-b" },
    plan: {},
    result: null,
    errorMessage: "",
    clientBatchKey: "",
    startedAt: null,
    finishedAt: null,
    createdAt: "",
    updatedAt: "",
    steps: [{ id: 1, stepIndex: 0, label: "Inventory", status: "running", createdAt: "" }],
  } as AgentRun;

  it("tracks a freshly started agent run with virtual href", () => {
    const task = trackStartedAgentRun(sampleRun);
    expect(task.agentRunId).toBe(42);
    expect(task.title).toBe("Content optimizer");
    expect(task.taskName).toBe("Bulk optimize");
    expect(task.sourceTaskId).toBeUndefined();
    expect(task.href).toContain("/agent-run/42");
    expect(task.status).toBe("running");
  });

  it("captures taskName and sourceTaskId for linked plan/task runs", () => {
    const postCreatorRun: AgentRun = {
      ...sampleRun,
      id: 77,
      recipeKey: "post_creator",
      recipeTitle: "Post creator",
      title: "Build Hunter Douglas vs ALTA guide",
      taskId: 194,
      taskTitle: "Blind Spot: Build Hunter Douglas vs ALTA guide",
      context: { siteId: "site-blind-spot", taskTitle: "Build Hunter Douglas vs ALTA guide" },
      steps: [{ id: 1, stepIndex: 0, label: "Starting generator worker…", status: "running", createdAt: "" }],
    };
    const task = trackStartedAgentRun(postCreatorRun);
    expect(task.title).toBe("Post creator");
    expect(task.taskName).toBe("Blind Spot: Build Hunter Douglas vs ALTA guide");
    expect(task.sourceTaskId).toBe(194);
    expect(task.siteId).toBe("site-blind-spot");
  });

  it("hydrates taskName and sourceTaskId onto existing tracked runs during sync", () => {
    trackStartedAgentRun({
      ...sampleRun,
      id: 88,
      recipeKey: "post_creator",
      recipeTitle: "Post creator",
      title: "Post creator",
      taskId: 0,
      taskTitle: "",
      context: { siteId: "site-b" },
    });
    expect(getWorkspaceTask("agent-run-88")?.taskName).toBeUndefined();

    syncActiveAgentRunsToTasks([
      {
        ...sampleRun,
        id: 88,
        recipeKey: "post_creator",
        recipeTitle: "Post creator",
        title: "Create patio shade guide",
        taskId: 205,
        taskTitle: "Create patio shade guide",
        context: { siteId: "site-b", taskTitle: "Create patio shade guide" },
      },
    ]);
    const synced = getWorkspaceTask("agent-run-88");
    expect(synced?.taskName).toBe("Create patio shade guide");
    expect(synced?.sourceTaskId).toBe(205);
  });

  it("does not invent tasks from history refresh", () => {
    refreshTrackedAgentRuns([
      { ...sampleRun, id: 99, recipeTitle: "GSC reporting", recipeKey: "gsc_reporting", status: "done" },
    ]);
    expect(listWorkspaceTasks().find((task) => task.agentRunId === 99)).toBeUndefined();
  });

  it("rehydrates active server agent runs into Tasks after refresh", () => {
    syncActiveAgentRunsToTasks([sampleRun]);
    expect(listWorkspaceTasks().find((task) => task.agentRunId === 42)?.status).toBe("running");
  });

  it("persists tasks to localStorage and only clears when asked", async () => {
    await startWorkspaceTask({
      title: "Auto SEO (12)",
      kind: "auto_seo",
      siteId: "site-persist",
      href: "/generator/opt?source=posts",
    });
    const raw = localStorage.getItem("neo-pulse-workspace-tasks-v1");
    expect(raw).toBeTruthy();
    const parsed = JSON.parse(raw!) as { tasks: Array<{ kind: string; status: string }> };
    expect(parsed.tasks.some((task) => task.kind === "auto_seo" && task.status === "running")).toBe(
      true,
    );

    resetWorkspaceTaskRuntimeForTests();
    expect(localStorage.getItem("neo-pulse-workspace-tasks-v1")).toBeNull();
  });

  it("emits console logs for task start, step changes, completion, cancellation, and failure", async () => {
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const doneTask = await startWorkspaceTask({
        title: "Entities package fill",
        kind: "entities_content_gap_check",
        siteId: "site-1",
        run: async (ctx) => {
          ctx.patch({ step: "Clustering grid locations", progress: 35 });
          ctx.patch({ step: "Hydrating entity rows", progress: 60 });
        },
      });
      await vi.waitFor(() => {
        expect(getWorkspaceTask(doneTask.id)?.status).toBe("done");
      });

      const infoLines = infoSpy.mock.calls.map((args) => String(args[0] ?? ""));
      expect(infoLines.some((l) => l.includes("[Entities package fill] Started"))).toBe(true);
      expect(infoLines.some((l) => l.includes("[Entities package fill] Clustering grid locations (35%)"))).toBe(true);
      expect(infoLines.some((l) => l.includes("[Entities package fill] Hydrating entity rows (60%)"))).toBe(true);
      expect(infoLines.some((l) => l.includes("[Entities package fill] Done"))).toBe(true);

      const failTask = await startWorkspaceTask({
        title: "Entities package fill",
        kind: "entities_content_gap_check",
        run: async () => {
          throw new Error("Grid CSV missing");
        },
      });
      await vi.waitFor(() => {
        expect(getWorkspaceTask(failTask.id)?.status).toBe("error");
      });
      const errorLines = errorSpy.mock.calls.map((args) => String(args[0] ?? ""));
      expect(errorLines.some((l) => l.includes("[Entities package fill] Failed: Grid CSV missing"))).toBe(true);

      const cancelTask = await startWorkspaceTask({
        title: "Money page internal links",
        kind: "money_page_internal_links",
      });
      cancelWorkspaceTask(cancelTask.id);
      const warnLines = warnSpy.mock.calls.map((args) => String(args[0] ?? ""));
      expect(warnLines.some((l) => l.includes("[Money page internal links] Cancelled"))).toBe(true);
    } finally {
      infoSpy.mockRestore();
      warnSpy.mockRestore();
      errorSpy.mockRestore();
    }
  });

  it("prints terminal agent run consoleLog events during syncActiveAgentRunsToTasks", () => {
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    try {
      syncActiveAgentRunsToTasks([sampleRun]);
      syncActiveAgentRunsToTasks([
        {
          ...sampleRun,
          status: "done",
          result: {
            consoleLog: [
              { kind: "llm_call", model: "openai/gpt-5", promptChars: 1200, maxTokens: 800 },
              { kind: "llm_done", model: "openai/gpt-5", replyChars: 420, finish: "stop", seconds: 1.4 },
            ],
          },
        },
      ]);
      const infoLines = infoSpy.mock.calls.map((args) => String(args[0] ?? ""));
      expect(infoLines.some((l) => l.includes("[LLM] call -> openai/gpt-5"))).toBe(true);
      expect(infoLines.some((l) => l.includes("[LLM] done <- openai/gpt-5"))).toBe(true);
    } finally {
      infoSpy.mockRestore();
    }
  });
});
