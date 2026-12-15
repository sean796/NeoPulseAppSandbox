import React, { useMemo, type ReactNode } from "react";
import { ExternalLink } from "lucide-react";

import type { StudioEditorModeId } from "@/components/keyword-research/bulk/studio-editor-modes";
import { DetailsDockPortal } from "@/components/pulse-assist/details-dock";
import {
  PROPERTY_CANDY_ICON_MEETING,
  PROPERTY_CANDY_ICON_REPORT,
  PROPERTY_CANDY_ICON_SHARE,
  PROPERTY_CANDY_ICON_SKILLS,
} from "@/components/integrations/wordpress/property-candy-icon-btn";
import { cn } from "@/lib/utils";

/** Opt Studio aliases — same tint + `!rounded-md` as home-page profile candy. */
export const OPT_STUDIO_CANDY_LOG = PROPERTY_CANDY_ICON_REPORT;
export const OPT_STUDIO_CANDY_SYNC = PROPERTY_CANDY_ICON_SHARE;
export const OPT_STUDIO_CANDY_AUTO_SEO = PROPERTY_CANDY_ICON_SKILLS;
export const OPT_STUDIO_CANDY_PUBLISH = PROPERTY_CANDY_ICON_MEETING;

export interface UniversalStudioHeaderProps {
  /** Studio mode ID (prompt, vertical-benchmarks, csv, press-release). */
  studioEditorMode?: StudioEditorModeId;
  /** Studio mode change handler. */
  onStudioEditorModeChange?: (mode: StudioEditorModeId) => void;
  /** Overall workspace busy state (disables mode select, etc.). */
  bulkWorkspaceBusy?: boolean;

  /** Active row / page canonical URL. */
  activeUrl?: string | null;
  /** Public URL for live viewing in new tab. */
  publicUrl?: string | null;
  /** Human-friendly URL label or path hint. */
  urlDisplayLabel?: string | null;
  /** Title + URL agents running: show breathing URL placeholder instead of raw path. */
  titleUrlOptimizing?: boolean;
  /** Fallback site origin / URL when no specific row is selected. */
  siteUrl?: string | null;

  /** Band 1 right zone: primary icon actions (Sync, Auto SEO, Publish, prompt log). */
  titleActions?: ReactNode;
  /** Optional Band 1 leading control rendered as a separate slot to the left of the URL/page path. */
  band1Start?: ReactNode;
  /**
   * Optional Band 1 left override (defaults to URL pill + prompt log).
   * Task Manager passes a path-style scope pill here.
   */
  band1Left?: ReactNode;
  /** Skip DetailsDockPortal when the studio has no Details drawer body. */
  hideDetailsPortal?: boolean;
  /** Row 2 left zone: filters, selects, image options, schedule, etc. */
  filters?: ReactNode;
  /** Row 2 right zone: secondary actions (Sync, Generate, etc.). */
  actions?: ReactNode;

  /** Active operation in-flight indicator. */
  busy?: boolean;

  /** Details body content (shown in the right sidebar Details tab) (checklist, artifacts, inventory). */
  drawerContent?: ReactNode;
  /** ARIA panel identifier for the collapsible drawer. */
  detailsPanelId?: string;

  /** Container class overrides. */
  className?: string;
}

