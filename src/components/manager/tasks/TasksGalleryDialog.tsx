import React, { useCallback, useEffect, useMemo, useState } from "react";
import { LayoutGrid, Search } from "lucide-react";
import {
  TaskFormDatePicker,
  TaskFormInfieldSelect,
} from "@/components/manager/tasks/TaskFormLayout";
import type { WordPressSiteOption } from "@/lib/tasks-types";
import {
  searchTaskGalleryItems,
  TASK_GALLERY_CATEGORIES,
  TASK_GALLERY_CATEGORY_LABELS,
  TASK_GALLERY_ITEMS,
  type TaskGalleryCategory,
  type TaskGalleryItem,
} from "@/lib/task-gallery-catalog";
import { TASK_STATUS_LABELS, TASK_STATUSES, type TaskStatus } from "@/lib/tasks-types";
import { Field } from "@/ui";
import { cn } from "@/lib/utils";
import {
  STUDIO_ACTION_PILL_ACTIVE_CLASS,
  STUDIO_ACTION_PILL_CLASS,
  STUDIO_COMPOSE_CANVAS_CLASS,
  STUDIO_COMPOSE_CARD_SHELL_CLASS,
  STUDIO_COMPOSE_CENTER_CLASS,
  STUDIO_COMPOSE_FOOTER_CLASS,
  STUDIO_COMPOSE_HERO_TITLE_CLASS,
  STUDIO_META_WELL_CLASS,
  STUDIO_COMPOSE_WELL_CLASS,
} from "@/components/overview/studio/StudioComposeCard";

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
    setSiteId(defaultSiteId ?? "");
    setStatus("done");
    setDueDate(new Date().toISOString().slice(0, 10));
    setQuery("");
    setCategory("all");
    setSelectedIds(new Set());
    setSaving(false);
    setError(null);
  }, [defaultSiteId]);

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
    <div className={STUDIO_COMPOSE_CANVAS_CLASS}>
      <div className={cn(STUDIO_COMPOSE_CENTER_CLASS, "max-w-5xl")}>
        <header className="flex flex-col items-center gap-2 text-center">
          <div className="inline-flex items-center gap-2 text-primary">
            <LayoutGrid className="h-5 w-5" aria-hidden />
          </div>
          <h1 className={STUDIO_COMPOSE_HERO_TITLE_CLASS}>Tasks Gallery</h1>
          <p className="text-base tabular-nums text-muted-foreground">
            {selectedCount} selected
          </p>
        </header>

        <div className={STUDIO_COMPOSE_CARD_SHELL_CLASS}>
          <div className={cn(STUDIO_COMPOSE_WELL_CLASS, "gap-3")}>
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
                className="bg-zinc-900/75"
              />
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={saving}
                onClick={() => setCategory("all")}
                className={cn(
                  STUDIO_ACTION_PILL_CLASS,
                  category === "all" && STUDIO_ACTION_PILL_ACTIVE_CLASS,
                )}
              >
                All
              </button>
              {TASK_GALLERY_CATEGORIES.map((id) => (
                <button
                  key={id}
                  type="button"
                  disabled={saving}
                  onClick={() => setCategory(id)}
                  className={cn(
                    STUDIO_ACTION_PILL_CLASS,
                    category === id && STUDIO_ACTION_PILL_ACTIVE_CLASS,
                  )}
                >
                  {TASK_GALLERY_CATEGORY_LABELS[id]}
                </button>
              ))}
            </div>

            <div className="grid max-h-[28rem] grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2 xl:grid-cols-3">
              {visibleItems.map((item) => {
                const selected = selectedIds.has(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={saving}
                    onClick={() => toggleItem(item.id)}
                    className={cn(
                      "min-w-0 bg-zinc-900/75 px-3 py-3 text-left transition-colors",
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

          <div className={cn(STUDIO_COMPOSE_FOOTER_CLASS, STUDIO_META_WELL_CLASS)}>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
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
              <TaskFormDatePicker
                placeholder="Due date"
                value={dueDate}
                onChange={setDueDate}
                disabled={saving}
              />
            </div>
            <div className="flex h-8 items-center justify-between gap-2">
              <p className="min-h-6 min-w-0 flex-1 truncate text-base text-ui-danger">{error}</p>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => onOpenChange(false)}
                  className={STUDIO_ACTION_PILL_CLASS}
                >
                  Close
                </button>
                <button
                  type="button"
                  disabled={saving || selectedCount === 0}
                  onClick={() => void handleSubmit()}
                  className={cn(
                    STUDIO_ACTION_PILL_CLASS,
                    "bg-primary text-black hover:text-black disabled:opacity-50",
                  )}
                >
                  {saving
                    ? "Creating…"
                    : selectedCount > 0
                      ? `Create ${selectedCount}`
                      : "Create"}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
