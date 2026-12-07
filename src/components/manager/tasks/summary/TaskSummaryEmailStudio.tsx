import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useTeam } from "@/contexts/TeamContext";
import { useWordPressSites } from "@/hooks/use-wordpress-sites";
import { TaskSummaryEmailDock } from "@/components/manager/tasks/summary/TaskSummaryEmailDock";
import { fetchChangelogArchive } from "@/lib/changelog/changelog-api";
import { fetchGoogleSeoArchive } from "@/lib/google-seo-updates/google-seo-live-prompt";
import { fetchTaskDetail } from "@/lib/tasks-api";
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
import {
  buildBaselineTaskSummaryDraft,
  buildTaskSummaryPacketFromSelection,
  defaultSummaryRange,
  managerTasksToSummaryTasks,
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
import { ContentOptimizerSplashOverlay } from "@/components/overview/studio/ContentOptimizerSplashOverlay";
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

export type TaskSummaryEmailStudioProps = {
  /** Same visible Manager tasks as the permanent left dock. */
  tasks: TeamTask[];
  /** Same checkbox selection as the permanent left dock. */
  checkedTaskIds: Set<number>;
};

/**
 * Summary canvas + email panel only.
 * Left dock stays permanently in TasksShell (shared StudioLeftDock).
 */
export function TaskSummaryEmailStudio({
  tasks,
  checkedTaskIds,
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

  const sourceTasks = useMemo(
    () => managerTasksToSummaryTasks(tasks, siteNameById),
    [tasks, siteNameById],
  );

  const selectedTasks = useMemo(() => {
    if (checkedTaskIds.size > 0) {
      const checked = tasks.filter((task) => checkedTaskIds.has(task.id));
      return managerTasksToSummaryTasks(checked, siteNameById);
    }
    return sourceTasks;
  }, [checkedTaskIds, tasks, siteNameById, sourceTasks]);

  const selectionKey = useMemo(
    () => selectedTasks.map((task) => task.id).join("|"),
    [selectedTasks],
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
    if (!hydrated) return;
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

  const syncDraftSiteCards = useCallback(
    (nextTasks: typeof selectedTasks) => {
      setDraft((prev) => {
        const packet = buildTaskSummaryPacketFromSelection({
          selectedTasks: nextTasks,
          rangeStartIso: prev.rangeStartIso,
          rangeEndIso: prev.rangeEndIso,
        });
        const baseline = buildBaselineTaskSummaryDraft({
          packet,
          delivery: prev.delivery,
        });
        const merged = normalizeTaskSummaryDraft({
          ...prev,
          rollupLine: baseline.rollupLine,
          doneThisWeek: baseline.doneThisWeek,
          inProgress: baseline.inProgress,
          htmlOverride: "",
        });
        return {
          ...merged,
          htmlOverride: buildTaskSummaryEmailHtml(merged),
        };
      });
    },
    [],
  );

  const handleGenerate = useCallback(async () => {
    if (!teamId || busy !== "idle") return;
    if (selectedTasks.length === 0) {
      setStatusLine("Select at least one task to generate.");
      syncDraftSiteCards([]);
      return;
    }
    setBusy("generate");
    setStatusLine("Generating summary…");
    try {
      const enrichedSelectedTasks = await Promise.all(
        selectedTasks.map(async (sourceTask) => {
          const numericId = Number(sourceTask.id.replace("manager-", ""));
          if (!Number.isFinite(numericId) || numericId <= 0) return sourceTask;
          try {
            const detail = await fetchTaskDetail(teamId, numericId);
            const subTitles = (detail.subtasks ?? [])
              .map((sub) => sub.title.trim())
              .filter(Boolean);
            if (subTitles.length === 0) return sourceTask;
            const summaryLine = subTitles.join("; ");
            return {
              ...sourceTask,
              description: sourceTask.description
                ? `${sourceTask.description}\n${summaryLine}`
                : summaryLine,
              stepSummary: summaryLine,
            };
          } catch {
            return sourceTask;
          }
        }),
      );
      const packet = buildTaskSummaryPacketFromSelection({
        selectedTasks: enrichedSelectedTasks,
        rangeStartIso: draft.rangeStartIso,
        rangeEndIso: draft.rangeEndIso,
      });
      const [seoNewsletterJson, changelogEntries] = await Promise.all([
        loadSeoNewsletterForDraft().catch(() => null),
        loadChangelogForDraft(draft.rangeStartIso, draft.rangeEndIso).catch(
          () => [] as TaskSummaryEmailDraft["changelogEntries"],
        ),
      ]);
      const activeChangelogEntry =
        draft.sectionEnabled.changelog !== false
          ? (changelogEntries[0] ?? draft.changelogEntries[0] ?? null)
          : null;
      const next = await generateTaskSummaryEmailDraft({
        packet,
        delivery: draft.delivery,
        seoUpdateNewsletterJson:
          draft.sectionEnabled.seoUpdates !== false ? (seoNewsletterJson ?? undefined) : undefined,
        changelogEntry: activeChangelogEntry,
      });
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
        `Generated · ${packet.completedInPeriod.length} done · ${packet.activeInHand.length} in progress`,
      );
    } catch (err) {
      setStatusLine(err instanceof Error ? err.message : "Auto-generate failed.");
    } finally {
      setBusy("idle");
    }
  }, [
    busy,
    draft.changelogEntries,
    draft.delivery,
    draft.rangeEndIso,
    draft.rangeStartIso,
    draft.sectionEnabled.changelog,
    draft.sectionEnabled.seoUpdates,
    selectedTasks,
    syncDraftSiteCards,
    teamId,
  ]);

  useEffect(() => {
    if (!hydrated) return;
    syncDraftSiteCards(selectedTasks);
  }, [hydrated, selectedTasks, syncDraftSiteCards]);

  useEffect(() => {
    if (!hydrated || busy !== "idle") return;
    if (selectionKey === lastSelectionKeyRef.current) return;
    lastSelectionKeyRef.current = selectionKey;
    if (!autoSummarizedRef.current) {
      autoSummarizedRef.current = true;
      if (selectedTasks.length === 0) {
        setSplashOn(false);
        return;
      }
      void handleGenerate().finally(() => setSplashOn(false));
      return;
    }
    if (selectedTasks.length === 0) return;
    void handleGenerate();
  }, [busy, handleGenerate, hydrated, selectedTasks.length, selectionKey]);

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

  void statusLine;

  return (
    <div className="relative flex h-full min-h-0 flex-1 overflow-hidden bg-black font-sans text-base">
      <main className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-black">
        <div className={splashOn ? "invisible flex min-h-0 min-w-0 flex-1 flex-col" : "flex min-h-0 min-w-0 flex-1 flex-col"}>
          <TaskSummaryReportCanvas draft={draft} onChange={setDraft} />
        </div>
        <ContentOptimizerSplashOverlay
          visible={splashOn}
          statusText="Writing the weekly summary"
          statusVisual="writing"
          ariaLabel="Writing the weekly summary"
        />
      </main>

      <aside
        aria-label="Summary email settings"
        className="flex w-[24rem] min-w-[24rem] max-w-[24rem] shrink-0 flex-col overflow-hidden border-l border-white/10 bg-black"
      >
        <TaskSummaryEmailDock
          draft={draft}
          members={members}
          onChange={setDraft}
          onSaveDeliveryDefaults={handleSaveDeliveryDefaults}
          onSend={() => void handleSend()}
          sendDisabled={!teamId || busy !== "idle"}
          sendBusy={busy === "send"}
        />
      </aside>
    </div>
  );
}
