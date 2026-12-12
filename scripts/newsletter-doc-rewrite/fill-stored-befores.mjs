import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const OUT = "test-output/newsletter-doc-rewrite";
const extract = JSON.parse(readFileSync(join(OUT, "extract.json"), "utf8"));
const execDir = "C:/Users/Sean Craig/wpstaging/sites/neopulse.local/data/php/neo-pulse-data/teams/1/executions";

function norm(url) {
  return String(url || "").replace(/\/$/, "");
}

function esc(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function textOf(html) {
  return String(html || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#038;/g, "&")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const stored = new Map();
for (const name of readdirSync(execDir)) {
  if (!name.endsWith(".json")) continue;
  let data;
  try {
    data = JSON.parse(readFileSync(join(execDir, name), "utf8"));
  } catch {
    continue;
  }
  for (const edit of data?.result?.pageEdits || []) {
    if (!edit?.url) continue;
    stored.set(norm(edit.url), edit);
  }
}

const pages = [];
for (const doc of extract.docs) {
  for (const page of doc.pages || []) pages.push(page);
}

function pageFor(url) {
  const key = norm(url);
  return pages.find((page) => norm(page.after?.url) === key) || null;
}

function rowsFor(url) {
  const page = pageFor(url);
  const edit = stored.get(norm(url));
  const after = page?.after || {};
  const before = edit?.before && typeof edit.before === "object" ? edit.before : null;
  const rows = [];
  const add = (element, beforeVal, afterVal) => {
    const left = textOf(beforeVal);
    const right = textOf(afterVal);
    if (!right || left === right) return;
    rows.push({ element, before: left, after: right });
  };
  if (before) {
    add("Page Title (H1)", before.title, after.title);
    add("Google Title", before.rankMathTitle, after.googleTitle);
    add("Meta Description", before.rankMathDescription, after.metaDescription);
  }
  const changes = Array.isArray(edit?.changes) ? edit.changes : [];
  for (const change of changes) {
    const field = String(change.field || "");
    if (/schema/i.test(field)) continue;
    const left = textOf(change.before);
    if (!left || /chars|FAQPage|extracted_faqs/i.test(left)) continue;
    const live = textOf(after.opening) || textOf(after.html).slice(0, 500);
    if (!live) continue;
    rows.push({
      element: "Paragraph in the product description",
      before: left,
      after: live,
    });
  }
  return rows;
}

function tableBody(rows) {
  return rows
    .map((row, index) => {
      const bg = index % 2 === 1 ? "#f9fafb" : "#ffffff";
      return `<tr style="background-color:${bg};">
            <td width="28%" valign="top" style="border:1px solid #e4e4e7;padding:10px;font-weight:700;width:28%;">${esc(row.element)}</td>
            <td width="34%" valign="top" style="border:1px solid #e4e4e7;padding:10px;width:34%;">${esc(row.before)}</td>
            <td width="38%" valign="top" style="border:1px solid #e4e4e7;padding:10px;width:38%;">${esc(row.after)}</td>
          </tr>`;
    })
    .join("");
}

const note =
  '<p style="margin:0 0 12px;">No earlier revision was available, so no field changes are listed.</p>';
const report = [];
for (const name of readdirSync(OUT)) {
  if (!name.endsWith(".html")) continue;
  const path = join(OUT, name);
  let html = readFileSync(path, "utf8");
  if (!html.includes(note)) continue;
  html = html.replace(
    /<a href="([^"]+)">[\s\S]*?<\/a><\/p>\s*<p style="margin:0 0 12px;">No earlier revision was available, so no field changes are listed\.<\/p>\s*<table[\s\S]*?<tbody><\/tbody>/g,
    (block, url) => {
      const rows = rowsFor(url);
      report.push({ file: name, url, rows: rows.length });
      const start = block.indexOf("<table");
      const table = block.slice(start).replace("<tbody></tbody>", `<tbody>${tableBody(rows)}</tbody>`);
      return `<a href="${url}">${url}</a></p>\n        ${table}`;
    },
  );
  writeFileSync(path, html);
}
console.log(JSON.stringify(report, null, 2));
