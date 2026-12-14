import { fetchAllTeamTasks } from "@/lib/tasks-api-projects";
import type { TeamTask } from "@/lib/tasks-types";
import { readScopedStorage, writeScopedStorage } from "@/lib/reporting/user-cache-scope";

const TEAM_TASKS_CACHE_KEY = "neo-pulse-client-report-team-tasks:v1";
const inflightByTeam = new Map<number, Promise<TeamTask[]>>();

export function teamTasksCacheKey(teamId: number): string {
  return `${TEAM_TASKS_CACHE_KEY}:${teamId}`;
}

export function readCachedTeamTasks(teamId: number): TeamTask[] | null {
  try {
    const raw = readScopedStorage(teamTasksCacheKey(teamId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return null;
    return parsed.filter(
      (row): row is TeamTask =>
        Boolean(row) &&
        typeof row === "object" &&
        typeof (row as TeamTask).id === "number" &&
        typeof (row as TeamTask).title === "string" &&
        typeof (row as TeamTask).status === "string",
    );
  } catch {
    return null;
  }
}

export function writeCachedTeamTasks(teamId: number, tasks: TeamTask[]): void {
  writeScopedStorage(teamTasksCacheKey(teamId), JSON.stringify(tasks));
}

/** Fetch every team task once and keep the client-report cache warm for Portfolio Summary. */
export function prefetchAllTeamTasks(teamId: number): Promise<TeamTask[]> {
  const existing = inflightByTeam.get(teamId);
  if (existing) return existing;
  const pending = fetchAllTeamTasks(teamId)
    .then((all) => {
      writeCachedTeamTasks(teamId, all);
      return all;
    })
    .finally(() => {
      inflightByTeam.delete(teamId);
    });
  inflightByTeam.set(teamId, pending);
  return pending;
}