export function UniversalStudioHeader({
  activeUrl,
  publicUrl,
  urlDisplayLabel,
  titleUrlOptimizing = false,
  siteUrl,
  titleActions,
  band1Start,
  band1Left,
  hideDetailsPortal = false,
  filters,
  actions,
  busy = false,
  drawerContent,
  detailsPanelId = "universal-studio-details-panel",
  className,
}: UniversalStudioHeaderProps) {
  const externalHref = useMemo(() => {
    const raw = publicUrl?.trim() || activeUrl?.trim() || siteUrl?.trim() || "";
    if (!raw) return null;
    return /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  }, [publicUrl, activeUrl, siteUrl]);

  const displayPath = useMemo(() => {
    const toPath = (raw: string): string => {
      const value = raw.trim();
      if (!value) return "/";
      if (/^https?:\/\//i.test(value)) {
        try {
          return new URL(value).pathname || "/";
        } catch {
          return "/";
        }
      }
      return value.startsWith("/") ? value : `/${value}`;
    };
    if (urlDisplayLabel?.trim()) {
      if (!/^https?:\/\//i.test(urlDisplayLabel.trim())) return urlDisplayLabel.trim();
      return toPath(urlDisplayLabel);
    }
    if (publicUrl?.trim()) return toPath(publicUrl);
    if (activeUrl?.trim()) return toPath(activeUrl);
    return null;
  }, [urlDisplayLabel, publicUrl, activeUrl]);

  return (
    <header
      className={cn(
        "relative z-30 flex w-full shrink-0 flex-col border-0 bg-ui-field font-sans text-white transition-colors",
        busy && "animate-meta-opt-breathe",
        className,
      )}
      aria-label="Document bar"
    >
      {/* BAND 1: WP Document Bar — path + Pulse Sync / Auto SEO / Publish. */}
      <div className="flex h-11 w-full min-w-0 shrink-0 items-center gap-2 overflow-hidden bg-ui-field px-3">
        {band1Left != null ? (
          <div className="flex min-w-0 flex-1 items-center gap-2">
            {band1Start ?? null}
            {band1Left}
          </div>
        ) : (
          <div className="grid min-w-0 flex-1 grid-cols-2 items-center gap-2">
            <div className="flex h-8 min-w-0 w-full items-stretch overflow-hidden [&_*]:min-w-0 [&>*]:h-full [&>*]:w-full [&>*]:max-w-full">
              {band1Start ?? null}
            </div>
            {titleUrlOptimizing ? (
              <div
                className="inline-flex h-8 min-w-0 w-full flex-col justify-center gap-1 rounded-none border-0 bg-black px-2.5 animate-meta-opt-breathe"
                role="status"
                aria-live="polite"
                aria-label="Optimizing title and URL"
              >
                <div className="h-2 w-4/5 max-w-full rounded-none bg-ui-field-hover" />
                <div className="h-1.5 w-3/5 max-w-full rounded-none bg-ui-field-hover/80" />
              </div>
            ) : externalHref ? (
              <a
                href={externalHref}
                target="_blank"
                rel="noopener noreferrer"
                className="group inline-flex h-8 min-w-0 w-full items-center justify-between rounded-none border-0 bg-black px-2.5 text-xs text-foreground transition-colors hover:bg-zinc-950 hover:text-white"
                title={`Open live URL in new tab: ${externalHref}`}
              >
                <span className="mr-2 min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap text-left font-mono text-base text-foreground group-hover:text-white">
                  {displayPath || "/"}
                </span>
                <ExternalLink
                  className="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-colors group-hover:text-primary"
                  aria-hidden
                />
              </a>
            ) : (
              <div
                className="inline-flex h-8 min-w-0 w-full items-center justify-between rounded-none border-0 bg-black/60 px-2.5 text-xs text-muted-foreground"
                title="No active page or site URL"
              >
                <span className="truncate font-mono text-base">No active URL</span>
                <ExternalLink className="h-3.5 w-3.5 shrink-0 opacity-40" aria-hidden />
              </div>
            )}
          </div>
        )}

        {titleActions ? (
          <div className="flex h-8 shrink-0 items-center gap-1">
            {titleActions}
          </div>
        ) : null}
      </div>

      {/* BAND 2: filters / secondary actions only when the studio provides them. */}
      {filters || actions ? (
        <div className="flex h-11 min-h-11 w-full min-w-0 shrink-0 items-center justify-between gap-2 overflow-hidden bg-ui-field px-3">
          <div
            id="universal-studio-band-2-filters"
            className="flex h-8 min-w-0 flex-1 items-center justify-start gap-1 overflow-hidden"
          >
            {filters ? filters : null}
          </div>
          {actions ? (
            <div className="flex shrink-0 items-center gap-1.5">{actions}</div>
          ) : null}
        </div>
      ) : null}

      {hideDetailsPortal ? null : (
        <DetailsDockPortal id={detailsPanelId}>{drawerContent}</DetailsDockPortal>
      )}
    </header>
  );
}
