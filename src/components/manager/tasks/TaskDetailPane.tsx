import React from "react";
import { cn } from "@/lib/utils";
import { TASK_PROJECT_DIALOG_CLASS } from "@/components/manager/tasks/task-form-layout-styles";
import { Dialog, DialogContent, DialogTitle } from "@/ui";
import type { TaskDetailPaneProps } from "@/components/manager/tasks/task-detail-pane-types";
import { TaskDetailMainPane } from "@/components/manager/tasks/TaskDetailMainPane";

export function TaskDetailPane({
  open,
  onClose,
  ...mainProps
}: TaskDetailPaneProps): React.ReactElement {
  return (
    <Dialog
      open={open && mainProps.task != null}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent className={cn(TASK_PROJECT_DIALOG_CLASS, "max-w-3xl p-0")}>
        <DialogTitle className="sr-only">{mainProps.task?.title ?? "Task details"}</DialogTitle>
        <div className="flex max-h-[min(90vh,52rem)] min-h-[24rem] flex-col overflow-hidden">
          <TaskDetailMainPane {...mainProps} onClose={onClose} />
        </div>
      </DialogContent>
    </Dialog>
  );
}
