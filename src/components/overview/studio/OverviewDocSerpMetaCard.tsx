import React from "react";
import { Calendar, Copy, KeyRound, Search, Sparkles, Wand2 } from "lucide-react";
import type { OverviewRow } from "@/components/overview/overview-meta-row-types";
import { patchRowForNewFocusKeyword } from "@/components/overview/overview-meta-row-patches";
import {
  CONTENT_OPTIMIZER_ACTIVE_ROW_HIGHLIGHT_CLASS,
} from "@/components/overview/overview-tab/overview-tab-content-constants";
import {
  PROPERTY_CANDY_ICON_MEETING,
  PROPERTY_CANDY_ICON_REPORT,
  PROPERTY_CANDY_ICON_SETTINGS,
  PROPERTY_CANDY_ICON_SHARE,
  PROPERTY_CANDY_ICON_SKILLS,
  PROPERTY_CANDY_PILL_SETTINGS,
  PROPERTY_CANDY_PILL_SHARE,
  PROPERTY_CANDY_PILL_SKILLS,
} from "@/components/integrations/wordpress/property-candy-icon-btn";
import { notify } from "@/lib/app-notifications";
import { NOTIFY_URL_COPIED_TO_CLIPBOARD } from "@/lib/notify-messages";
import { overviewRowUrlPathLabel } from "@/lib/overview/overview-tab-display";
import { cn } from "@/lib/utils";
import { Field } from "@/ui";

const SERP_INPUT =
  "w-full min-w-0 resize-none rounded-none border-0 bg-transparent p-0 text-base leading-normal shadow-none outline-none ring-0 placeholder:text-muted-foreground focus:outline-none focus-visible:outline-none";

export interface OverviewDocSerpMetaCardProps {
  row: OverviewRow;
  rowIndex: number;
  busy: boolean;
  onUpdateRow: (index: number, patch: Partial<OverviewRow>) => void;
  onAiKeyword: (index: number) => void | Promise<unknown>;
  onAiUrl: (index: number) => void | Promise<unknown>;
  onAiTitle: (index: number) => void | Promise<unknown>;
  onAiMeta: (index: number) => void | Promise<unknown>;
  onAiAllMeta: (index: number) => void | Promise<unknown>;
  onResearchRow: (index: number) => void | Promise<unknown>;
  onSetDateToday: (index: number) => void;
  onCommitDateModifier: (index: number) => void;
}

