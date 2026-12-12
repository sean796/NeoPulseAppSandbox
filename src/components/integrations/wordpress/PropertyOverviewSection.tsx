import { useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { requestPressReleaseCompose } from "@/components/keyword-research/bulk/studio-editor-modes";
import { writeStoredBlogGeneratorSection } from "@/components/blog-generator/blog-generator-sections";
import { Pencil, Plug, Plus, Save, Settings, Sparkles, Trash2 } from "lucide-react";
import { runSemrushSafeFix } from "@/lib/semrush-safe-fix/semrush-safe-fix-api";
import { runPostsContentGapCheck } from "@/lib/posts-content-gap/posts-content-gap-api";
import { runEntitiesContentGapCheck } from "@/lib/entities-content-gap/entities-content-gap-api";
import { runEntitiesPackageFillJob } from "@/lib/entities-content-gap/entities-package-fill-job";
import { runMoneyPageInternalLinks } from "@/lib/money-page-internal-links/money-page-internal-links-api";
import { runEditorialContentAudit } from "@/lib/editorial-content-audit/editorial-content-audit-api";
import { runFactChecker } from "@/lib/fact-checker/fact-checker-api";
import { runHtmlProof } from "@/lib/html-proof/html-proof-api";
import { runOriginalityAuthority } from "@/lib/originality-authority/originality-authority-api";
import {
  auditCreatedPosts,
  formatAuditReceiptLines,
  runAiseoAudit,
} from "@/lib/aiseo-audit/aiseo-audit-api";
import type { PostCreatorUploadedPost } from "@/lib/post-creator/post-creator-agent-harness";
import type { WorkspaceTaskRunContext } from "@/lib/task-manager/types";
import { runCannibalizationAudit } from "@/lib/cannibalization-audit/cannibalization-audit-api";
import { runHunterDouglasSitemapOptimizer } from "@/lib/hunter-douglas-sitemap/hunter-douglas-sitemap-api";
import { siteUsesWindowTreatmentsSkill } from "@/lib/window-treatments-vertical/site-uses-window-treatments-skill";
import { runBlogIdeasStudioBackgroundJob } from "@/lib/bulk/blog-ideas-studio-background-job";
import { fetchAgentRun } from "@/lib/agent-runs-api";
import { isAgentRunCancelledLocally } from "@/lib/agent-runs/executor-cancellation";
import { taskIdForAgentRun, trackStartedAgentRun } from "@/lib/task-manager/adapt-agent-run";
import {
  getWorkspaceTask,
  dismissWorkspaceTask,
  patchWorkspaceTask,
  registerWorkspaceTask,
  startWorkspaceTask,
} from "@/lib/task-manager/runtime-store";
import { resolveSemrushProjectIdForSite } from "@/lib/semrush-project-id-defaults";
import { resolvePropertyClientLogoUrl } from "@/lib/integrations/client-site-logo";
import { resolveClientFromClientUrl } from "@/lib/properties/property-dashboard-slug";
import { useTeam } from "@/contexts/TeamContext";
import { useWordPressSites } from "@/hooks/use-wordpress-sites";
import { logger } from "@/lib/logger";
import { AgentRunsContext } from "@/contexts/agent-runs-react-context";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPortal,
  DialogTitle,
  Field,
  SelectField,
} from "@/ui";
import { ASSIGNABLE_SITE_AGENTS } from "@/lib/agent-library/agent-library-api";
import { openSkillsLibrary } from "@/lib/open-skills-library";
import type { WordPressSite } from "../types";
import { propertyHostingLabel } from "./property-profile-view-model";
import { MasterInstructionsSection } from "./MasterInstructionsSection";
import { PropertyClientReport } from "./PropertyClientReport";
import { PropertySideDrawer } from "./PropertySideDrawer";
import { ProfileCountrySearchSelect, ProfileLocationSelect } from "./ProfileServiceAreaFields";
import { SkillRunClockButton } from "./SkillRunClockButton";
import type { SkillRunSchedule } from "@/lib/skill-run-schedule";
import {
  buildSiteAdditionalLocationsPatch,
  buildSiteLocationsPatch,
  readSiteAdditionalLocations,
  readSiteLocationsList,
  readSiteServiceCity,
  readSiteServiceCountry,
  readSiteServiceState,
} from "@/lib/wordpress-api/site-service-area";
import {
  buildSiteLocalKeywordsPatch,
  readSiteLocalKeywords,
  type SiteLocalKeyword,
} from "@/lib/wordpress-api/site-local-keywords";
import { persistGbpLocationIdInput } from "@/lib/gbp/normalize-gbp-location-id";
import {
  inferServiceCountry,
  isServiceCountry,
  nextStateForCountry,
  regionPlaceholder,
  serviceRegionOptions,
} from "@/lib/keyword-location-utils";
import { cn } from "@/lib/utils";
import {
  editorialContentPackageShortLabelForSite,
  resolveEditorialContentPackageForSite,
} from "@/lib/editorial-content-package";
import { clientVerticalLabels, readSiteBenchmarkCustomTag } from "@/lib/vertical-benchmark/client-tag-from-site";
import {
  PROPERTIES_OVERVIEW_CHIP_DOT_LITE_CLASS,
  PROPERTIES_OVERVIEW_CHIP_DOT_MUTED_CLASS,
  PROPERTIES_OVERVIEW_CHIP_DOT_OK_CLASS,
  PROPERTIES_OVERVIEW_DL_CLASS,
  PROPERTIES_OVERVIEW_DL_LABEL_CLASS,
  PROPERTIES_OVERVIEW_DL_ROW_CLASS,
  PROPERTIES_OVERVIEW_DL_VALUE_CLASS,
  PROPERTIES_OVERVIEW_IDENTITY_CLASS,
  PROPERTIES_OVERVIEW_PACKAGE_BADGE_CLASS,
  PROPERTIES_OVERVIEW_PANEL_CLASS,
  PROPERTIES_OVERVIEW_PANEL_TITLE_CLASS,
  PROPERTIES_OVERVIEW_PROFILE_EMPTY_CLASS,
  PROPERTIES_OVERVIEW_STACK_CLASS,
} from "./wordpress-properties-surfaces";

export type PropertyOverviewSectionProps = {
  site: WordPressSite;
  onPatchSite?: (siteId: string, patch: Partial<WordPressSite>) => void;
  /** Settings sitemap row. Same setter as the sitemap list. */
  onSetEntitySitemap?: (sitemapUrl: string) => void;
  /** Kept for callers. Edits happen on this screen. */
  onOpenSettingsProfile?: () => void;
  settingsPanel?: ReactNode;
  sitemapPanel?: ReactNode;
  /** Single Studio Edit pencil controls every field on this screen. */
  editing?: boolean;
  onToggleEditing?: () => void;
  onSaveProperty?: () => void;
  onDeleteProperty?: () => void;
  /** Keep form logo-box theme aligned when overview swatches patch the live site. */
  onLogoBoxThemeChange?: (theme: "black" | "white") => void;
  /** Dashboard editorial month (`YYYY-MM`) for content gap checks. */
  editorialSelectedMonthKey?: string;
};

function isSelectMenuTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(
    target.closest("[role='listbox']") ||
      target.closest("[data-radix-popper-content-wrapper]"),
  );
}

function sitemapOptionLabel(url: string): string {
  try {
    const path = new URL(url).pathname.split("/").filter(Boolean).pop() ?? url;
    return path.replace(/\.xml$/i, "") || url;
  } catch {
    return url;
  }
}

function PanelHeading({ title, end }: { title: string; end?: ReactNode }) {
  return (
    <div className="flex h-8 shrink-0 items-center">
      <h2 className={PROPERTIES_OVERVIEW_PANEL_TITLE_CLASS}>{title}</h2>
      {end}
    </div>
  );
}

function siteHostname(site: WordPressSite): string {
  try {
    return new URL(site.siteUrl?.trim() ?? "").hostname.replace(/^www\./, "");
  } catch {
    return site.siteUrl?.trim() || "";
  }
}

/** Fade text/controls only (edit toggle + client select). Pill chrome stays put. */
function FadeText({
  fadeKey,
  className,
  children,
}: {
  fadeKey: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div key={fadeKey} className={cn("properties-overview-edit-fade min-w-0", className)}>
      {children}
    </div>
  );
}

/** Display GBP as the numeric id, never the business.google.com URL. */
function gbpDisplayId(raw: string): string {
  const value = raw.trim();
  if (!value) return "";
  if (/^\d+$/.test(value)) return value;
  const fromPath = value.match(/business\.google\.com\/n\/(\d+)/i);
  if (fromPath?.[1]) return fromPath[1];
  const fromFid = value.match(/[?&]fid=(\d+)/i);
  if (fromFid?.[1]) return fromFid[1];
  const fromLocations = value.match(/locations\/(\d+)/i);
  if (fromLocations?.[1]) return fromLocations[1];
  const digits = value.match(/\d{6,}/);
  return digits?.[0] ?? value;
}

/** Same grey icon chrome as import/export; flex-1 so four share the badge width. */
const PROFILE_ACTION_BTN_CLASS =
  "inline-flex h-full min-h-0 min-w-0 flex-1 items-center justify-center rounded-none border border-white/10 bg-ui-field px-0 text-foreground shadow-none hover:bg-ui-field-hover disabled:opacity-50";

/** Inline edit controls on the right; fixed height so pills do not shift. */
const VALUE_EDIT_WRAP_CLASS =
  "flex h-8 min-w-0 flex-1 items-center justify-end gap-1.5 overflow-hidden [&_input]:min-w-0 [&_input]:flex-1 [&_input]:bg-black [&_input]:text-right [&_input]:text-white [&_button]:shrink-0";

/** Off / Auto / Run segment inside a black overview pill. Green + black text on hover only. */
const ASSIGNED_AGENT_MODE_BTN_CLASS = cn(
  "inline-flex h-8 min-w-[3.25rem] shrink-0 items-center justify-center px-3 text-base font-medium text-muted-foreground",
  "hover:bg-primary hover:text-black",
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
  "disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-muted-foreground",
  "data-[active=true]:bg-white/10 data-[active=true]:text-white",
);

