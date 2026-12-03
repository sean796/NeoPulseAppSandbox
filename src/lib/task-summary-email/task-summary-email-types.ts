/**
 * Weekly Summary Email Studio draft model and local storage helpers.
 */

export type TaskSummaryHighlightTone = "improving" | "declining" | "mixed" | "unclear";

export type TaskSummarySectionId =
  | "executive"
  | "lookingAtNext"
  | "waitingOnYou"
  | "doneThisWeek"
  | "inProgress"
  | "changelog"
  | "seoUpdates"
  | "footer";

export const TASK_SUMMARY_SECTION_ORDER: TaskSummarySectionId[] = [
  "executive",
  "lookingAtNext",
  "waitingOnYou",
  "doneThisWeek",
  "inProgress",
  "changelog",
  "seoUpdates",
  "footer",
];

export type TaskSummaryChangelogSection = {
  heading: string;
  items: string[];
};

export type TaskSummaryChangelogEntry = {
  id: string;
  date: string;
  title: string;
  summary: string;
  highlights: string[];
  sections: TaskSummaryChangelogSection[];
};

export const TASK_SUMMARY_HIGHLIGHT_TONES: {
  id: TaskSummaryHighlightTone;
  label: string;
  border: string;
  badge: string;
  dot: string;
}[] = [
  { id: "improving", label: "Improving", border: "#22c55e", badge: "#166534", dot: "#22c55e" },
  { id: "declining", label: "Declining", border: "#ef4444", badge: "#991b1b", dot: "#ef4444" },
  { id: "mixed", label: "Mixed", border: "#f59e0b", badge: "#92400e", dot: "#f59e0b" },
  { id: "unclear", label: "Unclear", border: "#71717a", badge: "#3f3f46", dot: "#a1a1aa" },
];

export type TaskSummaryListItem = {
  id: string;
  text: string;
  enabled: boolean;
  /** Optional client / Neo Pulse heading. Rendered once above consecutive rows that share it. */
  group?: string;
};

export type TaskSummaryDeliveryDefaults = {
  to: string;
  cc: string;
  bcc: string;
  replyTo: string;
};

export type TaskSummaryEmailDraft = {
  subject: string;
  reportHeading: string;
  dateRangeLabel: string;
  rangeStartIso: string;
  rangeEndIso: string;
  executiveHeadline: string;
  /** One bullet per completed site / SEO outcome. */
  executiveSummary: TaskSummaryListItem[];
  /** Separate one-line Google Search news highlight shown below our work in Executive Summary. */
  executiveGoogleNews: string;
  rollupLine: string;
  lookingAtNext: TaskSummaryListItem[];
  waitingOnYou: TaskSummaryListItem[];
  doneThisWeek: TaskSummaryListItem[];
  inProgress: TaskSummaryListItem[];
  changelogEntries: TaskSummaryChangelogEntry[];
  /** 1 to 3 concise partner-facing Google SEO update bullets written by the summary agent. */
  seoUpdates: TaskSummaryListItem[];
  footerText: string;
  /** When set, send/preview use this full HTML instead of rebuilding from sections. */
  htmlOverride: string;
  sectionOrder: TaskSummarySectionId[];
  sectionEnabled: Record<TaskSummarySectionId, boolean>;
  delivery: TaskSummaryDeliveryDefaults;
};

export type TaskSummarySourceTask = {
  id: string;
  source: "manager";
  title: string;
  description: string;
  status: string;
  siteId: string;
  siteName: string;
  /** All client ids when a Manager task spans multiple sites. */
  siteIds?: string[];
  siteNames?: string[];
  completedAt: string | null;
  dueDate: string | null;
  stepSummary?: string;
};

export type TaskSummarySourcePacket = {
  rangeStartIso: string;
  rangeEndIso: string;
  dateRangeLabel: string;
  completedInPeriod: TaskSummarySourceTask[];
  activeInHand: TaskSummarySourceTask[];
  bySite: Array<{
    siteId: string;
    siteName: string;
    completedInPeriod: TaskSummarySourceTask[];
    activeInHand: TaskSummarySourceTask[];
  }>;
  crossAccount: {
    completedInPeriod: TaskSummarySourceTask[];
    activeInHand: TaskSummarySourceTask[];
  };
};

