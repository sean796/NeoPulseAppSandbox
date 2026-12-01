import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Import } from "lucide-react";
import {
  TaskFormFieldGrid,
  TaskFormInfieldSelect,
  TaskFormPanel,
} from "@/components/manager/tasks/TaskFormLayout";
import type { TaskFormPayload, WordPressSiteOption } from "@/components/manager/tasks/NewTaskDialog";
import { loadApiKey } from "@/lib/api";
import {
  extractTasksFromMeetingNotes,
  type MeetingImportChecklistItem,
} from "@/lib/task-meeting-import/meeting-import-agent";
import {
  disconnectGmailImport,
  fetchGmailImportStatus,
  openGmailImportAuthorize,
  readGmailMeetingNotes,
  scanGmailMeetingNotes,
  waitForGmailImportOauthMessage,
  type GmailImportStatus,
  type GmailMeetingMessage,
} from "@/lib/task-meeting-import/meeting-import-api";
import { TASK_STATUS_LABELS, TASK_STATUSES, type TaskStatus } from "@/lib/tasks-types";
import type { TeamMember } from "@/lib/teams-types";
import { isNeoPulseBotMember } from "@/lib/chat-neo-pulse";
import { Button, Field, TextareaField } from "@/ui";

type ImportMode = "scan" | "paste";

