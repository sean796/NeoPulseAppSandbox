import { useCallback, useMemo } from "react";
import type {
  WhiteLabelPpcMetrics,
  WhiteLabelPpcPayload,
  WhiteLabelPeriod,
} from "@/lib/white-label-report/white-label-report-types";
import {
  adsCpa,
  adsPctDelta,
  microsToSpend,
} from "@/lib/ads-reporting/ads-reporting-metrics";
import { formatCanadianNumber } from "@/lib/gsc-reporting/gsc-number-format";
import {
  WL_KPI_CARD,
  WL_KPI_GAP,
  WL_KPI_LABEL,
  WL_KPI_PAD,
  WL_KPI_VALUE,
  WL_PANEL,
  WL_PANEL_PAD,
  wlKpiCardAccentStyle,
  WL_TABLE,
  WL_TABLE_HEAD_ROW,
  WL_TABLE_ROW,
  WL_TD,
  WL_TH,
  WL_UNAVAILABLE,
} from "@/components/white-label-report/white-label-report-theme";
import {
  WhiteLabelSectionHeading,
  WhiteLabelTableToolbar,
} from "@/components/white-label-report/WhiteLabelPaginatedTableBar";
import {
  padWhiteLabelPageSlots,
  useWhiteLabelPaginatedList,
} from "@/components/white-label-report/white-label-paginated-list";
import { cn } from "@/lib/utils";

const CAMPAIGN_SLOTS = 10;
const PPC_GREEN = "var(--wl-ppc-accent-green, #84BD00)";
const PPC_OLIVE = "var(--wl-ppc-accent-olive, #3F6B00)";
const PPC_SKY = "var(--wl-ppc-accent-sky, #38bdf8)";
const PPC_AMBER = "var(--wl-ppc-accent-amber, #fbbf24)";

function formatMoney(amount: number, currencyCode: string): string {
  const code = currencyCode.trim() || "USD";
  try {
    return new Intl.NumberFormat("en-CA", {
      style: "currency",
      currency: code,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return formatCanadianNumber(amount, 2);
  }
}

function formatPctRatio(ctr: number): string {
  const pct = ctr <= 1 && ctr >= 0 ? ctr * 100 : ctr;
  return `${formatCanadianNumber(pct, 1)}%`;
}

function formatDelta(primary: number, compare: number): string | null {
  const d = adsPctDelta(primary, compare);
  if (d == null || !Number.isFinite(d)) return null;
  const sign = d > 0 ? "+" : "";
  return `${sign}${formatCanadianNumber(d, 1)}% vs prior`;
}

function KpiCard({
  label,
  value,
  delta,
  accent,
}: {
  label: string;
  value: string;
  delta: string | null;
  accent: string;
}) {
  return (
    <div
      className={cn(WL_KPI_CARD, "flex min-h-[112px] flex-col justify-between text-left", WL_KPI_PAD)}
      style={wlKpiCardAccentStyle(accent)}
    >
      <span className={cn(WL_KPI_LABEL, "flex min-h-5 items-center gap-2")}>
        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: accent }} aria-hidden />
        <span>{label}</span>
      </span>
      <div>
        <p className={WL_KPI_VALUE}>{value}</p>
        {delta ? (
          <p className="mt-1 truncate text-base tabular-nums text-[var(--wl-muted)]" title={delta}>
            {delta}
          </p>
        ) : (
          <p className="mt-1 h-6" aria-hidden />
        )}
      </div>
    </div>
  );
}

function metricPair(
  account: WhiteLabelPpcMetrics | undefined,
  compare: WhiteLabelPpcMetrics | undefined,
  pick: (m: WhiteLabelPpcMetrics) => number,
): { current: number; prior: number } {
  return { current: pick(account ?? emptyMetrics()), prior: pick(compare ?? emptyMetrics()) };
}

function emptyMetrics(): WhiteLabelPpcMetrics {
  return {
    impressions: 0,
    clicks: 0,
    costMicros: 0,
    ctr: 0,
    averageCpc: 0,
    conversions: 0,
    conversionsValue: 0,
  };
}

