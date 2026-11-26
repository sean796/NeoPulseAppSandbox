/**
 * Temporary: pull PromptWatch prompts into Content Optimizer checklist/blueprint.
 * Blind Magic project key only. Delete this module when the test ends.
 */

const API = "https://server.promptwatch.com/api/v2";

export type PromptWatchOptPrompt = {
  id: string;
  prompt: string;
  type: string;
  intent: string | null;
  visibility: number | null;
  coverage: number | null;
  volume: number | null;
};

export type PromptWatchOptPacket = {
  projectName: string;
  prompts: PromptWatchOptPrompt[];
};

function promptWatchKey(): string {
  const fromEnv = (import.meta.env.VITE_PROMPTWATCH_API_KEY as string | undefined)?.trim() ?? "";
  if (fromEnv) return fromEnv;
  if (typeof localStorage === "undefined") return "";
  return localStorage.getItem("promptwatch-api-key")?.trim() ?? "";
}

function isBlindMagic(siteUrl: string | undefined): boolean {
  if (!siteUrl) return false;
  try {
    return new URL(siteUrl).hostname.replace(/^www\./, "") === "blindmagic.com";
  } catch {
    return siteUrl.includes("blindmagic.com");
  }
}

async function pwGet<T>(path: string, key: string): Promise<T> {
  const response = await fetch(`${API}${path}`, {
    headers: { "X-API-Key": key, Accept: "application/json" },
  });
  if (!response.ok) {
    throw new Error(`PromptWatch ${path} failed (${response.status})`);
  }
  return response.json() as Promise<T>;
}

/** Live prompt + coverage packet for Blind Magic. Null when this site is not the test project. */
export async function loadPromptWatchOptPacket(
  siteUrl: string | undefined,
): Promise<PromptWatchOptPacket | null> {
  if (!isBlindMagic(siteUrl)) return null;
  const key = promptWatchKey();
  if (!key) return null;

  const auth = await pwGet<{
    valid?: boolean;
    project?: { id?: string; name?: string };
  }>("/auth/validate", key);
  const projectId = auth.project?.id;
  if (!auth.valid || !projectId) return null;

  const [promptPage, gapPage] = await Promise.all([
    pwGet<{
      prompts?: Array<{
        id: string;
        prompt: string;
        type: string;
        intent: string | null;
        averageVisibility: number | null;
        volume: number | null;
      }>;
    }>(`/prompts?page=1&size=50`, key),
    pwGet<{
      items?: Array<{ id: string; latestContentGap?: { score?: number | null } | null }>;
    }>(`/content-gap/prompts?page=1&size=50&sortBy=contentCoverageScore&sortOrder=asc`, key),
  ]);

  const coverage = new Map(
    (gapPage.items ?? []).map((row) => [row.id, row.latestContentGap?.score ?? null]),
  );

  const prompts = (promptPage.prompts ?? [])
    .map((row) => ({
      id: row.id,
      prompt: row.prompt,
      type: row.type,
      intent: row.intent,
      visibility: row.averageVisibility,
      coverage: coverage.get(row.id) ?? null,
      volume: row.volume,
    }))
    .sort((a, b) => (a.visibility ?? 999) - (b.visibility ?? 999));

  return {
    projectName: auth.project?.name ?? "PromptWatch",
    prompts,
  };
}

/** Checklist/blueprint block. The opening must answer the weakest matching prompt. */
export function formatPromptWatchChecklistBlock(
  packet: PromptWatchOptPacket,
  pageUrl?: string,
): string {
  const lines = packet.prompts.map((row) => {
    const visibility = row.visibility == null ? "n/a" : String(row.visibility);
    const coverage = row.coverage == null ? "n/a" : String(row.coverage);
    const volume = row.volume == null ? "" : `, volume ${row.volume}`;
    return `- [${row.type}/${row.intent ?? "unspecified"}] visibility ${visibility}, coverage ${coverage}${volume}: ${row.prompt}`;
  });
  const page = pageUrl?.trim() ? `Page being optimized: ${pageUrl.trim()}` : "Page URL was not supplied.";
  return `
--- PROMPTWATCH TARGET PROMPTS (${packet.projectName}) ---
${page}
These are the AI prompts this optimization must win. Treat the lowest-visibility prompt that this page can honestly answer as the primary target. The opening answer must respond to that prompt in plain language. Headings must cover the question, not a generic keyword variant.

${lines.join("\n")}

Rules:
- Do not invent prices, warranties, or installation facts that are not already on the page or in the research blocks.
- A coverage Refresh means improve this page so it answers the prompt. Do not add a new article inside this run.
- Name the target prompt in the first checklist item.
`.trim();
}
