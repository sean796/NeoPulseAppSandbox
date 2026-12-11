/**
 * Convert Manager Tasks into summary source packets and baseline drafts.
 */

import type { TaskLink, TeamTask } from "@/lib/tasks-types";
import { taskSiteIds } from "@/lib/tasks-filter";
import {
  emptyTaskSummaryDraft,
  makeListItem,
  normalizeTaskSummaryUrl,
  type TaskSummaryDeliveryDefaults,
  type TaskSummaryEmailDraft,
  type TaskSummaryListItem,
  type TaskSummarySourcePacket,
  type TaskSummarySourceTask,
} from "@/lib/task-summary-email/task-summary-email-types";
import {
  baselineClientCards,
  type WeeklySummaryMetrics,
} from "@/lib/task-summary-email/task-summary-email-metrics";

function isoDay(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

function parseDay(value: string | null | undefined): string | null {
  const raw = (value ?? "").trim();
  if (!raw) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
  const ms = Date.parse(raw);
  if (Number.isNaN(ms)) return null;
  return isoDay(ms);
}

function inRange(day: string | null, startIso: string, endIso: string): boolean {
  if (!day) return false;
  return day >= startIso && day <= endIso;
}

function formatRangeLabel(startIso: string, endIso: string): string {
  const start = new Date(`${startIso}T00:00:00Z`);
  const end = new Date(`${endIso}T00:00:00Z`);
  const opts: Intl.DateTimeFormatOptions = {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  };
  return `${start.toLocaleDateString("en-US", opts)} – ${end.toLocaleDateString("en-US", opts)}`;
}

export function defaultSummaryRange(now = new Date()): {
  rangeStartIso: string;
  rangeEndIso: string;
  dateRangeLabel: string;
} {
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - 6);
  const rangeStartIso = start.toISOString().slice(0, 10);
  const rangeEndIso = end.toISOString().slice(0, 10);
  return {
    rangeStartIso,
    rangeEndIso,
    dateRangeLabel: formatRangeLabel(rangeStartIso, rangeEndIso),
  };
}

function siteNameFor(
  siteId: string | undefined,
  siteNameById?: Map<string, string>,
): string {
  const id = (siteId ?? "").trim();
  if (!id) return "Across accounts";
  return siteNameById?.get(id) ?? id;
}

/** Pick the primary document/deliverable URL from task links (Google Docs first, then Drive, then first link). */
export function primaryTaskDocumentUrl(
  links?: Array<{ url?: string; label?: string }> | null,
): string | undefined {
  if (!Array.isArray(links) || links.length === 0) return undefined;
  const valid: string[] = [];
  for (const entry of links) {
    const url = normalizeTaskSummaryUrl(entry?.url);
    if (url) valid.push(url);
  }
  if (valid.length === 0) return undefined;
  const doc = valid.find((url) => url.toLowerCase().includes("docs.google.com"));
  if (doc) return doc;
  const drive = valid.find((url) => url.toLowerCase().includes("drive.google.com"));
  if (drive) return drive;
  return valid[0];
}

function sanitizeTaskLinks(links?: TaskLink[] | null): TaskLink[] {
  if (!Array.isArray(links)) return [];
  const out: TaskLink[] = [];
  for (const entry of links) {
    const url = normalizeTaskSummaryUrl(entry?.url);
    if (!url) continue;
    const label = typeof entry?.label === "string" ? entry.label.trim() : "";
    out.push(label ? { url, label } : { url });
  }
  return out;
}

function fromManagerTask(
  task: TeamTask,
  siteNameById?: Map<string, string>,
): TaskSummarySourceTask {
  const ids = taskSiteIds(task);
  const names = ids.map((id) => siteNameFor(id, siteNameById));
  const primaryId = ids[0] ?? "";
  const links = sanitizeTaskLinks(task.links);
  const docUrl = primaryTaskDocumentUrl(links);
  return {
    id: `manager-${task.id}`,
    source: "manager",
    title: task.title?.trim() || `Task #${task.id}`,
    description: task.description?.trim() || "",
    status: task.status,
    siteId: primaryId,
    siteName: siteNameFor(primaryId, siteNameById),
    siteIds: ids,
    siteNames: names,
    completedAt: parseDay(task.completedAt),
    dueDate: parseDay(task.dueDate),
    ...(links.length > 0 ? { links } : {}),
    ...(docUrl ? { docUrl } : {}),
  };
}

