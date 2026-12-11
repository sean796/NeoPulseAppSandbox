/**
 * Gmail-safe dark-card HTML + plain-text builders for Weekly Summary Email.
 */

import {
  DEFAULT_FINGER_ON_THE_PULSE_HERO_URL,
  DEFAULT_PULSE_HUB_CTA_URL,
  TASK_SUMMARY_SECTION_ORDER,
  type TaskSummaryChangelogEntry,
  type TaskSummaryEmailDraft,
  type TaskSummaryListItem,
  type TaskSummarySectionId,
} from "@/lib/task-summary-email/task-summary-email-types";
import {
  clientCardsPlainText,
  renderClientCardsSection,
  renderEmailTaskLinkIconHtml,
} from "@/lib/task-summary-email/task-summary-email-card-html";

export const TASK_SUMMARY_SHELL_BG = "#0a0a0a";
export const TASK_SUMMARY_CARD_BG = "#141416";
export const TASK_SUMMARY_TEXT = "#fafafa";
export const TASK_SUMMARY_MUTED = "#a1a1aa";
export const TASK_SUMMARY_ACCENT = "#84bd00";

export type TaskSummaryEmailParts = {
  subject: string;
  html: string;
  text: string;
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderPulseHubCta(hubUrl: string): string {
  const safeUrl = escapeHtml(hubUrl);
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${TASK_SUMMARY_CARD_BG}" style="margin:0 0 12px 0;background-color:${TASK_SUMMARY_CARD_BG};border:1px solid #27272a;border-left:4px solid ${TASK_SUMMARY_ACCENT};">
    <tr>
      <td bgcolor="${TASK_SUMMARY_CARD_BG}" style="padding:18px 20px;background-color:${TASK_SUMMARY_CARD_BG};text-align:left;font-family:Arial,Helvetica,sans-serif;">
        <div style="font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:${TASK_SUMMARY_ACCENT};margin-bottom:6px;">LIVE REPORTING HUB</div>
        <div style="font-size:15px;color:${TASK_SUMMARY_TEXT};line-height:1.45;margin-bottom:14px;">Dive into live client traffic, AI visibility, priority fixes, and meeting briefs in one place.</div>
        <table role="presentation" cellpadding="0" cellspacing="0">
          <tr>
            <td bgcolor="${TASK_SUMMARY_ACCENT}" style="background-color:${TASK_SUMMARY_ACCENT};border-radius:9999px;">
              <a href="${safeUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:12px 26px;border-radius:9999px;font-family:Arial,Helvetica,sans-serif;font-size:14px;font-weight:700;color:#050505;text-decoration:none;letter-spacing:0.02em;">Open Pulse Reporting Hub &rarr;</a>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>`;
}

function renderHeroBanner(heroUrl: string, hubUrl: string, dateRangeLabel: string): string {
  const safeHero = escapeHtml(heroUrl);
  const safeHub = escapeHtml(hubUrl);
  const dateRow = dateRangeLabel.trim()
    ? `<tr><td bgcolor="${TASK_SUMMARY_CARD_BG}" style="padding:10px 16px;background-color:${TASK_SUMMARY_CARD_BG};border-top:1px solid #27272a;font-family:Arial,Helvetica,sans-serif;font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:${TASK_SUMMARY_MUTED};">FINGER ON THE PULSE &middot; ${escapeHtml(dateRangeLabel.trim())}</td></tr>`
    : "";
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#050505" style="margin:0 0 12px 0;background-color:#050505;border:1px solid #27272a;">
    <tr>
      <td bgcolor="#050505" style="padding:0;background-color:#050505;line-height:0;">
        <a href="${safeHub}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;display:block;">
          <img src="${safeHero}" alt="Finger On The Pulse - Neo Digital Weekly Agency Pulse" width="680" style="display:block;width:100%;max-width:680px;height:auto;border:0;" />
        </a>
      </td>
    </tr>
    ${dateRow}
  </table>`;
}

function enabledItems(items: TaskSummaryListItem[]): TaskSummaryListItem[] {
  return items.filter((item) => item.enabled && item.text.trim().length > 0);
}

function formatLeadInHtml(raw: string): string {
  const text = raw.trim();
  const colonIdx = text.indexOf(": ");
  if (colonIdx > 0 && colonIdx <= 160 && colonIdx < text.length - 2) {
    const lead = text.slice(0, colonIdx + 1);
    const rest = text.slice(colonIdx + 1);
    return `<strong style="color:${TASK_SUMMARY_TEXT};font-weight:700;">${escapeHtml(lead)}</strong>${escapeHtml(rest)}`;
  }
  return escapeHtml(text);
}

const DIVIDER = `border-bottom:1px solid #27272a;`;

/** Stacked bullets with hairline dividers (Gmail-safe tables). */
function dividerListHtml(
  items: TaskSummaryListItem[],
  opts?: { boldLeadIn?: boolean; numbered?: boolean },
): string {
  const rows = enabledItems(items);
  if (rows.length === 0) return "";
  const boldLeadIn = opts?.boldLeadIn === true;
  const numbered = opts?.numbered === true;
  const anyHasUrl = rows.some((item) => Boolean(item.url?.trim()));
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0;border-collapse:collapse;">${rows
    .map((item, index) => {
      const isLast = index === rows.length - 1;
      const url = item.url?.trim() ?? "";
      const bodyText = boldLeadIn
        ? formatLeadInHtml(item.text)
        : escapeHtml(item.text.trim());
      const body = url
        ? `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" style="color:${TASK_SUMMARY_TEXT};text-decoration:none;">${bodyText}</a>`
        : bodyText;
      const marker = numbered
        ? `<td bgcolor="${TASK_SUMMARY_CARD_BG}" style="width:28px;vertical-align:top;padding:12px 8px 12px 0;background-color:${TASK_SUMMARY_CARD_BG};font-family:Arial,Helvetica,sans-serif;font-size:15px;font-weight:700;color:${TASK_SUMMARY_ACCENT};line-height:1.55;">${index + 1}.</td>`
        : `<td bgcolor="${TASK_SUMMARY_CARD_BG}" style="width:16px;vertical-align:top;padding:12px 8px 12px 0;background-color:${TASK_SUMMARY_CARD_BG};font-family:Arial,Helvetica,sans-serif;font-size:15px;color:${TASK_SUMMARY_ACCENT};line-height:1.55;">•</td>`;
      const iconCell = anyHasUrl
        ? `<td bgcolor="${TASK_SUMMARY_CARD_BG}" width="24" valign="top" style="width:24px;vertical-align:top;padding:15px 8px 12px 0;${isLast ? "" : DIVIDER}background-color:${TASK_SUMMARY_CARD_BG};">${url ? renderEmailTaskLinkIconHtml(url) : "&nbsp;"}</td>`
        : "";
      return `<tr>
  ${marker}
  ${iconCell}
  <td bgcolor="${TASK_SUMMARY_CARD_BG}" style="vertical-align:top;padding:12px 0;${isLast ? "" : DIVIDER}background-color:${TASK_SUMMARY_CARD_BG};font-family:Arial,Helvetica,sans-serif;font-size:15px;color:${TASK_SUMMARY_TEXT};line-height:1.55;">${body}</td>
</tr>`;
    })
    .join("")}</table>`;
}

function bulletListHtml(items: TaskSummaryListItem[], boldLeadIn = false): string {
  return dividerListHtml(items, { boldLeadIn });
}

function numberedListHtml(items: TaskSummaryListItem[]): string {
  return dividerListHtml(items, { numbered: true });
}

function bulletListText(items: TaskSummaryListItem[], indent = "  "): string {
  return enabledItems(items)
    .map((item) => {
      const url = item.url?.trim();
      return url ? `${indent}- ${item.text.trim()} (${url})` : `${indent}- ${item.text.trim()}`;
    })
    .join("\n");
}

function cardShell(inner: string, borderColor?: string): string {
  const border = borderColor
    ? `border-left:4px solid ${borderColor};`
    : "border-left:4px solid transparent;";
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${TASK_SUMMARY_CARD_BG}" style="margin:0 0 16px 0;background-color:${TASK_SUMMARY_CARD_BG};border-radius:6px;${border}">
  <tr><td bgcolor="${TASK_SUMMARY_CARD_BG}" style="padding:18px 20px;background-color:${TASK_SUMMARY_CARD_BG};">${inner}</td></tr>
</table>`;
}

