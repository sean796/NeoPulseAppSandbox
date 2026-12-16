import { ListTodo, Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { PROPERTY_CANDY_RAIL_TASKS } from "@/components/integrations/wordpress/property-candy-icon-btn";

type TaskManagerLauncherBrandProps = {
  className?: string;
  hasRunning?: boolean;
  showDone?: boolean;
};

/** Candy rail shortcut: Tasks label + reserved status icon (zero CLS). */
export function TaskManagerLauncherBrand({
  className,
  hasRunning = false,
  showDone = false,
}: TaskManagerLauncherBrandProps) {
  return (
    <span className={cn("pulse-assist-launcher-brand", className)}>
      <span className={cn(PROPERTY_CANDY_RAIL_TASKS, "relative")}>
        <ListTodo className="pulse-assist-launcher-brand__spark h-5 w-5 text-white" aria-hidden />
        {hasRunning ? (
          <span
            className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-orange-300"
            aria-hidden
          />
        ) : showDone ? (
          <Check
            className="absolute -right-1 -top-1 h-3 w-3 text-orange-200"
            aria-hidden
          />
        ) : null}
      </span>
      <span className="pulse-assist-launcher-brand__label">Tasks</span>
    </span>
  );
}
