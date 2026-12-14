/**
 * Detect a client-report run that just finished so Priority Fixes can reload task links.
 */

import { agentRunSiteId } from "@/lib/agent-runs/agent-run-batch-key";
import type { AgentRun } from "@/lib/agent-runs-types";

export function siteRunBelongsToClient(
  run: AgentRun,
  siteId: string,
  taskIds: number[],
): boolean {
  if (taskIds.includes(run.taskId)) return true;
  return agentRunSiteId(run) === siteId;
}

export function siteRunJustFinished(
  previousStatusById: Map<number, string> | null,
  runs: AgentRun[],
  siteId: string,
  taskIds: number[],
): boolean {
  if (previousStatusById === null) return false;
  return runs.some((run) => {
    if (!(run.id > 0) || run.status !== "done") return false;
    if (!siteRunBelongsToClient(run, siteId, taskIds)) return false;
    const previous = previousStatusById.get(run.id);
    return Boolean(previous && previous !== "done");
  });
}

export function snapshotRunStatuses(runs: AgentRun[]): Map<number, string> {
  return new Map(runs.filter((run) => run.id > 0).map((run) => [run.id, run.status]));
}
