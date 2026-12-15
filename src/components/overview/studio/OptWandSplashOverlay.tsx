import { useEffect, useId, useState } from "react";
import { NeoPulseSplashMark } from "@/components/overview/studio/NeoPulseSplashMark";
import { OptWandSplashVisual } from "@/components/overview/studio/OptWandSplashVisual";
import {
  optWandSplashKindFromLabel,
  type OptWandSplashKind,
} from "@/components/overview/studio/opt-wand-splash-kinds";

export type OptWandSplashOverlayProps = {
  visible: boolean;
  /** Silver-sheen status under the SVG. Never include "NEO Pulse". */
  statusText?: string;
  /** Unique architectural graphic for the wand action in flight. */
  visual?: OptWandSplashKind;
  ariaLabel?: string;
};

/**
 * Canonical NEO Pulse splash for Opt Studio AI wand actions:
 * logo + per-action SVG (H2 / H3 / Copy / Section / Links / Image / Video / NAP / …)
 * + Lato silver sheen status.
 */
export function OptWandSplashOverlay({
  visible,
  statusText = "Running wand action",
  visual,
  ariaLabel = "Running wand action",
}: OptWandSplashOverlayProps) {
  const [mounted, setMounted] = useState(visible);
  const [faded, setFaded] = useState(false);
  const uid = useId().replace(/:/g, "");
  const silverBarId = `optWandSilverBar-${uid}`;
  const panelFillId = `optWandPanelFill-${uid}`;
  const accentSoftId = `optWandAccentSoft-${uid}`;
  const sheenClipId = `optWandSheenClip-${uid}`;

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

  const line = statusText.trim() || "Running wand action";
  const kind = visual ?? optWandSplashKindFromLabel(line);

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
        @keyframes optWandSplashVisualBreathe {
          0%, 100% { transform: scale(0.99); opacity: 0.92; }
          50% { transform: scale(1.015); opacity: 1; }
        }
        @keyframes optWandSplashSheen {
          0% { transform: translateX(-120%); }
          100% { transform: translateX(140%); }
        }
        @keyframes optWandSplashShimmer {
          0% { background-position: 200% center; }
          100% { background-position: -200% center; }
        }
        @keyframes optWandSplashBreathe {
          0%, 100% { transform: scale(0.985); opacity: 0.92; }
          50% { transform: scale(1.015); opacity: 1; }
        }
        @media (prefers-reduced-motion: reduce) {
          .opt-wand-splash-motion { animation: none !important; }
        }
      `}</style>

      <NeoPulseSplashMark size="splash" />

      <div className="relative flex w-[22rem] max-w-[calc(100%-1rem)] flex-col items-center justify-center rounded-lg bg-zinc-900/70 px-4 py-4">
        <div
          className="opt-wand-splash-motion relative flex h-36 w-full items-center justify-center overflow-hidden"
          style={{ animation: "optWandSplashVisualBreathe 2.4s ease-in-out infinite" }}
        >
          <OptWandSplashVisual
            kind={kind}
            silverBarId={silverBarId}
            panelFillId={panelFillId}
            accentSoftId={accentSoftId}
            sheenClipId={sheenClipId}
          />
        </div>
      </div>

      <div className="flex h-14 w-full max-w-lg items-center justify-center px-4">
        <p
          className="opt-wand-splash-motion line-clamp-2 text-center text-xl font-semibold tracking-tight"
          style={{
            fontFamily: '"Lato", ui-sans-serif, system-ui, sans-serif',
            backgroundImage:
              "linear-gradient(100deg, rgb(161 161 170) 35%, rgb(255 255 255) 50%, rgb(161 161 170) 65%)",
            backgroundSize: "200% 100%",
            WebkitBackgroundClip: "text",
            backgroundClip: "text",
            color: "transparent",
            animation:
              "optWandSplashShimmer 2.2s linear infinite, optWandSplashBreathe 2.2s ease-in-out infinite",
          }}
        >
          {line}
        </p>
      </div>
    </div>
  );
}
