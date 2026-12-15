import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useTeam } from "@/contexts/TeamContext";
import { useWordPressSites } from "@/hooks/use-wordpress-sites";
import { TaskSummaryEmailDock } from "@/components/manager/tasks/summary/TaskSummaryEmailDock";
import { fetchChangelogArchive } from "@/lib/changelog/changelog-api";
import { fetchGoogleSeoArchive } from "@/lib/google-seo-updates/google-seo-live-prompt";
import { fetchTaskArchives, fetchTaskDetail } from "@/lib/tasks-api";
import { archivedSummariesToTasks } from "@/lib/tasks-archive-types";
import { generateTaskSummaryEmailDraft } from "@/lib/task-summary-email/task-summary-email-agent";
import {
  buildTaskSummaryEmailHtml,
  buildTaskSummaryEmailParts,
} from "@/lib/task-summary-email/task-summary-email-builder";
import { selectChangelogEntriesForSummary } from "@/lib/task-summary-email/task-summary-email-changelog";
import {
  buildGoogleSeoNewsletterPromptContext,
  selectLatestGoogleSeoEntryForSummary,
} from "@/lib/task-summary-email/task-summary-email-seo-updates";
import { fetchWeeklySummaryMetrics } from "@/lib/task-summary-email/task-summary-email-metrics";
import {
  auditRunsToSummaryTasks,
  enrichManagerTasksWithRunDocs,
  fetchCompletedAuditRunsForSummary,
  nextMonthEditorialToSummaryTasks,
} from "@/lib/task-summary-email/task-summary-email-audit-runs";
import {
  buildTaskSummaryPacketFromSelection,
  defaultSummaryRange,
  extractGoogleDocUrlFromText,
  managerTasksToSummaryTasks,
  primaryTaskDocumentUrl,
} from "@/lib/task-summary-email/task-summary-email-sources";
import {
  buildTaskClientOptions,
  NEO_PULSE_DEV_SITE_ID,
} from "@/lib/tasks-client-options";
import {
  emptyTaskSummaryDraft,
  loadDeliveryDefaults,
  loadDraftSnapshot,
  normalizeTaskSummaryDraft,
  saveDeliveryDefaults,
  saveDraftSnapshot,
  type TaskSummaryEmailDraft,
} from "@/lib/task-summary-email/task-summary-email-types";
import type { TeamTask } from "@/lib/tasks-types";
import { sendTeamMail } from "@/lib/teams-api";
import { wordpressSiteMenuDisplayName } from "@/lib/wordpress-site-display-name";
import { TaskSummarySplashOverlay } from "@/components/manager/tasks/summary/TaskSummarySplashOverlay";
import { TaskSummaryReportCanvas } from "@/components/manager/tasks/summary/TaskSummaryReportCanvas";

function isValidEmail(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  const at = trimmed.indexOf("@");
  if (at < 1 || at === trimmed.length - 1) return false;
  const domain = trimmed.slice(at + 1);
  return domain.includes(".");
}

function parseAddressList(raw: string): string[] {
  return raw
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
}

function validateAddressField(label: string, raw: string, required: boolean): string | null {
  const list = parseAddressList(raw);
  if (required && list.length === 0) return `${label} requires at least one email.`;
  for (const email of list) {
    if (!isValidEmail(email)) return `${label} has an invalid address: ${email}`;
  }
  return null;
}

async function loadChangelogForDraft(
  rangeStartIso: string,
  rangeEndIso: string,
): Promise<TaskSummaryEmailDraft["changelogEntries"]> {
  const archive = await fetchChangelogArchive();
  return selectChangelogEntriesForSummary(archive.entries ?? [], rangeStartIso, rangeEndIso);
}

async function loadSeoNewsletterForDraft(): Promise<string | null> {
  const archive = await fetchGoogleSeoArchive();
  const entry = selectLatestGoogleSeoEntryForSummary(archive.entries ?? []);
  if (!entry) return null;
  const contextJson = buildGoogleSeoNewsletterPromptContext(entry).trim();
  return contextJson || null;
}

