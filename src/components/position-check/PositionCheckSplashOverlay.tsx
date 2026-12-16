import { useEffect, useId, useState } from "react";
import { NeoPulseSplashMark } from "@/components/overview/studio/NeoPulseSplashMark";
import {
  SPLASH_CANDY_AMBER,
  SPLASH_CANDY_CYAN,
  SPLASH_CANDY_LIME,
  SPLASH_CANDY_VIOLET,
} from "@/components/overview/studio/splash-candy-accents";

export type PositionCheckSplashOverlayProps = {
  visible: boolean;
  statusText?: string;
  ariaLabel?: string;
};

/**
 * Canonical NEO Pulse splash while Position Check waits on DataForSEO:
 * breathing logo + SERP/Places architecture SVG + silver-sheen status.
 */
export function PositionCheckSplashOverlay({
  visible,
  statusText = "Checking search positions",
  ariaLabel = "Checking search positions",
}: PositionCheckSplashOverlayProps) {
  const [mounted, setMounted] = useState(visible);
  const [faded, setFaded] = useState(false);
  const uid = useId().replace(/:/g, "");
  const silverBarId = `pcSilverBar-${uid}`;
  const panelFillId = `pcPanelFill-${uid}`;
  const accentSoftId = `pcAccentSoft-${uid}`;
  const sheenClipId = `pcSheenClip-${uid}`;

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
      className={`absolute inset-0 z-[1100] flex flex-col items-center justify-center gap-7 bg-black px-6 py-8 select-none transition-opacity duration-500 ${
        faded ? "pointer-events-none opacity-0" : "opacity-100"
      }`}
      role="status"
      aria-live="polite"
      aria-label={ariaLabel}
    >
      <style>{`
        @keyframes pcSplashVisualBreathe {
          0%, 100% { transform: scale(0.99); opacity: 0.92; }
          50% { transform: scale(1.015); opacity: 1; }
        }
        @keyframes pcSplashSheen {
          0% { transform: translateX(-120%); }
          100% { transform: translateX(150%); }
        }
        @keyframes pcSplashShimmer {
          0% { background-position: 200% center; }
          100% { background-position: -200% center; }
        }
        @keyframes pcSplashBreathe {
          0%, 100% { transform: scale(0.985); opacity: 0.92; }
          50% { transform: scale(1.015); opacity: 1; }
        }
        @media (prefers-reduced-motion: reduce) {
          .pc-splash-motion { animation: none !important; }
        }
      `}</style>

      <NeoPulseSplashMark size="splash" />

      <div className="relative flex w-[22rem] max-w-[calc(100%-1rem)] flex-col items-center justify-center rounded-lg bg-zinc-900/70 px-4 py-4">
        <div
          className="pc-splash-motion relative flex h-36 w-full items-center justify-center overflow-hidden"
          style={{ animation: "pcSplashVisualBreathe 2.4s ease-in-out infinite" }}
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
                <stop offset="45%" stopColor="rgba(34, 211, 238, 0.1)" />
                <stop offset="100%" stopColor="rgba(167, 139, 250, 0.06)" />
              </linearGradient>
              <clipPath id={sheenClipId}>
                <rect x="14" y="12" width="292" height="124" rx="8" />
              </clipPath>
            </defs>

            <rect x="14" y="12" width="292" height="124" rx="8" fill={`url(#${accentSoftId})`} />
            <rect x="14" y="12" width="292" height="124" rx="8" fill={`url(#${panelFillId})`} />

            {/* Search chrome */}
            <rect x="28" y="22" width="264" height="28" rx="14" fill="#18181b" stroke="#3f3f46" />
            <circle cx="44" cy="36" r="5" fill="none" stroke={SPLASH_CANDY_CYAN} strokeWidth="2" />
            <line
              x1="48"
              y1="40"
              x2="52"
              y2="44"
              stroke={SPLASH_CANDY_CYAN}
              strokeWidth="2"
              strokeLinecap="round"
            />
            <rect x="60" y="32" width="120" height="8" rx="2" fill={`url(#${silverBarId})`} opacity="0.85" />
            <circle cx="262" cy="36" r="5" fill={SPLASH_CANDY_AMBER} opacity="0.9" />
            <circle cx="278" cy="36" r="5" fill={SPLASH_CANDY_VIOLET} opacity="0.85" />

            {/* Places pin row */}
            <rect x="28" y="60" width="78" height="28" rx="6" fill="#27272a" />
            <rect x="28" y="60" width="3" height="28" rx="1.5" fill={SPLASH_CANDY_LIME} />
            <circle cx="48" cy="74" r="6" fill={SPLASH_CANDY_LIME} opacity="0.35" />
            <path
              d="M48 68c-3.3 0-6 2.5-6 5.6 0 3.2 6 9.4 6 9.4s6-6.2 6-9.4c0-3.1-2.7-5.6-6-5.6z"
              fill={SPLASH_CANDY_LIME}
            />
            <rect x="60" y="68" width="36" height="4" rx="1.5" fill={`url(#${silverBarId})`} />
            <rect x="60" y="76" width="28" height="3" rx="1.5" fill="#52525b" />

            <rect x="114" y="60" width="78" height="28" rx="6" fill="#27272a" />
            <rect x="114" y="60" width="3" height="28" rx="1.5" fill={SPLASH_CANDY_CYAN} />
            <circle cx="134" cy="74" r="6" fill={SPLASH_CANDY_CYAN} opacity="0.3" />
            <path
              d="M134 68c-3.3 0-6 2.5-6 5.6 0 3.2 6 9.4 6 9.4s6-6.2 6-9.4c0-3.1-2.7-5.6-6-5.6z"
              fill={SPLASH_CANDY_CYAN}
            />
            <rect x="146" y="68" width="36" height="4" rx="1.5" fill={`url(#${silverBarId})`} />
            <rect x="146" y="76" width="28" height="3" rx="1.5" fill="#52525b" />

            <rect x="200" y="60" width="92" height="28" rx="6" fill="#27272a" />
            <rect x="200" y="60" width="3" height="28" rx="1.5" fill={SPLASH_CANDY_AMBER} />
            <circle cx="220" cy="74" r="6" fill={SPLASH_CANDY_AMBER} opacity="0.3" />
            <path
              d="M220 68c-3.3 0-6 2.5-6 5.6 0 3.2 6 9.4 6 9.4s6-6.2 6-9.4c0-3.1-2.7-5.6-6-5.6z"
              fill={SPLASH_CANDY_AMBER}
            />
            <rect x="232" y="68" width="48" height="4" rx="1.5" fill={`url(#${silverBarId})`} />
            <rect x="232" y="76" width="36" height="3" rx="1.5" fill="#52525b" />

            {/* Blue-link organic bars */}
            <rect x="28" y="98" width="264" height="14" rx="3" fill="#27272a" />
            <rect x="28" y="98" width="3" height="14" rx="1.5" fill={SPLASH_CANDY_VIOLET} />
            <rect x="38" y="102" width="160" height="5" rx="1.5" fill="#60a5fa" opacity="0.85" />

            <rect x="28" y="118" width="200" height="10" rx="3" fill="#27272a" />
            <rect x="38" y="121" width="120" height="4" rx="1.5" fill={`url(#${silverBarId})`} />

            <g clipPath={`url(#${sheenClipId})`}>
              <rect
                className="pc-splash-motion"
                x="14"
                y="12"
                width="48"
                height="124"
                fill={`url(#${silverBarId})`}
                opacity="0.14"
                style={{ animation: "pcSplashSheen 3s linear infinite" }}
              />
            </g>
          </svg>
        </div>
      </div>

      <div className="flex h-14 w-full max-w-lg items-center justify-center px-4">
        <p
          className="pc-splash-motion line-clamp-2 text-center text-xl font-semibold tracking-tight"
          style={{
            backgroundImage:
              "linear-gradient(100deg, rgb(161 161 170) 35%, rgb(255 255 255) 50%, rgb(161 161 170) 65%)",
            backgroundSize: "200% 100%",
            WebkitBackgroundClip: "text",
            backgroundClip: "text",
            color: "transparent",
            animation:
              "pcSplashShimmer 2.4s linear infinite, pcSplashBreathe 2.4s ease-in-out infinite",
          }}
        >
          {statusText.trim() || "Checking search positions"}
        </p>
      </div>
    </div>
  );
}
