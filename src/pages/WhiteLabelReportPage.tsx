import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import {
  WhiteLabelReportHeader,
  type WhiteLabelReportTab,
} from "@/components/white-label-report/WhiteLabelReportHeader";
import { WhiteLabelAiVisibilitySection } from "@/components/white-label-report/WhiteLabelAiVisibilitySection";
import { WhiteLabelCitationsAndPromptsSection } from "@/components/white-label-report/WhiteLabelCitationsAndPromptsSection";
import { WhiteLabelLeadsAndGscSection } from "@/components/white-label-report/WhiteLabelLeadsAndGscSection";
import { WhiteLabelSpendSection } from "@/components/white-label-report/WhiteLabelSpendSection";
import { WhiteLabelAccountsGrid } from "@/components/white-label-report/WhiteLabelAccountsGrid";
import { Ga4ReportingDateRangePopover } from "@/components/research/reporting/Ga4ReportingDateRangePopover";
import type { Ga4ReportingDateHarness } from "@/components/research/reporting/Ga4ReportingDateRangePopover-types";
import {
  DEFAULT_WHITE_LABEL_THEME,
  resolveWhiteLabelTheme,
  whiteLabelThemeCssVars,
  WL_UNAVAILABLE,
} from "@/components/white-label-report/white-label-report-theme";
import {
  buildWhiteLabelAccountsPath,
  getCachedWhiteLabelAccountsOverview,
  getCachedWhiteLabelClientReport,
  isWhiteLabelOk,
  loadWhiteLabelAccountsOverview,
  loadWhiteLabelClientReport,
  preloadWhiteLabelAccountsOverview,
  readWhiteLabelTokenFromSearch,
  WHITE_LABEL_TOKEN_PARAM,
} from "@/lib/white-label-report/white-label-report-api";
import type {
  WhiteLabelAccountsOverview,
  WhiteLabelClientReport,
} from "@/lib/white-label-report/white-label-report-types";
import { buildGa4ReportingRanges } from "@/lib/reporting/ga4-analytics-date-ranges";
import { cn } from "@/lib/utils";

function harnessFromPrimaryRange(startDate: string, endDate: string): Ga4ReportingDateHarness {
  return {
    primaryPreset: "custom",
    compareBaseline: "previous_period",
    compareEnabled: true,
    compareRangeDraft: buildGa4ReportingRanges({
      primaryPreset: "custom",
      primaryCustom: { startDate, endDate },
      compareEnabled: true,
      compareBaseline: "previous_period",
      compareCustom: { startDate: "", endDate: "" },
      reference: new Date(`${endDate}T12:00:00`),
    }),
  };
}

/** Incomplete current-day metrics are excluded; end date is always yesterday (UTC). */
function yesterdayUtc(): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

function defaultEndDate(): string {
  return yesterdayUtc();
}

