/**
 * Weekly Summary Email Studio draft model and local storage helpers.
 */

export type TaskSummaryHighlightTone = "improving" | "warming" | "neutral" | "declining";
export type TaskSummarySeasonLabel = "Busy season" | "Off season";

export type TaskSummarySectionId =
  | "executive"
  | "weeklyHighlights"
  | "monthlyHighlights"
  | "anomalies"
  | "clientCards"
  | "lookingAtNext"
  | "waitingOnYou"
  | "changelog"
  | "seoUpdates"
  | "footer";

export const TASK_SUMMARY_SECTION_ORDER: TaskSummarySectionId[] = [
  "seoUpdates",
  "weeklyHighlights",
  "monthlyHighlights",
  "anomalies",
  "clientCards",
  "lookingAtNext",
  "waitingOnYou",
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
  { id: "improving", label: "Improving", border: "#22c55e", badge: "#14532d", dot: "#22c55e" },
  { id: "warming", label: "Warming phase", border: "#f59e0b", badge: "#78350f", dot: "#f59e0b" },
  { id: "neutral", label: "Neutral", border: "#64748b", badge: "#1e293b", dot: "#94a3b8" },
  { id: "declining", label: "Declining", border: "#ef4444", badge: "#7f1d1d", dot: "#ef4444" },
];

export type TaskSummaryListItem = {
  id: string;
  text: string;
  enabled: boolean;
  /** Optional clickable document or deliverable URL (e.g. Google Doc handoff report). */
  url?: string;
};

export function normalizeTaskSummaryUrl(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const lower = trimmed.toLowerCase();
  if (!lower.startsWith("https://") && !lower.startsWith("http://")) return undefined;
  return trimmed;
}

/** Structured numbers for graphical client card tiles (last full month GA4 sessions YoY/MoM + AI gauge). */
export type TaskSummaryClientMetrics = {
  sessionsMonthly: number | null;
  sessionsMonthlyPrior: number | null;
  sessionsMonthlyPct: number | null;
  sessions7d: number | null;
  sessions7dPrior?: number | null;
  sessions7dPct?: number | null;
  clicks7d?: number | null;
  clicks7dPrior?: number | null;
  clicks7dPct?: number | null;
  weekLabel?: string;
  priorWeekLabel?: string;
  monthLabel?: string;
  priorMonthLabel?: string;
  comparison?: "yoy" | "mom";
  addedDate?: string | null;
  warmingPhase?: boolean;
  seasonLabel?: TaskSummarySeasonLabel | null;
  aiVisibilityPct: number | null;
  aiVisibilityDelta: number | null;
  aiSentimentScore?: number | null;
};

/** Compact top card per client: metrics and Done tasks from server/packet; prose from the agent. */
export type TaskSummaryClientCard = {
  id: string;
  siteId: string;
  /** Canonical site URL used for GSC page and query lookups. */
  siteUrl?: string;
  name: string;
  tone: TaskSummaryHighlightTone;
  subtitle: string;
  /** Numeric website + AI visibility snapshot used to draw visual comparison bars and gauges. */
  metrics: TaskSummaryClientMetrics;
  /** Completed Manager tasks and audit runs for this site. Empty when none. */
  doneTasks: TaskSummaryListItem[];
  /** Open/queued Manager tasks for this site (todo / in_progress). Empty when none. */
  openTasks?: TaskSummaryListItem[];
  callout: string;
  enabled: boolean;
};

export type TaskSummaryDeliveryDefaults = {
  to: string;
  cc: string;
  bcc: string;
  replyTo: string;
};

export const DEFAULT_PULSE_HUB_CTA_URL = "https://pulse.neodigital.ca";
export const DEFAULT_FINGER_ON_THE_PULSE_HERO_URL =
  "https://neo-pulse-static.onrender.com/email/finger-on-the-pulse-hero.png";
export const DEFAULT_GOOGLE_DOCS_ICON_URL =
  "https://neo-pulse-static.onrender.com/email/google-docs-icon.png";

export function isGoogleDocUrl(url: string): boolean {
  const lower = url.toLowerCase();
  return lower.includes("docs.google.com") || lower.includes("drive.google.com");
}

