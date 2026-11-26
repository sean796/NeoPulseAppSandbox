import { cancelAgentRun, fetchAgentRuns } from "@/lib/agent-runs-api";
import { markAgentRunCancelledLocally } from "@/lib/agent-runs/executor-cancellation";
import { cancelWorkspaceTask, listWorkspaceTasks } from "@/lib/task-manager/runtime-store";
import type { AgentRunStatus } from "@/lib/agent-runs-types";

const LIVE_RUN: ReadonlySet<AgentRunStatus> = new Set(["queued", "running"]);

/** Stop server runs for a task that is about to be deleted, including the open tab. */
export async function cancelAgentRunsForTask(teamId: number, taskId: number): Promise<void> {
  if (teamId <= 0 || taskId <= 0) return;
  const runs = await fetchAgentRuns(teamId, { taskId });
  const live = runs.filter((run) => LIVE_RUN.has(run.status));
  for (const run of live) {
    markAgentRunCancelledLocally(run.id, teamId);
    const task = listWorkspaceTasks().find((row) => row.agentRunId === run.id);
    if (task) cancelWorkspaceTask(task.id);
  }
  await Promise.all(live.map((run) => cancelAgentRun(teamId, run.id)));
}
