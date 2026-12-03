import React, { useState } from "react";
import { Check, Pencil, Plus, Trash2 } from "lucide-react";
import { buildTaskSummaryEmailHtml } from "@/lib/task-summary-email/task-summary-email-builder";
import {
  makeListItem,
  normalizeTaskSummaryDraft,
  type TaskSummaryChangelogEntry,
  type TaskSummaryEmailDraft,
  type TaskSummaryListItem,
  type TaskSummarySectionId,
} from "@/lib/task-summary-email/task-summary-email-types";
import { cn } from "@/lib/utils";

type Props = {
  draft: TaskSummaryEmailDraft;
  onChange: (next: TaskSummaryEmailDraft) => void;
};

function commitDraft(
  draft: TaskSummaryEmailDraft,
  patch: Partial<TaskSummaryEmailDraft>,
): TaskSummaryEmailDraft {
  const next = normalizeTaskSummaryDraft({ ...draft, ...patch, htmlOverride: "" });
  return { ...next, htmlOverride: buildTaskSummaryEmailHtml(next) };
}

function renderTextWithLeadIn(text: string, boldLeadIn: boolean): React.ReactNode {
  if (!boldLeadIn) return text;
  const trimmed = text.trim();
  const colonIdx = trimmed.indexOf(": ");
  if (colonIdx > 0 && colonIdx <= 100 && colonIdx < trimmed.length - 2) {
    return (
      <>
        <strong className="font-bold text-white">{trimmed.slice(0, colonIdx + 1)}</strong>
        <span className="text-zinc-300">{trimmed.slice(colonIdx + 1)}</span>
      </>
    );
  }
  return text;
}

function CardHeaderActions({
  editing,
  onToggleEdit,
  onAdd,
  addLabel,
}: {
  editing: boolean;
  onToggleEdit: () => void;
  onAdd?: () => void;
  addLabel?: string;
}) {
  return (
    <div
      className={cn(
        "flex h-7 shrink-0 items-center justify-end gap-2",
        onAdd ? "w-[114px]" : "w-[78px]",
      )}
    >
      {onAdd ? (
        <button
          type="button"
          tabIndex={editing ? 0 : -1}
          aria-hidden={!editing}
          aria-label={addLabel || "Add item"}
          title={addLabel || "Add item"}
          className={cn(
            "inline-flex h-7 w-7 shrink-0 items-center justify-center text-primary hover:bg-black/60",
            !editing && "invisible pointer-events-none",
          )}
          onClick={onAdd}
        >
          <Plus className="h-4 w-4" aria-hidden />
        </button>
      ) : null}
      <button
        type="button"
        aria-label={editing ? "Done editing card" : "Edit card"}
        title={editing ? "Done" : "Edit card"}
        className={cn(
          "inline-flex h-7 w-[78px] shrink-0 items-center justify-end gap-1 whitespace-nowrap px-1.5 text-base font-medium transition-colors hover:bg-black/60",
          editing ? "text-primary" : "text-zinc-400 hover:text-white",
        )}
        onClick={onToggleEdit}
      >
        {editing ? (
          <>
            <Check className="h-4 w-4 shrink-0" aria-hidden />
            <span>Done</span>
          </>
        ) : (
          <Pencil className="h-4 w-4 shrink-0" aria-hidden />
        )}
      </button>
    </div>
  );
}

function EditableRow({
  text,
  marker,
  markerColor,
  textClassName,
  bordered = false,
  boldLeadIn = false,
  cardEditing,
  onCommit,
  onDelete,
}: {
  text: string;
  marker?: string;
  markerColor?: string;
  textClassName?: string;
  bordered?: boolean;
  boldLeadIn?: boolean;
  cardEditing: boolean;
  onCommit: (text: string) => void;
  onDelete?: () => void;
}) {
  const [editing, setEditing] = useState(false);

  return (
    <div
      className={cn(
        "flex items-start gap-2 py-2.5",
        bordered ? "border-b border-zinc-800" : "",
      )}
    >
      {marker ? (
        <span
          className="w-6 shrink-0 leading-6 font-semibold text-primary"
          style={markerColor ? { color: markerColor } : undefined}
        >
          {marker}
        </span>
      ) : null}
      {cardEditing && editing ? (
        <div
          className={cn("min-w-0 flex-1 text-base leading-6 text-white outline-none", textClassName)}
          contentEditable
          suppressContentEditableWarning
          role="textbox"
          aria-label="Edit report line"
          onBlur={(e) => {
            onCommit((e.currentTarget.textContent ?? "").trim());
            setEditing(false);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              e.currentTarget.blur();
            }
          }}
          ref={(node) => {
            if (node && document.activeElement !== node) {
              node.textContent = text;
              node.focus();
            }
          }}
        />
      ) : (
        <p className={cn("min-w-0 flex-1 text-base leading-6 text-white", textClassName)}>
          {renderTextWithLeadIn(text, boldLeadIn)}
        </p>
      )}
      <div
        className={cn(
          "flex h-6 w-[54px] shrink-0 items-center justify-end gap-1.5",
          !cardEditing && "invisible pointer-events-none",
        )}
        aria-hidden={!cardEditing}
      >
        <button
          type="button"
          tabIndex={cardEditing ? 0 : -1}
          aria-label="Edit row"
          title="Edit"
          className="inline-flex h-6 w-6 shrink-0 items-center justify-center text-zinc-400 hover:text-white"
          onClick={() => setEditing(true)}
        >
          <Pencil className="h-4 w-4" aria-hidden />
        </button>
        {onDelete ? (
          <button
            type="button"
            tabIndex={cardEditing ? 0 : -1}
            aria-label="Delete row"
            title="Delete"
            className="inline-flex h-6 w-6 shrink-0 items-center justify-center text-zinc-400 hover:text-red-400"
            onClick={onDelete}
          >
            <Trash2 className="h-4 w-4" aria-hidden />
          </button>
        ) : (
          <span className="h-6 w-6 shrink-0" aria-hidden />
        )}
      </div>
    </div>
  );
}

