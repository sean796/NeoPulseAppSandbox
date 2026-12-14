import { useEffect, useId, useState } from "react";
import { NeoPulseSplashMark } from "@/components/overview/studio/NeoPulseSplashMark";

export type PortfolioOverviewSplashOverlayProps = {
  visible: boolean;
  statusText?: string;
  ariaLabel?: string;
};

/** Canonical splash for Portfolio Summary: logo, unique client-task SVG, silver-sheen status. */
export function PortfolioOverviewSplashOverlay({
  visible,
  statusText = "Gathering client tasks",
  ariaLabel = "Gathering client tasks",
}: PortfolioOverviewSplashOverlayProps) {
  const [mounted, setMounted] = useState(visible);
  const [faded, setFaded] = useState(false);
  const uid = useId().replace(/:/g, "");
  const silverBarId = `portfolioSilverBar-${uid}`;
  const panelFillId = `portfolioPanelFill-${uid}`;
  const accentSoftId = `portfolioAccentSoft-${uid}`;
  const sheenClipId = `portfolioSheenClip-${uid}`;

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
        @keyframes portfolioSplashVisualBreathe {
          0%, 100% { transform: scale(0.99); opacity: 0.92; }
          50% { transform: scale(1.015); opacity: 1; }
        }
        @keyframes portfolioSplashSheen {
          0% { transform: translateX(-120%); }
          100% { transform: translateX(140%); }
        }
        @keyframes portfolioSplashShimmer {
          0% { background-position: 200% center; }
          100% { background-position: -200% center; }
        }
        @keyframes portfolioSplashBreathe {
          0%, 100% { transform: scale(0.985); opacity: 0.92; }
          50% { transform: scale(1.015); opacity: 1; }
        }
        @media (prefers-reduced-motion: reduce) {
          .portfolio-splash-motion { animation: none !important; }
        }
      `}</style>

      <NeoPulseSplashMark size="splash" />

      <div className="relative flex w-[22rem] max-w-[calc(100%-1rem)] flex-col items-center justify-center rounded-lg bg-zinc-900/70 px-4 py-4">
        <div
          className="portfolio-splash-motion relative flex h-36 w-full items-center justify-center overflow-hidden"
          style={{ animation: "portfolioSplashVisualBreathe 2.4s ease-in-out infinite" }}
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
                <rect x="18" y="16" width="284" height="116" rx="8" />
              </clipPath>
            </defs>

            <rect
              x="18"
              y="16"
              width="284"
              height="116"
              rx="8"
              fill={`url(#${panelFillId})`}
              stroke="#3f3f46"
              strokeWidth="1"
            />

            <rect x="28" y="26" width="78" height="96" rx="5" fill="#18181b" stroke="#3f3f46" />
            <rect x="36" y="34" width="44" height="6" rx="2" fill={`url(#${silverBarId})`} />
            <rect x="36" y="50" width="62" height="18" rx="3" fill={`url(#${accentSoftId})`} />
            <rect x="40" y="56" width="38" height="4" rx="1.5" fill="#84bd00" />
            <rect x="36" y="74" width="62" height="18" rx="3" fill="#27272a" />
            <rect x="40" y="80" width="46" height="4" rx="1.5" fill="#52525b" />
            <rect x="36" y="98" width="62" height="16" rx="3" fill="#27272a" />
            <rect x="40" y="104" width="34" height="4" rx="1.5" fill="#3f3f46" />

            <rect x="116" y="26" width="176" height="96" rx="5" fill="#18181b" stroke="#3f3f46" />
            <rect x="124" y="34" width="72" height="6" rx="2" fill={`url(#${silverBarId})`} />
            <rect x="124" y="48" width="160" height="18" rx="3" fill="#27272a" />
            <rect x="130" y="54" width="118" height="6" rx="2" fill={`url(#${silverBarId})`} />
            <rect x="124" y="72" width="160" height="18" rx="3" fill="#27272a" />
            <rect x="130" y="78" width="96" height="6" rx="2" fill={`url(#${silverBarId})`} opacity="0.8" />
            <rect x="124" y="96" width="160" height="18" rx="3" fill="#27272a" />
            <rect x="130" y="102" width="132" height="6" rx="2" fill={`url(#${silverBarId})`} opacity="0.65" />

            <g clipPath={`url(#${sheenClipId})`}>
              <rect
                className="portfolio-splash-motion"
                x="-56"
                y="16"
                width="56"
                height="116"
                fill="rgba(244, 244, 245, 0.18)"
                style={{ animation: "portfolioSplashSheen 2.2s linear infinite" }}
              />
            </g>
          </svg>
        </div>
      </div>

      <div className="flex h-14 w-full max-w-lg items-center justify-center px-4">
        <p
          className="portfolio-splash-motion line-clamp-2 text-center text-xl font-semibold tracking-tight"
          style={{
            backgroundImage:
              "linear-gradient(100deg, rgb(161 161 170) 35%, rgb(255 255 255) 50%, rgb(161 161 170) 65%)",
            backgroundSize: "200% 100%",
            WebkitBackgroundClip: "text",
            backgroundClip: "text",
            color: "transparent",
            animation:
              "portfolioSplashShimmer 2.4s linear infinite, portfolioSplashBreathe 2.4s ease-in-out infinite",
          }}
        >
          {statusText.trim() || "Gathering client tasks"}
        </p>
      </div>
    </div>
  );
}