function IntegrationRow({
  fadeKey,
  label,
  value,
  title,
  children,
}: {
  fadeKey: string;
  label: string;
  value?: string;
  title?: string;
  children?: ReactNode;
}) {
  const empty = !children && !value;
  return (
    <div
      className={cn(
        PROPERTIES_OVERVIEW_DL_ROW_CLASS,
        "h-11 max-h-11 min-h-11 w-full items-center overflow-hidden py-1",
      )}
    >
      <dt
        className={PROPERTIES_OVERVIEW_DL_LABEL_CLASS}
        style={{ color: "#ffffff", WebkitTextFillColor: "#ffffff" }}
      >
        {label}
      </dt>
      <dd
        className={cn(
          "flex h-8 min-w-0 flex-1 items-center justify-end overflow-hidden",
          empty ? PROPERTIES_OVERVIEW_PROFILE_EMPTY_CLASS : PROPERTIES_OVERVIEW_DL_VALUE_CLASS,
        )}
        title={empty || children ? undefined : title || value}
        style={{ color: "#ffffff", WebkitTextFillColor: "#ffffff" }}
      >
        <FadeText fadeKey={fadeKey} className="flex h-8 min-w-0 w-full flex-1 items-center justify-end">
          {children ? (
            <div className={VALUE_EDIT_WRAP_CLASS}>{children}</div>
          ) : (
            <span className="min-w-0 truncate text-right">{empty ? "Not set" : value}</span>
          )}
        </FadeText>
      </dd>
    </div>
  );
}

function locationOptionLabel(loc: { id: string; city?: string; state?: string; name?: string }): string {
  const city = loc.city?.trim() ?? "";
  const state = loc.state?.trim() ?? "";
  if (city && state) return `${city}, ${state}`;
  return city || state || loc.name?.trim() || loc.id;
}

function profileLocationSummary(city: string, state: string, extraCount: number): string {
  const place = [city.trim(), state.trim()].filter(Boolean).join(", ");
  if (!place) return "";
  return extraCount > 0 ? `${place} (+${extraCount})` : place;
}