/** Strip redundant leading "<Client Name>:" / "<Client Name> -" prefix when shown inside that client's card. */
export function stripClientNamePrefix(text: string, clientName: string): string {
  const trimmed = text.trim();
  const name = clientName.trim();
  if (!trimmed || !name) return trimmed;
  if (!trimmed.toLowerCase().startsWith(name.toLowerCase())) return trimmed;
  const trimmedRest = trimmed.slice(name.length).trimStart();
  if (trimmedRest.startsWith(":") || trimmedRest.startsWith("-") || trimmedRest.startsWith("|")) {
    const cleaned = trimmedRest.slice(1).trim();
    if (cleaned) return cleaned;
  }
  return trimmed;
}

export type TaskSummaryEmailDraft = {
  subject: string;
  reportHeading: string;
  dateRangeLabel: string;
  rangeStartIso: string;
  rangeEndIso: string;
  hubCtaUrl?: string;
  heroImageUrl?: string;
  executiveHeadline: string;
  /** One bullet per completed site / SEO outcome. */
  executiveSummary: TaskSummaryListItem[];
  /** Linked hand-off documents for completed tasks not attached to a specific client card (e.g. NEO Pulse). */
  executiveDocs?: TaskSummaryListItem[];
  /** Separate one-line Google Search news highlight shown below our work in Executive Summary. */
  executiveGoogleNews: string;
  rollupLine: string;
  weeklyHighlights: TaskSummaryListItem[];
  monthlyHighlights: TaskSummaryListItem[];
  /** Empty when nothing is anomalous; the section is then left out of the email. */
  anomalies: TaskSummaryListItem[];
  clientCards: TaskSummaryClientCard[];
  lookingAtNext: TaskSummaryListItem[];
  waitingOnYou: TaskSummaryListItem[];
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
  source: "manager" | "agent_run";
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
  /** Structured links attached to the task (Google Docs, sheets, live URLs). */
  links?: Array<{ url: string; label?: string }>;
  /** Primary document or deliverable URL for direct linking in the summary email. */
  docUrl?: string;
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
    subject: "Finger On The Pulse",
    reportHeading: "Finger On The Pulse",
    dateRangeLabel,
    rangeStartIso,
    rangeEndIso,
    hubCtaUrl: DEFAULT_PULSE_HUB_CTA_URL,
    heroImageUrl: DEFAULT_FINGER_ON_THE_PULSE_HERO_URL,
    executiveHeadline: "",
    executiveSummary: [],
    executiveDocs: [],
    executiveGoogleNews: "",
    rollupLine: "",
    weeklyHighlights: [],
    monthlyHighlights: [],
    anomalies: [],
    clientCards: [],
    lookingAtNext: [],
    waitingOnYou: [],
    changelogEntries: [],
    seoUpdates: [],
    footerText: "Sent from Neo Pulse · Manager → Tasks",
    htmlOverride: "",
    sectionOrder: [...TASK_SUMMARY_SECTION_ORDER],
    sectionEnabled: {
      executive: true,
      weeklyHighlights: true,
      monthlyHighlights: true,
      anomalies: true,
      clientCards: true,
      lookingAtNext: true,
      waitingOnYou: true,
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
    weeklyHighlights: draft.sectionEnabled?.weeklyHighlights !== false,
    monthlyHighlights: draft.sectionEnabled?.monthlyHighlights !== false,
    anomalies: draft.sectionEnabled?.anomalies !== false,
    clientCards: draft.sectionEnabled?.clientCards !== false,
    lookingAtNext: draft.sectionEnabled?.lookingAtNext !== false,
    waitingOnYou: draft.sectionEnabled?.waitingOnYou !== false,
    changelog: draft.sectionEnabled?.changelog !== false,
    seoUpdates: draft.sectionEnabled?.seoUpdates !== false,
    footer: draft.sectionEnabled?.footer !== false,
  };
  let sectionOrder =
    Array.isArray(draft.sectionOrder) && draft.sectionOrder.length > 0
      ? draft.sectionOrder.filter(
          (id): id is TaskSummarySectionId =>
            id !== "executive" && TASK_SUMMARY_SECTION_ORDER.includes(id),
        )
      : [...TASK_SUMMARY_SECTION_ORDER];
  const insertBefore = (list: TaskSummarySectionId[], item: TaskSummarySectionId, anchor: TaskSummarySectionId) => {
    if (list.includes(item)) return list;
    const idx = list.indexOf(anchor);
    if (idx >= 0) return [...list.slice(0, idx), item, ...list.slice(idx)];
    return [...list, item];
  };
  // Always keep Google News (seoUpdates) at the very top of the newsletter.
  sectionOrder = ["seoUpdates", ...sectionOrder.filter((id) => id !== "seoUpdates")];
  sectionOrder = insertBefore(sectionOrder, "weeklyHighlights", "lookingAtNext");
  sectionOrder = insertBefore(sectionOrder, "monthlyHighlights", "lookingAtNext");
  sectionOrder = insertBefore(sectionOrder, "anomalies", "lookingAtNext");
  sectionOrder = insertBefore(sectionOrder, "clientCards", "lookingAtNext");
  sectionOrder = insertBefore(sectionOrder, "changelog", "footer");
  const subjectRaw = (draft.subject ?? "").trim();
  const subjectHead = subjectRaw.split(/[:·|]/)[0]?.trim() || "Finger On The Pulse";
  const subject =
    subjectHead.split(/\s+/).filter(Boolean).slice(0, 5).join(" ") || "Finger On The Pulse";
  const normalizeList = (raw: unknown, prefix: string): TaskSummaryListItem[] => {
    if (!Array.isArray(raw)) return [];
    return raw
      .map((row, index) => {
        if (typeof row === "string") return makeListItem(row, `${prefix}-${index}`);
        if (row && typeof row === "object" && "text" in row) {
          const item = row as Partial<TaskSummaryListItem>;
          const url = normalizeTaskSummaryUrl(item.url);
          return {
            id: String(item.id ?? `${prefix}-${index}`),
            text: String(item.text ?? "").trim(),
            enabled: item.enabled !== false,
            ...(url ? { url } : {}),
          };
        }
        return null;
      })
      .filter((row): row is TaskSummaryListItem => Boolean(row && row.text));
  };
  const { doneThisWeek: _done, inProgress: _inProgress, ...current } = draft as TaskSummaryEmailDraft & {
    doneThisWeek?: unknown;
    inProgress?: unknown;
  };
  return {
    ...current,
    subject,
    reportHeading: "Finger On The Pulse",
    hubCtaUrl:
      typeof draft.hubCtaUrl === "string" && draft.hubCtaUrl.trim()
        ? draft.hubCtaUrl.trim()
        : DEFAULT_PULSE_HUB_CTA_URL,
    heroImageUrl:
      typeof draft.heroImageUrl === "string" && draft.heroImageUrl.trim()
        ? draft.heroImageUrl.trim()
        : DEFAULT_FINGER_ON_THE_PULSE_HERO_URL,
    executiveHeadline: "",
    executiveSummary: [],
    executiveDocs: [],
    executiveGoogleNews: "",
    weeklyHighlights: normalizeList(draft.weeklyHighlights, "week"),
    monthlyHighlights: normalizeList(draft.monthlyHighlights, "month"),
    anomalies: normalizeList(draft.anomalies, "anomaly"),
    clientCards: normalizeClientCards(draft.clientCards),
    htmlOverride: typeof draft.htmlOverride === "string" ? draft.htmlOverride : "",
    changelogEntries: Array.isArray(draft.changelogEntries)
      ? draft.changelogEntries.slice(0, 1)
      : [],
    seoUpdates: normalizeList(draft.seoUpdates, "seo"),
    sectionOrder,
    sectionEnabled,
  };
}

