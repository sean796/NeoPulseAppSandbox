import React, { useState } from "react";
import { Check, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import type { TeamTask, TaskStatus } from "@/lib/tasks-types";
import { STUDIO_ROW_CLASS } from "@/components/overview/studio/StudioComposeCard";

export type TaskSubtaskListProps = {
  subtasks: TeamTask[];
  onToggle: (taskId: number, status: TaskStatus) => void;
  onAdd: (title: string) => void;
};

export function TaskSubtaskList({ subtasks, onToggle, onAdd }: TaskSubtaskListProps): React.ReactElement {
  const [draft, setDraft] = useState("");

  const commitDraft = () => {
    if (!draft.trim()) return;
    onAdd(draft.trim());
    setDraft("");
  };

  return (
    <div className="flex flex-col gap-2">
      {subtasks.length > 0 ? (
        <ul className="flex flex-col gap-2" aria-label="Subtasks">
          {subtasks.map((sub, idx) => {
            const done = sub.status === "done";
            return (
              <li key={sub.id} className={STUDIO_ROW_CLASS}>
                <span
                  className="inline-flex shrink-0 items-center gap-1.5 text-base font-bold tabular-nums text-zinc-300"
                  aria-hidden
                >
                  <span className="h-2 w-2 rounded-full bg-primary" />
                  <span>{idx + 2}.</span>
                </span>
                <button
                  type="button"
                  aria-pressed={done}
                  aria-label={done ? `Mark ${sub.title} todo` : `Mark ${sub.title} done`}
                  onClick={() => onToggle(sub.id, done ? "todo" : "done")}
                  className={cn(
                    "inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full",
                    done ? "bg-primary text-black" : "bg-zinc-700 text-transparent",
                  )}
                >
                  <Check className="h-3 w-3" aria-hidden />
                </button>
                <span
                  className={cn(
                    "min-w-0 flex-1 truncate text-base font-semibold",
                    done ? "text-muted-foreground line-through" : "text-white",
                  )}
                >
                  {sub.title}
                </span>
              </li>
            );
          })}
        </ul>
      ) : null}
      <div className={STUDIO_ROW_CLASS}>
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              commitDraft();
            }
          }}
          placeholder="Add subtask"
          aria-label="Add subtask"
          className="h-8 min-w-0 flex-1 border-0 bg-transparent text-base font-semibold text-white outline-none placeholder:font-medium placeholder:text-zinc-500"
        />
      </div>
      <div className="pt-1">
        <button
          type="button"
          onClick={commitDraft}
          disabled={!draft.trim()}
          className="inline-flex h-9 items-center gap-1.5 rounded-none bg-black px-3 text-base font-bold text-zinc-200 transition-colors hover:text-white disabled:opacity-50"
        >
          <Plus className="h-4 w-4 text-primary" aria-hidden />
          <span>Add</span>
        </button>
      </div>
    </div>
  );
}
