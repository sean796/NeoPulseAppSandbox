import React, { useState } from "react";
import { Pencil, Plus } from "lucide-react";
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

function EditableRow({
  text,
  marker,
  textClassName,
  bordered = true,
  boldLeadIn = false,
  onCommit,
}: {
  text: string;
  marker?: string;
  textClassName?: string;
  bordered?: boolean;
  boldLeadIn?: boolean;
  onCommit: (text: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  return (
    <div
      className={cn(
        "flex items-start gap-2 py-2.5",
        bordered ? "border-b border-zinc-800 last:border-b-0" : "",
      )}
    >
      {marker ? <span className="w-6 shrink-0 font-semibold text-primary">{marker}</span> : null}
      {editing ? (
        <div
          className={cn("min-w-0 flex-1 text-base text-white outline-none", textClassName)}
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
        <p className={cn("min-w-0 flex-1 text-base text-white", textClassName)}>
          {renderTextWithLeadIn(text, boldLeadIn)}
        </p>
      )}
      <button
        type="button"
        aria-label="Edit line"
        className="mt-0.5 shrink-0 text-muted-foreground hover:text-white"
        onClick={() => setEditing(true)}
      >
        <Pencil className="h-4 w-4" />
      </button>
    </div>
  );
}

function InlineEditableList({
  heading,
  headingColor,
  numbered,
  boldLeadIn = false,
  items,
  onChange,
}: {
  heading?: string;
  headingColor?: string;
  numbered?: boolean;
  boldLeadIn?: boolean;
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
      <div className="mb-1 flex items-center justify-between gap-2">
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
        <button
          type="button"
          aria-label={`Add ${heading || "section"} item`}
          className="text-primary hover:opacity-80"
          onClick={() => onChange([...items, makeListItem("New item")])}
        >
          <Plus className="h-4 w-4" />
        </button>
      </div>
      {rows.map((item, index) => (
        <EditableRow
          key={item.id}
          marker={numbered ? `${index + 1}.` : "•"}
          text={item.text}
          boldLeadIn={boldLeadIn}
          onCommit={(text) => updateText(item.id, text)}
        />
      ))}
    </div>
  );
}

function ChangelogCard({
  entry,
  onChange,
}: {
  entry: TaskSummaryChangelogEntry;
  onChange: (next: TaskSummaryChangelogEntry) => void;
}) {
  if (!entry.title.trim()) return null;
  const highlights = entry.highlights.filter((item) => item.trim().length > 0);
  return (
    <section
      className="rounded-md bg-[#141416] px-5 py-4"
      style={{ borderLeft: "4px solid #84bd00" }}
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-base font-bold uppercase tracking-wider text-primary">
          Neo Digital Changelog
        </h3>
        <button
          type="button"
          aria-label="Add changelog highlight"
          className="text-primary hover:opacity-80"
          onClick={() =>
            onChange({ ...entry, highlights: [...entry.highlights, "New highlight"] })
          }
        >
          <Plus className="h-4 w-4" />
        </button>
      </div>
      <EditableRow
        text={entry.title}
        bordered={false}
        textClassName="text-lg font-bold leading-snug"
        onCommit={(title) => onChange({ ...entry, title })}
      />
      {entry.date ? <p className="mb-2 text-base text-zinc-400">{entry.date}</p> : null}
      {entry.summary.trim() ? (
        <EditableRow
          text={entry.summary}
          bordered={false}
          onCommit={(summary) => onChange({ ...entry, summary })}
        />
      ) : null}
      {highlights.length > 0 ? (
        <div className="mt-2">
          <p className="mb-1 text-base font-bold text-white">Highlights</p>
          {entry.highlights.map((item, idx) =>
            item.trim() ? (
              <EditableRow
                key={`hl-${idx}`}
                marker="•"
                text={item}
                onCommit={(next) => {
                  const copy = [...entry.highlights];
                  if (!next) copy.splice(idx, 1);
                  else copy[idx] = next;
                  onChange({ ...entry, highlights: copy });
                }}
              />
            ) : null,
          )}
        </div>
      ) : null}
      {entry.sections.map((section, sIdx) => {
        const sectionItems = section.items.filter((item) => item.trim().length > 0);
        if (!section.heading.trim() || sectionItems.length === 0) return null;
        return (
          <div key={`sec-${sIdx}`} className="mt-3">
            <p className="mb-1 text-base font-bold text-white">{section.heading}</p>
            {section.items.map((item, iIdx) =>
              item.trim() ? (
                <EditableRow
                  key={`sec-${sIdx}-${iIdx}`}
                  marker="•"
                  text={item}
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
                />
              ) : null,
            )}
          </div>
        );
      })}
    </section>
  );
}

export function TaskSummaryReportCanvas({ draft, onChange }: Props): React.ReactElement {
  const patch = (partial: Partial<TaskSummaryEmailDraft>) => onChange(commitDraft(draft, partial));
  const order: TaskSummarySectionId[] =
    draft.sectionOrder?.length > 0
      ? draft.sectionOrder
      : [
          "executive",
          "lookingAtNext",
          "waitingOnYou",
          "siteCards",
          "acrossAllAccounts",
          "changelog",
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
            return (
              <section
                key="executive"
                className="rounded-md bg-[#141416] px-5 py-4"
                style={{ borderLeft: "4px solid transparent" }}
              >
                <div className="mb-1 flex items-center justify-between gap-2">
                  <h3 className="text-base font-bold uppercase tracking-wider text-zinc-400">
                    Executive summary
                  </h3>
                  <button
                    type="button"
                    aria-label="Add executive summary bullet"
                    className="text-primary hover:opacity-80"
                    onClick={() =>
                      patch({
                        executiveSummary: [...draft.executiveSummary, makeListItem("New item")],
                      })
                    }
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
                <EditableRow
                  text={draft.executiveHeadline}
                  bordered={false}
                  textClassName="text-xl font-bold leading-snug"
                  onCommit={(executiveHeadline) => patch({ executiveHeadline })}
                />
                {draft.executiveSummary
                  .filter((item) => item.enabled)
                  .map((item) => (
                    <EditableRow
                      key={item.id}
                      marker="•"
                      text={item.text}
                      onCommit={(text) =>
                        patch({
                          executiveSummary: text
                            ? draft.executiveSummary.map((row) =>
                                row.id === item.id ? { ...row, text } : row,
                              )
                            : draft.executiveSummary.filter((row) => row.id !== item.id),
                        })
                      }
                    />
                  ))}
                {draft.rollupLine.trim() ? (
                  <p className="pt-2 text-base text-zinc-400">{draft.rollupLine}</p>
                ) : null}
              </section>
            );
          }

          if (section === "lookingAtNext") {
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
                  items={draft.lookingAtNext}
                  onChange={(lookingAtNext) => patch({ lookingAtNext })}
                />
              </section>
            );
          }

          if (section === "waitingOnYou") {
            if (!draft.waitingOnYou.some((item) => item.enabled && item.text.trim())) return null;
            return (
              <section
                key="waitingOnYou"
                className="rounded-md bg-[#141416] px-5 py-4"
                style={{ borderLeft: "4px solid #f59e0b" }}
              >
                <InlineEditableList
                  heading="Waiting on you"
                  headingColor="#f59e0b"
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
                  .map((card) => (
                    <section
                      key={card.id}
                      className="rounded-md bg-[#141416] px-5 py-4"
                      style={{ borderLeft: "4px solid transparent" }}
                    >
                      <h3 className="mb-3 text-lg font-bold text-white">{card.siteName}</h3>
                      {card.inHand.some((item) => item.enabled && item.text.trim()) ? (
                        <div className="mb-3">
                          <InlineEditableList
                            heading="In hand"
                            boldLeadIn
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
                      <InlineEditableList
                        heading="Done this week"
                        boldLeadIn
                        items={card.doneThisWeek}
                        onChange={(doneThisWeek) =>
                          patch({
                            siteCards: draft.siteCards.map((row) =>
                              row.id === card.id ? { ...row, doneThisWeek } : row,
                            ),
                          })
                        }
                      />
                    </section>
                  ))}
              </React.Fragment>
            );
          }

          if (section === "acrossAllAccounts") {
            if (!draft.acrossAllAccounts.some((item) => item.enabled && item.text.trim())) {
              return null;
            }
            return (
              <section
                key="acrossAllAccounts"
                className="rounded-md bg-[#141416] px-5 py-4"
                style={{ borderLeft: "4px solid transparent" }}
              >
                <InlineEditableList
                  heading="Across all accounts"
                  items={draft.acrossAllAccounts}
                  onChange={(acrossAllAccounts) => patch({ acrossAllAccounts })}
                />
              </section>
            );
          }

          if (section === "changelog") {
            return (
              <React.Fragment key="changelog">
                {(draft.changelogEntries ?? []).map((entry, idx) => (
                  <ChangelogCard
                    key={entry.id || `cl-${idx}`}
                    entry={entry}
                    onChange={(updated) =>
                      patch({
                        changelogEntries: draft.changelogEntries.map((row, k) =>
                          k === idx ? updated : row,
                        ),
                      })
                    }
                  />
                ))}
              </React.Fragment>
            );
          }

          if (section === "footer" && draft.footerText.trim()) {
            return (
              <div key="footer" className="pt-2 text-center text-base text-zinc-400">
                <EditableRow
                  text={draft.footerText}
                  bordered={false}
                  textClassName="text-center text-zinc-400"
                  onCommit={(footerText) => patch({ footerText })}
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
