import React, { useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, CheckCircle2, Layers } from "lucide-react";
import { StudioBatchComposer } from "@/components/overview/studio/StudioBatchComposer";
import { ContentOptimizerSplashOverlay } from "@/components/overview/studio/ContentOptimizerSplashOverlay";
import {
  STUDIO_ACTION_PILL_ACTIVE_CLASS,
  STUDIO_ACTION_PILL_CLASS,
  STUDIO_META_WELL_CLASS,
} from "@/components/overview/studio/StudioComposeCard";
import {
  TaskFormDatePicker,
  TaskFormInfieldSelect,
} from "@/components/manager/tasks/TaskFormLayout";
import { TaskAssigneeMultiSelect } from "@/components/manager/tasks/TaskAssigneeMultiSelect";
import { TaskStudioClientsPanel } from "@/components/manager/tasks/TaskStudioClientsPanel";
import { TaskDetailActivityPanel } from "@/components/manager/tasks/TaskDetailActivityPanel";
import { TaskItemLinksButton } from "@/components/manager/tasks/TaskItemLinksButton";
import type {
  TaskFile,
  TaskLink,
  TaskNote,
  TaskStatus,
  TeamTask,
  WordPressSiteOption,
} from "@/lib/tasks-types";
import { TASK_STATUS_LABELS, TASK_STATUSES } from "@/lib/tasks-types";
import { taskSiteIds } from "@/lib/tasks-filter";
import {
  useTaskBatchComposer,
  type CombinedTaskCreateInput,
} from "@/components/manager/tasks/use-task-batch-composer";
import type { TaskDetailMainPaneProps } from "@/components/manager/tasks/task-detail-pane-types";
import type { TeamMember } from "@/lib/teams-types";
import { cn } from "@/lib/utils";

export type TaskBatchComposerProps = {
  sites: WordPressSiteOption[];
  members: TeamMember[];
  mentionMembers: TeamMember[];
  memberNames: Map<number, string>;
  defaultAssigneeId?: number | null;
  selectedTask: TeamTask | null;
  selectedNotes: TaskNote[];
  selectedFiles: TaskFile[];
  selectedSubtasks: TeamTask[];
  saving?: boolean;
  uploading?: boolean;
  saveError?: string | null;
  onCreateCombinedTask: (
    payload: CombinedTaskCreateInput,
    onProgress?: (stage: string) => void,
  ) => Promise<void>;
  onUpdateTask: TaskDetailMainPaneProps["onUpdate"];
  onAddNote: (body: string, mentionUserIds: number[]) => void;
  onUploadFile: (file: File) => void;
  onSaveCombinedSubtasks: (
    newItems: Array<{ title: string; links?: TaskLink[] }>,
    onProgress?: (stage: string) => void,
  ) => Promise<string | null>;
  onClearSelection?: () => void;
};

/**
 * Single flattened Task Studio composer (exact StudioBatchComposer layout)
 * used both when no task is selected (combined card create) and when editing a selected task.
 */
