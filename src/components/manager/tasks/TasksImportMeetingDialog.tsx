import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Import, RefreshCw } from "lucide-react";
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
import { NEO_PULSE_DEV_SITE_ID } from "@/lib/tasks-client-options";
import type { TeamMember } from "@/lib/teams-types";
import { isNeoPulseBotMember } from "@/lib/chat-neo-pulse";
import { MeetingImportSplash } from "@/components/manager/tasks/MeetingImportSplash";
import { Button, TextareaField } from "@/ui";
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

function cleanMeetingTitle(subject: string): string {
  const trimmed = subject.trim();
  const match = trimmed.match(/^Notes:\s*[“"](.+?)[”"]/i);
  if (match && match[1]?.trim()) return match[1].trim();
  return trimmed.replace(/^Notes:\s*/i, "").trim() || "(Untitled meeting)";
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

  const siteNameById = useMemo(
    () => new Map(sites.map((s) => [s.id, s.name] as const)),
    [sites],
  );

  const memberNameById = useMemo(
    () =>
      new Map(
        humanMembers.map((m) => [
          m.userId,
          m.displayName?.trim() || m.email || `User ${m.userId}`,
        ]),
      ),
    [humanMembers],
  );

  const selectedCount = useMemo(() => items.filter((item) => item.selected).length, [items]);
  const allSelected = items.length > 0 && selectedCount === items.length;

  const reset = useCallback(() => {
    requestSeqRef.current += 1;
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

  const selectEmailRef = useRef<(row: GmailMeetingMessage) => Promise<void>>(async () => {});

  const loadGmailAndNotes = useCallback(async () => {
    const loadSeq = requestSeqRef.current + 1;
    requestSeqRef.current = loadSeq;
    setLoadingEmails(true);
    setError(null);
    setStatusLine("Loading meeting notes…");
    try {
      const next = await fetchGmailImportStatus();
      if (requestSeqRef.current !== loadSeq) return;
      setStatus(next);
      if (!next.connected) {
        setMessages([]);
        setStatusLine(next.error || "Connect sean@neodigital.ca");
        return;
      }
      const rows = await scanGmailMeetingNotes({ maxResults: 15 });
      if (requestSeqRef.current !== loadSeq) return;
      setMessages(rows);
      if (rows.length > 0) {
        setLoadingEmails(false);
        void selectEmailRef.current(rows[0]!);
      } else {
        setStatusLine("No Gemini meeting notes found");
      }
    } catch (err) {
      if (requestSeqRef.current !== loadSeq) return;
      const message = err instanceof Error ? err.message : "Could not load Gmail meeting notes.";
      setError(message);
      setStatusLine(message);
    } finally {
      if (requestSeqRef.current === loadSeq) {
        setLoadingEmails(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    reset();
    void loadGmailAndNotes();
    return () => {
      requestSeqRef.current += 1;
    };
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
      const normalized = result.items.map((item) => ({
        ...item,
        clientSiteId: item.clientSiteId.trim() || NEO_PULSE_DEV_SITE_ID,
        assigneeId: item.assigneeId ?? defaultAssigneeId ?? null,
      }));
      setItems(normalized);
      setStatusLine(
        result.meetingTitle
          ? `${normalized.length} tasks from ${result.meetingTitle}`
          : `${normalized.length} tasks ready`,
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
      setSourceMeta({ subject: cleanMeetingTitle(row.subject), date: row.date });
      setStatusLine("Reading notes and transcript…");
      try {
        const read = await readGmailMeetingNotes(row.id);
        if (requestSeqRef.current !== seq) return;
        const label = cleanMeetingTitle(read.subject || row.subject);
        setSourceMeta({ subject: label, date: read.date || row.date });
        await runExtract(read.combinedText, label, read.date || row.date, seq);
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
  selectEmailRef.current = handleSelectEmail;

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

  const toggleItem = useCallback((localId: string) => {
    setItems((prev) =>
      prev.map((item) => (item.localId === localId ? { ...item, selected: !item.selected } : item)),
    );
  }, []);

  const toggleAll = useCallback(() => {
    setItems((prev) => {
      const next = prev.some((item) => !item.selected);
      return prev.map((item) => ({ ...item, selected: next }));
    });
  }, []);

  const handleCreate = useCallback(async () => {
    const selected = items.filter((item) => item.selected && item.title.trim());
    if (selected.length === 0) {
      setError("Select at least one task.");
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
      wordpressSiteId: item.clientSiteId.trim() || NEO_PULSE_DEV_SITE_ID,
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

      <div className="relative grid min-h-0 flex-1 grid-cols-1 overflow-hidden lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
        {mode === "gmail" && loadingEmails && messages.length === 0 ? (
          <div className="absolute inset-0 z-10 flex min-h-0 flex-col bg-black">
            <MeetingImportSplash
              statusText={statusLine}
              ariaLabel="Loading Gemini meeting notes"
            />
          </div>
        ) : null}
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
                    <p className="px-2 py-3 text-base text-muted-foreground">Loading meetings…</p>
                  ) : messages.length === 0 ? (
                    <p className="px-2 py-3 text-base text-muted-foreground">
                      No Gemini meeting notes found.
                    </p>
                  ) : (
                    <div className="flex flex-col gap-1">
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
                              {cleanMeetingTitle(row.subject)}
                            </div>
                            <div className="mt-0.5 truncate text-base tabular-nums text-muted-foreground">
                              {shortEmailDate(row.date)}
                            </div>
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

        <div className="relative flex min-h-0 flex-col overflow-hidden bg-black">
          {items.length > 0 && (extracting || creating) ? (
            <div className="absolute inset-0 z-10 flex min-h-0 flex-col bg-black">
              <MeetingImportSplash statusText={statusLine} ariaLabel={statusLine} />
            </div>
          ) : null}
          {error ? <p className="shrink-0 px-4 pt-3 text-base text-red-400">{error}</p> : null}
          {items.length === 0 ? (
            <MeetingImportSplash
              statusText={
                extracting || creating
                  ? statusLine
                  : mode === "gmail"
                    ? "Click a meeting on the left to build tasks"
                    : "Paste meeting notes to build tasks"
              }
              ariaLabel={
                extracting || creating
                  ? statusLine
                  : mode === "gmail"
                    ? "Click a meeting on the left"
                    : "Paste meeting notes"
              }
            />
          ) : (
            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2 pb-1">
                  <p className="min-w-0 truncate text-base text-muted-foreground">
                    {sourceMeta.subject}
                    {sourceMeta.date ? ` · ${shortEmailDate(sourceMeta.date)}` : ""}
                  </p>
                  <Button type="button" variant="quiet" disabled={creating} onClick={toggleAll}>
                    {allSelected ? "Clear all" : "Select all"}
                  </Button>
                </div>
                {items.map((item) => {
                  const clientLabel = siteNameById.get(item.clientSiteId) || "Neo Pulse";
                  const assigneeLabel =
                    item.assigneeId != null ? memberNameById.get(item.assigneeId) : undefined;
                  const meta = [clientLabel, assigneeLabel, item.dueDate || undefined]
                    .filter(Boolean)
                    .join(" · ");
                  return (
                    <button
                      key={item.localId}
                      type="button"
                      disabled={creating}
                      onClick={() => toggleItem(item.localId)}
                      aria-pressed={item.selected}
                      className={cn(
                        "flex w-full items-start gap-3 bg-zinc-900 px-3 py-2.5 text-left transition-colors hover:bg-zinc-800",
                        item.selected ? "ring-1 ring-primary" : "opacity-60",
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={item.selected}
                        readOnly
                        tabIndex={-1}
                        className="mt-1 h-4 w-4 shrink-0 accent-emerald-500"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-base font-semibold text-white">{item.title}</div>
                        {item.description ? (
                          <div className="mt-0.5 text-base text-zinc-300">{item.description}</div>
                        ) : null}
                        <div className="mt-1 text-base text-muted-foreground">{meta}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
