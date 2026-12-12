import React from "react";
import type { TaskArchiveSnapshot } from "@/lib/tasks-archive-types";
import { taskFileDownloadUrl } from "@/lib/tasks-api";
import { cn } from "@/lib/utils";
import { STUDIO_COMPOSE_WELL_CLASS, STUDIO_ROW_CLASS } from "@/components/overview/studio/StudioComposeCard";

export type TaskArchiveExpandedRowProps = {
  teamId: number;
  snapshot: TaskArchiveSnapshot;
  showRaw?: boolean;
};

function SnapshotBlock({
  teamId,
  snapshot,
}: {
  teamId: number;
  snapshot: TaskArchiveSnapshot;
}): React.ReactElement {
  const task = snapshot.task;
  return (
    <div className={cn(STUDIO_COMPOSE_WELL_CLASS, "gap-2")}>
      <p className="text-base font-semibold text-zinc-100">{task.title}</p>
      {task.description ? (
        <p className="whitespace-pre-wrap text-base text-zinc-300">{task.description}</p>
      ) : (
        <p className="text-base text-muted-foreground">No description in the original snapshot.</p>
      )}
      <p className="text-base tabular-nums text-muted-foreground">
        {task.projectTitle || "No project"} · {task.status} · {task.dueDate || "No due date"}
      </p>
      {(task.links ?? []).length > 0 ? (
        <ul className="flex flex-col gap-1">
          {(task.links ?? []).map((link) => (
            <li key={`${link.url}-${link.label ?? ""}`} className="text-base text-primary">
              {link.label || link.url}
            </li>
          ))}
        </ul>
      ) : null}
      {snapshot.notes.length > 0 ? (
        <ul className="flex flex-col gap-1">
          {snapshot.notes.map((note) => (
            <li key={note.id} className={cn(STUDIO_ROW_CLASS, "items-start")}>
              <span className="text-base text-zinc-200">{note.body}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {snapshot.files.length > 0 ? (
        <ul className="flex flex-col gap-1">
          {snapshot.files.map((file) => (
            <li key={file.id} className={STUDIO_ROW_CLASS}>
              <a
                href={taskFileDownloadUrl(teamId, file.taskId, file.id)}
                className="text-base font-semibold text-primary hover:underline"
                download={file.fileName}
              >
                {file.fileName}
              </a>
            </li>
          ))}
        </ul>
      ) : null}
      {snapshot.subtasks.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {snapshot.subtasks.map((sub) => (
            <li key={sub.task.id} className="bg-zinc-900 px-3 py-2">
              <p className="text-base font-semibold text-zinc-100">{sub.task.title}</p>
              {sub.task.description ? (
                <p className="whitespace-pre-wrap text-base text-zinc-300">{sub.task.description}</p>
              ) : null}
              {sub.notes.map((note) => (
                <p key={note.id} className="text-base text-zinc-300">
                  {note.body}
                </p>
              ))}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export function TaskArchiveExpandedRow({
  teamId,
  snapshot,
  showRaw = false,
}: TaskArchiveExpandedRowProps): React.ReactElement {
  return (
    <div className="flex flex-col gap-2">
      <SnapshotBlock teamId={teamId} snapshot={snapshot} />
      {showRaw ? (
        <pre className="overflow-x-auto bg-zinc-950 px-3 py-2 text-base text-zinc-300">
          {JSON.stringify(snapshot, null, 2)}
        </pre>
      ) : null}
    </div>
  );
}
