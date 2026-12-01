import { cn } from "@/lib/utils";
import {
  DEFAULT_WHITE_LABEL_THEME,
  type WhiteLabelThemeConfig,
} from "@/components/white-label-report/white-label-report-theme";

export type WhiteLabelReportTab = "ai" | "seo" | "spend";

export type WhiteLabelReportHeaderProps = {
  mode: "accounts" | "client";
  activeTab: WhiteLabelReportTab;
  onTabChange: (tab: WhiteLabelReportTab) => void;
  adsUrl?: string | null;
  theme?: WhiteLabelThemeConfig;
};

function BrandWordmark({ theme }: { theme: WhiteLabelThemeConfig }) {
  const { name, accentPrefix, logoUrl } = theme.brand;
  if (logoUrl) {
    return (
      <img
        src={logoUrl}
        alt={name}
        width={120}
        height={28}
        className="h-7 w-auto max-w-[140px] object-contain"
      />
    );
  }
  if (accentPrefix && name.toLowerCase().startsWith(accentPrefix.toLowerCase())) {
    const prefix = name.slice(0, accentPrefix.length);
    const rest = name.slice(accentPrefix.length);
    return (
      <span className="text-xl font-bold tracking-tight">
        <span style={{ color: "var(--wl-accent)" }}>{prefix}</span>
        <span className="font-normal text-[var(--wl-topbar-ink)]">{rest}</span>
      </span>
    );
  }
  return <span className="text-xl font-bold tracking-tight text-[var(--wl-topbar-ink)]">{name}</span>;
}

export function WhiteLabelReportHeader({
  mode,
  activeTab,
  onTabChange,
  adsUrl,
  theme = DEFAULT_WHITE_LABEL_THEME,
}: WhiteLabelReportHeaderProps) {
  return (
    <header
      className="sticky top-0 z-40 h-12 shrink-0 border-b-2 text-base"
      style={{
        backgroundColor: "var(--wl-topbar-bg)",
        color: "var(--wl-topbar-ink)",
        borderBottomColor: "var(--wl-accent)",
      }}
    >
      <div className="mx-auto flex h-full w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <BrandWordmark theme={theme} />
        </div>

        <nav className="flex h-full items-stretch gap-1" aria-label="Report sections">
          {mode === "client" ? (
            <>
              <button
                type="button"
                onClick={() => onTabChange("ai")}
                aria-current={activeTab === "ai" ? "page" : undefined}
                className={cn(
                  "inline-flex h-full items-center border-b-[3px] px-4 text-base font-semibold tracking-wide transition-colors",
                  activeTab === "ai"
                    ? "text-white"
                    : "border-transparent text-white/70 hover:text-white",
                )}
                style={
                  activeTab === "ai"
                    ? { borderBottomColor: "var(--wl-accent)" }
                    : undefined
                }
              >
                AI
              </button>
              <button
                type="button"
                onClick={() => onTabChange("seo")}
                aria-current={activeTab === "seo" ? "page" : undefined}
                className={cn(
                  "inline-flex h-full items-center border-b-[3px] px-4 text-base font-semibold tracking-wide transition-colors",
                  activeTab === "seo"
                    ? "text-white"
                    : "border-transparent text-white/70 hover:text-white",
                )}
                style={
                  activeTab === "seo"
                    ? { borderBottomColor: "var(--wl-accent)" }
                    : undefined
                }
              >
                SEO
              </button>
              <button
                type="button"
                onClick={() => onTabChange("spend")}
                aria-current={activeTab === "spend" ? "page" : undefined}
                className={cn(
                  "inline-flex h-full items-center border-b-[3px] px-4 text-base font-semibold tracking-wide transition-colors",
                  activeTab === "spend"
                    ? "text-white"
                    : "border-transparent text-white/70 hover:text-white",
                )}
                style={
                  activeTab === "spend"
                    ? { borderBottomColor: "var(--wl-accent)" }
                    : undefined
                }
              >
                Spend
              </button>
            </>
          ) : (
            <span
              className="inline-flex h-full items-center border-b-[3px] px-3 text-base font-semibold text-white"
              style={{ borderBottomColor: "var(--wl-accent)" }}
              aria-current="page"
            >
              Accounts
            </span>
          )}

          {adsUrl ? (
            <a
              href={adsUrl}
              className="inline-flex h-full items-center border-b-[3px] border-transparent px-3 text-base text-white/70 underline-offset-4 hover:text-white hover:underline"
            >
              Google Ads
            </a>
          ) : null}
        </nav>
      </div>
    </header>
  );
}
