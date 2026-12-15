import { useEffect, useId, useState } from "react";
import { NeoPulseSplashMark } from "@/components/overview/studio/NeoPulseSplashMark";

export type TaskSummarySplashOverlayProps = {
  visible: boolean;
  statusText?: string;
  ariaLabel?: string;
};

/**
 * Canonical NEO Pulse splash overlay for the Weekly Summary Email studio:
 * breathing NEO Pulse logo mark + dedicated weekly summary email SVG + silver-sheen status text.
 */
export function TaskSummarySplashOverlay({
  visible,
  statusText = "Writing the weekly summary",
  ariaLabel = "Writing the weekly summary",
}: TaskSummarySplashOverlayProps) {
  const [mounted, setMounted] = useState(visible);
  const [faded, setFaded] = useState(false);
  const uid = useId().replace(/:/g, "");
  const silverBarId = `summarySilverBar-${uid}`;
  const panelFillId = `summaryPanelFill-${uid}`;
  const accentSoftId = `summaryAccentSoft-${uid}`;
  const emailAccentId = `summaryEmailAccent-${uid}`;
  const sheenClipId = `summarySheenClip-${uid}`;

  useEffect(() => {
    if (visible) {
      setMounted(true);
      setFaded(false);
      return;
    }
    if (!mounted) return;
    setFaded(true);
    const t = setTimeout(() => setMounted(false), 550);
    return () => clearTimeout(t);
  }, [visible, mounted]);

  if (!mounted) return null;

  return (
    <div
      className={`absolute inset-0 z-10 flex flex-col items-center justify-center gap-7 bg-black px-6 py-8 select-none transition-opacity duration-500 ${
        faded ? "pointer-events-none opacity-0" : "opacity-100"
      }`}
      role="status"
      aria-live="polite"
      aria-label={ariaLabel}
    >
      <style>{`
        @keyframes summarySplashVisualBreathe {
          0%, 100% { transform: scale(0.99); opacity: 0.92; }
          50% { transform: scale(1.015); opacity: 1; }
        }
        @keyframes summarySplashSheen {
          0% { transform: translateX(-120%); }
          100% { transform: translateX(150%); }
        }
        @keyframes summarySplashCursor {
          0%, 45% { opacity: 1; }
          55%, 100% { opacity: 0.15; }
        }
        @keyframes summarySplashShimmer {
          0% { background-position: 200% center; }
          100% { background-position: -200% center; }
        }
        @keyframes summarySplashBreathe {
          0%, 100% { transform: scale(0.985); opacity: 0.92; }
          50% { transform: scale(1.015); opacity: 1; }
        }
        @media (prefers-reduced-motion: reduce) {
          .summary-splash-motion { animation: none !important; }
        }
      `}</style>

      <NeoPulseSplashMark size="splash" />

      <div className="relative flex w-[22rem] max-w-[calc(100%-1rem)] flex-col items-center justify-center rounded-lg bg-zinc-900/70 px-4 py-4">
        <div
          className="summary-splash-motion relative flex h-36 w-full items-center justify-center overflow-hidden"
          style={{ animation: "summarySplashVisualBreathe 2.4s ease-in-out infinite" }}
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
                <stop offset="60%" stopColor="rgba(34, 211, 238, 0.08)" />
                <stop offset="100%" stopColor="rgba(167, 139, 250, 0.04)" />
              </linearGradient>
              <linearGradient id={emailAccentId} x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#84bd00" />
                <stop offset="50%" stopColor="#22d3ee" />
                <stop offset="100%" stopColor="#a78bfa" />
              </linearGradient>
              <clipPath id={sheenClipId}>
                <rect x="150" y="14" width="156" height="120" rx="6" />
              </clipPath>
            </defs>

            {/* Left panel: Completed tasks & portfolio signals */}
            <rect
              x="14"
              y="20"
              width="98"
              height="108"
              rx="6"
              fill={`url(#${panelFillId})`}
              stroke="#3f3f46"
              strokeWidth="1"
            />
            <rect
              x="14"
              y="20"
              width="98"
              height="108"
              rx="6"
              fill={`url(#${accentSoftId})`}
              opacity="0.7"
            />

            {/* Mini portfolio pulse bar */}
            <rect x="23" y="30" width="32" height="5" rx="2.5" fill="#84bd00" />
            <rect x="57" y="30" width="20" height="5" rx="2.5" fill="#22d3ee" />
            <rect x="79" y="30" width="14" height="5" rx="2.5" fill="#f59e0b" />
            <rect x="95" y="30" width="8" height="5" rx="2.5" fill="#a78bfa" />

            {/* Task row 1: lime completed */}
            <rect x="23" y="42" width="80" height="22" rx="4" fill="#27272a" />
            <circle cx="33" cy="53" r="4.5" fill="rgba(132, 189, 0, 0.24)" />
            <path
              d="M30.8 53.1l1.6 1.6 3.1-3.3"
              fill="none"
              stroke="#84bd00"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <rect x="42" y="49" width="52" height="4" rx="1.5" fill={`url(#${silverBarId})`} />
            <rect x="42" y="56" width="34" height="3" rx="1.5" fill="#52525b" />

            {/* Task row 2: cyan SEO / changelog */}
            <rect x="23" y="69" width="80" height="22" rx="4" fill="#27272a" />
            <circle cx="33" cy="80" r="4.5" fill="rgba(34, 211, 238, 0.22)" />
            <path
              d="M30.8 80.1l1.6 1.6 3.1-3.3"
              fill="none"
              stroke="#22d3ee"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <rect x="42" y="76" width="46" height="4" rx="1.5" fill={`url(#${silverBarId})`} />
            <rect x="42" y="83" width="38" height="3" rx="1.5" fill="#52525b" />

            {/* Task row 3: amber follow-up */}
            <rect x="23" y="96" width="80" height="22" rx="4" fill="#202024" stroke="#3f3f46" strokeWidth="0.75" />
            <circle cx="33" cy="107" r="4" fill="rgba(245, 158, 11, 0.22)" stroke="#f59e0b" strokeWidth="1.2" />
            <circle cx="33" cy="107" r="1.6" fill="#f59e0b" />
            <rect x="42" y="103" width="48" height="4" rx="1.5" fill="#a1a1aa" />
            <rect x="42" y="110" width="28" height="3" rx="1.5" fill="#52525b" />

            {/* Center synthesis arrow */}
            <path
              d="M119 74h22"
              fill="none"
              stroke="#52525b"
              strokeWidth="2"
              strokeDasharray="4 4"
            />
            <path
              d="M136 68l6 6-6 6"
              fill="none"
              stroke="#84bd00"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* Right panel: Weekly Summary Email composer */}
            <rect
              x="150"
              y="14"
              width="156"
              height="120"
              rx="6"
              fill="#18181b"
              stroke="#3f3f46"
              strokeWidth="1"
            />
            {/* Top multi-accent brand ribbon */}
            <rect x="150" y="14" width="156" height="3" rx="1.5" fill={`url(#${emailAccentId})`} />

            {/* Email header bar with envelope icon, subject & send badge */}
            <rect x="151" y="17" width="154" height="24" fill="#202024" />
            <line x1="151" y1="41" x2="305" y2="41" stroke="#2f2f35" strokeWidth="1" />

            {/* Envelope glyph */}
            <rect
              x="159"
              y="22.5"
              width="16"
              height="12"
              rx="2.5"
              fill="rgba(132, 189, 0, 0.16)"
              stroke="#84bd00"
              strokeWidth="1.2"
            />
            <path
              d="M160.5 24.2l6.5 4.6 6.5-4.6"
              fill="none"
              stroke="#84bd00"
              strokeWidth="1.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* Subject & recipient lines */}
            <rect x="181" y="23" width="76" height="4.5" rx="2" fill={`url(#${silverBarId})`} />
            <rect x="181" y="30.5" width="48" height="3.5" rx="1.5" fill="#71717a" />

            {/* Send paper-plane pill */}
            <rect x="275" y="22.5" width="22" height="12" rx="6" fill="rgba(34, 211, 238, 0.2)" />
            <path
              d="M281.5 28.5l8.5-3.2-3.2 8.5-1.5-3.8-3.8-1.5z"
              fill="#22d3ee"
            />

            {/* Email Section 1: Weekly Highlights (lime) - actively writing */}
            <rect
              x="159"
              y="47"
              width="138"
              height="26"
              rx="4"
              fill="#27272a"
              stroke="rgba(132, 189, 0, 0.45)"
              strokeWidth="0.9"
            />
            <rect x="159" y="47" width="3" height="26" rx="1.5" fill="#84bd00" />
            <rect x="168" y="52.5" width="46" height="4" rx="1.5" fill="#84bd00" />
            <rect x="168" y="60.5" width="84" height="3.5" rx="1.5" fill="#e4e4e7" />
            <rect x="168" y="66.5" width="56" height="3" rx="1.5" fill="#a1a1aa" />
            {/* Live blinking cursor */}
            <rect
              className="summary-splash-motion"
              x="227"
              y="65.5"
              width="2.5"
              height="5"
              rx="1"
              fill="#84bd00"
              style={{ animation: "summarySplashCursor 1s ease-in-out infinite" }}
            />

            {/* Email Section 2: Looking Ahead / Google News (cyan) */}
            <rect x="159" y="78" width="138" height="22" rx="4" fill="#27272a" />
            <rect x="159" y="78" width="3" height="22" rx="1.5" fill="#22d3ee" />
            <rect x="168" y="83" width="54" height="4" rx="1.5" fill="#22d3ee" />
            <rect x="168" y="90.5" width="102" height="3.5" rx="1.5" fill={`url(#${silverBarId})`} />

            {/* Email Section 3: Waiting on You (amber) + Monthly Highlights (violet) */}
            <rect x="159" y="105" width="66" height="21" rx="4" fill="#27272a" />
            <rect x="159" y="105" width="3" height="21" rx="1.5" fill="#f59e0b" />
            <rect x="167" y="110" width="34" height="3.5" rx="1.5" fill="#f59e0b" />
            <rect x="167" y="117" width="48" height="3" rx="1.5" fill="#71717a" />

            <rect x="231" y="105" width="66" height="21" rx="4" fill="#27272a" />
            <rect x="231" y="105" width="3" height="21" rx="1.5" fill="#a78bfa" />
            <rect x="239" y="110" width="38" height="3.5" rx="1.5" fill="#a78bfa" />
            <rect x="239" y="117" width="46" height="3" rx="1.5" fill="#71717a" />

            {/* Metallic silver sheen sweep across email canvas */}
            <g clipPath={`url(#${sheenClipId})`}>
              <rect
                className="summary-splash-motion"
                x="150"
                y="14"
                width="44"
                height="120"
                fill={`url(#${silverBarId})`}
                opacity="0.16"
                style={{ animation: "summarySplashSheen 3s linear infinite" }}
              />
            </g>
          </svg>
        </div>
      </div>

      <div className="flex h-14 w-full max-w-lg items-center justify-center px-4">
        <p
          className="summary-splash-motion line-clamp-2 text-center text-xl font-semibold tracking-tight"
          style={{
            backgroundImage:
              "linear-gradient(100deg, rgb(161 161 170) 35%, rgb(255 255 255) 50%, rgb(161 161 170) 65%)",
            backgroundSize: "200% 100%",
            WebkitBackgroundClip: "text",
            backgroundClip: "text",
            color: "transparent",
            animation:
              "summarySplashShimmer 2.4s linear infinite, summarySplashBreathe 2.4s ease-in-out infinite",
          }}
        >
          {statusText.trim() || "Writing the weekly summary"}
        </p>
      </div>
    </div>
  );
}
