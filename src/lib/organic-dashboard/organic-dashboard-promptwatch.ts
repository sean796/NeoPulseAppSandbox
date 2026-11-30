import { formatCanadianNumber } from "@/lib/gsc-reporting/gsc-number-format";
import type {
  OrganicDashboardPromptwatchCompetitor,
  OrganicDashboardPromptwatchPayload,
  OrganicDashboardPromptwatchPrompt,
} from "@/lib/organic-dashboard/organic-dashboard-types";
import { isOrganicSkippedBlock } from "@/lib/organic-dashboard/organic-dashboard-types";

export type OrganicPromptwatchScorecardRow = {
  label: string;
  value: string;
};

export type OrganicPromptwatchPromptRow = {
  prompt: string;
  visibilityLabel: string;
  visibility: number;
};

export type OrganicPromptwatchCompetitorRow = {
  name: string;
  shareLabel: string;
  mentions: number;
  sharePct: number;
};

export type OrganicPromptwatchSummary = {
  projectName: string;
  sentimentScore: number | null;
  sentimentScoreLabel: string;
  brandedVisibilityPct: number | null;
  brandedVisibilityLabel: string;
  nonBrandedVisibilityPct: number | null;
  nonBrandedVisibilityLabel: string;
  totalResponses: number;
  totalMentions: number;
  mentionRatePct: number | null;
  mentionRateLabel: string;
  websiteCitations: number;
  websiteCitationsLabel: string;
  sentimentLabel: string | null;
  scorecardRows: OrganicPromptwatchScorecardRow[];
  topPrompts: OrganicPromptwatchPromptRow[];
  brandedPrompts: OrganicPromptwatchPromptRow[];
  nonBrandedPrompts: OrganicPromptwatchPromptRow[];
  competitors: OrganicPromptwatchCompetitorRow[];
};

export function readOrganicPromptwatchPayload(
  block: OrganicDashboardPromptwatchPayload | undefined,
):
  | { ok: true; data: Exclude<OrganicDashboardPromptwatchPayload, { skipped: true }> }
  | { ok: false; error: string | null } {
  if (!block || isOrganicSkippedBlock(block)) {
    return { ok: false, error: isOrganicSkippedBlock(block) ? block.error ?? null : null };
  }
  if (!block.success) {
    return { ok: false, error: "AI Search Visibility payload was incomplete." };
  }
  return { ok: true, data: block };
}

function formatPercent(value: number): string {
  const whole = Math.min(100, Math.ceil(value));
  return `${whole}%`;
}