export type TasksImportMeetingDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sites: WordPressSiteOption[];
  members: TeamMember[];
  existingOpenTaskTitles: string[];
  defaultAssigneeId?: number | null;
  onCreateTasks: (payloads: TaskFormPayload[]) => Promise<boolean>;
};

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function keywordFromTitle(title: string): string {
  return title
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

export function TasksImportMeetingDialog({
  open,
  onOpenChange,
  sites,
  members,
  existingOpenTaskTitles,
  defaultAssigneeId = null,
  onCreateTasks,
}: TasksImportMeetingDialogProps): React.ReactElement {
  const [mode, setMode] = useState<ImportMode>("scan");
  const [status, setStatus] = useState<GmailImportStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [reading, setReading] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createProgress, setCreateProgress] = useState({ done: 0, total: 0 });
  const [messages, setMessages] = useState<GmailMeetingMessage[]>([]);
  const [selectedMessageId, setSelectedMessageId] = useState("");
  const [pasteText, setPasteText] = useState("");
  const [sourceMeta, setSourceMeta] = useState<{ subject: string; date: string }>({
    subject: "",
    date: "",
  });
  const [items, setItems] = useState<MeetingImportChecklistItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [statusLine, setStatusLine] = useState("Ready");

  const humanMembers = useMemo(
    () => members.filter((m) => !isNeoPulseBotMember(m)),
    [members],
  );

  const selectedCount = useMemo(() => items.filter((item) => item.selected).length, [items]);

  const reset = useCallback(() => {
    setMode("scan");
    setMessages([]);
    setSelectedMessageId("");
    setPasteText("");
    setSourceMeta({ subject: "", date: "" });
    setItems([]);
    setError(null);
    setStatusLine("Ready");
    setConnecting(false);
    setScanning(false);
    setReading(false);
    setExtracting(false);
    setCreating(false);
    setCreateProgress({ done: 0, total: 0 });
  }, []);

  const refreshStatus = useCallback(async () => {
    setStatusLoading(true);
    setError(null);
    try {
      const next = await fetchGmailImportStatus();
      setStatus(next);
      if (next.connected) {
        setStatusLine(`Connected as ${next.email || "sean@neodigital.ca"}`);
      } else if (next.error) {
        setStatusLine(next.error);
      } else {
        setStatusLine("Gmail not connected");
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not load Gmail status.";
      setError(message);
      setStatusLine(message);
    } finally {
      setStatusLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    reset();
    void refreshStatus();
  }, [open, refreshStatus, reset]);

  const handleConnect = useCallback(async () => {
    setConnecting(true);
    setError(null);
    setStatusLine("Opening Google consent…");
    try {
      const { popupBlocked } = await openGmailImportAuthorize();
      if (popupBlocked) {
        throw new Error("Popup blocked. Allow popups for Neo Pulse and try again.");
      }
      const result = await waitForGmailImportOauthMessage();
      if (!result.ok) {
        throw new Error(result.message);
      }
      await refreshStatus();
      setStatusLine(result.message);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Gmail connect failed.";
      setError(message);
      setStatusLine(message);
      await refreshStatus();
    } finally {
      setConnecting(false);
    }
  }, [refreshStatus]);

  const handleDisconnect = useCallback(async () => {
    setError(null);
    try {
      await disconnectGmailImport();
      await refreshStatus();
      setMessages([]);
      setSelectedMessageId("");
      setStatusLine("Disconnected");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Disconnect failed.";
      setError(message);
    }
  }, [refreshStatus]);

  const handleScan = useCallback(async () => {
    setScanning(true);
    setError(null);
    setItems([]);
    setStatusLine("Scanning Gmail for Gemini meeting notes…");
    try {
      const rows = await scanGmailMeetingNotes({ maxResults: 10 });
      setMessages(rows);
      setSelectedMessageId(rows[0]?.id ?? "");
      setStatusLine(rows.length > 0 ? `Found ${rows.length} meeting note emails` : "No Gemini meeting notes found");
      if (rows.length === 0) {
        setError("No recent Gemini meeting notes found in sean@neodigital.ca.");
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Gmail scan failed.";
      setError(message);
      setStatusLine(message);
    } finally {
      setScanning(false);
    }
  }, []);

  const runExtract = useCallback(
    async (sourceText: string, meetingSubject?: string, meetingDate?: string) => {
      setExtracting(true);
      setError(null);
      setStatusLine("Extracting tasks with OpenRouter…");
      try {
        const apiKey = loadApiKey()?.trim() ?? "";
        const result = await extractTasksFromMeetingNotes({
          apiKey: apiKey || undefined,
          input: {
            sourceText,
            clients: sites,
            members: humanMembers.map((m) => ({
              id: m.userId,
              name: m.displayName?.trim() || m.email || `User ${m.userId}`,
              email: m.email,
            })),
            existingOpenTaskTitles,
            todayIso: todayIso(),
            meetingSubject,
            meetingDate,
          },
        });
        const withDefaultAssignee = result.items.map((item) => ({
          ...item,
          assigneeId: item.assigneeId ?? defaultAssigneeId ?? null,
        }));
        setItems(withDefaultAssignee);
        setStatusLine(
          result.meetingTitle
            ? `Ready: ${withDefaultAssignee.length} tasks from ${result.meetingTitle}`
            : `Ready: ${withDefaultAssignee.length} tasks`,
        );
      } catch (err) {
        const message = err instanceof Error ? err.message : "Task extraction failed.";
        setError(message);
        setStatusLine(message);
        setItems([]);
      } finally {
        setExtracting(false);
      }
    },
    [defaultAssigneeId, existingOpenTaskTitles, humanMembers, sites],
  );

  const handleReadAndExtract = useCallback(async () => {
    if (!selectedMessageId) {
      setError("Select a meeting notes email.");
      return;
    }
    setReading(true);
    setError(null);
    setStatusLine("Loading email and linked transcript…");
    try {
      const read = await readGmailMeetingNotes(selectedMessageId);
      setSourceMeta({ subject: read.subject, date: read.date });
      const failedDocs = read.transcripts.filter((row) => !row.ok);
      if (failedDocs.length > 0) {
        setStatusLine(
          `Loaded email. ${failedDocs.length} linked Doc${failedDocs.length === 1 ? "" : "s"} could not export.`,
        );
      }
      await runExtract(read.combinedText, read.subject, read.date);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not read meeting notes.";
      setError(message);
      setStatusLine(message);
    } finally {
      setReading(false);
    }
  }, [runExtract, selectedMessageId]);

  const handlePasteExtract = useCallback(async () => {
    const text = pasteText.trim();
    if (!text) {
      setError("Paste an email thread or transcript first.");
      return;
    }
    setSourceMeta({ subject: "Pasted thread", date: todayIso() });
    await runExtract(text, "Pasted thread", todayIso());
  }, [pasteText, runExtract]);

  const patchItem = useCallback((localId: string, patch: Partial<MeetingImportChecklistItem>) => {
    setItems((prev) => prev.map((item) => (item.localId === localId ? { ...item, ...patch } : item)));
  }, []);

  const handleCreate = useCallback(async () => {
    const selected = items.filter((item) => item.selected && item.title.trim());
    if (selected.length === 0) {
      setError("Check at least one task to create.");
      return;
    }
    const missingClient = selected.find((item) => !item.clientSiteId.trim());
    if (missingClient) {
      setError(`Select a client for "${missingClient.title.trim()}".`);
      return;
    }
    setCreating(true);
    setError(null);
    setCreateProgress({ done: 0, total: selected.length });
    setStatusLine(`Creating 0 / ${selected.length}…`);
    const payloads: TaskFormPayload[] = selected.map((item) => ({
      keyword: keywordFromTitle(item.title) || "meeting-import",
      title: item.title.trim(),
      description: item.description.trim(),
      status: item.status,
      dueDate: item.dueDate.trim() || undefined,
      wordpressSiteId: item.clientSiteId.trim(),
      assigneeIds:
        item.assigneeId != null && item.assigneeId > 0
          ? [item.assigneeId]
          : defaultAssigneeId != null && defaultAssigneeId > 0
            ? [defaultAssigneeId]
            : [],
    }));
    try {
      for (let i = 0; i < payloads.length; i += 1) {
        setCreateProgress({ done: i, total: payloads.length });
        setStatusLine(`Creating ${i} / ${payloads.length}…`);
        const ok = await onCreateTasks([payloads[i]!]);
        if (!ok) {
          throw new Error(`Could not create task ${i + 1} of ${payloads.length}.`);
        }
        setCreateProgress({ done: i + 1, total: payloads.length });
      }
      setStatusLine(`Created ${payloads.length} tasks`);
      onOpenChange(false);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not create tasks.";
      setError(message);
      setStatusLine(message);
    } finally {
      setCreating(false);
    }
  }, [defaultAssigneeId, items, onCreateTasks, onOpenChange]);

  const busy = statusLoading || connecting || scanning || reading || extracting || creating;

  if (!open) return <></>;

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-black font-sans text-base text-white">
      <div className="flex h-11 shrink-0 items-center justify-between gap-3 border-b border-white/10 bg-black px-4">
        <div className="flex min-w-0 items-center gap-2">
          <Import className="h-4 w-4 shrink-0 text-primary" aria-hidden />
          <h2 className="truncate text-base font-semibold text-white">Import meeting notes</h2>
        </div>
        <p className="min-w-0 flex-1 truncate text-center text-base tabular-nums text-muted-foreground">
          {statusLine}
        </p>
        <div className="flex shrink-0 items-center gap-2">
          <Button type="button" variant="tool" disabled={creating} onClick={() => onOpenChange(false)}>
            Close
          </Button>
          <Button
            type="button"
            variant="run"
            disabled={busy || selectedCount === 0}
            onClick={() => void handleCreate()}
          >
            {creating
              ? `Creating ${createProgress.done} / ${createProgress.total}`
              : `Create ${selectedCount} task${selectedCount === 1 ? "" : "s"}`}
          </Button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden px-4 py-4">
        <div className="flex shrink-0 gap-1">
          <Button
            type="button"
            variant={mode === "scan" ? "run" : "tool"}
            disabled={busy}
            onClick={() => setMode("scan")}
          >
            Scan Gmail
          </Button>
          <Button
            type="button"
            variant={mode === "paste" ? "run" : "tool"}
            disabled={busy}
            onClick={() => setMode("paste")}
          >
            Paste thread
          </Button>
        </div>

        {mode === "scan" ? (
          <TaskFormPanel title="Gmail (sean@neodigital.ca)">
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="tool" disabled={busy} onClick={() => void refreshStatus()}>
                Check status
              </Button>
              {status?.connected ? (
                <>
                  <Button type="button" variant="tool" disabled={busy} onClick={() => void handleDisconnect()}>
                    Disconnect
                  </Button>
                  <Button type="button" variant="run" disabled={busy} onClick={() => void handleScan()}>
                    {scanning ? "Scanning…" : "Scan latest notes"}
                  </Button>
                </>
              ) : (
                <Button type="button" variant="run" disabled={busy} onClick={() => void handleConnect()}>
                  {connecting ? "Connecting…" : "Connect Gmail"}
                </Button>
              )}
            </div>
            {!status?.connected && status?.redirectUri ? (
              <p className="truncate text-base text-muted-foreground tabular-nums">{status.redirectUri}</p>
            ) : null}
            {messages.length > 0 ? (
              <div className="flex flex-col gap-2">
                <TaskFormInfieldSelect
                  label="Meeting notes email"
                  value={selectedMessageId}
                  onChange={setSelectedMessageId}
                  disabled={busy}
                  options={messages.map((row) => ({
                    value: row.id,
                    label: `${row.subject || "(no subject)"} · ${row.date || "unknown date"}`,
                  }))}
                />
                <div>
                  <Button
                    type="button"
                    variant="run"
                    disabled={busy || !selectedMessageId}
                    onClick={() => void handleReadAndExtract()}
                  >
                    {reading || extracting ? "Extracting…" : "Extract tasks"}
                  </Button>
                </div>
              </div>
            ) : null}
          </TaskFormPanel>
        ) : (
          <TaskFormPanel title="Paste email or transcript">
            <TextareaField
              placeholder="Paste Gemini notes, email thread, or transcript"
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              rows={8}
              disabled={busy}
              className="min-h-[12rem] bg-zinc-900"
            />
            <div>
              <Button
                type="button"
                variant="run"
                disabled={busy || !pasteText.trim()}
                onClick={() => void handlePasteExtract()}
              >
                {extracting ? "Extracting…" : "Extract tasks"}
              </Button>
            </div>
          </TaskFormPanel>
        )}

        <p className="h-6 shrink-0 text-base text-red-400">{error ?? ""}</p>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {items.length === 0 ? (
            <p className="text-base text-muted-foreground">
              Extracted tasks appear here for review before create.
            </p>
          ) : (
            <div className="flex flex-col gap-3">
              {sourceMeta.subject ? (
                <p className="text-base text-muted-foreground">
                  Source: {sourceMeta.subject}
                  {sourceMeta.date ? ` · ${sourceMeta.date}` : ""}
                </p>
              ) : null}
              {items.map((item) => (
                <div key={item.localId} className="bg-zinc-900 p-3">
                  <div className="mb-2 flex items-center gap-2">
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-emerald-500"
                      checked={item.selected}
                      disabled={busy}
                      onChange={(e) => patchItem(item.localId, { selected: e.target.checked })}
                      aria-label={`Include ${item.title}`}
                    />
                    <span className="text-base font-semibold text-white">Include</span>
                  </div>
                  <TaskFormFieldGrid>
                    <Field
                      placeholder="Title"
                      value={item.title}
                      disabled={busy || !item.selected}
                      onChange={(e) => patchItem(item.localId, { title: e.target.value })}
                    />
                    <Field
                      type="date"
                      placeholder="Due date"
                      value={item.dueDate}
                      disabled={busy || !item.selected}
                      onChange={(e) => patchItem(item.localId, { dueDate: e.target.value })}
                      aria-label="Due date"
                    />
                  </TaskFormFieldGrid>
                  <TextareaField
                    placeholder="Description"
                    value={item.description}
                    rows={2}
                    disabled={busy || !item.selected}
                    onChange={(e) => patchItem(item.localId, { description: e.target.value })}
                    className="mt-2"
                  />
                  <div className="mt-2 grid gap-2 sm:grid-cols-3">
                    <TaskFormInfieldSelect
                      label="Client"
                      value={item.clientSiteId}
                      disabled={busy || !item.selected}
                      onChange={(v) => patchItem(item.localId, { clientSiteId: v })}
                      options={sites.map((site) => ({ value: site.id, label: site.name }))}
                    />
                    <TaskFormInfieldSelect
                      label="Assignee"
                      value={item.assigneeId != null ? String(item.assigneeId) : ""}
                      disabled={busy || !item.selected}
                      onChange={(v) =>
                        patchItem(item.localId, {
                          assigneeId: v ? Number(v) : null,
                        })
                      }
                      options={[
                        { value: "", label: "Unassigned" },
                        ...humanMembers.map((m) => ({
                          value: String(m.userId),
                          label: m.displayName?.trim() || m.email || `User ${m.userId}`,
                        })),
                      ]}
                    />
                    <TaskFormInfieldSelect
                      label="Status"
                      value={item.status}
                      disabled={busy || !item.selected}
                      onChange={(v) => patchItem(item.localId, { status: v as TaskStatus })}
                      options={TASK_STATUSES.map((s) => ({
                        value: s,
                        label: TASK_STATUS_LABELS[s],
                      }))}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