const EMPTY_CARD_METRICS: TaskSummaryClientMetrics = {
  sessionsMonthly: null,
  sessionsMonthlyPrior: null,
  sessionsMonthlyPct: null,
  sessions7d: null,
  sessions7dPrior: null,
  sessions7dPct: null,
  clicks7d: null,
  clicks7dPrior: null,
  clicks7dPct: null,
  aiVisibilityPct: null,
  aiVisibilityDelta: null,
  aiSentimentScore: null,
};

function finiteOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** Drop legacy lines/unclear tones; keep structured numeric metrics and Done tasks when present. */
function normalizeClientCards(raw: unknown): TaskSummaryClientCard[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((row, index) => {
      if (!row || typeof row !== "object") return null;
      const card = row as Partial<TaskSummaryClientCard> & { tone?: string };
      const siteId = String(card.siteId ?? "").trim();
      const name = String(card.name ?? "").trim();
      if (!siteId || !name) return null;
      const tone: TaskSummaryHighlightTone =
        card.tone === "improving" || card.tone === "warming" || card.tone === "declining"
          ? card.tone
          : "neutral";
      const m =
        card.metrics && typeof card.metrics === "object"
          ? (card.metrics as Partial<TaskSummaryClientMetrics> & {
              clicks30d?: unknown;
              clicks30dPrior?: unknown;
              clicks30dPct?: unknown;
              clicks7d?: unknown;
            })
          : null;
      const metrics: TaskSummaryClientMetrics = m
        ? {
            sessionsMonthly: finiteOrNull(m.sessionsMonthly ?? m.clicks30d),
            sessionsMonthlyPrior: finiteOrNull(m.sessionsMonthlyPrior ?? m.clicks30dPrior),
            sessionsMonthlyPct: finiteOrNull(m.sessionsMonthlyPct ?? m.clicks30dPct),
            sessions7d: finiteOrNull(m.sessions7d),
            sessions7dPrior: finiteOrNull(m.sessions7dPrior),
            sessions7dPct: finiteOrNull(m.sessions7dPct),
            clicks7d: finiteOrNull(m.clicks7d),
            clicks7dPrior: finiteOrNull(m.clicks7dPrior),
            clicks7dPct: finiteOrNull(m.clicks7dPct),
            weekLabel: typeof m.weekLabel === "string" ? m.weekLabel.trim() : undefined,
            priorWeekLabel:
              typeof m.priorWeekLabel === "string" ? m.priorWeekLabel.trim() : undefined,
            monthLabel: typeof m.monthLabel === "string" ? m.monthLabel.trim() : undefined,
            priorMonthLabel:
              typeof m.priorMonthLabel === "string" ? m.priorMonthLabel.trim() : undefined,
            comparison: m.comparison === "yoy" || m.comparison === "mom" ? m.comparison : undefined,
            addedDate: typeof m.addedDate === "string" ? m.addedDate.trim() || null : null,
            warmingPhase: Boolean(m.warmingPhase),
            seasonLabel:
              m.seasonLabel === "Busy season" || m.seasonLabel === "Off season"
                ? m.seasonLabel
                : null,
            aiVisibilityPct: finiteOrNull(m.aiVisibilityPct),
            aiVisibilityDelta: finiteOrNull(m.aiVisibilityDelta),
            aiSentimentScore: finiteOrNull(m.aiSentimentScore),
          }
        : { ...EMPTY_CARD_METRICS };
      const normalizeCardTasks = (list: unknown, prefix: string): TaskSummaryListItem[] =>
        Array.isArray(list)
          ? list
              .map((task, taskIndex) => {
                if (typeof task === "string") return makeListItem(task, `${prefix}-${taskIndex}`);
                if (task && typeof task === "object" && "text" in task) {
                  const item = task as Partial<TaskSummaryListItem>;
                  const text = String(item.text ?? "").trim();
                  if (!text) return null;
                  const url = normalizeTaskSummaryUrl(item.url);
                  return {
                    id: String(item.id ?? `${prefix}-${taskIndex}`),
                    text,
                    enabled: item.enabled !== false,
                    ...(url ? { url } : {}),
                  };
                }
                return null;
              })
              .filter((task): task is TaskSummaryListItem => Boolean(task))
          : [];
      const doneTasks = normalizeCardTasks(card.doneTasks, "done");
      const openTasks = normalizeCardTasks(card.openTasks, "open");
      return {
        id: String(card.id ?? `client-${siteId || index}`),
        siteId,
        name,
        tone,
        subtitle: String(card.subtitle ?? "").trim(),
        metrics,
        doneTasks,
        openTasks,
        callout: String(card.callout ?? "").trim(),
        enabled: card.enabled !== false,
      };
    })
    .filter((card): card is TaskSummaryClientCard => Boolean(card));
}

export function makeListItem(text: string, id?: string, url?: string): TaskSummaryListItem {
  const safeUrl = normalizeTaskSummaryUrl(url);
  return {
    id: id ?? `item-${Math.random().toString(36).slice(2, 10)}`,
    text,
    enabled: true,
    ...(safeUrl ? { url: safeUrl } : {}),
  };
}

export function toneMeta(tone: TaskSummaryHighlightTone) {
  return (
    TASK_SUMMARY_HIGHLIGHT_TONES.find((row) => row.id === tone) ??
    TASK_SUMMARY_HIGHLIGHT_TONES.find((row) => row.id === "neutral")!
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
