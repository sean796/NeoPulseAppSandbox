import { Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { PROPERTY_CANDY_RAIL_ASSIST } from "@/components/integrations/wordpress/property-candy-icon-btn";

type PulseAssistLauncherBrandProps = {
  className?: string;
};

/** Candy rail shortcut: Assist label + sparkles well. */
export function PulseAssistLauncherBrand({ className }: PulseAssistLauncherBrandProps) {
  return (
    <span className={cn("pulse-assist-launcher-brand", className)}>
      <span className={PROPERTY_CANDY_RAIL_ASSIST}>
        <Sparkles className="pulse-assist-launcher-brand__spark h-5 w-5 text-white" aria-hidden />
      </span>
      <span className="pulse-assist-launcher-brand__label">Assist</span>
    </span>
  );
}