function InlineEditableList({
  heading,
  headingColor,
  numbered,
  boldLeadIn = false,
  cardEditing,
  onToggleCardEdit,
  showCardEditToggle = false,
  items,
  onChange,
}: {
  heading?: string;
  headingColor?: string;
  numbered?: boolean;
  boldLeadIn?: boolean;
  cardEditing: boolean;
  onToggleCardEdit?: () => void;
  showCardEditToggle?: boolean;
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
  const deleteRow = (id: string) => {
    onChange(items.filter((row) => row.id !== id));
  };
  const addRow = () => onChange([...items, makeListItem("New item")]);

  return (
    <div>
      <div className="mb-1 flex h-7 items-center justify-between gap-2">
        {heading ? (
          <h3
            className="text-base font-bold uppercase tracking-wider text-zinc-400"
            style={headingColor ? { color: headingColor } : undefined}
          >
            {heading}
          </h3>
        ) : (
          <span />
        )}
        {showCardEditToggle && onToggleCardEdit ? (
          <CardHeaderActions
            editing={cardEditing}
            onToggleEdit={onToggleCardEdit}
            onAdd={addRow}
            addLabel={`Add ${heading || "section"} item`}
          />
        ) : (
          <button
            type="button"
            tabIndex={cardEditing ? 0 : -1}
            aria-hidden={!cardEditing}
            aria-label={`Add ${heading || "section"} item`}
            title={`Add ${heading || "section"} item`}
            className={cn(
              "inline-flex h-7 w-7 shrink-0 items-center justify-center text-primary hover:bg-black/60",
              !cardEditing && "invisible pointer-events-none",
            )}
            onClick={addRow}
          >
            <Plus className="h-4 w-4" aria-hidden />
          </button>
        )}
      </div>
      {rows.map((item, index) => (
        <EditableRow
          key={item.id}
          marker={numbered ? `${index + 1}.` : "•"}
          text={item.text}
          bordered={index < rows.length - 1}
          boldLeadIn={boldLeadIn}
          cardEditing={cardEditing}
          onCommit={(text) => updateText(item.id, text)}
          onDelete={() => deleteRow(item.id)}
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
  if (!entry.title.trim()) return null;
  const visibleHighlights = entry.highlights
    .map((item, idx) => ({ item: item.trim(), idx }))
    .filter((row) => row.item.length > 0);

  return (
    <section
      className="rounded-md bg-[#141416] px-5 py-4"
      style={{ borderLeft: "4px solid #84bd00" }}
    >
      <div className="mb-2 flex h-7 items-center justify-between gap-2">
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
      <EditableRow
        text={entry.title}
        textClassName="text-lg font-bold leading-snug"
        cardEditing={cardEditing}
        onCommit={(title) => onChange({ ...entry, title })}
      />
      {entry.date ? <p className="mb-2 text-base text-zinc-400">{entry.date}</p> : null}
      {entry.summary.trim() ? (
        <EditableRow
          text={entry.summary}
          cardEditing={cardEditing}
          onCommit={(summary) => onChange({ ...entry, summary })}
          onDelete={() => onChange({ ...entry, summary: "" })}
        />
      ) : null}
      {visibleHighlights.length > 0 ? (
        <div className="mt-2">
          <p className="mb-1 text-base font-bold text-white">Highlights</p>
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
                onChange({ ...entry, highlights: copy });
              }}
              onDelete={() => {
                const copy = [...entry.highlights];
                copy.splice(idx, 1);
                onChange({ ...entry, highlights: copy });
              }}
            />
          ))}
        </div>
      ) : null}
      {entry.sections.map((section, sIdx) => {
        const visibleItems = section.items
          .map((item, iIdx) => ({ item: item.trim(), iIdx }))
          .filter((row) => row.item.length > 0);
        if (!section.heading.trim() || visibleItems.length === 0) return null;
        return (
          <div key={`sec-${sIdx}`} className="mt-3">
            <p className="mb-1 text-base font-bold text-white">{section.heading}</p>
            {visibleItems.map(({ item, iIdx }, pos) => (
              <EditableRow
                key={`sec-${sIdx}-${iIdx}`}
                marker="•"
                text={item}
                bordered={pos < visibleItems.length - 1}
                cardEditing={cardEditing}
                onCommit={(next) => {
                  const nextSections = entry.sections.map((sec, k) => {
                    if (k !== sIdx) return sec;
                    const copy = [...sec.items];
                    if (!next) copy.splice(iIdx, 1);
                    else copy[iIdx] = next;
                    return { ...sec, items: copy };
                  });
                  onChange({ ...entry, sections: nextSections });
                }}
                onDelete={() => {
                  const nextSections = entry.sections.map((sec, k) => {
                    if (k !== sIdx) return sec;
                    const copy = [...sec.items];
                    copy.splice(iIdx, 1);
                    return { ...sec, items: copy };
                  });
                  onChange({ ...entry, sections: nextSections });
                }}
              />
            ))}
          </div>
        );
      })}
    </section>
  );
}

