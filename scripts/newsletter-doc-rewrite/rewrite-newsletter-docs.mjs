/**
 * Render Exact Before & After HTML and PATCH the current newsletter Google Docs.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "../schema-audit/lib-env.mjs";
import { FOLDER_BY_FILE } from "./catalog.mjs";
import { renderHtml } from "./render-doc.mjs";

const OUT_DIR = join(ROOT, "test-output/newsletter-doc-rewrite");
const LOGIN_PATH = join(ROOT, ".cursor-tmp-login.json");
const LOCAL_API = "http://127.0.0.1:8080/api";
const HUB_API = "https://pulse-host-wp-hub.onrender.com/api";

async function apiJson(baseUrl, pathname, { method = "GET", token, body, timeoutMs = 60_000 } = {}) {
  const res = await fetch(`${baseUrl}${pathname}`, {
    method,
    headers: {
      Accept: "application/json",
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(timeoutMs),
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

async function login(baseUrl) {
  if (!existsSync(LOGIN_PATH)) throw new Error(`Missing ${LOGIN_PATH}`);
  const creds = JSON.parse(readFileSync(LOGIN_PATH, "utf8"));
  const auth = await apiJson(baseUrl, "/auth/login", {
    method: "POST",
    body: { username: creds.email, email: creds.email, password: creds.password },
  });
  if (!auth.ok || !auth.data?.sessionToken) {
    throw new Error(`Login failed on ${baseUrl} (${auth.status})`);
  }
  const teamId = Number(auth.data.teamId ?? auth.data.activeTeamId ?? auth.data.user?.teamId ?? 1);
  return { token: auth.data.sessionToken, teamId };
}

async function patchDoc(baseUrl, token, fileId, fileName, html) {
  return apiJson(baseUrl, "/google-mcp/upload-deliverable", {
    method: "POST",
    token,
    timeoutMs: 90_000,
    body: {
      fileId,
      fileName,
      content: html,
      mime: "text/html",
      convertToGoogleDoc: true,
      folderId: "",
    },
  });
}

async function createDoc(baseUrl, token, folderId, fileName, html) {
  return apiJson(baseUrl, "/google-mcp/upload-deliverable", {
    method: "POST",
    token,
    timeoutMs: 90_000,
    body: {
      fileName,
      content: html,
      mime: "text/html",
      convertToGoogleDoc: true,
      folderId,
    },
  });
}

async function relinkTasks(baseUrl, token, teamId, oldId, newUrl) {
  const all = await apiJson(baseUrl, `/teams/${teamId}/tasks/all`, { token });
  const tasks = Array.isArray(all.data?.tasks) ? all.data.tasks : Array.isArray(all.data) ? all.data : [];
  const hits = [];
  for (const task of tasks) {
    const links = Array.isArray(task.links) ? task.links : [];
    const matched = links.some((l) => String(l.url || "").includes(oldId));
    if (!matched) continue;
    const next = links.map((l) =>
      String(l.url || "").includes(oldId) ? { ...l, url: newUrl, label: l.label || "Exact Before and After (Google Doc)" } : l,
    );
    const updated = await apiJson(baseUrl, `/teams/${teamId}/tasks/tasks/${task.id}`, {
      method: "PATCH",
      token,
      body: { links: next },
    });
    hits.push({ taskId: task.id, ok: updated.ok, status: updated.status });
  }
  return hits;
}

function currentIds(extractDocs) {
  const reportPath = join(OUT_DIR, "rewrite-report.json");
  const map = new Map();
  if (existsSync(reportPath)) {
    const report = JSON.parse(readFileSync(reportPath, "utf8"));
    for (const row of Array.isArray(report) ? report : []) {
      if (row?.originalFileId && row?.fileId) map.set(row.originalFileId, row.fileId);
    }
  }
  for (const doc of extractDocs) {
    if (!map.has(doc.fileId)) map.set(doc.fileId, doc.fileId);
  }
  return map;
}

async function main() {
  const extractPath = join(OUT_DIR, "extract.json");
  if (!existsSync(extractPath)) throw new Error("Run extract-wp-changes.mjs first");
  const extract = JSON.parse(readFileSync(extractPath, "utf8"));
  mkdirSync(OUT_DIR, { recursive: true });
  const ids = currentIds(extract.docs);

  const local = await login(LOCAL_API);
  const allTasks = await apiJson(LOCAL_API, `/teams/${local.teamId}/tasks/all`, { token: local.token });
  const tasks = Array.isArray(allTasks.data?.tasks) ? allTasks.data.tasks : Array.isArray(allTasks.data) ? allTasks.data : [];
  const taskById = new Map(tasks.map((task) => [Number(task.id), task]));
  let hub = null;
  try {
    hub = await login(HUB_API);
  } catch (err) {
    console.log(`hub login skipped: ${err instanceof Error ? err.message : err}`);
  }

  const report = [];
  for (const doc of extract.docs) {
    const currentId = ids.get(doc.fileId) || doc.fileId;
    const matched = tasks.filter((task) =>
      (Array.isArray(task.links) ? task.links : []).some((link) => {
        const url = String(link.url || "");
        return url.includes(doc.fileId) || url.includes(currentId);
      }),
    );
    if (!matched.length && doc.title === "Hunter Douglas vs. ALTA Guides" && taskById.has(194)) {
      matched.push(taskById.get(194));
    }
    const rendered = renderHtml({
      ...doc,
      originalTasks: matched.map((task) => ({ title: task.title || "", description: task.description || "" })),
    });
    const html = rendered.html;
    const fileName = `2026-12-11 - ${doc.client} - ${doc.title} - Exact Before and After`.replace(/&/g, "and");
    writeFileSync(join(OUT_DIR, `${doc.fileId}.html`), html, "utf8");
    let patched = await patchDoc(LOCAL_API, local.token, currentId, fileName, html);
    let finalId = currentId;
    let webViewLink = `https://docs.google.com/document/d/${currentId}/edit`;
    let created = false;
    let relinkLocal = [];
    let relinkHub = [];
    if (!patched.ok || patched.data?.success === false) {
      console.log(`PATCH failed ${currentId} status=${patched.status} error=${patched.data?.error || ""}`);
      const folderId = String(doc.folderId || FOLDER_BY_FILE[doc.fileId] || "").trim();
      if (folderId.length < 10) {
        report.push({
          fileId: doc.fileId,
          ok: false,
          error: patched.data?.error || `PATCH failed ${patched.status}`,
          pageErrors: rendered.pageErrors,
        });
        continue;
      }
      const made = await createDoc(LOCAL_API, local.token, folderId, fileName, html);
      if (!made.ok || !made.data?.fileId) {
        report.push({
          fileId: doc.fileId,
          ok: false,
          error: made.data?.error || `create failed ${made.status}`,
          pageErrors: rendered.pageErrors,
        });
        continue;
      }
      created = true;
      finalId = made.data.fileId;
      webViewLink = made.data.webViewLink || `https://docs.google.com/document/d/${finalId}/edit`;
    } else {
      webViewLink = patched.data?.webViewLink || webViewLink;
      finalId = patched.data?.fileId || finalId;
    }
    relinkLocal = [
      ...(await relinkTasks(LOCAL_API, local.token, local.teamId, doc.fileId, webViewLink)),
      ...(currentId !== doc.fileId ? await relinkTasks(LOCAL_API, local.token, local.teamId, currentId, webViewLink) : []),
    ];
    if (hub) {
      relinkHub = [
        ...(await relinkTasks(HUB_API, hub.token, hub.teamId, doc.fileId, webViewLink)),
        ...(currentId !== doc.fileId ? await relinkTasks(HUB_API, hub.token, hub.teamId, currentId, webViewLink) : []),
      ];
    }
    report.push({
      originalFileId: doc.fileId,
      fileId: finalId,
      client: doc.client,
      title: doc.title,
      ok: true,
      created,
      webViewLink,
      relinkLocal,
      relinkHub,
      pageErrors: rendered.pageErrors,
    });
    console.log(`updated ${doc.client} ${finalId} created=${created} pageErrors=${rendered.pageErrors.length}`);
  }

  const reportPath = join(OUT_DIR, "rewrite-report.json");
  writeFileSync(reportPath, JSON.stringify(report, null, 2), "utf8");
  console.log(`wrote ${reportPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
