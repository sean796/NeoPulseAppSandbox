// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useAgentRunsRunControls } from "@/contexts/use-agent-runs-run-controls";
import type { AgentRun } from "@/lib/agent-runs-types";

const cancelAgentRunMock = vi.fn();
const deleteAgentRunMock = vi.fn();
const clearAgentRunsMock = vi.fn();

vi.mock("@/lib/agent-runs-api", () => ({
  cancelAgentRun: (...args: unknown[]) => cancelAgentRunMock(...args),
  deleteAgentRun: (...args: unknown[]) => deleteAgentRunMock(...args),
  clearAgentRuns: (...args: unknown[]) => clearAgentRunsMock(...args),
  fetchAgentRuns: vi.fn().mockResolvedValue([]),
  patchAgentRun: vi.fn().mockResolvedValue({ ok: true }),
}));

vi.mock("@/lib/local-dominator/local-dominator-export-job-registry", () => ({
  cancelAllRegisteredLocalDominatorExportJobs: vi.fn().mockResolvedValue(undefined),
  cancelLocalDominatorExportJobForAgentRun: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/tasks-api", () => ({
  cancelTaskExecution: vi.fn().mockResolvedValue(undefined),
  reopenTaskExecutionForResume: vi.fn().mockResolvedValue(undefined),
}));

function makeRun(id: number, status: AgentRun["status"]): AgentRun {
  return {
    id,
    teamId: 1,
    source: "task_manager",
    recipeKey: "entities_content_gap_check",
    recipeTitle: "Entities content gap check",
    status,
    context: {},
    plan: {},
    result: null,
    errorMessage: "",
    clientBatchKey: "",
    startedAt: null,
    finishedAt: null,
    createdAt: "",
    updatedAt: "",
    steps: [],
  } as AgentRun;
}

describe("useAgentRunsRunControls.deleteRun", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    cancelAgentRunMock.mockResolvedValue({ ok: true });
    deleteAgentRunMock.mockResolvedValue({ ok: true });
  });

  it("cancels an active run, removes it from runs, and calls DELETE on the server", async () => {
    let runs = [makeRun(10, "running"), makeRun(11, "done")];
    const setRuns = vi.fn((updater: AgentRun[] | ((prev: AgentRun[]) => AgentRun[])) => {
      runs = typeof updater === "function" ? updater(runs) : updater;
    });
    const setSelectedRunId = vi.fn();
    const refreshRuns = vi.fn().mockResolvedValue(undefined);

    const { result } = renderHook(() =>
      useAgentRunsRunControls({
        teamId: 1,
        runs,
        runsRef: { current: runs },
        sites: [],
        patchRunInList: vi.fn(),
        kickClientAgentRuns: vi.fn(),
        refreshRuns,
        setRuns,
        setSelectedRunId,
      }),
    );

    await act(async () => {
      await result.current.deleteRun(10);
    });

    expect(runs.map((r) => r.id)).toEqual([11]);
    expect(cancelAgentRunMock).toHaveBeenCalledWith(1, 10);
    expect(deleteAgentRunMock).toHaveBeenCalledWith(1, 10);
    expect(refreshRuns).not.toHaveBeenCalled();
  });

  it("deletes a done run without calling cancel first", async () => {
    let runs = [makeRun(11, "done")];
    const setRuns = vi.fn((updater: AgentRun[] | ((prev: AgentRun[]) => AgentRun[])) => {
      runs = typeof updater === "function" ? updater(runs) : updater;
    });

    const { result } = renderHook(() =>
      useAgentRunsRunControls({
        teamId: 1,
        runs,
        runsRef: { current: runs },
        sites: [],
        patchRunInList: vi.fn(),
        kickClientAgentRuns: vi.fn(),
        refreshRuns: vi.fn().mockResolvedValue(undefined),
        setRuns,
        setSelectedRunId: vi.fn(),
      }),
    );

    await act(async () => {
      await result.current.deleteRun(11);
    });

    expect(runs).toEqual([]);
    expect(cancelAgentRunMock).not.toHaveBeenCalled();
    expect(deleteAgentRunMock).toHaveBeenCalledWith(1, 11);
  });
});
