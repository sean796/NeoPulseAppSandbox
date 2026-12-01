import type { ReactElement } from "react";
import { cn } from "@/lib/utils";
import type { TaskDetailTabBarProps } from "@/components/manager/tasks/task-detail-pane-types";

export function TaskDetailTabBar({
  tabs,
  activeTab,
  onChange,
}: TaskDetailTabBarProps): ReactElement {
  return (
    <div
      className="flex h-10 shrink-0 items-center gap-1 border-b border-white/10"
      role="tablist"
      aria-label="Task detail sections"
    >
      {tabs.map((tab) => {
        const active = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(tab.id)}
            className={cn(
              "inline-flex h-10 items-center border-b-2 px-2 text-base transition-colors",
              active
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-white",
            )}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
