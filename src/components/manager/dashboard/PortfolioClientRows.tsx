import { ChevronRight } from "lucide-react";
import { Link } from "react-router-dom";
import type { WordPressSite } from "@/components/integrations/types";
import { editorialQuotasForSite } from "@/lib/editorial-content-package";
import { quarterPairTotalForStrip } from "@/components/integrations/wordpress/wordpress-site-list-metrics";
import { siteNeedsAttention, siteRowReason, STATUS_CSS_VAR } from "@/lib/design-surface/design-surface-live-copy";
import { propertyDashboardPath } from "@/lib/properties/property-dashboard-slug";
import type { QuarterEditorialTileStats } from "@/lib/wordpress-api/types";
import type { TaskSummaryClientCard, TaskSummaryHighlightTone } from "@/lib/task-summary-email/task-summary-email-types";
import { Button } from "@/ui";

export type PortfolioClientRowGroup = {
  site: WordPressSite;
  name: string;
  tone: TaskSummaryHighlightTone | null;
};

function countOf(done: number | null, quota: number | null): string {
  const n = typeof done === "number" && Number.isFinite(done) ? done : 0;
  if (!quota) return String(n);
  return `${n} of ${quota}`;
}

function DotCount({ label, text, dot }: { label: string; text: string; dot: string }) {
  return (
    <span className="inline-flex h-8 w-[5.5rem] shrink-0 items-center gap-1.5 text-base tabular-nums" aria-label={label}>
      <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: dot }} aria-hidden />
      <span className="truncate">{text}</span>
    </span>
  );
}

/** One row per site. Shown only when sites.overview_clients listStyle is rows. */
export function PortfolioClientRows({
  groups,
  cardsBySiteId,
  statsBySite,
  scope,
  contentReady,
  onScope,
  onAddSite,
  surfaceBg,
  ink,
  muted,
}: {
  groups: PortfolioClientRowGroup[];
  cardsBySiteId: Map<string, TaskSummaryClientCard>;
  statsBySite?: Record<string, QuarterEditorialTileStats>;
  scope: "attention" | "all";
  contentReady: boolean;
  onScope: (next: "attention" | "all") => void;
  onAddSite?: () => void;
  surfaceBg?: string;
  ink: string;
  muted: string;
}) {
  const attentionCount = groups.filter((group) => siteNeedsAttention(group.tone)).length;
  const visible = scope === "all" ? groups : groups.filter((group) => siteNeedsAttention(group.tone));
  return (
    <div
      className="flex min-h-[210px] flex-col"
      style={surfaceBg ? { backgroundColor: surfaceBg, color: ink } : { color: ink }}
    >
      <div className="flex h-11 w-full items-center gap-3">
        <h3 className="shrink-0 text-base font-semibold">Sites</h3>
        <div className="flex h-8 items-center gap-1" role="group" aria-label="Filter sites">
          <button
            type="button"
            aria-pressed={scope === "attention"}
            className="inline-flex h-8 items-center rounded-full px-3 text-base font-medium tabular-nums"
            style={{
              backgroundColor: scope === "attention" ? "var(--app-panel-bg, #141416)" : "transparent",
              color: scope === "attention" ? ink : muted,
            }}
            onClick={() => onScope("attention")}
          >
            Needs attention <span className="inline-block min-w-[1.5rem] text-right tabular-nums">{attentionCount}</span>
          </button>
          <button
            type="button"
            aria-pressed={scope === "all"}
            className="inline-flex h-8 items-center rounded-full px-3 text-base font-medium tabular-nums"
            style={{
              backgroundColor: scope === "all" ? "var(--app-panel-bg, #141416)" : "transparent",
              color: scope === "all" ? ink : muted,
            }}
            onClick={() => onScope("all")}
          >
            All <span className="inline-block min-w-[1.5rem] text-right tabular-nums">{groups.length}</span>
          </button>
        </div>
        <div className="ml-auto h-8 shrink-0">
          <Button type="button" variant="tool" className="h-8" disabled={!onAddSite} onClick={onAddSite}>
            + Add site
          </Button>
        </div>
      </div>
      {!contentReady ? (
        <div className="min-h-[210px]" aria-hidden />
      ) : visible.length === 0 ? (
        <p className="px-1 py-2 text-base" style={{ color: muted }}>
          No clients.
        </p>
      ) : (
        <ul className="flex w-full flex-col">
          {visible.map((group) => {
            const card = cardsBySiteId.get(group.site.id);
            const stats = statsBySite?.[group.site.id];
            const quotas = editorialQuotasForSite(group.site);
            const posts = stats
              ? quarterPairTotalForStrip(stats.postsLive, stats.postsScheduled, stats.loading)
              : null;
            const entities =
              stats && stats.entityConfigured && stats.entityCountsAvailable
                ? quarterPairTotalForStrip(stats.entityLive, stats.entityScheduled, stats.loading)
                : null;
            const tone = group.tone;
            const dot = tone ? STATUS_CSS_VAR[tone] : "var(--app-status-neutral)";
            return (
              <li key={group.site.id} className="h-[68px] min-h-[68px] max-h-[68px]">
                <Link
                  to={propertyDashboardPath(group.site)}
                  className="flex h-[68px] w-full items-center gap-3"
                  style={{ color: ink }}
                >
                  <span className="flex min-w-0 flex-1 flex-col justify-center">
                    <span className="truncate text-base font-semibold">{group.name}</span>
                    <span className="flex min-w-0 items-center gap-2 truncate text-base" style={{ color: muted }}>
                      <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: dot }} aria-hidden />
                      <span className="truncate">{siteRowReason(tone, card?.metrics.sessionsMonthlyPct)}</span>
                    </span>
                  </span>
                  <DotCount
                    label="Entities"
                    text={countOf(entities, quotas?.sapsPerMonth ?? null)}
                    dot="var(--app-data-accent)"
                  />
                  <DotCount
                    label="Posts"
                    text={countOf(posts, quotas?.blogsPerMonth ?? null)}
                    dot="var(--app-accent)"
                  />
                  <ChevronRight className="h-5 w-5 shrink-0" style={{ color: muted }} aria-hidden />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
