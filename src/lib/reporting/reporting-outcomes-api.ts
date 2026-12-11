/**
 * Thin client callers for the server-side SEO Outcome Attribution Ledger
 * (`/api/seo-outcomes/*` backed by `neo-pulse-seo-data`).
 */

import { backendApiUrl } from "@/lib/wordpress-api/connection";
import {
  loadGoogleDriveTeamSettings,
  resolveDriveFolderPath,
} from "@/lib/google-drive/drive-folder-api";
import { uploadDeliverableToDrive } from "@/lib/google-drive/upload-deliverable-to-drive";

export type SeoOutcomeFixType =
  | "title_meta"
  | "schema"
  | "internal_links"
  | "service_area_page"
  | "content_expansion"
  | "faq_block"
  | "on_page";

export type SeoOutcomePlaybook = {
  siteName: string;
  vertical: string;
  fixType: string;
  title: string;
  bestDeltaPct: number | null;
  recordedAt: string;
};

export type SeoOutcomeReasoning = {
  observations: string[];
  hypothesis: string;
  successMetric: string;
};

export type SeoOutcomeEntry = {
  id: string;
  siteId: string;
  siteName: string;
  vertical?: string;
  fixType?: string;
  route: string;
  title: string;
  targetPages: string[];
  taskId?: number | null;
  receiptDocUrl?: string;
  reasoning?: SeoOutcomeReasoning | null;
  recordedAt: string;
  baseline?: {
    sessionsMonthly?: number | null;
    sessions7d?: number | null;
    aiVisibilityPct?: number | null;
  };
  status?: string;
  bestDeltaPct?: number | null;
};

export type RecordSeoOutcomePayload = {
  siteId: string;
  siteName: string;
  vertical?: string;
  fixType?: SeoOutcomeFixType;
  route: "neo_mcp" | "creator_studio";
  title: string;
  targetPages: string[];
  taskId?: number | null;
  receiptDocUrl?: string;
  reasoning?: SeoOutcomeReasoning | null;
  baseline: {
    sessionsMonthly: number | null;
    sessions7d: number | null;
    aiVisibilityPct: number | null;
  };
};

export async function createPlanReceiptGoogleDoc(args: {
  siteName: string;
  title: string;
  markdownContent: string;
  htmlContent?: string;
}): Promise<{ ok: boolean; webViewLink?: string; error?: string }> {
  try {
    const loaded = await loadGoogleDriveTeamSettings();
    const rootId = loaded.settings?.teamRootFolderId?.trim();
    if (!rootId) {
      return { ok: false, error: "Google Drive team root folder not configured" };
    }
    const now = new Date();
    const year = String(now.getFullYear());
    const month = now.toLocaleString("en-US", { month: "long" });
    const folder = await resolveDriveFolderPath({
      rootFolderId: rootId,
      segments: ["Task Master Briefs", args.siteName.trim() || "Client", year, month],
      createMissing: true,
    });
    if (!folder?.folderId) {
      return { ok: false, error: "Could not resolve client Google Drive folder" };
    }
    const dateSlug = now.toISOString().slice(0, 10);
    const safeTitle = args.title.replace(/[\\/:*?"<>|]/g, "").slice(0, 80).trim() || "SEO Plan";
    const useHtml = Boolean(args.htmlContent && args.htmlContent.trim().length > 0);
    const uploaded = await uploadDeliverableToDrive({
      fileName: `${dateSlug} - ${args.siteName} - ${safeTitle}.${useHtml ? "html" : "md"}`,
      content: useHtml ? args.htmlContent! : args.markdownContent,
      folderId: folder.folderId,
      mime: useHtml ? "text/html" : "text/markdown",
      convertToGoogleDoc: true,
    });
    if (!uploaded.success || !uploaded.webViewLink) {
      return { ok: false, error: uploaded.error ?? "Failed to create Google Doc receipt" };
    }
    return { ok: true, webViewLink: uploaded.webViewLink };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Drive error" };
  }
}

export async function recordSeoOutcomeBaseline(
  payload: RecordSeoOutcomePayload,
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(backendApiUrl("/api/seo-outcomes/record"), {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
    const data = (await res.json()) as { ok?: boolean; error?: string };
    return { ok: Boolean(data?.ok), error: data?.error };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Network error" };
  }
}

export async function fetchPortfolioPlaybooksText(args: {
  vertical?: string;
  fixType?: string;
  limit?: number;
  signal?: AbortSignal;
}): Promise<string> {
  try {
    const res = await fetch(backendApiUrl("/api/seo-outcomes/playbooks"), {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        vertical: args.vertical ?? "",
        fixType: args.fixType ?? "",
        limit: args.limit ?? 5,
      }),
      signal: args.signal,
    });
    if (!res.ok) return "No scored portfolio outcomes yet.";
    const data = (await res.json()) as { ok?: boolean; playbooks?: SeoOutcomePlaybook[] };
    const list = Array.isArray(data?.playbooks) ? data.playbooks : [];
    if (list.length === 0) return "No scored portfolio outcomes yet.";
    return list
      .map((p) => {
        const delta =
          typeof p.bestDeltaPct === "number" ? `+${p.bestDeltaPct.toFixed(1)}% sessions` : "positive lift";
        return `- ${p.siteName} (${p.vertical}, ${p.fixType}): ${p.title} -> ${delta}`;
      })
      .join("\n");
  } catch {
    return "No scored portfolio outcomes yet.";
  }
}

export type SeoRollbackCandidate = {
  id: string;
  siteId: string;
  siteName: string;
  title: string;
  route: string;
  targetPages: string[];
  bestDeltaPct: number | null;
  recordedAt: string;
};

export async function scoreSiteOutcomes(
  siteId: string,
  current: {
    sessionsMonthly: number | null;
    sessions7d: number | null;
    aiVisibilityPct: number | null;
  },
): Promise<void> {
  try {
    await fetch(backendApiUrl("/api/seo-outcomes/score"), {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ siteId, current }),
    });
  } catch {
    // Non-blocking background checkpoint scoring
  }
}

