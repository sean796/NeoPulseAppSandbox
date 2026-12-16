import { useCallback, useState, type MouseEvent } from "react";
import { Check, Link2, X } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/ui";
import type {
  WhiteLabelAccountCard,
  WhiteLabelAccountsOverview,
} from "@/lib/white-label-report/white-label-report-types";
import { formatCanadianNumber } from "@/lib/gsc-reporting/gsc-number-format";
import {
  WL_KPI_CARD,
  WL_KPI_CARD_STYLE,
  WL_KPI_GAP,
  WL_KPI_LABEL,
  WL_KPI_PAD,
  WL_KPI_VALUE,
  WL_PANEL,
  WL_PANEL_PAD,
  WL_UNAVAILABLE,
} from "@/components/white-label-report/white-label-report-theme";
import {
  WhiteLabelSectionHeading,
  WhiteLabelTableToolbar,
} from "@/components/white-label-report/WhiteLabelPaginatedTableBar";
import { useWhiteLabelPaginatedList } from "@/components/white-label-report/white-label-paginated-list";
import { resolveClientReportLogoUrl, type ClientLogoPrefer } from "@/lib/integrations/client-site-logo";
import { cn } from "@/lib/utils";
import {
  buildWhiteLabelClientPath,
  buildWhiteLabelClientShareUrl,
  isWhiteLabelOk,
  issueWhiteLabelShareLink,
  preloadWhiteLabelClientReport,
  WHITE_LABEL_TOKEN_PARAM,
} from "@/lib/white-label-report/white-label-report-api";

function formatPct(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "-";
  return `${formatCanadianNumber(value, 1)}%`;
}

function KpiCard({ label, value }: { label: string; value: string }) {
  return (
    <div
      className={cn(WL_KPI_CARD, "flex min-h-[92px] flex-col justify-between", WL_KPI_PAD)}
      style={WL_KPI_CARD_STYLE}
    >
      <p className={WL_KPI_LABEL}>{label}</p>
      <p className={WL_KPI_VALUE}>{value}</p>
    </div>
  );
}

function buildClientShareUrlForCard(
  card: WhiteLabelAccountCard,
  startDate: string,
  endDate: string,
): string | null {
  const token = card.clientToken?.trim() || "";
  if (!token) return null;
  return buildWhiteLabelClientShareUrl({
    siteDisplayName: card.site.name,
    token,
    startDate,
    endDate,
  });
}

function AccountCardCopyLinkButton({
  card,
  startDate,
  endDate,
}: {
  card: WhiteLabelAccountCard;
  startDate: string;
  endDate: string;
}) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleCopy = useCallback(
    async (event: MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (busy) return;
      setBusy(true);
      setFailed(false);
      setCopied(false);
      try {
        let url = buildClientShareUrlForCard(card, startDate, endDate);
        if (!url) {
          const result = await issueWhiteLabelShareLink({
            siteId: card.site.id,
            startDate,
            endDate,
          });
          if (!isWhiteLabelOk(result) || !result.shareUrl?.trim()) {
            setFailed(true);
            return;
          }
          url = result.shareUrl;
        }
        await navigator.clipboard.writeText(url);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2000);
      } catch {
        setFailed(true);
      } finally {
        setBusy(false);
      }
    },
    [busy, card, endDate, startDate],
  );

  return (
    <Button
      type="button"
      variant={failed ? "danger" : "tool"}
      size="icon"
      icon={failed ? X : copied ? Check : Link2}
      disabled={busy}
      aria-busy={busy}
      aria-label={
        failed
          ? "Could not copy client report link"
          : copied
            ? "Client report link copied"
            : "Copy client report link"
      }
      title="Copy client report link (no dashboard back link)"
      onClick={(e) => void handleCopy(e)}
    />
  );
}

