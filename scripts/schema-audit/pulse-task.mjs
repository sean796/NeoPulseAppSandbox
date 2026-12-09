/**
 * Create a Pulse Task tracking the Mass Schema Audit & Implementation,
 * attach the CSV report, add per-client subtasks, and post a summary note.
 */
import { existsSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { ROOT } from "./lib-env.mjs";

const LOGIN_PATH = join(ROOT, ".cursor-tmp-login.json");

async function apiJson(baseUrl, pathname, { method = "GET", token, body, timeoutMs = 30_000 } = {}) {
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

async function resolvePulseApi() {
  const candidates = [
    process.env.PULSE_API_URL?.trim(),
    "http://127.0.0.1:8080/api",
    "https://pulse-host-wp-hub.onrender.com/api",
  ].filter(Boolean);

  for (const base of candidates) {
    try {
      const res = await fetch(`${base}/auth/session`, { signal: AbortSignal.timeout(15000) });
      if (res.status < 500 && res.status !== 404) return base;
    } catch {
      // try next candidate
    }
  }
  throw new Error(`No reachable Pulse API found (tried: ${candidates.join(", ")})`);
}

async function loginPulse(baseUrl) {
  if (!existsSync(LOGIN_PATH)) {
    throw new Error(`Missing Pulse login credentials at ${LOGIN_PATH}`);
  }
  const creds = JSON.parse(readFileSync(LOGIN_PATH, "utf8"));
  const auth = await apiJson(baseUrl, "/auth/login", {
    method: "POST",
    body: { username: creds.email, email: creds.email, password: creds.password },
  });
  if (!auth.ok || !auth.data?.sessionToken) {
    throw new Error(`Pulse login failed (${auth.status}): ${JSON.stringify(auth.data)}`);
  }
  const teamId = Number(
    auth.data.teamId ?? auth.data.activeTeamId ?? auth.data.user?.teamId ?? 1,
  );
  return { token: auth.data.sessionToken, teamId };
}

export async function createSchemaAuditPulseTask({ summary, siteSummaries, csvPath }) {
  const baseUrl = await resolvePulseApi();
  const { token, teamId } = await loginPulse(baseUrl);

  const projRes = await apiJson(baseUrl, `/teams/${teamId}/tasks/projects`, { token });
  const projects = Array.isArray(projRes.data?.projects) ? projRes.data.projects : [];
  let project = projects.find((p) => /seo|technical|schema|general|neo/i.test(String(p.title || ""))) || projects[0];

  if (!project) {
    const createdProj = await apiJson(baseUrl, `/teams/${teamId}/tasks/projects`, {
      method: "POST",
      token,
      body: { title: "Technical SEO Audits", description: "Automated technical SEO & schema audits across all clients" },
    });
    if (!createdProj.ok || !createdProj.data?.project) {
      throw new Error(`Failed to create Pulse Task project: ${JSON.stringify(createdProj.data)}`);
    }
    project = createdProj.data.project;
  }

  const today = new Date().toISOString().slice(0, 10);
  const title = `Mass Schema Audit & Implementation (${summary.totalSites} Clients, ${today})`;
  const description = [
    `Automated OpenRouter schema audit and live implementation across ${summary.totalSites} client properties (${summary.totalPages} pages audited).`,
    `- Pages with missing/broken/incomplete schema: ${summary.pagesWithIssues}`,
    `- Site-level schema fixes applied: ${summary.siteFixesApplied}`,
    `- Page-level schema fixes applied: ${summary.pageFixesApplied}`,
    `- Live verifications passed: ${summary.verificationsPassed}/${summary.verificationsTotal}`,
    `- Sites requiring manual review (non-MCP or third-party SEO plugin): ${summary.manualReviewSites}`,
  ].join("\n");

  const taskRes = await apiJson(baseUrl, `/teams/${teamId}/tasks/projects/${project.id}/tasks`, {
    method: "POST",
    token,
    body: {
      title,
      description,
      status: summary.manualReviewSites === 0 ? "done" : "in_progress",
      wordpressSiteIds: siteSummaries.map((s) => s.siteId).filter(Boolean),
    },
  });
  if (!taskRes.ok || !taskRes.data?.task?.id) {
    throw new Error(`Failed to create Pulse Task (${taskRes.status}): ${JSON.stringify(taskRes.data)}`);
  }
  const taskId = taskRes.data.task.id;

  const subtasks = [];
  for (const s of siteSummaries) {
    const status = s.skippedReason ? "todo" : "done";
    const subTitle = `${s.name} (${s.host}) - Grade ${s.grade} | ${s.pageCount} pages | ${s.fixesApplied} fixes${s.skippedReason ? ` [Review: ${s.skippedReason}]` : ""}`;
    const subRes = await apiJson(baseUrl, `/teams/${teamId}/tasks/tasks/${taskId}/subtasks`, {
      method: "POST",
      token,
      body: { title: subTitle, status },
    });
    subtasks.push({ host: s.host, ok: subRes.ok, id: subRes.data?.task?.id ?? null });
  }

  let fileUploaded = false;
  if (csvPath && existsSync(csvPath)) {
    const csvText = readFileSync(csvPath, "utf8");
    const uploadRes = await apiJson(baseUrl, `/teams/${teamId}/tasks/tasks/${taskId}/files`, {
      method: "POST",
      token,
      body: {
        filename: basename(csvPath),
        mimeType: "text/csv",
        contentBase64: Buffer.from(csvText, "utf8").toString("base64"),
      },
    });
    fileUploaded = uploadRes.ok;
  }

  await apiJson(baseUrl, `/teams/${teamId}/tasks/tasks/${taskId}/notes`, {
    method: "POST",
    token,
    body: {
      keyword: "note",
      body: `Mass schema audit completed (${today}). CSV report: ${csvPath}. Total pages: ${summary.totalPages}, issues found: ${summary.pagesWithIssues}, fixes applied: ${summary.siteFixesApplied + summary.pageFixesApplied}.`,
      mentionUserIds: [],
    },
  });

  return { baseUrl, teamId, projectId: project.id, taskId, subtasksCount: subtasks.length, fileUploaded };
}
