import { useEffect, useState } from "react";
import { Clock } from "lucide-react";

import { formatEdmontonCalendarTooltip } from "@/lib/edmonton-time";
import { cn } from "@/lib/utils";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/ui";
import { PROPERTY_CANDY_ICON_MEETING } from "@/components/integrations/wordpress/property-candy-icon-btn";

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
          <button type="button" className={PROPERTY_CANDY_ICON_MEETING} aria-label={tooltip} title={tooltip}>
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