export function PropertyOverviewSection({
  site,
  onPatchSite,
  onSetEntitySitemap,
  editing = false,
  onToggleEditing,
  onSaveProperty: _onSaveProperty,
  onDeleteProperty,
  onLogoBoxThemeChange,
  editorialSelectedMonthKey,
}: PropertyOverviewSectionProps) {
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [integrationsOpen, setIntegrationsOpen] = useState(false);
  const [skillsOpen, setSkillsOpen] = useState(false);
  const [editingIntegration, setEditingIntegration] = useState<"ga4" | "ads" | "gbp" | "semrush" | null>(null);
  const { activeTeam } = useTeam();
  const { sites } = useWordPressSites();
  const location = useLocation();
  const navigate = useNavigate();
  const agentRuns = useContext(AgentRunsContext);
  /** Every skill Run uses the client URL (`/dashboard/{slug}`), not the header connected site. */
  const clientFromUrl = useMemo(
    () => resolveClientFromClientUrl(location.pathname, sites),
    [location.pathname, sites],
  );
  const ga4 = site.ga4PropertyId?.trim() ?? "";
  const ads = site.googleAdsCustomerId?.trim() ?? "";
  const gbpRaw = site.gbpLocationId?.trim() ?? "";
  const gbp = gbpDisplayId(gbpRaw);
  const semrush = (site.semrushSiteAuditProjectId ?? site.semrushPositionTrackingProjectId)?.trim() ?? "";
  const editorialTier = editorialContentPackageShortLabelForSite(site);
  const verticalValue = readSiteBenchmarkCustomTag(site);
  const verticalOptions = useMemo(() => {
    const labels = clientVerticalLabels(sites);
    if (
      verticalValue &&
      !labels.some((label) => label.toLocaleLowerCase() === verticalValue.toLocaleLowerCase())
    ) {
      return [...labels, verticalValue].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
    }
    return labels;
  }, [sites, verticalValue]);
  const editorialPackage = resolveEditorialContentPackageForSite(site);
  const wpEngineAccountId = site.wpEngineAccountId?.trim() ?? "";
  const primaryKeyword = site.primaryLocalKeyword?.trim() ?? "";
  const serviceCountry = readSiteServiceCountry(site);
  const logoUrl = resolvePropertyClientLogoUrl(site.id, site.clientLogoUrl);
  const siteLocations = readSiteLocationsList(site);
  const additionalLocations = readSiteAdditionalLocations(site);
  const localKeywords = readSiteLocalKeywords(site);
  const sitemapUrls =
    site.sitemaps?.type === "index"
      ? (site.sitemaps.childSitemaps ?? [])
      : (site.sitemaps?.urls ?? []);
  const semrushKey: "semrushSiteAuditProjectId" | "semrushPositionTrackingProjectId" =
    site.semrushSiteAuditProjectId?.trim() || !site.semrushPositionTrackingProjectId?.trim()
      ? "semrushSiteAuditProjectId"
      : "semrushPositionTrackingProjectId";

  const [nameDraft, setNameDraft] = useState(site.name);
  const [logoDraft, setLogoDraft] = useState(logoUrl);
  const [keywordRows, setKeywordRows] = useState<SiteLocalKeyword[]>(() => readSiteLocalKeywords(site));
  const [cityDraft, setCityDraft] = useState(readSiteServiceCity(site));
  const [stateDraft, setStateDraft] = useState(readSiteServiceState(site));
  const [countryDraft, setCountryDraft] = useState(serviceCountry);
  const [extraLocationRows, setExtraLocationRows] = useState(() =>
    readSiteAdditionalLocations(site).map((loc, idx) => ({
      id: loc.id || `loc-${site.id}-extra-${idx + 1}`,
      city: loc.city ?? "",
      state: loc.state ?? "",
      country: loc.country?.trim() || serviceCountry,
    })),
  );
  const [ga4Draft, setGa4Draft] = useState(ga4);
  const [adsDraft, setAdsDraft] = useState(ads);
  const [gbpDraft, setGbpDraft] = useState(gbpRaw);
  const [semrushDraft, setSemrushDraft] = useState(semrush);
  const [usernameDraft, setUsernameDraft] = useState(site.username ?? "");
  const [passwordDraft, setPasswordDraft] = useState(site.appPassword ?? "");
  const [verticalDraft, setVerticalDraft] = useState(verticalValue);
  const [logoThemeDraft, setLogoThemeDraft] = useState<"black" | "white">(
    site.clientLogoBoxTheme === "white" ? "white" : "black",
  );
  const [assignedAgentIdsDraft, setAssignedAgentIdsDraft] = useState<string[]>(
    () => [...(site.assignedAgentIds ?? [])],
  );
  const [skillSchedulesDraft, setSkillSchedulesDraft] = useState(
    () => ({ ...(site.skillSchedules ?? {}) }),
  );
  const savedEntitySitemap =
    site.entitySitemapUrl && sitemapUrls.includes(site.entitySitemapUrl)
      ? site.entitySitemapUrl
      : "";
  const [sitemapPick, setSitemapPick] = useState(savedEntitySitemap);
  const wasEditingRef = useRef(false);
  /** Keep the open menu on a real child sitemap. Fall back to the saved entity sitemap. */
  const sitemapValue = sitemapUrls.includes(sitemapPick) ? sitemapPick : savedEntitySitemap;
  if (sitemapPick !== sitemapValue) {
    setSitemapPick(sitemapValue);
  }

  const seedDraftsFromSite = () => {
    setNameDraft(site.name);
    setLogoDraft(site.clientLogoUrl?.trim() ?? "");
    setLogoThemeDraft(site.clientLogoBoxTheme === "white" ? "white" : "black");
    setKeywordRows(readSiteLocalKeywords(site));
    setCityDraft(readSiteServiceCity(site));
    setStateDraft(readSiteServiceState(site));
    setCountryDraft(readSiteServiceCountry(site));
    setExtraLocationRows(
      readSiteAdditionalLocations(site).map((loc, idx) => ({
        id: loc.id || `loc-${site.id}-extra-${idx + 1}`,
        city: loc.city ?? "",
        state: loc.state ?? "",
        country: loc.country?.trim() || readSiteServiceCountry(site),
      })),
    );
    setGa4Draft(site.ga4PropertyId?.trim() ?? "");
    setAdsDraft(site.googleAdsCustomerId?.trim() ?? "");
    setGbpDraft(site.gbpLocationId?.trim() ?? "");
    setSemrushDraft(
      (site.semrushSiteAuditProjectId ?? site.semrushPositionTrackingProjectId)?.trim() ?? "",
    );
    setUsernameDraft(site.username ?? "");
    setPasswordDraft(site.appPassword ?? "");
    setVerticalDraft(readSiteBenchmarkCustomTag(site));
    setAssignedAgentIdsDraft([...(site.assignedAgentIds ?? [])]);
    setSkillSchedulesDraft({ ...(site.skillSchedules ?? {}) });
  };

  const persistOverviewDrafts = () => {
    if (!onPatchSite) return;
    const name = nameDraft.trim();
    const nextLogo = logoDraft.trim();
    const gbpNext = persistGbpLocationIdInput(gbpDraft);
    const primaryLocPatch = buildSiteLocationsPatch(site, cityDraft, stateDraft, countryDraft);
    const extraPatch = buildSiteAdditionalLocationsPatch(
      { ...site, ...primaryLocPatch },
      extraLocationRows,
    );
    const keywordAfterLoc = buildSiteLocalKeywordsPatch(
      { ...site, ...extraPatch },
      keywordRows,
    );
    const vertical = verticalDraft.trim();
    onPatchSite(site.id, {
      ...(name ? { name } : {}),
      username: usernameDraft,
      appPassword: passwordDraft,
      clientLogoUrl: nextLogo || undefined,
      clientLogoSource: nextLogo ? "manual" : undefined,
      clientLogoFetchedAt: nextLogo ? Date.now() : undefined,
      clientLogoBoxTheme: logoThemeDraft,
      ga4PropertyId: ga4Draft.trim() || undefined,
      googleAdsCustomerId: adsDraft.trim() || undefined,
      gbpLocationId: gbpNext || undefined,
      [semrushKey]: semrushDraft.trim() || undefined,
      benchmarkCustomTag: vertical || undefined,
      assignedAgentIds: assignedAgentIdsDraft,
      skillSchedules: skillSchedulesDraft,
      ...primaryLocPatch,
      ...extraPatch,
      ...keywordAfterLoc,
    });
    onLogoBoxThemeChange?.(logoThemeDraft);
  };

  const pollStartedRun = async (runId: number, title = "Agent run", kind = "agent_run") => {
    if (!activeTeam?.id) return null;
    const teamId = activeTeam.id;
    const taskId = taskIdForAgentRun(runId);
    if (!getWorkspaceTask(taskId)) {
      registerWorkspaceTask({
        id: taskId,
        title,
        kind,
        siteId: clientFromUrl?.id,
        href: location.pathname,
        agentRunId: runId,
      });
    }
    logger.start(`[${title}] Polling server run #${runId}`, {
      teamId,
      site: clientFromUrl?.name ?? clientFromUrl?.siteUrl,
    });
    let latest = null;
    let loggedStepCount = 0;
    for (let attempt = 0; attempt < 90; attempt += 1) {
      if (isAgentRunCancelledLocally(runId, teamId)) {
        logger.warn(`[${title}] Run #${runId} cancelled locally`);
        break;
      }
      const run = await fetchAgentRun(teamId, runId);
      if (isAgentRunCancelledLocally(runId, teamId) || !run) {
        break;
      }
      latest = run;
      trackStartedAgentRun(run);
      const steps = Array.isArray(run.steps) ? run.steps : [];
      if (steps.length > loggedStepCount) {
        for (const s of steps.slice(loggedStepCount)) {
          const line = `[${title}] #${runId} (${s.status}): ${s.label}`;
          if (s.status === "error") logger.error(line);
          else logger.info(line);
        }
        loggedStepCount = steps.length;
      }
      if (
        run &&
        (run.status === "done" || run.status === "failed" || run.status === "cancelled")
      ) {
        if (run.status === "failed") {
          logger.error(`[${title}] Run #${runId} failed: ${run.errorMessage || "Unknown error"}`, run);
        } else if (run.status === "done") {
          logger.success(`[${title}] Run #${runId} done`, run.result ?? {});
        } else {
          logger.warn(`[${title}] Run #${runId} ${run.status}`);
        }
        break;
      }
      await new Promise((resolve) => window.setTimeout(resolve, 2000));
    }
    void agentRuns?.refreshRuns();
    return latest;
  };

  const startSafeFix = () => {
    const client = clientFromUrl;
    if (!client) {
      throw new Error("Unknown client URL. Open a client profile to run this skill.");
    }
    logger.start(`[Semrush Safe Fix] Starting for ${client.name}`, {
      siteId: client.id,
      siteUrl: client.siteUrl,
      teamId: activeTeam?.id,
    });
    void runSemrushSafeFix({
      siteId: client.id,
      siteName: client.name,
      siteUrl: client.siteUrl,
      semrushSiteAuditProjectId: resolveSemrushProjectIdForSite(client),
      teamId: activeTeam?.id,
    })
      .then(async (result) => {
        if (!result.ok || !result.runId) {
          const message = result.error?.trim() || "Semrush Safe Fix failed to start.";
          logger.error(`[Semrush Safe Fix] Failed to start: ${message}`, result);
          const task = registerWorkspaceTask({
            title: "Semrush Safe Fix",
            kind: "semrush_safe_fix",
            siteId: client.id,
            href: location.pathname,
          });
          patchWorkspaceTask(task.id, {
            status: "error",
            errorMessage: message,
            step: "Failed",
          });
          return;
        }
        await pollStartedRun(result.runId, "Semrush Safe Fix", "semrush_safe_fix");
      })
      .catch((err: unknown) => {
        const message =
          err instanceof Error && err.message.trim()
            ? err.message.trim()
            : "Semrush Safe Fix request failed.";
        logger.error(`[Semrush Safe Fix] Error: ${message}`, err);
        const task = registerWorkspaceTask({
          title: "Semrush Safe Fix",
          kind: "semrush_safe_fix",
          siteId: client.id,
          href: location.pathname,
        });
        patchWorkspaceTask(task.id, {
          status: "error",
          errorMessage: message,
          step: "Failed",
        });
      });
  };

  const auditCreatedPages = async (
    ctx: WorkspaceTaskRunContext,
    client: WordPressSite,
    createdLabel: string,
    urls: string[],
    uploadedPosts: PostCreatorUploadedPost[],
  ) => {
    ctx.patch({ progress: 99, step: `${createdLabel}. Running AISEO audit`, logLines: urls });
    const audit = await auditCreatedPosts({
      site: client,
      teamId: activeTeam?.id,
      posts: uploadedPosts.map((p) => ({ postId: p.postId, url: p.url, title: p.title })),
      signal: ctx.signal,
    });
    ctx.patch({
      step: `${createdLabel}. AISEO audit ${audit.error ? "failed" : "done"}`,
      logLines: formatAuditReceiptLines(audit),
    });
    if (audit.error) throw new Error(audit.error);
  };

  const startPostsContentGap = () => {
    const client = clientFromUrl;
    if (!client) {
      throw new Error("Unknown client URL. Open a client profile to run this skill.");
    }
    logger.start(`[Posts content gap check] Starting for ${client.name}`, {
      siteId: client.id,
      siteUrl: client.siteUrl,
      teamId: activeTeam?.id,
    });
    void runPostsContentGapCheck({
      siteId: client.id,
      siteName: client.name,
      siteUrl: client.siteUrl,
      teamId: activeTeam?.id,
      month: editorialSelectedMonthKey?.trim() || undefined,
    })
      .then(async (result) => {
        if (!result.ok || !result.runId) {
          const message = result.error?.trim() || "Posts content gap check failed to start.";
          logger.error(`[Posts content gap check] Failed to start: ${message}`, result);
          const task = registerWorkspaceTask({
            title: "Posts content gap check",
            kind: "posts_content_gap_check",
            siteId: client.id,
            href: location.pathname,
          });
          patchWorkspaceTask(task.id, {
            status: "error",
            errorMessage: message,
            step: "Failed",
          });
          return;
        }
        const run = await pollStartedRun(
          result.runId,
          "Posts content gap check",
          "posts_content_gap_check",
        );
        if (!run || run.status === "failed" || run.status === "cancelled") {
          return;
        }
        const gapResult = run.result as { goalMet?: boolean; gap?: number; postCount?: number } | undefined;
        const postCount = Number(gapResult?.postCount ?? gapResult?.gap ?? 0);
        if (gapResult?.goalMet === true || postCount < 1) {
          logger.info(`[Posts content gap check] Target met for ${client.name} (gap: ${postCount})`);
          return;
        }
        logger.start(`[Posts content gap check] Starting Creator Studio for ${postCount} post(s) on ${client.name}`);
        await startWorkspaceTask({
          title: "Creator Studio",
          kind: "blog_ideas_studio",
          siteId: client.id,
          href: location.pathname,
          run: async (ctx) => {
            const result = await runBlogIdeasStudioBackgroundJob({
              site: client,
              postCount,
              signal: ctx.signal,
              onProgress: (step, progress) => {
                ctx.patch({ step, progress });
              },
            });
            if (result.created < postCount) {
              throw new Error(
                `Blog Ideas Studio created ${result.created}/${postCount} posts.`,
              );
            }
            await auditCreatedPages(
              ctx,
              client,
              `Created ${result.created} post${result.created === 1 ? "" : "s"}`,
              result.urls,
              result.uploadedPosts ?? [],
            );
          },
        });
      })
      .catch((err: unknown) => {
        const message =
          err instanceof Error && err.message.trim()
            ? err.message.trim()
            : "Posts content gap check request failed.";
        logger.error(`[Posts content gap check] Error: ${message}`, err);
        const task = registerWorkspaceTask({
          title: "Posts content gap check",
          kind: "posts_content_gap_check",
          siteId: client.id,
          href: location.pathname,
        });
        patchWorkspaceTask(task.id, {
          status: "error",
          errorMessage: message,
          step: "Failed",
        });
      });
  };

  const startEntitiesContentGap = () => {
    const client = clientFromUrl;
    if (!client) {
      throw new Error("Unknown client URL. Open a client profile to run this skill.");
    }
    logger.start(`[Entities content gap check] Starting for ${client.name}`, {
      siteId: client.id,
      siteUrl: client.siteUrl,
      teamId: activeTeam?.id,
    });
    void runEntitiesContentGapCheck({
      siteId: client.id,
      siteName: client.name,
      siteUrl: client.siteUrl,
      teamId: activeTeam?.id,
      month: editorialSelectedMonthKey?.trim() || undefined,
    })
      .then(async (result) => {
        if (!result.ok || !result.runId) {
          const message = result.error?.trim() || "Entities content gap check failed to start.";
          logger.error(`[Entities content gap check] Failed to start: ${message}`, result);
          const task = registerWorkspaceTask({
            title: "Entities content gap check",
            kind: "entities_content_gap_check",
            siteId: client.id,
            href: location.pathname,
          });
          patchWorkspaceTask(task.id, {
            status: "error",
            errorMessage: message,
            step: "Failed",
          });
          return;
        }
        const run = await pollStartedRun(
          result.runId,
          "Entities content gap check",
          "entities_content_gap_check",
        );
        if (!run) {
          logger.error(`[Entities content gap check] Run #${result.runId} was not found`);
          const task = registerWorkspaceTask({
            title: "Entities content gap check",
            kind: "entities_content_gap_check",
            siteId: client.id,
            href: location.pathname,
            agentRunId: result.runId,
          });
          patchWorkspaceTask(task.id, {
            status: "error",
            errorMessage: "Entities content gap check run was not found.",
            step: "Failed",
          });
          return;
        }
        if (run.status === "failed" || run.status === "cancelled") {
          return;
        }
        const gapResult = run.result as {
          goalMet?: boolean;
          gap?: number;
          entityPageCount?: number;
          count?: { publishTimeHint?: string };
        } | undefined;
        const entityPageCount = Number(gapResult?.entityPageCount ?? gapResult?.gap ?? 0);
        if (gapResult?.goalMet === true || entityPageCount < 1) {
          logger.info(`[Entities content gap check] Target met for ${client.name} (gap: ${entityPageCount})`);
          return;
        }
        logger.start(
          `[Entities content gap check] Starting package fill for ${entityPageCount} page(s) on ${client.name}`,
        );
        const publishTime = gapResult?.count?.publishTimeHint;
        await startWorkspaceTask({
          title: "Entities package fill",
          kind: "entities_content_gap_check",
          siteId: client.id,
          href: location.pathname,
          run: async (ctx) => {
            const fill = await runEntitiesPackageFillJob({
              site: client,
              entityPageCount,
              publishTime,
              signal: ctx.signal,
              onProgress: (step, progress) => {
                ctx.patch({ step, progress });
              },
            });
            await auditCreatedPages(
              ctx,
              client,
              `Created ${fill.created} service-area page${fill.created === 1 ? "" : "s"}`,
              fill.urls,
              fill.uploadedPosts,
            );
          },
        });
      })
      .catch((err: unknown) => {
        const message =
          err instanceof Error && err.message.trim()
            ? err.message.trim()
            : "Entities content gap check request failed.";
        logger.error(`[Entities content gap check] Error: ${message}`, err);
        const task = registerWorkspaceTask({
          title: "Entities content gap check",
          kind: "entities_content_gap_check",
          siteId: client.id,
          href: location.pathname,
        });
        patchWorkspaceTask(task.id, {
          status: "error",
          errorMessage: message,
          step: "Failed",
        });
      });
  };

  const startMoneyPageInternalLinks = () => {
    const client = clientFromUrl;
    if (!client) {
      throw new Error("Unknown client URL. Open a client profile to run this skill.");
    }
    logger.start(`[Money page internal links] Starting for ${client.name}`, {
      siteId: client.id,
      siteUrl: client.siteUrl,
      teamId: activeTeam?.id,
    });
    void runMoneyPageInternalLinks({
      siteId: client.id,
      siteName: client.name,
      siteUrl: client.siteUrl,
      teamId: activeTeam?.id,
    })
      .then(async (result) => {
        if (!result.ok || !result.runId) {
          const message = result.error?.trim() || "Money page internal links failed to start.";
          logger.error(`[Money page internal links] Failed to start: ${message}`, result);
          const task = registerWorkspaceTask({
            title: "Money page internal links",
            kind: "money_page_internal_links",
            siteId: client.id,
            href: location.pathname,
          });
          patchWorkspaceTask(task.id, {
            status: "error",
            errorMessage: message,
            step: "Failed",
          });
          return;
        }
        const run = await pollStartedRun(
          result.runId,
          "Money page internal links",
          "money_page_internal_links",
        );
        if (!run) {
          logger.error(`[Money page internal links] Run #${result.runId} was not found`);
          const task = registerWorkspaceTask({
            title: "Money page internal links",
            kind: "money_page_internal_links",
            siteId: client.id,
            href: location.pathname,
            agentRunId: result.runId,
          });
          patchWorkspaceTask(task.id, {
            status: "error",
            errorMessage: "Money page internal links run was not found.",
            step: "Failed",
          });
        }
      })
      .catch((err: unknown) => {
        const message =
          err instanceof Error && err.message.trim()
            ? err.message.trim()
            : "Money page internal links request failed.";
        logger.error(`[Money page internal links] Error: ${message}`, err);
        const task = registerWorkspaceTask({
          title: "Money page internal links",
          kind: "money_page_internal_links",
          siteId: client.id,
          href: location.pathname,
        });
        patchWorkspaceTask(task.id, {
          status: "error",
          errorMessage: message,
          step: "Failed",
        });
      });
  };

  const startEditorialContentAudit = () => {
    const client = clientFromUrl;
    if (!client) {
      throw new Error("Unknown client URL. Open a client profile to run this skill.");
    }
    logger.start(`[Editorial content audit] Starting for ${client.name}`, {
      siteId: client.id,
      siteUrl: client.siteUrl,
      teamId: activeTeam?.id,
    });
    void runEditorialContentAudit({
      siteId: client.id,
      siteName: client.name,
      siteUrl: client.siteUrl,
      teamId: activeTeam?.id,
      site: client,
    })
      .then(async (result) => {
        if (!result.ok || !result.runId) {
          const message = result.error?.trim() || "Editorial content audit failed to start.";
          logger.error(`[Editorial content audit] Failed to start: ${message}`, result);
          const task = registerWorkspaceTask({
            title: "Editorial content audit",
            kind: "editorial_content_audit",
            siteId: client.id,
            href: location.pathname,
          });
          patchWorkspaceTask(task.id, {
            status: "error",
            errorMessage: message,
            step: "Failed",
          });
          return;
        }
        const run = await pollStartedRun(
          result.runId,
          "Editorial content audit",
          "editorial_content_audit",
        );
        if (!run) {
          logger.error(`[Editorial content audit] Run #${result.runId} was not found`);
          const task = registerWorkspaceTask({
            title: "Editorial content audit",
            kind: "editorial_content_audit",
            siteId: client.id,
            href: location.pathname,
            agentRunId: result.runId,
          });
          patchWorkspaceTask(task.id, {
            status: "error",
            errorMessage: "Editorial content audit run was not found.",
            step: "Failed",
          });
        }
      })
      .catch((err: unknown) => {
        const message =
          err instanceof Error && err.message.trim()
            ? err.message.trim()
            : "Editorial content audit request failed.";
        logger.error(`[Editorial content audit] Error: ${message}`, err);
        const task = registerWorkspaceTask({
          title: "Editorial content audit",
          kind: "editorial_content_audit",
          siteId: client.id,
          href: location.pathname,
        });
        patchWorkspaceTask(task.id, {
          status: "error",
          errorMessage: message,
          step: "Failed",
        });
      });
  };

  const startFactChecker = () => {
    const client = clientFromUrl;
    if (!client) {
      throw new Error("Unknown client URL. Open a client profile to run this skill.");
    }
    logger.start(`[Fact Checker] Starting for ${client.name}`, {
      siteId: client.id,
      siteUrl: client.siteUrl,
      teamId: activeTeam?.id,
    });
    void runFactChecker({
      siteId: client.id,
      siteName: client.name,
      siteUrl: client.siteUrl,
      teamId: activeTeam?.id,
      site: client,
    })
      .then(async (result) => {
        if (!result.ok || !result.runId) {
          const message = result.error?.trim() || "Fact Checker failed to start.";
          logger.error(`[Fact Checker] Failed to start: ${message}`, result);
          const task = registerWorkspaceTask({
            title: "Fact Checker",
            kind: "fact_checker",
            siteId: client.id,
            href: location.pathname,
          });
          patchWorkspaceTask(task.id, {
            status: "error",
            errorMessage: message,
            step: "Failed",
          });
          return;
        }
        const run = await pollStartedRun(result.runId, "Fact Checker", "fact_checker");
        if (!run) {
          logger.error(`[Fact Checker] Run #${result.runId} was not found`);
          const task = registerWorkspaceTask({
            title: "Fact Checker",
            kind: "fact_checker",
            siteId: client.id,
            href: location.pathname,
            agentRunId: result.runId,
          });
          patchWorkspaceTask(task.id, {
            status: "error",
            errorMessage: "Fact Checker run was not found.",
            step: "Failed",
          });
        }
      })
      .catch((err: unknown) => {
        const message =
          err instanceof Error && err.message.trim()
            ? err.message.trim()
            : "Fact Checker request failed.";
        logger.error(`[Fact Checker] Error: ${message}`, err);
        const task = registerWorkspaceTask({
          title: "Fact Checker",
          kind: "fact_checker",
          siteId: client.id,
          href: location.pathname,
        });
        patchWorkspaceTask(task.id, {
          status: "error",
          errorMessage: message,
          step: "Failed",
        });
      });
  };

  const startHtmlProof = () => {
    const client = clientFromUrl;
    if (!client) {
      throw new Error("Unknown client URL. Open a client profile to run this skill.");
    }
    logger.start(`[HTML Proof] Starting for ${client.name}`, {
      siteId: client.id,
      siteUrl: client.siteUrl,
      teamId: activeTeam?.id,
    });
    const pending = registerWorkspaceTask({
      title: "HTML Proof",
      kind: "html_proof",
      siteId: client.id,
      href: location.pathname,
    });
    patchWorkspaceTask(pending.id, { status: "running", step: "Started" });
    void runHtmlProof({
      siteId: client.id,
      siteName: client.name,
      siteUrl: client.siteUrl,
      teamId: activeTeam?.id,
      site: client,
    })
      .then(async (result) => {
        dismissWorkspaceTask(pending.id);
        if (!result.ok || !result.runId) {
          const message = result.error?.trim() || "HTML Proof failed to start.";
          logger.error(`[HTML Proof] Failed to start: ${message}`, result);
          const task = registerWorkspaceTask({
            title: "HTML Proof",
            kind: "html_proof",
            siteId: client.id,
            href: location.pathname,
          });
          patchWorkspaceTask(task.id, {
            status: "error",
            errorMessage: message,
            step: "Failed",
          });
          return;
        }
        const run = await pollStartedRun(result.runId, "HTML Proof", "html_proof");
        if (!run) {
          logger.error(`[HTML Proof] Run #${result.runId} was not found`);
          const task = registerWorkspaceTask({
            title: "HTML Proof",
            kind: "html_proof",
            siteId: client.id,
            href: location.pathname,
            agentRunId: result.runId,
          });
          patchWorkspaceTask(task.id, {
            status: "error",
            errorMessage: "HTML Proof run was not found.",
            step: "Failed",
          });
        }
      })
      .catch((err: unknown) => {
        dismissWorkspaceTask(pending.id);
        const message =
          err instanceof Error && err.message.trim()
            ? err.message.trim()
            : "HTML Proof request failed.";
        logger.error(`[HTML Proof] Error: ${message}`, err);
        const task = registerWorkspaceTask({
          title: "HTML Proof",
          kind: "html_proof",
          siteId: client.id,
          href: location.pathname,
        });
        patchWorkspaceTask(task.id, {
          status: "error",
          errorMessage: message,
          step: "Failed",
        });
      });
  };

  const startAiseoAudit = () => {
    const client = clientFromUrl;
    if (!client) {
      throw new Error("Unknown client URL. Open a client profile to run this skill.");
    }
    logger.start(`[AISEO Blog Audit] Starting for ${client.name}`, {
      siteId: client.id,
      siteUrl: client.siteUrl,
      teamId: activeTeam?.id,
    });
    const pending = registerWorkspaceTask({
      title: "AISEO Blog Audit",
      kind: "aiseo_blog_audit",
      siteId: client.id,
      href: location.pathname,
    });
    patchWorkspaceTask(pending.id, { status: "running", step: "Started" });
    void runAiseoAudit({
      siteId: client.id,
      siteName: client.name,
      siteUrl: client.siteUrl,
      teamId: activeTeam?.id,
      site: client,
    })
      .then(async (result) => {
        dismissWorkspaceTask(pending.id);
        if (!result.ok || !result.runId) {
          const message = result.error?.trim() || "AISEO Blog Audit failed to start.";
          logger.error(`[AISEO Blog Audit] Failed to start: ${message}`, result);
          const task = registerWorkspaceTask({
            title: "AISEO Blog Audit",
            kind: "aiseo_blog_audit",
            siteId: client.id,
            href: location.pathname,
          });
          patchWorkspaceTask(task.id, {
            status: "error",
            errorMessage: message,
            step: "Failed",
          });
          return;
        }
        const run = await pollStartedRun(result.runId, "AISEO Blog Audit", "aiseo_blog_audit");
        if (!run) {
          logger.error(`[AISEO Blog Audit] Run #${result.runId} was not found`);
          const task = registerWorkspaceTask({
            title: "AISEO Blog Audit",
            kind: "aiseo_blog_audit",
            siteId: client.id,
            href: location.pathname,
            agentRunId: result.runId,
          });
          patchWorkspaceTask(task.id, {
            status: "error",
            errorMessage: "AISEO Blog Audit run was not found.",
            step: "Failed",
          });
        }
      })
      .catch((err: unknown) => {
        dismissWorkspaceTask(pending.id);
        const message =
          err instanceof Error && err.message.trim()
            ? err.message.trim()
            : "AISEO Blog Audit request failed.";
        logger.error(`[AISEO Blog Audit] Error: ${message}`, err);
        const task = registerWorkspaceTask({
          title: "AISEO Blog Audit",
          kind: "aiseo_blog_audit",
          siteId: client.id,
          href: location.pathname,
        });
        patchWorkspaceTask(task.id, {
          status: "error",
          errorMessage: message,
          step: "Failed",
        });
      });
  };

  const startOriginalityAuthority = () => {
    const client = clientFromUrl;
    if (!client) {
      throw new Error("Unknown client URL. Open a client profile to run this skill.");
    }
    logger.start(`[Originality and Authority] Starting for ${client.name}`, {
      siteId: client.id,
      siteUrl: client.siteUrl,
      teamId: activeTeam?.id,
    });
    void runOriginalityAuthority({
      siteId: client.id,
      siteName: client.name,
      siteUrl: client.siteUrl,
      teamId: activeTeam?.id,
      site: client,
    })
      .then(async (result) => {
        if (!result.ok || !result.runId) {
          const message = result.error?.trim() || "Originality and Authority failed to start.";
          logger.error(`[Originality and Authority] Failed to start: ${message}`, result);
          const task = registerWorkspaceTask({
            title: "Originality and Authority",
            kind: "originality_authority",
            siteId: client.id,
            href: location.pathname,
          });
          patchWorkspaceTask(task.id, {
            status: "error",
            errorMessage: message,
            step: "Failed",
          });
          return;
        }
        const run = await pollStartedRun(
          result.runId,
          "Originality and Authority",
          "originality_authority",
        );
        if (!run) {
          logger.error(`[Originality and Authority] Run #${result.runId} was not found`);
          const task = registerWorkspaceTask({
            title: "Originality and Authority",
            kind: "originality_authority",
            siteId: client.id,
            href: location.pathname,
            agentRunId: result.runId,
          });
          patchWorkspaceTask(task.id, {
            status: "error",
            errorMessage: "Originality and Authority run was not found.",
            step: "Failed",
          });
        }
      })
      .catch((err: unknown) => {
        const message =
          err instanceof Error && err.message.trim()
            ? err.message.trim()
            : "Originality and Authority request failed.";
        logger.error(`[Originality and Authority] Error: ${message}`, err);
        const task = registerWorkspaceTask({
          title: "Originality and Authority",
          kind: "originality_authority",
          siteId: client.id,
          href: location.pathname,
        });
        patchWorkspaceTask(task.id, {
          status: "error",
          errorMessage: message,
          step: "Failed",
        });
      });
  };

  const startCannibalizationAudit = () => {
    const client = clientFromUrl;
    if (!client) {
      throw new Error("Unknown client URL. Open a client profile to run this skill.");
    }
    logger.start(`[Cannibalization Audit] Starting for ${client.name}`, {
      siteId: client.id,
      siteUrl: client.siteUrl,
      teamId: activeTeam?.id,
    });
    void runCannibalizationAudit({
      siteId: client.id,
      siteName: client.name,
      siteUrl: client.siteUrl,
      teamId: activeTeam?.id,
      site: client,
    })
      .then(async (result) => {
        if (!result.ok || !result.runId) {
          const message = result.error?.trim() || "Cannibalization Audit failed to start.";
          logger.error(`[Cannibalization Audit] Failed to start: ${message}`, result);
          const task = registerWorkspaceTask({
            title: "Cannibalization Audit",
            kind: "cannibalization_audit",
            siteId: client.id,
            href: location.pathname,
          });
          patchWorkspaceTask(task.id, {
            status: "error",
            errorMessage: message,
            step: "Failed",
          });
          return;
        }
        const run = await pollStartedRun(
          result.runId,
          "Cannibalization Audit",
          "cannibalization_audit",
        );
        if (!run) {
          logger.error(`[Cannibalization Audit] Run #${result.runId} was not found`);
          const task = registerWorkspaceTask({
            title: "Cannibalization Audit",
            kind: "cannibalization_audit",
            siteId: client.id,
            href: location.pathname,
            agentRunId: result.runId,
          });
          patchWorkspaceTask(task.id, {
            status: "error",
            errorMessage: "Cannibalization Audit run was not found.",
            step: "Failed",
          });
        }
      })
      .catch((err: unknown) => {
        const message =
          err instanceof Error && err.message.trim()
            ? err.message.trim()
            : "Cannibalization Audit request failed.";
        logger.error(`[Cannibalization Audit] Error: ${message}`, err);
        const task = registerWorkspaceTask({
          title: "Cannibalization Audit",
          kind: "cannibalization_audit",
          siteId: client.id,
          href: location.pathname,
        });
        patchWorkspaceTask(task.id, {
          status: "error",
          errorMessage: message,
          step: "Failed",
        });
      });
  };

  const startHunterDouglasSitemap = () => {
    const client = clientFromUrl;
    if (!client) {
      throw new Error("Unknown client URL. Open a client profile to run this skill.");
    }
    const title = "Hunter Douglas";
    const kind = "hunter_douglas_sitemap_optimizer";
    logger.start(`[${title}] Starting for ${client.name}`, {
      siteId: client.id,
      siteUrl: client.siteUrl,
      teamId: activeTeam?.id,
    });
    const fail = (message: string, agentRunId?: number) => {
      logger.error(`[${title}] ${message}`);
      const task = registerWorkspaceTask({ title, kind, siteId: client.id, href: location.pathname, agentRunId });
      patchWorkspaceTask(task.id, { status: "error", errorMessage: message, step: "Failed" });
    };
    void runHunterDouglasSitemapOptimizer({ site: client, teamId: activeTeam?.id })
      .then(async (result) => {
        if (!result.ok || !result.runId) {
          fail(result.error?.trim() || `${title} failed to start.`);
          return;
        }
        const run = await pollStartedRun(result.runId, title, kind);
        if (!run) fail(`${title} run was not found.`, result.runId);
      })
      .catch((err: unknown) => {
        fail(err instanceof Error && err.message.trim() ? err.message.trim() : `${title} request failed.`);
      });
  };

  const commitKeywordRows = (rows: SiteLocalKeyword[]) => {
    setKeywordRows(rows);
  };

  const commitExtraLocations = (
    rows: Array<{ id: string; city: string; state: string; country: string }>,
  ) => {
    setExtraLocationRows(rows);
  };

  const assignedAgentIdsKey = (site.assignedAgentIds ?? []).join("\0");
  const skillSchedulesKey = JSON.stringify(site.skillSchedules ?? {});

  useEffect(() => {
    setAssignedAgentIdsDraft([...(site.assignedAgentIds ?? [])]);
  }, [site.id, assignedAgentIdsKey, site.assignedAgentIds]);

  useEffect(() => {
    setSkillSchedulesDraft({ ...(site.skillSchedules ?? {}) });
  }, [site.id, skillSchedulesKey, site.skillSchedules]);

  useEffect(() => {
    seedDraftsFromSite();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-seed when switching clients
  }, [site.id]);

  useEffect(() => {
    if (editing && !wasEditingRef.current) {
      seedDraftsFromSite();
    }
    if (!editing && wasEditingRef.current) {
      // Pencil off discards unsaved drafts.
      seedDraftsFromSite();
    }
    wasEditingRef.current = editing;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional edge trigger
  }, [editing]);

  const workspacePanel = "h-full min-h-0";
  const contentFadeKey = `${site.id}-${editing ? "edit" : "view"}`;

  const assignLocationOptions = [
    { value: "__unassigned__", label: "Unassigned" },
    ...siteLocations.map((loc) => ({
      value: loc.id,
      label: locationOptionLabel(loc),
    })),
  ];
  const assignLocationMinCh = Math.max(
    "Assign location".length,
    ...assignLocationOptions.map((opt) => opt.label.length),
  );

  const keywordLocationRows = editing ? (
    <>
      {keywordRows.length === 0 ? (
        <IntegrationRow fadeKey={contentFadeKey} label="Keyword">
          <Button
            type="button"
            variant="tool"
            size="icon"
            icon={Plus}
            aria-label="Add keyword"
            onClick={() =>
              commitKeywordRows([
                {
                  id: `kw-${site.id}-${Date.now()}`,
                  keyword: "",
                },
              ])
            }
          />
        </IntegrationRow>
      ) : null}
      {keywordRows.map((row, idx) => {
        const isLastKeyword = idx === keywordRows.length - 1;
        return (
          <IntegrationRow
            fadeKey={contentFadeKey}
            key={row.id}
            label={idx === 0 ? "Keyword" : `Keyword ${idx + 1}`}
          >
            <Field
              value={row.keyword}
              onChange={(e) => {
                const next = keywordRows.map((k, i) =>
                  i === idx ? { ...k, keyword: e.target.value } : k,
                );
                setKeywordRows(next);
              }}
              onBlur={(e) => {
                commitKeywordRows(
                  keywordRows.map((k, i) =>
                    i === idx ? { ...k, keyword: e.target.value } : k,
                  ),
                );
              }}
              placeholder="Keyword"
              aria-label={idx === 0 ? "Keyword" : `Keyword ${idx + 1}`}
            />
            <SelectField
              placeholder="Assign location"
              width="auto"
              triggerStyle={{ minWidth: `${assignLocationMinCh + 3}ch` }}
              value={row.locationId ?? "__unassigned__"}
              options={assignLocationOptions}
              onValueChange={(next) => {
                const locationId = next === "__unassigned__" ? undefined : next;
                commitKeywordRows(
                  keywordRows.map((k, i) => (i === idx ? { ...k, locationId } : k)),
                );
              }}
            />
            <Button
              type="button"
              variant="tool"
              size="icon"
              icon={Trash2}
              aria-label={`Remove keyword ${idx + 1}`}
              onClick={() => commitKeywordRows(keywordRows.filter((_, i) => i !== idx))}
            />
            {isLastKeyword ? (
              <Button
                type="button"
                variant="tool"
                size="icon"
                icon={Plus}
                aria-label="Add keyword"
                onClick={() =>
                  commitKeywordRows([
                    ...keywordRows,
                    {
                      id: `kw-${site.id}-${Date.now()}`,
                      keyword: "",
                    },
                  ])
                }
              />
            ) : null}
          </IntegrationRow>
        );
      })}
      <IntegrationRow fadeKey={contentFadeKey} label="Location">
        <Field
          value={cityDraft}
          onChange={(e) => setCityDraft(e.target.value)}
          placeholder="City"
          aria-label="City"
        />
        <ProfileLocationSelect
          placeholder={regionPlaceholder(countryDraft)}
          width="sm"
          value={stateDraft}
          options={serviceRegionOptions(countryDraft)}
          disabled={!isServiceCountry(countryDraft)}
          onChange={(next) => setStateDraft(next)}
        />
        <ProfileCountrySearchSelect
          value={countryDraft}
          onChange={(next) => {
            setCountryDraft(next);
            setStateDraft(nextStateForCountry(stateDraft, next));
          }}
        />
        {extraLocationRows.length === 0 ? (
          <Button
            type="button"
            variant="tool"
            size="icon"
            icon={Plus}
            aria-label="Add location"
            onClick={() => {
              const country = countryDraft.trim();
              commitExtraLocations([
                {
                  id: `loc-${site.id}-extra-${Date.now()}`,
                  city: "",
                  state: isServiceCountry(country) ? nextStateForCountry(stateDraft, country) : "",
                  country,
                },
              ]);
            }}
          />
        ) : null}
      </IntegrationRow>
      {extraLocationRows.map((row, idx) => {
        const country =
          row.country?.trim() ||
          countryDraft ||
          serviceCountry ||
          inferServiceCountry(row.state, "");
        const isLastExtra = idx === extraLocationRows.length - 1;
        return (
          <IntegrationRow fadeKey={contentFadeKey} key={row.id} label={`Location ${idx + 2}`}>
            <Field
              value={row.city}
              onChange={(e) => {
                const next = extraLocationRows.map((r, i) =>
                  i === idx ? { ...r, city: e.target.value } : r,
                );
                setExtraLocationRows(next);
              }}
              onBlur={(e) => {
                commitExtraLocations(
                  extraLocationRows.map((r, i) =>
                    i === idx ? { ...r, city: e.target.value } : r,
                  ),
                );
              }}
              placeholder="City"
              aria-label={`Location ${idx + 2} city`}
            />
            <ProfileLocationSelect
              placeholder={regionPlaceholder(country)}
              width="sm"
              value={row.state}
              options={serviceRegionOptions(country)}
              disabled={!isServiceCountry(country)}
              onChange={(next) => {
                commitExtraLocations(
                  extraLocationRows.map((r, i) =>
                    i === idx ? { ...r, state: next, country } : r,
                  ),
                );
              }}
            />
            <ProfileCountrySearchSelect
              value={row.country}
              onChange={(next) => {
                commitExtraLocations(
                  extraLocationRows.map((r, i) =>
                    i === idx
                      ? { ...r, country: next, state: nextStateForCountry(r.state, next) }
                      : r,
                  ),
                );
              }}
            />
            <Button
              type="button"
              variant="tool"
              size="icon"
              icon={Trash2}
              aria-label={`Remove location ${idx + 2}`}
              onClick={() =>
                commitExtraLocations(extraLocationRows.filter((_, i) => i !== idx))
              }
            />
            {isLastExtra ? (
              <Button
                type="button"
                variant="tool"
                size="icon"
                icon={Plus}
                aria-label="Add location"
                onClick={() => {
                  const nextCountry = row.country?.trim() || countryDraft.trim();
                  commitExtraLocations([
                    ...extraLocationRows,
                    {
                      id: `loc-${site.id}-extra-${Date.now()}`,
                      city: "",
                      state: isServiceCountry(nextCountry)
                        ? nextStateForCountry(row.state, nextCountry)
                        : "",
                      country: nextCountry,
                    },
                  ]);
                }}
              />
            ) : null}
          </IntegrationRow>
        );
      })}
    </>
  ) : (
    <>
      <IntegrationRow
        fadeKey={contentFadeKey}
        label="Keyword"
        value={
          localKeywords[0]?.keyword || primaryKeyword
            ? `${localKeywords[0]?.keyword || primaryKeyword}${
                localKeywords.length > 1 ? ` (+${localKeywords.length - 1})` : ""
              }`
            : ""
        }
      />
      <IntegrationRow
        fadeKey={contentFadeKey}
        label="Location"
        value={profileLocationSummary(
          readSiteServiceCity(site),
          readSiteServiceState(site),
          additionalLocations.length,
        )}
      />
    </>
  );

  const profileHeader = (
    <div className="space-y-4">
      <div
        className="divide-y divide-white/[0.06] rounded-lg bg-black/75 px-3.5"
      >
        <div className="flex items-center gap-3 py-3">
          <div className="flex h-14 w-28 shrink-0 gap-1">
            <div
              className={cn(
                "flex h-full min-w-0 flex-1 items-center justify-center overflow-hidden rounded-sm border border-white/15",
                logoThemeDraft === "white" ? "bg-white" : "bg-black",
              )}
              aria-label={logoThemeDraft === "white" ? "Logo box white" : "Logo box black"}
            >
              {(resolvePropertyClientLogoUrl(site.id, logoDraft) || logoUrl) ? (
                <img
                  src={resolvePropertyClientLogoUrl(site.id, logoDraft) || logoUrl}
                  alt=""
                  className="pointer-events-none h-full w-full object-contain object-center p-1"
                />
              ) : (
                <span
                  className={cn(
                    "px-1 text-center text-base font-medium",
                    logoThemeDraft === "white" ? "text-black/50" : "text-white/40",
                  )}
                >
                  No logo
                </span>
              )}
            </div>
            <div
              className="flex h-full w-4 shrink-0 flex-col gap-1"
              role="group"
              aria-label="Logo box theme"
            >
              <button
                type="button"
                className={cn(
                  "min-h-0 w-4 flex-1 rounded-sm border border-white/20 bg-black shadow-none",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  logoThemeDraft === "black" ? "opacity-100 ring-1 ring-white/40" : "opacity-40 hover:opacity-70",
                )}
                aria-label="Black logo box"
                aria-pressed={logoThemeDraft === "black"}
                disabled={!onPatchSite}
                title="Black logo box"
                onClick={() => setLogoThemeDraft("black")}
              />
              <button
                type="button"
                className={cn(
                  "min-h-0 w-4 flex-1 rounded-sm border border-white/20 bg-white shadow-none",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  logoThemeDraft === "white" ? "opacity-100 ring-1 ring-white/40" : "opacity-40 hover:opacity-70",
                )}
                aria-label="White logo box"
                aria-pressed={logoThemeDraft === "white"}
                disabled={!onPatchSite}
                title="White logo box"
                onClick={() => setLogoThemeDraft("white")}
              />
            </div>
          </div>
          <div className="min-w-0 flex-1 [&_input]:text-white [&_input]:[-webkit-text-fill-color:#fff]">
            <Field
              value={logoDraft}
              onChange={(e) => setLogoDraft(e.target.value)}
              placeholder="Logo URL"
              aria-label="Logo URL"
            />
          </div>
        </div>

        <div className="flex items-center gap-3 py-2.5">
          <span className="w-24 shrink-0 text-base font-semibold text-white">
            Name
          </span>
          <div className="min-w-0 flex-1 [&_input]:text-white [&_input]:[-webkit-text-fill-color:#fff]">
            <Field
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              placeholder="Name"
              aria-label="Name"
            />
          </div>
        </div>
      </div>

      <div className="divide-y divide-white/[0.06] rounded-lg bg-black/75 px-3.5">
        <div className="flex items-center justify-between py-2.5">
          <span className="inline-flex rounded-full bg-sky-500/15 px-2.5 py-0.5 text-base font-semibold text-sky-300">
            Keywords
          </span>
          <Button
            type="button"
            variant="tool"
            size="icon"
            icon={Plus}
            aria-label="Add keyword"
            onClick={() =>
              commitKeywordRows([
                ...keywordRows,
                {
                  id: `kw-${site.id}-${Date.now()}`,
                  keyword: "",
                },
              ])
            }
          />
        </div>
        {keywordRows.map((row, idx) => (
          <div key={row.id} className="space-y-2 py-2.5">
            <div className="flex items-center gap-2">
              <div className="min-w-0 flex-1 [&_input]:text-white [&_input]:[-webkit-text-fill-color:#fff]">
                <Field
                  value={row.keyword}
                  onChange={(e) => {
                    setKeywordRows(
                      keywordRows.map((k, i) =>
                        i === idx ? { ...k, keyword: e.target.value } : k,
                      ),
                    );
                  }}
                  onBlur={(e) => {
                    commitKeywordRows(
                      keywordRows.map((k, i) =>
                        i === idx ? { ...k, keyword: e.target.value } : k,
                      ),
                    );
                  }}
                  placeholder={idx === 0 ? "Primary keyword" : `Keyword ${idx + 1}`}
                  aria-label={idx === 0 ? "Keyword" : `Keyword ${idx + 1}`}
                />
              </div>
              <Button
                type="button"
                variant="tool"
                size="icon"
                icon={Trash2}
                aria-label={`Remove keyword ${idx + 1}`}
                onClick={() => commitKeywordRows(keywordRows.filter((_, i) => i !== idx))}
              />
            </div>
            <div className="w-full [&>button]:w-full">
              <SelectField
                placeholder="Assign location"
                width="auto"
                value={row.locationId ?? "__unassigned__"}
                options={assignLocationOptions}
                onValueChange={(next) => {
                  const locationId = next === "__unassigned__" ? undefined : next;
                  commitKeywordRows(
                    keywordRows.map((k, i) => (i === idx ? { ...k, locationId } : k)),
                  );
                }}
              />
            </div>
          </div>
        ))}
      </div>

      <div className="divide-y divide-white/[0.06] rounded-lg bg-black/75 px-3.5">
        <div className="flex items-center justify-between py-2.5">
          <span className="inline-flex rounded-full bg-cyan-200/15 px-2.5 py-0.5 text-base font-semibold text-cyan-200">
            Locations
          </span>
          <Button
            type="button"
            variant="tool"
            size="icon"
            icon={Plus}
            aria-label="Add location"
            onClick={() => {
              const country = countryDraft.trim();
              commitExtraLocations([
                ...extraLocationRows,
                {
                  id: `loc-${site.id}-extra-${Date.now()}`,
                  city: "",
                  state: isServiceCountry(country) ? nextStateForCountry(stateDraft, country) : "",
                  country,
                },
              ]);
            }}
          />
        </div>
        <div className="space-y-2 py-2.5">
          <div className="min-w-0 flex-1 [&_input]:text-white [&_input]:[-webkit-text-fill-color:#fff]">
            <Field
              value={cityDraft}
              onChange={(e) => setCityDraft(e.target.value)}
              placeholder="City"
              aria-label="City"
            />
          </div>
          <div className="grid grid-cols-2 gap-2 [&>*]:min-w-0 [&_button]:w-full">
            <ProfileLocationSelect
              placeholder={regionPlaceholder(countryDraft)}
              width="sm"
              value={stateDraft}
              options={serviceRegionOptions(countryDraft)}
              disabled={!isServiceCountry(countryDraft)}
              onChange={(next) => setStateDraft(next)}
            />
            <ProfileCountrySearchSelect
              value={countryDraft}
              onChange={(next) => {
                setCountryDraft(next);
                setStateDraft(nextStateForCountry(stateDraft, next));
              }}
            />
          </div>
        </div>
        {extraLocationRows.map((row, idx) => {
          const country =
            row.country?.trim() ||
            countryDraft ||
            serviceCountry ||
            inferServiceCountry(row.state, "");
          return (
            <div key={row.id} className="space-y-2 py-2.5">
              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1 [&_input]:text-white [&_input]:[-webkit-text-fill-color:#fff]">
                  <Field
                    value={row.city}
                    onChange={(e) => {
                      setExtraLocationRows(
                        extraLocationRows.map((r, i) =>
                          i === idx ? { ...r, city: e.target.value } : r,
                        ),
                      );
                    }}
                    onBlur={(e) => {
                      commitExtraLocations(
                        extraLocationRows.map((r, i) =>
                          i === idx ? { ...r, city: e.target.value } : r,
                        ),
                      );
                    }}
                    placeholder={`Location ${idx + 2} city`}
                    aria-label={`Location ${idx + 2} city`}
                  />
                </div>
                <Button
                  type="button"
                  variant="tool"
                  size="icon"
                  icon={Trash2}
                  aria-label={`Remove location ${idx + 2}`}
                  onClick={() =>
                    commitExtraLocations(extraLocationRows.filter((_, i) => i !== idx))
                  }
                />
              </div>
              <div className="grid grid-cols-2 gap-2 [&>*]:min-w-0 [&_button]:w-full">
                <ProfileLocationSelect
                  placeholder={regionPlaceholder(country)}
                  width="sm"
                  value={row.state}
                  options={serviceRegionOptions(country)}
                  disabled={!isServiceCountry(country)}
                  onChange={(next) => {
                    commitExtraLocations(
                      extraLocationRows.map((r, i) =>
                        i === idx ? { ...r, state: next, country } : r,
                      ),
                    );
                  }}
                />
                <ProfileCountrySearchSelect
                  value={row.country}
                  onChange={(next) => {
                    commitExtraLocations(
                      extraLocationRows.map((r, i) =>
                        i === idx
                          ? { ...r, country: next, state: nextStateForCountry(r.state, next) }
                          : r,
                      ),
                    );
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );

  const primaryKeywordLabel =
    localKeywords[0]?.keyword || primaryKeyword
      ? `${localKeywords[0]?.keyword || primaryKeyword}${
          localKeywords.length > 1 ? ` (+${localKeywords.length - 1})` : ""
        }`
      : "";
  const locationSummaryLabel = profileLocationSummary(
    readSiteServiceCity(site),
    readSiteServiceState(site),
    additionalLocations.length,
  );
  const openSideDrawer = useCallback((next: "settings" | "integrations" | "skills" | "delete" | null) => {
    setSettingsOpen(next === "settings");
    setIntegrationsOpen(next === "integrations");
    setSkillsOpen(next === "skills");
    setDeleteOpen(next === "delete");
    if (next) {
      window.dispatchEvent(new CustomEvent("neo-pulse:left-sidebar-open", { detail: { source: next } }));
    }
  }, []);

  useEffect(() => {
    // Settings is the edit surface: opening enters edit mode, closing leaves it.
    if (settingsOpen !== editing) onToggleEditing?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- edge trigger on drawer open/close only
  }, [settingsOpen]);

  useEffect(() => {
    const onOtherSidebar = (e: Event) => {
      const source = (e as CustomEvent<{ source?: string }>).detail?.source;
      if (source === "notes" || source === "plan" || source === "highlight") {
        setSettingsOpen(false);
        setIntegrationsOpen(false);
        setSkillsOpen(false);
        setDeleteOpen(false);
      }
    };
    window.addEventListener("neo-pulse:left-sidebar-open", onOtherSidebar);
    return () => window.removeEventListener("neo-pulse:left-sidebar-open", onOtherSidebar);
  }, []);

  const compactActionButtons = (
    <>
      <button
        type="button"
        title="Skills & Integrations"
        aria-label="Skills & Integrations"
        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-blue-500/25 text-blue-400 transition-colors hover:bg-blue-500/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        onClick={() => openSideDrawer(skillsOpen || integrationsOpen ? null : "skills")}
      >
        <Sparkles className="h-4 w-4 shrink-0" />
      </button>
      <button
        type="button"
        title="Property settings"
        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#f5ff00]/20 text-[#f5ff00] transition-colors hover:bg-[#f5ff00]/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        aria-label="Property settings"
        onClick={() => openSideDrawer(settingsOpen ? null : "settings")}
      >
        <Settings className="h-4 w-4 shrink-0" />
      </button>
      <button
        type="button"
        className={cn(
          "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-red-500/25 text-red-400 transition-colors hover:bg-red-500/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
          !onDeleteProperty && "invisible pointer-events-none",
        )}
        aria-label="Delete property"
        disabled={!onDeleteProperty}
        onClick={() => {
          setDeleteConfirmText("");
          openSideDrawer(deleteOpen ? null : "delete");
        }}
      >
        <Trash2 className="h-4 w-4 shrink-0" />
      </button>
    </>
  );

  return (
    <div className={cn(PROPERTIES_OVERVIEW_STACK_CLASS, "min-h-0 flex-1")}>
      <PropertyClientReport
        siteId={site.id}
        siteName={site.name}
        siteUrl={siteHostname(site)}
        logoUrl={editing ? resolvePropertyClientLogoUrl(site.id, logoDraft) : logoUrl}
        logoTheme={logoThemeDraft}
        packageLabel={editorialContentPackageShortLabelForSite(site)}
        keyword={primaryKeywordLabel}
        locationLabel={locationSummaryLabel}
        onPackageClick={() => openSideDrawer("settings")}
        onKeywordClick={() => openSideDrawer("settings")}
        onLocationClick={() => openSideDrawer("settings")}
        editing={false}
        editPanel={null}
        actionButtons={compactActionButtons}
      />

      <PropertySideDrawer
        open={deleteOpen || settingsOpen || integrationsOpen || skillsOpen}
        contentKey={
          deleteOpen
            ? "delete"
            : settingsOpen
              ? "settings"
              : integrationsOpen || skillsOpen
                ? "skills-integrations"
                : undefined
        }
        onClose={() => {
          openSideDrawer(null);
          setDeleteConfirmText("");
        }}
        title={
          deleteOpen
            ? "Delete property"
            : settingsOpen
              ? "Settings"
              : "Skills & Integrations"
        }
        badge={settingsOpen ? editorialContentPackageShortLabelForSite(site) : site.name}
        badgeClassName={
          deleteOpen
            ? "shrink-0 truncate rounded-full bg-red-500/20 px-2.5 py-0.5 text-base font-semibold text-red-400"
            : settingsOpen
              ? "shrink-0 truncate rounded-full bg-amber-500/15 px-2.5 py-0.5 text-base font-semibold text-amber-300"
              : undefined
        }
        headerAction={
          settingsOpen && onPatchSite ? (
            <button
              type="button"
              onClick={persistOverviewDrafts}
              className="inline-flex h-8 shrink-0 items-center justify-center rounded-md bg-[#84bd00] px-3.5 text-base font-semibold text-black transition-colors hover:bg-[#95d400] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              Save
            </button>
          ) : skillsOpen ? (
            <button
              type="button"
              onClick={() => {
                setSkillsOpen(false);
                openSkillsLibrary();
              }}
              className="inline-flex h-8 shrink-0 items-center justify-center rounded-md bg-zinc-900 px-3 text-base font-medium text-zinc-200 transition-colors hover:bg-zinc-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              Library
            </button>
          ) : undefined
        }
      >
        {deleteOpen ? (
        <div className="space-y-4 rounded-md bg-black/60 p-4">
          <p className="text-base text-zinc-300">
            This removes {site.name} from NEO Pulse. Type DELETE to confirm.
          </p>
          <Field
            value={deleteConfirmText}
            onChange={(e) => setDeleteConfirmText(e.target.value)}
            placeholder="Type DELETE"
            aria-label="Type DELETE to confirm"
            autoComplete="off"
          />
          <div className="flex items-center justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="quiet"
              onClick={() => {
                setDeleteOpen(false);
                setDeleteConfirmText("");
              }}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="run"
              disabled={deleteConfirmText !== "DELETE"}
              onClick={() => {
                onDeleteProperty?.();
                setDeleteOpen(false);
                setDeleteConfirmText("");
              }}
            >
              Delete
            </Button>
          </div>
        </div>
        ) : settingsOpen ? (
        <div className="space-y-4">
          {profileHeader}
          <div className="divide-y divide-white/[0.06] rounded-lg bg-black/75 px-3.5">
            <div className="flex items-center gap-3 py-2.5">
              <span className="w-24 shrink-0 text-base font-semibold text-white">
                Username
              </span>
              <div className="min-w-0 flex-1 [&_input]:text-white [&_input]:[-webkit-text-fill-color:#fff]">
                <Field
                  value={usernameDraft}
                  onChange={(e) => setUsernameDraft(e.target.value)}
                  placeholder="Username"
                  aria-label="Username"
                  autoComplete="off"
                />
              </div>
            </div>
            <div className="flex items-center gap-3 py-2.5">
              <span className="w-24 shrink-0 text-base font-semibold text-white">
                Password
              </span>
              <div className="min-w-0 flex-1 [&_input]:text-white [&_input]:[-webkit-text-fill-color:#fff]">
                <Field
                  value={passwordDraft}
                  onChange={(e) => setPasswordDraft(e.target.value)}
                  placeholder="Password"
                  aria-label="Password"
                  autoComplete="off"
                  spellCheck={false}
                />
              </div>
            </div>
            <div className="flex items-center justify-between gap-3 py-2.5">
              <span className="w-24 shrink-0 text-base font-semibold text-white">
                WordPress
              </span>
              <span
                className="truncate rounded-full bg-zinc-900 px-2.5 py-0.5 text-base font-medium text-zinc-300"
                title={wpEngineAccountId || undefined}
              >
                {propertyHostingLabel(site)}
              </span>
            </div>
            <div className="flex items-center gap-3 py-2.5">
              <span className="w-24 shrink-0 text-base font-semibold text-white">
                Vertical
              </span>
              <div className="min-w-0 flex-1">
                <SelectField
                  key={`property-overview-vertical-${site.id}`}
                  placeholder="Vertical"
                  tone="data"
                  width="full"
                  value={verticalDraft}
                  options={verticalOptions.map((label) => ({ value: label, label }))}
                  onValueChange={(label) => setVerticalDraft(label)}
                />
              </div>
            </div>
            <div className="flex items-center gap-3 py-2.5">
              <span className="w-24 shrink-0 text-base font-semibold text-white">
                Sitemap
              </span>
              <div className="min-w-0 flex-1">
                <SelectField
                  key={`property-overview-sitemap-${site.id}`}
                  placeholder="Sitemap"
                  tone="data"
                  width="full"
                  value={sitemapValue}
                  options={sitemapUrls.map((url) => ({
                    value: url,
                    label: sitemapOptionLabel(url),
                  }))}
                  onValueChange={(url) => {
                    setSitemapPick(url);
                    if (onSetEntitySitemap && url !== site.entitySitemapUrl?.trim()) {
                      onSetEntitySitemap(url);
                    }
                  }}
                  disabled={sitemapUrls.length === 0}
                />
              </div>
            </div>
          </div>
          <div className="rounded-md bg-black/60 p-3.5">
            <MasterInstructionsSection
              siteId={site.id}
              siteUrl={site.siteUrl}
              siteName={site.name}
              disabled={site.enabled === false}
              layout="dropdown"
              editing
            />
          </div>
        </div>
        ) : integrationsOpen || skillsOpen ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-1 rounded-md bg-black/75 p-1">
            <button
              type="button"
              onClick={() => openSideDrawer("skills")}
              className={cn(
                "h-8 rounded text-base font-semibold transition-colors",
                skillsOpen ? "bg-blue-500/25 text-blue-300" : "text-zinc-400 hover:text-white",
              )}
            >
              Skills
            </button>
            <button
              type="button"
              onClick={() => openSideDrawer("integrations")}
              className={cn(
                "h-8 rounded text-base font-semibold transition-colors",
                integrationsOpen ? "bg-emerald-500/20 text-emerald-300" : "text-zinc-400 hover:text-white",
              )}
            >
              Integrations
            </button>
          </div>
          {integrationsOpen ? (
        <dl key="tab-integrations" className="animate-profile-fade divide-y divide-white/[0.06] rounded-md bg-black/60 px-3.5">
          {(
            [
              {
                key: "ga4" as const,
                label: "GA4",
                display: ga4,
                draft: ga4Draft,
                setDraft: setGa4Draft,
                save: (val: string) => onPatchSite?.(site.id, { ga4PropertyId: val.trim() || undefined }),
              },
              {
                key: "ads" as const,
                label: "Google Ads",
                display: ads,
                draft: adsDraft,
                setDraft: setAdsDraft,
                save: (val: string) => onPatchSite?.(site.id, { googleAdsCustomerId: val.trim() || undefined }),
              },
              {
                key: "gbp" as const,
                label: "GBP",
                display: gbp,
                title: gbpRaw || undefined,
                draft: gbpDraft,
                setDraft: setGbpDraft,
                save: (val: string) =>
                  onPatchSite?.(site.id, { gbpLocationId: persistGbpLocationIdInput(val) || undefined }),
              },
              {
                key: "semrush" as const,
                label: "Semrush",
                display: semrush,
                draft: semrushDraft,
                setDraft: setSemrushDraft,
                save: (val: string) => {
                  const semrushKey =
                    site.semrushProjectId !== undefined
                      ? "semrushProjectId"
                      : site.semrush_project_id !== undefined
                        ? "semrush_project_id"
                        : "semrushProjectId";
                  onPatchSite?.(site.id, { [semrushKey]: val.trim() || undefined });
                },
              },
            ] as const
          ).map((item) => {
            const isEditingRow = editing || editingIntegration === item.key;
            return (
              <div
                key={item.key}
                onClick={() => {
                  if (!isEditingRow && onPatchSite) setEditingIntegration(item.key);
                }}
                className={cn(
                  !isEditingRow && onPatchSite && "cursor-pointer transition-colors hover:bg-white/[0.03]",
                )}
              >
                <IntegrationRow
                  fadeKey={contentFadeKey}
                  label={item.label}
                  value={isEditingRow ? undefined : item.display}
                  title={"title" in item ? item.title : undefined}
                >
                  {isEditingRow ? (
                    <Field
                      autoFocus={editingIntegration === item.key}
                      value={item.draft}
                      onChange={(e) => item.setDraft(e.target.value)}
                      onBlur={(e) => {
                        item.save(e.target.value);
                        setEditingIntegration(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          item.save(e.currentTarget.value);
                          setEditingIntegration(null);
                        } else if (e.key === "Escape") {
                          setEditingIntegration(null);
                        }
                      }}
                      placeholder={item.label}
                      aria-label={item.label}
                    />
                  ) : null}
                </IntegrationRow>
              </div>
            );
          })}
        </dl>
          ) : (
        <dl key="tab-skills" className="animate-profile-fade divide-y divide-white/[0.06] rounded-md bg-black/60">
          {ASSIGNABLE_SITE_AGENTS.filter(
            (agent) =>
              agent.id !== "vertical.window-treatments.sitemap-optimizer" || siteUsesWindowTreatmentsSkill(site),
          ).map((agent) => {
            const assigned = assignedAgentIdsDraft.includes(agent.id);
            const setAssigned = (nextOn: boolean) => {
              const next = nextOn
                ? assignedAgentIdsDraft.includes(agent.id)
                  ? assignedAgentIdsDraft
                  : [...assignedAgentIdsDraft, agent.id]
                : assignedAgentIdsDraft.filter((id) => id !== agent.id);
              setAssignedAgentIdsDraft(next);
              onPatchSite?.(site.id, { assignedAgentIds: next });
            };
            const runNow = () => {
              if (agent.id === "content.posts.gap-check") {
                startPostsContentGap();
                return;
              }
              if (agent.id === "content.entities.gap-check") {
                startEntitiesContentGap();
                return;
              }
              if (agent.id === "content.internal-links.money-pages") {
                startMoneyPageInternalLinks();
                return;
              }
              if (agent.id === "content.editorial.audit") {
                startEditorialContentAudit();
                return;
              }
              if (agent.id === "content.product.fact-check") {
                startFactChecker();
                return;
              }
              if (agent.id === "content.html.proof") {
                startHtmlProof();
                return;
              }
              if (agent.id === "content.editorial.originality") {
                startOriginalityAuthority();
                return;
              }
              if (agent.id === "content.aiseo.audit") {
                startAiseoAudit();
                return;
              }
              if (agent.id === "content.blog.cannibalization-audit") {
                startCannibalizationAudit();
                return;
              }
              if (agent.id === "vertical.window-treatments.sitemap-optimizer") {
                startHunterDouglasSitemap();
                return;
              }
              if (agent.id === "content.press-release.draft") {
                writeStoredBlogGeneratorSection("creator-studio");
                requestPressReleaseCompose();
                navigate("/generator/creator-studio");
                return;
              }
              if (agent.id === "content.research.brief") {
                writeStoredBlogGeneratorSection("creator-studio");
                navigate("/generator/creator-studio");
                return;
              }
              startSafeFix();
            };
            return (
              <div
                key={agent.id}
                className="flex h-11 min-w-0 items-center justify-between gap-2 px-3.5"
              >
                <dt className="min-w-0 flex-1 whitespace-nowrap text-base font-normal text-zinc-100">
                  {agent.label}
                </dt>
                <dd className="flex shrink-0 items-center gap-1">
                  <SkillRunClockButton
                    skillLabel={agent.label}
                    schedule={skillSchedulesDraft[agent.id]}
                    onScheduleChange={(next: SkillRunSchedule) => {
                      const nextSchedules = { ...skillSchedulesDraft, [agent.id]: next };
                      setSkillSchedulesDraft(nextSchedules);
                      onPatchSite?.(site.id, {
                        skillSchedules: nextSchedules,
                      });
                    }}
                  />
                  <button
                    type="button"
                    className={cn(
                      "inline-flex h-7 shrink-0 items-center justify-center rounded-full px-2.5 text-base font-medium transition-colors disabled:opacity-50",
                      !assigned
                        ? "bg-zinc-800 text-white"
                        : "bg-zinc-900/70 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200",
                    )}
                    aria-pressed={!assigned}
                    disabled={!onPatchSite}
                    onClick={() => setAssigned(false)}
                  >
                    Off
                  </button>
                  <button
                    type="button"
                    className={cn(
                      "inline-flex h-7 shrink-0 items-center justify-center rounded-full px-2.5 text-base font-medium transition-colors disabled:opacity-50",
                      assigned
                        ? "bg-[#84bd00]/15 text-[#84bd00]"
                        : "bg-zinc-900/70 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200",
                    )}
                    aria-pressed={assigned}
                    disabled={!onPatchSite}
                    onClick={() => setAssigned(true)}
                  >
                    Auto
                  </button>
                  <button
                    type="button"
                    className="inline-flex h-7 shrink-0 items-center justify-center rounded-full bg-zinc-900 px-2.5 text-base font-medium text-zinc-200 transition-colors hover:bg-white hover:text-black"
                    aria-label={`Run ${agent.label} now`}
                    onClick={runNow}
                  >
                    Run
                  </button>
                </dd>
              </div>
            );
          })}
          </dl>
          )}
        </div>
        ) : null}
      </PropertySideDrawer>
    </div>
  );
}
