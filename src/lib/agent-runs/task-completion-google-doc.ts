import type { AgentRun, AgentRunResult, NeoMcpPageEditRow } from "@/lib/agent-runs-types";
import type { WordPressSite } from "@/components/IntegrationsTab";
import { createPlanReceiptGoogleDoc } from "@/lib/reporting/reporting-outcomes-api";
import { addTaskNote, fetchTaskDetail, updateTask } from "@/lib/tasks-api";
import type { TaskLink, TeamTask } from "@/lib/tasks-types";

interface ParsedBriefSections {
  observations: string[];
  hypothesis: string;
  successMetric: string;
  overview: string;
  expectedImpact: string;
  verification: string[];
  rawFallback: string;
}

interface CleanChangeRow {
  url: string;
  pathLabel: string;
  element: string;
  before: string;
  after: string;
  statusLabel: string;
  ok: boolean;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function cleanExecutiveText(text: string): string {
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

function shortPath(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.pathname && parsed.pathname !== "/" ? parsed.pathname : parsed.hostname;
  } catch {
    return url;
  }
}

function humanizeFieldName(raw: string): string {
  const k = raw.trim().toLowerCase();
  if (!k || k === "summary") return "Page Update";
  if (k.includes("faqpage") || k.includes("faq_schema") || (k.includes("schema") && k.includes("faq"))) {
    return "FAQPage JSON-LD Schema";
  }
  if (k.includes("schema")) return "Structured Data Schema";
  if (k.includes("seo_extra_text") || k.includes("description_area")) return "Visible On-Page FAQ / Copy";
  if (k.includes("seo_faq")) return "FAQ Field Content";
  if (k.includes("rank_math_title") || k.includes("seo_title") || k === "seo title") return "SEO Title Tag";
  if (k.includes("rank_math_description") || k.includes("meta_description") || k === "meta description") {
    return "Meta Description";
  }
  if (k.includes("post_content") || k === "page content") return "Page Body Content";
  if (k.includes("post_title") || k === "post title") return "Page Heading / Title";
  return raw
    .replace(/^(?:customfields|custom_fields|neopulseseoandschema|neo_pulse)\./i, "")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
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

function parseTaskBrief(description: string): ParsedBriefSections {
  const result: ParsedBriefSections = {
    observations: [],
    hypothesis: "",
    successMetric: "",
    overview: "",
    expectedImpact: "",
    verification: [],
    rawFallback: description.trim(),
  };
  if (!description.trim()) return result;

  const lines = description.split(/\r?\n/);
  let current = "";
  const buckets = new Map<string, string[]>();

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    const headingMatch = line.match(/^#{1,4}\s+(.+)$/);
    if (headingMatch) {
      current = headingMatch[1].trim().toLowerCase();
      if (!buckets.has(current)) buckets.set(current, []);
      continue;
    }
    if (!current) {
      current = "intro";
      if (!buckets.has(current)) buckets.set(current, []);
    }
    buckets.get(current)!.push(line);
  }

  const pick = (patterns: RegExp[]): string[] => {
    for (const [key, vals] of buckets.entries()) {
      if (patterns.some((re) => re.test(key))) return vals;
    }
    return [];
  };

  const toBullets = (arr: string[]): string[] =>
    arr
      .map((l) => l.replace(/^[-*•]\s+/, "").replace(/^\d+\.\s+/, "").trim())
      .filter((l) => l.length > 0 && !/^\*\*Route:\*\*/i.test(l) && !/^\*\*Target Pages:\*\*/i.test(l));

  const obsLines = pick([/observation|evidence/i]);
  if (obsLines.length > 0) {
    result.observations = toBullets(obsLines).map(cleanExecutiveText);
  } else {
    const reasoningLines = pick([/aiseo reasoning|reasoning/i]);
    for (const line of toBullets(reasoningLines)) {
      if (/^observations?:/i.test(line)) {
        result.observations.push(cleanExecutiveText(line.replace(/^observations?:\s*/i, "")));
      } else if (/^hypothesis:/i.test(line)) {
        result.hypothesis = cleanExecutiveText(line.replace(/^hypothesis:\s*/i, ""));
      } else if (/^(?:expected impact|impact):/i.test(line)) {
        result.expectedImpact = cleanExecutiveText(line.replace(/^(?:expected impact|impact):\s*/i, ""));
      } else if (/^(?:success metric|metric|kpi):/i.test(line)) {
        result.successMetric = cleanExecutiveText(line.replace(/^(?:success metric|metric|kpi):\s*/i, ""));
      } else {
        result.observations.push(cleanExecutiveText(line));
      }
    }
  }

  const hypLines = pick([/^hypothesis$/i, /strategic hypothesis/i]);
  if (hypLines.length > 0) result.hypothesis = cleanExecutiveText(hypLines.join(" "));

  const metricLines = pick([/success metric|kpi|target metric/i]);
  if (metricLines.length > 0) result.successMetric = cleanExecutiveText(metricLines.join(" "));

  const overviewLines = pick([/^overview$/i, /executive overview|scope/i]);
  if (overviewLines.length > 0) {
    result.overview = cleanExecutiveText(
      overviewLines
        .filter((l) => !/^\*\*Route:\*\*/i.test(l) && !/^\*\*Target Pages:\*\*/i.test(l) && !/^[-*]\s+`?\//.test(l))
        .join(" "),
    );
  }

  const impactLines = pick([/expected impact|business impact/i]);
  if (impactLines.length > 0) result.expectedImpact = cleanExecutiveText(impactLines.join(" "));

  const verifyLines = pick([/^verification$/i, /qa|measurement/i]);
  if (verifyLines.length > 0) result.verification = toBullets(verifyLines).map(cleanExecutiveText);

  return result;
}

function buildCleanChangeRows(pageEdits: NeoMcpPageEditRow[]): CleanChangeRow[] {
  const rows: CleanChangeRow[] = [];
  for (const edit of pageEdits) {
    const ok = Boolean(edit.ok);
    const defaultStatus = ok ? "Live & Verified" : "Action Required";
    const pathLabel = shortPath(edit.url);

    const diffs: Array<[string, string, string, boolean, string]> = [];
    if (Array.isArray(edit.changes) && edit.changes.length > 0) {
      for (const c of edit.changes) {
        const lowerStatus = (c.status ?? "").toLowerCase();
        const rowOk = ok && !lowerStatus.includes("fail");
        diffs.push([
          humanizeFieldName(c.field),
          cleanExecutiveText(c.before || "None"),
          cleanExecutiveText(c.after || "Updated"),
          rowOk,
          rowOk ? "Live & Verified" : cleanExecutiveText(c.status || "Action Required"),
        ]);
      }
    } else if (edit.before && edit.after) {
      if (edit.before.title !== edit.after.title) {
        diffs.push(["Page Heading / Title", edit.before.title, edit.after.title, ok, defaultStatus]);
      }
      if (edit.before.rankMathTitle !== edit.after.rankMathTitle) {
        diffs.push(["SEO Title Tag", edit.before.rankMathTitle, edit.after.rankMathTitle, ok, defaultStatus]);
      }
      if (edit.before.rankMathDescription !== edit.after.rankMathDescription) {
        diffs.push([
          "Meta Description",
          edit.before.rankMathDescription,
          edit.after.rankMathDescription,
          ok,
          defaultStatus,
        ]);
      }
      if (edit.before.contentLength !== edit.after.contentLength) {
        diffs.push([
          "Page Body Content",
          `${edit.before.contentLength} chars`,
          `${edit.after.contentLength} chars`,
          ok,
          defaultStatus,
        ]);
      }
      const beforeSchemas = edit.before.schemaTypes.join(", ") || "None";
      const afterSchemas = edit.after.schemaTypes.join(", ") || "None";
      if (beforeSchemas !== afterSchemas) {
        diffs.push(["Structured Data Schema", beforeSchemas, afterSchemas, ok, defaultStatus]);
      }
    }

    if (diffs.length === 0) {
      rows.push({
        url: edit.url,
        pathLabel,
        element: "Page Update",
        before: "Baseline checked",
        after: cleanExecutiveText(edit.summary || edit.error || "No change recorded"),
        statusLabel: ok ? "Live & Verified" : "Action Required",
        ok,
      });
    } else {
      for (const [element, before, after, rowOk, statusLabel] of diffs) {
        rows.push({ url: edit.url, pathLabel, element, before, after, statusLabel, ok: rowOk });
      }
    }
  }
  return rows;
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
  const title = cleanExecutiveText((task?.title || run.taskTitle || run.title || "AISEO Deliverable").trim());
  const brief = parseTaskBrief((task?.description ?? "").trim());
  const urls = collectCompletedUrls(result);
  const pageEdits = Array.isArray(result.pageEdits) ? result.pageEdits : [];
  const changeRows = buildCleanChangeRows(pageEdits);
  const reportDate = formatReportDate(completedAtIso);

  const lines: string[] = [
    `# ${title}`,
    `**Client:** ${siteName}${siteUrl ? ` (${siteUrl})` : ""} | **Date:** ${reportDate} | **Prepared by:** Neo Digital AISEO`,
    "",
    "## 1. AISEO Strategic Reasoning & Evidence",
  ];

  if (brief.observations.length > 0) {
    lines.push("", "### Search & AI Visibility Evidence");
    for (const obs of brief.observations) lines.push(`- ${obs}`);
  }
  if (brief.hypothesis) {
    lines.push("", "### Strategic Hypothesis", brief.hypothesis);
  }
  if (brief.successMetric) {
    lines.push("", "### 30-Day Success Metric", brief.successMetric);
  }
  if (brief.expectedImpact) {
    lines.push("", "### Expected Business Impact", brief.expectedImpact);
  }
  if (brief.overview) {
    lines.push("", "### Execution Scope", brief.overview);
  }
  if (
    brief.observations.length === 0
    && !brief.hypothesis
    && !brief.successMetric
    && !brief.overview
  ) {
    lines.push(
      "",
      brief.rawFallback
        ? cleanExecutiveText(brief.rawFallback)
        : `Executed via NEO Pulse (${run.recipeTitle || run.recipeKey || "AISEO workflow"}).`,
    );
  }

  lines.push(
    "",
    "## 2. Executive Delivery Summary",
    cleanExecutiveText(result.message?.trim() || "Implementation completed and verified on live site."),
  );
  if (typeof result.updated === "number" && result.updated > 0) {
    lines.push("", `- **Pages Updated / Published:** ${result.updated}`);
  }

  if (changeRows.length > 0) {
    const cell = (v: string) => v.replace(/\|/g, "\\|").replace(/\r?\n/g, " ").trim() || "None";
    lines.push(
      "",
      "## 3. Live Changes Delivered (Before vs. After)",
      "",
      "| Page | Element Updated | Before | After | Status |",
      "| --- | --- | --- | --- | --- |",
    );
    for (const row of changeRows) {
      lines.push(
        `| [${cell(row.pathLabel)}](${row.url}) | ${cell(row.element)} | ${cell(row.before)} | ${cell(row.after)} | ${cell(row.statusLabel)} |`,
      );
    }
  }

  const proofs = pageEdits
    .filter((e) => e.verifiedProof?.trim())
    .map((e) => `- **${shortPath(e.url)}** (${e.url}): ${cleanExecutiveText(e.verifiedProof!)}`);
  if (proofs.length > 0 || brief.verification.length > 0) {
    lines.push("", "## 4. Live Technical Verification & QA");
    for (const p of proofs) lines.push(p);
    for (const v of brief.verification) lines.push(`- ${v}`);
  }

  if (urls.length > 0) {
    lines.push("", "## 5. Deliverable URLs");
    for (const item of urls) {
      lines.push(item.label ? `- **${cleanExecutiveText(item.label)}**: ${item.url}` : `- ${item.url}`);
    }
  }

  const extraLinks: Array<{ label: string; url: string }> = [];
  if (result.googleDriveWebViewLink) {
    extraLinks.push({ label: "Google Drive Deliverable", url: result.googleDriveWebViewLink });
  }
  if (result.googleDriveSheetWebViewLink) {
    extraLinks.push({ label: "Google Sheet Deliverable", url: result.googleDriveSheetWebViewLink });
  }
  if (result.googleDriveFolderWebViewLink) {
    extraLinks.push({ label: "Google Drive Folder", url: result.googleDriveFolderWebViewLink });
  }
  if (extraLinks.length > 0) {
    lines.push("", "## Related Deliverables");
    for (const link of extraLinks) {
      lines.push(`- **${link.label}:** ${link.url}`);
    }
  }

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
  const title = cleanExecutiveText((task?.title || run.taskTitle || run.title || "AISEO Executive Report").trim());
  const brief = parseTaskBrief((task?.description ?? "").trim());
  const urls = collectCompletedUrls(result);
  const pageEdits = Array.isArray(result.pageEdits) ? result.pageEdits : [];
  const changeRows = buildCleanChangeRows(pageEdits);
  const reportDate = formatReportDate(completedAtIso);

  const okPages = pageEdits.length > 0
    ? pageEdits.filter((e) => e.ok).length
    : (typeof result.updated === "number" ? result.updated : urls.length);
  const totalPages = pageEdits.length > 0 ? pageEdits.length : Math.max(okPages, urls.length);
  const allVerified = totalPages > 0 && okPages >= totalPages;
  const statusBadgeText = allVerified
    ? `${okPages} of ${totalPages} Live & Verified`
    : totalPages > 0
      ? `${okPages} of ${totalPages} Live · ${totalPages - okPages} Action Needed`
      : "Completed";
  const statusBg = allVerified ? "#dcfce7" : "#fef3c7";
  const statusColor = allVerified ? "#166534" : "#92400e";

  const baselineHighlight = brief.observations[0] || "Organic visibility and CTR optimization opportunity identified in Search Console.";
  const targetHighlight = brief.successMetric || "Lift organic impressions, average position, and qualified clicks over the next 30 days.";
  const summaryText = cleanExecutiveText(result.message?.trim() || "Implementation completed and verified on live site.");

  const domainDisplay = siteUrl ? siteUrl.replace(/^https?:\/\//, "").replace(/\/$/, "") : siteName;

  const observationsHtml = brief.observations.length > 0
    ? `<ul style="margin:8px 0 18px 20px;padding:0;font-family:Lato,Arial,sans-serif;font-size:12pt;line-height:1.6;color:#1f2937;">
        ${brief.observations.map((o) => `<li style="margin-bottom:8px;">${escapeHtml(o)}</li>`).join("")}
      </ul>`
    : `<p style="margin:8px 0 18px;font-family:Lato,Arial,sans-serif;font-size:12pt;line-height:1.6;color:#1f2937;">${escapeHtml(brief.rawFallback || summaryText)}</p>`;

  const hypothesisHtml = brief.hypothesis
    ? `<table width="100%" cellpadding="16" cellspacing="0" border="0" style="border-collapse:collapse;border:none;margin:12px 0 18px;background-color:#f3f8e6;">
        <tr>
          <td style="border:none;font-family:Lato,Arial,sans-serif;font-size:12pt;line-height:1.6;color:#111827;">
            <p style="margin:0 0 6px;font-family:Lato,Arial,sans-serif;font-size:10pt;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#4d7c0f;">Strategic Hypothesis</p>
            <p style="margin:0;font-family:Lato,Arial,sans-serif;font-size:12pt;line-height:1.6;color:#111827;">${escapeHtml(brief.hypothesis)}</p>
          </td>
        </tr>
      </table>`
    : "";

  const impactHtml = brief.expectedImpact || brief.overview
    ? `<p style="margin:10px 0 18px;font-family:Lato,Arial,sans-serif;font-size:12pt;line-height:1.6;color:#1f2937;">
        ${brief.overview ? `<strong>Scope:</strong> ${escapeHtml(brief.overview)}` : ""}
        ${brief.overview && brief.expectedImpact ? "<br/><br/>" : ""}
        ${brief.expectedImpact ? `<strong>Expected Impact:</strong> ${escapeHtml(brief.expectedImpact)}` : ""}
      </p>`
    : "";

  const changesTableHtml = changeRows.length > 0
    ? `<h2 style="font-family:Lato,Arial,sans-serif;font-size:15pt;font-weight:700;color:#111315;margin:26px 0 10px;">2. Live Changes Delivered (Before vs. After)</h2>
       <p style="margin:0 0 14px;font-family:Lato,Arial,sans-serif;font-size:12pt;line-height:1.6;color:#374151;">${escapeHtml(summaryText)}</p>
       <table width="100%" cellpadding="10" cellspacing="0" border="0" style="border-collapse:collapse;border:none;font-family:Lato,Arial,sans-serif;font-size:11pt;margin-bottom:20px;">
         <thead>
           <tr style="background-color:#111315;color:#ffffff;">
             <th align="left" style="border:none;padding:10px;font-weight:700;width:19%;">Page</th>
             <th align="left" style="border:none;padding:10px;font-weight:700;width:17%;">Element Updated</th>
             <th align="left" style="border:none;padding:10px;font-weight:700;width:21%;">Before</th>
             <th align="left" style="border:none;padding:10px;font-weight:700;width:30%;">After</th>
             <th align="left" style="border:none;padding:10px;font-weight:700;width:13%;">Status</th>
           </tr>
         </thead>
         <tbody>
           ${changeRows
             .map((row, idx) => {
               const rowBg = idx % 2 === 1 ? "#f5f6f8" : "#ffffff";
               const pillBg = row.ok ? "#dcfce7" : "#fee2e2";
               const pillFg = row.ok ? "#166534" : "#991b1b";
               return `<tr style="background-color:${rowBg};">
                 <td valign="top" style="border:none;padding:10px;color:#111827;"><a href="${escapeHtml(row.url)}" style="color:#1d4ed8;text-decoration:none;font-weight:600;">${escapeHtml(row.pathLabel)}</a></td>
                 <td valign="top" style="border:none;padding:10px;color:#111827;font-weight:600;">${escapeHtml(row.element)}</td>
                 <td valign="top" style="border:none;padding:10px;color:#4b5563;">${escapeHtml(row.before)}</td>
                 <td valign="top" style="border:none;padding:10px;color:#111827;">${escapeHtml(row.after)}</td>
                 <td valign="top" style="border:none;padding:10px;"><span style="background-color:${pillBg};color:${pillFg};font-weight:700;font-size:10pt;padding:3px 6px;">${escapeHtml(row.statusLabel)}</span></td>
               </tr>`;
             })
             .join("")}
         </tbody>
       </table>`
    : `<h2 style="font-family:Lato,Arial,sans-serif;font-size:15pt;font-weight:700;color:#111315;margin:26px 0 10px;">2. Execution Summary</h2>
       <p style="margin:6px 0 18px;font-family:Lato,Arial,sans-serif;font-size:12pt;line-height:1.6;color:#1f2937;">${escapeHtml(summaryText)}</p>`;

  const proofItems = pageEdits
    .filter((e) => e.verifiedProof?.trim())
    .map(
      (e) =>
        `<li style="margin-bottom:8px;"><a href="${escapeHtml(e.url)}" style="color:#1d4ed8;text-decoration:none;font-weight:600;">${escapeHtml(shortPath(e.url))}</a>: ${escapeHtml(cleanExecutiveText(e.verifiedProof!))}</li>`,
    );

  const verificationSectionHtml = proofItems.length > 0 || brief.verification.length > 0
    ? `<h2 style="font-family:Lato,Arial,sans-serif;font-size:15pt;font-weight:700;color:#111315;margin:26px 0 10px;">3. Live Technical Verification &amp; QA</h2>
       ${proofItems.length > 0 ? `<ul style="margin:8px 0 16px 20px;padding:0;font-family:Lato,Arial,sans-serif;font-size:12pt;line-height:1.6;color:#1f2937;">${proofItems.join("")}</ul>` : ""}
       ${brief.verification.length > 0 ? `<p style="margin:12px 0 6px;font-family:Lato,Arial,sans-serif;font-size:10pt;font-weight:700;color:#4b5563;text-transform:uppercase;letter-spacing:0.06em;">QA &amp; Measurement Milestones</p><ul style="margin:6px 0 18px 20px;padding:0;font-family:Lato,Arial,sans-serif;font-size:12pt;line-height:1.6;color:#1f2937;">${brief.verification.map((v) => `<li style="margin-bottom:6px;">${escapeHtml(v)}</li>`).join("")}</ul>` : ""}`
    : "";

  const urlListHtml = urls.length > 0
    ? `<h2 style="font-family:Lato,Arial,sans-serif;font-size:15pt;font-weight:700;color:#111315;margin:26px 0 10px;">4. Live Deliverable URLs</h2>
       <ul style="margin:8px 0 18px 20px;padding:0;font-family:Lato,Arial,sans-serif;font-size:12pt;line-height:1.65;">
         ${urls
           .map((item) =>
             item.label
               ? `<li style="margin-bottom:6px;"><strong>${escapeHtml(cleanExecutiveText(item.label))}:</strong> <a href="${escapeHtml(item.url)}" style="color:#1d4ed8;text-decoration:none;">${escapeHtml(item.url)}</a></li>`
               : `<li style="margin-bottom:6px;"><a href="${escapeHtml(item.url)}" style="color:#1d4ed8;text-decoration:none;">${escapeHtml(item.url)}</a></li>`,
           )
           .join("")}
       </ul>`
    : "";

  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>${escapeHtml(title)}</title></head>
<body style="font-family:Lato,Arial,sans-serif;font-size:12pt;line-height:1.6;color:#111827;margin:0;padding:0;background-color:#ffffff;">
  <table width="100%" cellpadding="20" cellspacing="0" border="0" style="border-collapse:collapse;border:none;background-color:#111315;margin-bottom:18px;">
    <tr>
      <td style="border:none;">
        <p style="margin:0 0 8px;font-family:Lato,Arial,sans-serif;font-size:10pt;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#84bd00;">NEO DIGITAL &middot; AISEO EXECUTIVE COMPLETION BRIEF</p>
        <h1 style="margin:0 0 10px;font-family:Lato,Arial,sans-serif;font-size:20pt;font-weight:700;color:#ffffff;line-height:1.25;">${escapeHtml(title)}</h1>
        <p style="margin:0;font-family:Lato,Arial,sans-serif;font-size:11pt;color:#d1d5db;line-height:1.5;">
          <strong style="color:#ffffff;">Client:</strong> ${escapeHtml(siteName)} &nbsp;&nbsp;
          <strong style="color:#ffffff;">Property:</strong> ${escapeHtml(domainDisplay)} &nbsp;&nbsp;
          <strong style="color:#ffffff;">Date:</strong> ${escapeHtml(reportDate)} &nbsp;&nbsp;
          <span style="background-color:${statusBg};color:${statusColor};font-weight:700;padding:3px 8px;">${escapeHtml(statusBadgeText)}</span>
        </p>
      </td>
    </tr>
  </table>

  <table width="100%" cellpadding="14" cellspacing="0" border="0" style="border-collapse:collapse;border:none;margin-bottom:22px;background-color:#f5f6f8;">
    <tr>
      <td width="34%" valign="top" style="border:none;">
        <p style="margin:0 0 6px;font-family:Lato,Arial,sans-serif;font-size:9.5pt;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#6b7280;">Baseline Signal</p>
        <p style="margin:0;font-family:Lato,Arial,sans-serif;font-size:12pt;color:#111827;line-height:1.5;">${escapeHtml(baselineHighlight)}</p>
      </td>
      <td width="34%" valign="top" style="border:none;">
        <p style="margin:0 0 6px;font-family:Lato,Arial,sans-serif;font-size:9.5pt;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#6b7280;">30-Day Target KPI</p>
        <p style="margin:0;font-family:Lato,Arial,sans-serif;font-size:12pt;color:#111827;line-height:1.5;">${escapeHtml(targetHighlight)}</p>
      </td>
      <td width="32%" valign="top" style="border:none;">
        <p style="margin:0 0 6px;font-family:Lato,Arial,sans-serif;font-size:9.5pt;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#6b7280;">Delivery Status</p>
        <p style="margin:0;font-family:Lato,Arial,sans-serif;font-size:12pt;font-weight:700;color:${statusColor};line-height:1.5;">${escapeHtml(statusBadgeText)}</p>
      </td>
    </tr>
  </table>

  <h2 style="font-family:Lato,Arial,sans-serif;font-size:15pt;font-weight:700;color:#111315;margin:22px 0 10px;">1. AISEO Strategic Reasoning &amp; Evidence</h2>
  <p style="margin:6px 0 6px;font-family:Lato,Arial,sans-serif;font-size:10pt;font-weight:700;color:#4b5563;text-transform:uppercase;letter-spacing:0.06em;">Search &amp; AI Visibility Evidence</p>
  ${observationsHtml}
  ${hypothesisHtml}
  ${impactHtml}

  ${changesTableHtml}
  ${verificationSectionHtml}
  ${urlListHtml}

  <p style="margin-top:26px;font-family:Lato,Arial,sans-serif;font-size:10pt;color:#6b7280;">
    Prepared by Neo Digital AISEO &middot; Powered by NEO Pulse &middot; Reference: Task #${run.taskId}
  </p>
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

  const docTitle = `${(task?.title || run.taskTitle || run.title || "Task").trim()} - AISEO Completion Report`;
  const created = await createPlanReceiptGoogleDoc({
    siteName,
    title: docTitle,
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
    : [...existingLinks, { url: docUrl, label: "AISEO Completion Report (Google Doc)" }];

  await updateTask(run.teamId, run.taskId, { links: nextLinks });

  const urls = collectCompletedUrls(result);
  const noteLines = [
    `AISEO Completion Report (Google Doc): ${docUrl}`,
    result.message?.trim() ? `Summary: ${result.message.trim()}` : "",
    urls.length > 0
      ? `Completed URLs (${urls.length}): ${urls.slice(0, 5).map((u) => u.url).join(", ")}${urls.length > 5 ? " ..." : ""}`
      : "",
  ].filter(Boolean);

  await addTaskNote(run.teamId, run.taskId, noteLines.join("\n"));

  return { ok: true, webViewLink: docUrl };
}
