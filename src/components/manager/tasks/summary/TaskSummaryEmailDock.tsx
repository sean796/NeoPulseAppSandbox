import React from "react";
import { BULK_HEADER_FIELD } from "@/components/keyword-research/bulk/bulk-workspace-header-styles";
import type { TaskSummaryEmailDraft } from "@/lib/task-summary-email/task-summary-email-types";
import type { TeamMember } from "@/lib/teams-types";
import { Button, Input } from "@/ui";

export type TaskSummaryEmailDockProps = {
  draft: TaskSummaryEmailDraft;
  members: TeamMember[];
  onChange: (next: TaskSummaryEmailDraft) => void;
  onSaveDeliveryDefaults: () => void;
  onSend: () => void;
  sendDisabled?: boolean;
  sendBusy?: boolean;
  statusLine: string;
};

export function TaskSummaryEmailDock({
  draft,
  members,
  onChange,
  onSaveDeliveryDefaults,
  onSend,
  sendDisabled = false,
  sendBusy = false,
  statusLine,
}: TaskSummaryEmailDockProps): React.ReactElement {
  const humanMembers = members.filter((m) => !m.isBot && m.email.trim());

  const patch = (partial: Partial<TaskSummaryEmailDraft>) =>
    onChange({ ...draft, ...partial });

  const appendEmail = (field: "to" | "cc" | "bcc", email: string) => {
    const current = draft.delivery[field]
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    if (current.includes(email)) return;
    patch({
      delivery: {
        ...draft.delivery,
        [field]: [...current, email].join(", "),
      },
    });
  };

  return (
    <div className="neo-pulse-manager-tab-scroll flex h-full min-h-0 flex-col gap-4 overflow-y-auto overflow-x-hidden bg-black p-3">
      <section className="flex flex-col gap-2">
        <Input
          value={draft.delivery.to}
          onChange={(e) => patch({ delivery: { ...draft.delivery, to: e.target.value } })}
          placeholder="To"
          className={BULK_HEADER_FIELD}
          aria-label="To"
        />
        <Input
          value={draft.delivery.cc}
          onChange={(e) => patch({ delivery: { ...draft.delivery, cc: e.target.value } })}
          placeholder="CC"
          className={BULK_HEADER_FIELD}
          aria-label="CC"
        />
        <Input
          value={draft.delivery.bcc}
          onChange={(e) => patch({ delivery: { ...draft.delivery, bcc: e.target.value } })}
          placeholder="BCC"
          className={BULK_HEADER_FIELD}
          aria-label="BCC"
        />
        <Button
          type="button"
          variant="run"
          disabled={sendDisabled || sendBusy}
          onClick={onSend}
        >
          {sendBusy ? "Sending…" : "Send"}
        </Button>
        <Input
          value={draft.delivery.replyTo}
          onChange={(e) => patch({ delivery: { ...draft.delivery, replyTo: e.target.value } })}
          placeholder="Reply-To"
          className={BULK_HEADER_FIELD}
          aria-label="Reply-To"
        />
        <Input
          value={draft.subject}
          onChange={(e) => patch({ subject: e.target.value })}
          placeholder="Subject"
          className={BULK_HEADER_FIELD}
          aria-label="Subject"
        />
        <Input
          value={draft.hubCtaUrl ?? ""}
          onChange={(e) => patch({ hubCtaUrl: e.target.value })}
          placeholder="Pulse Hub CTA URL (https://pulse.neodigital.ca)"
          className={BULK_HEADER_FIELD}
          aria-label="Pulse Hub CTA URL"
        />
        <div className="flex flex-wrap gap-1.5">
          {humanMembers.map((member) => (
            <Button
              key={member.userId}
              type="button"
              variant="quiet"
              onClick={() => appendEmail("to", member.email.trim())}
            >
              {member.displayName || member.email}
            </Button>
          ))}
        </div>
        <Button type="button" variant="quiet" onClick={onSaveDeliveryDefaults}>
          Save delivery defaults
        </Button>
        <p role="status" className="min-h-6 break-words text-base text-muted-foreground">
          {statusLine}
        </p>
      </section>
    </div>
  );
}
