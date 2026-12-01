import React from "react";
import { TasksListDock, type TasksListDockProps } from "@/components/manager/tasks/TasksListDock";
import { TaskDetailMainPane } from "@/components/manager/tasks/TaskDetailMainPane";
import type { TaskDetailMainPaneProps } from "@/components/manager/tasks/task-detail-pane-types";

export type TasksListStudioProps = {
  dock: TasksListDockProps;
  detail: TaskDetailMainPaneProps;
};

export function TasksListStudio({ dock, detail }: TasksListStudioProps): React.ReactElement {
  return (
    <div className="flex h-full min-h-0 flex-1 overflow-hidden bg-black">
      <aside className="flex w-[24rem] shrink-0 flex-col overflow-hidden bg-black">
        <TasksListDock {...dock} />
      </aside>
      <main className="min-h-0 min-w-0 flex-1 overflow-hidden">
        <TaskDetailMainPane {...detail} />
      </main>
    </div>
  );
}
