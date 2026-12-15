import { Headset } from "lucide-react";
import {
  PROPERTY_CANDY_ICON_MEETING,
  PROPERTY_CANDY_ICON_MEETING_ACTIVE,
} from "@/components/integrations/wordpress/property-candy-icon-btn";

export function MeetingBriefCsrButton({
  siteName,
  onClick,
  active = false,
}: {
  siteName: string;
  onClick: () => void;
  active?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={`Meeting brief for ${siteName}`}
      aria-label={`Open meeting brief for ${siteName}`}
      className={active ? PROPERTY_CANDY_ICON_MEETING_ACTIVE : PROPERTY_CANDY_ICON_MEETING}
    >
      <Headset className="h-4 w-4" aria-hidden />
    </button>
  );
}
