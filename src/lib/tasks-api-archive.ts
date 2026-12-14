import { backendApiUrl } from "@/lib/wordpress-api/connection";
import { api, readJson } from "@/lib/tasks-api-core";
import type { TeamTask } from "@/lib/tasks-types";
import type {
  TaskArchiveSnapshot,
  TaskArchiveSummary,
  TaskArchiveZipBundle,
  TaskArchiveZipManifestItem,
} from "@/lib/tasks-archive-types";

type ArchiveListResponse = {
  ok?: boolean;
  archives?: TaskArchiveSummary[];
  zips?: TaskArchiveZipBundle[];
  error?: string;
};

export async function fetchTaskArchives(
  teamId: number,
  range?: { from: string; to: string },
): Promise<{ ok: boolean; archives: TaskArchiveSummary[]; zips: TaskArchiveZipBundle[]; error?: string }> {
  const query =
    range && range.from && range.to
      ? `?from=${encodeURIComponent(range.from)}&to=${encodeURIComponent(range.to)}`
      : "";
  const res = await api(`/teams/${teamId}/tasks/archive${query}`);
  const data = await readJson<ArchiveListResponse>(res);
  return {
    ok: Boolean(data.ok),
    archives: Array.isArray(data.archives) ? data.archives : [],
    zips: Array.isArray(data.zips) ? data.zips : [],
    error: data.error,
  };
}

export async function fetchTaskArchiveDetail(
  teamId: number,
  archiveId: number,
): Promise<{ ok: boolean; archive?: TaskArchiveSummary; error?: string }> {
  const res = await api(`/teams/${teamId}/tasks/archive/${archiveId}`);
  const data = await readJson<{ ok?: boolean; archive?: TaskArchiveSummary; error?: string }>(res);
  return { ok: Boolean(data.ok), archive: data.archive, error: data.error };
}

export async function archiveTask(
  teamId: number,
  taskId: number,
): Promise<{ ok: boolean; archive?: TaskArchiveSummary; error?: string }> {
  const res = await api(`/teams/${teamId}/tasks/tasks/${taskId}/archive`, { method: "POST" });
  const data = await readJson<{ ok?: boolean; archive?: TaskArchiveSummary; error?: string }>(res);
  return { ok: Boolean(data.ok), archive: data.archive, error: data.error };
}

export async function archiveTasks(
  teamId: number,
  taskIds: number[],
): Promise<{ ok: boolean; archived: TaskArchiveSummary[]; failed: number[]; error?: string }> {
  const res = await api(`/teams/${teamId}/tasks/archive`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ taskIds }),
  });
  const data = await readJson<{
    ok?: boolean;
    archived?: TaskArchiveSummary[];
    failed?: number[];
    error?: string;
  }>(res);
  return {
    ok: Boolean(data.ok),
    archived: Array.isArray(data.archived) ? data.archived : [],
    failed: Array.isArray(data.failed) ? data.failed : [],
    error: data.error,
  };
}

export async function archiveCompletedTasks(
  teamId: number,
  siteId?: string,
): Promise<{ ok: boolean; archived: TaskArchiveSummary[]; failed: number[]; error?: string }> {
  const res = await api(`/teams/${teamId}/tasks/archive`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(siteId ? { completed: true, siteId } : { completed: true }),
  });
  const data = await readJson<{
    ok?: boolean;
    archived?: TaskArchiveSummary[];
    failed?: number[];
    error?: string;
  }>(res);
  return {
    ok: Boolean(data.ok),
    archived: Array.isArray(data.archived) ? data.archived : [],
    failed: Array.isArray(data.failed) ? data.failed : [],
    error: data.error,
  };
}

export async function restoreTaskArchive(
  teamId: number,
  archiveId: number,
): Promise<{ ok: boolean; task?: TeamTask; error?: string }> {
  const res = await api(`/teams/${teamId}/tasks/archive/${archiveId}/restore`, { method: "POST" });
  const data = await readJson<{ ok?: boolean; task?: TeamTask; error?: string }>(res);
  return { ok: Boolean(data.ok), task: data.task, error: data.error };
}

export async function compactTaskArchives(
  teamId: number,
): Promise<{ ok: boolean; compacted: number; error?: string }> {
  const res = await api(`/teams/${teamId}/tasks/archive/compact`, { method: "POST" });
  const data = await readJson<{ ok?: boolean; compacted?: number; error?: string }>(res);
  return { ok: Boolean(data.ok), compacted: Number(data.compacted ?? 0), error: data.error };
}

export function taskArchiveZipDownloadUrl(teamId: number, zipId: number): string {
  return backendApiUrl(`/teams/${teamId}/tasks/archive/zips/${zipId}`);
}

export async function fetchTaskArchiveZipManifest(
  teamId: number,
  zipId: number,
): Promise<{ ok: boolean; tasks: TaskArchiveZipManifestItem[]; error?: string }> {
  const res = await api(`/teams/${teamId}/tasks/archive/zips/${zipId}/manifest`);
  const data = await readJson<{ ok?: boolean; tasks?: TaskArchiveZipManifestItem[]; error?: string }>(res);
  return {
    ok: Boolean(data.ok),
    tasks: Array.isArray(data.tasks) ? data.tasks : [],
    error: data.error,
  };
}

export async function fetchTaskArchiveZipTask(
  teamId: number,
  zipId: number,
  taskId: number,
): Promise<{ ok: boolean; snapshot?: TaskArchiveSnapshot; error?: string }> {
  const res = await api(`/teams/${teamId}/tasks/archive/zips/${zipId}/tasks/${taskId}`);
  const data = await readJson<{ ok?: boolean; snapshot?: TaskArchiveSnapshot; error?: string }>(res);
  return { ok: Boolean(data.ok), snapshot: data.snapshot, error: data.error };
}
