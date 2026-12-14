import React, { useState } from "react";
import { buildTaskSummaryEmailHtml } from "@/lib/task-summary-email/task-summary-email-builder";
import {
  TASK_SUMMARY_SECTION_ORDER,
  makeListItem,
  normalizeTaskSummaryDraft,
  type TaskSummaryChangelogEntry,
  type TaskSummaryEmailDraft,
  type TaskSummaryClientCard as ClientCard,
  type TaskSummaryListItem,
  type TaskSummarySectionId,
} from "@/lib/task-summary-email/task-summary-email-types";
import { CardHeaderActions, EditableRow } from "./TaskSummaryEditableRow";
import { sortClientCardsByTone } from "@/lib/task-summary-email/task-summary-email-card-html";
import { TaskSummaryClientCard, TaskSummaryPortfolioBar } from "./TaskSummaryClientCard";
import { ClientMeetingNotesDrawer } from "@/components/white-label-report/ClientMeetingNotesDrawer";

type Props = {
  draft: TaskSummaryEmailDraft;
  onChange: (next: TaskSummaryEmailDraft) => void;
};

type ListSectionKey =
  | "weeklyHighlights"
  | "monthlyHighlights"
  | "anomalies"
  | "lookingAtNext"
  | "waitingOnYou"
  | "seoUpdates";

/** Bullet cards; each is omitted from the canvas (and email) when it has no rows. */
const LIST_SECTIONS: Record<
  ListSectionKey,
  { heading: string; color: string; numbered?: boolean; boldLeadIn?: boolean }
> = {
  weeklyHighlights: { heading: "Weekly highlights", color: "#84bd00", boldLeadIn: true },
  monthlyHighlights: { heading: "Monthly highlights", color: "#a78bfa", boldLeadIn: true },
  anomalies: { heading: "Anomalies to watch", color: "#ef4444", boldLeadIn: true },
  lookingAtNext: { heading: "What we're looking at next", color: "#22d3ee", numbered: true },
  waitingOnYou: { heading: "Waiting on you", color: "#f59e0b" },
  seoUpdates: { heading: "Google News", color: "#22d3ee", boldLeadIn: true },
};

function isListSection(id: TaskSummarySectionId): id is ListSectionKey {
  return id in LIST_SECTIONS;
}

function commitDraft(
  draft: TaskSummaryEmailDraft,
  patch: Partial<TaskSummaryEmailDraft>,
): TaskSummaryEmailDraft {
  const next = normalizeTaskSummaryDraft({ ...draft, ...patch, htmlOverride: "" });
  return { ...next, htmlOverride: buildTaskSummaryEmailHtml(next) };
}

function InlineEditableList({
  heading,
  headingColor,
  numbered,
  boldLeadIn = false,
  cardEditing,
  onToggleCardEdit,
  items,
  onChange,
}: {
  heading: string;
  headingColor: string;
  numbered?: boolean;
  boldLeadIn?: boolean;
  cardEditing: boolean;
  onToggleCardEdit: () => void;
  items: TaskSummaryListItem[];
  onChange: (items: TaskSummaryListItem[]) => void;
}) {
  const rows = items.filter((item) => item.enabled);
  const updateText = (id: string, nextText: string) => {
    if (!nextText) {
      onChange(items.filter((row) => row.id !== id));
      return;
    }
    onChange(items.map((row) => (row.id === id ? { ...row, text: nextText } : row)));
  };

  return (
    <div>
      <div className="mb-1 flex h-7 items-center justify-between gap-2">
        <h3
          className="text-base font-bold uppercase tracking-wider"
          style={{ color: headingColor }}
        >
          {heading}
        </h3>
        <CardHeaderActions
          editing={cardEditing}
          onToggleEdit={onToggleCardEdit}
          onAdd={() => onChange([...items, makeListItem("New item")])}
          addLabel={`Add ${heading} item`}
        />
      </div>
      {rows.map((item, index) => (
        <EditableRow
          key={item.id}
          marker={numbered ? `${index + 1}.` : "•"}
          text={item.text}
          url={item.url}
          bordered={index < rows.length - 1}
          boldLeadIn={boldLeadIn}
          cardEditing={cardEditing}
          onCommit={(text) => updateText(item.id, text)}
          onDelete={() => onChange(items.filter((row) => row.id !== item.id))}
        />
      ))}
    </div>
  );
}

