/**
 * Mark a right-rail Task Manager run complete and sync a matching
 * completed Manager -> Tasks row (create or update, idempotent).
 */

import {
  createProjectTask,
  createTaskProject,
  fetchAllTeamTasks,
  fetchProjectSections,
  fetchTaskProjects,
  updateTask,
} from "@/lib/tasks-api";
import {
  getWorkspaceTask,
  patchWorkspaceTask,
} from "@/lib/task-manager/runtime-store";
import type { WorkspaceTask } from "@/lib/task-manager/types";
import type { TaskProject, TeamTask } from "@/lib/tasks-types";

const TRACKED_WORK_KEYWORD = "tracked-work";
const TRACKED_WORK_TITLE = "Tracked Work";

const inFlight = new Set<string>();

export type SyncWorkspaceTaskCompleteInput = {
  teamId: number;
  taskId: string;
  assigneeUserId?: number;
  siteNameById?: Map<string, string>;
};

export type SyncWorkspaceTaskCompleteResult = {
  ok: boolean;
  task?: WorkspaceTask;
  teamTask?: TeamTask;
  error?: string;
};

function kindLabel(kind: string): string {
  const trimmed = kind.trim();
  if (!trimmed) return "Task";
  return trimmed.replace(/_/g, " ");
}

function descriptionFromTask(task: WorkspaceTask): string {
  const lines: string[] = [];
  lines.push(`Kind: ${kindLabel(task.kind)}`);
  if (task.logLines?.length) {
    lines.push("Log:");
    for (const line of task.logLines.slice(-12)) {
      const trimmed = line.trim();
      if (trimmed) lines.push(`- ${trimmed}`);
    }
  } else if (task.step?.trim()) {
    lines.push(`Last step: ${task.step.trim()}`);
  }
  if (task.currentUrl?.trim()) {
    lines.push(`URL: ${task.currentUrl.trim()}`);
  }
  return lines.join("\n");
}

function resolveTrackedProject(
  projects: TaskProject[],
  siteId: string | undefined,
): TaskProject | null {
  const site = siteId?.trim() || "";
  if (site) {
    const bySite = projects.find(
      (p) => !p.isAutomation && (p.wordpressSiteId ?? "").trim() === site,
    );
    if (bySite) return bySite;
  }
  return (
    projects.find(
      (p) =>
        !p.isAutomation &&
        ((p.keyword ?? "").trim() === TRACKED_WORK_KEYWORD ||
          (p.title ?? "").trim() === TRACKED_WORK_TITLE),
    ) ?? null
  );
}

async function ensureTrackedProject(
  teamId: number,
  siteId: string | undefined,
  siteNameById?: Map<string, string>,
): Promise<{ ok: true; project: TaskProject } | { ok: false; error: string }> {
  const projects = await fetchTaskProjects(teamId);
  const existing = resolveTrackedProject(projects, siteId);
  if (existing) return { ok: true, project: existing };

  const site = siteId?.trim() || "";
  const siteName = site ? (siteNameById?.get(site) ?? site) : "";
  const created = await createTaskProject(teamId, {
    keyword: TRACKED_WORK_KEYWORD,
    title: TRACKED_WORK_TITLE,
    description: "Completed Task Manager runs synced from Pulse.",
    wordpressSiteId: site || null,
    defaultTasks: [],
  });
  if (!created.ok || !created.project) {
    return {
      ok: false,
      error: created.error ?? "Could not create Tracked Work project.",
    };
  }
  if (siteName) {
    void siteName;
  }
  return { ok: true, project: created.project };
}

function findExistingSyncedTask(
  allTasks: TeamTask[],
  workspaceTask: WorkspaceTask,
): TeamTask | null {
  if (
    typeof workspaceTask.syncedTeamTaskId === "number" &&
    workspaceTask.syncedTeamTaskId > 0
  ) {
    const byId = allTasks.find((t) => t.id === workspaceTask.syncedTeamTaskId);
    if (byId) return byId;
  }
  const keyword = workspaceTask.id.trim();
  return allTasks.find((t) => (t.keyword ?? "").trim() === keyword) ?? null;
}

export async function syncWorkspaceTaskComplete(
  input: SyncWorkspaceTaskCompleteInput,
): Promise<SyncWorkspaceTaskCompleteResult> {
  const taskId = input.taskId.trim();
  if (!input.teamId || !taskId) {
    return { ok: false, error: "Team and task are required." };
  }
  if (inFlight.has(taskId)) {
    const current = getWorkspaceTask(taskId);
    return {
      ok: Boolean(current),
      task: current,
      error: current ? undefined : "Mark complete already in progress.",
    };
  }

  const current = getWorkspaceTask(taskId);
  if (!current) {
    return { ok: false, error: "Task not found." };
  }

  inFlight.add(taskId);
  try {
    const completedAt = current.completedAt ?? Date.now();
    const patched =
      patchWorkspaceTask(taskId, {
        status: "done",
        progress: 100,
        completedAt,
        errorMessage: undefined,
      }) ?? getWorkspaceTask(taskId);
    if (!patched) {
      return { ok: false, error: "Could not update Task Manager task." };
    }

    const projectResult = await ensureTrackedProject(
      input.teamId,
      patched.siteId,
      input.siteNameById,
    );
    if (projectResult.ok === false) {
      return { ok: false, error: projectResult.error, task: patched };
    }

    const sections = await fetchProjectSections(input.teamId, projectResult.project.id);
    const sectionId = sections[0]?.id ?? 0;
    const allTasks = await fetchAllTeamTasks(input.teamId);
    const existing = findExistingSyncedTask(allTasks, patched);
    const title = patched.title.trim() || kindLabel(patched.kind);
    const description = descriptionFromTask(patched);
    const assigneeIds =
      typeof input.assigneeUserId === "number" && input.assigneeUserId > 0
        ? [input.assigneeUserId]
        : [];

    let teamTask: TeamTask | undefined;
    if (existing) {
      const updated = await updateTask(input.teamId, existing.id, {
        title,
        description,
        status: "done",
        keyword: patched.id,
        wordpressSiteId: patched.siteId ?? null,
        ...(assigneeIds.length > 0 ? { assigneeIds } : {}),
      });
      if (!updated.ok || !updated.task) {
        return {
          ok: false,
          error: updated.error ?? "Could not update Manager task.",
          task: patched,
        };
      }
      teamTask = updated.task;
    } else {
      const created = await createProjectTask(input.teamId, projectResult.project.id, {
        keyword: patched.id,
        title,
        description,
        status: "done",
        sectionId: sectionId > 0 ? sectionId : undefined,
        wordpressSiteId: patched.siteId ?? null,
        ...(assigneeIds.length > 0 ? { assigneeIds } : {}),
      });
      if (!created.ok || !created.task) {
        return {
          ok: false,
          error: created.error ?? "Could not create Manager task.",
          task: patched,
        };
      }
      teamTask = created.task;
    }

    const next =
      patchWorkspaceTask(taskId, {
        status: "done",
        progress: 100,
        completedAt,
        syncedTeamTaskId: teamTask.id,
      }) ?? patched;

    return { ok: true, task: next, teamTask };
  } finally {
    inFlight.delete(taskId);
  }
}
