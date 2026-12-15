/**
 * Graphical client cards + portfolio pulse bar for Gmail-safe HTML, plain text, and shared Studio math.
 */

import {
  DEFAULT_GOOGLE_DOCS_ICON_URL,
  isGoogleDocUrl,
  stripClientNamePrefix,
  toneMeta,
  type TaskSummaryClientCard,
  type TaskSummaryEmailDraft,
  type TaskSummaryHighlightTone,
  type TaskSummarySeasonLabel,
} from "@/lib/task-summary-email/task-summary-email-types";

const FONT = "font-family:Arial,Helvetica,sans-serif;";
const CARD_BG = "#141416";
const TILE_BG = "#0d0d0f";
const TRACK_BG = "#27272a";
const TEXT = "#fafafa";
const MUTED = "#a1a1aa";
const ACCENT = "#84bd00";

const countFmt = new Intl.NumberFormat("en-US");

export function formatCount(value: number): string {
  return countFmt.format(Math.round(value));
}

export const CLIENT_CARD_TONE_ORDER: Record<TaskSummaryHighlightTone, number> = {
  declining: 0,
  warming: 1,
  improving: 2,
  neutral: 3,
};

export function sortClientCardsByTone(cards: TaskSummaryClientCard[]): TaskSummaryClientCard[] {
  return [...cards].sort(
    (a, b) => CLIENT_CARD_TONE_ORDER[a.tone] - CLIENT_CARD_TONE_ORDER[b.tone] || a.name.localeCompare(b.name),
  );
}

export type PortfolioToneCounts = {
  improving: number;
  warming: number;
  neutral: number;
  declining: number;
  total: number;
};

export function portfolioToneCounts(cards: TaskSummaryClientCard[]): PortfolioToneCounts {
  let improving = 0;
  let warming = 0;
  let neutral = 0;
  let declining = 0;
  for (const card of cards) {
    if (card.tone === "improving") improving += 1;
    else if (card.tone === "warming") warming += 1;
    else if (card.tone === "declining") declining += 1;
    else neutral += 1;
  }
  return { improving, warming, neutral, declining, total: cards.length };
}

