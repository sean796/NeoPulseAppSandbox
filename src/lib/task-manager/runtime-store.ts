import {
  isWorkspaceTaskTerminal,
  type StartWorkspaceTaskInput,
  type WorkspaceTask,
  type WorkspaceTaskPatch,
  type WorkspaceTaskRunContext,
} from "@/lib/task-manager/types";
import { resolveTaskHref } from "@/lib/task-manager/task-url";
import { clearAutoSeoBatchCheckpoint } from "@/lib/overview/auto-seo-batch-checkpoint";
import { logger } from "@/lib/logger";

type Listener = () => void;

const STORAGE_KEY = "neo-pulse-workspace-tasks-v1";

let nextId = 1;
const tasks = new Map<string, WorkspaceTask>();
const listeners = new Set<Listener>();

type LiveWindow = Window & {
  __neoPulseOptimizeAllRunId?: number;
  __neoPulseOptimizeAllBusyClear?: () => void;
};

type ControllerHost = typeof globalThis & {
  __neoPulseWorkspaceTaskControllers?: Map<string, AbortController>;
};

/** Survive Vite reload of this module so Cancel still reaches the in-flight run. */
function controllers(): Map<string, AbortController> {
  const host = globalThis as ControllerHost;
  if (!host.__neoPulseWorkspaceTaskControllers) {
    host.__neoPulseWorkspaceTaskControllers = new Map();
  }
  return host.__neoPulseWorkspaceTaskControllers;
}

function stopLiveAutoSeo(): void {
  if (typeof window === "undefined") return;
  const live = window as LiveWindow;
  live.__neoPulseOptimizeAllRunId = (live.__neoPulseOptimizeAllRunId ?? 0) + 1;
  const clearBusy = live.__neoPulseOptimizeAllBusyClear;
  live.__neoPulseOptimizeAllBusyClear = undefined;
  if (typeof clearBusy !== "function") return;
  try {
    clearBusy();
  } catch {
    /* chrome already unmounted */
  }
}
/** Stable snapshot for useSyncExternalStore (must be referentially equal until emit). */
let snapshot: WorkspaceTask[] = [];

function rebuildSnapshot(): void {
  snapshot = Array.from(tasks.values()).sort((a, b) => {
    if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
    if (a.id < b.id) return -1;
    if (a.id > b.id) return 1;
    return 0;
  });
}

function canUseStorage(): boolean {
  return typeof localStorage !== "undefined";
}

function persistSnapshot(): void {
  if (!canUseStorage()) return;
  try {
    if (tasks.size === 0) {
      localStorage.removeItem(STORAGE_KEY);
      return;
    }
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        nextId,
        tasks: Array.from(tasks.values()),
      }),
    );
  } catch {
    /* ignore quota / private mode */
  }
}

function isValidTask(value: unknown): value is WorkspaceTask {
  if (!value || typeof value !== "object") return false;
  const row = value as Partial<WorkspaceTask>;
  return (
    typeof row.id === "string" &&
    row.id.trim().length > 0 &&
    typeof row.title === "string" &&
    typeof row.kind === "string" &&
    typeof row.href === "string" &&
    (row.status === "running" ||
      row.status === "done" ||
      row.status === "error" ||
      row.status === "cancelled") &&
    typeof row.createdAt === "number" &&
    typeof row.updatedAt === "number"
  );
}

function hydrateFromStorage(): void {
  if (!canUseStorage()) return;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as { nextId?: unknown; tasks?: unknown };
    const rows = Array.isArray(parsed.tasks) ? parsed.tasks : [];
    for (const row of rows) {
      if (!isValidTask(row)) continue;
      tasks.set(row.id, row);
    }
    if (typeof parsed.nextId === "number" && Number.isFinite(parsed.nextId) && parsed.nextId > 0) {
      nextId = Math.max(nextId, Math.floor(parsed.nextId));
    }
  } catch {
    /* ignore corrupt storage */
  }
}

hydrateFromStorage();
rebuildSnapshot();

function emit(): void {
  rebuildSnapshot();
  persistSnapshot();
  for (const listener of listeners) listener();
}

function now(): number {
  return Date.now();
}

function patchChanged(current: WorkspaceTask, patch: WorkspaceTaskPatch): boolean {
  for (const key of Object.keys(patch) as (keyof WorkspaceTaskPatch)[]) {
    if (patch[key] !== undefined && patch[key] !== current[key]) return true;
  }
  return false;
}

export function createTaskId(): string {
  const id = `tm-${now().toString(36)}-${nextId}`;
  nextId += 1;
  return id;
}

