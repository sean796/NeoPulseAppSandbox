import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Import, RefreshCw } from "lucide-react";
import type { TaskFormPayload, WordPressSiteOption } from "@/lib/tasks-types";
import { loadApiKey } from "@/lib/api";
import {
  extractTasksFromMeetingNotes,
  type MeetingImportChecklistItem,
  type MeetingImportSourceKind,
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
  type GmailScanScope,
} from "@/lib/task-meeting-import/meeting-import-api";
import type { TeamMember } from "@/lib/teams-types";
import { isNeoPulseBotMember } from "@/lib/chat-neo-pulse";
import { MeetingImportSplash } from "@/components/manager/tasks/MeetingImportSplash";
import { Button, Checkbox, TextareaField } from "@/ui";
import { cn } from "@/lib/utils";

type ImportMode = "inbox" | "meetings" | "paste";

const ALL_INBOX_ID = "__all_inbox__";

const SIDEBAR_SKELETON_WIDTHS = [
  { title: "w-4/5", sub: "w-1/2" },
  { title: "w-3/4", sub: "w-2/5" },
  { title: "w-11/12", sub: "w-3/5" },
  { title: "w-2/3", sub: "w-1/2" },
  { title: "w-5/6", sub: "w-2/5" },
  { title: "w-3/4", sub: "w-1/2" },
  { title: "w-4/5", sub: "w-3/5" },
  { title: "w-2/3", sub: "w-2/5" },
  { title: "w-5/6", sub: "w-1/2" },
  { title: "w-3/4", sub: "w-2/5" },
] as const;

const MONOCHROME_CHECKBOX_CLASS =
  "mt-0.5 border-white/30 data-[state=checked]:border-white data-[state=checked]:bg-white data-[state=checked]:text-black";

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
  return trimmed.replace(/^Notes:\s*/i, "").trim() || "(Untitled)";
}

function cleanSenderName(from: string): string {
  const trimmed = from.trim();
  const match = trimmed.match(/^"?([^"<]+?)"?\s*</);
  if (match && match[1]?.trim()) return match[1].trim();
  return trimmed.replace(/[<>]/g, "").trim();
}

