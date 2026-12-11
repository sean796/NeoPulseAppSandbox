import { useId } from "react";
import { NeoPulseSplashMark } from "@/components/overview/studio/NeoPulseSplashMark";

const SPLASH_CSS = `
@keyframes highlight-splash-shimmer {
  0% { background-position: 200% 0; }
  100% { background-position: -200% 0; }
}
@keyframes highlight-splash-breathe {
  0%, 100% { transform: scale(0.985); opacity: 0.92; }
  50% { transform: scale(1.015); opacity: 1; }
}
@keyframes highlight-splash-sweep {
  0% { transform: translateX(-140px); }
  100% { transform: translateX(360px); }
}
.highlight-splash-shimmer-text {
  background-image: linear-gradient(100deg, rgb(161 161 170) 35%, rgb(255 255 255) 50%, rgb(161 161 170) 65%);
  background-size: 200% 100%;
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  animation: highlight-splash-shimmer 2.4s linear infinite, highlight-splash-breathe 2.4s ease-in-out infinite;
}
.highlight-splash-visual {
  animation: highlight-splash-breathe 2.4s ease-in-out infinite;
}
.highlight-splash-sheen-bar {
  animation: highlight-splash-sweep 2.8s ease-in-out infinite;
}
@media (prefers-reduced-motion: reduce) {
  .highlight-splash-shimmer-text,
  .highlight-splash-visual,
  .highlight-splash-sheen-bar {
    animation: none !important;
  }
}
`;

export function ClientHighlightSplashOverlay({
  statusText = "Explaining highlight in depth",
}: {
  statusText?: string;
}) {
  const uid = useId().replace(/:/g, "");
  const clipId = `hl-clip-${uid}`;
  const sheenId = `hl-sheen-${uid}`;
  const trendFillId = `hl-trend-${uid}`;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={statusText}
      className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-7 bg-black px-6 py-8 select-none"
    >
      <style>{SPLASH_CSS}</style>

      <NeoPulseSplashMark size="splash" />

      <div className="relative flex w-[22rem] max-w-[calc(100%-1rem)] flex-col items-center justify-center rounded-lg bg-zinc-900/70 px-4 py-4">
        <div className="highlight-splash-visual relative flex h-36 w-full items-center justify-center overflow-hidden">
          <svg
            viewBox="0 0 320 148"
            className="h-full w-full"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            <defs>
              <clipPath id={clipId}>
                <rect x="8" y="8" width="304" height="132" rx="10" />
              </clipPath>
              <linearGradient id={sheenId} x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#ffffff" stopOpacity="0" />
                <stop offset="50%" stopColor="#ffffff" stopOpacity="0.16" />
                <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
              </linearGradient>
              <linearGradient id={trendFillId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#84bd00" stopOpacity="0.32" />
                <stop offset="100%" stopColor="#84bd00" stopOpacity="0" />
              </linearGradient>
            </defs>

            <g clipPath={`url(#${clipId})`}>
              {/* Base frame */}
              <rect x="8" y="8" width="304" height="132" rx="10" fill="#18181b" stroke="#3f3f46" strokeWidth="1" />

              {/* Left trend chart panel */}
              <rect x="18" y="18" width="172" height="112" rx="6" fill="#27272a" stroke="#3f3f46" strokeWidth="1" />
              <line x1="28" y1="48" x2="180" y2="48" stroke="#3f3f46" strokeWidth="0.75" strokeDasharray="3 3" />
              <line x1="28" y1="76" x2="180" y2="76" stroke="#3f3f46" strokeWidth="0.75" strokeDasharray="3 3" />
              <line x1="28" y1="104" x2="180" y2="104" stroke="#3f3f46" strokeWidth="0.75" strokeDasharray="3 3" />

              {/* Rising organic highlight curve */}
              <path
                d="M28 106 L58 96 L88 88 L118 68 L148 54 L178 34 L178 118 L28 118 Z"
                fill={`url(#${trendFillId})`}
              />
              <path
                d="M28 106 L58 96 L88 88 L118 68 L148 54 L178 34"
                stroke="#84bd00"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="118" cy="68" r="3.5" fill="#18181b" stroke="#84bd00" strokeWidth="2" />
              <circle cx="178" cy="34" r="4.5" fill="#84bd00" />
              <circle cx="178" cy="34" r="9" stroke="#84bd00" strokeOpacity="0.35" strokeWidth="1.5" />

              {/* Right driver breakdown cards */}
              <rect x="200" y="18" width="102" height="32" rx="6" fill="#27272a" stroke="#3f3f46" strokeWidth="1" />
              <rect x="210" y="27" width="44" height="5" rx="2.5" fill="#a1a1aa" />
              <rect x="210" y="37" width="76" height="5" rx="2.5" fill="#84bd00" />

              <rect x="200" y="58" width="102" height="32" rx="6" fill="#27272a" stroke="#3f3f46" strokeWidth="1" />
              <rect x="210" y="67" width="52" height="5" rx="2.5" fill="#a1a1aa" />
              <rect x="210" y="77" width="60" height="5" rx="2.5" fill="#52525b" />

              <rect x="200" y="98" width="102" height="32" rx="6" fill="#27272a" stroke="#3f3f46" strokeWidth="1" />
              <rect x="210" y="107" width="38" height="5" rx="2.5" fill="#a1a1aa" />
              <rect x="210" y="117" width="68" height="5" rx="2.5" fill="#84bd00" fillOpacity="0.65" />

              {/* Metallic silver sheen sweep */}
              <rect
                className="highlight-splash-sheen-bar"
                x="0"
                y="8"
                width="96"
                height="132"
                fill={`url(#${sheenId})`}
              />
            </g>
          </svg>
        </div>
      </div>

      <div className="flex h-14 w-full max-w-lg items-center justify-center px-4">
        <p className="highlight-splash-shimmer-text line-clamp-2 text-center text-xl font-semibold tracking-tight">
          {statusText}
        </p>
      </div>
    </div>
  );
}