export function listWorkspaceTasks(): WorkspaceTask[] {
  return snapshot;
}

export function getWorkspaceTaskSnapshot(): WorkspaceTask[] {
  return snapshot;
}

export function getWorkspaceTask(taskId: string): WorkspaceTask | undefined {
  return tasks.get(taskId);
}

export function subscribeWorkspaceTasks(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function logWorkspaceTaskPatch(current: WorkspaceTask, next: WorkspaceTask, patch: WorkspaceTaskPatch): void {
  const tag = `[${next.title}]`;
  if (next.status !== current.status) {
    if (next.status === "done") {
      const detail = next.step?.trim() ? ` · ${next.step.trim()}` : "";
      logger.done(`${tag} Done${detail}`, {
        taskId: next.id,
        kind: next.kind,
        ...(next.currentUrl ? { url: next.currentUrl } : {}),
      });
    } else if (next.status === "error") {
      logger.error(`${tag} Failed: ${next.errorMessage?.trim() || "Task failed"}`, {
        taskId: next.id,
        kind: next.kind,
        ...(next.step ? { step: next.step } : {}),
      });
    } else if (next.status === "cancelled") {
      const reason =
        next.errorMessage?.trim() && next.errorMessage.trim() !== "Cancelled"
          ? `: ${next.errorMessage.trim()}`
          : "";
      logger.warn(`${tag} Cancelled${reason}`, { taskId: next.id, kind: next.kind });
    }
    return;
  }

  const stepChanged = patch.step !== undefined && next.step?.trim() && next.step !== current.step;
  const urlChanged =
    patch.currentUrl !== undefined && next.currentUrl?.trim() && next.currentUrl !== current.currentUrl;
  const pct =
    typeof next.progress === "number" && Number.isFinite(next.progress)
      ? ` (${Math.round(next.progress)}%)`
      : "";

  if (stepChanged) {
    const urlPart = next.currentUrl?.trim() ? ` · ${next.currentUrl.trim()}` : "";
    logger.info(`${tag} ${next.step!.trim()}${pct}${urlPart}`);
  } else if (urlChanged) {
    const label = next.currentTitle?.trim() || next.currentUrl!.trim();
    logger.info(`${tag} ${label}${pct}`, next.currentUrl!.trim());
  }

  if (Array.isArray(patch.logLines) && patch.logLines.length > 0) {
    const prevSet = new Set(current.logLines ?? []);
    const activeStep = next.step?.trim() ?? "";
    for (const line of patch.logLines) {
      const trimmed = line.trim();
      if (!trimmed || prevSet.has(line) || trimmed === activeStep) continue;
      if (trimmed.toLowerCase().includes("fail") || trimmed.toLowerCase().includes("error")) {
        logger.error(`${tag} ${trimmed}`);
      } else {
        logger.info(`${tag} ${trimmed}`);
      }
    }
  }
}

export function patchWorkspaceTask(taskId: string, patch: WorkspaceTaskPatch): WorkspaceTask | undefined {
  const current = tasks.get(taskId);
  if (!current) return undefined;
  if (!patchChanged(current, patch)) return current;
  const next: WorkspaceTask = {
    ...current,
    ...patch,
    updatedAt: now(),
  };
  tasks.set(taskId, next);
  logWorkspaceTaskPatch(current, next, patch);
  emit();
  return next;
}

export function registerWorkspaceTask(input: StartWorkspaceTaskInput & { id?: string }): WorkspaceTask {
  const id = input.id?.trim() || createTaskId();
  const existing = tasks.get(id);
  if (existing) return existing;
  const createdAt = now();
  const task: WorkspaceTask = {
    id,
    title: input.title.trim() || "Task",
    taskName: input.taskName?.trim() || undefined,
    sourceTaskId:
      typeof input.sourceTaskId === "number" && input.sourceTaskId > 0
        ? input.sourceTaskId
        : undefined,
    kind: input.kind.trim() || "task",
    status: "running",
    siteId: input.siteId?.trim() || undefined,
    href: resolveTaskHref(id, input.href),
    agentRunId: input.agentRunId,
    restore: input.restore,
    createdAt,
    updatedAt: createdAt,
  };
  tasks.set(id, task);
  logger.start(`[${task.title}] Started (${task.kind})`, {
    taskId: task.id,
    ...(task.siteId ? { siteId: task.siteId } : {}),
    ...(task.agentRunId ? { agentRunId: task.agentRunId } : {}),
  });
  emit();
  return task;
}

function bindWorkspaceTaskRun(
  taskId: string,
  run: NonNullable<StartWorkspaceTaskInput["run"]>,
): void {
  if (controllers().has(taskId)) return;

  const controller = new AbortController();
  controllers().set(taskId, controller);

  const ctx: WorkspaceTaskRunContext = {
    taskId,
    signal: controller.signal,
    patch: (patch) => {
      patchWorkspaceTask(taskId, patch);
    },
  };

  void (async () => {
    try {
      await run(ctx);
      if (controller.signal.aborted) {
        patchWorkspaceTask(taskId, {
          status: "cancelled",
          errorMessage: "Cancelled",
        });
        return;
      }
      const latest = tasks.get(taskId);
      if (latest && !isWorkspaceTaskTerminal(latest.status)) {
        patchWorkspaceTask(taskId, { status: "done", progress: 100 });
      }
    } catch (err) {
      if (controller.signal.aborted) {
        patchWorkspaceTask(taskId, {
          status: "cancelled",
          errorMessage: "Cancelled",
        });
        return;
      }
      const message = err instanceof Error ? err.message : String(err);
      patchWorkspaceTask(taskId, {
        status: "error",
        errorMessage: message || "Task failed",
      });
    } finally {
      controllers().delete(taskId);
    }
  })();
}

export async function startWorkspaceTask(input: StartWorkspaceTaskInput): Promise<WorkspaceTask> {
  const task = registerWorkspaceTask(input);
  if (!input.run) return task;
  bindWorkspaceTaskRun(task.id, input.run);
  return task;
}

/** Re-attach a live executor to a persisted running task (reload / Vite resume). */
export function resumeWorkspaceTaskRun(
  taskId: string,
  run: NonNullable<StartWorkspaceTaskInput["run"]>,
): boolean {
  const task = tasks.get(taskId);
  if (!task || isWorkspaceTaskTerminal(task.status)) return false;
  if (controllers().has(taskId)) return false;
  logger.start(`[${task.title}] Resuming (${task.kind})`, { taskId });
  patchWorkspaceTask(taskId, { status: "running", errorMessage: undefined });
  bindWorkspaceTaskRun(taskId, run);
  return true;
}

export function cancelWorkspaceTask(taskId: string): void {
  const current = tasks.get(taskId);
  if (current?.kind === "auto_seo") {
    stopLiveAutoSeo();
    clearAutoSeoBatchCheckpoint(taskId);
  }
  const controller = controllers().get(taskId);
  if (controller) {
    controller.abort();
    controllers().delete(taskId);
  }
  if (current && !isWorkspaceTaskTerminal(current.status)) {
    patchWorkspaceTask(taskId, {
      status: "cancelled",
      errorMessage: "Cancelled",
    });
  }
}

export function dismissWorkspaceTask(taskId: string): void {
  cancelWorkspaceTask(taskId);
  if (!tasks.has(taskId)) return;
  tasks.delete(taskId);
  emit();
}

export function hasRunningWorkspaceTasks(): boolean {
  for (const task of tasks.values()) {
    if (task.status === "running") return true;
  }
  return false;
}

export function latestTerminalWorkspaceTask(): WorkspaceTask | undefined {
  let latest: WorkspaceTask | undefined;
  for (const task of tasks.values()) {
    if (!isWorkspaceTaskTerminal(task.status)) continue;
    if (!latest || task.updatedAt > latest.updatedAt) latest = task;
  }
  return latest;
}

/** Explicit user clear only. Never call on mount or refresh. */
export function clearAllWorkspaceTasks(): void {
  const stopAutoSeo = Array.from(tasks.values()).some((task) => task.kind === "auto_seo");
  if (stopAutoSeo) {
    stopLiveAutoSeo();
    clearAutoSeoBatchCheckpoint();
  }
  for (const controller of controllers().values()) controller.abort();
  controllers().clear();
  tasks.clear();
  nextId = 1;
  emit();
}

/** Clear finished tasks only. Never aborts a running Auto SEO / workspace task. */
export function clearCompletedWorkspaceTasks(): void {
  let changed = false;
  for (const task of Array.from(tasks.values())) {
    if (!isWorkspaceTaskTerminal(task.status)) continue;
    tasks.delete(task.id);
    changed = true;
  }
  if (changed) emit();
}

export function hasLiveWorkspaceTaskController(taskId: string): boolean {
  return controllers().has(taskId);
}

/** Test helper: wipe runtime state. */
export function resetWorkspaceTaskRuntimeForTests(): void {
  clearAllWorkspaceTasks();
}
