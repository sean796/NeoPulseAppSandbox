/**
 * Gmail-safe dark-card HTML + plain-text builders for Weekly Summary Email.
 */

import {
  toneMeta,
  type TaskSummaryChangelogEntry,
  type TaskSummaryEmailDraft,
  type TaskSummaryListItem,
  type TaskSummarySectionId,
  type TaskSummarySiteCard,
} from "@/lib/task-summary-email/task-summary-email-types";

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

function enabledItems(items: TaskSummaryListItem[]): TaskSummaryListItem[] {
  return items.filter((item) => item.enabled && item.text.trim().length > 0);
}

function formatLeadInHtml(raw: string): string {
  const text = raw.trim();
  const colonIdx = text.indexOf(":");
  if (colonIdx > 0 && colonIdx <= 48 && colonIdx < text.length - 1) {
    const lead = text.slice(0, colonIdx + 1);
    const rest = text.slice(colonIdx + 1);
    return `<strong style="color:${TASK_SUMMARY_TEXT};font-weight:700;">${escapeHtml(lead)}</strong>${escapeHtml(rest)}`;
  }
  return escapeHtml(text);
}

function bulletListHtml(items: TaskSummaryListItem[], boldLeadIn = false): string {
  const rows = enabledItems(items);
  if (rows.length === 0) return "";
  return `<ul style="margin:0;padding:0 0 0 18px;color:${TASK_SUMMARY_TEXT};font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;">${rows
    .map(
      (item) =>
        `<li style="margin:0 0 8px 0;">${boldLeadIn ? formatLeadInHtml(item.text) : escapeHtml(item.text.trim())}</li>`,
    )
    .join("")}</ul>`;
}

function numberedListHtml(items: TaskSummaryListItem[]): string {
  const rows = enabledItems(items);
  if (rows.length === 0) return "";
  return `<ol style="margin:0;padding:0 0 0 20px;color:${TASK_SUMMARY_TEXT};font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;">${rows
    .map(
      (item) =>
        `<li style="margin:0 0 8px 0;">${escapeHtml(item.text.trim())}</li>`,
    )
    .join("")}</ol>`;
}

function bulletListText(items: TaskSummaryListItem[], indent = "  "): string {
  return enabledItems(items)
    .map((item) => `${indent}- ${item.text.trim()}`)
    .join("\n");
}

function cardShell(inner: string, borderColor?: string): string {
  const border = borderColor
    ? `border-left:4px solid ${borderColor};`
    : "border-left:4px solid transparent;";
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px 0;background:${TASK_SUMMARY_CARD_BG};border-radius:6px;${border}">
  <tr><td style="padding:18px 20px;">${inner}</td></tr>
</table>`;
}

function sectionHeading(label: string, color = TASK_SUMMARY_MUTED): string {
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:${color};margin:0 0 10px 0;">${escapeHtml(label)}</div>`;
}

