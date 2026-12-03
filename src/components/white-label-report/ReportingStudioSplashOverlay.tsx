import { useEffect, useState } from "react";
import { CreatorStudioSplashVisual } from "@/components/overview/studio/CreatorStudioSplashVisual";

export type ReportingStudioSplashOverlayProps = {
  visible: boolean;
  /** Silver-sheen status line under the SVG. */
  statusText?: string;
  ariaLabel?: string;
};

/**
 * Creator Studio–matched splash for Reporting: zinc/silver SVG + shimmer label,
 * fades out when the report body is ready.
 */
export function ReportingStudioSplashOverlay({
  visible,
  statusText = "Loading report",
  ariaLabel = "Loading report",
}: ReportingStudioSplashOverlayProps) {
  const [mounted, setMounted] = useState(visible);
  const [faded, setFaded] = useState(false);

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
      className={`absolute inset-0 z-10 flex flex-col items-center justify-center bg-black select-none transition-opacity duration-500 ${
        faded ? "pointer-events-none opacity-0" : "opacity-100"
      }`}
      role="status"
      aria-live="polite"
      aria-label={ariaLabel}
    >
      <style>{`
        @keyframes reportingSplashShimmer {
          0% { background-position: 200% center; }
          100% { background-position: -200% center; }
        }
        @keyframes reportingSplashBreathe {
          0%, 100% { transform: scale(0.98); opacity: 0.9; }
          50% { transform: scale(1.02); opacity: 1; }
        }
        @media (prefers-reduced-motion: reduce) {
          .reporting-splash-motion { animation: none !important; }
        }
      `}</style>

      <div className="flex flex-col items-center gap-6">
        <CreatorStudioSplashVisual hideChips />

        <div className="flex h-14 w-full max-w-lg items-center justify-center px-4">
          <p
            className="reporting-splash-motion line-clamp-2 text-center text-xl font-semibold uppercase tracking-[0.28em]"
            style={{
              backgroundImage:
                "linear-gradient(100deg, rgb(161 161 170) 35%, rgb(244 244 245) 50%, rgb(161 161 170) 65%)",
              backgroundSize: "200% 100%",
              WebkitBackgroundClip: "text",
              backgroundClip: "text",
              color: "transparent",
              animation:
                "reportingSplashShimmer 2.2s linear infinite, reportingSplashBreathe 2.2s ease-in-out infinite",
            }}
          >
            {statusText.trim() || "Loading report"}
          </p>
        </div>
      </div>
    </div>
  );
}