/** Full Summary generate budget (metrics + OpenRouter). Fail visibly instead of hanging the splash. */
const SUMMARY_GENERATE_TIMEOUT_MS = 90_000;
/** Cap parallel task-detail fan-out so we do not stampede the hub during Summary. */
const TASK_DETAIL_ENRICH_CONCURRENCY = 4;

async function mapPool<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  if (items.length === 0) return [];
  const results = new Array<R>(items.length);
  let cursor = 0;
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await worker(items[index]!);
    }
  });
  await Promise.all(runners);
  return results;
}

export type TaskSummaryEmailStudioProps = {
  /** Same visible Manager tasks as the permanent left dock. */
  tasks: TeamTask[];
  /** Same checkbox selection as the permanent left dock. */
  checkedTaskIds: Set<number>;
  /** Controls the far-left Email Settings slide-over drawer. */
  settingsOpen?: boolean;
  onCloseSettings?: () => void;
};

/**
 * Summary canvas + far-left slide-over email settings drawer.
 * Left dock stays permanently in TasksShell (shared StudioLeftDock).
 */
export function TaskSummaryEmailStudio({
  tasks,
  checkedTaskIds,
  settingsOpen = false,
  onCloseSettings,
}: TaskSummaryEmailStudioProps): React.ReactElement {
  const { user } = useAuth();
  const { activeTeam, members } = useTeam();
  const { sites } = useWordPressSites();
  const teamId = activeTeam?.id ?? 0;

  const siteNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const site of sites) {
      map.set(site.id, wordpressSiteMenuDisplayName(site));
    }
    for (const opt of buildTaskClientOptions(sites)) {
      if (!map.has(opt.id)) map.set(opt.id, opt.name);
      else if (opt.id === NEO_PULSE_DEV_SITE_ID) map.set(opt.id, opt.name);
    }
    return map;
  }, [sites]);

  const [draft, setDraft] = useState<TaskSummaryEmailDraft>(() => {
    const range = defaultSummaryRange();
    return emptyTaskSummaryDraft(
      range.rangeStartIso,
      range.rangeEndIso,
      range.dateRangeLabel,
      { replyTo: user?.email ?? "" },
    );
  });
  const [statusLine, setStatusLine] = useState("Ready");
  const [busy, setBusy] = useState<"idle" | "generate" | "send">("idle");
  const [hydrated, setHydrated] = useState(false);
  const [splashOn, setSplashOn] = useState(true);
  const autoSummarizedRef = useRef(false);
  const lastSelectionKeyRef = useRef("");
  const generateAbortRef = useRef<AbortController | null>(null);

  const liveSelectedTasks = useMemo(() => {
    const raw =
      checkedTaskIds.size > 0
        ? tasks.filter((task) => checkedTaskIds.has(task.id))
        : tasks;
    return managerTasksToSummaryTasks(raw, siteNameById);
  }, [checkedTaskIds, tasks, siteNameById]);

  const selectionKey = useMemo(
    () =>
      `${draft.rangeStartIso}:${draft.rangeEndIso}:${checkedTaskIds.size}:${liveSelectedTasks
        .map((task) => `${task.id}:${task.status}`)
        .join("|")}`,
    [checkedTaskIds.size, draft.rangeEndIso, draft.rangeStartIso, liveSelectedTasks],
  );

  useEffect(() => {
    if (!teamId || hydrated) return;
    const range = defaultSummaryRange();
    const saved = loadDraftSnapshot(teamId);
    const delivery = loadDeliveryDefaults(teamId);
    if (saved) {
      setDraft(
        normalizeTaskSummaryDraft({
          ...saved,
          rangeStartIso: range.rangeStartIso,
          rangeEndIso: range.rangeEndIso,
          dateRangeLabel: range.dateRangeLabel,
          delivery: {
            to: delivery?.to ?? saved.delivery.to,
            cc: delivery?.cc ?? saved.delivery.cc,
            bcc: delivery?.bcc ?? saved.delivery.bcc,
            replyTo:
              delivery?.replyTo ||
              saved.delivery.replyTo ||
              user?.email ||
              "",
          },
        }),
      );
    } else {
      setDraft(
        emptyTaskSummaryDraft(range.rangeStartIso, range.rangeEndIso, range.dateRangeLabel, {
          to: delivery?.to ?? "",
          cc: delivery?.cc ?? "",
          bcc: delivery?.bcc ?? "",
          replyTo: delivery?.replyTo || user?.email || "",
        }),
      );
    }
    setHydrated(true);
  }, [hydrated, teamId, user?.email]);

  useEffect(() => {
    if (!teamId || !hydrated) return;
    saveDraftSnapshot(teamId, draft);
  }, [draft, hydrated, teamId]);

  useEffect(() => {
    if (!hydrated || !autoSummarizedRef.current) return;
    let cancelled = false;
    void loadChangelogForDraft(draft.rangeStartIso, draft.rangeEndIso)
      .then((changelogEntries) => {
        if (cancelled || changelogEntries.length === 0) return;
        const nextEntry = changelogEntries[0];
        setDraft((prev) => {
          const current = prev.changelogEntries[0];
          if (
            current?.id === nextEntry.id &&
            current.title === nextEntry.title &&
            current.date === nextEntry.date
          ) {
            return prev;
          }
          return normalizeTaskSummaryDraft({
            ...prev,
            changelogEntries,
            htmlOverride: prev.htmlOverride ? buildTaskSummaryEmailHtml({
              ...prev,
              changelogEntries,
            }) : "",
          });
        });
      })
      .catch(() => {
        /* keep prior changelogEntries */
      });
    return () => {
      cancelled = true;
    };
  }, [draft.rangeEndIso, draft.rangeStartIso, hydrated]);

  const emailParts = useMemo(() => buildTaskSummaryEmailParts(draft), [draft]);

  const handleSaveDeliveryDefaults = useCallback(() => {
    if (!teamId) return;
    saveDeliveryDefaults(teamId, draft.delivery);
    setStatusLine("Delivery defaults saved");
  }, [draft.delivery, teamId]);

  const handleGenerate = useCallback(async () => {
    if (!teamId || busy !== "idle") return;
    generateAbortRef.current?.abort();
    const controller = new AbortController();
    generateAbortRef.current = controller;
    const timeoutId = window.setTimeout(() => {
      controller.abort("summary-timeout");
    }, SUMMARY_GENERATE_TIMEOUT_MS);
    const { signal } = controller;
    setBusy("generate");
    setStatusLine("Generating summary…");
    try {
      const enrichLiveTasks = mapPool(liveSelectedTasks, TASK_DETAIL_ENRICH_CONCURRENCY, async (sourceTask) => {
        const numericId = Number(sourceTask.id.replace("manager-", ""));
        if (!Number.isFinite(numericId) || numericId <= 0) return sourceTask;
        if (signal.aborted) return sourceTask;
        try {
          const detail = await fetchTaskDetail(teamId, numericId);
          if (signal.aborted) return sourceTask;
          const detailLinks = Array.isArray(detail.task?.links) && detail.task.links.length > 0
            ? detail.task.links
            : sourceTask.links;
          let noteDocUrl: string | undefined;
          const notes = Array.isArray(detail.notes) ? detail.notes : [];
          for (let i = notes.length - 1; i >= 0; i -= 1) {
            const found = extractGoogleDocUrlFromText(notes[i]?.body);
            if (found) {
              noteDocUrl = found;
              break;
            }
          }
          const descDocUrl = extractGoogleDocUrlFromText(
            detail.task?.description ?? sourceTask.description,
          );
          const docUrl =
            primaryTaskDocumentUrl(detailLinks) ?? noteDocUrl ?? descDocUrl ?? sourceTask.docUrl;
          const subTitles = (detail.subtasks ?? [])
            .map((sub) => sub.title.trim())
            .filter(Boolean);
          if (subTitles.length === 0) {
            return docUrl !== sourceTask.docUrl || detailLinks !== sourceTask.links
              ? { ...sourceTask, links: detailLinks, ...(docUrl ? { docUrl } : {}) }
              : sourceTask;
          }
          const summaryLine = subTitles.join("; ");
          return {
            ...sourceTask,
            links: detailLinks,
            ...(docUrl ? { docUrl } : {}),
            description: sourceTask.description
              ? `${sourceTask.description}\n${summaryLine}`
              : summaryLine,
            stepSummary: summaryLine,
          };
        } catch {
          return sourceTask;
        }
      });
      const archivesPromise =
        checkedTaskIds.size > 0
          ? Promise.resolve({ ok: true as const, archives: [], zips: [] })
          : fetchTaskArchives(teamId, {
              from: draft.rangeStartIso,
              to: draft.rangeEndIso,
            });
      const [
        enrichedLiveTasks,
        archiveResult,
        auditRuns,
        metrics,
        seoNewsletterJson,
        changelogEntries,
      ] = await Promise.all([
        enrichLiveTasks,
        archivesPromise,
        fetchCompletedAuditRunsForSummary({
          teamId,
          rangeStartIso: draft.rangeStartIso,
          rangeEndIso: draft.rangeEndIso,
          signal,
        }),
        fetchWeeklySummaryMetrics(signal),
        loadSeoNewsletterForDraft().catch(() => null),
        loadChangelogForDraft(draft.rangeStartIso, draft.rangeEndIso).catch(
          () => [] as TaskSummaryEmailDraft["changelogEntries"],
        ),
      ]);
      if (signal.aborted) {
        throw new DOMException("Summary timed out", "AbortError");
      }
      if (!archiveResult.ok) {
        throw new Error(archiveResult.error || "Could not load archived tasks for this range.");
      }
      const archivedSummaryTasks = managerTasksToSummaryTasks(
        archivedSummariesToTasks(archiveResult.archives),
        siteNameById,
      );
      const liveIds = new Set(enrichedLiveTasks.map((task) => task.id));
      const mergedManagerTasks = [
        ...enrichedLiveTasks,
        ...archivedSummaryTasks.filter((task) => !liveIds.has(task.id)),
      ];
      const managerTasksWithDocs = enrichManagerTasksWithRunDocs(mergedManagerTasks, auditRuns);
      const auditTasks = auditRunsToSummaryTasks({
        runs: auditRuns,
        existingTasks: managerTasksWithDocs,
        siteNameById,
      });
      const editorialTasks = nextMonthEditorialToSummaryTasks({
        clients: metrics.clients,
        completedAt: draft.rangeEndIso,
      });
      const packet = buildTaskSummaryPacketFromSelection({
        selectedTasks: [...managerTasksWithDocs, ...auditTasks, ...editorialTasks],
        rangeStartIso: draft.rangeStartIso,
        rangeEndIso: draft.rangeEndIso,
      });
      if (metrics.clients.length === 0) {
        throw new Error("No clients came back from White Label, so there is nothing to summarize.");
      }
      const activeChangelogEntry =
        draft.sectionEnabled.changelog !== false
          ? (changelogEntries[0] ?? draft.changelogEntries[0] ?? null)
          : null;
      const next = await generateTaskSummaryEmailDraft({
        packet,
        metrics,
        delivery: draft.delivery,
        seoUpdateNewsletterJson:
          draft.sectionEnabled.seoUpdates !== false ? (seoNewsletterJson ?? undefined) : undefined,
        changelogEntry: activeChangelogEntry,
        signal,
      });
      if (signal.aborted) {
        throw new DOMException("Summary timed out", "AbortError");
      }
      setDraft((prev) => {
        const merged = normalizeTaskSummaryDraft({
          ...next,
          delivery: prev.delivery,
          sectionOrder: prev.sectionOrder,
          sectionEnabled: prev.sectionEnabled,
          rangeStartIso: prev.rangeStartIso,
          rangeEndIso: prev.rangeEndIso,
          reportHeading: "Neo Digital Weekly",
          dateRangeLabel: prev.dateRangeLabel || next.dateRangeLabel,
          waitingOnYou: next.waitingOnYou.length > 0 ? next.waitingOnYou : prev.waitingOnYou,
          changelogEntries:
            changelogEntries.length > 0 ? changelogEntries : prev.changelogEntries,
          htmlOverride: "",
        });
        return {
          ...merged,
          htmlOverride: buildTaskSummaryEmailHtml(merged),
        };
      });
      setStatusLine(
        `Generated · ${metrics.clients.length} clients · ${packet.completedInPeriod.length} tasks done`,
      );
    } catch (err) {
      if (generateAbortRef.current !== controller) {
        return;
      }
      if (err instanceof DOMException && err.name === "AbortError") {
        setStatusLine("Summary timed out. Click Generate again.");
        return;
      }
      setStatusLine(err instanceof Error ? err.message : "Auto-generate failed.");
    } finally {
      window.clearTimeout(timeoutId);
      setSplashOn(false);
      if (generateAbortRef.current === controller) {
        generateAbortRef.current = null;
        setBusy("idle");
      }
    }
  }, [
    busy,
    checkedTaskIds.size,
    draft.changelogEntries,
    draft.delivery,
    draft.rangeEndIso,
    draft.rangeStartIso,
    draft.sectionEnabled.changelog,
    draft.sectionEnabled.seoUpdates,
    liveSelectedTasks,
    siteNameById,
    teamId,
  ]);

  const handleGenerateRef = useRef(handleGenerate);
  handleGenerateRef.current = handleGenerate;

  useEffect(() => {
    if (!hydrated || busy !== "idle") return;
    if (selectionKey === lastSelectionKeyRef.current) return;
    lastSelectionKeyRef.current = selectionKey;
    if (!autoSummarizedRef.current) {
      autoSummarizedRef.current = true;
      void handleGenerateRef.current();
      return;
    }
    void handleGenerateRef.current();
  }, [busy, hydrated, selectionKey]);

  useEffect(() => {
    return () => {
      generateAbortRef.current?.abort();
    };
  }, []);

  const handleSend = useCallback(async () => {
    if (!teamId || busy !== "idle") return;
    const toError = validateAddressField("To", draft.delivery.to, true);
    if (toError) {
      setStatusLine(toError);
      return;
    }
    const ccError = validateAddressField("CC", draft.delivery.cc, false);
    if (ccError) {
      setStatusLine(ccError);
      return;
    }
    const bccError = validateAddressField("BCC", draft.delivery.bcc, false);
    if (bccError) {
      setStatusLine(bccError);
      return;
    }
    const replyError = validateAddressField("Reply-To", draft.delivery.replyTo, false);
    if (replyError) {
      setStatusLine(replyError);
      return;
    }
    if (!emailParts.subject.trim()) {
      setStatusLine("Subject is required.");
      return;
    }

    setBusy("send");
    setStatusLine("Sending…");
    try {
      const result = await sendTeamMail(teamId, {
        to: draft.delivery.to.trim(),
        subject: emailParts.subject,
        message: emailParts.text,
        html: emailParts.html,
        cc: draft.delivery.cc.trim() || undefined,
        bcc: draft.delivery.bcc.trim() || undefined,
        replyTo: draft.delivery.replyTo.trim() || undefined,
      });
      if (!result.ok) {
        setStatusLine(result.error ?? "Send failed.");
        return;
      }
      setStatusLine(result.transport ? `Sent via ${result.transport}` : "Sent");
    } catch (err) {
      setStatusLine(err instanceof Error ? err.message : "Send failed.");
    } finally {
      setBusy("idle");
    }
  }, [busy, draft.delivery, emailParts, teamId]);

  return (
    <div className="relative flex h-full min-h-0 flex-1 overflow-hidden bg-black font-sans text-base">
      <main className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-black">
        <div className={splashOn ? "invisible flex min-h-0 min-w-0 flex-1 flex-col" : "flex min-h-0 min-w-0 flex-1 flex-col"}>
          <TaskSummaryReportCanvas draft={draft} onChange={setDraft} />
        </div>
        <TaskSummarySplashOverlay
          visible={splashOn}
          statusText="Writing the weekly summary"
          ariaLabel="Writing the weekly summary"
        />
      </main>

      <TaskSummaryEmailDock
        open={settingsOpen}
        onClose={() => onCloseSettings?.()}
        draft={draft}
        members={members}
        onChange={setDraft}
        onSaveDeliveryDefaults={handleSaveDeliveryDefaults}
        onSend={() => void handleSend()}
        sendDisabled={!teamId || busy !== "idle"}
        sendBusy={busy === "send"}
        statusLine={statusLine}
      />
    </div>
  );
}
