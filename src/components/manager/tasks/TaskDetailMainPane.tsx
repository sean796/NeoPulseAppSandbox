import React, { useCallback, useEffect, useRef, useState } from "react";
import { TaskTokenPanel } from "./TaskTokenPanel";
import {
  TaskFormDatePicker,
  TaskFormInfieldSelect,
  TaskFormTimePicker,
} from "@/components/manager/tasks/TaskFormLayout";
import { TaskAssigneeMultiSelect } from "@/components/manager/tasks/TaskAssigneeMultiSelect";
import { TaskTagMultiSelect } from "@/components/manager/tasks/TaskTagMultiSelect";
import { TaskSubtaskList } from "@/components/manager/tasks/TaskSubtaskList";
import { TaskTriggerFields } from "@/components/manager/tasks/TaskTriggerFields";
import { TaskStudioClientsPanel } from "@/components/manager/tasks/TaskStudioClientsPanel";
import { ensurePostCreatorPayload } from "@/lib/post-creator/post-creator-defaults";
import { automationUsesTriggerUi, resolveEditorialPostCreatorTask } from "@/lib/task-automation-ui";
import { TASK_EXECUTION_KIND_OPTIONS } from "@/lib/task-execution-kind-options";
import type { TaskExecutionKind, TaskRecurrenceRule, TaskStatus } from "@/lib/tasks-types";
import { ensureContentGapCheckPayload } from "@/lib/content-gap/resolve-content-gap-count";
import {
  TASK_RECURRENCE_LABELS,
  TASK_RECURRENCE_RULES,
  TASK_STATUS_LABELS,
  TASK_STATUSES,
} from "@/lib/tasks-types";
import { defaultTaskTriggerConfig } from "@/lib/task-trigger-types";
import { formatTaskClientsLabel, taskSiteIds } from "@/lib/tasks-filter";
import { CalendarDays, Layers, MessageSquare, Paperclip } from "lucide-react";
import type { TaskDetailMainPaneProps } from "@/components/manager/tasks/task-detail-pane-types";
import { TaskDetailAutomationSchedulePanel } from "@/components/manager/tasks/TaskDetailAutomationSchedulePanel";
import { TaskDetailActivityPanel } from "@/components/manager/tasks/TaskDetailActivityPanel";
import { MeetingImportSplash } from "@/components/manager/tasks/MeetingImportSplash";
import {
  STUDIO_ACTION_PILL_ACTIVE_CLASS,
  STUDIO_ACTION_PILL_CLASS,
  STUDIO_CHIP_CLASS,
  STUDIO_COMPOSE_HERO_TITLE_CLASS,
  STUDIO_META_WELL_CLASS,
  STUDIO_ROW_CLASS,
  StudioComposeCard,
} from "@/components/overview/studio/StudioComposeCard";
import { taskFileDownloadUrl } from "@/lib/tasks-api";
import { cn } from "@/lib/utils";

