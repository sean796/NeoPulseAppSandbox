import React from "react";
import { FolderPlus } from "lucide-react";
import type { TasksViewMode } from "@/lib/tasks-types";
import { cn } from "@/lib/utils";
import { Button, Tooltip, TooltipContent, TooltipTrigger } from "@/ui";

export type TasksContextHeaderProps = {
  viewMode: TasksViewMode;
  onViewModeChange: (mode: TasksViewMode) => void;
  onAddSection?: () => void;
  showAddSection: boolean;
  rightActions?: React.ReactNode;
};

const VIEW_MODES: { id: TasksViewMode; label: string }[] = [
  { id: "list", label: "List" },
  { id: "board", label: "Board" },
  { id: "calendar", label: "Calendar" },
  { id: "files", label: "Files" },
  { id: "summary", label: "Summary" },
];

export function TasksContextHeader({
  viewMode,
  onViewModeChange,
  onAddSection,
  showAddSection,
  rightActions,
}: TasksContextHeaderProps): React.ReactElement {
  return (
    <header
      className="relative z-30 flex h-11 w-full shrink-0 items-center justify-between border-b border-white/10 bg-black px-3 font-sans text-white"
      aria-label="Tasks studio header"
    >
      <nav className="flex min-w-0 items-center gap-1" aria-label="Tasks views">
        {VIEW_MODES.map((v) => {
          const active = viewMode === v.id;
          return (
            <button
              key={v.id}
              type="button"
              onClick={() => onViewModeChange(v.id)}
              aria-pressed={active}
              className={cn(
                "inline-flex h-11 items-center border-b-2 px-2 text-base transition-colors",
                active
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-white",
              )}
            >
              {v.label}
            </button>
          );
        })}
      </nav>

      <div className="flex shrink-0 items-center gap-1">
        {rightActions ?? (
          showAddSection && onAddSection ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  size="icon"
                  variant="tool"
                  icon={FolderPlus}
                  type="button"
                  onClick={onAddSection}
                  aria-label="Add section"
                />
              </TooltipTrigger>
              <TooltipContent>Add section</TooltipContent>
            </Tooltip>
          ) : (
            <div className="h-8 w-8 shrink-0" aria-hidden />
          )
        )}
      </div>
    </header>
  );
}