function buildInboxDigestText(messages: GmailMeetingMessage[]): string {
  return messages
    .map((m, idx) =>
      [
        `--- EMAIL ${idx + 1} ---`,
        `From: ${m.from}`,
        `Subject: ${m.subject}`,
        `Date: ${m.date}`,
        `Body:\n${(m.body || m.snippet || "").trim()}`,
      ].join("\n"),
    )
    .join("\n\n");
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
  const [mode, setMode] = useState<ImportMode>("inbox");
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
  const [hasExtracted, setHasExtracted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusLine, setStatusLine] = useState("Scanning inbox…");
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
    setMode("inbox");
    setMessages([]);
    setActiveMessageId("");
    setPasteText("");
    setSourceMeta({ subject: "", date: "" });
    setItems([]);
    setHasExtracted(false);
    setError(null);
    setStatusLine("Scanning inbox…");
    setConnecting(false);
    setLoadingEmails(false);
    setExtracting(false);
    setCreating(false);
    setCreateProgress({ done: 0, total: 0 });
  }, []);

  const runExtract = useCallback(
    async (
      sourceText: string,
      sourceKind: MeetingImportSourceKind,
      meetingSubject: string,
      meetingDate: string,
      seq: number,
    ) => {
      setStatusLine(
        sourceKind === "inbox" ? "Finding tasks for Sean…" : "Extracting tasks…",
      );
      const apiKey = loadApiKey()?.trim() ?? "";
      const result = await extractTasksFromMeetingNotes({
        apiKey: apiKey || undefined,
        input: {
          sourceText,
          sourceKind,
          ownerEmail: status?.email || "sean@neodigital.ca",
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
        clientSiteId: item.clientSiteId.trim(),
        assigneeId: item.assigneeId ?? defaultAssigneeId ?? null,
      }));
      setItems(normalized);
      setHasExtracted(true);
      setStatusLine(
        normalized.length === 0
          ? "No tasks found for Sean"
          : sourceKind === "inbox"
            ? `${normalized.length} task${normalized.length === 1 ? "" : "s"} from inbox`
            : `${normalized.length} task${normalized.length === 1 ? "" : "s"} ready`,
      );
    },
    [defaultAssigneeId, existingOpenTaskTitles, humanMembers, sites, status?.email],
  );

  const runInboxDigest = useCallback(
    async (rows: GmailMeetingMessage[]) => {
      const seq = requestSeqRef.current + 1;
      requestSeqRef.current = seq;
      setActiveMessageId(ALL_INBOX_ID);
      setExtracting(true);
      setHasExtracted(false);
      setError(null);
      setItems([]);
      setSourceMeta({
        subject: `Inbox action items (${rows.length} recent emails)`,
        date: "",
      });
      try {
        const combined = buildInboxDigestText(rows);
        await runExtract(combined, "inbox", "Recent inbox emails", todayIso(), seq);
      } catch (err) {
        if (requestSeqRef.current !== seq) return;
        const message = err instanceof Error ? err.message : "Could not scan inbox for tasks.";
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

  const handleSelectEmail = useCallback(
    async (row: GmailMeetingMessage, scopeKind: MeetingImportSourceKind) => {
      const seq = requestSeqRef.current + 1;
      requestSeqRef.current = seq;
      setActiveMessageId(row.id);
      setExtracting(true);
      setHasExtracted(false);
      setError(null);
      setItems([]);
      const displaySubject =
        scopeKind === "meeting" ? cleanMeetingTitle(row.subject) : row.subject || "(No subject)";
      setSourceMeta({ subject: displaySubject, date: row.date });
      setStatusLine(
        scopeKind === "meeting" ? "Reading notes and transcript…" : "Reading email…",
      );
      try {
        const read = await readGmailMeetingNotes(row.id);
        if (requestSeqRef.current !== seq) return;
        const label =
          scopeKind === "meeting"
            ? cleanMeetingTitle(read.subject || row.subject)
            : read.subject || row.subject || "(No subject)";
        setSourceMeta({ subject: label, date: read.date || row.date });
        await runExtract(read.combinedText, scopeKind, label, read.date || row.date, seq);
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

  const autoRunRef = useRef({
    runInboxDigest,
    handleSelectEmail,
  });
  autoRunRef.current = { runInboxDigest, handleSelectEmail };

  const loadScope = useCallback(async (scope: GmailScanScope) => {
    const loadSeq = requestSeqRef.current + 1;
    requestSeqRef.current = loadSeq;
    setLoadingEmails(true);
    setExtracting(false);
    setHasExtracted(false);
    setError(null);
    setMessages([]);
    setItems([]);
    setActiveMessageId("");
    setStatusLine(scope === "inbox" ? "Scanning inbox…" : "Loading meeting notes…");
    try {
      const next = await fetchGmailImportStatus();
      if (requestSeqRef.current !== loadSeq) return;
      setStatus(next);
      if (!next.connected) {
        setMessages([]);
        setStatusLine(next.error || "Connect sean@neodigital.ca");
        return;
      }
      const rows = await scanGmailMeetingNotes({
        scope,
        includeBodies: scope === "inbox",
        maxResults: scope === "inbox" ? 10 : 15,
      });
      if (requestSeqRef.current !== loadSeq) return;
      setMessages(rows);
      setLoadingEmails(false);
      if (rows.length === 0) {
        setHasExtracted(true);
        setStatusLine(
          scope === "inbox" ? "No recent inbox emails found" : "No Gemini meeting notes found",
        );
        return;
      }
      if (scope === "inbox") {
        void autoRunRef.current.runInboxDigest(rows);
      } else {
        void autoRunRef.current.handleSelectEmail(rows[0]!, "meeting");
      }
    } catch (err) {
      if (requestSeqRef.current !== loadSeq) return;
      const message = err instanceof Error ? err.message : "Could not load Gmail.";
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
    void loadScope("inbox");
    return () => {
      requestSeqRef.current += 1;
    };
  }, [loadScope, open, reset]);

  const handleModeSwitch = useCallback(
    (nextMode: ImportMode) => {
      if (nextMode === mode || creating) return;
      setMode(nextMode);
      setError(null);
      if (nextMode === "inbox" || nextMode === "meetings") {
        void loadScope(nextMode);
      } else {
        requestSeqRef.current += 1;
        setExtracting(false);
        setLoadingEmails(false);
        setItems([]);
        setHasExtracted(false);
        setStatusLine("Paste notes or email thread");
      }
    },
    [creating, loadScope, mode],
  );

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
      await loadScope(mode === "meetings" ? "meetings" : "inbox");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Gmail connect failed.";
      setError(message);
      setStatusLine(message);
    } finally {
      setConnecting(false);
    }
  }, [loadScope, mode]);

  const handleDisconnect = useCallback(async () => {
    setError(null);
    try {
      await disconnectGmailImport();
      setMessages([]);
      setActiveMessageId("");
      setItems([]);
      await loadScope(mode === "meetings" ? "meetings" : "inbox");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Disconnect failed.";
      setError(message);
    }
  }, [loadScope, mode]);

  const handlePasteExtract = useCallback(async () => {
    const text = pasteText.trim();
    if (!text) {
      setError("Paste an email thread or transcript first.");
      return;
    }
    const seq = requestSeqRef.current + 1;
    requestSeqRef.current = seq;
    setExtracting(true);
    setHasExtracted(false);
    setError(null);
    setItems([]);
    setSourceMeta({ subject: "Pasted notes", date: todayIso() });
    try {
      await runExtract(text, "paste", "Pasted notes", todayIso(), seq);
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
      keyword: keywordFromTitle(item.title) || "email-import",
      title: item.title.trim(),
      description: item.description.trim(),
      status: item.status,
      dueDate: item.dueDate.trim() || undefined,
      wordpressSiteId: item.clientSiteId.trim() || null,
      wordpressSiteIds: item.clientSiteId.trim() ? [item.clientSiteId.trim()] : [],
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
  const isGmailMode = mode === "inbox" || mode === "meetings";

  if (!open) return <></>;

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-black font-sans text-base text-white">
      <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-white/10 bg-black px-3">
        <div className="flex shrink-0 items-center gap-2">
          <Import className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden />
          <h2 className="whitespace-nowrap text-base font-semibold text-white">Import</h2>
          <div className="ml-2 flex items-center gap-0.5 bg-zinc-900 p-0.5">
            {(
              [
                { id: "inbox", label: "Inbox" },
                { id: "meetings", label: "Meetings" },
                { id: "paste", label: "Paste" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                disabled={creating}
                onClick={() => handleModeSwitch(tab.id)}
                className={cn(
                  "h-7 px-2.5 text-base font-medium transition-colors",
                  mode === tab.id
                    ? "bg-zinc-800 text-white"
                    : "text-zinc-400 hover:text-white",
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <p className="min-w-0 flex-1 truncate text-center text-base tabular-nums text-zinc-400">
          {statusLine}
        </p>

        <div className="flex shrink-0 items-center gap-1.5">
          {isGmailMode && status?.connected ? (
            <Button
              type="button"
              variant="tool"
              size="icon"
              icon={RefreshCw}
              aria-label="Refresh Gmail"
              disabled={busy}
              onClick={() => void loadScope(mode)}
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
        <div className="flex min-h-0 flex-col border-b border-white/10 bg-black lg:border-b-0 lg:border-r">
          {isGmailMode ? (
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
                  <p className="break-all text-base tabular-nums text-zinc-400">
                    {status.redirectUri}
                  </p>
                ) : null}
              </div>
            ) : (
              <>
                <div className="min-h-0 flex-1 overflow-y-auto">
                  {loadingEmails && messages.length === 0 ? (
                    <ul aria-label={mode === "inbox" ? "Loading inbox emails" : "Loading meeting notes"}>
                      {SIDEBAR_SKELETON_WIDTHS.map((row, idx) => (
                        <li
                          key={idx}
                          className="border-b border-white/10 border-l-2 border-l-transparent bg-black px-3.5 py-3"
                        >
                          <span
                            className={cn(
                              "dock-count-sheen block h-3.5 rounded-sm bg-zinc-800",
                              row.title,
                            )}
                          />
                          <span
                            className={cn(
                              "dock-count-sheen mt-2 block h-2.5 rounded-sm bg-zinc-800/80",
                              row.sub,
                            )}
                          />
                        </li>
                      ))}
                    </ul>
                  ) : messages.length === 0 ? (
                    <p className="px-4 py-4 text-base text-zinc-400">
                      {mode === "inbox" ? "No recent inbox emails found." : "No Gemini meeting notes found."}
                    </p>
                  ) : (
                    <ul>
                      {mode === "inbox" && messages.length > 0 ? (
                        <li
                          className={cn(
                            "border-b border-white/10 transition-colors",
                            activeMessageId === ALL_INBOX_ID
                              ? "border-l-2 border-l-white bg-zinc-900/90"
                              : "border-l-2 border-l-transparent bg-black hover:bg-zinc-900/50",
                          )}
                        >
                          <button
                            type="button"
                            disabled={creating}
                            onClick={() => void runInboxDigest(messages)}
                            className="w-full px-3.5 py-2.5 text-left"
                          >
                            <div className="truncate text-base font-medium text-white">
                              All inbox
                            </div>
                            <div className="mt-0.5 truncate text-base tabular-nums text-zinc-400">
                              {messages.length} recent emails
                            </div>
                          </button>
                        </li>
                      ) : null}
                      {messages.map((row) => {
                        const active = row.id === activeMessageId;
                        const primary =
                          mode === "meetings"
                            ? cleanMeetingTitle(row.subject)
                            : row.subject || "(No subject)";
                        const secondary =
                          mode === "meetings"
                            ? shortEmailDate(row.date)
                            : `${cleanSenderName(row.from)} · ${shortEmailDate(row.date)}`;
                        return (
                          <li
                            key={row.id}
                            className={cn(
                              "border-b border-white/10 transition-colors",
                              active
                                ? "border-l-2 border-l-white bg-zinc-900/90"
                                : "border-l-2 border-l-transparent bg-black hover:bg-zinc-900/50",
                            )}
                          >
                            <button
                              type="button"
                              disabled={creating}
                              onClick={() =>
                                void handleSelectEmail(
                                  row,
                                  mode === "meetings" ? "meeting" : "inbox",
                                )
                              }
                              className="w-full px-3.5 py-2.5 text-left"
                            >
                              <div
                                className={cn(
                                  "truncate text-base font-medium",
                                  active ? "text-white" : "text-zinc-200",
                                )}
                              >
                                {primary}
                              </div>
                              <div className="mt-0.5 truncate text-base tabular-nums text-zinc-400">
                                {secondary}
                              </div>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
                {status?.connected ? (
                  <div className="flex h-10 shrink-0 items-center justify-between border-t border-white/10 px-3.5">
                    <span className="truncate text-base text-zinc-400">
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
                placeholder="Paste email thread, meeting notes, or transcript"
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
          {error ? <p className="shrink-0 px-5 pt-3 text-base text-red-400">{error}</p> : null}
          {items.length === 0 ? (
            hasExtracted && !extracting && !creating ? (
              <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 px-6 text-center">
                <p className="text-base font-medium text-white">No action items found</p>
                <p className="text-base text-zinc-400">
                  Nothing here requires action from {status?.email || "sean@neodigital.ca"}.
                </p>
              </div>
            ) : (
              <MeetingImportSplash
                statusText={
                  loadingEmails || extracting || creating
                    ? statusLine
                    : mode === "inbox"
                      ? "Scanning your inbox for tasks"
                      : mode === "meetings"
                        ? "Select a meeting to build tasks"
                        : "Paste notes on the left to build tasks"
                }
                ariaLabel={statusLine}
              />
            )
          ) : (
            <>
              <div className="flex h-11 shrink-0 items-center justify-between gap-3 border-b border-white/10 bg-black px-5">
                <p className="min-w-0 truncate text-base text-zinc-400">
                  <span className="font-medium text-zinc-200">{sourceMeta.subject}</span>
                  {sourceMeta.date ? ` · ${shortEmailDate(sourceMeta.date)}` : ""}
                </p>
                <Button type="button" variant="quiet" disabled={creating} onClick={toggleAll}>
                  {allSelected ? "Clear all" : "Select all"}
                </Button>
              </div>
              <ul className="min-h-0 flex-1 overflow-y-auto">
                {items.map((item) => {
                  const clientLabel = item.clientSiteId
                    ? siteNameById.get(item.clientSiteId) ?? ""
                    : "";
                  const assigneeLabel =
                    item.assigneeId != null ? memberNameById.get(item.assigneeId) : undefined;
                  return (
                    <li
                      key={item.localId}
                      onClick={() => {
                        if (!creating) toggleItem(item.localId);
                      }}
                      className={cn(
                        "flex cursor-pointer items-start gap-3.5 border-b border-white/10 px-5 py-4 transition-colors",
                        item.selected
                          ? "bg-zinc-950/80 hover:bg-zinc-900/70"
                          : "bg-black opacity-45 hover:bg-zinc-950/60 hover:opacity-75",
                      )}
                    >
                      <Checkbox
                        checked={item.selected}
                        onCheckedChange={() => {
                          if (!creating) toggleItem(item.localId);
                        }}
                        onClick={(e) => e.stopPropagation()}
                        aria-label={`Select ${item.title}`}
                        className={MONOCHROME_CHECKBOX_CLASS}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-base font-medium leading-snug text-white">
                          {item.title}
                        </div>
                        {item.description ? (
                          <p className="mt-1 text-base leading-relaxed text-zinc-400">
                            {item.description}
                          </p>
                        ) : null}
                        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-base">
                          {clientLabel ? (
                            <span className="bg-zinc-900 px-2 py-0.5 text-zinc-300">
                              {clientLabel}
                            </span>
                          ) : null}
                          {assigneeLabel ? (
                            <span className="bg-zinc-900 px-2 py-0.5 text-zinc-400">
                              {assigneeLabel}
                            </span>
                          ) : null}
                          {item.sourceLabel ? (
                            <span className="bg-zinc-900 px-2 py-0.5 text-zinc-400">
                              {item.sourceLabel}
                            </span>
                          ) : null}
                          {item.dueDate ? (
                            <span className="bg-zinc-900 px-2 py-0.5 tabular-nums text-zinc-400">
                              {item.dueDate}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