function sectionHeading(label: string, color = TASK_SUMMARY_MUTED): string {
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:${color};margin:0 0 10px 0;">${escapeHtml(label)}</div>`;
}

function renderListSection(
  label: string,
  items: TaskSummaryListItem[],
  opts?: {
    borderColor?: string;
    headingColor?: string;
    numbered?: boolean;
    boldLeadIn?: boolean;
  },
): string {
  const list = opts?.numbered
    ? numberedListHtml(items)
    : bulletListHtml(items, opts?.boldLeadIn ?? false);
  if (!list) return "";
  return cardShell(
    `${sectionHeading(label, opts?.headingColor)}${list}`,
    opts?.borderColor,
  );
}

function renderFooter(draft: TaskSummaryEmailDraft): string {
  const text = draft.footerText.trim();
  if (!text) return "";
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:12px;color:${TASK_SUMMARY_MUTED};text-align:center;padding:8px 0 0 0;">${escapeHtml(text)}</div>`;
}

function renderChangelogEntry(entry: TaskSummaryChangelogEntry): string {
  const items = entry.highlights
    .map((item, idx) => ({ id: `cl-${idx}`, text: item.trim(), enabled: true }))
    .filter((row) => row.text.length > 0);
  if (items.length === 0) return "";
  return renderListSection("Neo Digital Changelog", items, {
    borderColor: TASK_SUMMARY_ACCENT,
    headingColor: TASK_SUMMARY_ACCENT,
  });
}

