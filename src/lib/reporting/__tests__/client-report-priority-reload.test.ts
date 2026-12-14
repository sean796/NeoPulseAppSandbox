import { describe, expect, it } from "vitest";
import type { AgentRun } from "@/lib/agent-runs-types";
import {
  siteRunJustFinished,
  snapshotRunStatuses,
} from "@/lib/reporting/client-report-priority-reload";

function run(partial: Partial<AgentRun> & Pick<AgentRun, "id" | "status" | "taskId">): AgentRun {
  return {
    teamId: 1,
    createdBy: 1,
    title: "Neo MCP edit",
    recipeKey: "neo_mcp_edit",
    recipeTitle: "Neo MCP edit",
    source: "task_manager",
    taskTitle: "Add a video walkthrough",
    context: { siteId: "site-1" },
    plan: {},
    result: null,
    errorMessage: "",
    clientBatchKey: "",
    startedAt: null,
    finishedAt: null,
    createdAt: "",
    updatedAt: "",
    ...partial,
  };
}

describe("client report priority reload", () => {
  it("does not treat the first run snapshot as a finished task", () => {
    const runs = [run({ id: 11, status: "done", taskId: 4 })];
    expect(siteRunJustFinished(null, runs, "site-1", [4])).toBe(false);
  });

  it("reloads when a site run moves from running to done", () => {
    const previous = snapshotRunStatuses([run({ id: 11, status: "running", taskId: 4 })]);
    expect(
      siteRunJustFinished(previous, [run({ id: 11, status: "done", taskId: 4 })], "site-1", [4]),
    ).toBe(true);
  });

  it("ignores a historical done run that appears after an empty first snapshot", () => {
    const previous = snapshotRunStatuses([]);
    expect(
      siteRunJustFinished(previous, [run({ id: 11, status: "done", taskId: 4 })], "site-1", [4]),
    ).toBe(false);
  });
});
