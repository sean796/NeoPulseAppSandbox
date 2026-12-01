/**
 * Weekly Summary Email Studio draft model and local storage helpers.
 */

export type TaskSummaryHighlightTone = "improving" | "declining" | "mixed" | "unclear";

export type TaskSummarySectionId =
  | "executive"
  | "lookingAtNext"
  | "waitingOnYou"
  | "siteCards"
  | "acrossAllAccounts"
  | "changelog"
  | "footer";

export const TASK_SUMMARY_SECTION_ORDER: TaskSummarySectionId[] = [
  "executive",
  "lookingAtNext",
  "waitingOnYou",
  "siteCards",
  "acrossAllAccounts",
  "changelog",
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
};

export type TaskSummarySiteCard = {
  id: string;
  siteId: string;
  siteName: string;
  enabled: boolean;
  tone: TaskSummaryHighlightTone;
  statusLabel: string;
  subtitle: string;
  metricLines: string[];
  callout: string;
  inHand: TaskSummaryListItem[];
  doneThisWeek: TaskSummaryListItem[];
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
  rollupLine: string;
  lookingAtNext: TaskSummaryListItem[];
  waitingOnYou: TaskSummaryListItem[];
  siteCards: TaskSummarySiteCard[];
  acrossAllAccounts: TaskSummaryListItem[];
  changelogEntries: TaskSummaryChangelogEntry[];
  footerText: string;
  /** When set, send/preview use this full HTML instead of rebuilding from sections. */
  htmlOverride: string;
  sectionOrder: TaskSummarySectionId[];
  sectionEnabled: Record<TaskSummarySectionId, boolean>;
  delivery: TaskSummaryDeliveryDefaults;
};

export type TaskSummarySourceTask = {
  id: string;
  source: "manager" | "workspace";
  title: string;
  description: string;
  status: string;
  siteId: string;
  siteName: string;
  completedAt: string | null;
  dueDate: string | null;
  syncedTeamTaskId?: number;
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
    rollupLine: "",
    lookingAtNext: [],
    waitingOnYou: [],
    siteCards: [],
    acrossAllAccounts: [],
    changelogEntries: [],
    footerText: "Sent from Neo Pulse · Manager → Tasks",
    htmlOverride: "",
    sectionOrder: [...TASK_SUMMARY_SECTION_ORDER],
    sectionEnabled: {
      executive: true,
      lookingAtNext: true,
      waitingOnYou: true,
      siteCards: true,
      acrossAllAccounts: true,
      changelog: true,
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

/** Keep saved drafts compatible when the changelog section is added. */
export function normalizeTaskSummaryDraft(draft: TaskSummaryEmailDraft): TaskSummaryEmailDraft {
  const sectionEnabled: Record<TaskSummarySectionId, boolean> = {
    executive: draft.sectionEnabled?.executive !== false,
    lookingAtNext: draft.sectionEnabled?.lookingAtNext !== false,
    waitingOnYou: draft.sectionEnabled?.waitingOnYou !== false,
    siteCards: draft.sectionEnabled?.siteCards !== false,
    acrossAllAccounts: draft.sectionEnabled?.acrossAllAccounts !== false,
    changelog: draft.sectionEnabled?.changelog !== false,
    footer: draft.sectionEnabled?.footer !== false,
  };
  let sectionOrder =
    Array.isArray(draft.sectionOrder) && draft.sectionOrder.length > 0
      ? draft.sectionOrder.filter((id): id is TaskSummarySectionId =>
          TASK_SUMMARY_SECTION_ORDER.includes(id),
        )
      : [...TASK_SUMMARY_SECTION_ORDER];
  if (!sectionOrder.includes("changelog")) {
    const footerIdx = sectionOrder.indexOf("footer");
    if (footerIdx >= 0) sectionOrder = [...sectionOrder.slice(0, footerIdx), "changelog", ...sectionOrder.slice(footerIdx)];
    else sectionOrder = [...sectionOrder, "changelog"];
  }
  const subjectRaw = (draft.subject ?? "").trim();
  const subjectHead = subjectRaw.split(/[:·|]/)[0]?.trim() || "Neo Digital Weekly";
  const subject = subjectHead.split(/\s+/).filter(Boolean).slice(0, 4).join(" ") || "Neo Digital Weekly";
  const rawSummary = (draft as { executiveSummary?: unknown }).executiveSummary;
  let executiveSummary: TaskSummaryListItem[] = [];
  if (Array.isArray(rawSummary)) {
    executiveSummary = rawSummary
      .map((row, index) => {
        if (typeof row === "string") return makeListItem(row, `exec-mig-${index}`);
        if (row && typeof row === "object" && "text" in row) {
          const item = row as Partial<TaskSummaryListItem>;
          return {
            id: String(item.id ?? `exec-mig-${index}`),
            text: String(item.text ?? "").trim(),
            enabled: item.enabled !== false,
          };
        }
        return null;
      })
      .filter((row): row is TaskSummaryListItem => Boolean(row && row.text));
  } else if (typeof rawSummary === "string" && rawSummary.trim()) {
    executiveSummary = [makeListItem(rawSummary.trim(), "exec-mig-0")];
  }
  return {
    ...draft,
    subject,
    reportHeading: "Neo Digital Weekly",
    executiveSummary,
    htmlOverride: typeof draft.htmlOverride === "string" ? draft.htmlOverride : "",
    changelogEntries: Array.isArray(draft.changelogEntries) ? draft.changelogEntries : [],
    sectionOrder,
    sectionEnabled,
  };
}

export function makeListItem(text: string, id?: string): TaskSummaryListItem {
  return {
    id: id ?? `item-${Math.random().toString(36).slice(2, 10)}`,
    text,
    enabled: true,
  };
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