export function TaskBatchComposer({
  sites,
  members,
  mentionMembers,
  memberNames,
  defaultAssigneeId = null,
  selectedTask,
  selectedNotes,
  selectedFiles,
  selectedSubtasks,
  saving = false,
  uploading = false,
  saveError = null,
  onCreateCombinedTask,
  onUpdateTask,
  onAddNote,
  onUploadFile,
  onSaveCombinedSubtasks,
  onClearSelection,
}: TaskBatchComposerProps): React.ReactElement {
  const c = useTaskBatchComposer({
    sites,
    members,
    defaultAssigneeId,
    onCreateCombinedTask,
  });

  const isEditing = selectedTask != null;
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [pendingSubtaskDrafts, setPendingSubtaskDrafts] = useState<string[]>([]);
  const [pendingSubtaskLinks, setPendingSubtaskLinks] = useState<TaskLink[][]>([]);
  const [savingCombined, setSavingCombined] = useState(false);
  const [savingCombinedStatus, setSavingCombinedStatus] = useState("");
  const [combineError, setCombineError] = useState<string | null>(null);

  const lastSyncedTaskIdRef = useRef<number | null | undefined>(undefined);
  useEffect(() => {
    const nextId = selectedTask?.id ?? null;
    if (lastSyncedTaskIdRef.current === nextId) return;
    lastSyncedTaskIdRef.current = nextId;
    if (!selectedTask) {
      setEditTitle("");
      setEditDescription("");
      setPendingSubtaskDrafts([]);
      setPendingSubtaskLinks([]);
      setCombineError(null);
      return;
    }
    const rawTitle = selectedTask.title.trim();
    setEditTitle(rawTitle.toLowerCase() === "untitled" ? "" : selectedTask.title);
    setEditDescription(selectedTask.description ?? "");
    setPendingSubtaskDrafts([]);
    setPendingSubtaskLinks([]);
    setCombineError(null);
  }, [selectedTask]);

  const activeSiteIds = useMemo(
    () => (selectedTask ? taskSiteIds(selectedTask) : c.selectedSiteIds),
    [c.selectedSiteIds, selectedTask],
  );

  const editItems = useMemo(() => {
    if (!selectedTask) return c.items;
    return [
      editTitle,
      ...selectedSubtasks.map((sub) => sub.title),
      ...pendingSubtaskDrafts,
    ];
  }, [c.items, editTitle, pendingSubtaskDrafts, selectedSubtasks, selectedTask]);

  const handleEditItemsChange = (nextItems: string[]) => {
    if (!selectedTask) {
      c.onItemsChange(nextItems);
      return;
    }
    const nextTitle = nextItems[0] ?? "";
    if (nextTitle !== editTitle) {
      setEditTitle(nextTitle);
      onUpdateTask({ title: nextTitle.trim() || "Untitled" });
    }
    const subtaskCount = selectedSubtasks.length;
    for (let i = 0; i < subtaskCount; i += 1) {
      const existing = selectedSubtasks[i]!;
      const nextSubTitle = nextItems[1 + i];
      if (nextSubTitle !== undefined && nextSubTitle !== existing.title) {
        onUpdateTask({ title: nextSubTitle.trim() || "Untitled" }, existing.id);
      }
    }
    const nextDrafts = nextItems.slice(1 + subtaskCount);
    setPendingSubtaskDrafts(nextDrafts);
    setPendingSubtaskLinks((prev) => {
      if (prev.length === nextDrafts.length) return prev;
      if (nextDrafts.length > prev.length) {
        return [...prev, ...Array.from({ length: nextDrafts.length - prev.length }, () => [])];
      }
      return prev.slice(0, nextDrafts.length);
    });
  };

  const handleRemoveRow = (idx: number) => {
    if (!selectedTask) {
      c.onRemoveRow(idx);
      return;
    }
    const draftIdx = idx - 1 - selectedSubtasks.length;
    if (draftIdx >= 0) {
      setPendingSubtaskLinks((prev) => prev.filter((_, i) => i !== draftIdx));
    }
  };

  const handleCommitSubtasks = async () => {
    if (!selectedTask || savingCombined) return;
    const newItems = pendingSubtaskDrafts.flatMap((rawTitle, draftIdx) => {
      const title = rawTitle.trim();
      if (!title) return [];
      const links = pendingSubtaskLinks[draftIdx] ?? [];
      return [{ title, links: links.length > 0 ? links : undefined }];
    });
    if (newItems.length === 0) return;

    setSavingCombined(true);
    setSavingCombinedStatus("Reading subtasks and naming task...");
    setCombineError(null);
    try {
      const nextTitle = await onSaveCombinedSubtasks(newItems, (stage) =>
        setSavingCombinedStatus(stage),
      );
      if (nextTitle) {
        setEditTitle(nextTitle);
        setPendingSubtaskDrafts([]);
        setPendingSubtaskLinks([]);
      }
    } catch (err) {
      setCombineError(err instanceof Error ? err.message : "Could not save subtasks");
    } finally {
      setSavingCombined(false);
      setSavingCombinedStatus("");
    }
  };

  const renderRowLinksButton = (idx: number) => {
    if (!selectedTask) {
      return (
        <TaskItemLinksButton
          links={c.linksByRow[idx] ?? []}
          onChange={(nextLinks) => c.onRowLinksChange(idx, nextLinks)}
          disabled={busy || c.overlayOpen}
          itemLabel={`Task ${idx + 1}`}
        />
      );
    }
    if (idx === 0) {
      const isDone = selectedTask.status === "done";
      return (
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            disabled={busy || c.overlayOpen}
            aria-pressed={isDone}
            aria-label={isDone ? "Mark task not done" : "Mark task done"}
            title={isDone ? "Mark not done" : "Mark done"}
            onClick={() => onUpdateTask({ status: isDone ? "todo" : "done" })}
            className={cn(
              "inline-flex h-7 shrink-0 items-center gap-1 rounded-none px-1.5 text-base font-bold transition-colors hover:bg-black/60 disabled:opacity-40",
              isDone ? "text-primary" : "text-zinc-400 hover:text-primary",
            )}
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden />
            <span>{isDone ? "Done" : "Mark done"}</span>
          </button>
          <TaskItemLinksButton
            links={selectedTask.links ?? []}
            onChange={(nextLinks) => onUpdateTask({ links: nextLinks })}
            disabled={busy || c.overlayOpen}
            itemLabel="Task 1"
          />
        </div>
      );
    }
    const existingSubtask = selectedSubtasks[idx - 1];
    if (existingSubtask) {
      const subDone = existingSubtask.status === "done";
      return (
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            disabled={busy || c.overlayOpen}
            aria-pressed={subDone}
            aria-label={subDone ? `Mark subtask ${idx} not done` : `Mark subtask ${idx} done`}
            title={subDone ? "Mark not done" : "Mark done"}
            onClick={() =>
              onUpdateTask({ status: subDone ? "todo" : "done" }, existingSubtask.id)
            }
            className={cn(
              "inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-none transition-colors hover:bg-black/60 disabled:opacity-40",
              subDone ? "text-primary" : "text-zinc-400 hover:text-primary",
            )}
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden />
          </button>
          <TaskItemLinksButton
            links={existingSubtask.links ?? []}
            onChange={(nextLinks) => onUpdateTask({ links: nextLinks }, existingSubtask.id)}
            disabled={busy || c.overlayOpen}
            itemLabel={`Subtask ${idx}`}
          />
        </div>
      );
    }
    const draftIdx = idx - 1 - selectedSubtasks.length;
    return (
      <TaskItemLinksButton
        links={pendingSubtaskLinks[draftIdx] ?? []}
        onChange={(nextLinks) => {
          setPendingSubtaskLinks((prev) => {
            const length = Math.max(prev.length, draftIdx + 1);
            const next = Array.from({ length }, (_, i) => prev[i] ?? []);
            next[draftIdx] = nextLinks;
            return next;
          });
        }}
        disabled={busy || c.overlayOpen}
        itemLabel={`Subtask ${idx}`}
      />
    );
  };

  const editErrorText = combineError || saveError;
  const editStatusText = editErrorText
    ? editErrorText
    : uploading
      ? "Uploading..."
      : saving || savingCombined
        ? "Saving..."
        : selectedFiles.length > 0
          ? `${selectedFiles.length} ${selectedFiles.length === 1 ? "file" : "files"} attached`
          : null;

  const busy = isEditing ? uploading || savingCombined : c.submitting;
  const splashVisible = isEditing ? savingCombined : c.submitting;
  const splashText = isEditing
    ? savingCombinedStatus || "Reading subtasks and naming task..."
    : c.submittingStatus || "Reading items and naming task...";
  const statusLabel = isEditing ? editStatusText : c.error;
  const statusIsError = isEditing ? Boolean(editErrorText) : Boolean(c.error);
  const loadedFileLabel = isEditing ? null : c.loadedFileLabel;

  const activeStatus = selectedTask ? selectedTask.status : c.status;
  const activeDueDate = selectedTask ? (selectedTask.dueDate ?? "") : c.dueDate;
  const activeAssigneeIds = selectedTask ? (selectedTask.assigneeIds ?? []) : c.assigneeIds;

  return (
    <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-black">
      <div
        className={
          splashVisible
            ? "invisible flex min-h-0 flex-1 flex-col"
            : "flex min-h-0 flex-1 flex-col"
        }
      >
        <StudioBatchComposer
          title="Task Studio"
          items={isEditing ? editItems : c.items}
          onItemsChange={handleEditItemsChange}
          batchCount={isEditing ? editItems.length : c.batchCount}
          onBatchCountChange={(n) => {
            if (!isEditing) c.onBatchCountChange(n);
          }}
          batchCountReadOnly={isEditing}
          skipDropGlass={isEditing}
          onCanvasClick={isEditing ? onClearSelection : undefined}
          busy={busy}
          dropInstruction={c.dropInstruction}
          writePlaceholder={c.writePlaceholder}
          itemPlaceholder={(idx) =>
            isEditing && idx > 0 ? `Subtask ${idx} title` : `Task ${idx + 1} title or brief`
          }
          itemAriaLabel={(idx) =>
            isEditing && idx > 0 ? `Subtask ${idx} title` : `Task ${idx + 1} title`
          }
          itemTrailing={renderRowLinksButton}
          onRemoveItem={handleRemoveRow}
          hasExtraContent={!isEditing && c.hasRowLinks}
          listAriaLabel={isEditing ? "Task and subtasks" : "Tasks to combine into one card"}
          addLabel={isEditing ? "Add subtask" : "Add subtask"}
          batchCountLabel="Items in card:"
          secondaryField={{
            placeholder: isEditing
              ? "Details, brief, or notes (optional)"
              : "Details, brief, or notes (optional)",
            value: isEditing ? editDescription : c.notesBrief,
            onChange: (value) => {
              if (selectedTask) {
                setEditDescription(value);
                onUpdateTask({ description: value });
              } else {
                c.setNotesBrief(value);
              }
            },
            ariaLabel: "Task notes or brief",
          }}
      footerPills={
        <>
          <button
            type="button"
            className={cn(
              STUDIO_ACTION_PILL_CLASS,
              c.clientsOpen && STUDIO_ACTION_PILL_ACTIVE_CLASS,
            )}
            disabled={busy}
            aria-pressed={c.clientsOpen}
            onClick={() => {
              c.setScheduleOpen(false);
              c.setClientsOpen((open) => !open);
            }}
          >
            <Layers
              className={cn("h-4 w-4", c.clientsOpen ? "text-black" : "text-primary")}
              aria-hidden
            />
            <span className="tabular-nums">
              Clients ({activeSiteIds.length}/{c.sites.length})
            </span>
          </button>
          <button
            type="button"
            className={cn(
              STUDIO_ACTION_PILL_CLASS,
              c.scheduleOpen && STUDIO_ACTION_PILL_ACTIVE_CLASS,
            )}
            disabled={busy}
            aria-pressed={c.scheduleOpen}
            onClick={() => {
              c.setClientsOpen(false);
              c.setScheduleOpen((open) => !open);
            }}
          >
            <CalendarDays
              className={cn("h-4 w-4", c.scheduleOpen ? "text-black" : "text-primary")}
              aria-hidden
            />
            <span>Schedule and people</span>
          </button>
        </>
      }
      loadedFileLabel={loadedFileLabel}
      statusLabel={statusLabel}
      statusIsError={statusIsError}
      fileAccept={isEditing ? "*/*" : ".csv,.txt,.md,text/csv,text/plain,text/markdown"}
      multipleFiles={isEditing}
      onPickFiles={(files) => {
        if (selectedTask) {
          for (const file of files) onUploadFile(file);
        } else {
          void c.ingestFiles(files);
        }
      }}
      overlayOpen={c.overlayOpen}
      overlay={
        c.clientsOpen ? (
          <TaskStudioClientsPanel
            sites={c.sites}
            selectedSiteIds={activeSiteIds}
            disabled={busy}
            onChange={(nextIds) => {
              if (selectedTask) {
                onUpdateTask({
                  wordpressSiteId: nextIds[0] ?? null,
                  wordpressSiteIds: nextIds,
                });
              } else {
                c.setSelectedSiteIds(nextIds);
              }
            }}
          />
        ) : c.scheduleOpen ? (
          <div className={cn("flex h-full flex-col gap-4 overflow-y-auto p-4", STUDIO_META_WELL_CLASS)}>
            <p className="text-base font-semibold text-zinc-300">Schedule and people</p>
            <div className="grid grid-cols-1 gap-2">
              <TaskFormInfieldSelect
                label="Status"
                value={activeStatus}
                onChange={(v) => {
                  const nextStatus = v as TaskStatus;
                  if (selectedTask) onUpdateTask({ status: nextStatus });
                  else c.setStatus(nextStatus);
                }}
                disabled={busy}
                options={TASK_STATUSES.map((s) => ({
                  value: s,
                  label: TASK_STATUS_LABELS[s],
                }))}
              />
              <TaskFormDatePicker
                placeholder="Due date"
                value={activeDueDate}
                onChange={(v) => {
                  if (selectedTask) onUpdateTask({ dueDate: v });
                  else c.setDueDate(v);
                }}
                disabled={busy}
              />
              <TaskAssigneeMultiSelect
                members={c.members}
                assigneeIds={activeAssigneeIds}
                onChange={(nextIds) => {
                  if (selectedTask) onUpdateTask({ assigneeIds: nextIds });
                  else c.setAssigneeIds(nextIds);
                }}
                humansOnly
                disabled={busy}
              />
            </div>
            {selectedTask ? (
              <div className="border-t border-white/10 pt-3">
                <TaskDetailActivityPanel
                  task={selectedTask}
                  teamId={selectedTask.teamId ?? null}
                  files={selectedFiles}
                  commentsOpen
                  notes={selectedNotes}
                  mentionMembers={mentionMembers}
                  memberNames={memberNames}
                  saving={saving}
                  onAddNote={onAddNote}
                />
              </div>
            ) : null}
          </div>
        ) : null
      }
      wellTrailing={
        isEditing ? (
          pendingSubtaskDrafts.some((s) => s.trim().length > 0) ? (
            <button
              type="button"
              disabled={busy || c.overlayOpen}
              onClick={() => void handleCommitSubtasks()}
              className="inline-flex h-9 items-center gap-1.5 rounded-none bg-primary px-4 text-base font-bold text-black transition-colors hover:bg-primary/90 disabled:opacity-50"
            >
              <span>{savingCombined ? "Saving..." : "Save task"}</span>
            </button>
          ) : null
        ) : c.nonEmptyTitles.length > 0 ? (
          <button
            type="button"
            disabled={c.submitting || c.overlayOpen}
            onClick={() => void c.handleSubmit()}
            className="inline-flex h-9 items-center gap-1.5 rounded-none bg-primary px-4 text-base font-bold text-black transition-colors hover:bg-primary/90 disabled:opacity-50"
          >
            <span className="tabular-nums">
              {c.submitting ? "Saving..." : "Save task"}
            </span>
          </button>
        ) : null
      }
        />
      </div>
      <ContentOptimizerSplashOverlay
        visible={splashVisible}
        statusText={splashText}
        statusVisual="writing"
        ariaLabel={splashText}
      />
    </div>
  );
}
