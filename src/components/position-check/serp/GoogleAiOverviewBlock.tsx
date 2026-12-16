import { useState, type ReactNode } from "react";
import type { NormalizedSerpItem } from "@/components/position-check/position-check-types";
import { GSERP, GSERP_MAIN_MAX } from "@/components/position-check/serp/google-serp-theme";
import { cn } from "@/lib/utils";

/** Google AI Overview sparkle (4-point). */
function AiOverviewSparkle() {
  return (
    <svg width="36" height="36" viewBox="0 0 24 24" fill="none" aria-hidden className="shrink-0">
      <path
        d="M12 2.5c.35 3.9 1.85 6.35 5.5 7.5-3.65 1.15-5.15 3.6-5.5 7.5-.35-3.9-1.85-6.35-5.5-7.5 3.65-1.15 5.15-3.6 5.5-7.5Z"
        fill="#1a73e8"
      />
    </svg>
  );
}

/** Strip every URL / markdown link from AI Overview body. No links in AIO. */
function stripAiOverviewLinks(raw: string): string {
  return raw
    .replace(/\r\n/g, "\n")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*[-*]\s+/gm, "")
    .replace(/\[([^\]]*)\]\((https?:\/\/[^)]+)\)/g, "$1")
    .replace(/\(\s*https?:\/\/[^)]+\)/gi, "")
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/\bwww\.\S+/gi, "")
    .replace(/\[\[(\d+)\]\]/g, "")
    .replace(/\[(\d+)\]/g, "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Google AI Overview body: **bold** only. No URLs, no citation chips. */
function renderAiOverviewText(raw: string): ReactNode[] {
  const cleaned = stripAiOverviewLinks(raw);
  const parts: ReactNode[] = [];
  const re = /\*\*([^*]+)\*\*/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let key = 0;
  while ((match = re.exec(cleaned)) != null) {
    if (match.index > last) {
      parts.push(cleaned.slice(last, match.index));
    }
    parts.push(
      <strong key={`b-${key++}`} style={{ color: "#202124", fontWeight: 700 }}>
        {match[1]}
      </strong>,
    );
    last = match.index + match[0].length;
  }
  if (last < cleaned.length) parts.push(cleaned.slice(last));
  return parts;
}

/**
 * Exact Google desktop AI Overview (live google.com capture):
 * - No outer card / no grey fill
 * - Body #202124 with bold names — no URLs, no citation links
 * - Collapsed: soft fade into white
 * - Show more: full pill, pale-blue border, blue label + blue chevron
 */
export function GoogleAiOverviewBlock({ item }: { item: NormalizedSerpItem | null }) {
  const [expanded, setExpanded] = useState(false);
  if (!item) return null;
  const body = stripAiOverviewLinks(item.snippet || item.title);
  if (!body) return null;
  const long = body.length > 280;
  const collapsed = long && !expanded;

  return (
    <section
      className={cn("w-full border-b px-0 pb-5 pt-2", GSERP_MAIN_MAX)}
      style={{
        fontFamily: GSERP.font,
        fontSize: "14px",
        borderColor: "#dadce0",
        backgroundColor: "#ffffff",
      }}
    >
      <div
        className="mb-3 flex items-center gap-2.5"
        style={{ color: "#202124", fontSize: "16px", fontWeight: 400, lineHeight: "36px" }}
      >
        <AiOverviewSparkle />
        AI Overview
      </div>

      <div className="relative">
        <p
          className={cn(
            "whitespace-pre-wrap",
            collapsed && "max-h-[6.75rem] overflow-hidden",
          )}
          style={{
            color: "#202124",
            fontSize: "14px",
            lineHeight: "22px",
            margin: 0,
            ...(collapsed
              ? {
                  WebkitMaskImage:
                    "linear-gradient(to bottom, #000 0%, #000 55%, rgba(0,0,0,0.35) 78%, transparent 100%)",
                  maskImage:
                    "linear-gradient(to bottom, #000 0%, #000 55%, rgba(0,0,0,0.35) 78%, transparent 100%)",
                }
              : {}),
          }}
        >
          {renderAiOverviewText(body)}
        </p>
        {collapsed ? (
          <div
            className="pointer-events-none absolute inset-x-0 bottom-0 h-[3.25rem]"
            style={{
              background:
                "linear-gradient(180deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.55) 35%, #ffffff 100%)",
            }}
            aria-hidden
          />
        ) : null}
      </div>

      {long ? (
        <button
          type="button"
          className="mt-5 flex w-full shrink-0 items-center justify-center outline-none ring-0 focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0"
          style={{
            height: 56,
            borderRadius: 9999,
            borderWidth: 1,
            borderStyle: "solid",
            borderColor: "#8ab4f8",
            outline: "none",
            outlineWidth: 0,
            boxShadow: "none",
            backgroundColor: "#ffffff",
            color: "#202124",
            fontFamily: 'Arial, Helvetica, "Helvetica Neue", sans-serif',
            fontSize: 14,
            fontWeight: 700,
            lineHeight: "20px",
            letterSpacing: "0.01em",
            gap: 6,
            cursor: "pointer",
            WebkitAppearance: "none",
            appearance: "none",
          }}
          onClick={() => setExpanded((v) => !v)}
        >
          <span style={{ color: "#202124", fontWeight: 700 }}>
            {expanded ? "Show less" : "Show more"}
          </span>
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden
            className="shrink-0"
            style={{
              transform: expanded ? "rotate(180deg)" : undefined,
            }}
          >
            <path
              d="M6 9l6 6 6-6"
              stroke="#1a73e8"
              strokeWidth="2.75"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      ) : null}
    </section>
  );
}
