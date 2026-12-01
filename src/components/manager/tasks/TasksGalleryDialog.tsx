import React, { useCallback, useEffect, useMemo, useState } from "react";
import { LayoutGrid, Search } from "lucide-react";
import {
  TaskFormFieldGrid,
  TaskFormInfieldSelect,
} from "@/components/manager/tasks/TaskFormLayout";
import type { WordPressSiteOption } from "@/components/manager/tasks/NewTaskDialog";
import {
  searchTaskGalleryItems,
  TASK_GALLERY_CATEGORIES,
  TASK_GALLERY_CATEGORY_LABELS,
  TASK_GALLERY_ITEMS,
  type TaskGalleryCategory,
  type TaskGalleryItem,
} from "@/lib/task-gallery-catalog";
import { TASK_STATUS_LABELS, TASK_STATUSES, type TaskStatus } from "@/lib/tasks-types";
import { Button, Field } from "@/ui";
import { cn } from "@/lib/utils";

export type TasksGallerySubmitPayload = {
  siteId: string;
  status: TaskStatus;
  dueDate: string;
  items: TaskGalleryItem[];
};

export type TasksGalleryDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sites: WordPressSiteOption[];
  defaultSiteId?: string | null;
  onSubmit: (payload: TasksGallerySubmitPayload) => Promise<boolean>;
};

export function TasksGalleryDialog({
  open,
  onOpenChange,
  sites,
  defaultSiteId = null,
  onSubmit,
}: TasksGalleryDialogProps): React.ReactElement {
  const [siteId, setSiteId] = useState("");
  const [status, setStatus] = useState<TaskStatus>("done");
  const [dueDate, setDueDate] = useState("");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<TaskGalleryCategory | "all">("all");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reset = useCallback(() => {
    setSiteId(defaultSiteId ?? sites[0]?.id ?? "");
    setStatus("done");
    setDueDate(new Date().toISOString().slice(0, 10));
    setQuery("");
    setCategory("all");
    setSelectedIds(new Set());
    setSaving(false);
    setError(null);
  }, [defaultSiteId, sites]);

  useEffect(() => {
    if (!open) return;
    reset();
  }, [open, reset]);

  const visibleItems = useMemo(
    () => searchTaskGalleryItems(TASK_GALLERY_ITEMS, query, category),
    [category, query],
  );

  const selectedCount = selectedIds.size;

  const toggleItem = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handleSubmit = useCallback(async () => {
    const site = siteId.trim();
    if (!site) {
      setError("Select a client.");
      return;
    }
    const items = TASK_GALLERY_ITEMS.filter((item) => selectedIds.has(item.id));
    if (items.length === 0) {
      setError("Select at least one task.");
      return;
    }
    setSaving(true);
    setError(null);
    const ok = await onSubmit({
      siteId: site,
      status,
      dueDate: dueDate.trim(),
      items,
    });
    setSaving(false);
    if (!ok) {
      setError("Could not add tasks.");
      return;
    }
    onOpenChange(false);
  }, [dueDate, onOpenChange, onSubmit, selectedIds, siteId, status]);

  if (!open) return <></>;

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-black font-sans text-base text-white">
      <div className="flex h-11 shrink-0 items-center justify-between gap-3 border-b border-white/10 bg-black px-4">
        <div className="flex min-w-0 items-center gap-2">
          <LayoutGrid className="h-4 w-4 shrink-0 text-primary" aria-hidden />
          <h2 className="truncate text-base font-semibold text-white">Tasks gallery</h2>
        </div>
        <p className="min-w-0 flex-1 truncate text-center text-base tabular-nums text-muted-foreground">
          {selectedCount} selected
        </p>
        <div className="flex shrink-0 items-center gap-2">
          <Button type="button" variant="tool" disabled={saving} onClick={() => onOpenChange(false)}>
            Close
          </Button>
          <Button
            type="button"
            variant="run"
            disabled={saving || selectedCount === 0}
            onClick={() => void handleSubmit()}
          >
            {saving
              ? "Opening…"
              : selectedCount > 0
                ? `Fill new task${selectedCount === 1 ? "" : `s (${selectedCount})`}`
                : "Fill new task"}
          </Button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden px-4 py-4">
        <TaskFormFieldGrid>
          <TaskFormInfieldSelect
            label="Client"
            value={siteId}
            onChange={setSiteId}
            disabled={saving}
            options={sites.map((site) => ({ value: site.id, label: site.name }))}
          />
          <TaskFormInfieldSelect
            label="Status"
            value={status}
            onChange={(v) => setStatus(v as TaskStatus)}
            disabled={saving}
            options={TASK_STATUSES.map((s) => ({ value: s, label: TASK_STATUS_LABELS[s] }))}
          />
          <Field
            type="date"
            placeholder="Date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
            disabled={saving}
            aria-label="Task date"
          />
        </TaskFormFieldGrid>

        <div className="relative flex w-full shrink-0 items-center">
          <Search
            className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-zinc-400"
            aria-hidden
          />
          <Field
            size="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search Pulse tasks…"
            aria-label="Search gallery tasks"
            disabled={saving}
          />
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          <Button
            type="button"
            variant={category === "all" ? "tool" : "quiet"}
            disabled={saving}
            onClick={() => setCategory("all")}
          >
            All
          </Button>
          {TASK_GALLERY_CATEGORIES.map((id) => (
            <Button
              key={id}
              type="button"
              variant={category === id ? "tool" : "quiet"}
              disabled={saving}
              onClick={() => setCategory(id)}
            >
              {TASK_GALLERY_CATEGORY_LABELS[id]}
            </Button>
          ))}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {visibleItems.map((item) => {
              const selected = selectedIds.has(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={saving}
                  onClick={() => toggleItem(item.id)}
                  className={cn(
                    "min-w-0 bg-zinc-900 px-3 py-3 text-left transition-colors",
                    selected ? "ring-1 ring-primary" : "ring-0",
                  )}
                  aria-pressed={selected}
                >
                  <div className="truncate text-base font-semibold text-white">{item.title}</div>
                  <div className="mt-1 text-base text-muted-foreground">
                    {TASK_GALLERY_CATEGORY_LABELS[item.category]}
                  </div>
                  <div className="mt-2 text-base text-zinc-300">{item.description}</div>
                </button>
              );
            })}
          </div>
          {visibleItems.length === 0 ? (
            <div className="px-1 py-4 text-muted-foreground">No gallery tasks match this filter.</div>
          ) : null}
        </div>

        <p className="h-6 shrink-0 text-base text-ui-danger">{error}</p>
      </div>
    </div>
  );
}