function ChangelogCard({
  entry,
  cardEditing,
  onToggleEdit,
  onChange,
}: {
  entry: TaskSummaryChangelogEntry;
  cardEditing: boolean;
  onToggleEdit: () => void;
  onChange: (next: TaskSummaryChangelogEntry) => void;
}) {
  const visibleHighlights = entry.highlights
    .map((item, idx) => ({ item: item.trim(), idx }))
    .filter((row) => row.item.length > 0);
  if (visibleHighlights.length === 0) return null;

  return (
    <section
      className="rounded-md bg-app-panel px-5 py-4"
      style={{ borderLeft: "4px solid #84bd00" }}
    >
      <div className="mb-1 flex h-7 items-center justify-between gap-2">
        <h3 className="text-base font-bold uppercase tracking-wider text-primary">
          Neo Digital Changelog
        </h3>
        <CardHeaderActions
          editing={cardEditing}
          onToggleEdit={onToggleEdit}
          onAdd={() =>
            onChange({ ...entry, highlights: [...entry.highlights, "New highlight"] })
          }
          addLabel="Add changelog highlight"
        />
      </div>
      {visibleHighlights.map(({ item, idx }, pos) => (
        <EditableRow
          key={`hl-${idx}`}
          marker="•"
          text={item}
          bordered={pos < visibleHighlights.length - 1}
          cardEditing={cardEditing}
          onCommit={(next) => {
            const copy = [...entry.highlights];
            if (!next) copy.splice(idx, 1);
            else copy[idx] = next;
            onChange({ ...entry, highlights: copy, summary: "", sections: [] });
          }}
          onDelete={() => {
            const copy = [...entry.highlights];
            copy.splice(idx, 1);
            onChange({ ...entry, highlights: copy, summary: "", sections: [] });
          }}
        />
      ))}
    </section>
  );
}

export function TaskSummaryReportCanvas({ draft, onChange }: Props): React.ReactElement {
  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const [meetingBriefCard, setMeetingBriefCard] = useState<ClientCard | null>(null);
  const toggleCard = (id: string) =>
    setEditingCardId((prev) => (prev === id ? null : id));

  const patch = (partial: Partial<TaskSummaryEmailDraft>) => onChange(commitDraft(draft, partial));
  const order: TaskSummarySectionId[] =
    draft.sectionOrder?.length > 0 ? draft.sectionOrder : TASK_SUMMARY_SECTION_ORDER;
  const sections = order.filter((id) => draft.sectionEnabled?.[id] !== false);
  const clientCards = sortClientCardsByTone((draft.clientCards ?? []).filter((card) => card.enabled));

  return (
    <div className="neo-pulse-manager-tab-scroll min-h-0 flex-1 overflow-y-auto overflow-x-hidden bg-[#0a0a0a] px-6 py-5">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-4">
        <h2 className="text-xl font-bold text-white">
          {draft.reportHeading || "Neo Digital Weekly"}
        </h2>

        {sections.map((section) => {
          if (isListSection(section)) {
            const items = draft[section] ?? [];
            if (!items.some((item) => item.enabled && item.text.trim())) return null;
            const meta = LIST_SECTIONS[section];
            return (
              <section
                key={section}
                className="rounded-md bg-app-panel px-5 py-4"
                style={{ borderLeft: `4px solid ${meta.color}` }}
              >
                <InlineEditableList
                  heading={meta.heading}
                  headingColor={meta.color}
                  numbered={meta.numbered}
                  boldLeadIn={meta.boldLeadIn}
                  cardEditing={editingCardId === section}
                  onToggleCardEdit={() => toggleCard(section)}
                  items={items}
                  onChange={(next) => patch({ [section]: next })}
                />
              </section>
            );
          }

          if (section === "clientCards") {
            if (clientCards.length === 0) return null;
            return (
              <React.Fragment key="clientCards">
                <h3 className="pt-1 text-base font-bold uppercase tracking-wider text-zinc-400">
                  Client highlights
                </h3>
                <TaskSummaryPortfolioBar cards={clientCards} />
                {clientCards.map((card) => (
                  <TaskSummaryClientCard
                    key={card.id}
                    card={card}
                    cardEditing={editingCardId === card.id}
                    onToggleEdit={() => toggleCard(card.id)}
                    onOpenMeetingBrief={() => setMeetingBriefCard(card)}
                    onChange={(updated) =>
                      patch({
                        clientCards: draft.clientCards.map((row) =>
                          row.id === updated.id ? updated : row,
                        ),
                      })
                    }
                  />
                ))}
              </React.Fragment>
            );
          }

          if (section === "changelog") {
            return (
              <React.Fragment key="changelog">
                {(draft.changelogEntries ?? []).map((entry, idx) => {
                  const cardKey = `changelog-${entry.id || idx}`;
                  return (
                    <ChangelogCard
                      key={entry.id || `cl-${idx}`}
                      entry={entry}
                      cardEditing={editingCardId === cardKey}
                      onToggleEdit={() => toggleCard(cardKey)}
                      onChange={(updated) =>
                        patch({
                          changelogEntries: draft.changelogEntries.map((row, k) =>
                            k === idx ? updated : row,
                          ),
                        })
                      }
                    />
                  );
                })}
              </React.Fragment>
            );
          }

          if (section === "footer" && draft.footerText.trim()) {
            const cardEditing = editingCardId === "footer";
            return (
              <div key="footer" className="flex items-center justify-center gap-2 pt-2 text-base text-zinc-400">
                <div className="min-w-0 flex-1">
                  <EditableRow
                    text={draft.footerText}
                    textClassName="text-center text-zinc-400"
                    cardEditing={cardEditing}
                    onCommit={(footerText) => patch({ footerText })}
                    onDelete={() => patch({ footerText: "" })}
                  />
                </div>
                <CardHeaderActions
                  editing={cardEditing}
                  onToggleEdit={() => toggleCard("footer")}
                />
              </div>
            );
          }

          return null;
        })}
      </div>
      <ClientMeetingNotesDrawer
        card={meetingBriefCard}
        onClose={() => setMeetingBriefCard(null)}
      />
    </div>
  );
}
