/**
 * Gmail-safe dark-card HTML + plain-text builders for Weekly Summary Email.
 */

import {
  groupTaskSummaryListItems,
  type TaskSummaryChangelogEntry,
  type TaskSummaryEmailDraft,
  type TaskSummaryListItem,
  type TaskSummarySectionId,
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
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0;border-collapse:collapse;">${rows
    .map((item, index) => {
      const isLast = index === rows.length - 1;
      const body = boldLeadIn
        ? formatLeadInHtml(item.text)
        : escapeHtml(item.text.trim());
      const marker = numbered
        ? `<td style="width:28px;vertical-align:top;padding:12px 8px 12px 0;font-family:Arial,Helvetica,sans-serif;font-size:15px;font-weight:700;color:${TASK_SUMMARY_ACCENT};line-height:1.55;">${index + 1}.</td>`
        : `<td style="width:16px;vertical-align:top;padding:12px 8px 12px 0;font-family:Arial,Helvetica,sans-serif;font-size:15px;color:${TASK_SUMMARY_ACCENT};line-height:1.55;">•</td>`;
      return `<tr>
  ${marker}
  <td style="vertical-align:top;padding:12px 0;${isLast ? "" : DIVIDER}font-family:Arial,Helvetica,sans-serif;font-size:15px;color:${TASK_SUMMARY_TEXT};line-height:1.55;">${body}</td>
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
    .map((item) => `${indent}- ${item.text.trim()}`)
    .join("\n");
}

function groupedBulletListHtml(items: TaskSummaryListItem[]): string {
  const buckets = groupTaskSummaryListItems(items);
  if (buckets.length === 0) return "";
  return buckets
    .map((bucket, bucketIndex) => {
      const heading = bucket.group
        ? `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;font-weight:700;color:${TASK_SUMMARY_TEXT};margin:${bucketIndex > 0 ? "14px" : "0"} 0 6px 0;line-height:1.4;">${escapeHtml(bucket.group)}</div>`
        : bucketIndex > 0
          ? `<div style="height:10px;line-height:10px;font-size:0;">&nbsp;</div>`
          : "";
      return `${heading}${dividerListHtml(bucket.items)}`;
    })
    .join("");
}

function groupedBulletListText(items: TaskSummaryListItem[], indent = "  "): string {
  const buckets = groupTaskSummaryListItems(items);
  if (buckets.length === 0) return "";
  return buckets
    .map((bucket) => {
      const lines: string[] = [];
      if (bucket.group) lines.push(`${indent}${bucket.group}`);
      for (const item of bucket.items) {
        lines.push(`${indent}- ${item.text.trim()}`);
      }
      return lines.join("\n");
    })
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
  const bullets = bulletListHtml(draft.executiveSummary);
  const googleNews = (draft.executiveGoogleNews ?? "").trim();
  if (!headline && !bullets && !googleNews) return "";
  const googleNewsBlock = googleNews
    ? `<div style="margin:14px 0 0 0;padding:14px 0 0 0;border-top:1px solid #27272a;">
  ${sectionHeading("Google News", "#22d3ee")}
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0;border-collapse:collapse;">
    <tr>
      <td style="width:16px;vertical-align:top;padding:4px 8px 4px 0;font-family:Arial,Helvetica,sans-serif;font-size:15px;color:#22d3ee;line-height:1.55;">•</td>
      <td style="vertical-align:top;padding:4px 0;font-family:Arial,Helvetica,sans-serif;font-size:15px;color:${TASK_SUMMARY_TEXT};line-height:1.55;">${escapeHtml(googleNews)}</td>
    </tr>
  </table>
</div>`
    : "";
  return cardShell(
    `${sectionHeading("Executive summary")}
${headline ? `<div style="font-family:Arial,Helvetica,sans-serif;font-size:22px;font-weight:700;color:${TASK_SUMMARY_TEXT};margin:0 0 10px 0;line-height:1.3;">${escapeHtml(headline)}</div>` : ""}
${bullets ? `<div style="margin:0;">${bullets}</div>` : ""}
${googleNewsBlock}`,
  );
}

function renderListSection(
  label: string,
  items: TaskSummaryListItem[],
  opts?: {
    borderColor?: string;
    headingColor?: string;
    numbered?: boolean;
    boldLeadIn?: boolean;
    grouped?: boolean;
  },
): string {
  const list = opts?.numbered
    ? numberedListHtml(items)
    : opts?.grouped
      ? groupedBulletListHtml(items)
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
          "doneThisWeek",
          "inProgress",
          "changelog",
          "seoUpdates",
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
    if (section === "doneThisWeek") {
      parts.push(
        renderListSection("Done this week", draft.doneThisWeek, {
          borderColor: TASK_SUMMARY_ACCENT,
          headingColor: TASK_SUMMARY_ACCENT,
          grouped: true,
        }),
      );
    }
    if (section === "inProgress") {
      parts.push(
        renderListSection("In progress", draft.inProgress, {
          borderColor: "#52525b",
          grouped: true,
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
<body style="margin:0;padding:0;background:${TASK_SUMMARY_SHELL_BG};">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${TASK_SUMMARY_SHELL_BG};">
    <tr>
      <td align="center" style="padding:16px 12px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:680px;margin:0 auto;">
          <tr>
            <td style="padding:0 0 12px 0;text-align:left;">
              <div style="font-family:Arial,Helvetica,sans-serif;font-size:22px;font-weight:700;color:${TASK_SUMMARY_TEXT};line-height:1.2;">Neo Digital Weekly</div>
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
  lines.push("Neo Digital Weekly");
  lines.push("");

  for (const section of orderedEnabledSections(draft)) {
    if (section === "executive") {
      const execBullets = bulletListText(draft.executiveSummary);
      const googleNews = (draft.executiveGoogleNews ?? "").trim();
      if (draft.executiveHeadline.trim() || execBullets || googleNews) {
        lines.push("EXECUTIVE SUMMARY");
        if (draft.executiveHeadline.trim()) lines.push(draft.executiveHeadline.trim());
        if (execBullets) lines.push(execBullets);
        if (googleNews) {
          lines.push("");
          lines.push("GOOGLE NEWS");
          lines.push(`  - ${googleNews}`);
        }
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
    if (section === "doneThisWeek") {
      const body = groupedBulletListText(draft.doneThisWeek);
      if (body) {
        lines.push("DONE THIS WEEK");
        lines.push(body);
        lines.push("");
      }
    }
    if (section === "inProgress") {
      const body = groupedBulletListText(draft.inProgress);
      if (body) {
        lines.push("IN PROGRESS");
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
    subject: draft.subject.trim() || "Neo Digital Weekly",
    html: override || buildTaskSummaryEmailHtml(draft),
    text: buildTaskSummaryEmailText(draft),
  };
}
