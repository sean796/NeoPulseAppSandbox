import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Import, RefreshCw } from "lucide-react";
import {
  TaskFormFieldGrid,
  TaskFormInfieldSelect,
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
import { cn } from "@/lib/utils";

type ImportMode = "gmail" | "paste";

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

function shortEmailDate(raw: string): string {
  const parsed = Date.parse(raw);
  if (Number.isNaN(parsed)) return raw.trim();
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(parsed));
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
  const [mode, setMode] = useState<ImportMode>("gmail");
  const [status, setStatus] = useState<GmailImportStatus | null>(null);
  const [loadingEmails, setLoadingEmails] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createProgress, setCreateProgress] = useState({ done: 0, total: 0 });
  const [messages, setMessages] = useState<GmailMeetingMessage[]>([]);
  const [activeMessageId, setActiveMessageId] = useState("");
  const [pasteText, setPasteText] = useState("");
  const [sourceMeta, setSourceMeta] = useState<{ subject: string; date: string }>({
    subject: "",
    date: "",
  });
  const [items, setItems] = useState<MeetingImportChecklistItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [statusLine, setStatusLine] = useState("Loading Gmail…");
  const requestSeqRef = useRef(0);

  const humanMembers = useMemo(
    () => members.filter((m) => !isNeoPulseBotMember(m)),
    [members],
  );

  const selectedCount = useMemo(() => items.filter((item) => item.selected).length, [items]);

  const reset = useCallback(() => {
    setMode("gmail");
    setMessages([]);
    setActiveMessageId("");
    setPasteText("");
    setSourceMeta({ subject: "", date: "" });
    setItems([]);
    setError(null);
    setStatusLine("Loading Gmail…");
    setConnecting(false);
    setLoadingEmails(false);
    setExtracting(false);
    setCreating(false);
    setCreateProgress({ done: 0, total: 0 });
  }, []);

  const loadGmailAndNotes = useCallback(async () => {
    setLoadingEmails(true);
    setError(null);
    setStatusLine("Loading meeting notes…");
    try {
      const next = await fetchGmailImportStatus();
      setStatus(next);
      if (!next.connected) {
        setMessages([]);
        setStatusLine(next.error || "Connect sean@neodigital.ca");
        return;
      }
      const rows = await scanGmailMeetingNotes({ maxResults: 15 });
      setMessages(rows);
      setStatusLine(
        rows.length > 0
          ? `${rows.length} meeting note${rows.length === 1 ? "" : "s"}`
          : "No recent Gemini meeting notes found",
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not load Gmail meeting notes.";
      setError(message);
      setStatusLine(message);
    } finally {
      setLoadingEmails(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    reset();
    void loadGmailAndNotes();
  }, [loadGmailAndNotes, open, reset]);

  const handleConnect = useCallback(async () => {
    setConnecting(true);
    setError(null);
    setStatusLine("Connecting Gmail…");
    try {
      const { popupBlocked } = await openGmailImportAuthorize();
      if (popupBlocked) {
        throw new Error("Popup blocked. Allow popups for Neo Pulse and try again.");
      }
      const result = await waitForGmailImportOauthMessage();
      if (!result.ok) {
        throw new Error(result.message);
      }
      await loadGmailAndNotes();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Gmail connect failed.";
      setError(message);
      setStatusLine(message);
    } finally {
      setConnecting(false);
    }
  }, [loadGmailAndNotes]);

  const handleDisconnect = useCallback(async () => {
    setError(null);
    try {
      await disconnectGmailImport();
      setMessages([]);
      setActiveMessageId("");
      setItems([]);
      await loadGmailAndNotes();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Disconnect failed.";
      setError(message);
    }
  }, [loadGmailAndNotes]);

  const runExtract = useCallback(
    async (sourceText: string, meetingSubject: string, meetingDate: string, seq: number) => {
      setStatusLine("Extracting tasks…");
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
      if (requestSeqRef.current !== seq) return;
      const withDefaultAssignee = result.items.map((item) => ({
        ...item,
        assigneeId: item.assigneeId ?? defaultAssigneeId ?? null,
      }));
      setItems(withDefaultAssignee);
      setStatusLine(
        result.meetingTitle
          ? `${withDefaultAssignee.length} tasks from ${result.meetingTitle}`
          : `${withDefaultAssignee.length} tasks ready`,
      );
    },
    [defaultAssigneeId, existingOpenTaskTitles, humanMembers, sites],
  );

  const handleSelectEmail = useCallback(
    async (row: GmailMeetingMessage) => {
      const seq = requestSeqRef.current + 1;
      requestSeqRef.current = seq;
      setActiveMessageId(row.id);
      setExtracting(true);
      setError(null);
      setItems([]);
      setSourceMeta({ subject: row.subject, date: row.date });
      setStatusLine("Reading notes and transcript…");
      try {
        const read = await readGmailMeetingNotes(row.id);
        if (requestSeqRef.current !== seq) return;
        setSourceMeta({ subject: read.subject || row.subject, date: read.date || row.date });
        await runExtract(read.combinedText, read.subject || row.subject, read.date || row.date, seq);
      } catch (err) {
        if (requestSeqRef.current !== seq) return;
        const message = err instanceof Error ? err.message : "Could not extract tasks.";
        setError(message);
        setStatusLine(message);
        setItems([]);
      } finally {
        if (requestSeqRef.current === seq) {
          setExtracting(false);
        }
      }
    },
    [runExtract],
  );

  const handlePasteExtract = useCallback(async () => {
    const text = pasteText.trim();
    if (!text) {
      setError("Paste an email thread or transcript first.");
      return;
    }
    const seq = requestSeqRef.current + 1;
    requestSeqRef.current = seq;
    setExtracting(true);
    setError(null);
    setItems([]);
    setSourceMeta({ subject: "Pasted thread", date: todayIso() });
    try {
      await runExtract(text, "Pasted thread", todayIso(), seq);
    } catch (err) {
      if (requestSeqRef.current !== seq) return;
      const message = err instanceof Error ? err.message : "Task extraction failed.";
      setError(message);
      setStatusLine(message);
      setItems([]);
    } finally {
      if (requestSeqRef.current === seq) {
        setExtracting(false);
      }
    }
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

  const busy = loadingEmails || connecting || extracting || creating;

  if (!open) return <></>;

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-black font-sans text-base text-white">
      <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-white/10 bg-black px-3">
        <div className="flex shrink-0 items-center gap-2">
          <Import className="h-4 w-4 shrink-0 text-primary" aria-hidden />
          <h2 className="whitespace-nowrap text-base font-semibold text-white">Import</h2>
          <div className="ml-2 flex items-center gap-1">
            <Button
              type="button"
              variant={mode === "gmail" ? "tool" : "quiet"}
              disabled={creating}
              className={mode === "gmail" ? "text-primary" : undefined}
              onClick={() => setMode("gmail")}
            >
              Gmail
            </Button>
            <Button
              type="button"
              variant={mode === "paste" ? "tool" : "quiet"}
              disabled={creating}
              className={mode === "paste" ? "text-primary" : undefined}
              onClick={() => setMode("paste")}
            >
              Paste
            </Button>
          </div>
        </div>

        <p className="min-w-0 flex-1 truncate text-center text-base tabular-nums text-muted-foreground">
          {statusLine}
        </p>

        <div className="flex shrink-0 items-center gap-1.5">
          {mode === "gmail" && status?.connected ? (
            <Button
              type="button"
              variant="tool"
              size="icon"
              icon={RefreshCw}
              aria-label="Refresh emails"
              disabled={busy}
              onClick={() => void loadGmailAndNotes()}
            />
          ) : null}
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
              ? `Creating ${createProgress.done}/${createProgress.total}`
              : `Create ${selectedCount}`}
          </Button>
        </div>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
        <div className="flex min-h-0 flex-col border-b border-white/10 bg-black lg:border-b-0 lg:border-r">
          {mode === "gmail" ? (
            !status?.connected && !loadingEmails ? (
              <div className="flex flex-col gap-3 p-4">
                <Button
                  type="button"
                  variant="run"
                  disabled={connecting}
                  onClick={() => void handleConnect()}
                >
                  {connecting ? "Connecting…" : "Connect sean@neodigital.ca"}
                </Button>
                {status?.redirectUri ? (
                  <p className="break-all text-base text-muted-foreground tabular-nums">
                    {status.redirectUri}
                  </p>
                ) : null}
              </div>
            ) : (
              <>
                <div className="min-h-0 flex-1 overflow-y-auto p-2">
                  {loadingEmails && messages.length === 0 ? (
                    <p className="px-2 py-3 text-base text-muted-foreground">Loading meeting notes…</p>
                  ) : messages.length === 0 ? (
                    <p className="px-2 py-3 text-base text-muted-foreground">
                      No recent Gemini meeting notes found.
                    </p>
                  ) : (
                    <div className="flex flex-col gap-1.5">
                      {messages.map((row) => {
                        const active = row.id === activeMessageId;
                        return (
                          <button
                            key={row.id}
                            type="button"
                            disabled={creating}
                            onClick={() => void handleSelectEmail(row)}
                            className={cn(
                              "w-full bg-zinc-900 px-3 py-2.5 text-left transition-colors",
                              active ? "ring-1 ring-primary" : "hover:bg-zinc-800",
                            )}
                          >
                            <div className="truncate text-base font-semibold text-white">
                              {row.subject || "(No subject)"}
                            </div>
                            <div className="mt-0.5 truncate text-base tabular-nums text-muted-foreground">
                              {shortEmailDate(row.date)}
                            </div>
                            {row.snippet ? (
                              <div className="mt-1 line-clamp-2 text-base text-zinc-400">
                                {row.snippet}
                              </div>
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
                {status?.connected ? (
                  <div className="flex h-10 shrink-0 items-center justify-between border-t border-white/10 px-3">
                    <span className="truncate text-base text-muted-foreground">
                      {status.email || "sean@neodigital.ca"}
                    </span>
                    <Button
                      type="button"
                      variant="quiet"
                      disabled={busy}
                      onClick={() => void handleDisconnect()}
                    >
                      Disconnect
                    </Button>
                  </div>
                ) : null}
              </>
            )
          ) : (
            <div className="flex min-h-0 flex-1 flex-col gap-3 p-4">
              <TextareaField
                placeholder="Paste Gemini notes, email thread, or transcript"
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                rows={12}
                disabled={busy}
                className="min-h-0 flex-1 bg-zinc-900"
              />
              <Button
                type="button"
                variant="run"
                disabled={busy || !pasteText.trim()}
                onClick={() => void handlePasteExtract()}
              >
                {extracting ? "Extracting…" : "Extract tasks"}
              </Button>
            </div>
          )}
        </div>

        <div className="flex min-h-0 flex-col overflow-hidden bg-black">
          {error ? <p className="shrink-0 px-4 pt-3 text-base text-red-400">{error}</p> : null}
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            {extracting ? (
              <p className="text-base text-muted-foreground">Reading notes and extracting tasks…</p>
            ) : items.length === 0 ? (
              <p className="text-base text-muted-foreground">
                {mode === "gmail"
                  ? "Click a meeting note on the left to extract tasks."
                  : "Paste notes on the left and click Extract tasks."}
              </p>
            ) : (
              <div className="flex flex-col gap-3">
                {sourceMeta.subject ? (
                  <p className="truncate text-base text-muted-foreground">
                    {sourceMeta.subject}
                    {sourceMeta.date ? ` · ${shortEmailDate(sourceMeta.date)}` : ""}
                  </p>
                ) : null}
                {items.map((item) => (
                  <div key={item.localId} className="bg-zinc-900 p-3">
                    <div className="mb-2 flex items-center gap-2">
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-emerald-500"
                        checked={item.selected}
                        disabled={creating}
                        onChange={(e) => patchItem(item.localId, { selected: e.target.checked })}
                        aria-label={`Include ${item.title}`}
                      />
                      <span className="text-base font-semibold text-white">Include</span>
                    </div>
                    <TaskFormFieldGrid>
                      <Field
                        placeholder="Title"
                        value={item.title}
                        disabled={creating || !item.selected}
                        onChange={(e) => patchItem(item.localId, { title: e.target.value })}
                      />
                      <Field
                        type="date"
                        placeholder="Due date"
                        value={item.dueDate}
                        disabled={creating || !item.selected}
                        onChange={(e) => patchItem(item.localId, { dueDate: e.target.value })}
                        aria-label="Due date"
                      />
                    </TaskFormFieldGrid>
                    <TextareaField
                      placeholder="Description"
                      value={item.description}
                      rows={2}
                      disabled={creating || !item.selected}
                      onChange={(e) => patchItem(item.localId, { description: e.target.value })}
                      className="mt-2"
                    />
                    <div className="mt-2 grid gap-2 sm:grid-cols-3">
                      <TaskFormInfieldSelect
                        label="Client"
                        value={item.clientSiteId}
                        disabled={creating || !item.selected}
                        onChange={(v) => patchItem(item.localId, { clientSiteId: v })}
                        options={sites.map((site) => ({ value: site.id, label: site.name }))}
                      />
                      <TaskFormInfieldSelect
                        label="Assignee"
                        value={item.assigneeId != null ? String(item.assigneeId) : ""}
                        disabled={creating || !item.selected}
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
                        disabled={creating || !item.selected}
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
    </div>
  );
}