function renderChangelog(draft: TaskSummaryEmailDraft): string {
  return (draft.changelogEntries ?? []).map(renderChangelogEntry).filter(Boolean).join("\n");
}

function orderedEnabledSections(draft: TaskSummaryEmailDraft): TaskSummarySectionId[] {
  const order: TaskSummarySectionId[] =
    draft.sectionOrder?.length > 0 ? draft.sectionOrder : TASK_SUMMARY_SECTION_ORDER;
  return order.filter((id) => draft.sectionEnabled?.[id] !== false);
}

export function buildTaskSummaryEmailHtml(draft: TaskSummaryEmailDraft): string {
  const parts: string[] = [];
  for (const section of orderedEnabledSections(draft)) {
    if (section === "weeklyHighlights") {
      parts.push(
        renderListSection("Weekly highlights", draft.weeklyHighlights, {
          borderColor: TASK_SUMMARY_ACCENT,
          headingColor: TASK_SUMMARY_ACCENT,
          boldLeadIn: true,
        }),
      );
    }
    if (section === "monthlyHighlights") {
      parts.push(
        renderListSection("Monthly highlights", draft.monthlyHighlights, {
          borderColor: "#a78bfa",
          headingColor: "#a78bfa",
          boldLeadIn: true,
        }),
      );
    }
    if (section === "anomalies") {
      parts.push(
        renderListSection("Anomalies to watch", draft.anomalies, {
          borderColor: "#ef4444",
          headingColor: "#ef4444",
          boldLeadIn: true,
        }),
      );
    }
    if (section === "clientCards") parts.push(renderClientCardsSection(draft));
    if (section === "lookingAtNext") {
      parts.push(
        renderListSection("What we're looking at next", draft.lookingAtNext, {
          borderColor: "#22d3ee",
          headingColor: "#22d3ee",
          numbered: true,
        }),
      );
    }
    if (section === "waitingOnYou") {
      parts.push(
        renderListSection("Waiting on you", draft.waitingOnYou, {
          borderColor: "#f59e0b",
          headingColor: "#f59e0b",
          boldLeadIn: true,
        }),
      );
    }
    if (section === "changelog") parts.push(renderChangelog(draft));
    if (section === "seoUpdates") {
      parts.push(
        renderListSection("Google News", draft.seoUpdates ?? [], {
          borderColor: "#22d3ee",
          headingColor: "#22d3ee",
          boldLeadIn: true,
        }),
      );
    }
    if (section === "footer") parts.push(renderFooter(draft));
  }

  return `<!DOCTYPE html>
<html style="color-scheme:dark;">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark">
<style>
  html, body {
    color-scheme: dark;
    background: ${TASK_SUMMARY_SHELL_BG};
    scrollbar-width: auto;
    scrollbar-color: hsl(78 100% 37% / 0.85) hsl(0 0% 8% / 0.95);
  }
  html::-webkit-scrollbar, body::-webkit-scrollbar { width: 18px; height: 18px; }
  html::-webkit-scrollbar-track, body::-webkit-scrollbar-track {
    background: hsl(0 0% 8% / 0.95);
    border-radius: 10px;
    border: 1px solid hsl(0 0% 22% / 0.6);
  }
  html::-webkit-scrollbar-thumb, body::-webkit-scrollbar-thumb {
    background-color: hsl(78 100% 37% / 0.75);
    border-radius: 10px;
    border: 3px solid hsl(0 0% 8% / 0.95);
  }
  html::-webkit-scrollbar-thumb:hover, body::-webkit-scrollbar-thumb:hover {
    background-color: hsl(78 100% 37% / 0.95);
  }
  html::-webkit-scrollbar-corner, body::-webkit-scrollbar-corner {
    background: hsl(0 0% 8% / 0.95);
  }
</style>
</head>
<body bgcolor="${TASK_SUMMARY_SHELL_BG}" style="margin:0;padding:0;background-color:${TASK_SUMMARY_SHELL_BG};">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${TASK_SUMMARY_SHELL_BG}" style="background-color:${TASK_SUMMARY_SHELL_BG};">
    <tr>
      <td align="center" bgcolor="${TASK_SUMMARY_SHELL_BG}" style="padding:16px 12px;background-color:${TASK_SUMMARY_SHELL_BG};">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${TASK_SUMMARY_SHELL_BG}" style="max-width:680px;margin:0 auto;background-color:${TASK_SUMMARY_SHELL_BG};">
          <tr>
            <td bgcolor="${TASK_SUMMARY_SHELL_BG}" style="padding:0;background-color:${TASK_SUMMARY_SHELL_BG};">${renderHeroBanner(
              draft.heroImageUrl?.trim() || DEFAULT_FINGER_ON_THE_PULSE_HERO_URL,
              draft.hubCtaUrl?.trim() || DEFAULT_PULSE_HUB_CTA_URL,
              draft.dateRangeLabel,
            )}</td>
          </tr>
          <tr>
            <td bgcolor="${TASK_SUMMARY_SHELL_BG}" style="background-color:${TASK_SUMMARY_SHELL_BG};">${parts.filter(Boolean).join("\n")}\n${renderPulseHubCta(
              draft.hubCtaUrl?.trim() || DEFAULT_PULSE_HUB_CTA_URL,
            )}</td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function buildTaskSummaryEmailText(draft: TaskSummaryEmailDraft): string {
  const lines: string[] = [];
  lines.push("Finger On The Pulse");
  lines.push(`Pulse Reporting Hub: ${draft.hubCtaUrl?.trim() || DEFAULT_PULSE_HUB_CTA_URL}`);
  lines.push("");

  for (const section of orderedEnabledSections(draft)) {
    if (section === "lookingAtNext") {
      const body = bulletListText(draft.lookingAtNext);
      if (body) {
        lines.push("WHAT WE'RE LOOKING AT NEXT");
        lines.push(body);
        lines.push("");
      }
    }
    if (section === "waitingOnYou") {
      const body = bulletListText(draft.waitingOnYou);
      if (body) {
        lines.push("WAITING ON YOU");
        lines.push(body);
        lines.push("");
      }
    }
    const listSections: Partial<Record<TaskSummarySectionId, [string, TaskSummaryListItem[]]>> = {
      weeklyHighlights: ["WEEKLY HIGHLIGHTS", draft.weeklyHighlights],
      monthlyHighlights: ["MONTHLY HIGHLIGHTS", draft.monthlyHighlights],
      anomalies: ["ANOMALIES TO WATCH", draft.anomalies],
    };
    const listSection = listSections[section];
    if (listSection) {
      const body = bulletListText(listSection[1] ?? []);
      if (body) {
        lines.push(listSection[0]);
        lines.push(body);
        lines.push("");
      }
    }
    if (section === "clientCards") {
      const body = clientCardsPlainText(draft);
      if (body) {
        lines.push("CLIENT HIGHLIGHTS");
        lines.push(body);
        lines.push("");
      }
    }
    if (section === "changelog") {
      for (const entry of draft.changelogEntries ?? []) {
        const items = entry.highlights.map((item) => item.trim()).filter(Boolean);
        if (items.length === 0) continue;
        lines.push("NEO DIGITAL CHANGELOG");
        for (const item of items) {
          lines.push(`  - ${item}`);
        }
        lines.push("");
      }
    }
    if (section === "seoUpdates") {
      const body = bulletListText(draft.seoUpdates ?? []);
      if (body) {
        lines.push("GOOGLE NEWS");
        lines.push(body);
        lines.push("");
      }
    }
    if (section === "footer" && draft.footerText.trim()) {
      lines.push(draft.footerText.trim());
    }
  }

  return lines.join("\n").trim();
}

export function buildTaskSummaryEmailParts(draft: TaskSummaryEmailDraft): TaskSummaryEmailParts {
  const override = draft.htmlOverride?.trim() ?? "";
  return {
    subject: draft.subject.trim() || "Finger On The Pulse",
    html: override || buildTaskSummaryEmailHtml(draft),
    text: buildTaskSummaryEmailText(draft),
  };
}