export function TaskSummaryReportCanvas({ draft, onChange }: Props): React.ReactElement {
  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const toggleCard = (id: string) =>
    setEditingCardId((prev) => (prev === id ? null : id));

  const patch = (partial: Partial<TaskSummaryEmailDraft>) => onChange(commitDraft(draft, partial));
  const order: TaskSummarySectionId[] =
    draft.sectionOrder?.length > 0
      ? draft.sectionOrder
      : [
          "executive",
          "lookingAtNext",
          "waitingOnYou",
          "siteCards",
          "changelog",
          "seoUpdates",
          "footer",
        ];
  const sections = order.filter((id) => draft.sectionEnabled?.[id] !== false);

  return (
    <div className="neo-pulse-manager-tab-scroll min-h-0 flex-1 overflow-y-auto overflow-x-hidden bg-[#0a0a0a] px-3 py-4">
      <div className="mx-auto flex w-full max-w-[680px] flex-col gap-4">
        <h2 className="text-xl font-bold text-white">
          {draft.reportHeading || "Neo Digital Weekly"}
        </h2>

        {sections.map((section) => {
          if (section === "executive") {
            const cardEditing = editingCardId === "executive";
            const execRows = draft.executiveSummary.filter((item) => item.enabled);
            return (
              <section
                key="executive"
                className="rounded-md bg-[#141416] px-5 py-4"
                style={{ borderLeft: "4px solid transparent" }}
              >
                <div className="mb-1 flex h-7 items-center justify-between gap-2">
                  <h3 className="text-base font-bold uppercase tracking-wider text-zinc-400">
                    Executive summary
                  </h3>
                  <CardHeaderActions
                    editing={cardEditing}
                    onToggleEdit={() => toggleCard("executive")}
                    onAdd={() =>
                      patch({
                        executiveSummary: [...draft.executiveSummary, makeListItem("New item")],
                      })
                    }
                    addLabel="Add executive summary bullet"
                  />
                </div>
                <EditableRow
                  text={draft.executiveHeadline}
                  textClassName="text-xl font-bold leading-snug"
                  cardEditing={cardEditing}
                  onCommit={(executiveHeadline) => patch({ executiveHeadline })}
                />
                {execRows.map((item, idx) => (
                  <EditableRow
                    key={item.id}
                    marker="•"
                    text={item.text}
                    bordered={idx < execRows.length - 1}
                    cardEditing={cardEditing}
                    onCommit={(text) =>
                      patch({
                        executiveSummary: text
                          ? draft.executiveSummary.map((row) =>
                              row.id === item.id ? { ...row, text } : row,
                            )
                          : draft.executiveSummary.filter((row) => row.id !== item.id),
                      })
                    }
                    onDelete={() =>
                      patch({
                        executiveSummary: draft.executiveSummary.filter(
                          (row) => row.id !== item.id,
                        ),
                      })
                    }
                  />
                ))}
                {draft.executiveGoogleNews?.trim() ? (
                  <div className="mt-3 border-t border-zinc-800 pt-3">
                    <h4
                      className="mb-1 text-base font-bold uppercase tracking-wider"
                      style={{ color: "#22d3ee" }}
                    >
                      Google News
                    </h4>
                    <EditableRow
                      marker="•"
                      markerColor="#22d3ee"
                      text={draft.executiveGoogleNews}
                      cardEditing={cardEditing}
                      onCommit={(executiveGoogleNews) => patch({ executiveGoogleNews })}
                      onDelete={() => patch({ executiveGoogleNews: "" })}
                    />
                  </div>
                ) : null}
              </section>
            );
          }

          if (section === "lookingAtNext") {
            if (!draft.lookingAtNext.some((item) => item.enabled && item.text.trim())) {
              return null;
            }
            const cardEditing = editingCardId === "lookingAtNext";
            return (
              <section
                key="lookingAtNext"
                className="rounded-md bg-[#141416] px-5 py-4"
                style={{ borderLeft: "4px solid #22d3ee" }}
              >
                <InlineEditableList
                  heading="What we're looking at next"
                  headingColor="#22d3ee"
                  numbered
                  cardEditing={cardEditing}
                  showCardEditToggle
                  onToggleCardEdit={() => toggleCard("lookingAtNext")}
                  items={draft.lookingAtNext}
                  onChange={(lookingAtNext) => patch({ lookingAtNext })}
                />
              </section>
            );
          }

          if (section === "waitingOnYou") {
            if (!draft.waitingOnYou.some((item) => item.enabled && item.text.trim())) return null;
            const cardEditing = editingCardId === "waitingOnYou";
            return (
              <section
                key="waitingOnYou"
                className="rounded-md bg-[#141416] px-5 py-4"
                style={{ borderLeft: "4px solid #f59e0b" }}
              >
                <InlineEditableList
                  heading="Waiting on you"
                  headingColor="#f59e0b"
                  cardEditing={cardEditing}
                  showCardEditToggle
                  onToggleCardEdit={() => toggleCard("waitingOnYou")}
                  items={draft.waitingOnYou}
                  onChange={(waitingOnYou) => patch({ waitingOnYou })}
                />
              </section>
            );
          }

          if (section === "siteCards") {
            return (
              <React.Fragment key="siteCards">
                {draft.siteCards
                  .filter((card) => card.enabled)
                  .map((card) => {
                    const hasInProgress = card.inHand.some(
                      (item) => item.enabled && item.text.trim(),
                    );
                    const hasDone = card.doneThisWeek.some(
                      (item) => item.enabled && item.text.trim(),
                    );
                    if (!hasInProgress && !hasDone) return null;
                    const cardKey = `site-${card.id}`;
                    const cardEditing = editingCardId === cardKey;
                    return (
                      <section
                        key={card.id}
                        className="rounded-md bg-[#141416] px-5 py-4"
                        style={{ borderLeft: "4px solid transparent" }}
                      >
                        <div className="mb-3 flex h-7 items-center justify-between gap-2">
                          <h3 className="text-lg font-bold text-white">{card.siteName}</h3>
                          <CardHeaderActions
                            editing={cardEditing}
                            onToggleEdit={() => toggleCard(cardKey)}
                          />
                        </div>
                        {hasInProgress ? (
                          <div className={hasDone ? "mb-3" : undefined}>
                            <InlineEditableList
                              heading="In progress"
                              boldLeadIn
                              cardEditing={cardEditing}
                              items={card.inHand}
                              onChange={(inHand) =>
                                patch({
                                  siteCards: draft.siteCards.map((row) =>
                                    row.id === card.id ? { ...row, inHand } : row,
                                  ),
                                })
                              }
                            />
                          </div>
                        ) : null}
                        {hasDone ? (
                          <InlineEditableList
                            heading="Done this week"
                            boldLeadIn
                            cardEditing={cardEditing}
                            items={card.doneThisWeek}
                            onChange={(doneThisWeek) =>
                              patch({
                                siteCards: draft.siteCards.map((row) =>
                                  row.id === card.id ? { ...row, doneThisWeek } : row,
                                ),
                              })
                            }
                          />
                        ) : null}
                      </section>
                    );
                  })}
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

          if (section === "seoUpdates") {
            if (!(draft.seoUpdates ?? []).some((item) => item.enabled && item.text.trim())) {
              return null;
            }
            const cardEditing = editingCardId === "seoUpdates";
            return (
              <section
                key="seoUpdates"
                className="rounded-md bg-[#141416] px-5 py-4"
                style={{ borderLeft: "4px solid #22d3ee" }}
              >
                <InlineEditableList
                  heading="Google News"
                  headingColor="#22d3ee"
                  boldLeadIn
                  cardEditing={cardEditing}
                  showCardEditToggle
                  onToggleCardEdit={() => toggleCard("seoUpdates")}
                  items={draft.seoUpdates ?? []}
                  onChange={(seoUpdates) => patch({ seoUpdates })}
                />
              </section>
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
    </div>
  );
}
