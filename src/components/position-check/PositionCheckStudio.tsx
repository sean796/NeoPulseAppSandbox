import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Camera, Copy, Link2, Settings } from "lucide-react";
import { Button, Tooltip, TooltipContent, TooltipTrigger } from "@/ui";
import { StudioSplitShell } from "@/components/overview/studio/StudioSplitShell";
import { UniversalStudioHeader } from "@/components/overview/studio/UniversalStudioHeader";
import { PositionCheckLeftDock } from "@/components/position-check/PositionCheckLeftDock";
import { PositionCheckSettingsDock } from "@/components/position-check/PositionCheckSettingsDock";
import { PositionCheckSerpCanvas } from "@/components/position-check/PositionCheckSerpCanvas";
import {
  PROPERTY_CANDY_ICON_MEETING,
  PROPERTY_CANDY_ICON_SETTINGS,
  PROPERTY_CANDY_ICON_SHARE,
  PROPERTY_CANDY_ICON_SKILLS,
} from "@/components/integrations/wordpress/property-candy-icon-btn";
import {
  POSITION_CHECK_DEFAULT_FORM,
  type NormalizedSerpItem,
  type PositionCheckFormState,
  type PositionCheckSummary,
} from "@/components/position-check/position-check-types";
import { useActiveWordPressSite } from "@/contexts/active-wordpress-site-context";
import { useWordPressSites } from "@/hooks/use-wordpress-sites";
import { normalizeHost } from "@/lib/position-check/match-client-domain";
import {
  buildPositionCheckSummary,
  normalizeSerpItems,
} from "@/lib/position-check/normalize-serp-items";
import { seedFormFromFavouritePlaces } from "@/lib/position-check/favourite-places";
import {
  loadPositionCheckSettings,
  mergePositionCheckForm,
  savePositionCheckSettings,
} from "@/lib/position-check/position-check-prefs";
import { runPositionCheckSerp } from "@/lib/position-check/run-position-check";
import {
  captureSerpCanvasPng,
  downloadDataUrl,
} from "@/lib/position-check/capture-serp-snapshot";
import { buildGoogleVerifySearchUrl } from "@/lib/position-check/google-verify-url";
import { cn } from "@/lib/utils";
import { shortLocationLabel } from "@/lib/position-check/location-options";

function hostFromSiteUrl(siteUrl: string): string {
  try {
    const href = /^https?:\/\//i.test(siteUrl) ? siteUrl : `https://${siteUrl}`;
    return normalizeHost(new URL(href).hostname);
  } catch {
    return normalizeHost(siteUrl);
  }
}

function formatRank(rank: number | null | undefined): string {
  return rank != null && Number.isFinite(rank) ? `#${rank}` : "-";
}

/** Count-slot candy fill only (no neon box-shadow; avoids blue toolbar glow). */
const METRIC_COUNT_SPLASH = {
  organic: "bg-[#84bd00]",
  places: "bg-[#22d3ee]",
  ai: "bg-[#a78bfa]",
} as const;

function PositionMetricWell({
  label,
  value,
  valueWidthClass,
  busy = false,
  splashClass,
}: {
  label: string;
  value: string;
  valueWidthClass: string;
  busy?: boolean;
  splashClass: string;
}) {
  return (
    <div
      className="inline-flex h-8 min-w-0 shrink-0 items-center gap-2 overflow-hidden rounded-none border-0 bg-black px-2.5"
      role="status"
      aria-busy={busy || undefined}
      aria-label={busy ? `${label} loading` : `${label} ${value}`}
    >
      <span className="shrink-0 text-base text-muted-foreground">{label}</span>
      <span
        className={cn(
          "inline-flex h-8 shrink-0 items-center justify-end overflow-hidden font-mono text-base tabular-nums text-foreground",
          valueWidthClass,
        )}
      >
        {busy ? (
          <span
            className={cn(
              "block h-2.5 w-full max-w-full rounded-full opacity-90 animate-pc-metric-count-breathe",
              splashClass,
            )}
            aria-hidden
          />
        ) : (
          value
        )}
      </span>
    </div>
  );
}

