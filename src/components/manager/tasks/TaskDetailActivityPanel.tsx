import { TaskCommentComposer } from "@/components/manager/tasks/TaskCommentComposer";
import { taskFileDownloadUrl } from "@/lib/tasks-api";
import type { TaskDetailActivityPanelProps } from "@/components/manager/tasks/task-detail-pane-types";
import { STUDIO_CHIP_CLASS } from "@/components/overview/studio/StudioComposeCard";

function NoteBody({ body }: { body: string }) {
  const parts = body.split(/(@\S+(?:\s+\S+)?)/g);
  return (
    <p className="whitespace-pre-wrap text-base text-zinc-300">
      {parts.map((part, i) =>
        part.startsWith("@") ? (
          <span key={i} className="text-primary">
            {part}
          </span>
        ) : (
          part
        ),
      )}
    </p>
  );
}

export function TaskDetailActivityPanel({
  task,
  notes,
  memberNames,
  mentionMembers,
  saving,
  onAddNote,
  teamId,
  files,
  commentsOpen,
}: TaskDetailActivityPanelProps) {
  return (
    <div className="flex flex-col gap-3">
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
      {commentsOpen ? (
        <>
          {notes.length > 0 ? (
            <ul className="flex flex-col gap-3">
              {notes.map((note) => (
                <li key={note.id} className="flex flex-col gap-0.5 bg-zinc-900/75 px-3 py-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-base font-medium text-white">
                      {memberNames.get(note.authorId) ?? `User ${note.authorId}`}
                    </span>
                    <span className="text-base tabular-nums text-zinc-500">
                      {note.createdAt.slice(0, 10)}
                    </span>
                  </div>
                  <NoteBody body={note.body} />
                </li>
              ))}
            </ul>
          ) : null}
          <TaskCommentComposer members={mentionMembers} disabled={saving} onSubmit={onAddNote} />
        </>
      ) : null}
    </div>
  );
}
