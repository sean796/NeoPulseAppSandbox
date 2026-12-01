import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useTeam } from "@/contexts/TeamContext";
import { useWordPressSites } from "@/hooks/use-wordpress-sites";
import { TaskSummaryEmailDock } from "@/components/manager/tasks/summary/TaskSummaryEmailDock";
import { TaskSummaryTasksDock } from "@/components/manager/tasks/summary/TaskSummaryTasksDock";
import { loadApiKey } from "@/lib/api";
import { dismissWorkspaceTask, listWorkspaceTasks } from "@/lib/task-manager/runtime-store";
import { fetchChangelogArchive } from "@/lib/changelog/changelog-api";
import { fetchGoogleSeoArchive } from "@/lib/google-seo-updates/google-seo-live-prompt";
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
  buildTaskSummaryPacketFromSelection,
  defaultSummaryRange,
  mergeSummarySourceTasks,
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
  type TaskSummarySourceTask,
} from "@/lib/task-summary-email/task-summary-email-types";
import { deleteTask, fetchAllTeamTasks } from "@/lib/tasks-api";
import { sendTeamMail } from "@/lib/teams-api";
import { wordpressSiteMenuDisplayName } from "@/lib/wordpress-site-display-name";
import { Button } from "@/ui";
import { ContentOptimizerSplashOverlay } from "@/components/overview/studio/ContentOptimizerSplashOverlay";
import { TaskSummaryReportCanvas } from "@/components/manager/tasks/summary/TaskSummaryReportCanvas";
import { cn } from "@/lib/utils";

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
  onToolbarChange?: (toolbar: React.ReactNode | null) => void;
};

