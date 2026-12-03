import React from "react";
import type { TaskFile } from "@/lib/tasks-types";
import { taskFileDownloadUrl } from "@/lib/tasks-api";
import { cn } from "@/lib/utils";
import {
  STUDIO_COMPOSE_CANVAS_CLASS,
  STUDIO_COMPOSE_CARD_SHELL_CLASS,
  STUDIO_COMPOSE_CENTER_CLASS,
  STUDIO_COMPOSE_HERO_TITLE_CLASS,
  STUDIO_ROW_CLASS,
  STUDIO_COMPOSE_WELL_CLASS,
} from "@/components/overview/studio/StudioComposeCard";

export type TasksFilesViewProps = {
  teamId: number;
  files: TaskFile[];
  onSelectTask: (taskId: number) => void;
};

export function TasksFilesView({ teamId, files, onSelectTask }: TasksFilesViewProps): React.ReactElement {
  return (
    <div className={STUDIO_COMPOSE_CANVAS_CLASS}>
      <div className={cn(STUDIO_COMPOSE_CENTER_CLASS, "max-w-5xl")}>
        <header className="flex flex-col items-center gap-2 text-center">
          <h1 className={STUDIO_COMPOSE_HERO_TITLE_CLASS}>Files</h1>
          <p className="text-base tabular-nums text-muted-foreground">{files.length} attached</p>
        </header>

        <div className={STUDIO_COMPOSE_CARD_SHELL_CLASS}>
          {files.length === 0 ? (
            <div className={cn(STUDIO_COMPOSE_WELL_CLASS, "items-center justify-center py-12")}>
              <p className="text-base text-muted-foreground">No files in this project.</p>
            </div>
          ) : (
            <ul className={cn(STUDIO_COMPOSE_WELL_CLASS, "gap-2")}>
              {files.map((file) => (
                <li key={file.id} className={cn(STUDIO_ROW_CLASS, "justify-between gap-3")}>
                  <a
                    href={taskFileDownloadUrl(teamId, file.taskId, file.id)}
                    className="min-w-0 flex-1 truncate text-base font-semibold text-primary hover:underline"
                    download={file.fileName}
                  >
                    {file.fileName}
                  </a>
                  <button
                    type="button"
                    onClick={() => onSelectTask(file.taskId)}
                    className="shrink-0 text-base text-zinc-300 hover:text-white"
                  >
                    {file.taskTitle ?? `Task ${file.taskId}`}
                  </button>
                  <span className="shrink-0 text-base tabular-nums text-muted-foreground">
                    {file.createdAt.slice(0, 10)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
