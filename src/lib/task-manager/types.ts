export type WorkspaceTaskStatus = "running" | "done" | "error" | "cancelled";

/** Snapshot of the studio surface where the task was started. */
export type WorkspaceTaskRestore = {
  sitemapSource?: "pages" | "posts" | "sap";
  /** URLs in the Auto SEO batch (Restart re-selects these). */
  autoSeoJobUrls?: string[];
  /** URLs finished before interrupt (Restart skips these when present). */
  autoSeoCompletedUrls?: string[];
  /** Posts or entity pages this fill job must create. */
  fillTargetCount?: number;
  /** Pages already published before an interrupt. */
  fillUploadedPosts?: Array<{ url: string; postId?: number; title?: string }>;
  fillPublishTime?: string;
  fillMonth?: string;
  fillTeamId?: number;
};

export type WorkspaceTaskStepEntry = {
  key: string;
  label: string;
  status: "running" | "done" | "error";
  at?: string;
};

export type WorkspaceTask = {
  id: string;
  title: string;
  /** Human task name when this run executes a specific client/plan task. */
  taskName?: string;
  /** Manager task id when linked to a team task / priority fix plan. */
  sourceTaskId?: number;
  kind: string;
  status: WorkspaceTaskStatus;
  siteId?: string;
  href: string;
  step?: string;
  progress?: number;
  /** One line per completed action, shown in the task log. */
  logLines?: string[];
  /** Structured timeline entries with real timestamps & statuses when backed by server steps. */
  stepEntries?: WorkspaceTaskStepEntry[];
  /** Epoch ms when the underlying server run started (for accurate elapsed time across refreshes). */
  startedAt?: number;
  /** URL of the post/page currently being worked. */
  currentUrl?: string;
  /** Display title for currentUrl when known. */
  currentTitle?: string;
  errorMessage?: string;
  createdAt: number;
  updatedAt: number;
  /** Optional link to an agent-run id when this task mirrors one. */
  agentRunId?: number;
  /** Where to put the user when they click the task. */
  restore?: WorkspaceTaskRestore;
  /** Epoch ms when marked complete (manual or auto). */
  completedAt?: number;
  /** Manager -> Tasks row id synced from Mark Complete. */
  syncedTeamTaskId?: number;
};

export type WorkspaceTaskPatch = Partial<
  Pick<
    WorkspaceTask,
    | "title"
    | "taskName"
    | "sourceTaskId"
    | "status"
    | "step"
    | "progress"
    | "logLines"
    | "stepEntries"
    | "startedAt"
    | "currentUrl"
    | "currentTitle"
    | "errorMessage"
    | "href"
    | "siteId"
    | "agentRunId"
    | "restore"
    | "completedAt"
    | "syncedTeamTaskId"
  >
>;

export type StartWorkspaceTaskInput = {
  title: string;
  taskName?: string;
  sourceTaskId?: number;
  kind: string;
  siteId?: string;
  href?: string;
  agentRunId?: number;
  restore?: WorkspaceTaskRestore;
  /** Background work. Task Manager owns lifecycle; leaving the page does not cancel. */
  run?: (ctx: WorkspaceTaskRunContext) => Promise<void>;
};

export type WorkspaceTaskRunContext = {
  taskId: string;
  signal: AbortSignal;
  patch: (patch: WorkspaceTaskPatch) => void;
};

export function isWorkspaceTaskTerminal(status: WorkspaceTaskStatus): boolean {
  return status === "done" || status === "error" || status === "cancelled";
}
