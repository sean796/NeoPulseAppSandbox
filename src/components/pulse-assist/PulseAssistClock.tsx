import { useEffect, useState } from "react";
import { Clock } from "lucide-react";

import { formatEdmontonCalendarTooltip } from "@/lib/edmonton-time";
import { cn } from "@/lib/utils";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/ui";

const HEADER_ICON_CHIP =
  "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-zinc-900 text-zinc-300 transition-colors hover:bg-zinc-800 hover:text-white";

type PulseAssistClockProps = {
  className?: string;
};

export function PulseAssistClock({ className }: PulseAssistClockProps) {
  const [tooltip, setTooltip] = useState(() => formatEdmontonCalendarTooltip());

  useEffect(() => {
    setTooltip(formatEdmontonCalendarTooltip());
    const id = window.setInterval(() => setTooltip(formatEdmontonCalendarTooltip()), 1000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className={cn("inline-flex", className)}>
          <button type="button" className={HEADER_ICON_CHIP} aria-label={tooltip} title={tooltip}>
            <Clock className="h-4 w-4" aria-hidden />
          </button>
        </span>
      </TooltipTrigger>
      <TooltipContent side="bottom" className="max-w-none text-base">
        {tooltip}
      </TooltipContent>
    </Tooltip>
  );
}
