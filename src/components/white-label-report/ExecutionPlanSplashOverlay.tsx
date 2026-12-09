import { useEffect, useId, useState } from "react";
import { NeoPulseSplashMark } from "@/components/overview/studio/NeoPulseSplashMark";

export type ExecutionPlanSplashOverlayProps = {
  visible: boolean;
  statusText?: string;
  ariaLabel?: string;
};

/**
 * Canonical NEO Pulse splash overlay for Execution Plan writing:
 * breathing NEO Pulse logo mark + dedicated plan-writing SVG + silver-sheen status text.
 */
export function ExecutionPlanSplashOverlay({
  visible,
  statusText = "Building execution plan",
  ariaLabel = "Building execution plan",
}: ExecutionPlanSplashOverlayProps) {
  const [mounted, setMounted] = useState(visible);
  const [faded, setFaded] = useState(false);
  const uid = useId().replace(/:/g, "");
  const silverBarId = `planSilverBar-${uid}`;
  const panelFillId = `planPanelFill-${uid}`;
  const accentSoftId = `planAccentSoft-${uid}`;
  const sheenClipId = `planSheenClip-${uid}`;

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
        @keyframes planSplashVisualBreathe {
          0%, 100% { transform: scale(0.99); opacity: 0.92; }
          50% { transform: scale(1.015); opacity: 1; }
        }
        @keyframes planSplashSheen {
          0% { transform: translateX(-120%); }
          100% { transform: translateX(140%); }
        }
        @keyframes planSplashCursor {
          0%, 45% { opacity: 1; }
          55%, 100% { opacity: 0.15; }
        }
        @keyframes planSplashShimmer {
          0% { background-position: 200% center; }
          100% { background-position: -200% center; }
        }
        @keyframes planSplashBreathe {
          0%, 100% { transform: scale(0.985); opacity: 0.92; }
          50% { transform: scale(1.015); opacity: 1; }
        }
        @media (prefers-reduced-motion: reduce) {
          .plan-splash-motion { animation: none !important; }
        }
      `}</style>

      <NeoPulseSplashMark size="splash" />

      <div className="relative flex w-[22rem] max-w-[calc(100%-1rem)] flex-col items-center justify-center rounded-lg bg-zinc-900/70 px-4 py-4">
        <div
          className="plan-splash-motion relative flex h-36 w-full items-center justify-center overflow-hidden"
          style={{ animation: "planSplashVisualBreathe 2.4s ease-in-out infinite" }}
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
                <stop offset="0%" stopColor="rgba(132, 189, 0, 0.22)" />
                <stop offset="100%" stopColor="rgba(132, 189, 0, 0.04)" />
              </linearGradient>
              <clipPath id={sheenClipId}>
                <rect x="164" y="16" width="140" height="116" rx="6" />
              </clipPath>
            </defs>

            {/* Left panel: Target issue & page scope */}
            <rect
              x="16"
              y="24"
              width="104"
              height="100"
              rx="6"
              fill={`url(#${panelFillId})`}
              stroke="#3f3f46"
              strokeWidth="1"
            />
            <rect
              x="16"
              y="24"
              width="104"
              height="100"
              rx="6"
              fill={`url(#${accentSoftId})`}
              opacity="0.45"
            />
            {/* Issue badge + title */}
            <rect x="26" y="34" width="32" height="8" rx="4" fill="rgba(132, 189, 0, 0.28)" />
            <circle cx="32" cy="38" r="2.2" fill="#84bd00" />
            <rect x="38" y="36.5" width="16" height="3" rx="1.5" fill="#84bd00" />
            <rect x="26" y="49" width="82" height="5.5" rx="2" fill={`url(#${silverBarId})`} />
            <rect x="26" y="59" width="62" height="4" rx="1.5" fill="#52525b" />

            {/* Target URL pills */}
            <rect x="26" y="72" width="44" height="12" rx="3" fill="#18181b" stroke="#3f3f46" strokeWidth="1" />
            <rect x="31" y="76.5" width="34" height="3" rx="1.5" fill="#a1a1aa" />
            <rect x="74" y="72" width="36" height="12" rx="3" fill="#18181b" stroke="#3f3f46" strokeWidth="1" />
            <rect x="79" y="76.5" width="26" height="3" rx="1.5" fill="#71717a" />

            <rect x="26" y="89" width="58" height="12" rx="3" fill="#18181b" stroke="#3f3f46" strokeWidth="1" />
            <rect x="31" y="93.5" width="48" height="3" rx="1.5" fill="#71717a" />

            {/* Bottom status bar */}
            <rect x="26" y="109" width="84" height="4" rx="2" fill="#27272a" />
            <rect x="26" y="109" width="52" height="4" rx="2" fill="#84bd00" />

            {/* Center drafting arrow */}
            <path
              d="M129 74h24"
              fill="none"
              stroke="#52525b"
              strokeWidth="2"
              strokeDasharray="4 4"
            />
            <path
              d="M148 68l6 6-6 6"
              fill="none"
              stroke="#84bd00"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* Right panel: Execution plan document being written */}
            <rect
              x="164"
              y="16"
              width="140"
              height="116"
              rx="6"
              fill="#18181b"
              stroke="#3f3f46"
              strokeWidth="1"
            />
            {/* Document header */}
            <rect x="174" y="26" width="54" height="6" rx="2" fill={`url(#${silverBarId})`} />
            <rect x="264" y="26" width="30" height="6" rx="3" fill="rgba(132, 189, 0, 0.25)" />
            <line x1="174" y1="39" x2="294" y2="39" stroke="#27272a" strokeWidth="1" />

            {/* Step 1: Completed */}
            <rect x="174" y="46" width="120" height="22" rx="4" fill="#27272a" />
            <circle cx="185" cy="57" r="5" fill="#84bd00" />
            <path
              d="M182.5 57l1.8 1.8 3.4-3.6"
              fill="none"
              stroke="#18181b"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <rect x="196" y="52.5" width="58" height="4.5" rx="2" fill={`url(#${silverBarId})`} />
            <rect x="196" y="60" width="84" height="3.5" rx="1.5" fill="#52525b" />

            {/* Step 2: Actively writing with live cursor */}
            <rect
              x="174"
              y="73"
              width="120"
              height="24"
              rx="4"
              fill="#27272a"
              stroke="rgba(132, 189, 0, 0.45)"
              strokeWidth="1"
            />
            <circle cx="185" cy="85" r="5" fill="rgba(132, 189, 0, 0.22)" stroke="#84bd00" strokeWidth="1.2" />
            <circle cx="185" cy="85" r="2" fill="#84bd00" />
            <rect x="196" y="80" width="66" height="4.5" rx="2" fill="#e4e4e7" />
            <rect x="196" y="88" width="46" height="3.5" rx="1.5" fill="#a1a1aa" />
            {/* Blinking write cursor */}
            <rect
              className="plan-splash-motion"
              x="245"
              y="87"
              width="2.5"
              height="5.5"
              rx="1"
              fill="#84bd00"
              style={{ animation: "planSplashCursor 1s ease-in-out infinite" }}
            />

            {/* Step 3: Queued */}
            <rect x="174" y="102" width="120" height="20" rx="4" fill="#202024" />
            <circle cx="185" cy="112" r="4.5" fill="none" stroke="#52525b" strokeWidth="1.2" />
            <rect x="196" y="108" width="48" height="4" rx="2" fill="#52525b" />
            <rect x="196" y="114.5" width="70" height="3" rx="1.5" fill="#3f3f46" />

            {/* Metallic silver sheen sweep across plan sheet */}
            <g clipPath={`url(#${sheenClipId})`}>
              <rect
                className="plan-splash-motion"
                x="164"
                y="16"
                width="44"
                height="116"
                fill={`url(#${silverBarId})`}
                opacity="0.16"
                style={{ animation: "planSplashSheen 3s linear infinite" }}
              />
            </g>
          </svg>
        </div>
      </div>

      <div className="flex h-14 w-full max-w-lg items-center justify-center px-4">
        <p
          className="plan-splash-motion line-clamp-2 text-center text-xl font-semibold tracking-tight"
          style={{
            backgroundImage:
              "linear-gradient(100deg, rgb(161 161 170) 35%, rgb(255 255 255) 50%, rgb(161 161 170) 65%)",
            backgroundSize: "200% 100%",
            WebkitBackgroundClip: "text",
            backgroundClip: "text",
            color: "transparent",
            animation:
              "planSplashShimmer 2.4s linear infinite, planSplashBreathe 2.4s ease-in-out infinite",
          }}
        >
          {statusText.trim() || "Building execution plan"}
        </p>
      </div>
    </div>
  );
}
