import { useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import {
  WhiteLabelReportHeader,
  type WhiteLabelReportTab,
} from "@/components/white-label-report/WhiteLabelReportHeader";
import { WhiteLabelAiVisibilitySection } from "@/components/white-label-report/WhiteLabelAiVisibilitySection";
import { WhiteLabelCitationsAndPromptsSection } from "@/components/white-label-report/WhiteLabelCitationsAndPromptsSection";
import { WhiteLabelLeadsAndGscSection } from "@/components/white-label-report/WhiteLabelLeadsAndGscSection";
import { WhiteLabelPpcSection } from "@/components/white-label-report/WhiteLabelPpcSection";
import { WhiteLabelLocalGridSection } from "@/components/white-label-report/WhiteLabelLocalGridSection";
import { WhiteLabelSpendSection } from "@/components/white-label-report/WhiteLabelSpendSection";
import { WhiteLabelTasksSection } from "@/components/white-label-report/WhiteLabelTasksSection";
import { WhiteLabelAccountsGrid } from "@/components/white-label-report/WhiteLabelAccountsGrid";
import { WhiteLabelTaskGoalsSection } from "@/components/white-label-report/WhiteLabelTaskGoalsSection";
import { fetchSiteOutcomes, type SeoOutcomeEntry } from "@/lib/reporting/reporting-outcomes-api";
import { ReportingStudioSplashOverlay } from "@/components/white-label-report/ReportingStudioSplashOverlay";
import { Ga4ReportingDateRangePopover } from "@/components/research/reporting/Ga4ReportingDateRangePopover";
import type { Ga4ReportingDateHarness } from "@/components/research/reporting/Ga4ReportingDateRangePopover-types";
import {
  DEFAULT_WHITE_LABEL_THEME,
  whiteLabelThemeCssVars,
  WL_UNAVAILABLE,
} from "@/components/white-label-report/white-label-report-theme";
import {
  fetchWhiteLabelAccountsOverview,
  fetchWhiteLabelClientReport,
  getCachedWhiteLabelAccountsOverview,
  getCachedWhiteLabelClientReport,
  isWhiteLabelOk,
  preloadWhiteLabelAccountsOverview,
  readWhiteLabelTokenFromSearch,
  WHITE_LABEL_CLIENT_SHARE_PARAM,
  WHITE_LABEL_TOKEN_PARAM,
} from "@/lib/white-label-report/white-label-report-api";
import type {
  WhiteLabelAccountsOverview,
  WhiteLabelClientReport,
} from "@/lib/white-label-report/white-label-report-types";
import {
  clientReportCoversRequest,
  clientReportMatchesRequest,
  reportingSplashVisible,
} from "@/lib/white-label-report/white-label-report-cover";
import { buildGa4ReportingRanges } from "@/lib/reporting/ga4-analytics-date-ranges";
import { useReportDesign } from "@/lib/design-surface/use-report-design";
import { designGoogleFontHref, visibleReportTabs } from "@/lib/design-surface/design-surface-theme";
import { shareClientVisibleTabs } from "@/lib/white-label-report/white-label-share-blank";
import { AgentWidgetCanvas } from "@/components/design-surface/AgentWidgetCanvas";
import {
  buildReportWidgetSlots,
  reportingSurfaceIdForTab,
} from "@/components/white-label-report/report-widget-registry";
import {
  requiredReportDomainsForSurface,
  resolveSurfaceLayout,
  type CustomWidgetDefinition,
} from "@/lib/design-surface/design-surface-widgets";
import { cn } from "@/lib/utils";
import { TeamContext } from "@/contexts/TeamContext";
import { TasksArchiveView } from "@/components/manager/tasks/TasksArchiveView";
import { archiveCompletedTasks, restoreTaskArchive } from "@/lib/tasks-api";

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

const STUDIO_REPORT_TABS: { id: WhiteLabelReportTab; label: string }[] = [
  { id: "ai", label: "AI" },
  { id: "seo", label: "SEO" },
  { id: "local-grid", label: "Local Grid" },
  { id: "ppc", label: "PPC" },
  { id: "tasks", label: "Tasks" },
  { id: "archive", label: "Archive Library" },
  { id: "spend", label: "Spend" },
];

export type WhiteLabelReportPageProps = {
  forceAccounts?: boolean;
  /** Session-auth Hub inside ManagerWorkspace (no share token required). */
  embedded?: boolean;
  embeddedSiteId?: string | null;
  embeddedClientSlug?: string | null;
  headerEnd?: ReactNode;
  localGridContent?: ReactNode;
};

export default function WhiteLabelReportPage({
  forceAccounts = false,
  embedded = false,
  embeddedSiteId = null,
  embeddedClientSlug = null,
  headerEnd,
  localGridContent,
}: WhiteLabelReportPageProps) {
  const { clientSlug: routeSlug } = useParams<{ clientSlug?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const urlToken = readWhiteLabelTokenFromSearch(searchParams.toString());
  const token = embedded ? "" : urlToken;
  const sessionAuth = embedded && !token;
  const adsUrl = (searchParams.get("adsUrl") || "").trim() || null;
  const clientSlug = embedded
    ? (embeddedClientSlug || "").trim().toLowerCase()
    : (routeSlug || "").trim().toLowerCase();
  const siteId = embedded ? (embeddedSiteId || "").trim() : "";
  /** Embedded studio never uses the accounts grid; site dock is the switcher. */
  const isAccounts = embedded ? false : forceAccounts || !clientSlug;
  const needsSite = embedded && !clientSlug && !siteId;

  const { theme, design, loadError: designLoadError } = useReportDesign({ embedded, clientSlug });
  const shownTabIds = useMemo(
    () => visibleReportTabs(STUDIO_REPORT_TABS.map((t) => t.id), design),
    [design],
  );

  const urlTab = (searchParams.get("tab") || "").trim().toLowerCase();
  // Share links expose every tab except Spend, which stays Pulse-studio only.
  const requestedTab: WhiteLabelReportTab =
    urlTab === "seo"
      ? "seo"
      : urlTab === "local-grid"
        ? "local-grid"
        : urlTab === "ppc"
            ? "ppc"
            : urlTab === "tasks"
              ? "tasks"
              : urlTab === "archive" && embedded
                ? "archive"
                : urlTab === "spend" && embedded
                  ? "spend"
                  : "ai";
  /** A tab hidden by the design falls back to the first visible tab. */
  const designActiveTab: WhiteLabelReportTab = shownTabIds.includes(requestedTab)
    ? requestedTab
    : (shownTabIds[0] ?? "ai");
  const teamId = useContext(TeamContext)?.activeTeam?.id ?? 0;
  const designSurfaceId = reportingSurfaceIdForTab(designActiveTab);
  const designReportDomains = requiredReportDomainsForSurface(
    resolveSurfaceLayout(design, designSurfaceId),
    (design.customWidgets ?? {}) as Record<string, CustomWidgetDefinition>,
  );
  /** Share links load every tab so blank tabs can be hidden. Studio tabs fetch their own sections. */
  const apiTab = !embedded
    ? "all"
    : designActiveTab === "archive"
      ? "tasks"
      : designReportDomains.some((domain) => domain !== designActiveTab)
        ? "all"
        : designActiveTab;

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

  const [taskGoals, setTaskGoals] = useState<SeoOutcomeEntry[]>([]);
  const [taskGoalsError, setTaskGoalsError] = useState<string | null>(null);

  useEffect(() => {
    if (!embedded || !embeddedSiteId) {
      setTaskGoals([]);
      setTaskGoalsError(null);
      return;
    }
    const ctrl = new AbortController();
    setTaskGoalsError(null);
    void fetchSiteOutcomes(embeddedSiteId, ctrl.signal).then((res) => {
      if (ctrl.signal.aborted) return;
      if (res.ok) {
        setTaskGoals(res.entries);
      } else {
        setTaskGoals([]);
        setTaskGoalsError(res.error ?? "Failed to load task goals");
      }
    });
    return () => ctrl.abort();
  }, [embedded, embeddedSiteId]);

  const [clientReport, setClientReport] = useState<WhiteLabelClientReport | null>(() =>
    !isAccounts && !needsSite && (token || sessionAuth)
      ? getCachedWhiteLabelClientReport({
          token: token || undefined,
          clientSlug,
          siteId: siteId || undefined,
          startDate: initialStart,
          endDate: initialEnd,
          tab: apiTab,
        })
      : null,
  );
  const shareVisibleTabs = useMemo(() => {
    if (embedded || isAccounts) return [];
    if (!clientReport || !clientReportMatchesRequest(clientReport, { siteId, clientSlug })) return [];
    return shareClientVisibleTabs(clientReport);
  }, [clientReport, clientSlug, embedded, isAccounts, siteId]);
  const shareTabIds = shareVisibleTabs.map((tab) => tab.id);
  /** Share links drop blank tabs and land on the first tab that still has data. */
  const activeTab: WhiteLabelReportTab = embedded
    ? designActiveTab
    : shareTabIds.length === 0
      ? requestedTab
      : shareTabIds.includes(requestedTab)
        ? requestedTab
        : (shareTabIds[0] ?? "ai");
  const isLocalGridTab = embedded && activeTab === "local-grid";
  const isArchiveTab = embedded && activeTab === "archive";
  const reportSurfaceId = reportingSurfaceIdForTab(activeTab);
  const [accountsOverview, setAccountsOverview] = useState<WhiteLabelAccountsOverview | null>(() =>
    isAccounts && (token || sessionAuth)
      ? getCachedWhiteLabelAccountsOverview({
          token: token || undefined,
          startDate: initialStart,
          endDate: initialEnd,
        })
      : null,
  );
  const [loading, setLoading] = useState(() => {
    if (needsSite || isLocalGridTab || isArchiveTab) return false;
    return isAccounts ? accountsOverview == null : clientReport == null;
  });
  const [error, setError] = useState<string | null>(null);
  const [archiveReady, setArchiveReady] = useState(false);

  const themeVars = useMemo(() => whiteLabelThemeCssVars(theme), [theme]);

  const handleTabChange = useCallback(
    (nextTab: WhiteLabelReportTab) => {
      const next = new URLSearchParams(searchParams);
      next.set("tab", nextTab);
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams],
  );

  /** Share client report → agency hub grid, carrying the current date range. */
  const hubBackHref = useMemo(() => {
    if (
      embedded ||
      isAccounts ||
      !clientReport?.agencyUrl ||
      searchParams.get(WHITE_LABEL_CLIENT_SHARE_PARAM) === "1"
    ) {
      return null;
    }
    try {
      const u = new URL(clientReport.agencyUrl, window.location.origin);
      if (appliedStart) u.searchParams.set("startDate", appliedStart);
      if (appliedEnd) u.searchParams.set("endDate", appliedEnd);
      return `${u.pathname}?${u.searchParams.toString()}`;
    } catch {
      return null;
    }
  }, [appliedEnd, appliedStart, clientReport?.agencyUrl, embedded, isAccounts, searchParams]);

  const applyDateHarness = useCallback(
    (nextHarness: Ga4ReportingDateHarness) => {
      const nextEnd = clampEndDate(nextHarness.compareRangeDraft.primary.endDate);
      const raw = nextHarness.compareRangeDraft.primary.startDate;
      const nextStart = raw > nextEnd ? nextEnd : raw;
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
    if (embedded || isAccounts || shareTabIds.length === 0) return;
    if (shareTabIds.includes(requestedTab)) return;
    handleTabChange(shareTabIds[0] ?? "ai");
  }, [embedded, handleTabChange, isAccounts, requestedTab, shareVisibleTabs]);

  useEffect(() => {
    const raw = (searchParams.get("tab") || "").trim().toLowerCase();
    if (raw === "ranked") {
      const next = new URLSearchParams(searchParams);
      next.set("tab", "ai");
      setSearchParams(next, { replace: true });
      return;
    }
    if (embedded) return;
    if (raw !== "spend") return;
    const next = new URLSearchParams(searchParams);
    next.set("tab", "seo");
    setSearchParams(next, { replace: true });
  }, [embedded, searchParams, setSearchParams]);

  useEffect(() => {
    if (isLocalGridTab || isArchiveTab) {
      setLoading(false);
      setError(null);
      if (!isArchiveTab) return;
      setArchiveReady(false);
      let cancelledArchive = false;
      void (async () => {
        if (teamId > 0 && siteId) {
          const archived = await archiveCompletedTasks(teamId, siteId);
          if (cancelledArchive) return;
          if (!archived.ok) {
            setError(archived.error || "Could not archive completed tasks.");
            setArchiveReady(false);
            return;
          }
        }
        if (!cancelledArchive) setArchiveReady(true);
      })();
      return () => {
        cancelledArchive = true;
      };
    }
    let cancelled = false;
    async function load() {
      if (!token && !sessionAuth) {
        setLoading(false);
        setError("Missing share token. Open this page from a client share link.");
        setClientReport(null);
        setAccountsOverview(null);
        return;
      }
      if (needsSite || (!isAccounts && !clientSlug && !siteId)) {
        setLoading(false);
        setError(embedded ? "Select a site from the list." : "Select a site to load the report.");
        setClientReport(null);
        return;
      }
      setError(null);

      if (embedded && activeTab === "tasks" && teamId > 0 && siteId) {
        const archived = await archiveCompletedTasks(teamId, siteId);
        if (cancelled) return;
        if (!archived.ok) {
          setLoading(false);
          setError(archived.error || "Could not archive completed tasks.");
          return;
        }
      }

      if (isAccounts) {
        const cached = getCachedWhiteLabelAccountsOverview({
          token: token || undefined,
          startDate: appliedStart,
          endDate: appliedEnd,
        });
        if (cached) {
          setAccountsOverview(cached);
          setClientReport(null);
          setLoading(false);
          return;
        }
        setLoading(true);
        setAccountsOverview(null);
      } else {
        const cached = getCachedWhiteLabelClientReport({
          token: token || undefined,
          clientSlug,
          siteId: siteId || undefined,
          startDate: appliedStart,
          endDate: appliedEnd,
          tab: apiTab,
        });
        if (cached) {
          setClientReport(cached);
          setAccountsOverview(null);
          setLoading(false);
          return;
        }
        setLoading(true);
        // Drop other-site stale state so splash can mount; keep same-site for soft date reload.
        setClientReport((prev) =>
          clientReportMatchesRequest(prev, { siteId, clientSlug }) ? prev : null,
        );
      }

      try {
        if (isAccounts) {
          const result = await fetchWhiteLabelAccountsOverview({
            token: token || undefined,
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
          const result = await fetchWhiteLabelClientReport({
            token: token || undefined,
            clientSlug: clientSlug || "client",
            siteId: siteId || undefined,
            startDate: appliedStart,
            endDate: appliedEnd,
            tab: apiTab,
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
          if (result.agencyUrl && token) {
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
        setError(err instanceof Error ? err.message : "Failed to load client report.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [
    apiTab,
    appliedEnd,
    appliedStart,
    clientSlug,
    embedded,
    isAccounts,
    activeTab,
    isArchiveTab,
    isLocalGridTab,
    needsSite,
    teamId,
    sessionAuth,
    siteId,
    token,
  ]);

  const fetchedDate = (clientReport?.fetchedAt || accountsOverview?.fetchedAt || "").slice(0, 10);
  const pageTitle = isAccounts
    ? "Your accounts"
    : clientReport?.site.name || clientSlug || "Report";
  const reportIdentity = { siteId, clientSlug };
  const splashVisible = !isLocalGridTab && !isArchiveTab && reportingSplashVisible({
    loading,
    isAccounts,
    accountsOverview,
    clientReport,
    activeTab,
    identity: reportIdentity,
  });
  const reportCoversActiveTab = clientReportCoversRequest(
    clientReport,
    activeTab,
    reportIdentity,
  );

  const fontHref = useMemo(() => designGoogleFontHref(design), [design]);
  useEffect(() => {
    if (!fontHref || typeof document === "undefined") return;
    const id = "neo-pulse-design-google-fonts";
    let link = document.getElementById(id) as HTMLLinkElement | null;
    if (!link) {
      link = document.createElement("link");
      link.id = id;
      link.rel = "stylesheet";
      document.head.appendChild(link);
    }
    if (link.href !== fontHref) {
      link.href = fontHref;
    }
  }, [fontHref]);

  const maxWidthClass =
    design.layout?.maxWidth === "5xl"
      ? "max-w-5xl"
      : design.layout?.maxWidth === "7xl"
        ? "max-w-7xl"
        : design.layout?.maxWidth === "full"
          ? "max-w-none"
          : "max-w-6xl";

  return (
    <div
      className={cn(
        "text-base",
        embedded ? "flex min-h-0 flex-1 flex-col overflow-hidden" : "flex h-dvh flex-col overflow-y-auto overflow-x-hidden [scrollbar-gutter:stable]",
      )}
      style={
        embedded
          ? {
              ...themeVars,
              backgroundColor: "#09090B",
              color: "#FAFAFA",
              ["--wl-ink" as string]: "#FAFAFA",
              ["--wl-canvas" as string]: "#09090B",
              ["--wl-card-bg" as string]: "#141416",
              ["--wl-muted" as string]: "#A1A1AA",
              ["--wl-border" as string]: "rgba(255,255,255,0.08)",
              ["--wl-card-hover" as string]: "#1A1A1E",
              ["--wl-badge-bg" as string]: "#27272A",
              ["--wl-badge-ink" as string]: "#FAFAFA",
              ["--wl-table-stripe" as string]: "rgba(255,255,255,0.04)",
              ["--wl-table-header-pill" as string]: "rgba(255,255,255,0.08)",
              ["--wl-grid" as string]: "rgba(255,255,255,0.18)",
              ["--wl-positive" as string]: "#84BD00",
              ["--wl-negative" as string]: "#F87171",
              ["--wl-tooltip-bg" as string]: "#09090B",
            }
          : themeVars
      }
    >
      {embedded ? (
        <div className="flex h-11 shrink-0 items-center justify-between gap-3 bg-black px-3">
          <nav className="flex min-w-0 items-center gap-1" aria-label="Reporting views">
            {STUDIO_REPORT_TABS.filter((tab) => shownTabIds.includes(tab.id)).map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleTabChange(tab.id)}
                  aria-pressed={active}
                  className={cn(
                    "inline-flex h-8 items-center rounded-none px-2.5 text-base font-semibold transition-colors",
                    active
                      ? "bg-primary text-black"
                      : "bg-transparent text-zinc-300 hover:text-white",
                  )}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>
          <div className="flex shrink-0 items-center gap-2">
            <Ga4ReportingDateRangePopover
              busy={loading}
              value={dateHarness}
              onApply={applyDateHarness}
              todayYmdMax={maxEndDate}
            />
            {headerEnd}
          </div>
        </div>
      ) : (
        <WhiteLabelReportHeader
          mode={isAccounts ? "accounts" : "client"}
          activeTab={activeTab}
          onTabChange={handleTabChange}
          adsUrl={adsUrl}
          theme={theme || DEFAULT_WHITE_LABEL_THEME}
          tabs={isAccounts ? undefined : shareVisibleTabs}
          headerEnd={headerEnd}
        />
      )}

      {isLocalGridTab ? (
        <main className="relative flex min-h-0 w-full flex-1 flex-col overflow-hidden">
          {localGridContent}
        </main>
      ) : (
      <main
        className={cn(
          "relative w-full",
          embedded
            ? "neo-pulse-hide-scrollbar min-h-0 flex-1 overflow-y-auto overflow-x-hidden"
            : "flex-1",
        )}
      >
        <div
          className={cn(
            "mx-auto flex w-full flex-col gap-[var(--wl-section-gap,1.25rem)] px-4 py-5 sm:px-6",
            maxWidthClass,
            splashVisible ? "invisible pointer-events-none" : undefined,
          )}
        >
        {!embedded ? (
          <div className="space-y-2.5">
            {!isAccounts && hubBackHref ? (
              <div className="h-6">
                <Link
                  to={hubBackHref}
                  className="text-base underline underline-offset-4 hover:opacity-80"
                  style={{ color: "var(--wl-accent-secondary)" }}
                >
                  ← Reporting
                </Link>
              </div>
            ) : null}

            <div className="flex min-w-0 items-center gap-3">
              {!isAccounts && design.visibility.showClientLogo !== false && clientReport?.site.clientLogoUrl ? (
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

            <div className="flex h-8 items-center gap-3 text-base tabular-nums text-[var(--wl-muted)]">
              <div className="shrink-0 bg-zinc-900 text-white">
                <Ga4ReportingDateRangePopover
                  busy={loading}
                  value={dateHarness}
                  onApply={applyDateHarness}
                  todayYmdMax={maxEndDate}
                />
              </div>
              {design.visibility.showDateMeta !== false ? (
                <span className="truncate">{fetchedDate ? `Data as of ${fetchedDate}.` : ""}</span>
              ) : null}
            </div>
          </div>
        ) : null}

        {!loading && error ? (
          <div className={WL_UNAVAILABLE} role="alert">
            {error}
          </div>
        ) : null}

        {designLoadError ? (
          <div className={WL_UNAVAILABLE} role="alert">
            Saved design could not load, so the factory look is shown. {designLoadError}
          </div>
        ) : null}

        {!error && isAccounts && accountsOverview ? (
          <div className={loading ? "opacity-60 transition-opacity" : undefined}>
            <WhiteLabelAccountsGrid
              overview={accountsOverview}
              agencyToken={token || undefined}
              startDate={appliedStart}
              endDate={appliedEnd}
            />
          </div>
        ) : null}

        {isArchiveTab ? (
          <div className="min-h-0 flex-1 overflow-hidden">
            {teamId > 0 && archiveReady ? (
              <TasksArchiveView
                key={siteId || "archive"}
                teamId={teamId}
                siteOptions={siteId ? [{ id: siteId, name: clientReport?.site.name || clientSlug || "Client" }] : []}
                lockedSiteId={siteId || undefined}
                title="Archive Library"
                onRestore={async (archiveId) => {
                  const result = await restoreTaskArchive(teamId, archiveId);
                  return Boolean(result.ok);
                }}
              />
            ) : (
              <div className={WL_UNAVAILABLE} role="status">
                Archive Library needs a signed-in team.
              </div>
            )}
          </div>
        ) : null}

        {!error && !isAccounts && !isArchiveTab && reportCoversActiveTab && clientReport ? (
          <div className={cn(loading ? "opacity-60 transition-opacity" : undefined)}>
            <AgentWidgetCanvas
              surfaceId={reportSurfaceId}
              design={design}
              widgets={buildReportWidgetSlots({
                clientReport,
                embedded,
                taskGoals,
                taskGoalsError,
              })}
            />
          </div>
        ) : null}

        {!error &&
        !isAccounts &&
        !loading &&
        clientReport &&
        clientReportMatchesRequest(clientReport, reportIdentity) &&
        !reportCoversActiveTab ? (
          <div className={WL_UNAVAILABLE} role="status">
            No {activeTab.toUpperCase()} warehouse data for this period.
          </div>
        ) : null}
        </div>

        <ReportingStudioSplashOverlay
          visible={splashVisible}
          statusText={isAccounts ? "Loading accounts" : "Loading report"}
          ariaLabel={isAccounts ? "Loading accounts" : "Loading report"}
        />
      </main>
      )}
    </div>
  );
}
