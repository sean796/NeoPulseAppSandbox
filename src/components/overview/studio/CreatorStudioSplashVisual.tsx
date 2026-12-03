import { CreatorStudioFileTypeChips } from "@/components/overview/studio/CreatorStudioFileTypeChips";

/**
 * Creator Studio empty-state graphic: architectural pipeline SVG language
 * (flat zinc panels, silver bar sheen, primary accents) unique to compose.
 */
export function CreatorStudioSplashVisual({
  className,
  hideChips = false,
}: {
  className?: string;
  /** When true, omit the CSV/DOCX/MD chip row (e.g. Reporting splash). */
  hideChips?: boolean;
}) {
  return (
    <div
      className={
        className ??
        "relative z-[1] flex w-[22rem] max-w-[calc(100%-2rem)] flex-col items-center justify-center gap-3 rounded-lg bg-zinc-900/70 px-4 py-4"
      }
    >
      <style>{`
        @keyframes creatorStudioVisualBreathe {
          0%, 100% { transform: scale(0.99); opacity: 0.9; }
          50% { transform: scale(1.015); opacity: 1; }
        }
        @keyframes creatorStudioSheen {
          0% { transform: translateX(-120%); }
          100% { transform: translateX(120%); }
        }
        @media (prefers-reduced-motion: reduce) {
          .creator-studio-motion { animation: none !important; }
        }
      `}</style>
      <div
        className="creator-studio-motion relative flex h-36 w-full items-center justify-center overflow-hidden"
        style={{ animation: "creatorStudioVisualBreathe 2.2s ease-in-out infinite" }}
      >
        <svg
          viewBox="0 0 320 148"
          className="h-full w-full"
          role="presentation"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="creatorSilverBar" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#3f3f46" />
              <stop offset="35%" stopColor="#a1a1aa" />
              <stop offset="55%" stopColor="#e4e4e7" />
              <stop offset="75%" stopColor="#71717a" />
              <stop offset="100%" stopColor="#3f3f46" />
            </linearGradient>
            <linearGradient id="creatorSilverPanel" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#27272a" />
              <stop offset="100%" stopColor="#18181b" />
            </linearGradient>
            <linearGradient id="creatorAccentSoft" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="rgba(132, 189, 0, 0.22)" />
              <stop offset="100%" stopColor="rgba(132, 189, 0, 0.04)" />
            </linearGradient>
            <clipPath id="creatorSheenClip">
              <rect x="18" y="22" width="116" height="104" rx="6" />
            </clipPath>
          </defs>

          {/* Left: topic / draft input */}
          <rect x="18" y="22" width="116" height="104" rx="6" fill="url(#creatorSilverPanel)" stroke="#3f3f46" strokeWidth="1" />
          <rect x="18" y="22" width="116" height="104" rx="6" fill="url(#creatorAccentSoft)" opacity="0.6" />
          <rect x="32" y="38" width="72" height="7" rx="2" fill="#84bd00" />
          <rect x="32" y="54" width="88" height="5" rx="2" fill="url(#creatorSilverBar)" />
          <rect x="32" y="67" width="78" height="5" rx="2" fill="url(#creatorSilverBar)" opacity="0.8" />
          <rect x="32" y="80" width="64" height="5" rx="2" fill="#52525b" />
          <rect x="32" y="93" width="52" height="5" rx="2" fill="#3f3f46" />
          <circle cx="112" cy="104" r="12" fill="rgba(132, 189, 0, 0.18)" stroke="rgba(132, 189, 0, 0.5)" strokeWidth="1" />
          <path
            d="M112 98v12M106 104h12"
            fill="none"
            stroke="#84bd00"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <g clipPath="url(#creatorSheenClip)">
            <rect
              x="18"
              y="22"
              width="36"
              height="104"
              fill="url(#creatorSilverBar)"
              opacity="0.14"
              style={{ animation: "creatorStudioSheen 3.2s linear infinite" }}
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

          {/* Right: structured AISEO posts */}
          <rect x="186" y="22" width="116" height="104" rx="6" fill="#18181b" stroke="#3f3f46" strokeWidth="1" />
          <rect x="198" y="34" width="92" height="34" rx="4" fill="#27272a" />
          <rect x="206" y="42" width="18" height="18" rx="3" fill="rgba(132, 189, 0, 0.18)" />
          <path
            d="M211 51l3 3 5-6"
            fill="none"
            stroke="#84bd00"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <rect x="232" y="44" width="48" height="5" rx="2" fill="url(#creatorSilverBar)" />
          <rect x="232" y="54" width="34" height="4" rx="2" fill="#52525b" />

          <rect x="198" y="76" width="92" height="34" rx="4" fill="#27272a" />
          <rect x="206" y="84" width="18" height="18" rx="3" fill="rgba(132, 189, 0, 0.12)" />
          <path
            d="M211 93l3 3 5-6"
            fill="none"
            stroke="#84bd00"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <rect x="232" y="86" width="48" height="5" rx="2" fill="url(#creatorSilverBar)" />
          <rect x="232" y="96" width="30" height="4" rx="2" fill="#52525b" />
        </svg>
      </div>
      {hideChips ? null : <CreatorStudioFileTypeChips />}
    </div>
  );
}