export function PositionCheckStudio() {
  const { sites } = useWordPressSites();
  const { activeWordPressSiteId, setActiveWordPressSiteId } = useActiveWordPressSite();
  const activeSite = useMemo(
    () => sites.find((s) => s.id === activeWordPressSiteId) ?? null,
    [sites, activeWordPressSiteId],
  );

  const [form, setForm] = useState<PositionCheckFormState>(() => ({
    ...POSITION_CHECK_DEFAULT_FORM,
  }));
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [snapshotBusy, setSnapshotBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checkedAt, setCheckedAt] = useState<string | null>(null);
  const [items, setItems] = useState<NormalizedSerpItem[]>([]);
  const [summary, setSummary] = useState<PositionCheckSummary | null>(null);
  /** SERP chrome for the last successful check (not live form edits). */
  const [resultView, setResultView] = useState<{
    keyword: string;
    locationCity: string;
    locationRegion: string;
  } | null>(null);
  const [prefsReadySiteId, setPrefsReadySiteId] = useState<string | null>(null);
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const autoCheckedSiteRef = useRef<string | null>(null);
  const runCheckSeqRef = useRef(0);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const formRef = useRef(form);
  formRef.current = form;

  useEffect(() => {
    if (!activeSite?.id) {
      setPrefsReadySiteId(null);
      return;
    }
    const siteId = activeSite.id;
    const host = activeSite.siteUrl ? hostFromSiteUrl(activeSite.siteUrl) : "";
    const siteForSeed = activeSite;
    let cancelled = false;
    setPrefsReadySiteId(null);
    autoCheckedSiteRef.current = null;
    void (async () => {
      try {
        const saved = await loadPositionCheckSettings(siteId);
        if (cancelled) return;
        const merged = mergePositionCheckForm(saved);
        if (!merged.highlightDomain.trim() && host) {
          merged.highlightDomain = host;
        }
        setForm(seedFormFromFavouritePlaces(merged, siteForSeed));
        setPrefsReadySiteId(siteId);
      } catch (e) {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : "Failed to load saved parameters.");
        setForm(
          seedFormFromFavouritePlaces(
            {
              ...POSITION_CHECK_DEFAULT_FORM,
              highlightDomain: host || POSITION_CHECK_DEFAULT_FORM.highlightDomain,
            },
            siteForSeed,
          ),
        );
        setPrefsReadySiteId(siteId);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeSite?.id, activeSite?.siteUrl]);

  const persistForm = useCallback(
    (nextForm: PositionCheckFormState, immediate = false) => {
      const siteId = activeSite?.id;
      if (!siteId || prefsReadySiteId !== siteId) return;
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      const run = () => {
        void savePositionCheckSettings(siteId, nextForm)
          .then(() => {
            setError((prev) =>
              prev && /save position check settings|Failed to save parameters/i.test(prev)
                ? null
                : prev,
            );
          })
          .catch((e) => {
            setError(e instanceof Error ? e.message : "Failed to save parameters.");
          });
      };
      if (immediate) {
        run();
        return;
      }
      saveTimerRef.current = setTimeout(run, 400);
    },
    [activeSite?.id, prefsReadySiteId],
  );

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, []);

  const onChange = useCallback(
    (patch: Partial<PositionCheckFormState>) => {
      setForm((prev) => {
        const next = { ...prev, ...patch };
        persistForm(next);
        return next;
      });
    },
    [persistForm],
  );

  const handleSelectSite = useCallback(
    (siteId: string) => {
      setActiveWordPressSiteId(siteId);
      autoCheckedSiteRef.current = null;
      setPrefsReadySiteId(null);
      setItems([]);
      setSummary(null);
      setResultView(null);
      setCheckedAt(null);
      setError(null);
    },
    [setActiveWordPressSiteId],
  );

  const runCheck = useCallback(
    async (nextForm: PositionCheckFormState) => {
      const runId = (runCheckSeqRef.current += 1);
      setBusy(true);
      setError(null);
      try {
        const data = await runPositionCheckSerp(nextForm);
        if (runId !== runCheckSeqRef.current) return;
        const rawItems = Array.isArray(data.items) ? data.items : [];
        if (rawItems.length === 0) {
          throw new Error("DataForSEO returned no SERP items.");
        }
        const normalized = normalizeSerpItems(
          rawItems,
          nextForm.highlightDomain,
          data.mapsRaw,
        );
        if (normalized.length === 0) {
          throw new Error("DataForSEO returned no SERP items.");
        }
        const nextSummary = buildPositionCheckSummary(
          normalized,
          data.se_results_count ?? 0,
          data.check_url ?? "",
        );
        setItems(normalized);
        setSummary(nextSummary);
        setResultView({
          keyword: nextForm.keyword.trim(),
          locationCity: nextForm.locationCity.trim(),
          locationRegion: nextForm.locationRegion.trim(),
        });
        setCheckedAt(data.checkedAt || new Date().toISOString());
        persistForm(nextForm, true);
      } catch (e) {
        if (runId !== runCheckSeqRef.current) return;
        const message = e instanceof Error ? e.message : "Position check failed.";
        setError(message);
        // Keep last successful SERP until the next Search succeeds.
      } finally {
        if (runId === runCheckSeqRef.current) setBusy(false);
      }
    },
    [persistForm],
  );

  const handleCheck = useCallback(async () => {
    if (busy) return;
    await runCheck(formRef.current);
  }, [busy, runCheck]);

  // One auto-run per site after prefs load. Never re-run on form typing.
  useEffect(() => {
    if (!activeSite?.id) return;
    if (prefsReadySiteId !== activeSite.id) return;
    if (autoCheckedSiteRef.current === activeSite.id) return;
    const f = formRef.current;
    if (!f.keyword.trim() || !f.highlightDomain.trim()) return;
    if (!f.locationCity.trim() || !f.locationRegion.trim() || !f.locationCountry.trim()) {
      return;
    }
    autoCheckedSiteRef.current = activeSite.id;
    void runCheck(f);
  }, [activeSite?.id, prefsReadySiteId, runCheck]);

  const handleSnapshot = useCallback(async () => {
    if (snapshotBusy || !canvasRef.current || items.length === 0) return;
    setSnapshotBusy(true);
    try {
      const dataUrl = await captureSerpCanvasPng(canvasRef.current);
      const safeKw = form.keyword.trim().replace(/[^\w]+/g, "-").slice(0, 40) || "serp";
      downloadDataUrl(dataUrl, `position-check-${safeKw}.png`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Snapshot failed.");
    } finally {
      setSnapshotBusy(false);
    }
  }, [snapshotBusy, items.length, form.keyword]);

  const googleVerifyUrl = useMemo(() => buildGoogleVerifySearchUrl(form), [form]);

  const handleOpenGoogleVerify = useCallback(() => {
    if (!googleVerifyUrl) return;
    window.open(googleVerifyUrl, "_blank", "noopener,noreferrer");
  }, [googleVerifyUrl]);

  const handleCopyJson = useCallback(async () => {
    const payload = {
      keyword: form.keyword,
      highlightDomain: form.highlightDomain,
      locationCity: form.locationCity,
      locationRegion: form.locationRegion,
      locationCountry: form.locationCountry,
      checkedAt,
      summary,
      items: items.map((i) => ({
        type: i.type,
        rank: i.rankGroup ?? i.rankAbsolute,
        title: i.title,
        url: i.url,
        isClientHit: i.isClientHit,
      })),
    };
    await navigator.clipboard.writeText(JSON.stringify(payload, null, 2));
  }, [
    form.keyword,
    form.highlightDomain,
    form.locationCity,
    form.locationRegion,
    form.locationCountry,
    checkedAt,
    summary,
    items,
  ]);

  const canvasKeyword = resultView?.keyword || form.keyword;
  const canvasLocationLabel = resultView
    ? shortLocationLabel(resultView.locationCity, resultView.locationRegion)
    : shortLocationLabel(form.locationCity, form.locationRegion);
  const organicRankLabel = formatRank(summary?.bestOrganicRank);
  const placesRankLabel = formatRank(summary?.bestLocalPackRank);
  const aiRankLabel = formatRank(summary?.bestAiOverviewRank);

  return (
    <>
      <StudioSplitShell
        dockNode={
          <PositionCheckLeftDock
            sites={sites}
            activeSiteId={activeWordPressSiteId}
            onSelectSite={handleSelectSite}
          />
        }
        main={
          <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-ui-field">
            <UniversalStudioHeader
              hideDetailsPortal
              band1Left={
                <div className="flex h-8 min-w-0 flex-1 items-center gap-2 overflow-hidden">
                  <PositionMetricWell
                    label="Organic"
                    value={organicRankLabel}
                    valueWidthClass="w-[2.75rem]"
                    busy={busy}
                    splashClass={METRIC_COUNT_SPLASH.organic}
                  />
                  <PositionMetricWell
                    label="Places"
                    value={placesRankLabel}
                    valueWidthClass="w-[2.75rem]"
                    busy={busy}
                    splashClass={METRIC_COUNT_SPLASH.places}
                  />
                  <PositionMetricWell
                    label="AI"
                    value={aiRankLabel}
                    valueWidthClass="w-[2.75rem]"
                    busy={busy}
                    splashClass={METRIC_COUNT_SPLASH.ai}
                  />
                </div>
              }
              titleActions={
                <>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span className="inline-flex">
                        <Button
                          type="button"
                          size="icon"
                          variant="tool"
                          icon={Settings}
                          aria-label="Parameters"
                          aria-pressed={settingsOpen}
                          className={cn(
                            PROPERTY_CANDY_ICON_SETTINGS,
                            settingsOpen && "bg-[#f5ff00]/30",
                          )}
                          onClick={() => setSettingsOpen((v) => !v)}
                        />
                      </span>
                    </TooltipTrigger>
                    <TooltipContent>Parameters</TooltipContent>
                  </Tooltip>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span className="inline-flex">
                        <Button
                          type="button"
                          size="icon"
                          variant="tool"
                          icon={Link2}
                          aria-label="Open Google first page"
                          className={PROPERTY_CANDY_ICON_SHARE}
                          disabled={!googleVerifyUrl || busy}
                          onClick={handleOpenGoogleVerify}
                        />
                      </span>
                    </TooltipTrigger>
                    <TooltipContent>
                      {googleVerifyUrl
                        ? "Open Google first page"
                        : "Set keyword and city in Parameters"}
                    </TooltipContent>
                  </Tooltip>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span className="inline-flex">
                        <Button
                          type="button"
                          size="icon"
                          variant="tool"
                          icon={Copy}
                          aria-label="Copy JSON"
                          className={PROPERTY_CANDY_ICON_SKILLS}
                          disabled={items.length === 0 || busy}
                          onClick={() => void handleCopyJson()}
                        />
                      </span>
                    </TooltipTrigger>
                    <TooltipContent>Copy JSON</TooltipContent>
                  </Tooltip>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span className="inline-flex">
                        <Button
                          type="button"
                          size="icon"
                          variant="tool"
                          icon={Camera}
                          aria-label="Snapshot"
                          className={cn(
                            PROPERTY_CANDY_ICON_MEETING,
                            snapshotBusy && "animate-meta-opt-breathe",
                          )}
                          disabled={items.length === 0 || snapshotBusy || busy}
                          onClick={() => void handleSnapshot()}
                        />
                      </span>
                    </TooltipTrigger>
                    <TooltipContent>Save SERP snapshot</TooltipContent>
                  </Tooltip>
                </>
              }
            />
            <PositionCheckSerpCanvas
              ref={canvasRef}
              keyword={canvasKeyword}
              locationLabel={canvasLocationLabel}
              items={items}
              summary={summary}
              busy={busy}
              error={error}
            />
          </div>
        }
      />
      <PositionCheckSettingsDock
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        form={form}
        onChange={onChange}
        onSearch={() => void handleCheck()}
        searchBusy={busy}
        site={activeSite}
      />
    </>
  );
}