export function OverviewDocSerpMetaCard({
  row,
  rowIndex,
  busy,
  onUpdateRow,
  onAiKeyword,
  onAiUrl,
  onAiTitle,
  onAiMeta,
  onAiAllMeta,
  onResearchRow,
  onSetDateToday,
  onCommitDateModifier,
}: OverviewDocSerpMetaCardProps) {
  const titleVal = row.aiTitle?.trim() ? row.aiTitle : row.title || "";
  const metaVal = row.aiMeta?.trim() ? row.aiMeta : row.metaDescription || "";
  const slugPath = row.aiSuggestedPath?.trim() || overviewRowUrlPathLabel(row.url);
  const serpUrl = React.useMemo(() => {
    const path = slugPath.trim() || "/";
    try {
      const origin = new URL(row.url).origin;
      if (path.startsWith("http://") || path.startsWith("https://")) return path;
      return `${origin}${path.startsWith("/") ? path : `/${path}`}`;
    } catch {
      return path || row.url || "";
    }
  }, [row.url, slugPath]);
  const researchLabel = row.seoResearch?.trim() ? "Brief Ready" : "Research";
  const bodyHtml =
    row.postContentOptimized?.trim() ||
    row.postContent?.trim() ||
    "";
  const wordCount = React.useMemo(() => {
    if (!bodyHtml.trim()) return 0;
    if (typeof DOMParser === "undefined") return 0;
    const text = new DOMParser().parseFromString(bodyHtml, "text/html").body.textContent?.trim() ?? "";
    if (!text) return 0;
    return text.split(/\s+/).filter(Boolean).length;
  }, [bodyHtml]);

  const patchSlugFromSerpUrl = (next: string) => {
    const raw = next.trim();
    if (!raw) {
      onUpdateRow(rowIndex, { aiSuggestedPath: "" });
      return;
    }
    try {
      const parsed = new URL(raw);
      onUpdateRow(rowIndex, { aiSuggestedPath: parsed.pathname || "/" });
      return;
    } catch {
      onUpdateRow(rowIndex, {
        aiSuggestedPath: raw.startsWith("/") ? raw : `/${raw}`,
      });
    }
  };

  const copyUrl = () => {
    const href = serpUrl || row.url;
    if (!href) return;
    void navigator.clipboard.writeText(href);
    notify.success(NOTIFY_URL_COPIED_TO_CLIPBOARD);
  };

  return (
    <section
      aria-label="Document Title and Metadata"
      className="flex w-full flex-col gap-3 text-base text-white"
    >
      <div className="grid h-8 shrink-0 grid-cols-[auto_1fr_1fr] items-center gap-2">
        <div
          className="flex h-8 items-center gap-1.5 bg-ui-field px-3"
          aria-label="Word count"
        >
          <span className="text-muted-foreground">Words</span>
          <span className="tabular-nums text-white">{wordCount}</span>
        </div>
        <button
          type="button"
          className={cn(PROPERTY_CANDY_PILL_SHARE, "w-full min-w-0", busy && "opacity-50")}
          disabled={busy}
          onClick={() => void onResearchRow(rowIndex)}
          title="Run DataForSEO + GSC Research Brief"
          aria-label={researchLabel}
        >
          <Search className="h-4 w-4 shrink-0" aria-hidden />
          <span className="truncate">{researchLabel}</span>
        </button>
        <button
          type="button"
          className={cn(PROPERTY_CANDY_PILL_SKILLS, "w-full min-w-0", busy && "opacity-50")}
          disabled={busy}
          onClick={() => void onAiAllMeta(rowIndex)}
          title="Optimize both Title and Meta Description"
          aria-label="All Meta"
        >
          <Sparkles className="h-4 w-4 shrink-0" aria-hidden />
          <span className="truncate">All Meta</span>
        </button>
      </div>

      <div className="flex flex-col gap-3 bg-ui-field px-4 py-4">
        <div
          className={cn(
            "flex items-center gap-2",
            row.status === "ai-url" && CONTENT_OPTIMIZER_ACTIVE_ROW_HIGHLIGHT_CLASS,
          )}
        >
          <input
            value={serpUrl}
            onChange={(e) => patchSlugFromSerpUrl(e.target.value)}
            placeholder="https://example.com/path/"
            aria-label="URL path slug"
            className={cn(SERP_INPUT, "truncate text-primary")}
          />
          <button
            type="button"
            className={cn(PROPERTY_CANDY_ICON_SKILLS, busy && "opacity-50")}
            disabled={busy}
            onClick={() => void onAiUrl(rowIndex)}
            title="Optimize URL Slug"
            aria-label="Optimize URL Slug"
          >
            <Wand2 className="h-4 w-4" aria-hidden />
          </button>
          <button
            type="button"
            className={PROPERTY_CANDY_ICON_SHARE}
            onClick={copyUrl}
            title="Copy full URL"
            aria-label="Copy full URL"
          >
            <Copy className="h-4 w-4" aria-hidden />
          </button>
        </div>

        <div
          className={cn(
            "flex items-center gap-2",
            row.status === "ai-title" && CONTENT_OPTIMIZER_ACTIVE_ROW_HIGHLIGHT_CLASS,
          )}
        >
          <input
            value={titleVal}
            onChange={(e) =>
              onUpdateRow(rowIndex, { title: e.target.value, aiTitle: e.target.value })
            }
            placeholder="SEO Title (50-60 chars)"
            aria-label="SEO Title"
            className={cn(SERP_INPUT, "font-semibold text-white")}
          />
          <span className="min-w-[3.5rem] shrink-0 text-right tabular-nums text-muted-foreground">
            {titleVal.length}/60
          </span>
          <button
            type="button"
            className={cn(PROPERTY_CANDY_ICON_SETTINGS, busy && "opacity-50")}
            disabled={busy}
            onClick={() => void onAiTitle(rowIndex)}
            title="Rewrite Title via Pulse Engine"
            aria-label="Rewrite Title via Pulse Engine"
          >
            <Wand2 className="h-4 w-4" aria-hidden />
          </button>
        </div>

        <div
          className={cn(
            "flex flex-col gap-2",
            row.status === "ai-meta" && CONTENT_OPTIMIZER_ACTIVE_ROW_HIGHLIGHT_CLASS,
          )}
        >
          <textarea
            value={metaVal}
            onChange={(e) =>
              onUpdateRow(rowIndex, {
                metaDescription: e.target.value,
                aiMeta: e.target.value,
              })
            }
            rows={3}
            placeholder="Meta description will appear here."
            aria-label="SERP Meta Description"
            className={cn(SERP_INPUT, "min-h-[4.5rem] text-zinc-400")}
          />
          <div className="flex h-8 shrink-0 items-center justify-between gap-2">
            <span className="min-w-[4.5rem] tabular-nums text-muted-foreground">
              {metaVal.length}/150
            </span>
            <button
              type="button"
              className={cn(PROPERTY_CANDY_PILL_SETTINGS, busy && "opacity-50")}
              disabled={busy}
              onClick={() => void onAiMeta(rowIndex)}
              title="Rewrite Meta Description via Pulse Engine"
              aria-label="Write Meta"
            >
              <Wand2 className="h-4 w-4 shrink-0" aria-hidden />
              Write Meta
            </button>
          </div>
        </div>
      </div>

      <div className="flex h-8 items-center gap-2">
        <div
          className={cn(
            "flex min-w-0 flex-1 items-center gap-2",
            row.status === "ai-focus-kw" && CONTENT_OPTIMIZER_ACTIVE_ROW_HIGHLIGHT_CLASS,
          )}
        >
          <Field
            value={row.focusKeyword ?? ""}
            onChange={(e) =>
              onUpdateRow(rowIndex, patchRowForNewFocusKeyword(row, e.target.value))
            }
            placeholder="Focus keyword"
            aria-label="Focus keyword"
          />
          <button
            type="button"
            className={cn(PROPERTY_CANDY_ICON_MEETING, busy && "opacity-50")}
            disabled={busy}
            onClick={() => void onAiKeyword(rowIndex)}
            title="Derive Focus Keyword"
            aria-label="Derive Focus Keyword"
          >
            <KeyRound className="h-4 w-4" aria-hidden />
          </button>
        </div>
        <div className="flex w-[11rem] shrink-0 items-center gap-2">
          <Field
            value={row.dateModifier ?? ""}
            onChange={(e) => onUpdateRow(rowIndex, { dateModifier: e.target.value })}
            onBlur={() => onCommitDateModifier(rowIndex)}
            placeholder="YYYY-MM-DD"
            aria-label="Date modifier"
            className="w-full min-w-0 flex-1 px-2 font-mono tabular-nums"
          />
          <button
            type="button"
            className={cn(PROPERTY_CANDY_ICON_REPORT, busy && "opacity-50")}
            disabled={busy}
            onClick={() => onSetDateToday(rowIndex)}
            title="Set date to today"
            aria-label="Set date to today"
          >
            <Calendar className="h-4 w-4" aria-hidden />
          </button>
        </div>
      </div>
    </section>
  );
}
