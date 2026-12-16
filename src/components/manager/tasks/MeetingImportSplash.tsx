import React, { useId } from "react";
import { NeoPulseSplashMark } from "@/components/overview/studio/NeoPulseSplashMark";

export type MeetingImportSplashVariant = "import" | "tasks";

export type MeetingImportSplashProps = {
  /** Silver sheen headline shown under the SVG graphic. */
  statusText: string;
  /** Visual diagram variant: meeting-to-tasks pipeline or task detail studio. */
  variant?: MeetingImportSplashVariant;
  /** Accessible label for screen readers. */
  ariaLabel?: string;
};

/**
 * Full NEO Pulse splash screen for the Tasks & Meeting Import panes:
 * breathing logo mark + architectural zinc/silver/green SVG graphic + metallic silver sheen text.
 */
export function MeetingImportSplash({
  statusText,
  variant = "import",
  ariaLabel = "Tasks studio",
}: MeetingImportSplashProps): React.ReactElement {
  const uid = useId().replace(/:/g, "");
  const silverBarId = `meetingSilverBar-${uid}`;
  const panelFillId = `meetingPanelFill-${uid}`;
  const accentSoftId = `meetingAccentSoft-${uid}`;
  const ribbonId = `meetingRibbon-${uid}`;
  const notesClipId = `meetingNotesClip-${uid}`;
  return (
    <div
      className="flex h-full min-h-0 w-full flex-1 flex-col items-center justify-center gap-7 bg-black px-6 py-8 select-none"
      role="status"
      aria-live="polite"
      aria-label={ariaLabel}
    >
      <style>{`
        @keyframes meetingSplashVisualBreathe {
          0%, 100% { transform: scale(0.99); opacity: 0.92; }
          50% { transform: scale(1.015); opacity: 1; }
        }
        @keyframes meetingSplashSheen {
          0% { transform: translateX(-120%); }
          100% { transform: translateX(140%); }
        }
        @keyframes meetingSplashTextShimmer {
          0% { background-position: 200% center; }
          100% { background-position: -200% center; }
        }
        @keyframes meetingSplashTextBreathe {
          0%, 100% { transform: scale(0.985); opacity: 0.92; }
          50% { transform: scale(1.015); opacity: 1; }
        }
        @media (prefers-reduced-motion: reduce) {
          .meeting-splash-motion { animation: none !important; }
        }
      `}</style>

      <NeoPulseSplashMark size="splash" />

      <div className="relative flex w-[22rem] max-w-[calc(100%-1rem)] flex-col items-center justify-center rounded-lg bg-zinc-900/70 px-4 py-4">
        <div
          className="meeting-splash-motion relative flex h-36 w-full items-center justify-center overflow-hidden"
          style={{ animation: "meetingSplashVisualBreathe 2.4s ease-in-out infinite" }}
        >
          <svg
            viewBox="0 0 320 148"
            className="h-full w-full"
            role="presentation"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id={silverBarId} x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#3f3f46" />
                <stop offset="35%" stopColor="#a1a1aa" />
                <stop offset="55%" stopColor="#f4f4f5" />
                <stop offset="75%" stopColor="#71717a" />
                <stop offset="100%" stopColor="#3f3f46" />
              </linearGradient>
              <linearGradient id={panelFillId} x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#27272a" />
                <stop offset="100%" stopColor="#18181b" />
              </linearGradient>
              <linearGradient id={accentSoftId} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="rgba(132, 189, 0, 0.18)" />
                <stop offset="55%" stopColor="rgba(34, 211, 238, 0.08)" />
                <stop offset="100%" stopColor="rgba(167, 139, 250, 0.05)" />
              </linearGradient>
              <linearGradient id={ribbonId} x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#84bd00" />
                <stop offset="50%" stopColor="#22d3ee" />
                <stop offset="100%" stopColor="#a78bfa" />
              </linearGradient>
              <clipPath id={notesClipId}>
                <rect x="16" y="20" width="118" height="108" rx="6" />
              </clipPath>
            </defs>

            {variant === "tasks" ? (
              <>
                {/* Left card: Task queue */}
                <rect
                  x="16"
                  y="20"
                  width="118"
                  height="108"
                  rx="6"
                  fill={`url(#${panelFillId})`}
                  stroke="#3f3f46"
                  strokeWidth="1"
                />
                <rect x="16" y="20" width="118" height="108" rx="6" fill={`url(#${accentSoftId})`} opacity="0.7" />
                <rect x="26" y="28" width="22" height="5" rx="2.5" fill="#84bd00" />
                <rect x="50" y="28" width="18" height="5" rx="2.5" fill="#22d3ee" />
                <rect x="70" y="28" width="14" height="5" rx="2.5" fill="#f59e0b" />
                <rect x="86" y="28" width="10" height="5" rx="2.5" fill="#a78bfa" />
                {/* Queue rows */}
                <rect x="26" y="38" width="98" height="24" rx="4" fill="#27272a" />
                <rect x="26" y="38" width="3" height="24" rx="1.5" fill="#84bd00" />
                <circle cx="40" cy="50" r="4.5" fill="rgba(132, 189, 0, 0.24)" />
                <circle cx="40" cy="50" r="2" fill="#84bd00" />
                <rect x="50" y="45" width="66" height="5" rx="2" fill={`url(#${silverBarId})`} />
                <rect x="50" y="53" width="42" height="3.5" rx="1.5" fill="#52525b" />

                <rect x="26" y="68" width="98" height="24" rx="4" fill="#18181b" stroke="#3f3f46" strokeWidth="1" />
                <rect x="26" y="68" width="3" height="24" rx="1.5" fill="#22d3ee" />
                <circle cx="40" cy="80" r="4.5" fill="rgba(34, 211, 238, 0.22)" />
                <circle cx="40" cy="80" r="2" fill="#22d3ee" />
                <rect x="50" y="75" width="58" height="5" rx="2" fill={`url(#${silverBarId})`} />
                <rect x="50" y="83" width="34" height="3.5" rx="1.5" fill="#3f3f46" />

                <rect x="26" y="98" width="98" height="22" rx="4" fill="#202024" stroke="#3f3f46" strokeWidth="0.75" />
                <rect x="26" y="98" width="3" height="22" rx="1.5" fill="#f59e0b" />
                <circle cx="40" cy="109" r="4" fill="rgba(245, 158, 11, 0.22)" stroke="#f59e0b" strokeWidth="1.2" />
                <circle cx="40" cy="109" r="1.6" fill="#f59e0b" />
                <rect x="50" y="105" width="62" height="5" rx="2" fill="#a1a1aa" />
                <rect x="50" y="112" width="40" height="3.5" rx="1.5" fill="#3f3f46" />

                <g clipPath={`url(#${notesClipId})`}>
                  <rect
                    className="meeting-splash-motion"
                    x="16"
                    y="20"
                    width="40"
                    height="108"
                    fill={`url(#${silverBarId})`}
                    opacity="0.16"
                    style={{ animation: "meetingSplashSheen 3s linear infinite" }}
                  />
                </g>

                {/* Center pipeline arrow */}
                <path
                  d="M146 74h26"
                  fill="none"
                  stroke="#52525b"
                  strokeWidth="2"
                  strokeDasharray="4 4"
                />
                <path
                  d="M166 68l6 6-6 6"
                  fill="none"
                  stroke="#84bd00"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />

                {/* Right card: Task workspace */}
                <rect
                  x="186"
                  y="20"
                  width="118"
                  height="108"
                  rx="6"
                  fill="#18181b"
                  stroke="#3f3f46"
                  strokeWidth="1"
                />
                <rect x="186" y="20" width="118" height="3" rx="1.5" fill={`url(#${ribbonId})`} />
                <rect x="198" y="32" width="48" height="7" rx="2" fill="#84bd00" />
                <rect x="250" y="32" width="28" height="7" rx="2" fill="#22d3ee" />
                <rect x="282" y="32" width="12" height="7" rx="2" fill="#a78bfa" />
                <rect x="198" y="47" width="94" height="5" rx="2" fill={`url(#${silverBarId})`} />
                <rect x="198" y="58" width="80" height="5" rx="2" fill="#52525b" />
                {/* Subtask checklist items */}
                <rect x="198" y="74" width="12" height="12" rx="2.5" fill="rgba(132, 189, 0, 0.22)" />
                <path
                  d="M201 80l2.2 2.2 4-4.4"
                  fill="none"
                  stroke="#84bd00"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <rect x="216" y="77" width="68" height="5" rx="2" fill={`url(#${silverBarId})`} />

                <rect x="198" y="94" width="12" height="12" rx="2.5" fill="rgba(34, 211, 238, 0.18)" />
                <path
                  d="M201 100l2.2 2.2 4-4.4"
                  fill="none"
                  stroke="#22d3ee"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <rect x="216" y="97" width="54" height="5" rx="2" fill="#71717a" />
                {/* Done badge */}
                <rect x="256" y="112" width="36" height="8" rx="2" fill="rgba(245, 158, 11, 0.35)" />
              </>
            ) : (
              <>
                {/* Left card: Gemini meeting notes & transcript */}
                <rect
                  x="16"
                  y="20"
                  width="118"
                  height="108"
                  rx="6"
                  fill={`url(#${panelFillId})`}
                  stroke="#3f3f46"
                  strokeWidth="1"
                />
                <rect x="16" y="20" width="118" height="108" rx="6" fill={`url(#${accentSoftId})`} opacity="0.7" />
                <rect x="28" y="28" width="22" height="5" rx="2.5" fill="#84bd00" />
                <rect x="52" y="28" width="18" height="5" rx="2.5" fill="#22d3ee" />
                <rect x="72" y="28" width="14" height="5" rx="2.5" fill="#f59e0b" />
                <rect x="88" y="28" width="10" height="5" rx="2.5" fill="#a78bfa" />
                {/* Gemini spark dot + meeting header */}
                <circle cx="32" cy="44" r="5" fill="#84bd00" />
                <rect x="43" y="40" width="66" height="7" rx="2" fill={`url(#${silverBarId})`} />
                {/* Transcript lines */}
                <rect x="28" y="56" width="92" height="5" rx="2" fill={`url(#${silverBarId})`} />
                <rect x="28" y="68" width="80" height="5" rx="2" fill={`url(#${silverBarId})`} opacity="0.8" />
                <rect x="28" y="80" width="88" height="5" rx="2" fill="#52525b" />
                <rect x="28" y="92" width="68" height="5" rx="2" fill="#3f3f46" />
                <rect x="28" y="106" width="28" height="6" rx="2" fill="rgba(132, 189, 0, 0.35)" />
                <rect x="60" y="106" width="22" height="6" rx="2" fill="rgba(34, 211, 238, 0.3)" />
                <rect x="86" y="106" width="16" height="6" rx="2" fill="rgba(167, 139, 250, 0.28)" />
                {/* Metallic silver sheen sweep */}
                <g clipPath={`url(#${notesClipId})`}>
                  <rect
                    className="meeting-splash-motion"
                    x="16"
                    y="20"
                    width="40"
                    height="108"
                    fill={`url(#${silverBarId})`}
                    opacity="0.16"
                    style={{ animation: "meetingSplashSheen 3s linear infinite" }}
                  />
                </g>

                {/* Center pipeline arrow */}
                <path
                  d="M146 74h26"
                  fill="none"
                  stroke="#52525b"
                  strokeWidth="2"
                  strokeDasharray="4 4"
                />
                <path
                  d="M166 68l6 6-6 6"
                  fill="none"
                  stroke="#84bd00"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />

                {/* Right card: Selectable task checklist */}
                <rect
                  x="186"
                  y="20"
                  width="118"
                  height="108"
                  rx="6"
                  fill="#18181b"
                  stroke="#3f3f46"
                  strokeWidth="1"
                />

                <rect x="186" y="20" width="118" height="3" rx="1.5" fill={`url(#${ribbonId})`} />

                {/* Task row 1 */}
                <rect x="196" y="30" width="98" height="26" rx="4" fill="#27272a" />
                <rect x="196" y="30" width="3" height="26" rx="1.5" fill="#84bd00" />
                <rect x="203" y="36" width="14" height="14" rx="3" fill="rgba(132, 189, 0, 0.22)" />
                <path
                  d="M206.5 43.2l2.5 2.5 4.8-5.2"
                  fill="none"
                  stroke="#84bd00"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <rect x="223" y="38" width="60" height="5" rx="2" fill={`url(#${silverBarId})`} />
                <rect x="223" y="46" width="38" height="3.5" rx="1.5" fill="#52525b" />

                {/* Task row 2 */}
                <rect x="196" y="61" width="98" height="26" rx="4" fill="#27272a" />
                <rect x="196" y="61" width="3" height="26" rx="1.5" fill="#22d3ee" />
                <rect x="203" y="67" width="14" height="14" rx="3" fill="rgba(34, 211, 238, 0.22)" />
                <path
                  d="M206.5 74.2l2.5 2.5 4.8-5.2"
                  fill="none"
                  stroke="#22d3ee"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <rect x="223" y="69" width="54" height="5" rx="2" fill={`url(#${silverBarId})`} />
                <rect x="223" y="77" width="44" height="3.5" rx="1.5" fill="#52525b" />

                {/* Task row 3 */}
                <rect x="196" y="92" width="98" height="26" rx="4" fill="#27272a" />
                <rect x="196" y="92" width="3" height="26" rx="1.5" fill="#f59e0b" />
                <rect x="203" y="98" width="14" height="14" rx="3" fill="rgba(245, 158, 11, 0.18)" />
                <circle cx="210" cy="105" r="2" fill="#f59e0b" />
                <rect x="223" y="100" width="48" height="5" rx="2" fill={`url(#${silverBarId})`} opacity="0.85" />
                <rect x="223" y="108" width="32" height="3.5" rx="1.5" fill="#52525b" />
              </>
            )}
          </svg>
        </div>
      </div>

      <div className="flex h-14 w-full max-w-lg items-center justify-center px-4">
        <p
          className="meeting-splash-motion line-clamp-2 text-center text-xl font-semibold tracking-tight"
          style={{
            backgroundImage:
              "linear-gradient(100deg, rgb(161 161 170) 35%, rgb(255 255 255) 50%, rgb(161 161 170) 65%)",
            backgroundSize: "200% 100%",
            WebkitBackgroundClip: "text",
            backgroundClip: "text",
            color: "transparent",
            animation:
              "meetingSplashTextShimmer 2.4s linear infinite, meetingSplashTextBreathe 2.4s ease-in-out infinite",
          }}
        >
          {statusText}
        </p>
      </div>
    </div>
  );
}