export function TaskSummaryEmailStudio({
  onToolbarChange,
}: TaskSummaryEmailStudioProps = {}): React.ReactElement {
  const { user } = useAuth();
  const { activeTeam, members, refreshTasksWorkspace } = useTeam();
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
  const [, setStatusLine] = useState("Ready");
  const [busy, setBusy] = useState<"idle" | "generate" | "send" | "load" | "delete">("idle");
  const [hydrated, setHydrated] = useState(false);
  const [sourceTasks, setSourceTasks] = useState<TaskSummarySourceTask[]>([]);
  const [selectedTaskIds, setSelectedTaskIds] = useState<Set<string>>(() => new Set());
  const [tasksLoaded, setTasksLoaded] = useState(false);
  const [splashOn, setSplashOn] = useState(true);
  const autoSummarizedRef = useRef(false);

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
        setDraft((prev) =>
          normalizeTaskSummaryDraft({
            ...prev,
            changelogEntries,
          }),
        );
      })
      .catch(() => {
        /* keep prior changelogEntries */
      });
    return () => {
      cancelled = true;
    };
  }, [draft.rangeEndIso, draft.rangeStartIso, hydrated]);

  const emailParts = useMemo(() => buildTaskSummaryEmailParts(draft), [draft]);

  const selectedTasks = useMemo(
    () => sourceTasks.filter((task) => selectedTaskIds.has(task.id)),
    [selectedTaskIds, sourceTasks],
  );

  const handleSaveDeliveryDefaults = useCallback(() => {
    if (!teamId) return;
    saveDeliveryDefaults(teamId, draft.delivery);
    setStatusLine("Delivery defaults saved");
  }, [draft.delivery, teamId]);

  const loadSourceTasks = useCallback(async () => {
    if (!teamId) throw new Error("Select a team first.");
    const managerTasks = await fetchAllTeamTasks(teamId);
    const workspaceTasks = listWorkspaceTasks();
    return mergeSummarySourceTasks(managerTasks, workspaceTasks, siteNameById);
  }, [siteNameById, teamId]);

  const handleRefreshTasks = useCallback(async () => {
    if (!teamId || busy === "load") return;
    setBusy("load");
    setStatusLine("Loading tasks…");
    try {
      const merged = await loadSourceTasks();
      setSourceTasks(merged);
      setSelectedTaskIds((prev) => {
        if (prev.size === 0 && !tasksLoaded) {
          return new Set(merged.map((task) => task.id));
        }
        const valid = new Set(merged.map((task) => task.id));
        const next = new Set<string>();
        for (const id of prev) {
          if (valid.has(id)) next.add(id);
        }
        return next;
      });
      setTasksLoaded(true);
      setStatusLine(`${merged.length} tasks loaded`);
    } catch (err) {
      setStatusLine(err instanceof Error ? err.message : "Could not load tasks.");
    } finally {
      setBusy("idle");
    }
  }, [busy, loadSourceTasks, tasksLoaded, teamId]);

  useEffect(() => {
    if (!teamId || !hydrated || tasksLoaded) return;
    void handleRefreshTasks();
  }, [handleRefreshTasks, hydrated, tasksLoaded, teamId]);

  const handleToggleTask = useCallback((taskId: string) => {
    setSelectedTaskIds((prev) => {
      const next = new Set(prev);
      if (next.has(taskId)) next.delete(taskId);
      else next.add(taskId);
      return next;
    });
  }, []);

  const handleToggleSelectAllVisible = useCallback((visibleIds: string[]) => {
    setSelectedTaskIds((prev) => {
      if (visibleIds.length === 0) return prev;
      const allSelected = visibleIds.every((id) => prev.has(id));
      const next = new Set(prev);
      if (allSelected) {
        for (const id of visibleIds) next.delete(id);
      } else {
        for (const id of visibleIds) next.add(id);
      }
      return next;
    });
  }, []);

  const handleDeleteSourceTasks = useCallback(
    async (targets: TaskSummarySourceTask[]) => {
      if (targets.length === 0 || busy === "delete") return;
      setBusy("delete");
      setStatusLine(targets.length === 1 ? "Deleting task…" : `Deleting ${targets.length} tasks…`);
      try {
        const deletedIds = new Set<string>();
        const workspaceNow = listWorkspaceTasks();
        let managerDeleted = false;

        for (const task of targets) {
          if (task.source === "workspace") {
            const wsId = task.id.startsWith("workspace-")
              ? task.id.slice("workspace-".length)
              : task.id;
            dismissWorkspaceTask(wsId);
            deletedIds.add(task.id);
          } else if (task.source === "manager" && teamId) {
            const rawId = task.id.startsWith("manager-")
              ? task.id.slice("manager-".length)
              : task.id;
            const numericId = Number(rawId);
            if (Number.isFinite(numericId) && numericId > 0) {
              const res = await deleteTask(teamId, numericId);
              if (res.ok) {
                deletedIds.add(task.id);
                managerDeleted = true;
                for (const ws of workspaceNow) {
                  if (ws.syncedTeamTaskId === numericId) {
                    dismissWorkspaceTask(ws.id);
                  }
                }
              }
            }
          }
        }

        if (deletedIds.size > 0) {
          setSourceTasks((prev) => prev.filter((t) => !deletedIds.has(t.id)));
          setSelectedTaskIds((prev) => {
            const next = new Set(prev);
            for (const id of deletedIds) next.delete(id);
            return next;
          });
          if (managerDeleted) {
            void refreshTasksWorkspace();
          }
          setStatusLine(
            deletedIds.size === 1 ? "Deleted 1 task" : `Deleted ${deletedIds.size} tasks`,
          );
        } else {
          setStatusLine("Could not delete task.");
        }
      } catch (err) {
        setStatusLine(err instanceof Error ? err.message : "Could not delete task.");
      } finally {
        setBusy("idle");
      }
    },
    [busy, refreshTasksWorkspace, teamId],
  );

  const handleGenerate = useCallback(async () => {
    if (!teamId || busy !== "idle") return;
    const apiKey = loadApiKey()?.trim() ?? "";
    if (!apiKey) {
      setStatusLine("OpenRouter API key required to auto-generate.");
      return;
    }
    setBusy("generate");
    setStatusLine("Generating summary…");
    try {
      const packet = buildTaskSummaryPacketFromSelection({
        selectedTasks,
        rangeStartIso: draft.rangeStartIso,
        rangeEndIso: draft.rangeEndIso,
      });
      const [seoNewsletterJson, changelogEntries] = await Promise.all([
        loadSeoNewsletterForDraft().catch(() => null),
        loadChangelogForDraft(draft.rangeStartIso, draft.rangeEndIso).catch(
          () => [] as TaskSummaryEmailDraft["changelogEntries"],
        ),
      ]);
      const next = await generateTaskSummaryEmailDraft({
        packet,
        apiKey,
        delivery: draft.delivery,
        seoUpdateNewsletterJson: seoNewsletterJson ?? undefined,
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
        `Generated · ${packet.completedInPeriod.length} done · ${packet.activeInHand.length} in hand`,
      );
    } catch (err) {
      setStatusLine(err instanceof Error ? err.message : "Auto-generate failed.");
    } finally {
      setBusy("idle");
    }
  }, [busy, draft.delivery, draft.rangeEndIso, draft.rangeStartIso, selectedTasks, teamId]);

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

  useEffect(() => {
    if (!tasksLoaded || autoSummarizedRef.current || busy !== "idle") return;
    autoSummarizedRef.current = true;
    if (selectedTasks.length === 0) {
      setSplashOn(false);
      return;
    }
    void handleGenerate().finally(() => setSplashOn(false));
  }, [busy, handleGenerate, selectedTasks, tasksLoaded]);

  useEffect(() => {
    if (!onToolbarChange) return;
    onToolbarChange(
      <div className="flex min-w-0 items-center gap-1.5">
        <Button
          type="button"
          variant="run"
          disabled={busy !== "idle" || !teamId}
          onClick={() => void handleSend()}
        >
          {busy === "send" ? "Sending…" : "Send"}
        </Button>
      </div>,
    );
    return () => onToolbarChange(null);
  }, [busy, handleSend, onToolbarChange, teamId]);

  return (
    <div className="relative flex h-full min-h-0 flex-1 overflow-hidden bg-black font-sans text-base">
      <TaskSummaryTasksDock
        tasks={sourceTasks}
        selectedTaskIds={selectedTaskIds}
        loading={busy === "load"}
        deleting={busy === "delete"}
        onToggleTask={handleToggleTask}
        onToggleSelectAllVisible={handleToggleSelectAllVisible}
        onDeleteTask={(task) => void handleDeleteSourceTasks([task])}
        onDeleteSelected={(targets) => void handleDeleteSourceTasks(targets)}
        onRefresh={() => void handleRefreshTasks()}
      />

      <main className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-black">
        <div className={cn("flex min-h-0 min-w-0 flex-1 flex-col", splashOn ? "invisible" : "")}>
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
        className="flex w-[24rem] shrink-0 flex-col overflow-hidden border-l border-white/10 bg-black"
      >
        <TaskSummaryEmailDock
          draft={draft}
          members={members}
          onChange={setDraft}
          onSaveDeliveryDefaults={handleSaveDeliveryDefaults}
        />
      </aside>
    </div>
  );
}