export async function fetchWinRatesText(signal?: AbortSignal): Promise<string> {
  try {
    const res = await fetch(backendApiUrl("/api/seo-outcomes/win-rates"), {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
      signal,
    });
    if (!res.ok) return "No historical win-rate data yet.";
    const data = (await res.json()) as {
      winRates?: Array<{
        fixType: string;
        route: string;
        wins: number;
        total: number;
        winRatePct: number;
        avgDeltaPct: number;
      }>;
    };
    const list = Array.isArray(data?.winRates) ? data.winRates : [];
    if (list.length === 0) return "No historical win-rate data yet.";
    return list
      .map(
        (r) =>
          `- ${r.fixType} (${r.route}): ${r.winRatePct}% win rate (${r.wins}/${r.total}), avg ${r.avgDeltaPct >= 0 ? "+" : ""}${r.avgDeltaPct}% sessions`,
      )
      .join("\n");
  } catch {
    return "No historical win-rate data yet.";
  }
}

export async function fetchCompetitorDiffText(
  siteId: string,
  signal?: AbortSignal,
): Promise<string> {
  try {
    const res = await fetch(backendApiUrl("/api/seo-outcomes/competitors"), {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ siteId }),
      signal,
    });
    if (!res.ok) return "No competitor snapshots stored for this site yet.";
    const data = (await res.json()) as {
      snapshots?: Array<{ url?: string; query?: string; summary?: string }>;
    };
    const list = Array.isArray(data?.snapshots) ? data.snapshots : [];
    if (list.length === 0) return "No competitor snapshots stored for this site yet.";
    return list
      .slice(0, 6)
      .map((s) => `- ${s.query ?? "target query"}: ${s.url ?? ""} (${s.summary ?? ""})`)
      .join("\n");
  } catch {
    return "No competitor snapshots stored for this site yet.";
  }
}

export async function fetchRollbackCandidates(
  signal?: AbortSignal,
): Promise<SeoRollbackCandidate[]> {
  try {
    const res = await fetch(backendApiUrl("/api/seo-outcomes/rollbacks"), {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
      signal,
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { rollbacks?: SeoRollbackCandidate[] };
    return Array.isArray(data?.rollbacks) ? data.rollbacks : [];
  } catch {
    return [];
  }
}

export async function fetchSiteOutcomes(
  siteId: string,
  signal?: AbortSignal,
): Promise<{ ok: boolean; entries: SeoOutcomeEntry[]; error?: string }> {
  try {
    const res = await fetch(backendApiUrl("/api/seo-outcomes/list"), {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ siteId }),
      signal,
    });
    if (!res.ok) {
      return { ok: false, entries: [], error: `HTTP ${res.status}` };
    }
    const data = (await res.json()) as {
      ok?: boolean;
      entries?: SeoOutcomeEntry[];
      error?: string;
    };
    return {
      ok: Boolean(data?.ok),
      entries: Array.isArray(data?.entries) ? data.entries : [],
      error: data?.error,
    };
  } catch (err) {
    return {
      ok: false,
      entries: [],
      error: err instanceof Error ? err.message : "Network error",
    };
  }
}
