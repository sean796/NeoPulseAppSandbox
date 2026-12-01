import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Mail, Sparkles } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useTeam } from "@/contexts/TeamContext";
import { useWordPressSites } from "@/hooks/use-wordpress-sites";
import { TaskSummaryEmailDock } from "@/components/manager/tasks/summary/TaskSummaryEmailDock";
import { TaskSummaryTasksDock } from "@/components/manager/tasks/summary/TaskSummaryTasksDock";
import { loadApiKey } from "@/lib/api";
import { dismissWorkspaceTask, listWorkspaceTasks } from "@/lib/task-manager/runtime-store";
import { fetchChangelogArchive } from "@/lib/changelog/changelog-api";
import { generateTaskSummaryEmailDraft } from "@/lib/task-summary-email/task-summary-email-agent";
import { buildTaskSummaryEmailParts } from "@/lib/task-summary-email/task-summary-email-builder";
import { selectChangelogEntriesForSummary } from "@/lib/task-summary-email/task-summary-email-changelog";
import {
  buildBaselineTaskSummaryDraft,
  buildTaskSummaryPacketFromSelection,
  defaultSummaryRange,
  mergeSummarySourceTasks,
} from "@/lib/task-summary-email/task-summary-email-sources";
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

function applySelectionToDraft(
  prev: TaskSummaryEmailDraft,
  selectedTasks: TaskSummarySourceTask[],
): TaskSummaryEmailDraft {
  const packet = buildTaskSummaryPacketFromSelection({
    selectedTasks,
    rangeStartIso: prev.rangeStartIso,
    rangeEndIso: prev.rangeEndIso,
  });
  const next = buildBaselineTaskSummaryDraft({
    packet,
    delivery: prev.delivery,
  });
  return normalizeTaskSummaryDraft({
    ...next,
    subject: prev.subject || next.subject,
    reportHeading: prev.reportHeading || next.reportHeading,
    dateRangeLabel: prev.dateRangeLabel || next.dateRangeLabel,
    delivery: prev.delivery,
    sectionOrder: prev.sectionOrder,
    sectionEnabled: prev.sectionEnabled,
    waitingOnYou: prev.waitingOnYou,
    changelogEntries: prev.changelogEntries,
    footerText: prev.footerText || next.footerText,
    executiveHeadline: prev.executiveHeadline || next.executiveHeadline,
    executiveSummary: prev.executiveSummary || next.executiveSummary,
  });
}

async function loadChangelogForDraft(
  rangeStartIso: string,
  rangeEndIso: string,
): Promise<TaskSummaryEmailDraft["changelogEntries"]> {
  const archive = await fetchChangelogArchive();
  return selectChangelogEntriesForSummary(archive.entries ?? [], rangeStartIso, rangeEndIso);
}

export function TaskSummaryEmailStudio(): React.ReactElement {
  const { user } = useAuth();
  const { activeTeam, members, refreshTasksWorkspace } = useTeam();
  const { sites } = useWordPressSites();
  const teamId = activeTeam?.id ?? 0;

  const siteNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const site of sites) {
      map.set(site.id, wordpressSiteMenuDisplayName(site));
    }
    return map;
  }, [sites]);

  const siteOptions = useMemo(
    () =>
      sites.map((site) => ({
        id: site.id,
        name: wordpressSiteMenuDisplayName(site),
      })),
    [sites],
  );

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
  const [busy, setBusy] = useState<"idle" | "generate" | "send" | "load" | "delete">("idle");
  const [hydrated, setHydrated] = useState(false);
  const [sourceTasks, setSourceTasks] = useState<TaskSummarySourceTask[]>([]);
  const [selectedTaskIds, setSelectedTaskIds] = useState<Set<string>>(() => new Set());
  const [tasksLoaded, setTasksLoaded] = useState(false);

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

  useEffect(() => {
    if (!tasksLoaded) return;
    setDraft((prev) => applySelectionToDraft(prev, selectedTasks));
  }, [selectedTasks, tasksLoaded]);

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
      const [next, changelogEntries] = await Promise.all([
        generateTaskSummaryEmailDraft({
          packet,
          apiKey,
          delivery: draft.delivery,
        }),
        loadChangelogForDraft(draft.rangeStartIso, draft.rangeEndIso).catch(() => [] as TaskSummaryEmailDraft["changelogEntries"]),
      ]);
      setDraft((prev) =>
        normalizeTaskSummaryDraft({
          ...next,
          delivery: prev.delivery,
          sectionOrder: prev.sectionOrder,
          sectionEnabled: prev.sectionEnabled,
          rangeStartIso: prev.rangeStartIso,
          rangeEndIso: prev.rangeEndIso,
          dateRangeLabel: prev.dateRangeLabel || next.dateRangeLabel,
          waitingOnYou: next.waitingOnYou.length > 0 ? next.waitingOnYou : prev.waitingOnYou,
          changelogEntries:
            changelogEntries.length > 0 ? changelogEntries : prev.changelogEntries,
        }),
      );
      setStatusLine(
        `Generated · ${packet.completedInPeriod.length} done · ${packet.activeInHand.length} in hand`,
      );
    } catch (err) {
      setStatusLine(err instanceof Error ? err.message : "Auto-generate failed.");
    } finally {
      setBusy("idle");
    }
  }, [busy, draft.delivery, draft.rangeEndIso, draft.rangeStartIso, selectedTasks, teamId]);

  const handleCopyHtml = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(emailParts.html);
      setStatusLine("HTML copied");
    } catch {
      setStatusLine("Could not copy HTML.");
    }
  }, [emailParts.html]);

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
    <div className="flex h-full min-h-0 flex-1 overflow-hidden bg-black font-sans text-base">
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

      <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-black">
        <div className="flex h-11 shrink-0 items-center gap-1.5 border-b border-white/10 px-3">
          <Mail className="h-4 w-4 shrink-0 text-primary" aria-hidden />
          <span className="min-w-0 flex-1 truncate text-base tabular-nums text-muted-foreground">
            {statusLine}
          </span>
          <Button
            type="button"
            variant="quiet"
            disabled={busy !== "idle"}
            onClick={() => void handleCopyHtml()}
          >
            Copy HTML
          </Button>
          <Button
            type="button"
            variant="tool"
            icon={Sparkles}
            disabled={busy !== "idle" || !teamId}
            onClick={() => void handleGenerate()}
          >
            {busy === "generate" ? "Summarizing…" : "Summarize"}
          </Button>
          <Button
            type="button"
            variant="run"
            disabled={busy !== "idle" || !teamId}
            onClick={() => void handleSend()}
          >
            {busy === "send" ? "Sending…" : "Send"}
          </Button>
        </div>
        <div className="min-h-0 min-w-0 flex-1 overflow-hidden p-3">
          <iframe
            title="Summary email preview"
            className={cn("h-full w-full border-0 bg-[#0a0a0a]")}
            srcDoc={emailParts.html}
          />
        </div>
      </main>

      <aside
        aria-label="Summary email settings"
        className="flex w-[24rem] shrink-0 flex-col overflow-hidden border-l border-white/10 bg-black"
      >
        <div className="flex h-11 shrink-0 items-center border-b border-white/10 px-3">
          <h2 className="min-w-0 flex-1 truncate text-base font-semibold text-white">Email</h2>
        </div>
        <div className="min-h-0 flex-1 overflow-hidden">
          <TaskSummaryEmailDock
            draft={draft}
            members={members}
            siteOptions={siteOptions}
            onChange={setDraft}
            onSaveDeliveryDefaults={handleSaveDeliveryDefaults}
          />
        </div>
      </aside>
    </div>
  );
}
