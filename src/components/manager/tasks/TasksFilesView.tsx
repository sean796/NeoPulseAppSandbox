import React from "react";
import type { TaskFile } from "@/lib/tasks-types";
import { taskFileDownloadUrl } from "@/lib/tasks-api";
import { TextButton } from "@/ui";

export type TasksFilesViewProps = {
  teamId: number;
  files: TaskFile[];
  onSelectTask: (taskId: number) => void;
};

export function TasksFilesView({ teamId, files, onSelectTask }: TasksFilesViewProps): React.ReactElement {
  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-black">
      <div className="flex h-11 shrink-0 items-center border-b border-white/10 px-3">
        <span className="text-base font-semibold text-white">Files</span>
        <span className="ml-auto text-base tabular-nums text-muted-foreground">{files.length}</span>
      </div>
      {files.length === 0 ? (
        <p className="flex flex-1 items-center justify-center px-3 text-base text-muted-foreground">
          No files in this project.
        </p>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
          <table className="w-full min-w-0 table-fixed text-base">
            <thead>
              <tr className="border-b border-white/10 text-left text-muted-foreground">
                <th className="px-3 py-2.5 font-medium">File</th>
                <th className="px-3 py-2.5 font-medium">Task</th>
                <th className="w-32 px-3 py-2.5 font-medium">Date</th>
              </tr>
            </thead>
            <tbody>
              {files.map((file) => (
                <tr key={file.id} className="border-b border-white/15 text-white">
                  <td className="min-w-0 truncate px-3 py-2.5">
                    <a
                      href={taskFileDownloadUrl(teamId, file.taskId, file.id)}
                      className="text-primary hover:underline"
                      download={file.fileName}
                    >
                      {file.fileName}
                    </a>
                  </td>
                  <td className="min-w-0 truncate px-3 py-2.5">
                    <TextButton type="button" onClick={() => onSelectTask(file.taskId)}>
                      {file.taskTitle ?? `Task ${file.taskId}`}
                    </TextButton>
                  </td>
                  <td className="px-3 py-2.5 tabular-nums text-muted-foreground">
                    {file.createdAt.slice(0, 10)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
