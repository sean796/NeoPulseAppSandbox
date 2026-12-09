import { useEffect, useId, useState } from "react";
import { NeoPulseSplashMark } from "@/components/overview/studio/NeoPulseSplashMark";

export type ReportingStudioSplashOverlayProps = {
  visible: boolean;
  /** Silver-sheen status line under the SVG. */
  statusText?: string;
  ariaLabel?: string;
};

/**
 * Canonical NEO Pulse splash overlay for Reporting:
 * breathing NEO Pulse logo mark + dedicated reporting analytics SVG + silver-sheen status text.
 */
export function ReportingStudioSplashOverlay({
  visible,
  statusText = "Loading report",
  ariaLabel = "Loading report",
}: ReportingStudioSplashOverlayProps) {
  const [mounted, setMounted] = useState(visible);
  const [faded, setFaded] = useState(false);
  const uid = useId().replace(/:/g, "");
  const silverBarId = `reportingSilverBar-${uid}`;
  const panelFillId = `reportingPanelFill-${uid}`;
  const accentSoftId = `reportingAccentSoft-${uid}`;
  const sheenClipId = `reportingSheenClip-${uid}`;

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
        @keyframes reportingSplashVisualBreathe {
          0%, 100% { transform: scale(0.99); opacity: 0.92; }
          50% { transform: scale(1.015); opacity: 1; }
        }
        @keyframes reportingSplashSheen {
          0% { transform: translateX(-120%); }
          100% { transform: translateX(140%); }
        }
        @keyframes reportingSplashShimmer {
          0% { background-position: 200% center; }
          100% { background-position: -200% center; }
        }
        @keyframes reportingSplashBreathe {
          0%, 100% { transform: scale(0.985); opacity: 0.92; }
          50% { transform: scale(1.015); opacity: 1; }
        }
        @media (prefers-reduced-motion: reduce) {
          .reporting-splash-motion { animation: none !important; }
        }
      `}</style>

      <NeoPulseSplashMark size="splash" />

      <div className="relative flex w-[22rem] max-w-[calc(100%-1rem)] flex-col items-center justify-center rounded-lg bg-zinc-900/70 px-4 py-4">
        <div
          className="reporting-splash-motion relative flex h-36 w-full items-center justify-center overflow-hidden"
          style={{ animation: "reportingSplashVisualBreathe 2.4s ease-in-out infinite" }}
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
                <rect x="16" y="20" width="118" height="108" rx="6" />
              </clipPath>
            </defs>

            {/* Left panel: Portfolio analytics & live pulse trend */}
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
            <rect
              x="16"
              y="20"
              width="118"
              height="108"
              rx="6"
              fill={`url(#${accentSoftId})`}
              opacity="0.6"
            />
            {/* Header metric pills */}
            <circle cx="30" cy="34" r="3.5" fill="#84bd00" />
            <rect x="39" y="31" width="46" height="5.5" rx="2" fill={`url(#${silverBarId})`} />
            <rect x="94" y="31" width="28" height="5.5" rx="2" fill="rgba(132, 189, 0, 0.35)" />

            {/* Subtle chart grid lines */}
            <line x1="26" y1="60" x2="124" y2="60" stroke="#27272a" strokeWidth="1" />
            <line x1="26" y1="84" x2="124" y2="84" stroke="#27272a" strokeWidth="1" />
            <line x1="26" y1="108" x2="124" y2="108" stroke="#3f3f46" strokeWidth="1" />

            {/* Vertical metric bars */}
            <rect x="30" y="88" width="12" height="20" rx="2" fill="#3f3f46" />
            <rect x="48" y="78" width="12" height="30" rx="2" fill="#52525b" />
            <rect x="66" y="82" width="12" height="26" rx="2" fill="#71717a" />
            <rect x="84" y="66" width="12" height="42" rx="2" fill={`url(#${silverBarId})`} />
            <rect x="102" y="52" width="14" height="56" rx="2" fill="#84bd00" />

            {/* Pulse trend sparkline */}
            <path
              d="M34 80 L54 70 L72 74 L90 58 L109 46"
              fill="none"
              stroke="#e4e4e7"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity="0.85"
            />
            <circle cx="109" cy="46" r="3.5" fill="#84bd00" stroke="#18181b" strokeWidth="1.2" />

            {/* Metallic silver sheen sweep */}
            <g clipPath={`url(#${sheenClipId})`}>
              <rect
                className="reporting-splash-motion"
                x="16"
                y="20"
                width="40"
                height="108"
                fill={`url(#${silverBarId})`}
                opacity="0.16"
                style={{ animation: "reportingSplashSheen 3s linear infinite" }}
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

            {/* Right panel: Portfolio executive brief */}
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
            {/* Client Pulse segmented bar */}
            <rect x="196" y="31" width="42" height="6" rx="3" fill="#84bd00" />
            <rect x="240" y="31" width="22" height="6" rx="3" fill="#d97706" />
            <rect x="264" y="31" width="16" height="6" rx="3" fill="#52525b" />
            <rect x="282" y="31" width="12" height="6" rx="3" fill="#ef4444" />

            {/* Highlight card */}
            <rect x="196" y="46" width="98" height="32" rx="4" fill="#27272a" />
            <rect x="196" y="46" width="3" height="32" rx="1.5" fill="#84bd00" />
            <circle cx="208" cy="57" r="3" fill="#84bd00" />
            <rect x="216" y="54" width="56" height="5" rx="2" fill={`url(#${silverBarId})`} />
            <rect x="206" y="65" width="76" height="4" rx="1.5" fill="#52525b" />

            {/* Action card */}
            <rect x="196" y="85" width="98" height="32" rx="4" fill="#27272a" />
            <rect x="196" y="85" width="3" height="32" rx="1.5" fill="#38bdf8" />
            <circle cx="208" cy="96" r="3" fill="#38bdf8" />
            <rect x="216" y="93" width="62" height="5" rx="2" fill={`url(#${silverBarId})`} />
            <rect x="206" y="104" width="64" height="4" rx="1.5" fill="#52525b" />
          </svg>
        </div>
      </div>

      <div className="flex h-14 w-full max-w-lg items-center justify-center px-4">
        <p
          className="reporting-splash-motion line-clamp-2 text-center text-xl font-semibold tracking-tight"
          style={{
            backgroundImage:
              "linear-gradient(100deg, rgb(161 161 170) 35%, rgb(255 255 255) 50%, rgb(161 161 170) 65%)",
            backgroundSize: "200% 100%",
            WebkitBackgroundClip: "text",
            backgroundClip: "text",
            color: "transparent",
            animation:
              "reportingSplashShimmer 2.4s linear infinite, reportingSplashBreathe 2.4s ease-in-out infinite",
          }}
        >
          {statusText.trim() || "Loading report"}
        </p>
      </div>
    </div>
  );
}