function keywordFromTitle(title: string): string {
  return title
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

export function TaskDetailMainPane({
  task,
  notes,
  files,
  subtasks,
  tags,
  members,
  siteOptions,
  memberNames,
  mentionMembers,
  teamId,
  saving,
  saveError = null,
  uploading,
  isAutomationContext = false,
  automationProject = null,
  onClose: _onClose,
  onUpdate,
  onAddNote,
  onUploadFile,
  onAddSubtask,
  onToggleSubtask,
  emptyMessage = "Select a task",
}: TaskDetailMainPaneProps): React.ReactElement {
  void _onClose;
  const [localTitle, setLocalTitle] = useState("");
  const [localKeyword, setLocalKeyword] = useState("");
  const [localDescription, setLocalDescription] = useState("");
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [clientsOpen, setClientsOpen] = useState(false);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const dirtyFieldsRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const overlayOpen = commentsOpen || clientsOpen || scheduleOpen;

  const taskId = task?.id;
  const taskTitle = task?.title;
  const taskKeyword = task?.keyword;
  const taskDescription = task?.description;

  useEffect(() => {
    if (taskId == null) return;
    dirtyFieldsRef.current = false;
    setLocalTitle(taskTitle ?? "");
    setLocalKeyword(taskKeyword ?? "");
    setLocalDescription(taskDescription ?? "");
    setCommentsOpen(false);
    setClientsOpen(false);
    setScheduleOpen(false);
  }, [taskId, taskTitle, taskKeyword, taskDescription]);

  const flushFields = useCallback(() => {
    if (!task || !dirtyFieldsRef.current) return;
    dirtyFieldsRef.current = false;
    const nextTitle = localTitle;
    const titleChanged = nextTitle !== (task.title ?? "");
    const derived =
      !isAutomationContext && titleChanged && nextTitle.trim()
        ? keywordFromTitle(nextTitle) || localKeyword
        : localKeyword;
    onUpdate(
      {
        title: nextTitle,
        keyword: derived,
        description: localDescription,
      },
      task.id,
    );
    if (derived !== localKeyword) setLocalKeyword(derived);
  }, [isAutomationContext, localDescription, localKeyword, localTitle, onUpdate, task]);

  const localTitleRef = useRef(localTitle);
  const localKeywordRef = useRef(localKeyword);
  const localDescriptionRef = useRef(localDescription);
  const onUpdateRef = useRef(onUpdate);
  const isAutomationRef = useRef(isAutomationContext);
  localTitleRef.current = localTitle;
  localKeywordRef.current = localKeyword;
  localDescriptionRef.current = localDescription;
  onUpdateRef.current = onUpdate;
  isAutomationRef.current = isAutomationContext;

  const taskTitleRef = useRef(taskTitle);
  taskTitleRef.current = taskTitle;

  useEffect(() => {
    const activeTaskId = taskId;
    return () => {
      if (activeTaskId == null || !dirtyFieldsRef.current) return;
      dirtyFieldsRef.current = false;
      const nextTitle = localTitleRef.current;
      const titleChanged = nextTitle !== (taskTitleRef.current ?? "");
      const derived =
        !isAutomationRef.current && titleChanged && nextTitle.trim()
          ? keywordFromTitle(nextTitle) || localKeywordRef.current
          : localKeywordRef.current;
      onUpdateRef.current(
        {
          title: nextTitle,
          keyword: derived,
          description: localDescriptionRef.current,
        },
        activeTaskId,
      );
    };
  }, [taskId]);

  if (!task) {
    return (
      <MeetingImportSplash
        variant="tasks"
        statusText={emptyMessage || "Select a task"}
        ariaLabel={emptyMessage || "Tasks studio"}
      />
    );
  }

  const editorialResolved = resolveEditorialPostCreatorTask(task, automationProject);
  const scheduleMode = editorialResolved?.scheduleMode ?? task.scheduleMode ?? "calendar";
  const executionKind =
    editorialResolved?.executionKind ??
    (task.executionKind?.trim() || "content_optimizer");
  const executionPayload =
    editorialResolved?.executionPayload ?? task.executionPayload ?? { updateMode: "update" };
  const clientLabel = formatTaskClientsLabel(task, siteOptions, "None");
  const selectedSiteIds = taskSiteIds(task);

  const usesTriggerUi = automationUsesTriggerUi(executionKind, scheduleMode, {
    task,
    project: automationProject,
  });

  const statusSlot = saveError || (saving ? "Saving" : "Save status");
  const statusVisible = Boolean(saveError || saving);

  const scheduleOverlay = (
    <div className={cn("flex h-full flex-col gap-3 overflow-y-auto p-4", STUDIO_META_WELL_CLASS)}>
      <p className="text-base font-semibold text-zinc-300">Schedule and people</p>
      {!isAutomationContext ? (
        <>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <TaskFormInfieldSelect
              label="Status"
              value={task.status}
              onChange={(v) => onUpdate({ status: v as TaskStatus })}
              disabled={saving}
              options={TASK_STATUSES.map((s) => ({
                value: s,
                label: TASK_STATUS_LABELS[s],
              }))}
            />
            <TaskFormInfieldSelect
              label="Recurrence"
              value={task.recurrenceRule ?? "none"}
              onChange={(v) => onUpdate({ recurrenceRule: v as TaskRecurrenceRule })}
              disabled={saving}
              options={TASK_RECURRENCE_RULES.map((rule) => ({
                value: rule,
                label: TASK_RECURRENCE_LABELS[rule],
              }))}
            />
            <TaskFormDatePicker
              placeholder="Due date"
              value={task.dueDate ? task.dueDate.slice(0, 10) : ""}
              onChange={(dueDate) => onUpdate({ dueDate })}
              disabled={saving}
            />
            <TaskFormTimePicker
              placeholder="Due time"
              value={task.dueTime ?? ""}
              onChange={(dueTime) => onUpdate({ dueTime })}
              disabled={saving}
            />
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <TaskAssigneeMultiSelect
              members={members}
              assigneeIds={task.assigneeIds}
              onChange={(assigneeIds) => onUpdate({ assigneeIds })}
              humansOnly
              disabled={saving}
            />
            <TaskTagMultiSelect
              tags={tags}
              selectedTagIds={task.tagIds}
              onChange={(tagIds) => onUpdate({ tagIds })}
              disabled={saving}
            />
          </div>
        </>
      ) : (
        <TaskFormInfieldSelect
          label="Status"
          value={task.status}
          onChange={(v) => onUpdate({ status: v as TaskStatus })}
          disabled={saving}
          options={TASK_STATUSES.map((s) => ({
            value: s,
            label: TASK_STATUS_LABELS[s],
          }))}
        />
      )}
    </div>
  );

  return (
    <StudioComposeCard
      title={
        <h1 className={STUDIO_COMPOSE_HERO_TITLE_CLASS}>{localTitle.trim() || "Untitled"}</h1>
      }
      well={
        <div className="flex flex-col gap-2">
          <div className={STUDIO_ROW_CLASS}>
            <span
              className="inline-flex shrink-0 items-center gap-1.5 text-base font-bold tabular-nums text-zinc-300"
              aria-hidden
            >
              <span className="h-2 w-2 rounded-full bg-primary" />
              <span>1.</span>
            </span>
            <input
              type="text"
              value={localTitle}
              onChange={(e) => {
                dirtyFieldsRef.current = true;
                setLocalTitle(e.target.value);
              }}
              onFocus={(e) => {
                if (e.currentTarget.value === "Untitled") e.currentTarget.select();
              }}
              onBlur={flushFields}
              placeholder="Task title"
              aria-label="Task title"
              disabled={saving || overlayOpen}
              className="h-9 min-w-0 flex-1 border-0 bg-transparent text-base font-semibold text-white outline-none placeholder:font-medium placeholder:text-zinc-500 disabled:opacity-50"
            />
          </div>
          <textarea
            value={localDescription}
            onChange={(e) => {
              dirtyFieldsRef.current = true;
              setLocalDescription(e.target.value);
            }}
            onBlur={flushFields}
            placeholder="Add task details, brief, or notes..."
            aria-label="Task description"
            rows={5}
            disabled={saving || overlayOpen}
            className="min-h-[8rem] w-full flex-1 resize-none rounded-none border-0 bg-zinc-900/75 px-3 py-2 text-base font-semibold text-white outline-none placeholder:font-medium placeholder:text-zinc-500 disabled:opacity-50"
          />

          {!isAutomationContext ? (
            <TaskSubtaskList
              subtasks={subtasks}
              onToggle={onToggleSubtask}
              onAdd={onAddSubtask}
            />
          ) : (
            <>
              {usesTriggerUi ? (
                <div className="flex flex-col gap-2">
                  <TaskTriggerFields
                    layout="stack"
                    triggerConfig={task.triggerConfig ?? defaultTaskTriggerConfig()}
                    executionPayload={task.executionPayload}
                    disabled={saving}
                    onChange={(triggerConfig) => onUpdate({ triggerConfig })}
                    onExecutionPayloadChange={(nextPayload) =>
                      onUpdate({ executionPayload: nextPayload })
                    }
                  />
                  {task.triggerMeta?.lastEvaluatedAt ? (
                    <p className="text-base text-muted-foreground">
                      Last eval {task.triggerMeta.lastEvaluatedAt.slice(0, 16)} ·{" "}
                      {task.triggerMeta.lastMatchedCount ?? 0} matches
                      {task.triggerMeta.lastFiredAt
                        ? ` · last run ${task.triggerMeta.lastFiredAt.slice(0, 16)}`
                        : ""}
                    </p>
                  ) : null}
                </div>
              ) : (
                <TaskDetailAutomationSchedulePanel
                  task={task}
                  executionKind={executionKind}
                  executionPayload={executionPayload}
                  saving={saving}
                  onUpdate={onUpdate}
                />
              )}
              <div className={cn("grid grid-cols-1 gap-2 sm:grid-cols-2", STUDIO_META_WELL_CLASS)}>
                <div className="flex h-8 items-center rounded-none bg-zinc-800/90 px-2 text-base font-semibold text-zinc-300">
                  Assignee: <span className="ml-1 text-primary">NEO Pulse</span>
                </div>
                <div className="flex h-8 items-center truncate rounded-none bg-zinc-800/90 px-2 text-base font-semibold text-white">
                  Client: {clientLabel}
                </div>
                <div className="sm:col-span-2">
                  <TaskFormInfieldSelect
                    label="Execution"
                    value={executionKind}
                    onChange={(v) => {
                      const kind = v as TaskExecutionKind;
                      if (kind === "post_creator") {
                        onUpdate({
                          executionKind: kind,
                          scheduleMode: "calendar",
                          executionPayload: ensurePostCreatorPayload(task.executionPayload),
                        });
                        return;
                      }
                      if (kind === "gsc_reporting" || kind === "ads_reporting") {
                        onUpdate({
                          executionKind: kind,
                          scheduleMode: "calendar",
                          executionPayload: {
                            comparePreset: task.executionPayload?.comparePreset ?? "mom",
                            saveToDisk: task.executionPayload?.saveToDisk !== false,
                          },
                        });
                        return;
                      }
                      if (kind === "content_gap_check") {
                        onUpdate({
                          executionKind: kind,
                          scheduleMode: "calendar",
                          executionPayload: ensureContentGapCheckPayload(task.executionPayload),
                        });
                        return;
                      }
                      onUpdate({ executionKind: kind, scheduleMode: "trigger" });
                    }}
                    disabled={saving}
                    options={TASK_EXECUTION_KIND_OPTIONS}
                  />
                </div>
              </div>
              <TaskSubtaskList
                subtasks={subtasks}
                onToggle={onToggleSubtask}
                onAdd={onAddSubtask}
              />
            </>
          )}
        </div>
      }
      overlay={
        commentsOpen ? (
          <div className="flex h-full flex-col overflow-y-auto px-4 py-4">
            <TaskDetailActivityPanel
              task={task}
              notes={notes}
              memberNames={memberNames}
              mentionMembers={mentionMembers}
              saving={saving}
              onAddNote={onAddNote}
              teamId={teamId}
              files={files}
              commentsOpen
            />
          </div>
        ) : clientsOpen ? (
          <TaskStudioClientsPanel
            sites={siteOptions}
            selectedSiteIds={selectedSiteIds}
            disabled={saving}
            onChange={(ids) =>
              onUpdate({
                wordpressSiteIds: ids,
                wordpressSiteId: ids[0] ?? "",
              })
            }
          />
        ) : scheduleOpen ? (
          scheduleOverlay
        ) : null
      }
      overlayOpen={overlayOpen}
      footer={
        <>
          <div className="flex h-8 items-center justify-between gap-3">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <button
                type="button"
                className={cn(
                  STUDIO_ACTION_PILL_CLASS,
                  commentsOpen && STUDIO_ACTION_PILL_ACTIVE_CLASS,
                )}
                aria-pressed={commentsOpen}
                onClick={() => {
                  setClientsOpen(false);
                  setScheduleOpen(false);
                  setCommentsOpen((open) => !open);
                }}
              >
                <MessageSquare
                  className={cn("h-4 w-4", commentsOpen ? "text-black" : "text-primary")}
                  aria-hidden
                />
                <span className="tabular-nums">Comments ({notes.length})</span>
              </button>
              <button
                type="button"
                className={STUDIO_ACTION_PILL_CLASS}
                disabled={uploading || !teamId}
                onClick={() => fileInputRef.current?.click()}
              >
                <Paperclip className="h-4 w-4 text-primary" aria-hidden />
                <span className="tabular-nums">
                  {uploading
                    ? "Uploading"
                    : files.length > 0
                      ? `Files (${files.length})`
                      : "Attach file"}
                </span>
              </button>
              <button
                type="button"
                className={cn(
                  STUDIO_ACTION_PILL_CLASS,
                  clientsOpen && STUDIO_ACTION_PILL_ACTIVE_CLASS,
                )}
                disabled={saving}
                aria-pressed={clientsOpen}
                onClick={() => {
                  setCommentsOpen(false);
                  setScheduleOpen(false);
                  setClientsOpen((open) => !open);
                }}
              >
                <Layers
                  className={cn("h-4 w-4", clientsOpen ? "text-black" : "text-primary")}
                  aria-hidden
                />
                <span className="tabular-nums">
                  Clients ({selectedSiteIds.length}/{siteOptions.length})
                </span>
              </button>
              <button
                type="button"
                className={cn(
                  STUDIO_ACTION_PILL_CLASS,
                  scheduleOpen && STUDIO_ACTION_PILL_ACTIVE_CLASS,
                )}
                disabled={saving}
                aria-pressed={scheduleOpen}
                onClick={() => {
                  setCommentsOpen(false);
                  setClientsOpen(false);
                  setScheduleOpen((open) => !open);
                }}
              >
                <CalendarDays
                  className={cn("h-4 w-4", scheduleOpen ? "text-black" : "text-primary")}
                  aria-hidden
                />
                <span>Schedule and people</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                className="hidden"
                tabIndex={-1}
                aria-hidden
                accept=".pdf,.txt,.csv,.json,.md,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.jpg,.jpeg,.png,.gif,.webp"
                onChange={(e) => {
                  const list = e.target.files;
                  if (!list?.length) return;
                  for (let i = 0; i < list.length; i++) {
                    const file = list.item(i);
                    if (file) onUploadFile(file);
                  }
                  e.target.value = "";
                }}
              />
            </div>
            <p
              className={cn(
                "min-w-[8rem] max-w-[14rem] shrink-0 truncate text-right text-base tabular-nums",
                statusVisible
                  ? saveError
                    ? "text-primary"
                    : "text-muted-foreground"
                  : "invisible",
              )}
              aria-live="polite"
            >
              {statusSlot}
            </p>
          </div>

          <div
            className={cn(
              "grid w-full grid-cols-1 gap-2 sm:grid-cols-2",
              "[&_input]:bg-zinc-800/90 [&_input]:font-semibold [&_input]:text-white",
              "[&_input]:placeholder:font-semibold [&_input]:placeholder:text-zinc-400",
              STUDIO_META_WELL_CLASS,
            )}
          >
            {!isAutomationContext ? (
              <>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <TaskFormInfieldSelect
                    label="Status"
                    value={task.status}
                    onChange={(v) => onUpdate({ status: v as TaskStatus })}
                    disabled={saving}
                    options={TASK_STATUSES.map((s) => ({
                      value: s,
                      label: TASK_STATUS_LABELS[s],
                    }))}
                  />
                  <TaskFormDatePicker
                    placeholder="Due date"
                    value={task.dueDate ? task.dueDate.slice(0, 10) : ""}
                    onChange={(dueDate) => onUpdate({ dueDate })}
                    disabled={saving}
                  />
                </div>
                <TaskAssigneeMultiSelect
                  members={members}
                  assigneeIds={task.assigneeIds}
                  onChange={(assigneeIds) => onUpdate({ assigneeIds })}
                  humansOnly
                  disabled={saving}
                />
              </>
            ) : (
              <>
                <div className="flex h-8 items-center rounded-none bg-zinc-800/90 px-2 text-base font-semibold text-zinc-300">
                  Status:{" "}
                  <span className="ml-1 text-white">
                    {TASK_STATUS_LABELS[task.status] ?? task.status}
                  </span>
                </div>
                <div className="flex h-8 items-center truncate rounded-none bg-zinc-800/90 px-2 text-base font-semibold text-white">
                  Assignee: <span className="ml-1 text-primary">NEO Pulse</span>
                </div>
              </>
            )}
          </div>

          {teamId ? (
            <TaskTokenPanel
              teamId={teamId}
              task={task}
              onChangeVisibility={async (visibility) => {
                await onUpdateTask(task.id, { visibility });
              }}
            />
          ) : null}

          {teamId && files.length > 0 ? (
            <ul className="flex flex-wrap gap-1.5" aria-label="Attached files">
              {files.map((file) => (
                <li key={file.id}>
                  <a
                    href={taskFileDownloadUrl(teamId, task.id, file.id)}
                    className={STUDIO_CHIP_CLASS}
                    download={file.fileName}
                  >
                    {file.fileName}
                  </a>
                </li>
              ))}
            </ul>
          ) : null}
        </>
      }
    />
  );
}