/** Convert Manager DB tasks into summary source rows (single task source). */
export function managerTasksToSummaryTasks(
  managerTasks: TeamTask[],
  siteNameById?: Map<string, string>,
): TaskSummarySourceTask[] {
  return managerTasks.map((task) => fromManagerTask(task, siteNameById));
}

export function buildTaskSummarySourcePacket(args: {
  managerTasks: TeamTask[];
  rangeStartIso: string;
  rangeEndIso: string;
  siteNameById?: Map<string, string>;
}): TaskSummarySourcePacket {
  const merged = managerTasksToSummaryTasks(args.managerTasks, args.siteNameById);

  const completedInPeriod = merged.filter(
    (task) =>
      task.status === "done" &&
      inRange(task.completedAt, args.rangeStartIso, args.rangeEndIso),
  );

  const activeInHand = merged.filter(
    (task) => task.status === "todo" || task.status === "in_progress",
  );

  return packetFromBuckets({
    rangeStartIso: args.rangeStartIso,
    rangeEndIso: args.rangeEndIso,
    completedInPeriod,
    activeInHand,
  });
}

function taskBelongsToSite(task: TaskSummarySourceTask, siteId: string): boolean {
  const ids = task.siteIds?.length ? task.siteIds : task.siteId ? [task.siteId] : [];
  return ids.includes(siteId);
}

function packetFromBuckets(args: {
  rangeStartIso: string;
  rangeEndIso: string;
  completedInPeriod: TaskSummarySourceTask[];
  activeInHand: TaskSummarySourceTask[];
}): TaskSummarySourcePacket {
  const siteKeys = new Map<string, { siteId: string; siteName: string }>();
  for (const task of [...args.completedInPeriod, ...args.activeInHand]) {
    const ids = task.siteIds?.length ? task.siteIds : task.siteId ? [task.siteId] : [];
    if (ids.length === 0) {
      if (!siteKeys.has("__none__")) {
        siteKeys.set("__none__", { siteId: "", siteName: task.siteName || "Across accounts" });
      }
      continue;
    }
    for (let i = 0; i < ids.length; i += 1) {
      const id = ids[i]!;
      if (siteKeys.has(id)) continue;
      const name =
        task.siteNames?.[i] ??
        (id === task.siteId ? task.siteName : id);
      siteKeys.set(id, { siteId: id, siteName: name });
    }
  }

  const bySite = [...siteKeys.entries()]
    .filter(([key]) => key !== "__none__")
    .map(([key, meta]) => ({
      siteId: meta.siteId,
      siteName: meta.siteName,
      completedInPeriod: args.completedInPeriod.filter((t) => taskBelongsToSite(t, key)),
      activeInHand: args.activeInHand.filter((t) => taskBelongsToSite(t, key)),
    }))
    .sort((a, b) => a.siteName.localeCompare(b.siteName));

  return {
    rangeStartIso: args.rangeStartIso,
    rangeEndIso: args.rangeEndIso,
    dateRangeLabel: formatRangeLabel(args.rangeStartIso, args.rangeEndIso),
    completedInPeriod: args.completedInPeriod,
    activeInHand: args.activeInHand,
    bySite,
    crossAccount: {
      completedInPeriod: args.completedInPeriod.filter((t) => {
        const ids = t.siteIds?.length ? t.siteIds : t.siteId ? [t.siteId] : [];
        return ids.length === 0;
      }),
      activeInHand: args.activeInHand.filter((t) => {
        const ids = t.siteIds?.length ? t.siteIds : t.siteId ? [t.siteId] : [];
        return ids.length === 0;
      }),
    },
  };
}

/**
 * Build a summary packet from explicitly checked tasks.
 * Done tasks always count as completed (even without completedAt).
 */
export function buildTaskSummaryPacketFromSelection(args: {
  selectedTasks: TaskSummarySourceTask[];
  rangeStartIso: string;
  rangeEndIso: string;
}): TaskSummarySourcePacket {
  const completedInPeriod = args.selectedTasks.filter((task) => task.status === "done");
  const activeInHand = args.selectedTasks.filter((task) => task.status !== "done");
  return packetFromBuckets({
    rangeStartIso: args.rangeStartIso,
    rangeEndIso: args.rangeEndIso,
    completedInPeriod,
    activeInHand,
  });
}

