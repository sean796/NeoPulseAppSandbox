/**
 * Convert Manager Tasks into summary source packets and baseline drafts.
 */

import type { TaskLink, TeamTask } from "@/lib/tasks-types";
import { taskSiteIds } from "@/lib/tasks-filter";
import {
  emptyTaskSummaryDraft,
  makeListItem,
  normalizeTaskSummaryUrl,
  stripClientNamePrefix,
  type TaskSummaryDeliveryDefaults,
  type TaskSummaryEmailDraft,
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

/** Prefer Exact Before/After + Fix Brief (new proof / new scores). Never treat Money Pages AISEO Audit scorecards as primary. */
const PREFERRED_DOC_LABEL_HINTS = [
  "before and after",
  "changes log",
  "fix brief",
  "hand-off",
  "handoff",
];

const OLD_SCORECARD_DOC_LABEL_HINTS = [
  "money pages aiseo audit",
  "money-page aiseo audit",
  "money page aiseo audit",
  "money-pages aiseo audit",
];

/** Extract the first Google Docs or Drive URL embedded inside free text (task description or note). */
export function extractGoogleDocUrlFromText(text?: string | null): string | undefined {
  const raw = (text ?? "").trim();
  if (!raw) return undefined;
  const lower = raw.toLowerCase();
  if (!lower.includes("docs.google.com") && !lower.includes("drive.google.com")) {
    return undefined;
  }
  const tokens = raw.split(/[\s<>"'()[\]]+/);
  let driveFallback: string | undefined;
  for (const token of tokens) {
    const cleaned = token.replace(/[.,;:!?]+$/, "");
    const normalized = normalizeTaskSummaryUrl(cleaned);
    if (!normalized) continue;
    const normLower = normalized.toLowerCase();
    if (normLower.includes("docs.google.com")) return normalized;
    if (!driveFallback && normLower.includes("drive.google.com")) {
      driveFallback = normalized;
    }
  }
  return driveFallback;
}

/** Pick the primary document/deliverable URL from task links (labeled Google Docs first, then any Docs, Drive, first link). */
export function primaryTaskDocumentUrl(
  links?: Array<{ url?: string; label?: string }> | null,
): string | undefined {
  if (!Array.isArray(links) || links.length === 0) return undefined;
  const valid: Array<{ url: string; label: string }> = [];
  for (const entry of links) {
    const url = normalizeTaskSummaryUrl(entry?.url);
    if (!url) continue;
    const label = typeof entry?.label === "string" ? entry.label.trim().toLowerCase() : "";
    valid.push({ url, label });
  }
  if (valid.length === 0) return undefined;
  const isOldScorecard = (label: string) =>
    OLD_SCORECARD_DOC_LABEL_HINTS.some((hint) => label.includes(hint));
  const preferredDoc = valid.find(
    (entry) =>
      entry.url.toLowerCase().includes("docs.google.com") &&
      !isOldScorecard(entry.label) &&
      PREFERRED_DOC_LABEL_HINTS.some((hint) => entry.label.includes(hint)),
  );
  if (preferredDoc) return preferredDoc.url;
  const doc = valid.find(
    (entry) =>
      entry.url.toLowerCase().includes("docs.google.com") && !isOldScorecard(entry.label),
  );
  if (doc) return doc.url;
  const drive = valid.find((entry) => entry.url.toLowerCase().includes("drive.google.com"));
  if (drive) return drive.url;
  return valid[0]!.url;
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
  const description = task.description?.trim() || "";
  const docUrl = primaryTaskDocumentUrl(links) ?? extractGoogleDocUrlFromText(description);
  return {
    id: `manager-${task.id}`,
    source: "manager",
    title: task.title?.trim() || `Task #${task.id}`,
    description,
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

  draft.subject = "Neo Digital Weekly";
  draft.reportHeading = "Neo Digital Weekly";
  draft.rollupLine = "";
  draft.executiveHeadline = "";
  draft.executiveSummary = [];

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
    ? attachTasksToCards(baselineClientCards(args.metrics), packet)
    : [];
  draft.executiveDocs = [];

  return draft;
}

const MAX_DONE_PER_CARD = 20;
const MAX_OPEN_PER_CARD = 10;

function taskMatchesClientCard(
  task: TaskSummarySourceTask,
  cardSiteId: string,
  cardNameLower: string,
): boolean {
  const ids = task.siteIds?.length ? task.siteIds : task.siteId ? [task.siteId] : [];
  if (ids.includes(cardSiteId)) return true;

  const names = task.siteNames?.length ? task.siteNames : task.siteName ? [task.siteName] : [];
  if (cardNameLower && names.some((name) => name.trim().toLowerCase() === cardNameLower)) {
    return true;
  }

  if (ids.length === 0 && cardNameLower) {
    const titleLower = task.title.trim().toLowerCase();
    if (titleLower.startsWith(cardNameLower)) {
      const rest = titleLower.slice(cardNameLower.length).trimStart();
      if (rest.startsWith(":") || rest.startsWith("-") || rest.startsWith("|")) {
        return true;
      }
    }
  }
  return false;
}

function dedupeCardTasks(tasks: TaskSummarySourceTask[]): TaskSummarySourceTask[] {
  const seen = new Set<string>();
  const out: TaskSummarySourceTask[] = [];
  for (const task of tasks) {
    if (seen.has(task.id)) continue;
    seen.add(task.id);
    out.push(task);
  }
  return out;
}

function resolveTaskUrl(task: TaskSummarySourceTask): string | undefined {
  return (
    normalizeTaskSummaryUrl(task.docUrl) ??
    primaryTaskDocumentUrl(task.links) ??
    extractGoogleDocUrlFromText(task.description)
  );
}

/** Put each site's completed tasks, audit runs, and open/queued tasks on the matching client card. */
function attachTasksToCards(
  cards: ReturnType<typeof baselineClientCards>,
  packet: TaskSummarySourcePacket,
) {
  return cards.map((card) => {
    const cardNameLower = card.name.trim().toLowerCase();
    const completed = dedupeCardTasks(
      packet.completedInPeriod.filter((task) =>
        taskMatchesClientCard(task, card.siteId, cardNameLower),
      ),
    );
    const active = dedupeCardTasks(
      packet.activeInHand.filter((task) =>
        taskMatchesClientCard(task, card.siteId, cardNameLower),
      ),
    );
    return {
      ...card,
      doneTasks: completed.slice(0, MAX_DONE_PER_CARD).map((task) => {
        const url = resolveTaskUrl(task);
        const label = stripClientNamePrefix(task.title.trim() || "Untitled task", card.name);
        return makeListItem(label, `done-${card.siteId}-${task.id}`, url);
      }),
      openTasks: active.slice(0, MAX_OPEN_PER_CARD).map((task) => {
        const url = resolveTaskUrl(task);
        const base = stripClientNamePrefix(task.title.trim() || "Untitled task", card.name);
        const due = formatDueDateLabel(task.dueDate);
        const label = due ? `${base} (Due ${due})` : base;
        return makeListItem(label, `open-${card.siteId}-${task.id}`, url);
      }),
    };
  });
}
