import { useCallback, useMemo, useState } from "react";
import type { TaskLink, TaskStatus, WordPressSiteOption } from "@/lib/tasks-types";
import type { TeamMember } from "@/lib/teams-types";

const TASK_COMPOSER_DROP_INSTRUCTION =
  "Type a task, or drop a CSV or text list of tasks. Word, Markdown, and text files load each line into your card.";

const TASK_COMPOSER_WRITE_PLACEHOLDER =
  "Type a task title, or paste a list of tasks.";

function parseLinesFromText(raw: string): string[] {
  return raw
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*[-*•\d.)]+\s*/, "").replace(/^["']|["']$/g, "").trim())
    .filter((line) => line.length > 0 && !/^(title|task|name|keyword)$/i.test(line));
}

export type CombinedTaskCreateInput = {
  items: Array<{ title: string; links?: TaskLink[] }>;
  description?: string;
  status: TaskStatus;
  dueDate?: string;
  wordpressSiteIds: string[];
  assigneeIds: number[];
};

export type UseTaskBatchComposerArgs = {
  sites: WordPressSiteOption[];
  members: TeamMember[];
  defaultAssigneeId?: number | null;
  onCreateCombinedTask: (
    payload: CombinedTaskCreateInput,
    onProgress?: (stage: string) => void,
  ) => Promise<void>;
};

export function useTaskBatchComposer({
  sites,
  members,
  defaultAssigneeId = null,
  onCreateCombinedTask,
}: UseTaskBatchComposerArgs) {
  const [items, setItems] = useState<string[]>([""]);
  const [linksByRow, setLinksByRow] = useState<TaskLink[][]>([[]]);
  const [notesBrief, setNotesBrief] = useState("");
  const [status, setStatus] = useState<TaskStatus>("todo");
  const [dueDate, setDueDate] = useState("");
  const [selectedSiteIds, setSelectedSiteIds] = useState<string[]>([]);
  const [assigneeIds, setAssigneeIds] = useState<number[]>(
    defaultAssigneeId && defaultAssigneeId > 0 ? [defaultAssigneeId] : [],
  );
  const [clientsOpen, setClientsOpen] = useState(false);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [loadedFileLabel, setLoadedFileLabel] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submittingStatus, setSubmittingStatus] = useState("");
  const [error, setError] = useState<string | null>(null);

  const batchCount = Math.max(1, items.length);
  const nonEmptyTitles = useMemo(
    () => items.map((s) => s.trim()).filter(Boolean),
    [items],
  );
  const hasRowLinks = useMemo(
    () => linksByRow.some((list) => list.length > 0),
    [linksByRow],
  );
  const overlayOpen = clientsOpen || scheduleOpen;

  const onItemsChange = useCallback((next: string[]) => {
    setError(null);
    const safe = next.length > 0 ? next : [""];
    setItems(safe);
    setLinksByRow((prev) => {
      if (prev.length === safe.length) return prev;
      if (safe.length > prev.length) {
        return [...prev, ...Array.from({ length: safe.length - prev.length }, () => [])];
      }
      return prev.slice(0, safe.length);
    });
  }, []);

  const onRowLinksChange = useCallback((index: number, nextLinks: TaskLink[]) => {
    setError(null);
    setLinksByRow((prev) => {
      const length = Math.max(prev.length, index + 1);
      const next = Array.from({ length }, (_, i) => prev[i] ?? []);
      next[index] = nextLinks;
      return next;
    });
  }, []);

  const onRemoveRow = useCallback((index: number) => {
    setLinksByRow((prev) => {
      if (prev.length <= 1) return [[]];
      return prev.filter((_, i) => i !== index);
    });
  }, []);

  const onBatchCountChange = useCallback((count: number) => {
    const nextCount = Math.max(1, Math.min(50, count));
    setItems((prev) => {
      if (nextCount === prev.length) return prev;
      if (nextCount > prev.length) {
        return [...prev, ...Array.from({ length: nextCount - prev.length }, () => "")];
      }
      return prev.slice(0, nextCount);
    });
    setLinksByRow((prev) => {
      if (nextCount === prev.length) return prev;
      if (nextCount > prev.length) {
        return [...prev, ...Array.from({ length: nextCount - prev.length }, () => [])];
      }
      return prev.slice(0, nextCount);
    });
  }, []);

  const ingestFiles = useCallback(async (files: File[]) => {
    const first = files.find((f) => f.size > 0);
    if (!first) return;
    setError(null);
    try {
      const text = await first.text();
      const parsed = parseLinesFromText(text);
      if (parsed.length === 0) {
        setError("No task rows found in file");
        return;
      }
      const rows = parsed.slice(0, 50);
      setItems(rows);
      setLinksByRow(rows.map(() => []));
      setLoadedFileLabel(first.name);
    } catch {
      setError("Could not read file");
    }
  }, []);

  const handleSubmit = useCallback(async () => {
    if (nonEmptyTitles.length === 0 || submitting) return;
    setSubmitting(true);
    setSubmittingStatus(
      nonEmptyTitles.length > 1 ? "Reading items and naming task..." : "Saving your task...",
    );
    setError(null);
    const siteIds = selectedSiteIds.map((id) => id.trim()).filter(Boolean);
    const combinedItems = items.flatMap((rawTitle, idx) => {
      const title = rawTitle.trim();
      if (!title) return [];
      const rowLinks = linksByRow[idx] ?? [];
      return [{ title, links: rowLinks.length > 0 ? rowLinks : undefined }];
    });
    try {
      await onCreateCombinedTask(
        {
          items: combinedItems,
          description: notesBrief.trim() || undefined,
          status,
          dueDate: dueDate || undefined,
          wordpressSiteIds: siteIds,
          assigneeIds,
        },
        (stage) => setSubmittingStatus(stage),
      );
      setItems([""]);
      setLinksByRow([[]]);
      setNotesBrief("");
      setLoadedFileLabel(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save task");
    } finally {
      setSubmitting(false);
      setSubmittingStatus("");
    }
  }, [
    assigneeIds,
    dueDate,
    items,
    linksByRow,
    nonEmptyTitles.length,
    notesBrief,
    onCreateCombinedTask,
    selectedSiteIds,
    status,
    submitting,
  ]);

  return {
    dropInstruction: TASK_COMPOSER_DROP_INSTRUCTION,
    writePlaceholder: TASK_COMPOSER_WRITE_PLACEHOLDER,
    items,
    onItemsChange,
    linksByRow,
    onRowLinksChange,
    onRemoveRow,
    hasRowLinks,
    batchCount,
    onBatchCountChange,
    notesBrief,
    setNotesBrief,
    status,
    setStatus,
    dueDate,
    setDueDate,
    selectedSiteIds,
    setSelectedSiteIds,
    assigneeIds,
    setAssigneeIds,
    clientsOpen,
    setClientsOpen,
    scheduleOpen,
    setScheduleOpen,
    overlayOpen,
    loadedFileLabel,
    submitting,
    submittingStatus,
    error,
    nonEmptyTitles,
    members,
    sites,
    ingestFiles,
    handleSubmit,
  };
}