function formatDueDateLabel(dueDate: string | null | undefined): string {
  const day = parseDay(dueDate);
  if (!day) return "";
  const parsed = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return day;
  return parsed.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** Deterministic baseline draft before OpenRouter enrichment. */
export function buildBaselineTaskSummaryDraft(args: {
  packet: TaskSummarySourcePacket;
  metrics?: WeeklySummaryMetrics | null;
  delivery?: Partial<TaskSummaryDeliveryDefaults>;
}): TaskSummaryEmailDraft {
  const { packet } = args;
  const draft = emptyTaskSummaryDraft(
    packet.rangeStartIso,
    packet.rangeEndIso,
    packet.dateRangeLabel,
    args.delivery,
  );

  const uniqueCompleted = packet.completedInPeriod.length;
  const uniqueInHand = packet.activeInHand.length;
  draft.subject = "Neo Digital Weekly";
  draft.reportHeading = "Neo Digital Weekly";
  draft.rollupLine = "";
  draft.executiveHeadline =
    uniqueCompleted + uniqueInHand > 0
      ? "Weekly progress across tracked work"
      : "No tasks in this date range yet";
  draft.executiveSummary =
    uniqueCompleted + uniqueInHand > 0
      ? packet.bySite
          .filter((site) => site.completedInPeriod.length > 0)
          .map((site) =>
            makeListItem(
              `${site.siteName}: ${site.completedInPeriod.length} completed.`,
              `exec-base-${site.siteId}`,
            ),
          )
      : [makeListItem("Add completed or in-progress work, then auto-generate.", "exec-empty")];

  draft.lookingAtNext = packet.activeInHand
    .slice(0, 8)
    .map((task) => {
      const due = formatDueDateLabel(task.dueDate);
      const label = due ? `${task.title.trim()} (Due ${due})` : task.title;
      const url = normalizeTaskSummaryUrl(task.docUrl) ?? primaryTaskDocumentUrl(task.links);
      return makeListItem(label, `next-${task.id}`, url);
    });
  draft.waitingOnYou = [];
  draft.clientCards = args.metrics
    ? attachDoneTasksToCards(baselineClientCards(args.metrics), packet)
    : [];
  draft.executiveDocs = collectUnmappedCompletedDocs(draft.clientCards, packet);

  return draft;
}

const MAX_DONE_PER_CARD = 20;

/** Put each site's completed tasks and deduped audit runs on the matching client card. */
function attachDoneTasksToCards(
  cards: ReturnType<typeof baselineClientCards>,
  packet: TaskSummarySourcePacket,
) {
  const bySite = new Map(packet.bySite.map((site) => [site.siteId, site.completedInPeriod]));
  return cards.map((card) => {
    const completed = bySite.get(card.siteId) ?? [];
    return {
      ...card,
      doneTasks: completed.slice(0, MAX_DONE_PER_CARD).map((task) => {
        const url = normalizeTaskSummaryUrl(task.docUrl) ?? primaryTaskDocumentUrl(task.links);
        return makeListItem(task.title.trim() || "Untitled task", `done-${card.siteId}-${task.id}`, url);
      }),
    };
  });
}

/**
 * Completed tasks that carry a document link but are not attached to any client card
 * (for example NEO Pulse internal tasks or cross-account hand-off docs).
 */
function collectUnmappedCompletedDocs(
  cards: ReturnType<typeof baselineClientCards>,
  packet: TaskSummarySourcePacket,
): TaskSummaryListItem[] {
  const cardSiteIds = new Set(cards.map((card) => card.siteId));
  const seenUrls = new Set<string>();
  const out: TaskSummaryListItem[] = [];
  for (const task of packet.completedInPeriod) {
    const url = normalizeTaskSummaryUrl(task.docUrl) ?? primaryTaskDocumentUrl(task.links);
    if (!url || seenUrls.has(url)) continue;
    const taskSites = task.siteIds?.length ? task.siteIds : task.siteId ? [task.siteId] : [];
    const onClientCard = taskSites.some((siteId) => cardSiteIds.has(siteId));
    if (onClientCard) continue;
    seenUrls.add(url);
    const title = task.title.trim() || "Untitled document";
    const label =
      task.siteName && task.siteName !== "Across accounts" && !title.toLowerCase().startsWith(task.siteName.toLowerCase())
        ? `${task.siteName}: ${title}`
        : title;
    out.push(makeListItem(label, `exec-doc-${task.id}`, url));
  }
  return out.slice(0, MAX_DONE_PER_CARD);
}
