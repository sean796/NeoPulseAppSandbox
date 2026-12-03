import type {
  TaskFile,
  TaskLink,
  TaskNote,
  TaskProject,
  TaskTag,
  TeamTask,
  TaskStatus,
  TaskExecutionPayload,
  TaskRecurrenceRule,
  TaskScheduleMode,
  TaskExecutionKind,
} from "@/lib/tasks-types";
import type { TaskTriggerConfig } from "@/lib/task-trigger-types";
import type { TeamMember } from "@/lib/teams-types";
import type { WordPressSiteOption } from "@/lib/tasks-types";

export type TaskDetailUpdatePatch = {
  keyword?: string;
  title?: string;
  description?: string;
  links?: TaskLink[];
  status?: TaskStatus;
  assigneeIds?: number[];
  dueDate?: string;
  dueTime?: string;
  tagIds?: string[];
  wordpressSiteId?: string | null;
  wordpressSiteIds?: string[];
  recurrenceRule?: TaskRecurrenceRule;
  scheduleMode?: TaskScheduleMode;
  triggerConfig?: TaskTriggerConfig;
  executionKind?: TaskExecutionKind;
  executionPayload?: TaskExecutionPayload;
};

export type TaskDetailMainPaneProps = {
  task: TeamTask | null;
  notes: TaskNote[];
  files: TaskFile[];
  subtasks: TeamTask[];
  tags: TaskTag[];
  members: TeamMember[];
  siteOptions: WordPressSiteOption[];
  memberNames: Map<number, string>;
  teamId: number | null;
  saving: boolean;
  saveError?: string | null;
  uploading: boolean;
  isAutomationContext?: boolean;
  automationProject?: Pick<TaskProject, "keyword" | "sourceTemplateKeyword"> | null;
  onClose?: () => void;
  onUpdate: (patch: TaskDetailUpdatePatch, taskId?: number) => void;
  mentionMembers: TeamMember[];
  onAddNote: (body: string, mentionUserIds: number[]) => void;
  onUploadFile: (file: File) => void;
  onAddSubtask: (title: string) => void;
  onToggleSubtask: (taskId: number, status: TaskStatus) => void;
  emptyMessage?: string;
};

export type TaskDetailPaneProps = TaskDetailMainPaneProps & {
  open: boolean;
  onClose: () => void;
};

export type TaskDetailAutomationSchedulePanelProps = {
  task: TeamTask;
  executionKind: string;
  executionPayload: TaskExecutionPayload;
  saving: boolean;
  onUpdate: TaskDetailPaneProps["onUpdate"];
};

export type TaskDetailActivityPanelProps = {
  task: TeamTask;
  notes: TaskNote[];
  memberNames: Map<number, string>;
  mentionMembers: TeamMember[];
  saving: boolean;
  onAddNote: TaskDetailPaneProps["onAddNote"];
  teamId: number | null;
  files: TaskFile[];
  commentsOpen: boolean;
};
