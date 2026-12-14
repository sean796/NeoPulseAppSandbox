import { Headset } from "lucide-react";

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
      className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md transition-colors ${
        active
          ? "bg-yellow-400/30 text-yellow-100"
          : "bg-yellow-400/15 text-yellow-300 hover:bg-yellow-400/25"
      }`}
    >
      <Headset className="h-4 w-4" aria-hidden />
    </button>
  );
}