function renderExecutive(draft: TaskSummaryEmailDraft): string {
  const headline = draft.executiveHeadline.trim();
  const body = draft.executiveSummary.trim();
  const rollup = draft.rollupLine.trim();
  if (!headline && !body && !rollup) return "";
  return cardShell(
    `${sectionHeading("Executive summary")}
${headline ? `<div style="font-family:Arial,Helvetica,sans-serif;font-size:22px;font-weight:700;color:${TASK_SUMMARY_TEXT};margin:0 0 10px 0;line-height:1.3;">${escapeHtml(headline)}</div>` : ""}
${body ? `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;color:${TASK_SUMMARY_TEXT};line-height:1.55;margin:0 0 10px 0;">${escapeHtml(body)}</div>` : ""}
${rollup ? `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:${TASK_SUMMARY_MUTED};line-height:1.45;margin:0;">${escapeHtml(rollup)}</div>` : ""}`,
  );
}

function renderListSection(
  label: string,
  items: TaskSummaryListItem[],
  opts?: { borderColor?: string; headingColor?: string; numbered?: boolean; boldLeadIn?: boolean },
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

function renderSiteCard(card: TaskSummarySiteCard): string {
  if (!card.enabled) return "";
  const tone = toneMeta(card.tone);
  const metrics = card.metricLines
    .map((line) => line.trim())
    .filter(Boolean)
    .map(
      (line) =>
        `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:${TASK_SUMMARY_TEXT};margin:0 0 4px 0;">${escapeHtml(line)}</div>`,
    )
    .join("");
  const callout = card.callout.trim();
  const inHand = bulletListHtml(card.inHand);
  const done = bulletListHtml(card.doneThisWeek);
  const status = card.statusLabel.trim() || tone.label;
  const subtitle = card.subtitle.trim();

  const columns: string[] = [];
  if (inHand) {
    columns.push(
      `<td width="50%" valign="top" style="padding:0 8px 0 0;">${sectionHeading("In hand")}${inHand}</td>`,
    );
  }
  if (done) {
    columns.push(
      `<td width="50%" valign="top" style="padding:0 0 0 8px;">${sectionHeading("Done this week")}${done}</td>`,
    );
  }

  return cardShell(
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">
  <tr>
    <td style="padding:0 0 6px 0;">
      <span style="display:inline-block;width:12px;height:12px;border-radius:999px;background:${tone.dot};margin-right:8px;vertical-align:middle;"></span>
      <span style="font-family:Arial,Helvetica,sans-serif;font-size:18px;font-weight:700;color:${TASK_SUMMARY_TEXT};vertical-align:middle;">${escapeHtml(card.siteName)}</span>
      <span style="display:inline-block;margin-left:10px;color:${tone.dot};font-family:Arial,Helvetica,sans-serif;font-size:13px;font-weight:700;letter-spacing:0.05em;text-transform:uppercase;vertical-align:middle;">${escapeHtml(status)}</span>
    </td>
  </tr>
</table>
${subtitle ? `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:${TASK_SUMMARY_MUTED};margin:0 0 10px 0;">${escapeHtml(subtitle)}</div>` : ""}
${metrics}
${callout ? `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:${TASK_SUMMARY_TEXT};background:#0a0a0a;padding:10px 12px;margin:10px 0 0 0;border-radius:4px;">${escapeHtml(callout)}</div>` : ""}
${
  columns.length > 0
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:14px 0 0 0;"><tr>${columns.join("")}</tr></table>`
    : ""
}`,
    tone.border,
  );
}

function renderFooter(draft: TaskSummaryEmailDraft): string {
  const text = draft.footerText.trim();
  if (!text) return "";
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:12px;color:${TASK_SUMMARY_MUTED};text-align:center;padding:8px 0 0 0;">${escapeHtml(text)}</div>`;
}

function renderChangelogEntry(entry: TaskSummaryChangelogEntry): string {
  const title = entry.title.trim();
  if (!title) return "";
  const summary = entry.summary.trim();
  const highlights = entry.highlights
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => `<li style="margin:0 0 8px 0;">${escapeHtml(item)}</li>`)
    .join("");
  const sections = entry.sections
    .map((section) => {
      const items = section.items
        .map((item) => item.trim())
        .filter(Boolean)
        .map((item) => `<li style="margin:0 0 8px 0;">${escapeHtml(item)}</li>`)
        .join("");
      if (!section.heading.trim() || !items) return "";
      return `<div style="margin:14px 0 0 0;">
  <div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;font-weight:700;color:${TASK_SUMMARY_TEXT};margin:0 0 8px 0;">${escapeHtml(section.heading.trim())}</div>
  <ul style="margin:0;padding:0 0 0 18px;color:${TASK_SUMMARY_TEXT};font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;">${items}</ul>
</div>`;
    })
    .filter(Boolean)
    .join("");
  return cardShell(
    `${sectionHeading("Neo Digital Changelog", TASK_SUMMARY_ACCENT)}
<div style="font-family:Arial,Helvetica,sans-serif;font-size:18px;font-weight:700;color:${TASK_SUMMARY_TEXT};margin:0 0 6px 0;line-height:1.3;">${escapeHtml(title)}</div>
${entry.date ? `<div style="font-family:Arial,Helvetica,sans-serif;font-size:13px;color:${TASK_SUMMARY_MUTED};margin:0 0 10px 0;">${escapeHtml(entry.date)}</div>` : ""}
${summary ? `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;color:${TASK_SUMMARY_TEXT};line-height:1.55;margin:0 0 10px 0;">${escapeHtml(summary)}</div>` : ""}
${
  highlights
    ? `<div style="margin:0 0 0 0;">
  <div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;font-weight:700;color:${TASK_SUMMARY_TEXT};margin:0 0 8px 0;">Highlights</div>
  <ul style="margin:0;padding:0 0 0 18px;color:${TASK_SUMMARY_TEXT};font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;">${highlights}</ul>
</div>`
    : ""
}
${sections}`,
    TASK_SUMMARY_ACCENT,
  );
}

function renderChangelog(draft: TaskSummaryEmailDraft): string {
  return (draft.changelogEntries ?? []).map(renderChangelogEntry).filter(Boolean).join("\n");
}

function orderedEnabledSections(draft: TaskSummaryEmailDraft): TaskSummarySectionId[] {
  const order: TaskSummarySectionId[] =
    draft.sectionOrder?.length > 0
      ? draft.sectionOrder
      : [
          "executive",
          "lookingAtNext",
          "waitingOnYou",
          "siteCards",
          "acrossAllAccounts",
          "changelog",
          "footer",
        ];
  return order.filter((id) => draft.sectionEnabled?.[id] !== false);
}

export function buildTaskSummaryEmailHtml(draft: TaskSummaryEmailDraft): string {
  const parts: string[] = [];
  for (const section of orderedEnabledSections(draft)) {
    if (section === "executive") parts.push(renderExecutive(draft));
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
    if (section === "siteCards") {
      for (const card of draft.siteCards) {
        parts.push(renderSiteCard(card));
      }
    }
    if (section === "acrossAllAccounts") {
      parts.push(
        renderListSection("Across all accounts", draft.acrossAllAccounts, {
          boldLeadIn: true,
        }),
      );
    }
    if (section === "changelog") parts.push(renderChangelog(draft));
    if (section === "footer") parts.push(renderFooter(draft));
  }

  const heading = draft.reportHeading.trim() || "Neo Digital Weekly";
  const range = draft.dateRangeLabel.trim();

  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:${TASK_SUMMARY_SHELL_BG};">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${TASK_SUMMARY_SHELL_BG};">
    <tr>
      <td align="center" style="padding:24px 12px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:680px;margin:0 auto;">
          <tr>
            <td style="padding:0 0 18px 0;text-align:left;">
              <div style="font-family:Arial,Helvetica,sans-serif;font-size:28px;font-weight:700;color:${TASK_SUMMARY_TEXT};line-height:1.2;">${escapeHtml(heading)}</div>
              ${range ? `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:${TASK_SUMMARY_MUTED};margin-top:6px;">${escapeHtml(range)}</div>` : ""}
            </td>
          </tr>
          <tr>
            <td>${parts.filter(Boolean).join("\n")}</td>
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
  const heading = draft.reportHeading.trim() || "Neo Digital Weekly";
  lines.push(heading);
  if (draft.dateRangeLabel.trim()) lines.push(draft.dateRangeLabel.trim());
  lines.push("");

  for (const section of orderedEnabledSections(draft)) {
    if (section === "executive") {
      if (draft.executiveHeadline.trim() || draft.executiveSummary.trim() || draft.rollupLine.trim()) {
        lines.push("EXECUTIVE SUMMARY");
        if (draft.executiveHeadline.trim()) lines.push(draft.executiveHeadline.trim());
        if (draft.executiveSummary.trim()) lines.push(draft.executiveSummary.trim());
        if (draft.rollupLine.trim()) lines.push(draft.rollupLine.trim());
        lines.push("");
      }
    }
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
    if (section === "siteCards") {
      for (const card of draft.siteCards) {
        if (!card.enabled) continue;
        const tone = toneMeta(card.tone);
        lines.push(`${card.siteName} · ${card.statusLabel.trim() || tone.label}`);
        if (card.subtitle.trim()) lines.push(card.subtitle.trim());
        for (const metric of card.metricLines.map((m) => m.trim()).filter(Boolean)) {
          lines.push(`  ${metric}`);
        }
        if (card.callout.trim()) lines.push(`  Note: ${card.callout.trim()}`);
        const inHand = bulletListText(card.inHand, "    ");
        if (inHand) {
          lines.push("  In hand:");
          lines.push(inHand);
        }
        const done = bulletListText(card.doneThisWeek, "    ");
        if (done) {
          lines.push("  Done this week:");
          lines.push(done);
        }
        lines.push("");
      }
    }
    if (section === "acrossAllAccounts") {
      const body = bulletListText(draft.acrossAllAccounts);
      if (body) {
        lines.push("ACROSS ALL ACCOUNTS");
        lines.push(body);
        lines.push("");
      }
    }
    if (section === "changelog") {
      for (const entry of draft.changelogEntries ?? []) {
        if (!entry.title.trim()) continue;
        lines.push("NEO DIGITAL CHANGELOG");
        lines.push(entry.title.trim());
        if (entry.date.trim()) lines.push(entry.date.trim());
        if (entry.summary.trim()) lines.push(entry.summary.trim());
        if (entry.highlights.length > 0) {
          lines.push("Highlights:");
          for (const item of entry.highlights) {
            if (item.trim()) lines.push(`  - ${item.trim()}`);
          }
        }
        for (const sectionBlock of entry.sections) {
          if (!sectionBlock.heading.trim()) continue;
          lines.push(sectionBlock.heading.trim());
          for (const item of sectionBlock.items) {
            if (item.trim()) lines.push(`  - ${item.trim()}`);
          }
        }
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
  return {
    subject: draft.subject.trim() || "Neo Digital Weekly",
    html: buildTaskSummaryEmailHtml(draft),
    text: buildTaskSummaryEmailText(draft),
  };
}
