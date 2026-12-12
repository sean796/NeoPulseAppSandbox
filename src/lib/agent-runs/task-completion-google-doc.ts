import type { AgentRun, AgentRunResult, NeoMcpPageEditRow } from "@/lib/agent-runs-types";
import type { WordPressSite } from "@/components/IntegrationsTab";
import { createPlanReceiptGoogleDoc } from "@/lib/reporting/reporting-outcomes-api";
import { addTaskNote, fetchTaskDetail, updateTask } from "@/lib/tasks-api";
import type { TaskLink, TeamTask } from "@/lib/tasks-types";
import { markdownToHtml } from "@/lib/markdown-to-html";

interface PageChangeRow {
  element: string;
  before: string;
  after: string;
}

interface PageBlock {
  heading: string;
  url: string;
  kind: "New Page" | "Updated Page";
  rows: PageChangeRow[];
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function cleanDocText(text: string): string {
  return text
    .replace(/\u2014/g, ", ")
    .replace(/\u2013/g, "-")
    .replace(/\s*\((?:history_id|version|post_id)[^)]*\)/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

function formatReportDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
}

function domainFromUrl(siteUrl: string | undefined, fallbackUrl: string): string {
  const raw = (siteUrl || fallbackUrl || "").trim();
  try {
    return new URL(raw.startsWith("http") ? raw : `https://${raw}`).hostname.replace(/^www\./, "");
  } catch {
    return raw.replace(/^https?:\/\//, "").replace(/\/$/, "") || "client site";
  }
}

function shortPath(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.pathname && parsed.pathname !== "/" ? parsed.pathname : parsed.hostname;
  } catch {
    return url;
  }
}

function pageHeading(url: string, label?: string): string {
  const cleaned = cleanDocText(label || "");
  if (cleaned) return cleaned;
  return shortPath(url);
}

function humanizeFieldName(raw: string): string {
  const k = raw.trim().toLowerCase();
  if (!k || k === "summary") return "Page Update";
  if (k.includes("faqpage") || k.includes("faq_schema") || (k.includes("schema") && k.includes("faq"))) {
    return "FAQ";
  }
  if (k.includes("schema")) return "Structured Data Schema";
  if (k.includes("seo_extra_text") || k.includes("description_area") || k.includes("seo_faq")) {
    return "FAQ";
  }
  if (k.includes("rank_math_title") || k.includes("seo_title") || k === "seo title" || k.includes("google title")) {
    return "Google Title";
  }
  if (k.includes("rank_math_description") || k.includes("meta_description") || k === "meta description") {
    return "Meta Description";
  }
  if (k.includes("focus_keyword") || k.includes("focus keyword")) return "Focus Keyword";
  if (k.includes("post_content") || k === "page content" || k.includes("opening")) return "Answer paragraph at the top of the page";
  if (k.includes("post_title") || k === "post title" || k.includes("h1") || k.includes("heading")) {
    return "Page Title (H1)";
  }
  if (k.includes("internal") && k.includes("link")) return "Internal Link Added";
  if (k.includes("citation") || k.includes("research")) return "Research Citations";
  return raw
    .replace(/^(?:customfields|custom_fields|neopulseseoandschema|neo_pulse)\./i, "")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function displayCell(value: string, emptyLabel: string): string {
  const cleaned = cleanDocText(value);
  return cleaned || emptyLabel;
}

function collectCompletedUrls(result: AgentRunResult): Array<{ url: string; label?: string }> {
  const byUrl = new Map<string, string | undefined>();
  const summaries = result.checkpoint?.completedUrlSummaries ?? [];
  for (const entry of summaries) {
    const url = (entry.url ?? "").trim();
    if (!url) continue;
    const label = (entry.postTitle ?? "").trim() || undefined;
    byUrl.set(url, label);
  }
  const rawLists = [
    result.checkpoint?.uploadedUrls ?? [],
    result.checkpoint?.completedUrls ?? [],
    result.urls ?? [],
    (result.pageEdits ?? []).map((e) => e.url),
  ];
  for (const list of rawLists) {
    for (const raw of list) {
      const url = (raw ?? "").trim();
      if (!url) continue;
      if (!byUrl.has(url)) {
        byUrl.set(url, undefined);
      }
    }
  }
  return Array.from(byUrl.entries()).map(([url, label]) => ({ url, label }));
}

function isNewPage(edit: NeoMcpPageEditRow): boolean {
  const label = `${edit.actionLabel ?? ""} ${edit.summary ?? ""}`.toLowerCase();
  return label.includes("new page") || label.includes("created") || label.includes("published");
}

function pushIfChanged(rows: PageChangeRow[], element: string, beforeRaw: string, afterRaw: string) {
  const before = displayCell(beforeRaw, "Not set");
  const after = displayCell(afterRaw, "Not set");
  if (before === after) return;
  rows.push({ element, before, after });
}

function rowsFromEdit(edit: NeoMcpPageEditRow): PageChangeRow[] {
  const rows: PageChangeRow[] = [];
  const isNew = isNewPage(edit);
  if (Array.isArray(edit.changes) && edit.changes.length > 0) {
    for (const change of edit.changes) {
      const before = displayCell(change.before, "Not set");
      const after = displayCell(change.after, "Updated");
      if (!isNew && before === after) continue;
      rows.push({
        element: humanizeFieldName(change.field),
        before: isNew ? "" : before,
        after,
      });
    }
    return rows;
  }

  if (isNew) {
    const after = edit.after;
    if (after?.title) rows.push({ element: "Page Title (H1)", before: "", after: displayCell(after.title, "Not set") });
    if (after?.rankMathTitle) rows.push({ element: "Google Title", before: "", after: displayCell(after.rankMathTitle, "Not set") });
    if (after?.rankMathDescription) rows.push({ element: "Meta Description", before: "", after: displayCell(after.rankMathDescription, "Not set") });
    return rows;
  }

  if (edit.before && edit.after) {
    pushIfChanged(rows, "Page Title (H1)", edit.before.title, edit.after.title);
    pushIfChanged(rows, "Google Title", edit.before.rankMathTitle, edit.after.rankMathTitle);
    pushIfChanged(rows, "Meta Description", edit.before.rankMathDescription, edit.after.rankMathDescription);
    const beforeSchemas = edit.before.schemaTypes.join(", ");
    const afterSchemas = edit.after.schemaTypes.join(", ");
    pushIfChanged(rows, "Structured Data Schema", beforeSchemas, afterSchemas);
    return rows;
  }

  return rows;
}

function buildPageBlocks(result: AgentRunResult): PageBlock[] {
  const labels = new Map(collectCompletedUrls(result).map((item) => [item.url, item.label]));
  const pageEdits = Array.isArray(result.pageEdits) ? result.pageEdits : [];
  if (pageEdits.length > 0) {
    return pageEdits.map((edit) => ({
      heading: pageHeading(edit.url, labels.get(edit.url) || edit.after?.title),
      url: edit.url,
      kind: isNewPage(edit) ? "New Page" : "Updated Page",
      rows: rowsFromEdit(edit),
    }));
  }
  return collectCompletedUrls(result).map((item) => ({
    heading: pageHeading(item.url, item.label),
    url: item.url,
    kind: "New Page",
    rows: [
      {
        element: "Page Title (H1)",
        before: "",
        after: item.label ? cleanDocText(item.label) : item.url,
      },
    ],
  }));
}

function nextStepCopy(result: AgentRunResult, pageCount: number): string {
  const pages = pageCount === 1 ? "the live page above" : "the live pages above";
  const summary = cleanDocText(result.message?.trim() || "");
  if (summary) {
    const ended = /[.!?]$/.test(summary) ? summary : `${summary}.`;
    return `${ended} Review ${pages} and confirm the quoted Before and After copy matches what is live.`;
  }
  return `Review ${pages} and confirm the quoted Before and After copy matches what is live. Check Search Console indexing over the next 7 days.`;
}

function originalTaskText(value: string): string {
  return value.replace(/\u2014/g, ", ").replace(/\u2013/g, "-").trim();
}

function originalTaskLines(task: TeamTask | null, run: AgentRun): { title: string; description: string } {
  const title = originalTaskText(task?.title || run.taskTitle || run.title || "");
  const description = originalTaskText(task?.description || "");
  return { title, description };
}

function originalTaskHtml(task: TeamTask | null, run: AgentRun): string {
  const original = originalTaskLines(task, run);
  if (!original.title && !original.description) return "";
  const body = original.description ? markdownToHtml(original.description) : "";
  return `<h2 style="font-family:Lato,Arial,sans-serif;font-size:15pt;font-weight:700;color:#111315;margin:0 0 8px;">Original Task</h2>
  ${original.title ? `<p style="margin:0 0 12px;font-family:Lato,Arial,sans-serif;font-size:12pt;font-weight:700;color:#111315;">${escapeHtml(original.title)}</p>` : ""}
  ${body}`;
}

function docTitle(siteName: string, taskTitle: string): string {
  const title = cleanDocText(taskTitle || "Task");
  if (title.toLowerCase().startsWith(siteName.toLowerCase())) return title;
  return `${siteName}: ${title}`;
}

export function buildTaskCompletionGoogleDocMarkdown(args: {
  run: AgentRun;
  result: AgentRunResult;
  task: TeamTask | null;
  siteName: string;
  siteUrl?: string;
  completedAtIso: string;
}): string {
  const { run, result, task, siteName, siteUrl, completedAtIso } = args;
  const title = docTitle(siteName, (task?.title || run.taskTitle || run.title || "Task").trim());
  const pages = buildPageBlocks(result);
  const reportDate = formatReportDate(completedAtIso);
  const domain = domainFromUrl(siteUrl, pages[0]?.url || "");
  const cell = (v: string) => v.replace(/\|/g, "\\|").replace(/\r?\n/g, " ").trim() || "Not set";

  const original = originalTaskLines(task, run);
  const lines: string[] = [
    `# ${title}`,
    `Exact Before & After Change Log · ${reportDate} · ${domain}`,
    "",
  ];
  if (original.title || original.description) {
    lines.push("## Original Task", "");
    if (original.title) lines.push(original.title, "");
    if (original.description) lines.push(original.description, "");
  }

  pages.forEach((page, index) => {
    if (index > 0) lines.push("", "---", "");
    lines.push(`## ${index + 1}. ${page.heading} (${page.kind})`, page.url, "");
    if (page.kind === "New Page") {
      lines.push("| Element | Content |", "| --- | --- |");
      for (const row of page.rows) {
        lines.push(`| ${cell(row.element)} | ${cell(row.after)} |`);
      }
    } else {
      lines.push("| Element | Before | After |", "| --- | --- | --- |");
      for (const row of page.rows) {
        lines.push(`| ${cell(row.element)} | ${cell(row.before)} | ${cell(row.after)} |`);
      }
    }
  });

  lines.push("", "## Next Step", nextStepCopy(result, pages.length));
  return lines.join("\n");
}

export function buildTaskCompletionGoogleDocHtml(args: {
  run: AgentRun;
  result: AgentRunResult;
  task: TeamTask | null;
  siteName: string;
  siteUrl?: string;
  completedAtIso: string;
}): string {
  const { run, result, task, siteName, siteUrl, completedAtIso } = args;
  const title = docTitle(siteName, (task?.title || run.taskTitle || run.title || "Task").trim());
  const pages = buildPageBlocks(result);
  const reportDate = formatReportDate(completedAtIso);
  const domain = domainFromUrl(siteUrl, pages[0]?.url || "");

  const pageHtml = pages
    .map((page, index) => {
      const breakStyle = index === 0 ? "" : "page-break-before:always;";
      const isNew = page.kind === "New Page";
      const rows = page.rows
        .map((row, rowIndex) => {
          const rowBg = rowIndex % 2 === 1 ? "#f9fafb" : "#ffffff";
          if (isNew) {
            return `<tr style="background-color:${rowBg};">
            <td width="28%" valign="top" style="border:1px solid #e4e4e7;padding:10px;font-weight:700;color:#111827;width:28%;">${escapeHtml(row.element)}</td>
            <td width="72%" valign="top" style="border:1px solid #e4e4e7;padding:10px;color:#111827;width:72%;">${escapeHtml(row.after)}</td>
          </tr>`;
          }
          return `<tr style="background-color:${rowBg};">
            <td width="28%" valign="top" style="border:1px solid #e4e4e7;padding:10px;font-weight:700;color:#111827;width:28%;">${escapeHtml(row.element)}</td>
            <td width="34%" valign="top" style="border:1px solid #e4e4e7;padding:10px;color:#4b5563;width:34%;">${escapeHtml(row.before)}</td>
            <td width="38%" valign="top" style="border:1px solid #e4e4e7;padding:10px;color:#111827;width:38%;">${escapeHtml(row.after)}</td>
          </tr>`;
        })
        .join("");
      const header = isNew
        ? `<tr style="background-color:#18181b;color:#ffffff;">
              <th align="left" width="28%" style="border:1px solid #e4e4e7;padding:10px;font-weight:700;width:28%;">Element</th>
              <th align="left" width="72%" style="border:1px solid #e4e4e7;padding:10px;font-weight:700;width:72%;">Content</th>
            </tr>`
        : `<tr style="background-color:#18181b;color:#ffffff;">
              <th align="left" width="28%" style="border:1px solid #e4e4e7;padding:10px;font-weight:700;width:28%;">Element</th>
              <th align="left" width="34%" style="border:1px solid #e4e4e7;padding:10px;font-weight:700;width:34%;">Before</th>
              <th align="left" width="38%" style="border:1px solid #e4e4e7;padding:10px;font-weight:700;width:38%;">After</th>
            </tr>`;
      return `<div style="${breakStyle}">
        <h2 style="font-family:Lato,Arial,sans-serif;font-size:15pt;font-weight:700;color:#111315;margin:22px 0 8px;">${index + 1}. ${escapeHtml(page.heading)} (${page.kind})</h2>
        <p style="margin:0 0 12px;font-family:Lato,Arial,sans-serif;font-size:12pt;"><a href="${escapeHtml(page.url)}" style="color:#1d4ed8;text-decoration:none;">${escapeHtml(page.url)}</a></p>
        <table width="100%" cellpadding="10" cellspacing="0" border="0" style="border-collapse:collapse;font-family:Lato,Arial,sans-serif;font-size:12pt;margin-bottom:18px;">
          <thead>
            ${header}
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>`;
    })
    .join("");

  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>${escapeHtml(title)}</title></head>
<body style="font-family:Lato,Arial,sans-serif;font-size:12pt;line-height:1.6;color:#111827;margin:0;padding:24px;background-color:#ffffff;">
  <h1 style="margin:0 0 8px;font-family:Lato,Arial,sans-serif;font-size:20pt;font-weight:700;color:#111315;line-height:1.25;">${escapeHtml(title)}</h1>
  <p style="margin:0 0 10px;font-family:Lato,Arial,sans-serif;font-size:12pt;color:#3f3f46;">Exact Before &amp; After Change Log · ${escapeHtml(reportDate)} · ${escapeHtml(domain)}</p>
  <div style="height:4px;background-color:#84bd00;margin:0 0 22px;"></div>
  ${originalTaskHtml(task, run)}
  ${pageHtml}
  <h2 style="font-family:Lato,Arial,sans-serif;font-size:15pt;font-weight:700;color:#111315;margin:26px 0 8px;">Next Step</h2>
  <p style="margin:0;font-family:Lato,Arial,sans-serif;font-size:12pt;line-height:1.6;color:#1f2937;">${escapeHtml(nextStepCopy(result, pages.length))}</p>
</body>
</html>`;
}

function resolveSiteMeta(
  run: AgentRun,
  task: TeamTask | null,
  sites: WordPressSite[],
): { siteName: string; siteUrl?: string } {
  const siteId = (task?.wordpressSiteId || run.context?.siteId || "").trim();
  const matched = siteId ? sites.find((s) => s.id === siteId) : undefined;
  if (matched) {
    return { siteName: matched.name || "Client", siteUrl: matched.siteUrl || undefined };
  }
  const titlePrefix = (task?.title || run.taskTitle || "").split(":")[0]?.trim();
  if (titlePrefix && titlePrefix.length <= 48 && (task?.title || run.taskTitle || "").includes(":")) {
    return { siteName: titlePrefix };
  }
  return { siteName: "Client" };
}

export async function attachCompletionGoogleDocToTask(args: {
  run: AgentRun;
  result: AgentRunResult;
  sites?: WordPressSite[];
}): Promise<{ ok: boolean; webViewLink?: string; error?: string }> {
  const { run, result, sites = [] } = args;
  if (!(run.teamId > 0) || !(run.taskId > 0)) {
    return { ok: false, error: "Run is not linked to a task" };
  }

  const detail = await fetchTaskDetail(run.teamId, run.taskId);
  const task = detail.task;
  const { siteName, siteUrl } = resolveSiteMeta(run, task, sites);
  const completedAtIso = new Date().toISOString();

  const markdownContent = buildTaskCompletionGoogleDocMarkdown({
    run,
    result,
    task,
    siteName,
    siteUrl,
    completedAtIso,
  });
  const htmlContent = buildTaskCompletionGoogleDocHtml({
    run,
    result,
    task,
    siteName,
    siteUrl,
    completedAtIso,
  });

  const rawTitle = `${siteName} - ${(task?.title || run.taskTitle || run.title || "Task").trim()} - Exact Before and After`;
  const docTitleSafe = rawTitle.replace(/&/g, "and");
  const created = await createPlanReceiptGoogleDoc({
    siteName,
    title: docTitleSafe,
    markdownContent,
    htmlContent,
  });

  if (!created.ok || !created.webViewLink) {
    return { ok: false, error: created.error ?? "Failed to create completion Google Doc" };
  }

  const docUrl = created.webViewLink;
  const existingLinks: TaskLink[] = Array.isArray(task?.links) ? task.links : [];
  const alreadyLinked = existingLinks.some((l) => l.url.trim() === docUrl);
  const nextLinks: TaskLink[] = alreadyLinked
    ? existingLinks
    : [...existingLinks, { url: docUrl, label: "Exact Before and After (Google Doc)" }];

  await updateTask(run.teamId, run.taskId, { links: nextLinks });

  const urls = collectCompletedUrls(result);
  const noteLines = [
    `Exact Before and After (Google Doc): ${docUrl}`,
    urls.length > 0
      ? `Completed URLs (${urls.length}): ${urls.slice(0, 5).map((u) => u.url).join(", ")}${urls.length > 5 ? " ..." : ""}`
      : "",
  ].filter(Boolean);

  await addTaskNote(run.teamId, run.taskId, noteLines.join("\n"));

  return { ok: true, webViewLink: docUrl };
}