export function WhiteLabelPpcSection({
  ppc,
  period,
  comparePeriod,
}: {
  ppc?: WhiteLabelPpcPayload | null;
  period: WhiteLabelPeriod;
  comparePeriod?: WhiteLabelPeriod;
}) {
  const currency = ppc?.currencyCode?.trim() || "USD";
  const account = ppc?.account;
  const compareAccount = ppc?.compareAccount;
  const skipped = Boolean(ppc?.skipped);
  const unavailable = Boolean(ppc?.error) || (!skipped && !ppc?.success);

  const spendPair = useMemo(
    () => metricPair(account, compareAccount, (m) => microsToSpend(m.costMicros)),
    [account, compareAccount],
  );
  const clicksPair = useMemo(
    () => metricPair(account, compareAccount, (m) => m.clicks),
    [account, compareAccount],
  );
  const impressionsPair = useMemo(
    () => metricPair(account, compareAccount, (m) => m.impressions),
    [account, compareAccount],
  );
  const conversionsPair = useMemo(
    () => metricPair(account, compareAccount, (m) => m.conversions),
    [account, compareAccount],
  );
  const ctrPair = useMemo(
    () => metricPair(account, compareAccount, (m) => m.ctr),
    [account, compareAccount],
  );

  const cpaCurrent = account ? adsCpa(account.costMicros, account.conversions) : null;
  const cpaPrior = compareAccount
    ? adsCpa(compareAccount.costMicros, compareAccount.conversions)
    : null;

  const campaigns = useMemo(() => {
    const rows = [...(ppc?.campaigns ?? [])].sort((a, b) => b.costMicros - a.costMicros);
    const totalSpend = rows.reduce((sum, r) => sum + r.costMicros, 0);
    return rows.map((row) => ({
      id: row.id,
      name: row.name || "Campaign",
      spend: microsToSpend(row.costMicros),
      spendMicros: row.costMicros,
      clicks: row.clicks,
      conversions: row.conversions,
      sharePct: totalSpend > 0 ? (row.costMicros / totalSpend) * 100 : 0,
    }));
  }, [ppc?.campaigns]);

  const matchCampaign = useCallback(
    (row: (typeof campaigns)[number], q: string) => row.name.toLowerCase().includes(q),
    [],
  );
  const campaignPager = useWhiteLabelPaginatedList(campaigns, matchCampaign, 10);

  const compareLabel = comparePeriod
    ? `${comparePeriod.startDate} – ${comparePeriod.endDate}`
    : "prior period";

  if (skipped) {
    return (
      <section className="space-y-3" aria-label="Google Ads PPC">
        <WhiteLabelSectionHeading title="Google Ads" />
        <div className={WL_UNAVAILABLE} role="status">
          No Google Ads customer ID on this property. Add one in Integrations to see PPC here.
        </div>
      </section>
    );
  }

  if (unavailable) {
    return (
      <section className="space-y-3" aria-label="Google Ads PPC">
        <WhiteLabelSectionHeading title="Google Ads" />
        <div className={WL_UNAVAILABLE} role="alert">
          {ppc?.error?.trim() || "Google Ads data is unavailable for this period."}
        </div>
      </section>
    );
  }

  return (
    <section className="space-y-6" aria-label="Google Ads PPC">
      <div className="space-y-1">
        <WhiteLabelSectionHeading title="Google Ads" />
        <p className="h-6 truncate text-base tabular-nums text-[var(--wl-muted)]">
          {period.startDate} – {period.endDate}
          {ppc?.customerId ? ` · Account ${ppc.customerId}` : null}
          {` · Compared to ${compareLabel}`}
        </p>
      </div>

      <div className={cn("grid sm:grid-cols-2 lg:grid-cols-3", WL_KPI_GAP)}>
        <KpiCard
          label="Ad Spend"
          value={formatMoney(spendPair.current, currency)}
          delta={formatDelta(spendPair.current, spendPair.prior)}
          accent={PPC_GREEN}
        />
        <KpiCard
          label="Clicks"
          value={formatCanadianNumber(clicksPair.current, 0)}
          delta={formatDelta(clicksPair.current, clicksPair.prior)}
          accent={PPC_SKY}
        />
        <KpiCard
          label="Conversions"
          value={formatCanadianNumber(conversionsPair.current, 1)}
          delta={formatDelta(conversionsPair.current, conversionsPair.prior)}
          accent={PPC_AMBER}
        />
        <KpiCard
          label="Impressions"
          value={formatCanadianNumber(impressionsPair.current, 0)}
          delta={formatDelta(impressionsPair.current, impressionsPair.prior)}
          accent={PPC_OLIVE}
        />
        <KpiCard
          label="CTR"
          value={formatPctRatio(ctrPair.current)}
          delta={formatDelta(ctrPair.current, ctrPair.prior)}
          accent={PPC_SKY}
        />
        <KpiCard
          label="CPA"
          value={cpaCurrent == null ? "—" : formatMoney(cpaCurrent, currency)}
          delta={
            cpaCurrent != null && cpaPrior != null
              ? formatDelta(cpaCurrent, cpaPrior)
              : null
          }
          accent={PPC_GREEN}
        />
      </div>

      <div className="space-y-2.5">
        <WhiteLabelSectionHeading title="Campaign Breakdown" />
        <div className={cn(WL_PANEL, "space-y-3", WL_PANEL_PAD)}>
          <WhiteLabelTableToolbar
            query={campaignPager.query}
            onQueryChange={campaignPager.setQuery}
            searchPlaceholder="Filter campaigns..."
            pageSize={campaignPager.pageSize}
            onPageSizeChange={campaignPager.setPageSize}
            page={campaignPager.page}
            totalPages={campaignPager.totalPages}
            startIdx={campaignPager.startIdx}
            endIdx={campaignPager.endIdx}
            totalFiltered={campaignPager.totalFiltered}
            onPageChange={campaignPager.setPage}
          />
          <div className="relative overflow-x-auto">
            <table className={WL_TABLE}>
              <thead>
                <tr className={WL_TABLE_HEAD_ROW}>
                  <th className={cn(WL_TH, "text-left")}>Campaign</th>
                  <th className={cn(WL_TH, "text-right")}>Spend share</th>
                  <th className={cn(WL_TH, "text-right")}>Spend</th>
                  <th className={cn(WL_TH, "text-right")}>Clicks</th>
                  <th className={cn(WL_TH, "text-right")}>Conv.</th>
                </tr>
              </thead>
              <tbody>
                {padWhiteLabelPageSlots(campaignPager.pageRows, CAMPAIGN_SLOTS).map((row, i) =>
                  row ? (
                    <tr key={row.id || row.name} className={WL_TABLE_ROW}>
                      <td className={cn(WL_TD, "max-w-[16rem] truncate text-left")} title={row.name}>
                        {row.name}
                      </td>
                      <td className={cn(WL_TD, "text-right tabular-nums")}>
                        {formatCanadianNumber(row.sharePct, 0)}%
                      </td>
                      <td className={cn(WL_TD, "text-right tabular-nums")}>
                        {formatMoney(row.spend, currency)}
                      </td>
                      <td className={cn(WL_TD, "text-right tabular-nums")}>
                        {formatCanadianNumber(row.clicks, 0)}
                      </td>
                      <td className={cn(WL_TD, "text-right tabular-nums")}>
                        {formatCanadianNumber(row.conversions, 1)}
                      </td>
                    </tr>
                  ) : (
                    <tr key={`pad-${i}`} className={WL_TABLE_ROW} aria-hidden>
                      <td className={WL_TD} colSpan={5}>
                        {" "}
                      </td>
                    </tr>
                  ),
                )}
              </tbody>
            </table>
            {campaignPager.totalFiltered === 0 ? (
              <p className="py-6 text-center text-base text-[var(--wl-muted)]">
                No campaigns with spend in this period.
              </p>
            ) : null}
          </div>
        </div>
      </div>

      {ppc?.budgetPacing && ppc.budgetPacing.budgetMicros > 0 ? (
        <div className={cn(WL_KPI_CARD, WL_KPI_PAD)} style={wlKpiCardAccentStyle("var(--wl-accent)")}>
          <p className={WL_KPI_LABEL}>Budget vs spend</p>
          <p className="mt-2 text-base tabular-nums text-[var(--wl-muted)]">
            {formatMoney(microsToSpend(ppc.budgetPacing.spendMicros), currency)} of{" "}
            {formatMoney(microsToSpend(ppc.budgetPacing.budgetMicros), currency)} (
            {formatCanadianNumber(
              (ppc.budgetPacing.spendMicros / ppc.budgetPacing.budgetMicros) * 100,
              0,
            )}
            %)
          </p>
        </div>
      ) : null}
    </section>
  );
}