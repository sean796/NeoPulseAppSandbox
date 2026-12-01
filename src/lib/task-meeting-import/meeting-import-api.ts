/**
 * Thin client for Tasks meeting-import Gmail routes (server-side Google only).
 */

import { getSessionToken } from "@/lib/auth-device";
import { backendApiUrl } from "@/lib/wordpress-api/connection";

const GMAIL_IMPORT_OAUTH_OK = "neo-pulse-gmail-import-oauth";
const GMAIL_IMPORT_OAUTH_ERR = "neo-pulse-gmail-import-oauth-error";

export type GmailImportStatus = {
  connected: boolean;
  configured: boolean;
  email: string;
  redirectUri: string;
  frontendUrl: string;
  error?: string;
};

export type GmailScanScope = "inbox" | "meetings";

export type GmailMeetingMessage = {
  id: string;
  threadId: string;
  subject: string;
  from: string;
  date: string;
  snippet: string;
  body?: string;
};

export type GmailMeetingReadResult = {
  messageId: string;
  subject: string;
  from: string;
  date: string;
  emailBody: string;
  docIds: string[];
  transcripts: Array<{ docId: string; ok: boolean; error: string; content: string }>;
  combinedText: string;
  charCount: number;
};

function meetingApi(path: string, options?: RequestInit): Promise<Response> {
  const headers = new Headers(options?.headers);
  const token = getSessionToken();
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  if (options?.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  return fetch(backendApiUrl(path), {
    ...options,
    headers,
    credentials: "include",
    cache: "no-store",
  });
}

async function readJson<T>(res: Response): Promise<T> {
  try {
    return (await res.json()) as T;
  } catch {
    return {} as T;
  }
}

function hubOrigin(): string {
  try {
    return new URL(backendApiUrl("/")).origin;
  } catch {
    return "";
  }
}

export async function fetchGmailImportStatus(): Promise<GmailImportStatus> {
  const res = await meetingApi("/tasks/meeting-import/gmail/status");
  const data = await readJson<GmailImportStatus & { ok?: boolean; error?: string }>(res);
  if (!res.ok) {
    throw new Error(data.error?.trim() || `Gmail status failed (${res.status}).`);
  }
  return {
    connected: Boolean(data.connected),
    configured: Boolean(data.configured),
    email: String(data.email ?? ""),
    redirectUri: String(data.redirectUri ?? ""),
    frontendUrl: String(data.frontendUrl ?? ""),
    error: data.error ? String(data.error) : undefined,
  };
}

export async function disconnectGmailImport(): Promise<void> {
  const res = await meetingApi("/tasks/meeting-import/gmail/disconnect", {
    method: "POST",
    body: "{}",
  });
  const data = await readJson<{ ok?: boolean; error?: string }>(res);
  if (!res.ok || data.ok === false) {
    throw new Error(data.error?.trim() || `Disconnect failed (${res.status}).`);
  }
}

export async function openGmailImportAuthorize(): Promise<{ popupBlocked: boolean }> {
  const res = await meetingApi("/tasks/meeting-import/gmail/auth-url", {
    method: "POST",
    body: JSON.stringify({ frontendOrigin: window.location.origin }),
  });
  const data = await readJson<{
    ok?: boolean;
    authUrl?: string;
    redirectUri?: string;
    error?: string;
  }>(res);
  if (!res.ok || !data.ok || !data.authUrl?.trim()) {
    throw new Error(
      data.error?.trim() ||
        `Could not start Gmail OAuth (${res.status}). Redirect URI: ${data.redirectUri ?? "unknown"}`,
    );
  }
  const popup = window.open(data.authUrl, "gmail-import-oauth", "width=520,height=720");
  return { popupBlocked: popup == null };
}

export function waitForGmailImportOauthMessage(timeoutMs = 120_000): Promise<{
  ok: boolean;
  message: string;
}> {
  return new Promise((resolve) => {
    const allowedOrigin = hubOrigin();
    let settled = false;
    const finish = (ok: boolean, message: string) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      window.removeEventListener("message", onMessage);
      resolve({ ok, message });
    };
    const onMessage = (event: MessageEvent) => {
      if (allowedOrigin && event.origin !== allowedOrigin && event.origin !== window.location.origin) {
        return;
      }
      const type = event.data?.type;
      if (type === GMAIL_IMPORT_OAUTH_OK) {
        finish(true, String(event.data?.message ?? "Gmail connected."));
        return;
      }
      if (type === GMAIL_IMPORT_OAUTH_ERR) {
        finish(false, String(event.data?.message ?? "Gmail connection failed."));
      }
    };
    const timer = window.setTimeout(() => {
      finish(false, "Gmail connect timed out. Click Check status after finishing in the popup.");
    }, timeoutMs);
    window.addEventListener("message", onMessage);
  });
}

export async function scanGmailMeetingNotes(args?: {
  scope?: GmailScanScope;
  includeBodies?: boolean;
  maxResults?: number;
  query?: string;
}): Promise<GmailMeetingMessage[]> {
  const res = await meetingApi("/tasks/meeting-import/gmail/scan", {
    method: "POST",
    body: JSON.stringify({
      scope: args?.scope ?? "meetings",
      includeBodies: Boolean(args?.includeBodies),
      maxResults: args?.maxResults ?? (args?.scope === "inbox" ? 10 : 15),
      query: args?.query?.trim() || undefined,
    }),
  });
  const data = await readJson<{
    ok?: boolean;
    error?: string;
    messages?: GmailMeetingMessage[];
  }>(res);
  if (!res.ok || data.ok === false) {
    throw new Error(data.error?.trim() || `Gmail scan failed (${res.status}).`);
  }
  return Array.isArray(data.messages) ? data.messages : [];
}

export async function readGmailMeetingNotes(messageId: string): Promise<GmailMeetingReadResult> {
  const res = await meetingApi("/tasks/meeting-import/gmail/read", {
    method: "POST",
    body: JSON.stringify({ messageId }),
  });
  const data = await readJson<GmailMeetingReadResult & { ok?: boolean; error?: string }>(res);
  if (!res.ok || data.ok === false) {
    throw new Error(data.error?.trim() || `Gmail read failed (${res.status}).`);
  }
  return {
    messageId: String(data.messageId ?? messageId),
    subject: String(data.subject ?? ""),
    from: String(data.from ?? ""),
    date: String(data.date ?? ""),
    emailBody: String(data.emailBody ?? ""),
    docIds: Array.isArray(data.docIds) ? data.docIds.map(String) : [],
    transcripts: Array.isArray(data.transcripts) ? data.transcripts : [],
    combinedText: String(data.combinedText ?? ""),
    charCount: Number(data.charCount ?? 0),
  };
}
