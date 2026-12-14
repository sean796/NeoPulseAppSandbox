import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import {
  DEFAULT_WHITE_LABEL_THEME,
  type WhiteLabelThemeConfig,
} from "@/components/white-label-report/white-label-report-theme";

import type { WhiteLabelReportTab } from "@/lib/white-label-report/white-label-report-types";
import { WHITE_LABEL_CLIENT_SHARE_TABS } from "@/lib/white-label-report/white-label-share-blank";

export type { WhiteLabelReportTab };

export type WhiteLabelReportHeaderProps = {
  mode: "accounts" | "client";
  activeTab: WhiteLabelReportTab;
  onTabChange: (tab: WhiteLabelReportTab) => void;
  adsUrl?: string | null;
  theme?: WhiteLabelThemeConfig;
  /** Client share tabs. Empty while the report is loading so blank tabs never flash. */
  tabs?: { id: WhiteLabelReportTab; label: string }[];
  /** Fixed right-side slot (e.g. Share link in embedded mode). Always reserves width. */
  headerEnd?: ReactNode;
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
  tabs,
  headerEnd,
}: WhiteLabelReportHeaderProps) {
  const shownTabs = tabs ?? WHITE_LABEL_CLIENT_SHARE_TABS;
  const headerStyle = theme.layout?.headerStyle ?? "solid";
  return (
    <header
      className={cn(
        "sticky top-0 z-40 h-12 shrink-0 text-base",
        headerStyle === "minimal" ? "border-b" : "border-b-2",
      )}
      style={{
        backgroundColor: headerStyle === "minimal" ? "var(--wl-card-bg)" : "var(--wl-topbar-bg)",
        color: headerStyle === "minimal" ? "var(--wl-ink)" : "var(--wl-topbar-ink)",
        borderBottomColor: headerStyle === "bordered" || headerStyle === "minimal" ? "var(--wl-border)" : "var(--wl-accent)",
      }}
    >
      <div className="mx-auto flex h-full w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <BrandWordmark theme={theme} />
        </div>

        <div className="flex h-full min-w-0 items-stretch gap-3">
          <nav className="flex h-full items-stretch gap-1" aria-label="Report sections">
            {mode === "client" ? (
              shownTabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onTabChange(tab.id)}
                  aria-current={activeTab === tab.id ? "page" : undefined}
                  className={cn(
                    "inline-flex h-full items-center border-b-[3px] px-4 text-base font-semibold tracking-wide transition-colors",
                    activeTab === tab.id
                      ? "text-white"
                      : "border-transparent text-white/70 hover:text-white",
                  )}
                  style={
                    activeTab === tab.id
                      ? { borderBottomColor: "var(--wl-accent)" }
                      : undefined
                  }
                >
                  {tab.label}
                </button>
              ))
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
          {headerEnd ? (
            <div className="flex h-full w-[19rem] shrink-0 items-center justify-end">
              {headerEnd}
            </div>
          ) : null}
        </div>
      </div>
    </header>
  );
}
