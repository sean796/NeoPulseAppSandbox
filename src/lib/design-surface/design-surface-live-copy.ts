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

export function portfolioNeedHeadline(counts: PortfolioToneCounts): string {
  const need = counts.declining + counts.warming + counts.neutral;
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
