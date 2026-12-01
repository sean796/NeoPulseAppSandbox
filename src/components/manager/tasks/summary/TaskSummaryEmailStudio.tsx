import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Mail, Sparkles } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useTeam } from "@/contexts/TeamContext";
import { useWordPressSites } from "@/hooks/use-wordpress-sites";
import { TaskSummaryEmailDock } from "@/components/manager/tasks/summary/TaskSummaryEmailDock";
import { loadApiKey } from "@/lib/api";
import { listWorkspaceTasks } from "@/lib/task-manager/runtime-store";
import { generateTaskSummaryEmailDraft } from "@/lib/task-summary-email/task-summary-email-agent";
import { buildTaskSummaryEmailParts } from "@/lib/task-summary-email/task-summary-email-builder";
import {
  buildBaselineTaskSummaryDraft,
  buildTaskSummarySourcePacket,
  defaultSummaryRange,
} from "@/lib/task-summary-email/task-summary-email-sources";
import {
  emptyTaskSummaryDraft,
  loadDeliveryDefaults,
  loadDraftSnapshot,
  saveDeliveryDefaults,
  saveDraftSnapshot,
  type TaskSummaryEmailDraft,
} from "@/lib/task-summary-email/task-summary-email-types";
import { fetchAllTeamTasks } from "@/lib/tasks-api";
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

export function TaskSummaryEmailStudio(): React.ReactElement {
  const { user } = useAuth();
  const { activeTeam, members } = useTeam();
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
  const [busy, setBusy] = useState<"idle" | "generate" | "send" | "load">("idle");
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    if (!teamId || hydrated) return;
    const range = defaultSummaryRange();
    const saved = loadDraftSnapshot(teamId);
    const delivery = loadDeliveryDefaults(teamId);
    if (saved) {
      setDraft({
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
      });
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

  const emailParts = useMemo(() => buildTaskSummaryEmailParts(draft), [draft]);

  const handleSaveDeliveryDefaults = useCallback(() => {
    if (!teamId) return;
    saveDeliveryDefaults(teamId, draft.delivery);
    setStatusLine("Delivery defaults saved");
  }, [draft.delivery, teamId]);

  const loadPacket = useCallback(async () => {
    if (!teamId) throw new Error("Select a team first.");
    const managerTasks = await fetchAllTeamTasks(teamId);
    const workspaceTasks = listWorkspaceTasks();
    return buildTaskSummarySourcePacket({
      managerTasks,
      workspaceTasks,
      rangeStartIso: draft.rangeStartIso,
      rangeEndIso: draft.rangeEndIso,
      siteNameById,
    });
  }, [draft.rangeEndIso, draft.rangeStartIso, siteNameById, teamId]);

  const handleBaseline = useCallback(async () => {
    if (!teamId || busy !== "idle") return;
    setBusy("load");
    setStatusLine("Loading tasks…");
    try {
      const packet = await loadPacket();
      const next = buildBaselineTaskSummaryDraft({
        packet,
        delivery: draft.delivery,
      });
      setDraft((prev) => ({
        ...next,
        subject: prev.subject || next.subject,
        delivery: prev.delivery,
        sectionOrder: prev.sectionOrder,
        sectionEnabled: prev.sectionEnabled,
        footerText: prev.footerText || next.footerText,
      }));
      setStatusLine(
        `${packet.completedInPeriod.length + packet.activeInHand.length} tasks in range`,
      );
    } catch (err) {
      setStatusLine(err instanceof Error ? err.message : "Could not load tasks.");
    } finally {
      setBusy("idle");
    }
  }, [busy, draft.delivery, loadPacket, teamId]);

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
      const packet = await loadPacket();
      const next = await generateTaskSummaryEmailDraft({
        packet,
        apiKey,
        delivery: draft.delivery,
      });
      setDraft((prev) => ({
        ...next,
        delivery: prev.delivery,
        sectionOrder: prev.sectionOrder,
        sectionEnabled: prev.sectionEnabled,
        rangeStartIso: prev.rangeStartIso,
        rangeEndIso: prev.rangeEndIso,
        dateRangeLabel: prev.dateRangeLabel || next.dateRangeLabel,
      }));
      setStatusLine(
        `Generated · ${packet.completedInPeriod.length} done · ${packet.activeInHand.length} in hand`,
      );
    } catch (err) {
      setStatusLine(err instanceof Error ? err.message : "Auto-generate failed.");
    } finally {
      setBusy("idle");
    }
  }, [busy, draft.delivery, loadPacket, teamId]);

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
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-black font-sans text-base">
      <div className="flex h-11 shrink-0 items-center gap-2 border-0 bg-black px-3">
        <Mail className="h-4 w-4 shrink-0 text-[hsl(var(--primary))]" aria-hidden />
        <span className="shrink-0 text-base font-semibold text-white">Summary Email</span>
        <div className="min-w-0 flex-1 px-3">
          <div className="mx-auto w-full max-w-[28rem] truncate text-center text-base tabular-nums text-muted-foreground">
            {statusLine}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <div className="min-w-[6.5rem]">
            <Button
              type="button"
              variant="quiet"
              disabled={busy !== "idle" || !teamId}
              onClick={() => void handleBaseline()}
            >
              Load tasks
            </Button>
          </div>
          <div className="min-w-[8.5rem]">
            <Button
              type="button"
              variant="quiet"
              icon={Sparkles}
              disabled={busy !== "idle" || !teamId}
              onClick={() => void handleGenerate()}
            >
              {busy === "generate" ? "Generating…" : "Auto-generate"}
            </Button>
          </div>
          <div className="min-w-[6.5rem]">
            <Button
              type="button"
              variant="quiet"
              disabled={busy !== "idle"}
              onClick={() => void handleCopyHtml()}
            >
              Copy HTML
            </Button>
          </div>
          <div className="min-w-[5.5rem]">
            <Button
              type="button"
              variant="run"
              disabled={busy !== "idle" || !teamId}
              onClick={() => void handleSend()}
            >
              {busy === "send" ? "Sending…" : "Send"}
            </Button>
          </div>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <aside className="flex w-[24rem] shrink-0 flex-col overflow-hidden border-0 bg-black">
          <TaskSummaryEmailDock
            draft={draft}
            members={members}
            siteOptions={siteOptions}
            onChange={setDraft}
            onSaveDeliveryDefaults={handleSaveDeliveryDefaults}
          />
        </aside>
        <main className="min-h-0 min-w-0 flex-1 overflow-hidden bg-zinc-950 p-3">
          <iframe
            title="Summary email preview"
            className={cn("h-full w-full border-0 bg-[#0a0a0a]")}
            srcDoc={emailParts.html}
          />
        </main>
      </div>
    </div>
  );
}