const STORAGE_PREFIX = "neo-pulse.task-summary-email.v1";

export function emptyTaskSummaryDraft(
  rangeStartIso: string,
  rangeEndIso: string,
  dateRangeLabel: string,
  delivery?: Partial<TaskSummaryDeliveryDefaults>,
): TaskSummaryEmailDraft {
  return {
    subject: "Neo Digital Weekly",
    reportHeading: "Neo Digital Weekly",
    dateRangeLabel,
    rangeStartIso,
    rangeEndIso,
    executiveHeadline: "",
    executiveSummary: [],
    executiveGoogleNews: "",
    rollupLine: "",
    lookingAtNext: [],
    waitingOnYou: [],
    doneThisWeek: [],
    inProgress: [],
    changelogEntries: [],
    seoUpdates: [],
    footerText: "Sent from Neo Pulse · Manager → Tasks",
    htmlOverride: "",
    sectionOrder: [...TASK_SUMMARY_SECTION_ORDER],
    sectionEnabled: {
      executive: true,
      lookingAtNext: true,
      waitingOnYou: true,
      doneThisWeek: true,
      inProgress: true,
      changelog: true,
      seoUpdates: true,
      footer: true,
    },
    delivery: {
      to: delivery?.to ?? "",
      cc: delivery?.cc ?? "",
      bcc: delivery?.bcc ?? "",
      replyTo: delivery?.replyTo ?? "",
    },
  };
}

/** Keep saved drafts compatible across section updates. */
export function normalizeTaskSummaryDraft(draft: TaskSummaryEmailDraft): TaskSummaryEmailDraft {
  const sectionEnabled: Record<TaskSummarySectionId, boolean> = {
    executive: draft.sectionEnabled?.executive !== false,
    lookingAtNext: draft.sectionEnabled?.lookingAtNext !== false,
    waitingOnYou: draft.sectionEnabled?.waitingOnYou !== false,
    doneThisWeek: draft.sectionEnabled?.doneThisWeek !== false,
    inProgress: draft.sectionEnabled?.inProgress !== false,
    changelog: draft.sectionEnabled?.changelog !== false,
    seoUpdates: draft.sectionEnabled?.seoUpdates !== false,
    footer: draft.sectionEnabled?.footer !== false,
  };
  let sectionOrder =
    Array.isArray(draft.sectionOrder) && draft.sectionOrder.length > 0
      ? draft.sectionOrder.filter((id): id is TaskSummarySectionId =>
          TASK_SUMMARY_SECTION_ORDER.includes(id),
        )
      : [...TASK_SUMMARY_SECTION_ORDER];
  const insertBefore = (list: TaskSummarySectionId[], item: TaskSummarySectionId, anchor: TaskSummarySectionId) => {
    if (list.includes(item)) return list;
    const idx = list.indexOf(anchor);
    if (idx >= 0) return [...list.slice(0, idx), item, ...list.slice(idx)];
    return [...list, item];
  };
  sectionOrder = insertBefore(sectionOrder, "doneThisWeek", "changelog");
  sectionOrder = insertBefore(sectionOrder, "inProgress", "changelog");
  sectionOrder = insertBefore(sectionOrder, "changelog", "footer");
  sectionOrder = insertBefore(sectionOrder, "seoUpdates", "footer");
  const subjectRaw = (draft.subject ?? "").trim();
  const subjectHead = subjectRaw.split(/[:·|]/)[0]?.trim() || "Neo Digital Weekly";
  const subject = subjectHead.split(/\s+/).filter(Boolean).slice(0, 4).join(" ") || "Neo Digital Weekly";
  const normalizeList = (raw: unknown, prefix: string): TaskSummaryListItem[] => {
    if (!Array.isArray(raw)) return [];
    return raw
      .map((row, index) => {
        if (typeof row === "string") return makeListItem(row, `${prefix}-${index}`);
        if (row && typeof row === "object" && "text" in row) {
          const item = row as Partial<TaskSummaryListItem>;
          const group =
            typeof item.group === "string" && item.group.trim() ? item.group.trim() : undefined;
          return {
            id: String(item.id ?? `${prefix}-${index}`),
            text: String(item.text ?? "").trim(),
            enabled: item.enabled !== false,
            ...(group ? { group } : {}),
          };
        }
        return null;
      })
      .filter((row): row is TaskSummaryListItem => Boolean(row && row.text));
  };
  const rawSummary = (draft as { executiveSummary?: unknown }).executiveSummary;
  const executiveSummary = Array.isArray(rawSummary)
    ? normalizeList(rawSummary, "exec-mig")
    : typeof rawSummary === "string" && rawSummary.trim()
      ? [makeListItem(rawSummary.trim(), "exec-mig-0")]
      : [];
  return {
    ...draft,
    subject,
    reportHeading: "Neo Digital Weekly",
    executiveSummary,
    executiveGoogleNews:
      typeof draft.executiveGoogleNews === "string" ? draft.executiveGoogleNews.trim() : "",
    doneThisWeek: normalizeList(draft.doneThisWeek, "done"),
    inProgress: normalizeList(draft.inProgress, "inprog"),
    htmlOverride: typeof draft.htmlOverride === "string" ? draft.htmlOverride : "",
    changelogEntries: Array.isArray(draft.changelogEntries)
      ? draft.changelogEntries.slice(0, 1)
      : [],
    seoUpdates: normalizeList(draft.seoUpdates, "seo"),
    sectionOrder,
    sectionEnabled,
  };
}

