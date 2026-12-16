import { MapPin, Mic, Search, X } from "lucide-react";
import { GSERP } from "@/components/position-check/serp/google-serp-theme";

function GoogleWordmark() {
  return (
    <div className="flex shrink-0 items-end gap-0 select-none" aria-hidden style={{ fontFamily: GSERP.font }}>
      <span className="text-[22px] font-normal leading-none text-[#4285F4]">G</span>
      <span className="text-[22px] font-normal leading-none text-[#EA4335]">o</span>
      <span className="text-[22px] font-normal leading-none text-[#FBBC05]">o</span>
      <span className="text-[22px] font-normal leading-none text-[#4285F4]">g</span>
      <span className="text-[22px] font-normal leading-none text-[#34A853]">l</span>
      <span className="text-[22px] font-normal leading-none text-[#EA4335]">e</span>
    </div>
  );
}

const TABS = [
  "AI Mode",
  "All",
  "Shopping",
  "Images",
  "Short videos",
  "Videos",
  "Maps",
  "More",
  "Tools",
] as const;

function shortLocation(locationLabel: string): string {
  const parts = locationLabel
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return "";
  if (parts.length === 1) return parts[0];
  // "Edmonton, AB" style when second token is a region code / short name
  const second = parts[1].length <= 3 ? parts[1].toUpperCase() : parts[1];
  return `${parts[0]}, ${second}`;
}

export function GoogleSerpChrome({
  keyword,
  locationLabel,
  refineChips,
}: {
  keyword: string;
  locationLabel: string;
  refineChips: string[];
}) {
  const displayKeyword = keyword.trim() || "Search";
  const loc = shortLocation(locationLabel);

  return (
    <header
      className="min-w-0 shrink-0 overflow-x-hidden pb-1 pt-4"
      style={{ fontFamily: GSERP.font, fontSize: GSERP.fontSize }}
    >
      {/* Google desktop: logo + search left-aligned, not page-centered */}
      <div className="flex min-w-0 items-center gap-6 pl-4 pr-4 lg:pl-6">
        <GoogleWordmark />
        <div
          className="flex h-11 w-full min-w-0 max-w-[690px] items-center gap-2 rounded-full border px-4"
          style={{
            backgroundColor: GSERP.bg,
            borderColor: GSERP.hairline,
            boxShadow: "0 1px 6px rgba(32,33,36,0.28)",
          }}
        >
          <span className="min-w-0 flex-1 truncate" style={{ color: GSERP.text, fontSize: "16px" }}>
            {displayKeyword}
          </span>
          <X className="h-5 w-5 shrink-0" style={{ color: GSERP.dim }} aria-hidden />
          <span className="mx-1 h-6 w-px shrink-0" style={{ backgroundColor: GSERP.hairline }} aria-hidden />
          <Mic className="h-5 w-5 shrink-0" style={{ color: "#4285F4" }} aria-hidden />
          <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" aria-hidden fill="none">
            <path
              d="M9 4h6a2 2 0 0 1 2 2v2H7V6a2 2 0 0 1 2-2Zm8 4v10a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V8h10Zm-5 3.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Z"
              fill="#4285F4"
            />
            <path d="M4 8h3v2H4V8Zm13 0h3v2h-3V8Z" fill="#34A853" />
            <path d="M4 14h3v2H4v-2Zm13 0h3v2h-3v-2Z" fill="#FBBC05" />
            <path d="M4 11h3v2H4v-2Zm13 0h3v2h-3v-2Z" fill="#EA4335" />
          </svg>
        </div>
      </div>

      <nav
        className="mt-3 flex min-w-0 gap-5 overflow-x-auto border-b pl-[4.75rem] pr-4 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden lg:pl-[5.5rem]"
        style={{ borderColor: GSERP.hairline, color: GSERP.muted }}
        aria-label="Search result types"
      >
        {TABS.map((tab) => {
          const active = tab === "All";
          return (
            <span
              key={tab}
              className="shrink-0 pb-3"
              style={
                active
                  ? {
                      color: "#1a73e8",
                      borderBottom: `3px solid #1a73e8`,
                      fontWeight: 500,
                    }
                  : undefined
              }
            >
              {tab}
            </span>
          );
        })}
      </nav>

      {refineChips.length > 0 ? (
        <div className="mt-3 flex min-w-0 gap-2 overflow-x-auto pl-[4.75rem] pr-4 pb-1 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden lg:pl-[5.5rem]">
          {refineChips.map((chip) => (
            <span
              key={chip}
              className="inline-flex shrink-0 items-center gap-2 rounded-full border px-3 py-1.5"
              style={{
                borderColor: GSERP.hairline,
                backgroundColor: GSERP.bg,
                color: GSERP.text,
              }}
            >
              <Search className="h-3.5 w-3.5" style={{ color: GSERP.dim }} aria-hidden />
              {chip}
            </span>
          ))}
        </div>
      ) : null}

      {loc ? (
        <div
          className="mt-3 flex items-center gap-2 pl-[4.75rem] pr-4 lg:pl-[5.5rem]"
          style={{ color: GSERP.muted }}
        >
          <MapPin className="h-4 w-4 shrink-0" style={{ color: "#1a73e8" }} aria-hidden />
          <span className="min-w-0 truncate">{loc}</span>
          <span className="shrink-0" style={{ color: "#1a73e8" }}>
            · Choose area
          </span>
        </div>
      ) : null}
    </header>
  );
}
