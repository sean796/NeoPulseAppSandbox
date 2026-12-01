import React from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { BULK_HEADER_FIELD } from "@/components/keyword-research/bulk/bulk-workspace-header-styles";
import { TaskSummarySiteCardEditor } from "@/components/manager/tasks/summary/TaskSummarySiteCardEditor";
import {
  TASK_SUMMARY_SECTION_ORDER,
  type TaskSummaryEmailDraft,
  type TaskSummaryListItem,
  type TaskSummarySectionId,
  type TaskSummarySiteCard,
} from "@/lib/task-summary-email/task-summary-email-types";
import type { TeamMember } from "@/lib/teams-types";
import { Button, Input } from "@/ui";
import { cn } from "@/lib/utils";

const SECTION_LABELS: Record<TaskSummarySectionId, string> = {
  executive: "Executive summary",
  lookingAtNext: "What we're looking at next",
  waitingOnYou: "Waiting on you",
  siteCards: "Site highlights",
  acrossAllAccounts: "Across all accounts",
  changelog: "Neo Digital Changelog",
  footer: "Footer",
};

export type TaskSummaryEmailDockProps = {
  draft: TaskSummaryEmailDraft;
  members: TeamMember[];
  siteOptions: Array<{ id: string; name: string }>;
  onChange: (next: TaskSummaryEmailDraft) => void;
  onSaveDeliveryDefaults: () => void;
};

function ListBlock({
  placeholder,
  items,
  onChange,
}: {
  placeholder: string;
  items: TaskSummaryListItem[];
  onChange: (next: TaskSummaryListItem[]) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      {items.map((item, index) => (
        <div key={item.id} className="flex items-center gap-1.5">
          <input
            type="checkbox"
            checked={item.enabled}
            aria-label={`Include ${placeholder}`}
            className="h-4 w-4 shrink-0 accent-[hsl(var(--primary))]"
            onChange={(e) => {
              const next = [...items];
              next[index] = { ...item, enabled: e.target.checked };
              onChange(next);
            }}
          />
          <Input
            value={item.text}
            onChange={(e) => {
              const next = [...items];
              next[index] = { ...item, text: e.target.value };
              onChange(next);
            }}
            placeholder={placeholder}
            className={cn(BULK_HEADER_FIELD, "min-w-0 flex-1")}
            aria-label={placeholder}
          />
          <Button
            type="button"
            size="icon"
            variant="quiet"
            icon={Trash2}
            aria-label={`Remove ${placeholder}`}
            onClick={() => onChange(items.filter((_, i) => i !== index))}
          />
        </div>
      ))}
      <Button
        type="button"
        variant="quiet"
        onClick={() =>
          onChange([
            ...items,
            {
              id: `item-${Math.random().toString(36).slice(2, 10)}`,
              text: "",
              enabled: true,
            },
          ])
        }
      >
        Add item
      </Button>
    </div>
  );
}

function moveSection(
  order: TaskSummarySectionId[],
  id: TaskSummarySectionId,
  direction: -1 | 1,
): TaskSummarySectionId[] {
  const index = order.indexOf(id);
  if (index < 0) return order;
  const nextIndex = index + direction;
  if (nextIndex < 0 || nextIndex >= order.length) return order;
  const next = [...order];
  const [row] = next.splice(index, 1);
  next.splice(nextIndex, 0, row);
  return next;
}