export function makeListItem(
  text: string,
  id?: string,
  group?: string,
): TaskSummaryListItem {
  const cleanGroup = typeof group === "string" ? group.trim() : "";
  return {
    id: id ?? `item-${Math.random().toString(36).slice(2, 10)}`,
    text,
    enabled: true,
    ...(cleanGroup ? { group: cleanGroup } : {}),
  };
}

export type TaskSummaryGroupedRows = {
  group?: string;
  items: TaskSummaryListItem[];
};

/** Merge enabled rows that share the same group label; ungrouped rows keep no heading. */
export function groupTaskSummaryListItems(
  items: TaskSummaryListItem[],
): TaskSummaryGroupedRows[] {
  const enabled = items.filter((item) => item.enabled && item.text.trim());
  const order: string[] = [];
  const buckets = new Map<string, TaskSummaryListItem[]>();
  for (const item of enabled) {
    const key = item.group?.trim() || "";
    if (!buckets.has(key)) {
      order.push(key);
      buckets.set(key, []);
    }
    buckets.get(key)!.push(item);
  }
  return order.map((key) => ({
    ...(key ? { group: key } : {}),
    items: buckets.get(key)!,
  }));
}

export function toneMeta(tone: TaskSummaryHighlightTone) {
  return (
    TASK_SUMMARY_HIGHLIGHT_TONES.find((row) => row.id === tone) ??
    TASK_SUMMARY_HIGHLIGHT_TONES[3]
  );
}

export function loadDeliveryDefaults(teamId: number): TaskSummaryDeliveryDefaults | null {
  if (typeof window === "undefined" || !teamId) return null;
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}.delivery.${teamId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<TaskSummaryDeliveryDefaults>;
    return {
      to: String(parsed.to ?? ""),
      cc: String(parsed.cc ?? ""),
      bcc: String(parsed.bcc ?? ""),
      replyTo: String(parsed.replyTo ?? ""),
    };
  } catch {
    return null;
  }
}

export function saveDeliveryDefaults(
  teamId: number,
  delivery: TaskSummaryDeliveryDefaults,
): void {
  if (typeof window === "undefined" || !teamId) return;
  window.localStorage.setItem(
    `${STORAGE_PREFIX}.delivery.${teamId}`,
    JSON.stringify({
      to: delivery.to.trim(),
      cc: delivery.cc.trim(),
      bcc: delivery.bcc.trim(),
      replyTo: delivery.replyTo.trim(),
    }),
  );
}

export function loadDraftSnapshot(teamId: number): TaskSummaryEmailDraft | null {
  if (typeof window === "undefined" || !teamId) return null;
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}.draft.${teamId}`);
    if (!raw) return null;
    return JSON.parse(raw) as TaskSummaryEmailDraft;
  } catch {
    return null;
  }
}

export function saveDraftSnapshot(teamId: number, draft: TaskSummaryEmailDraft): void {
  if (typeof window === "undefined" || !teamId) return;
  window.localStorage.setItem(`${STORAGE_PREFIX}.draft.${teamId}`, JSON.stringify(draft));
}
