import { factoryUserDesign, type DesignDocument } from "@/lib/design-surface/design-surface-catalog";
import type { PortfolioToneCounts } from "@/lib/task-summary-email/task-summary-email-card-html";
import type { TaskSummaryClientCard, TaskSummaryHighlightTone } from "@/lib/task-summary-email/task-summary-email-types";

export const STATUS_CSS_VAR: Record<TaskSummaryHighlightTone, string> = {
  improving: "var(--app-status-improving)",
  warming: "var(--app-status-warming)",
  neutral: "var(--app-status-neutral)",
  declining: "var(--app-status-declining)",
};

export function statusUiColor(tone: TaskSummaryHighlightTone): string {
  return STATUS_CSS_VAR[tone];
}

/** Declining and behind only. Measuring and on track do not count. */
export function siteNeedsAttention(tone: TaskSummaryHighlightTone | null): boolean {
  return tone === "declining" || tone === "warming";
}

export function portfolioNeedHeadline(counts: PortfolioToneCounts): string {
  const need = counts.declining + counts.warming;
  return `${need} site${need === 1 ? "" : "s"} need you this week`;
}

export function portfolioCountsLine(counts: PortfolioToneCounts): string {
  return `${counts.declining} declining, ${counts.warming} behind, ${counts.neutral} measuring, ${counts.improving} on track`;
}

export function portfolioSentence(counts: PortfolioToneCounts, briefHeadline?: string | null): string {
  const fromBrief = briefHeadline?.trim();
  if (fromBrief) return fromBrief;
  const mood = counts.improving >= counts.declining ? "positive" : "under pressure";
  return `Portfolio momentum is ${mood} with ${counts.improving} improving, ${counts.warming} behind, ${counts.declining} declining, and ${counts.neutral} measuring.`;
}

export function biggestDropCard(cards: TaskSummaryClientCard[]): TaskSummaryClientCard | null {
  let worst: TaskSummaryClientCard | null = null;
  let worstPct = 0;
  for (const card of cards) {
    const pct = card.metrics.sessionsMonthlyPct;
    if (typeof pct !== "number") continue;
    if (!worst || pct < worstPct) {
      worst = card;
      worstPct = pct;
    }
  }
  return worst;
}

export function firstPrioritySite(cards: TaskSummaryClientCard[]): TaskSummaryClientCard | null {
  const rank: Record<string, number> = { declining: 0, warming: 1, neutral: 2, improving: 3 };
  let pick: TaskSummaryClientCard | null = null;
  for (const card of cards) {
    if (!pick || (rank[card.tone] ?? 9) < (rank[pick.tone] ?? 9)) pick = card;
  }
  return pick;
}

export function formatDeltaPct(value: number | null | undefined, noun: string): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return `No ${noun} change yet`;
  const rounded = Math.round(value);
  const sign = rounded > 0 ? "+" : "";
  return `${sign}${rounded}% ${noun}`;
}

/**
 * Fix copy for one site. Never uses another site's action line.
 * Prefers that site's own fix title, then an action that names the site, then the site's callout,
 * then the first enabled open task, then the generic fallback.
 */
export function fixForSameSite(args: {
  siteName?: string | null;
  siteFixTitle?: string | null;
  immediateActions?: readonly string[] | null;
  cardCallout?: string | null;
  openTasks?: TaskSummaryClientCard["openTasks"];
  fallback: string;
}): string {
  const titled = args.siteFixTitle?.trim();
  if (titled) return titled;
  const name = args.siteName?.trim();
  if (name && args.immediateActions) {
    const prefix = `${name}:`.toLowerCase();
    const line = args.immediateActions.find((row) => row.trim().toLowerCase().startsWith(prefix));
    if (line?.trim()) return line.trim();
  }
  const callout = args.cardCallout?.trim();
  if (callout) return callout;
  const task = args.openTasks?.find((row) => row.enabled && row.text.trim());
  if (task) return task.text.trim();
  return args.fallback;
}

/** Site name and subtitle. The separator is omitted when the subtitle is empty. */
export function heroSiteContext(name: string, subtitle?: string | null): string {
  const detail = subtitle?.trim() ?? "";
  if (!detail) return name;
  return `${name} · ${detail}`;
}

export type SpotlightDirection = "up" | "down" | "flat";

export function spotlightNumber(pct: number | null | undefined): { value: string; direction: SpotlightDirection } {
  if (typeof pct !== "number" || !Number.isFinite(pct)) return { value: "—", direction: "flat" };
  const rounded = Math.round(pct);
  if (rounded > 0) return { value: `+${rounded}%`, direction: "up" };
  if (rounded < 0) return { value: `${rounded}%`, direction: "down" };
  return { value: "0%", direction: "flat" };
}

/** One-line reason under a site name in the rows list. */
export function siteRowReason(
  tone: TaskSummaryHighlightTone | null,
  pct: number | null | undefined,
): string {
  if (tone === "declining") {
    if (typeof pct === "number" && Number.isFinite(pct) && pct < 0) {
      return `GA4 sessions down ${Math.abs(Math.round(pct))}%`;
    }
    return "GA4 sessions down";
  }
  if (tone === "warming") return "Behind on deliverables";
  if (tone === "neutral") return "Measuring";
  return "On track";
}

/** A design colour only when it differs from the factory value. Unset keeps today's paint. */
export function userSetColor(
  design: DesignDocument,
  key: keyof DesignDocument["color"],
): string | undefined {
  const current = design.color[key]?.trim() ?? "";
  const factory = factoryUserDesign().color[key].trim();
  if (!current || current.toLowerCase() === factory.toLowerCase()) return undefined;
  return current;
}