function defaultStartDate(end: string): string {
  const d = new Date(`${end}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 6);
  return d.toISOString().slice(0, 10);
}

function clampEndDate(end: string): string {
  const max = yesterdayUtc();
  return end >= max ? max : end;
}

function SkeletonBlock({ className }: { className: string }) {
  return <div className={`animate-pulse bg-zinc-100 ${className}`} aria-hidden />;
}

export default function WhiteLabelReportPage({
  forceAccounts = false,
}: {
  forceAccounts?: boolean;
}) {
  const { clientSlug: routeSlug } = useParams<{ clientSlug?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const token = readWhiteLabelTokenFromSearch(searchParams.toString());
  const adsUrl = (searchParams.get("adsUrl") || "").trim() || null;
  const clientSlug = (routeSlug || "").trim().toLowerCase();
  const isAccounts = forceAccounts || !clientSlug;

  const urlTab = (searchParams.get("tab") || "").trim().toLowerCase();
  const activeTab: WhiteLabelReportTab =
    urlTab === "seo" ? "seo" : urlTab === "spend" ? "spend" : "ai";
  const fetchTab = activeTab === "spend" ? "spend" : activeTab === "seo" ? "seo" : "ai";

  const urlStart = (searchParams.get("startDate") || "").trim();
  const urlEnd = (searchParams.get("endDate") || "").trim();
  const initialEnd = clampEndDate(
    /^\d{4}-\d{2}-\d{2}$/.test(urlEnd) ? urlEnd : defaultEndDate(),
  );
  const rawStart = /^\d{4}-\d{2}-\d{2}$/.test(urlStart)
    ? urlStart
    : defaultStartDate(initialEnd);
  const initialStart = rawStart > initialEnd ? initialEnd : rawStart;
  const maxEndDate = yesterdayUtc();

  const [dateHarness, setDateHarness] = useState<Ga4ReportingDateHarness>(() =>
    harnessFromPrimaryRange(initialStart, initialEnd),
  );
  const appliedStart = dateHarness.compareRangeDraft.primary.startDate;
  const appliedEnd = dateHarness.compareRangeDraft.primary.endDate;

  const [clientReport, setClientReport] = useState<WhiteLabelClientReport | null>(() =>
    !isAccounts && token
      ? getCachedWhiteLabelClientReport({
          token,
          clientSlug,
          startDate: initialStart,
          endDate: initialEnd,
          tab: fetchTab,
        })
      : null,
  );
  const [accountsOverview, setAccountsOverview] = useState<WhiteLabelAccountsOverview | null>(() =>
    isAccounts && token
      ? getCachedWhiteLabelAccountsOverview({
          token,
          startDate: initialStart,
          endDate: initialEnd,
        })
      : null,
  );
  const [loading, setLoading] = useState(() =>
    isAccounts ? accountsOverview == null : clientReport == null,
  );
  const [error, setError] = useState<string | null>(null);

  const theme = useMemo(() => resolveWhiteLabelTheme(), []);
  const themeVars = useMemo(() => whiteLabelThemeCssVars(theme), [theme]);

  const handleTabChange = useCallback(
    (nextTab: WhiteLabelReportTab) => {
      const next = new URLSearchParams(searchParams);
      next.set("tab", nextTab);
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams],
  );

  const accountsHref = useMemo(() => {
    if (clientReport?.agencyUrl) {
      try {
        const u = new URL(clientReport.agencyUrl);
        u.searchParams.set("startDate", appliedStart);
        u.searchParams.set("endDate", appliedEnd);
        return `${u.pathname}${u.search}`;
      } catch {
        return clientReport.agencyUrl;
      }
    }
    if (!token || !isAccounts) return null;
    const path = buildWhiteLabelAccountsPath();
    const params = new URLSearchParams({
      [WHITE_LABEL_TOKEN_PARAM]: token,
      startDate: appliedStart,
      endDate: appliedEnd,
    });
    return `${path}?${params.toString()}`;
  }, [appliedEnd, appliedStart, clientReport?.agencyUrl, isAccounts, token]);

  const applyDateHarness = useCallback(
    (nextHarness: Ga4ReportingDateHarness) => {
      const nextEnd = clampEndDate(nextHarness.compareRangeDraft.primary.endDate);
      const rawStart = nextHarness.compareRangeDraft.primary.startDate;
      const nextStart = rawStart > nextEnd ? nextEnd : rawStart;
      const clampedHarness: Ga4ReportingDateHarness = {
        ...nextHarness,
        compareRangeDraft: {
          ...nextHarness.compareRangeDraft,
          primary: { startDate: nextStart, endDate: nextEnd },
        },
      };
      setDateHarness(clampedHarness);
      const next = new URLSearchParams(searchParams);
      next.set("startDate", nextStart);
      next.set("endDate", nextEnd);
      if (token) next.set(WHITE_LABEL_TOKEN_PARAM, token);
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams, token],
  );

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!token) {
        setLoading(false);
        setError("Missing share token. Open this page from a White Label Share link.");
        setClientReport(null);
        setAccountsOverview(null);
        return;
      }
      setError(null);
      if (isAccounts) {
        const cached = getCachedWhiteLabelAccountsOverview({
          token,
          startDate: appliedStart,
          endDate: appliedEnd,
        });
        if (cached) {
          setAccountsOverview(cached);
          setClientReport(null);
          setLoading(false);
          return;
        }
      } else {
        const cached = getCachedWhiteLabelClientReport({
          token,
          clientSlug,
          startDate: appliedStart,
          endDate: appliedEnd,
          tab: fetchTab,
        });
        if (cached) {
          setClientReport(cached);
          setAccountsOverview(null);
          setLoading(false);
          return;
        }
      }

      setLoading(true);
      try {
        if (isAccounts) {
          const result = await loadWhiteLabelAccountsOverview({
            token,
            startDate: appliedStart,
            endDate: appliedEnd,
          });
          if (cancelled) return;
          if (!isWhiteLabelOk(result)) {
            setError(result.error);
            setAccountsOverview(null);
            return;
          }
          setAccountsOverview(result);
          setClientReport(null);
        } else {
          const result = await loadWhiteLabelClientReport({
            token,
            clientSlug,
            startDate: appliedStart,
            endDate: appliedEnd,
            tab: fetchTab,
          });
          if (cancelled) return;
          if (!isWhiteLabelOk(result)) {
            setError(result.error);
            setClientReport(null);
            return;
          }
          if (
            result.period?.startDate &&
            result.period?.endDate &&
            (result.period.startDate !== appliedStart || result.period.endDate !== appliedEnd)
          ) {
            setDateHarness((prev) => ({
              ...prev,
              primaryPreset: "custom",
              compareRangeDraft: {
                ...prev.compareRangeDraft,
                primary: {
                  startDate: result.period.startDate,
                  endDate: clampEndDate(result.period.endDate),
                },
              },
            }));
          }
          setClientReport(result);
          setAccountsOverview(null);
          if (result.agencyUrl) {
            try {
              const u = new URL(result.agencyUrl);
              const agencyTok = u.searchParams.get(WHITE_LABEL_TOKEN_PARAM)?.trim() || "";
              if (agencyTok) {
                preloadWhiteLabelAccountsOverview({
                  token: agencyTok,
                  startDate: result.period?.startDate || appliedStart,
                  endDate: result.period?.endDate || appliedEnd,
                });
              }
            } catch {
              // ignore malformed agencyUrl
            }
          }
        }
      } catch (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Failed to load White Label report.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [appliedEnd, appliedStart, clientSlug, fetchTab, isAccounts, token]);

  const fetchedDate = (clientReport?.fetchedAt || accountsOverview?.fetchedAt || "").slice(0, 10);
  const pageTitle = isAccounts
    ? "Your accounts"
    : clientReport?.site.name || clientSlug || "Report";

  return (
    <div className="min-h-dvh overflow-auto text-base" style={themeVars}>
      <WhiteLabelReportHeader
        mode={isAccounts ? "accounts" : "client"}
        activeTab={activeTab}
        onTabChange={handleTabChange}
        adsUrl={adsUrl}
        theme={theme || DEFAULT_WHITE_LABEL_THEME}
      />

      <main className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-4 py-5 sm:px-6">
        <div className="space-y-2.5">
          {!isAccounts && accountsHref ? (
            <div>
              <Link
                to={accountsHref}
                className="text-base underline underline-offset-4 hover:opacity-80"
                style={{ color: "var(--wl-accent-secondary)" }}
              >
                ← All accounts
              </Link>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              {!isAccounts && clientReport?.site.clientLogoUrl ? (
                <img
                  src={clientReport.site.clientLogoUrl}
                  alt=""
                  width={32}
                  height={32}
                  className="h-8 w-8 shrink-0 object-contain"
                />
              ) : null}
              <h1 className="truncate text-3xl font-bold tracking-tight text-[var(--wl-ink)]">
                {pageTitle}
              </h1>
            </div>

            <Ga4ReportingDateRangePopover
              busy={loading}
              value={dateHarness}
              onApply={applyDateHarness}
              todayYmdMax={maxEndDate}
            />
          </div>

          <p className="text-base tabular-nums text-[var(--wl-muted)]">
            {appliedStart} to {appliedEnd}
            {fetchedDate ? ` · Data as of ${fetchedDate}.` : ""}
          </p>
        </div>

        {loading && (isAccounts ? !accountsOverview : !clientReport) ? (
          isAccounts ? (
            <div className="space-y-5" aria-busy="true" aria-label="Loading accounts">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <SkeletonBlock className="h-[92px]" />
                <SkeletonBlock className="h-[92px]" />
                <SkeletonBlock className="h-[92px]" />
              </div>
              <div className="space-y-3">
                <SkeletonBlock className="h-8 w-56" />
                <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                  <SkeletonBlock className="h-[146px]" />
                  <SkeletonBlock className="h-[146px]" />
                  <SkeletonBlock className="h-[146px]" />
                  <SkeletonBlock className="h-[146px]" />
                  <SkeletonBlock className="h-[146px]" />
                  <SkeletonBlock className="h-[146px]" />
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4" aria-busy="true" aria-label="Loading report">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <SkeletonBlock className="h-[92px]" />
                <SkeletonBlock className="h-[92px]" />
                <SkeletonBlock className="h-[92px]" />
                <SkeletonBlock className="h-[92px]" />
              </div>
              <SkeletonBlock className="h-[230px]" />
              <SkeletonBlock className="h-[200px]" />
            </div>
          )
        ) : null}

        {!loading && error ? (
          <div className={WL_UNAVAILABLE} role="alert">
            {error}
          </div>
        ) : null}

        {!error && isAccounts && accountsOverview ? (
          <div className={loading ? "opacity-60 transition-opacity" : undefined}>
            <WhiteLabelAccountsGrid
              overview={accountsOverview}
              agencyToken={token}
              startDate={appliedStart}
              endDate={appliedEnd}
            />
          </div>
        ) : null}

        {!error && !isAccounts && clientReport ? (
          <div className={cn("space-y-5", loading ? "opacity-60 transition-opacity" : undefined)}>
            {activeTab === "ai" && clientReport.promptwatch ? (
              <>
                <WhiteLabelAiVisibilitySection promptwatch={clientReport.promptwatch} />
                <WhiteLabelCitationsAndPromptsSection
                  citedUrls={clientReport.promptwatch.citedUrls ?? []}
                  trackedPrompts={clientReport.promptwatch.trackedPrompts ?? []}
                  promptwatchSkipped={Boolean(clientReport.promptwatch.skipped)}
                  promptwatchError={clientReport.promptwatch.error}
                />
              </>
            ) : activeTab === "spend" ? (
              <WhiteLabelSpendSection spend={clientReport.spend} />
            ) : activeTab === "seo" &&
              clientReport.ndusLeads &&
              clientReport.ga4 &&
              clientReport.gsc ? (
              <WhiteLabelLeadsAndGscSection
                ndusLeads={clientReport.ndusLeads}
                ga4={clientReport.ga4}
                gsc={clientReport.gsc}
                period={clientReport.period}
              />
            ) : (
              <div className={WL_UNAVAILABLE} role="status">
                Loading {activeTab.toUpperCase()}…
              </div>
            )}
          </div>
        ) : null}
      </main>
    </div>
  );
}