export function formatAddedMonth(ymd: string | null | undefined): string | null {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return null;
  const parsed = new Date(`${ymd}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
}

/** Proportional 0-100 bar widths for a current vs prior pair (min 6% when > 0 so tiny bars stay visible). */
export function comparisonBarWidths(current: number, prior: number): { nowPct: number; priorPct: number } {
  const peak = Math.max(current, prior, 1);
  const scale = (n: number) => (n <= 0 ? 0 : Math.max(6, Math.round((n / peak) * 100)));
  return { nowPct: scale(current), priorPct: scale(prior) };
}

/** Clamp a 0-100% metric for gauge width. */
export function gaugeWidthPct(value: number): number {
  if (value <= 0) return 0;
  return Math.max(4, Math.min(100, Math.round(value)));
}

export type DeltaPill = {
  label: string;
  bg: string;
  fg: string;
};

export function sessionsDeltaPill(pct: number | null, tone: TaskSummaryHighlightTone): DeltaPill | null {
  if (pct === null) return null;
  const signed = `${pct > 0 ? "+" : ""}${pct}%`;
  if (tone === "improving") return { label: signed, bg: "#14532d", fg: "#4ade80" };
  if (tone === "warming") return { label: signed, bg: "#78350f", fg: "#fcd34d" };
  if (tone === "declining") return { label: signed, bg: "#7f1d1d", fg: "#fca5a5" };
  return { label: `${signed} steady`, bg: "#1e293b", fg: "#cbd5e1" };
}

/** Same +/-15% band as monthly tone. Above it the week is Good, below it Bad, inside it Flat. */
const WEEK_GROWTH_MARGIN = 15;

/** Short good / bad / flat label for the weekly sessions tile. */
export function weekGrowthPill(pct: number | null): DeltaPill | null {
  if (pct === null) return null;
  if (pct > WEEK_GROWTH_MARGIN) return { label: "Good", bg: "#14532d", fg: "#4ade80" };
  if (pct < -WEEK_GROWTH_MARGIN) return { label: "Bad", bg: "#7f1d1d", fg: "#fca5a5" };
  return { label: "Flat", bg: "#27272a", fg: "#d4d4d8" };
}

/** Week-over-week pill colored by the sign of the change, independent of monthly tone. */
export function weekDeltaPill(pct: number | null): DeltaPill | null {
  if (pct === null) return null;
  const signed = `${pct > 0 ? "+" : ""}${pct}%`;
  if (pct > 0) return { label: signed, bg: "#14532d", fg: "#4ade80" };
  if (pct < 0) return { label: signed, bg: "#7f1d1d", fg: "#fca5a5" };
  return { label: "0%", bg: "#1e293b", fg: "#cbd5e1" };
}

export function aiDeltaPill(delta: number | null): DeltaPill | null {
  if (delta === null || delta === 0) return null;
  const signed = `${delta > 0 ? "+" : ""}${delta} pts`;
  if (delta > 0) return { label: signed, bg: "#14532d", fg: "#4ade80" };
  return { label: signed, bg: "#27272a", fg: "#d4d4d8" };
}

export function seasonLabelPill(
  seasonLabel: TaskSummarySeasonLabel | null | undefined,
): DeltaPill | null {
  if (seasonLabel === "Busy season") return { label: "Busy season", bg: "#0c4a6e", fg: "#7dd3fc" };
  if (seasonLabel === "Off season") return { label: "Off season", bg: "#27272a", fg: "#d4d4d8" };
  return null;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function pillHtml(pill: DeltaPill | null): string {
  if (!pill) return "";
  return `<span style="${FONT}display:inline-block;font-size:11px;font-weight:700;line-height:1.2;color:${pill.fg};background:${pill.bg};border-radius:999px;padding:3px 8px;white-space:nowrap;">${escapeHtml(pill.label)}</span>`;
}

function barHtml(widthPct: number, fill: string, height = 8): string {
  const safe = Math.max(0, Math.min(100, Math.round(widthPct)));
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;background:${TRACK_BG};border-radius:999px;overflow:hidden;">
<tr>
${safe > 0 ? `<td bgcolor="${fill}" width="${safe}%" height="${height}" style="background-color:${fill};height:${height}px;line-height:${height}px;font-size:1px;border-radius:999px;">&nbsp;</td>` : ""}
${safe < 100 ? `<td width="${100 - safe}%" height="${height}" style="height:${height}px;line-height:${height}px;font-size:1px;">&nbsp;</td>` : ""}
</tr>
</table>`;
}

function renderPortfolioPulse(cards: TaskSummaryClientCard[]): string {
  const counts = portfolioToneCounts(cards);
  if (counts.total === 0) return "";
  const seg = (n: number, color: string) =>
    n > 0
      ? `<td bgcolor="${color}" width="${Math.max(4, Math.round((n / counts.total) * 100))}%" height="10" style="background-color:${color};height:10px;line-height:10px;font-size:1px;">&nbsp;</td>`
      : "";
  const badge = (n: number, label: string, color: string) =>
    n > 0
      ? `<span style="${FONT}font-size:13px;font-weight:700;color:${color};margin-right:14px;">&#9679; ${n} ${label}</span>`
      : "";
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${CARD_BG}" style="background-color:${CARD_BG};border-radius:6px;margin:0 0 14px 0;">
<tr><td bgcolor="${CARD_BG}" style="padding:14px 18px;background-color:${CARD_BG};">
<div style="${FONT}font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:${MUTED};margin:0 0 8px 0;">Client pulse (${counts.total} sites)</div>
<div style="margin:0 0 10px 0;">${badge(counts.improving, "Improving", "#22c55e")}${badge(counts.warming, "Warming phase", "#f59e0b")}${badge(counts.neutral, "Neutral", "#94a3b8")}${badge(counts.declining, "Declining", "#ef4444")}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;background:${TRACK_BG};border-radius:999px;overflow:hidden;">
<tr>${seg(counts.improving, "#22c55e")}${seg(counts.warming, "#f59e0b")}${seg(counts.neutral, "#64748b")}${seg(counts.declining, "#ef4444")}</tr>
</table>
</td></tr>
</table>`;
}

function metricBarRowHtml(
  label: string,
  widthPct: number,
  fill: string,
  valueText: string,
  labelWidth: number,
  valueWidth: number,
): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:0 0 5px 0;">
<tr>
<td width="${labelWidth}" style="${FONT}font-size:11px;color:${MUTED};padding-right:6px;white-space:nowrap;">${escapeHtml(label)}</td>
<td style="vertical-align:middle;">${barHtml(widthPct, fill, 7)}</td>
<td width="${valueWidth}" align="right" style="${FONT}font-size:12px;font-weight:700;color:${TEXT};padding-left:8px;font-variant-numeric:tabular-nums;white-space:nowrap;">${escapeHtml(valueText)}</td>
</tr>
</table>`;
}

function renderSessionsTile(card: TaskSummaryClientCard): string {
  const {
    sessionsMonthly,
    sessionsMonthlyPrior,
    sessionsMonthlyPct,
    sessions7d,
    sessions7dPrior,
    sessions7dPct,
    monthLabel,
    priorMonthLabel,
    addedDate,
  } = card.metrics;
  const nowLabel = monthLabel || "Last mo";
  const prevLabel = priorMonthLabel || "Prior";
  const tileTitle =
    monthLabel && priorMonthLabel
      ? `${monthLabel} vs ${priorMonthLabel} GA4 sessions`
      : "GA4 organic sessions";
  const tone = toneMeta(card.tone);
  const pill = sessionsDeltaPill(sessionsMonthlyPct, card.tone);
  const addedLabel = card.tone === "warming" ? formatAddedMonth(addedDate) : null;
  const weekMeta =
    sessions7d === null
      ? null
      : sessions7dPrior != null && sessions7dPrior > 0 && sessions7dPct != null
        ? `7d: ${formatCount(sessions7d)} vs ${formatCount(sessions7dPrior)} (${sessions7dPct > 0 ? "+" : ""}${sessions7dPct}%)`
        : `Last 7d: ${formatCount(sessions7d)}`;
  const metaParts = [weekMeta, addedLabel ? `Added ${addedLabel}` : null].filter(Boolean);
  if (sessionsMonthly === null) {
    return `<div style="${FONT}font-size:11px;font-weight:700;letter-spacing:0.07em;text-transform:uppercase;color:${MUTED};margin:0 0 6px 0;">${escapeHtml(tileTitle)}</div>
<div style="${FONT}font-size:15px;color:${MUTED};padding:8px 0;">Baseline syncing</div>
${metaParts.length > 0 ? `<div style="${FONT}font-size:12px;color:${MUTED};margin-top:2px;font-variant-numeric:tabular-nums;">${escapeHtml(metaParts.join(" · "))}</div>` : ""}`;
  }
  const hasPrior = sessionsMonthlyPrior !== null && sessionsMonthlyPrior > 0;
  const widths = hasPrior
    ? comparisonBarWidths(sessionsMonthly, sessionsMonthlyPrior!)
    : { nowPct: 100, priorPct: 0 };
  const headerRight = `<span style="${FONT}font-size:15px;font-weight:700;color:${TEXT};font-variant-numeric:tabular-nums;vertical-align:middle;${pill ? "margin-right:6px;" : ""}">${formatCount(sessionsMonthly)}</span>${pillHtml(pill)}`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:0 0 10px 0;">
<tr>
<td style="${FONT}font-size:11px;font-weight:700;letter-spacing:0.07em;text-transform:uppercase;color:${MUTED};vertical-align:middle;height:20px;">${escapeHtml(tileTitle)}</td>
<td align="right" style="vertical-align:middle;white-space:nowrap;padding-left:8px;height:20px;">${headerRight}</td>
</tr>
</table>
${metricBarRowHtml(nowLabel, widths.nowPct, tone.dot, formatCount(sessionsMonthly), 58, 46)}
${hasPrior ? metricBarRowHtml(prevLabel, widths.priorPct, "#52525b", formatCount(sessionsMonthlyPrior!), 58, 46) : `<div style="${FONT}font-size:12px;color:${MUTED};margin-top:2px;">Baseline building</div>`}
${metaParts.length > 0 ? `<div style="${FONT}font-size:12px;color:${MUTED};margin-top:6px;font-variant-numeric:tabular-nums;">${escapeHtml(metaParts.join(" · "))}</div>` : ""}`;
}

function renderAiTile(card: TaskSummaryClientCard): string {
  const { aiVisibilityPct, aiVisibilityDelta, aiSentimentScore } = card.metrics;
  const sentimentScore =
    typeof aiSentimentScore === "number" && Number.isFinite(aiSentimentScore)
      ? Math.round(aiSentimentScore)
      : null;
  const pill = aiDeltaPill(aiVisibilityDelta);
  if (aiVisibilityPct === null && sentimentScore === null) {
    return `<div style="${FONT}font-size:11px;font-weight:700;letter-spacing:0.07em;text-transform:uppercase;color:${MUTED};margin:0 0 6px 0;">AI visibility &amp; sentiment</div>
<div style="${FONT}font-size:15px;color:${MUTED};padding:8px 0;">Not tracked yet</div>`;
  }
  const visFill = aiVisibilityPct !== null ? gaugeWidthPct(aiVisibilityPct) : 0;
  const sentFill = sentimentScore !== null ? gaugeWidthPct(sentimentScore) : 0;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:0 0 10px 0;">
<tr>
<td style="${FONT}font-size:11px;font-weight:700;letter-spacing:0.07em;text-transform:uppercase;color:${MUTED};vertical-align:middle;height:20px;">AI visibility &amp; sentiment</td>
<td align="right" style="vertical-align:middle;white-space:nowrap;padding-left:8px;height:20px;">${pillHtml(pill)}</td>
</tr>
</table>
${metricBarRowHtml("Visibility", visFill, ACCENT, aiVisibilityPct !== null ? `${aiVisibilityPct}%` : "-", 64, 52)}
${metricBarRowHtml("Sentiment", sentFill, "#22d3ee", sentimentScore !== null ? `${sentimentScore}/100` : "-", 64, 52)}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin-top:6px;">
<tr>
<td width="64" style="padding-right:6px;font-size:1px;">&nbsp;</td>
<td><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">
<tr>
<td style="${FONT}font-size:11px;color:${MUTED};">0%</td>
<td align="center" style="${FONT}font-size:11px;color:${MUTED};">50%</td>
<td align="right" style="${FONT}font-size:11px;color:${MUTED};">100%</td>
</tr>
</table></td>
<td width="52" style="padding-left:8px;font-size:1px;">&nbsp;</td>
</tr>
</table>`;
}

export function renderEmailTaskLinkIconHtml(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return "";
  const safeUrl = escapeHtml(trimmed);
  if (isGoogleDocUrl(trimmed)) {
    return `<a href="${safeUrl}" target="_blank" rel="noopener noreferrer" title="Open Google Doc" style="display:inline-block;text-decoration:none;vertical-align:middle;"><img src="${DEFAULT_GOOGLE_DOCS_ICON_URL}" alt="Google Doc" width="16" height="16" style="display:block;width:16px;height:16px;border:0;" /></a>`;
  }
  return `<a href="${safeUrl}" target="_blank" rel="noopener noreferrer" title="Open link" style="${FONT}display:inline-block;font-size:13px;font-weight:700;line-height:16px;color:${ACCENT};text-decoration:none;vertical-align:middle;">&#8599;</a>`;
}

function renderCardTaskList(
  card: TaskSummaryClientCard,
  rawTasks: TaskSummaryClientCard["doneTasks"] | undefined,
  heading: string,
  markerHtml: string,
  markerColor: string,
): string {
  const tasks = (rawTasks ?? []).filter((task) => task.enabled && task.text.trim());
  if (tasks.length === 0) return "";
  const anyHasUrl = tasks.some((task) => Boolean(task.url?.trim()));
  const rowBorder = "border-bottom:1px solid #27272a;";
  const rows = tasks
    .map((task, index) => {
      const isLast = index === tasks.length - 1;
      const borderStyle = isLast ? "" : rowBorder;
      const label = escapeHtml(stripClientNamePrefix(task.text, card.name));
      const url = task.url?.trim() ?? "";
      const safeUrl = url ? escapeHtml(url) : "";
      const iconCell = anyHasUrl
        ? `<td bgcolor="#000000" width="24" valign="top" style="width:24px;vertical-align:top;padding:11px 8px 10px 0;${borderStyle}background-color:#000000;">${url ? renderEmailTaskLinkIconHtml(url) : "&nbsp;"}</td>`
        : "";
      const textHtml = url
        ? `<a href="${safeUrl}" target="_blank" rel="noopener noreferrer" style="color:${TEXT};text-decoration:none;">${label}</a>`
        : label;
      return `<tr>
<td bgcolor="#000000" width="20" valign="top" style="${FONT}width:20px;vertical-align:top;padding:10px 6px 10px 14px;${borderStyle}background-color:#000000;font-size:14px;font-weight:700;color:${markerColor};line-height:1.5;">${markerHtml}</td>
${iconCell}
<td bgcolor="#000000" valign="top" style="${FONT}vertical-align:top;padding:10px 14px 10px 0;${borderStyle}background-color:#000000;font-size:14px;color:${TEXT};line-height:1.5;">${textHtml}</td>
</tr>`;
    })
    .join("");
  return `<div style="${FONT}font-size:11px;font-weight:700;letter-spacing:0.07em;text-transform:uppercase;color:${MUTED};margin:12px 0 6px 0;">${escapeHtml(heading)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#000000" style="margin:0;border-collapse:collapse;background-color:#000000;border-radius:6px;overflow:hidden;">${rows}</table>`;
}

function renderDoneTasks(card: TaskSummaryClientCard): string {
  return renderCardTaskList(card, card.doneTasks, "Done", "&#10003;", ACCENT);
}

function renderOpenTasks(card: TaskSummaryClientCard): string {
  return renderCardTaskList(card, card.openTasks, "Up next", "&#9675;", "#22d3ee");
}

function renderClientCard(card: TaskSummaryClientCard): string {
  const tone = toneMeta(card.tone);
  const seasonPill = seasonLabelPill(card.metrics.seasonLabel);
  const subtitle = card.subtitle.trim();
  const callout = card.callout.trim();
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${CARD_BG}" style="background-color:${CARD_BG};border-left:4px solid ${tone.border};border-radius:6px;margin:0 0 14px 0;">
<tr><td bgcolor="${CARD_BG}" style="padding:18px 20px;background-color:${CARD_BG};">
<div style="${FONT}font-size:17px;font-weight:700;color:${TEXT};line-height:1.3;margin:0 0 4px 0;"><span style="color:${tone.dot};">&#9679;</span> ${escapeHtml(card.name)} <span style="font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:${tone.dot};">${escapeHtml(tone.label)}</span>${seasonPill ? `&nbsp;&nbsp;${pillHtml(seasonPill)}` : ""}</div>
${subtitle ? `<div style="${FONT}font-size:14px;color:${MUTED};line-height:1.5;margin:0 0 12px 0;">${escapeHtml(subtitle)}</div>` : `<div style="height:8px;line-height:8px;font-size:1px;">&nbsp;</div>`}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">
<tr>
<td bgcolor="${TILE_BG}" width="49%" valign="top" style="background-color:${TILE_BG};border-radius:6px;padding:12px 14px;">${renderSessionsTile(card)}</td>
<td width="2%" style="font-size:1px;">&nbsp;</td>
<td bgcolor="${TILE_BG}" width="49%" valign="top" style="background-color:${TILE_BG};border-radius:6px;padding:12px 14px;">${renderAiTile(card)}</td>
</tr>
</table>
${renderDoneTasks(card)}
${renderOpenTasks(card)}
${callout ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${TILE_BG}" style="margin:12px 0 0 0;background-color:${TILE_BG};"><tr><td bgcolor="${TILE_BG}" style="${FONT}font-size:14px;color:${TEXT};line-height:1.55;background-color:${TILE_BG};padding:10px 12px;">${escapeHtml(callout)}</td></tr></table>` : ""}
</td></tr>
</table>`;
}

export function renderClientCardsSection(draft: TaskSummaryEmailDraft): string {
  const cards = sortClientCardsByTone((draft.clientCards ?? []).filter((card) => card.enabled));
  if (cards.length === 0) return "";
  return `<div style="${FONT}font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:${MUTED};margin:4px 0 10px 0;">Client highlights</div>
${cards.length > 1 ? renderPortfolioPulse(cards) : ""}
${cards.map(renderClientCard).join("\n")}`;
}

export function clientCardsPlainText(draft: TaskSummaryEmailDraft): string {
  const cards = sortClientCardsByTone((draft.clientCards ?? []).filter((card) => card.enabled));
  if (cards.length === 0) return "";
  const counts = portfolioToneCounts(cards);
  const pulse =
    cards.length > 1
      ? `Portfolio pulse: ${counts.improving} Improving, ${counts.warming} Warming phase, ${counts.neutral} Neutral, ${counts.declining} Declining\n\n`
      : "";
  const body = cards
    .map((card) => {
      const m = card.metrics;
      const seasonSuffix = m.seasonLabel ? ` (${m.seasonLabel})` : "";
      const lines = [
        `${card.name} - ${toneMeta(card.tone).label.toUpperCase()}${seasonSuffix}`,
        card.subtitle.trim(),
      ];
      const nowLabel = m.monthLabel || "Last month";
      const prevLabel = m.priorMonthLabel || "prior";
      if (m.sessionsMonthly !== null) {
        const delta =
          m.sessionsMonthlyPct !== null
            ? ` (${m.sessionsMonthlyPct > 0 ? "+" : ""}${m.sessionsMonthlyPct}%)`
            : "";
        const prior =
          m.sessionsMonthlyPrior !== null ? ` vs ${formatCount(m.sessionsMonthlyPrior)} ${prevLabel}` : "";
        const week =
          m.sessions7d === null
            ? ""
            : m.sessions7dPrior !== null && m.sessions7dPrior > 0 && m.sessions7dPct !== null
              ? ` | 7d: ${formatCount(m.sessions7d)} vs ${formatCount(m.sessions7dPrior)} (${m.sessions7dPct > 0 ? "+" : ""}${m.sessions7dPct}%)`
              : ` | 7d: ${formatCount(m.sessions7d)}`;
        lines.push(`${nowLabel} GA4 organic sessions: ${formatCount(m.sessionsMonthly)}${delta}${prior}${week}`);
      } else {
        lines.push(`${nowLabel} GA4 organic sessions: baseline syncing`);
      }
      const sentimentScore =
        typeof m.aiSentimentScore === "number" && Number.isFinite(m.aiSentimentScore)
          ? Math.round(m.aiSentimentScore)
          : null;
      const aiParts: string[] = [];
      if (m.aiVisibilityPct !== null) {
        const delta =
          m.aiVisibilityDelta !== null && m.aiVisibilityDelta !== 0
            ? ` (${m.aiVisibilityDelta > 0 ? "+" : ""}${m.aiVisibilityDelta} pts)`
            : "";
        aiParts.push(`AI visibility: ${m.aiVisibilityPct}%${delta}`);
      }
      if (sentimentScore !== null) {
        aiParts.push(`AI sentiment: ${sentimentScore}/100`);
      }
      if (aiParts.length > 0) {
        lines.push(aiParts.join(" | "));
      }
      const done = (card.doneTasks ?? []).filter((task) => task.enabled && task.text.trim());
      if (done.length > 0) {
        lines.push("Done");
        for (const task of done) {
          const url = task.url?.trim();
          const label = stripClientNamePrefix(task.text, card.name);
          lines.push(url ? `- ${label} (${url})` : `- ${label}`);
        }
      }
      const open = (card.openTasks ?? []).filter((task) => task.enabled && task.text.trim());
      if (open.length > 0) {
        lines.push("Up next");
        for (const task of open) {
          const url = task.url?.trim();
          const label = stripClientNamePrefix(task.text, card.name);
          lines.push(url ? `- ${label} (${url})` : `- ${label}`);
        }
      }
      if (card.callout.trim()) lines.push(card.callout.trim());
      return lines
        .filter(Boolean)
        .map((line, index) => (index === 0 ? line : `  ${line}`))
        .join("\n");
    })
    .join("\n\n");
  return `${pulse}${body}`;
}