/** Proper sentence case for buyer questions while preserving brand/city capitalization. */
export function formatPromptProperCase(raw: string): string {
  const trimmed = raw.trim().replace(/\s+/g, " ");
  if (!trimmed) return "";
  const fixedI = trimmed.replace(/\bi(?='(?:m|d|ll|ve)\b|\b)/g, "I");
  return fixedI.charAt(0).toUpperCase() + fixedI.slice(1);
}

function buildSentimentLabel(
  sentiment: { positive: number; neutral: number; negative: number } | null | undefined,
): string | null {
  if (!sentiment) return null;
  const total = (sentiment.positive || 0) + (sentiment.neutral || 0) + (sentiment.negative || 0);
  if (total <= 0) return null;
  const posPct = Math.min(100, Math.ceil(((sentiment.positive || 0) * 100) / total));
  return `${posPct}% positive (${formatCanadianNumber(total)} analyzed)`;
}

export function buildPromptwatchSummary(
  payload: Exclude<OrganicDashboardPromptwatchPayload, { skipped: true }>,
): OrganicPromptwatchSummary | null {
  const sentimentScore =
    typeof payload.sentimentScore === "number" && Number.isFinite(payload.sentimentScore)
      ? payload.sentimentScore
      : typeof payload.visibilityScore === "number" && Number.isFinite(payload.visibilityScore)
        ? payload.visibilityScore
        : null;
  const totalResponses = Number(payload.totalResponses) || 0;
  const totalMentions = Number(payload.totalMentions) || 0;
  const mentionRatePct =
    typeof payload.mentionRatePct === "number" && Number.isFinite(payload.mentionRatePct)
      ? payload.mentionRatePct
      : totalResponses > 0
        ? Math.round((totalMentions * 1000) / totalResponses) / 10
        : null;
  const websiteCitations = Number(payload.websiteCitations) || 0;
  const sentimentLabel = buildSentimentLabel(payload.sentiment);

  const mapPrompts = (list: unknown): OrganicPromptwatchPromptRow[] =>
    (Array.isArray(list) ? list : [])
      .filter((p): p is OrganicDashboardPromptwatchPrompt => Boolean(p && p.prompt?.trim() && p.visibility > 0))
      .slice(0, 5)
      .map((p) => ({
        prompt: formatPromptProperCase(p.prompt),
        visibility: p.visibility,
        visibilityLabel: formatPercent(p.visibility),
      }));

  const topPrompts = mapPrompts(payload.topPrompts);
  const brandedPrompts = mapPrompts(payload.brandedPrompts);
  const nonBrandedPrompts = mapPrompts(payload.nonBrandedPrompts);

  const competitors: OrganicPromptwatchCompetitorRow[] = (
    Array.isArray(payload.competitors) ? payload.competitors : []
  )
    .filter((c): c is OrganicDashboardPromptwatchCompetitor => Boolean(c && c.name?.trim()))
    .slice(0, 5)
    .map((c) => ({
      name: c.name.trim(),
      mentions: Number(c.mentions) || 0,
      sharePct: Number(c.sharePct) || 0,
      shareLabel: c.sharePct > 0 ? `${Math.min(100, Math.ceil(c.sharePct))}%` : formatCanadianNumber(Number(c.mentions) || 0),
    }));

  const brandedVisibilityPct =
    typeof payload.brandedVisibilityPct === "number" && Number.isFinite(payload.brandedVisibilityPct)
      ? payload.brandedVisibilityPct
      : null;
  const nonBrandedVisibilityPct =
    typeof payload.nonBrandedVisibilityPct === "number" && Number.isFinite(payload.nonBrandedVisibilityPct)
      ? payload.nonBrandedVisibilityPct
      : null;

  const scorecardRows: OrganicPromptwatchScorecardRow[] = [];
  if (sentimentScore != null && sentimentScore > 0) {
    scorecardRows.push({
      label: "AI Brand Sentiment",
      value: formatPercent(sentimentScore),
    });
  } else if (sentimentLabel) {
    scorecardRows.push({
      label: "AI Brand Sentiment",
      value: sentimentLabel,
    });
  }
  if (brandedVisibilityPct != null && brandedVisibilityPct > 0) {
    scorecardRows.push({
      label: "Branded AI Visibility",
      value: formatPercent(brandedVisibilityPct),
    });
  }
  if (nonBrandedVisibilityPct != null && nonBrandedVisibilityPct > 0) {
    scorecardRows.push({
      label: "Non-Branded AI Visibility",
      value: formatPercent(nonBrandedVisibilityPct),
    });
  }
  if (totalResponses > 0 && mentionRatePct != null) {
    scorecardRows.push({
      label: "Brand Mentions in AI Answers",
      value: `${formatCanadianNumber(totalMentions)} of ${formatCanadianNumber(totalResponses)} (${Math.min(100, Math.ceil(mentionRatePct))}%)`,
    });
  }
  if (websiteCitations > 0) {
    scorecardRows.push({
      label: "Website Citations in AI Answers",
      value: formatCanadianNumber(websiteCitations),
    });
  }

  if (scorecardRows.length === 0 && topPrompts.length === 0 && competitors.length === 0) {
    return null;
  }

  return {
    projectName: payload.projectName?.trim() || "AI Search Visibility",
    sentimentScore,
    sentimentScoreLabel: sentimentScore != null ? formatPercent(sentimentScore) : sentimentLabel ?? "—",
    brandedVisibilityPct,
    brandedVisibilityLabel: brandedVisibilityPct != null ? formatPercent(brandedVisibilityPct) : "—",
    nonBrandedVisibilityPct,
    nonBrandedVisibilityLabel: nonBrandedVisibilityPct != null ? formatPercent(nonBrandedVisibilityPct) : "—",
    totalResponses,
    totalMentions,
    mentionRatePct,
    mentionRateLabel:
      totalResponses > 0 && mentionRatePct != null
        ? `${Math.min(100, Math.ceil(mentionRatePct))}% (${formatCanadianNumber(totalMentions)} of ${formatCanadianNumber(totalResponses)})`
        : "—",
    websiteCitations,
    websiteCitationsLabel: formatCanadianNumber(websiteCitations),
    sentimentLabel,
    scorecardRows,
    topPrompts,
    brandedPrompts,
    nonBrandedPrompts,
    competitors,
  };
}
