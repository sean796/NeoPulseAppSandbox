import { getSessionToken } from "@/lib/auth-device";
import { backendApiUrl } from "@/lib/wordpress-api/connection";

export type SiteOpenRouterKeyStatus = {
  ok: boolean;
  siteId: string;
  configured: boolean;
  keyHint: string;
  updatedAt: string;
  error?: string;
};

function siteKeysHeaders(siteId: string): Headers {
  const headers = new Headers({ "Content-Type": "application/json" });
  const token = getSessionToken();
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  headers.set("X-Neo-Pulse-Site-Id", siteId);
  return headers;
}

export async function getSiteOpenRouterKeyStatus(siteId: string): Promise<SiteOpenRouterKeyStatus> {
  const id = siteId.trim();
  const response = await fetch(
    `${backendApiUrl("/openrouter/site-keys")}?siteId=${encodeURIComponent(id)}`,
    {
      method: "GET",
      credentials: "include",
      cache: "no-store",
      headers: siteKeysHeaders(id),
    },
  );
  const data = (await response.json()) as SiteOpenRouterKeyStatus;
  if (!response.ok || !data.ok) {
    throw new Error(data.error?.trim() || `OpenRouter site key status failed (${response.status})`);
  }
  return data;
}

export async function saveSiteOpenRouterKey(
  siteId: string,
  apiKey: string,
): Promise<SiteOpenRouterKeyStatus> {
  const id = siteId.trim();
  const response = await fetch(backendApiUrl("/openrouter/site-keys"), {
    method: "POST",
    credentials: "include",
    cache: "no-store",
    headers: siteKeysHeaders(id),
    body: JSON.stringify({ siteId: id, apiKey: apiKey.trim() }),
  });
  const data = (await response.json()) as SiteOpenRouterKeyStatus;
  if (!response.ok || !data.ok) {
    throw new Error(data.error?.trim() || `OpenRouter site key save failed (${response.status})`);
  }
  return data;
}

export async function clearSiteOpenRouterKey(siteId: string): Promise<SiteOpenRouterKeyStatus> {
  const id = siteId.trim();
  const response = await fetch(backendApiUrl("/openrouter/site-keys"), {
    method: "POST",
    credentials: "include",
    cache: "no-store",
    headers: siteKeysHeaders(id),
    body: JSON.stringify({ siteId: id, clear: true }),
  });
  const data = (await response.json()) as SiteOpenRouterKeyStatus;
  if (!response.ok || !data.ok) {
    throw new Error(data.error?.trim() || `OpenRouter site key clear failed (${response.status})`);
  }
  return data;
}
