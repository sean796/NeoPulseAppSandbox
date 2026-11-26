import { backendApiUrl } from "@/lib/wordpress-api/connection";
import { neoPulseApiHeaders } from "@/lib/neo-pulse-api-headers";

export async function fetchBlogTableUsageLivePrompt(): Promise<{
  livePrompt: string;
  updatedAt: string;
}> {
  const res = await fetch(backendApiUrl("/blog-table-usage/live-prompt"), {
    method: "GET",
    credentials: "include",
    headers: neoPulseApiHeaders(),
  });
  const data = (await res.json()) as {
    ok?: boolean;
    livePrompt?: string;
    updatedAt?: string;
    error?: string;
  };
  if (!res.ok || !data.ok) {
    throw new Error(data.error ?? `Blog table usage live prompt ${res.status}`);
  }
  return {
    livePrompt: typeof data.livePrompt === "string" ? data.livePrompt : "",
    updatedAt: typeof data.updatedAt === "string" ? data.updatedAt : "",
  };
}

export function buildBlogTableUsageDownloadText(livePrompt: string): string {
  const body = livePrompt.trim();
  if (!body) {
    return "No table usage rules yet.";
  }
  return `=== TABLE USAGE RULES ===\n${body}\n=== END TABLE USAGE RULES ===`;
}