export function TaskSummaryEmailDock({
  draft,
  members,
  siteOptions,
  onChange,
  onSaveDeliveryDefaults,
}: TaskSummaryEmailDockProps): React.ReactElement {
  const sectionOrder =
    draft.sectionOrder?.length > 0 ? draft.sectionOrder : [...TASK_SUMMARY_SECTION_ORDER];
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
    <div className="flex h-full min-h-0 flex-col gap-4 overflow-y-auto overflow-x-hidden bg-black p-3">
      <section className="flex flex-col gap-2">
        <div className="text-base font-semibold text-white">Delivery</div>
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
      </section>

      <section className="flex flex-col gap-2">
        <div className="text-base font-semibold text-white">Report</div>
        <Input
          value={draft.reportHeading}
          onChange={(e) => patch({ reportHeading: e.target.value })}
          placeholder="Report title"
          className={BULK_HEADER_FIELD}
          aria-label="Report title"
        />
        <Input
          value={draft.dateRangeLabel}
          onChange={(e) => patch({ dateRangeLabel: e.target.value })}
          placeholder="Date range"
          className={BULK_HEADER_FIELD}
          aria-label="Date range"
        />
        <div className="flex gap-2">
          <Input
            type="date"
            value={draft.rangeStartIso}
            onChange={(e) => patch({ rangeStartIso: e.target.value })}
            placeholder="Range start"
            className={cn(BULK_HEADER_FIELD, "min-w-0 flex-1")}
            aria-label="Range start"
          />
          <Input
            type="date"
            value={draft.rangeEndIso}
            onChange={(e) => patch({ rangeEndIso: e.target.value })}
            placeholder="Range end"
            className={cn(BULK_HEADER_FIELD, "min-w-0 flex-1")}
            aria-label="Range end"
          />
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <div className="text-base font-semibold text-white">Sections</div>
        {sectionOrder.map((id, index) => (
          <div key={id} className="flex h-8 items-center gap-1.5 bg-zinc-900 px-2">
            <input
              type="checkbox"
              checked={draft.sectionEnabled[id] !== false}
              aria-label={`Show ${SECTION_LABELS[id]}`}
              className="h-4 w-4 shrink-0 accent-[hsl(var(--primary))]"
              onChange={(e) =>
                patch({
                  sectionEnabled: {
                    ...draft.sectionEnabled,
                    [id]: e.target.checked,
                  },
                })
              }
            />
            <span className="min-w-0 flex-1 truncate text-base text-white">
              {SECTION_LABELS[id]}
            </span>
            <Button
              type="button"
              size="icon"
              variant="quiet"
              icon={ArrowUp}
              disabled={index === 0}
              aria-label={`Move ${SECTION_LABELS[id]} up`}
              onClick={() => patch({ sectionOrder: moveSection(sectionOrder, id, -1) })}
            />
            <Button
              type="button"
              size="icon"
              variant="quiet"
              icon={ArrowDown}
              disabled={index === sectionOrder.length - 1}
              aria-label={`Move ${SECTION_LABELS[id]} down`}
              onClick={() => patch({ sectionOrder: moveSection(sectionOrder, id, 1) })}
            />
          </div>
        ))}
      </section>

      {draft.sectionEnabled.executive !== false ? (
        <section className="flex flex-col gap-2">
          <div className="text-base font-semibold text-white">Executive summary</div>
          <Input
            value={draft.executiveHeadline}
            onChange={(e) => patch({ executiveHeadline: e.target.value })}
            placeholder="Headline"
            className={BULK_HEADER_FIELD}
            aria-label="Executive headline"
          />
          <textarea
            value={draft.executiveSummary}
            onChange={(e) => patch({ executiveSummary: e.target.value })}
            placeholder="Executive summary"
            aria-label="Executive summary"
            rows={4}
            className={cn(
              BULK_HEADER_FIELD,
              "h-auto min-h-[5rem] w-full resize-y px-3 py-2 text-base",
            )}
          />
          <Input
            value={draft.rollupLine}
            onChange={(e) => patch({ rollupLine: e.target.value })}
            placeholder="Rollup line"
            className={BULK_HEADER_FIELD}
            aria-label="Rollup line"
          />
        </section>
      ) : null}

      {draft.sectionEnabled.lookingAtNext !== false ? (
        <section className="flex flex-col gap-2">
          <div className="text-base font-semibold text-white">What we're looking at next</div>
          <ListBlock
            placeholder="Looking at next"
            items={draft.lookingAtNext}
            onChange={(lookingAtNext) => patch({ lookingAtNext })}
          />
        </section>
      ) : null}

      {draft.sectionEnabled.waitingOnYou !== false ? (
        <section className="flex flex-col gap-2">
          <div className="text-base font-semibold text-white">Waiting on you</div>
          <ListBlock
            placeholder="Waiting on you"
            items={draft.waitingOnYou}
            onChange={(waitingOnYou) => patch({ waitingOnYou })}
          />
        </section>
      ) : null}

      {draft.sectionEnabled.siteCards !== false ? (
        <section className="flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1 text-base font-semibold text-white">Site highlights</div>
            <Button
              type="button"
              variant="quiet"
              icon={Plus}
              onClick={() => {
                const first = siteOptions[0];
                const card: TaskSummarySiteCard = {
                  id: `site-${Math.random().toString(36).slice(2, 10)}`,
                  siteId: first?.id ?? "",
                  siteName: first?.name ?? "Site",
                  enabled: true,
                  tone: "unclear",
                  statusLabel: "Update",
                  subtitle: "",
                  metricLines: [],
                  callout: "",
                  inHand: [],
                  doneThisWeek: [],
                };
                patch({ siteCards: [...draft.siteCards, card] });
              }}
            >
              Add site
            </Button>
          </div>
          {draft.siteCards.map((card, index) => (
            <TaskSummarySiteCardEditor
              key={card.id}
              card={card}
              siteOptions={siteOptions}
              onChange={(next) => {
                const siteCards = [...draft.siteCards];
                siteCards[index] = next;
                patch({ siteCards });
              }}
              onDelete={() =>
                patch({ siteCards: draft.siteCards.filter((row) => row.id !== card.id) })
              }
            />
          ))}
        </section>
      ) : null}

      {draft.sectionEnabled.acrossAllAccounts !== false ? (
        <section className="flex flex-col gap-2">
          <div className="text-base font-semibold text-white">Across all accounts</div>
          <ListBlock
            placeholder="Across all accounts"
            items={draft.acrossAllAccounts}
            onChange={(acrossAllAccounts) => patch({ acrossAllAccounts })}
          />
        </section>
      ) : null}

      {draft.sectionEnabled.changelog !== false ? (
        <section className="flex flex-col gap-2">
          <div className="text-base font-semibold text-white">Neo Digital Changelog</div>
          {(draft.changelogEntries ?? []).length === 0 ? (
            <p className="text-base text-muted-foreground">
              No changelog entry loaded yet. Summarize pulls the latest Neo Digital Changelog into
              the email.
            </p>
          ) : (
            (draft.changelogEntries ?? []).map((entry) => (
              <div key={entry.id} className="bg-zinc-900 px-3 py-2">
                <div className="truncate text-base font-semibold text-white">{entry.title}</div>
                <div className="mt-1 tabular-nums text-base text-muted-foreground">{entry.date}</div>
              </div>
            ))
          )}
        </section>
      ) : null}

      {draft.sectionEnabled.footer !== false ? (
        <section className="flex flex-col gap-2">
          <div className="text-base font-semibold text-white">Footer</div>
          <Input
            value={draft.footerText}
            onChange={(e) => patch({ footerText: e.target.value })}
            placeholder="Footer"
            className={BULK_HEADER_FIELD}
            aria-label="Footer"
          />
        </section>
      ) : null}
    </div>
  );
}
