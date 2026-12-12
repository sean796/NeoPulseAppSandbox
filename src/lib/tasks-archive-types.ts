import type { TaskFile, TaskNote, TeamTask, TaskVisibility } from "@/lib/tasks-types";

export const TASK_ARCHIVE_RETENTION_DAYS = 365;

export type TaskArchiveSnapshot = {
  task: TeamTask;
  notes: TaskNote[];
  files: TaskFile[];
  subtasks: Array<{
    task: TeamTask;
    notes: TaskNote[];
    files: TaskFile[];
  }>;
};

export type TaskArchiveSummary = {
  id: number;
  teamId: number;
  taskId: number;
  projectId: number;
  parentTaskId: number;
  ownerUserId: number;
  visibility: TaskVisibility;
  title: string;
  status: string;
  archivedBy: number;
  archivedAt: string;
  completedAt: string | null;
  periodKey: string;
  scopeKey: string;
  daysRemaining: number;
  projectTitle: string;
  wordpressSiteId: string;
  wordpressSiteIds: string[];
  task?: TeamTask;
  snapshot?: TaskArchiveSnapshot;
};

export type TaskArchiveZipBundle = {
  id: number;
  teamId: number;
  periodKey: string;
  scopeKey: string;
  storagePath: string;
  taskCount: number;
  byteSize: number;
  originalByteSize: number;
  createdAt: string;
};

export type TaskArchiveZipManifestItem = {
  taskId: number;
  title: string;
  status: string;
  archivedAt: string;
};

export type TaskArchiveTier = "all" | "live" | "zip";

export function daysRemainingUntilCompaction(archivedAt: string, nowMs = Date.now()): number {
  const archivedMs = Date.parse(`${archivedAt.replace(" ", "T")}Z`);
  if (!Number.isFinite(archivedMs)) return 0;
  const endMs = archivedMs + TASK_ARCHIVE_RETENTION_DAYS * 24 * 60 * 60 * 1000;
  const left = Math.ceil((endMs - nowMs) / (24 * 60 * 60 * 1000));
  return left > 0 ? left : 0;
}

export function retentionLabel(daysRemaining: number): string {
  return `${daysRemaining} days left`;
}

function csvCell(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

export function buildArchiveCsv(rows: TaskArchiveSummary[]): string {
  const header = "id,title,status,completedAt,archivedAt,daysRemaining,projectTitle,clientIds";
  const lines = rows.map((row) =>
    [
      csvCell(String(row.taskId)),
      csvCell(row.title),
      csvCell(row.status),
      csvCell(row.completedAt ?? ""),
      csvCell(row.archivedAt),
      csvCell(String(row.daysRemaining)),
      csvCell(row.projectTitle),
      csvCell(row.wordpressSiteIds.join(";")),
    ].join(","),
  );
  return [header, ...lines].join("\n");
}

export function mergeManagerTasksById(active: TeamTask[], extra: TeamTask[]): TeamTask[] {
  const seen = new Set(active.map((task) => task.id));
  const merged = [...active];
  for (const task of extra) {
    if (seen.has(task.id)) continue;
    seen.add(task.id);
    merged.push(task);
  }
  return merged;
}

export function archivedSummariesToTasks(rows: TaskArchiveSummary[]): TeamTask[] {
  const out: TeamTask[] = [];
  for (const row of rows) {
    if (row.task) out.push(row.task);
  }
  return out;
}

export function formatByteCount(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

export function savedBytes(bundle: TaskArchiveZipBundle): number {
  const saved = bundle.originalByteSize - bundle.byteSize;
  return saved > 0 ? saved : 0;
}