export function WhiteLabelAccountsGrid({
  overview,
  agencyToken,
  startDate,
  endDate,
  onSelectAccount,
  clientLogoPrefer,
}: {
  overview: WhiteLabelAccountsOverview;
  agencyToken?: string;
  startDate: string;
  endDate: string;
  /** When set (embedded hub), select in-place instead of navigating to a share URL. */
  onSelectAccount?: (card: WhiteLabelAccountCard) => void;
  /** Unset keeps today's wordmark. */
  clientLogoPrefer?: ClientLogoPrefer;
}) {
  const matchAccount = useCallback(
    (card: WhiteLabelAccountCard, q: string) =>
      card.site.name.toLowerCase().includes(q) ||
      card.site.siteUrl.toLowerCase().includes(q),
    [],
  );
  const accountsPager = useWhiteLabelPaginatedList(overview.accounts, matchAccount, 25);

  return (
    <section className="space-y-5">
      <div className={cn("grid sm:grid-cols-2 lg:grid-cols-3", WL_KPI_GAP)}>
        <KpiCard
          label="Accounts"
          value={formatCanadianNumber(overview.summary.accountCount, 0)}
        />
        <KpiCard
          label="Avg AI Visibility"
          value={formatPct(overview.summary.avgVisibilityPct)}
        />
        <KpiCard
          label="Total Organic + GBP Leads"
          value={formatCanadianNumber(overview.summary.totalOrganicLeads, 0)}
        />
      </div>

      <div className="space-y-2.5">
        <WhiteLabelSectionHeading title="Accounts" />
        <div className={cn(WL_PANEL, "space-y-3", WL_PANEL_PAD)}>
          <WhiteLabelTableToolbar
            query={accountsPager.query}
            onQueryChange={accountsPager.setQuery}
            searchPlaceholder="Filter accounts..."
            pageSize={accountsPager.pageSize}
            onPageSizeChange={accountsPager.setPageSize}
            page={accountsPager.page}
            totalPages={accountsPager.totalPages}
            startIdx={accountsPager.startIdx}
            endIdx={accountsPager.endIdx}
            totalFiltered={accountsPager.totalFiltered}
            onPageChange={accountsPager.setPage}
          />

          {accountsPager.pageRows.length === 0 ? (
            <div className={WL_UNAVAILABLE}>No accounts match this filter.</div>
          ) : (
            <div className={cn("grid md:grid-cols-2 xl:grid-cols-3", WL_KPI_GAP)}>
              {accountsPager.pageRows.map((card) => {
                const cardToken = card.clientToken || agencyToken || "";
                const href = cardToken
                  ? `${buildWhiteLabelClientPath(card.site.slug)}?${new URLSearchParams({
                      [WHITE_LABEL_TOKEN_PARAM]: cardToken,
                      startDate,
                      endDate,
                    }).toString()}`
                  : buildWhiteLabelClientPath(card.site.slug);
                const preload = () => {
                  preloadWhiteLabelClientReport({
                    token: cardToken || undefined,
                    siteId: card.site.id,
                    clientSlug: card.site.slug,
                    startDate,
                    endDate,
                  });
                };
                const logoSrc = resolveClientReportLogoUrl({
                  clientLogoUrl: card.site.clientLogoUrl,
                  clientIconUrl: card.site.clientIconUrl,
                  clientLogoSource: card.site.clientLogoSource,
                  prefer: clientLogoPrefer,
                });
                const body = (
                  <>
                    <div className="mb-2.5 flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-base font-bold text-[var(--wl-ink)]">
                          {card.site.name}
                        </p>
                        <p className="truncate text-base text-[var(--wl-muted)]">
                          {card.site.siteUrl}
                        </p>
                      </div>
                      {logoSrc ? (
                        <img
                          src={logoSrc}
                          alt=""
                          width={32}
                          height={32}
                          className="h-8 w-8 shrink-0 object-contain"
                        />
                      ) : null}
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-base">
                      <div>
                        <p className="text-[var(--wl-muted)]">Visibility</p>
                        <p className="font-semibold tabular-nums text-[var(--wl-ink)]">
                          {formatPct(card.visibilityPct)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[var(--wl-muted)]">Sentiment</p>
                        <p className="font-semibold tabular-nums text-[var(--wl-ink)]">
                          {card.sentimentScore != null
                            ? formatCanadianNumber(card.sentimentScore, 0)
                            : "-"}
                        </p>
                      </div>
                      <div>
                        <p className="text-[var(--wl-muted)]">Organic leads</p>
                        <p className="font-semibold tabular-nums text-[var(--wl-ink)]">
                          {formatCanadianNumber(card.organicLeads, 0)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[var(--wl-muted)]">GBP leads</p>
                        <p className="font-semibold tabular-nums text-[var(--wl-ink)]">
                          {formatCanadianNumber(card.gbpLeads, 0)}
                        </p>
                      </div>
                    </div>
                  </>
                );
                if (onSelectAccount) {
                  return (
                    <button
                      key={card.site.id}
                      type="button"
                      onMouseEnter={preload}
                      onFocus={preload}
                      onClick={() => onSelectAccount(card)}
                      className={cn(
                        WL_KPI_CARD,
                        "block w-full text-left transition-colors hover:bg-white/5",
                        WL_KPI_PAD,
                      )}
                      style={WL_KPI_CARD_STYLE}
                    >
                      {body}
                    </button>
                  );
                }
                return (
                  <div
                    key={card.site.id}
                    className={cn(WL_KPI_CARD, "relative")}
                    style={WL_KPI_CARD_STYLE}
                  >
                    <Link
                      to={href}
                      onMouseEnter={preload}
                      onFocus={preload}
                      className={cn("block pr-12 transition-colors hover:bg-white/5", WL_KPI_PAD)}
                    >
                      {body}
                    </Link>
                    <div
                      className={cn(
                        "absolute top-3.5",
                        logoSrc ? "right-12" : "right-3.5",
                      )}
                    >
                      <AccountCardCopyLinkButton
                        card={card}
                        startDate={startDate}
                        endDate={endDate}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}