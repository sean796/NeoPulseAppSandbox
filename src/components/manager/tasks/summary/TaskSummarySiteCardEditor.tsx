import React from "react";
import { Trash2 } from "lucide-react";
import {
  BULK_HEADER_FIELD,
  BULK_HEADER_SELECT_TRIGGER,
} from "@/components/keyword-research/bulk/bulk-workspace-header-styles";
import {
  TASK_SUMMARY_HIGHLIGHT_TONES,
  type TaskSummaryHighlightTone,
  type TaskSummaryListItem,
  type TaskSummarySiteCard,
} from "@/lib/task-summary-email/task-summary-email-types";
import { Button, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/ui";
import { cn } from "@/lib/utils";

export type TaskSummarySiteCardEditorProps = {
  card: TaskSummarySiteCard;
  siteOptions: Array<{ id: string; name: string }>;
  onChange: (next: TaskSummarySiteCard) => void;
  onDelete: () => void;
};

function ListEditor({
  label,
  items,
  onChange,
}: {
  label: string;
  items: TaskSummaryListItem[];
  onChange: (next: TaskSummaryListItem[]) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="text-base text-muted-foreground">{label}</div>
      {items.map((item, index) => (
        <div key={item.id} className="flex items-center gap-1.5">
          <input
            type="checkbox"
            checked={item.enabled}
            aria-label={`Include ${label} item`}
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
            placeholder={label}
            className={cn(BULK_HEADER_FIELD, "min-w-0 flex-1")}
            aria-label={label}
          />
          <Button
            type="button"
            size="icon"
            variant="quiet"
            icon={Trash2}
            aria-label={`Remove ${label} item`}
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
        Add {label.toLowerCase()} item
      </Button>
    </div>
  );
}

export function TaskSummarySiteCardEditor({
  card,
  siteOptions,
  onChange,
  onDelete,
}: TaskSummarySiteCardEditorProps): React.ReactElement {
  const metricsText = card.metricLines.join("\n");

  return (
    <div className="flex flex-col gap-2 bg-zinc-900 p-3">
      <div className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={card.enabled}
          aria-label={`Include ${card.siteName}`}
          className="h-4 w-4 shrink-0 accent-[hsl(var(--primary))]"
          onChange={(e) => onChange({ ...card, enabled: e.target.checked })}
        />
        <Select
          value={card.siteId || "__none__"}
          onValueChange={(value) => {
            if (value === "__none__") {
              onChange({ ...card, siteId: "", siteName: "Across accounts" });
              return;
            }
            const match = siteOptions.find((s) => s.id === value);
            onChange({
              ...card,
              siteId: value,
              siteName: match?.name ?? value,
            });
          }}
        >
          <SelectTrigger className={cn(BULK_HEADER_SELECT_TRIGGER, "min-w-0 flex-1")}>
            <SelectValue placeholder="Site" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__none__">Across accounts</SelectItem>
            {siteOptions.map((site) => (
              <SelectItem key={site.id} value={site.id}>
                {site.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={card.tone}
          onValueChange={(value) =>
            onChange({ ...card, tone: value as TaskSummaryHighlightTone })
          }
        >
          <SelectTrigger className={cn(BULK_HEADER_SELECT_TRIGGER, "w-[8.5rem] shrink-0")}>
            <SelectValue placeholder="Highlight" />
          </SelectTrigger>
          <SelectContent>
            {TASK_SUMMARY_HIGHLIGHT_TONES.map((tone) => (
              <SelectItem key={tone.id} value={tone.id}>
                {tone.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          type="button"
          size="icon"
          variant="quiet"
          icon={Trash2}
          aria-label={`Delete ${card.siteName} card`}
          onClick={onDelete}
        />
      </div>

      <div className="flex gap-2">
        <Input
          value={card.statusLabel}
          onChange={(e) => onChange({ ...card, statusLabel: e.target.value })}
          placeholder="Status label"
          className={cn(BULK_HEADER_FIELD, "min-w-0 flex-1")}
          aria-label="Status label"
        />
        <Input
          value={card.subtitle}
          onChange={(e) => onChange({ ...card, subtitle: e.target.value })}
          placeholder="Subtitle"
          className={cn(BULK_HEADER_FIELD, "min-w-0 flex-1")}
          aria-label="Subtitle"
        />
      </div>

      <textarea
        value={metricsText}
        onChange={(e) =>
          onChange({
            ...card,
            metricLines: e.target.value.split("\n"),
          })
        }
        placeholder="Metric lines (one per line)"
        aria-label="Metric lines"
        rows={2}
        className={cn(
          BULK_HEADER_FIELD,
          "h-auto min-h-[3.5rem] w-full resize-y px-3 py-2 text-base",
        )}
      />

      <Input
        value={card.callout}
        onChange={(e) => onChange({ ...card, callout: e.target.value })}
        placeholder="Callout note"
        className={BULK_HEADER_FIELD}
        aria-label="Callout note"
      />

      <ListEditor
        label="In progress"
        items={card.inHand}
        onChange={(inHand) => onChange({ ...card, inHand })}
      />
      <ListEditor
        label="Done this week"
        items={card.doneThisWeek}
        onChange={(doneThisWeek) => onChange({ ...card, doneThisWeek })}
      />
    </div>
  );
}
