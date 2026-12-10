import { useEffect } from "react";
import type { WhiteLabelThemeConfig } from "@/components/white-label-report/white-label-report-theme";
import { whiteLabelThemeCssVars } from "@/components/white-label-report/white-label-report-theme";
import type { DesignDocument } from "@/lib/design-surface/design-surface-catalog";
import { designGoogleFontHref, designToWhiteLabelTheme } from "@/lib/design-surface/design-surface-theme";

const SOLID_LINE = "0,38 25,30 50,34 75,20 100,24 125,14 150,18 175,8 200,12";
const DASHED_LINE = "0,46 25,44 50,40 75,42 100,36 125,38 150,30 175,32 200,26";

const TABLE_ROWS = [
  { page: "Window treatments", clicks: "34", position: "4.2" },
  { page: "Blinds near me", clicks: "21", position: "7.8" },
  { page: "Cellular shades", clicks: "18", position: "11.5" },
];

function Kpi({ label, value, delta, positive }: { label: string; value: string; delta: string; positive: boolean }) {
  const tone = positive ? "var(--wl-positive)" : "var(--wl-negative)";
  return (
    <div style={{ background: "var(--wl-card-bg)", borderRadius: "var(--wl-radius)" }} className="flex flex-col gap-1 p-3">
      <span style={{ color: "var(--wl-muted)" }} className="text-base">
        {label}
      </span>
      <div className="flex items-end justify-between gap-2">
        <span style={{ color: "var(--wl-ink)" }} className="text-3xl font-bold tabular-nums">
          {value}
        </span>
        <span
          style={{ color: tone, background: `color-mix(in srgb, ${tone} 18%, transparent)`, borderRadius: "var(--wl-radius)" }}
          className="px-2 py-0.5 text-base font-semibold tabular-nums"
        >
          {delta}
        </span>
      </div>
    </div>
  );
}

/** Mini report built from the draft design. Uses the same theme variables as the live reports. Saves nothing. */
export function DesignPreviewCard({ design, base }: { design: DesignDocument; base: WhiteLabelThemeConfig }) {
  const theme: WhiteLabelThemeConfig = designToWhiteLabelTheme(design, base);
  const fontHref = designGoogleFontHref(design);
  useEffect(() => {
    if (!fontHref) return;
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = fontHref;
    document.head.appendChild(link);
    return () => link.remove();
  }, [fontHref]);
  return (
    <div className="bg-zinc-900 p-3">
      <div
        style={{
          ...whiteLabelThemeCssVars(theme),
          background: "var(--wl-canvas)",
          color: "var(--wl-ink)",
          fontFamily: theme.fontFamily,
        }}
        aria-label="Live preview"
        className="flex flex-col gap-3 p-3"
      >
      <div
        style={{ background: "var(--wl-topbar-bg)", color: "var(--wl-topbar-ink)", borderRadius: "var(--wl-radius)" }}
        className="flex items-center justify-between gap-2 px-3 py-2"
      >
        <span className="text-base font-semibold">Monthly report</span>
        <span className="flex gap-1">
          {["SEO", "PPC", "Tasks"].map((tab, i) => (
            <span
              key={tab}
              style={
                i === 0
                  ? { background: "var(--wl-accent)", color: "var(--wl-topbar-bg)", borderRadius: "var(--wl-radius)" }
                  : { color: "var(--wl-topbar-ink)", opacity: 0.7 }
              }
              className="px-2 py-0.5 text-base"
            >
              {tab}
            </span>
          ))}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <Kpi label="Search clicks" value="84" delta="-32%" positive={false} />
        <Kpi label="Phone calls" value="106" delta="+18%" positive />
      </div>

      <div style={{ background: "var(--wl-card-bg)", borderRadius: "var(--wl-radius)" }} className="flex flex-col gap-2 p-3">
        <span style={{ color: "var(--wl-muted)" }} className="text-base">
          Clicks, last 6 weeks
        </span>
        <svg viewBox="0 0 200 52" preserveAspectRatio="none" className="h-14 w-full" aria-hidden>
          <polyline
            points={DASHED_LINE}
            fill="none"
            stroke="var(--wl-dashed)"
            strokeWidth="2"
            strokeDasharray="4 4"
            vectorEffect="non-scaling-stroke"
          />
          <polyline
            points={SOLID_LINE}
            fill="none"
            stroke="var(--wl-accent)"
            strokeWidth="2.5"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      </div>

      <div style={{ background: "var(--wl-card-bg)", borderRadius: "var(--wl-radius)" }} className="overflow-hidden">
        <table className="w-full border-collapse text-left text-base">
          <thead>
            <tr style={{ background: "var(--wl-table-header-pill)" }}>
              <th className="px-3 py-1.5 font-semibold">Page</th>
              <th className="px-3 py-1.5 text-right font-semibold">Clicks</th>
              <th className="px-3 py-1.5 text-right font-semibold">Position</th>
            </tr>
          </thead>
          <tbody>
            {TABLE_ROWS.map((row, i) => (
              <tr key={row.page} style={i % 2 === 1 ? { background: "var(--wl-table-stripe)" } : undefined}>
                <td className="px-3 py-1.5">{row.page}</td>
                <td className="px-3 py-1.5 text-right tabular-nums">{row.clicks}</td>
                <td className="px-3 py-1.5 text-right tabular-nums">{row.position}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
    </div>
  );
}
