/**
 * Rewrite the December 11 newsletter Google Docs in place through the Docs API.
 * Drive HTML replace is denied on those email-linked files.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { JSDOM } from "jsdom";
import { ROOT } from "../schema-audit/lib-env.mjs";

const OUT_DIR = join(ROOT, "test-output/newsletter-doc-rewrite");
const TOKEN_PATH =
  "C:/Users/Sean Craig/wpstaging/sites/neopulse.local/data/php/neo-pulse-data/google-mcp-tokens.json";
const OAUTH_PATH =
  "C:/Users/Sean Craig/wpstaging/sites/neopulse.local/data/php/neo-pulse-data/gmb-oauth.json";

const LATO = { fontFamily: "Lato", weight: 400 };
const LATO_BOLD = { fontFamily: "Lato", weight: 700 };

function rgb(hex) {
  const n = hex.replace("#", "");
  return {
    red: parseInt(n.slice(0, 2), 16) / 255,
    green: parseInt(n.slice(2, 4), 16) / 255,
    blue: parseInt(n.slice(4, 6), 16) / 255,
  };
}

function loadTokens() {
  return JSON.parse(readFileSync(TOKEN_PATH, "utf8"));
}

async function accessToken() {
  const tokens = loadTokens();
  const expiry = Number(tokens.expiry_date || 0);
  if (tokens.access_token && expiry > Date.now() + 60_000) return String(tokens.access_token);
  const oauth = JSON.parse(readFileSync(OAUTH_PATH, "utf8"));
  const body = new URLSearchParams({
    client_id: oauth.clientId,
    client_secret: oauth.clientSecret,
    refresh_token: tokens.refresh_token,
    grant_type: "refresh_token",
  });
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) throw new Error(`Token refresh failed (${res.status})`);
  tokens.access_token = data.access_token;
  tokens.expiry_date = Date.now() + Number(data.expires_in || 3600) * 1000;
  writeFileSync(TOKEN_PATH, JSON.stringify(tokens));
  return String(data.access_token);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function docs(token, fileId, path, body) {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const res = await fetch(`https://docs.googleapis.com/v1/documents/${fileId}${path}`, {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 429 && attempt < 7) {
      await sleep(65000);
      continue;
    }
    if (!res.ok) throw new Error(`Docs ${path || "get"} ${res.status}: ${data.error?.message || ""}`);
    return data;
  }
  throw new Error(`Docs ${path || "get"} 429: quota stayed exceeded`);
}

async function batch(token, fileId, requests) {
  if (!requests.length) return;
  for (let i = 0; i < requests.length; i += 40) {
    await docs(token, fileId, ":batchUpdate", { requests: requests.slice(i, i + 40) });
  }
}

function appendIndex(doc) {
  const content = doc.body?.content || [];
  const last = content[content.length - 1];
  return Number(last?.endIndex || 2) - 1;
}

function inlineRuns(node) {
  const runs = [];
  const walk = (current, bold, link) => {
    if (current.nodeType === 3) {
      const text = current.nodeValue || "";
      if (text) runs.push({ text, bold, link });
      return;
    }
    if (current.nodeType !== 1) return;
    const tag = current.tagName.toLowerCase();
    const nextBold = bold || tag === "strong" || tag === "b";
    const nextLink = tag === "a" ? current.getAttribute("href") || link : link;
    for (const child of current.childNodes) walk(child, nextBold, nextLink);
  };
  for (const child of node.childNodes) walk(child, false, "");
  return runs;
}

function runsText(runs) {
  return runs.map((run) => run.text).join("");
}

function textStyleRequests(start, runs, base) {
  const requests = [];
  let offset = 0;
  for (const run of runs) {
    const end = start + offset + run.text.length;
    if (run.text.length) {
      requests.push({
        updateTextStyle: {
          range: { startIndex: start + offset, endIndex: end },
          textStyle: {
            weightedFontFamily: run.bold || base.bold ? LATO_BOLD : LATO,
            fontSize: { magnitude: base.size, unit: "PT" },
            bold: Boolean(run.bold || base.bold),
            foregroundColor: { color: { rgbColor: rgb(base.color || "#111827") } },
            ...(run.link ? { link: { url: run.link }, underline: true } : { underline: false }),
          },
          fields: "weightedFontFamily,fontSize,bold,foregroundColor,link,underline",
        },
      });
    }
    offset += run.text.length;
  }
  return requests;
}

function paragraphRequests(index, runs, style) {
  const text = runsText(runs);
  const requests = [
    { insertText: { location: { index }, text: `${text}\n` } },
    {
      updateParagraphStyle: {
        range: { startIndex: index, endIndex: index + text.length + 1 },
        paragraphStyle: { namedStyleType: style.named },
        fields: "namedStyleType",
      },
    },
    ...textStyleRequests(index, runs.length ? runs : [{ text: "", bold: false, link: "" }], style),
  ];
  return { requests, next: index + text.length + 1 };
}

function findTable(doc, nearIndex) {
  const tables = (doc.body?.content || []).filter((el) => el.table);
  return tables.find((el) => el.startIndex >= nearIndex) || tables[tables.length - 1];
}

function cellText(cell) {
  return (cell.textContent || "").replace(/\s+/g, " ").trim();
}

async function writeTable(token, fileId, tableEl) {
  const rows = [...tableEl.querySelectorAll("tr")];
  const columns = rows[0] ? rows[0].querySelectorAll("th,td").length : 0;
  let doc = await docs(token, fileId, "");
  const index = appendIndex(doc);
  await batch(token, fileId, [{ insertTable: { rows: rows.length, columns, location: { index } } }]);
  doc = await docs(token, fileId, "");
  const table = findTable(doc, index);
  if (!table?.table) throw new Error("Inserted table was not found");

  const fills = [];
  for (let r = rows.length - 1; r >= 0; r -= 1) {
    const cells = [...rows[r].querySelectorAll("th,td")];
    for (let c = columns - 1; c >= 0; c -= 1) {
      const text = cellText(cells[c]);
      const start = table.table.tableRows[r].tableCells[c].content[0].startIndex;
      if (text) fills.push({ r, c, text, start, header: cells[c].tagName.toLowerCase() === "th" });
    }
  }
  await batch(
    token,
    fileId,
    fills.map((fill) => ({ insertText: { location: { index: fill.start }, text: fill.text } })),
  );

  doc = await docs(token, fileId, "");
  const styled = findTable(doc, index);
  const styleRequests = [];
  const widths = columns === 3 ? [131, 159, 178] : [131, 337];
  for (let c = 0; c < columns; c += 1) {
    styleRequests.push({
      updateTableColumnProperties: {
        tableStartLocation: { index: styled.startIndex },
        columnIndices: [c],
        tableColumnProperties: { widthType: "FIXED_WIDTH", width: { magnitude: widths[c] || 120, unit: "PT" } },
        fields: "widthType,width",
      },
    });
  }
  for (let r = 0; r < styled.table.tableRows.length; r += 1) {
    const row = styled.table.tableRows[r];
    const header = r === 0;
    const zebra = !header && r % 2 === 0;
    for (let c = 0; c < row.tableCells.length; c += 1) {
      const cell = row.tableCells[c];
      const para = cell.content[0];
      const textStart = para.startIndex;
      const textEnd = Math.max(textStart, para.endIndex - 1);
      styleRequests.push({
        updateTableCellStyle: {
          tableRange: {
            tableCellLocation: { tableStartLocation: { index: styled.startIndex }, rowIndex: r, columnIndex: c },
            rowSpan: 1,
            columnSpan: 1,
          },
          tableCellStyle: {
            backgroundColor: { color: { rgbColor: rgb(header ? "#18181b" : zebra ? "#f9fafb" : "#ffffff") } },
            borderLeft: { color: { color: { rgbColor: rgb("#e4e4e7") } }, width: { magnitude: 1, unit: "PT" }, dashStyle: "SOLID" },
            borderRight: { color: { color: { rgbColor: rgb("#e4e4e7") } }, width: { magnitude: 1, unit: "PT" }, dashStyle: "SOLID" },
            borderTop: { color: { color: { rgbColor: rgb("#e4e4e7") } }, width: { magnitude: 1, unit: "PT" }, dashStyle: "SOLID" },
            borderBottom: { color: { color: { rgbColor: rgb("#e4e4e7") } }, width: { magnitude: 1, unit: "PT" }, dashStyle: "SOLID" },
          },
          fields: "backgroundColor,borderLeft,borderRight,borderTop,borderBottom",
        },
      });
      if (textEnd > textStart) {
        styleRequests.push({
          updateTextStyle: {
            range: { startIndex: textStart, endIndex: textEnd },
            textStyle: {
              weightedFontFamily: header || c === 0 ? LATO_BOLD : LATO,
              fontSize: { magnitude: 12, unit: "PT" },
              bold: header || c === 0,
              foregroundColor: { color: { rgbColor: rgb(header ? "#ffffff" : "#111827") } },
            },
            fields: "weightedFontFamily,fontSize,bold,foregroundColor",
          },
        });
      }
    }
  }
  await batch(token, fileId, styleRequests);
}

async function clearDoc(token, fileId) {
  const doc = await docs(token, fileId, "");
  const end = Number(doc.body.content[doc.body.content.length - 1].endIndex) - 1;
  if (end > 1) {
    await batch(token, fileId, [{ deleteContentRange: { range: { startIndex: 1, endIndex: end } } }]);
  }
}

async function rewriteDoc(token, fileId, html) {
  const dom = new JSDOM(html);
  const body = dom.window.document.body;
  await clearDoc(token, fileId);
  let doc = await docs(token, fileId, "");
  let index = appendIndex(doc);
  let pending = [];

  const flushPending = async () => {
    if (!pending.length) return;
    await batch(token, fileId, pending);
    pending = [];
  };

  const flushParagraph = async (node, style) => {
    const built = paragraphRequests(index, inlineRuns(node), style);
    pending.push(...built.requests);
    index = built.next;
    if (pending.length >= 40) await flushPending();
  };

  for (const node of [...body.children]) {
    const tag = node.tagName.toLowerCase();
    if (tag === "div" && (node.getAttribute("style") || "").includes("#84bd00")) {
      continue;
    }
    if (tag === "h1" || tag === "h2" || tag === "h3") {
      if ((node.getAttribute("style") || "").includes("page-break-before")) {
        await flushPending();
        await batch(token, fileId, [{ insertPageBreak: { location: { index } } }]);
        doc = await docs(token, fileId, "");
        index = appendIndex(doc);
      }
      const named = tag === "h1" ? "HEADING_1" : tag === "h2" ? "HEADING_2" : "HEADING_3";
      const size = tag === "h1" ? 20 : tag === "h2" ? 15 : 14;
      await flushParagraph(node, { named, size, bold: true, color: "#111827" });
      continue;
    }
    if (tag === "p") {
      const subtitle = (node.getAttribute("style") || "").includes("#3f3f46");
      const bold = (node.getAttribute("style") || "").includes("font-weight:700");
      await flushParagraph(node, { named: "NORMAL_TEXT", size: 12, bold, color: subtitle ? "#3f3f46" : "#111827" });
      continue;
    }
    if (tag === "ul" || tag === "ol") {
      const items = [...node.children].filter((child) => child.tagName.toLowerCase() === "li");
      const start = index;
      for (const item of items) {
        await flushParagraph(item, { named: "NORMAL_TEXT", size: 12, bold: false, color: "#111827" });
      }
      if (items.length) {
        pending.push({
          createParagraphBullets: {
            range: { startIndex: start, endIndex: index },
            bulletPreset: tag === "ol" ? "NUMBERED_DECIMAL_ALPHA_ROMAN" : "BULLET_DISC_CIRCLE_SQUARE",
          },
        });
        if (pending.length >= 40) await flushPending();
      }
      continue;
    }
    if (tag === "table") {
      await flushPending();
      await writeTable(token, fileId, node);
      doc = await docs(token, fileId, "");
      index = appendIndex(doc);
    }
  }
  await flushPending();
}

async function main() {
  const only = process.argv[2] || "";
  const report = JSON.parse(readFileSync(join(OUT_DIR, "rewrite-report.json"), "utf8"));
  const token = await accessToken();
  const results = [];
  for (const row of report) {
    const htmlId = row.originalFileId;
    const targets = [row.originalFileId, row.fileId].filter((id, index, all) => id && all.indexOf(id) === index);
    const fileIds = only ? targets.filter((id) => id === only) : targets;
    if (!fileIds.length) continue;
    const html = readFileSync(join(OUT_DIR, `${htmlId}.html`), "utf8");
    for (const fileId of fileIds) {
    try {
      await rewriteDoc(token, fileId, html);
      results.push({ fileId, client: row.client, title: row.title, ok: true });
      console.log(`updated ${row.client} ${fileId}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      results.push({ fileId, client: row.client, title: row.title, ok: false, error: message });
      console.log(`failed ${row.client} ${fileId} ${message}`);
    }
    }
  }
  writeFileSync(join(OUT_DIR, "email-doc-rewrite.json"), JSON.stringify(results, null, 2));
  if (results.some((row) => !row.ok)) process.exit(1);
}

await main();
