import { callOpenRouterChatCompletion } from "@/lib/competitor-research/competitor-report-openrouter";
import { blogPlayLinkInventoryLabel } from "@/lib/bulk/bulk-generation-wp-inventory";
import { INTERNAL_LINK_INTENT_ROUTING_RULE } from "@/lib/content-generation/internal-link-routing-rules";
import { getResearchModel } from "@/lib/optimization-settings-storage";
import { openRouterMaxOutputTokens } from "@/lib/openrouter-stream-token-limits";

export const LINK_INTENT_MATCH_CONCURRENCY = 1;

export type InternalLinkCatalogItem = {
  title: string;
  url: string;
  slug?: string;
  collection?: string;
  postType?: string;
  excerpt?: string;
};

export type InternalLinkQuery = {
  id: string;
  query: string;
  anchor: string;
  bucket?: "PAGE" | "BLOG";
};

const SUGGEST_LINK_SYSTEM =
  "You are an internal-linking assistant. Rank inventory numbers for every highlighted query in one reply.\n" +
  "Each inventory row is labeled [PAGE] (page-sitemap product, service, or general page) or [BLOG] (blog post).\n" +
  INTERNAL_LINK_INTENT_ROUTING_RULE +
  "\nBrand, product, service, and commercial queries: rank [PAGE] rows only. Informational queries: rank [BLOG] rows only. A query that copies a [PAGE] title: that [PAGE] row.\n" +
  "Return 0 to 5 inventory numbers from the allowed bucket, ranked closest first, ONLY for rows that are genuinely topically relevant to the query. Return [] (empty array) when no row in the allowed bucket genuinely matches the topic — NEVER force an unrelated page (for example, never match a solar-charger post to a window-measurement query).\n" +
  "Return ONLY valid JSON: {\"matches\":[{\"id\":\"query-id\",\"numbers\":[3,7]}]}\n" +
  "Include one matches entry per query id. numbers is a ranked list of genuinely relevant inventory numbers (or [] when no relevant page exists).";

export function normalizeInternalLinkUrl(url: string): string {
  return url.trim().toLowerCase().replace(/\/+$/, "");
}

export function formatSuggestLinkInventory(catalog: InternalLinkCatalogItem[]): string {
  return catalog
    .map((item, i) => {
      const title = item.title.trim();
      const excerpt = item.excerpt?.trim() ?? "";
      const label = blogPlayLinkInventoryLabel(item.collection, item.postType);
      let entry = `${i + 1}. [${label}] "${title}"`;
      if (excerpt) entry += ` - ${excerpt.slice(0, 120)}`;
      return entry;
    })
    .join("\n");
}

/** Same as plugin intval(preg_split('/[,\\s]+/', $answer)). Digits only. */
export function parseSuggestLinkNumbers(answer: string): number[] {
  const nums: number[] = [];
  let current = "";
  for (const ch of answer.trim()) {
    if (ch >= "0" && ch <= "9") {
      current += ch;
      continue;
    }
    if (current) {
      nums.push(Number(current));
      current = "";
    }
  }
  if (current) nums.push(Number(current));
  return nums.filter((n) => n > 0);
}

export function pickSuggestLinkUrl(
  numbers: number[],
  catalog: InternalLinkCatalogItem[],
  usedUrls: Set<string>,
): string {
  return pickSuggestLinkUrls(numbers, catalog, usedUrls, 1)[0] ?? "";
}

export function pickSuggestLinkUrls(
  numbers: number[],
  catalog: InternalLinkCatalogItem[],
  usedUrls: Set<string>,
  maxPicks: number,
): string[] {
  if (maxPicks < 1) return [];
  const picks: string[] = [];
  const seen = new Set<number>();
  for (const pick of numbers) {
    if (picks.length >= maxPicks) break;
    if (pick < 1 || pick > catalog.length || seen.has(pick)) continue;
    seen.add(pick);
    const url = catalog[pick - 1]?.url.trim() ?? "";
    if (!url) continue;
    const key = normalizeInternalLinkUrl(url);
    if (usedUrls.has(key)) continue;
    usedUrls.add(key);
    picks.push(url);
  }
  return picks;
}

type BatchMatchRow = { id: string; numbers: number[] };

function parseBatchMatchPayload(content: string): BatchMatchRow[] {
  const start = content.indexOf("{");
  const end = content.lastIndexOf("}");
  if (start < 0 || end <= start) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(content.slice(start, end + 1));
  } catch {
    return [];
  }
  if (!parsed || typeof parsed !== "object") return [];
  const matches = (parsed as { matches?: unknown }).matches;
  if (!Array.isArray(matches)) return [];
  const rows: BatchMatchRow[] = [];
  for (const row of matches) {
    if (!row || typeof row !== "object") continue;
    const id = typeof (row as { id?: unknown }).id === "string" ? (row as { id: string }).id.trim() : "";
    if (!id) continue;
    const rawNumbers = (row as { numbers?: unknown }).numbers;
    const numbers = Array.isArray(rawNumbers)
      ? rawNumbers
          .map((n) => (typeof n === "number" ? n : typeof n === "string" ? Number(n) : NaN))
          .filter((n) => Number.isFinite(n) && n > 0)
          .map((n) => Math.trunc(n))
      : parseSuggestLinkNumbers(typeof rawNumbers === "string" ? rawNumbers : "");
    rows.push({ id, numbers });
  }
  return rows;
}

export async function matchInternalLinkQueriesToCatalog(args: {
  queries: InternalLinkQuery[];
  catalog: InternalLinkCatalogItem[];
  apiKey: string;
  model?: string;
  siteId?: string;
  signal?: AbortSignal;
  /** Default 1. Link-targets harness uses 2 to take the top two ranked inventory picks per query. */
  picksPerQuery?: number;
}): Promise<Map<string, string>> {
  const queries = args.queries.filter((q) => q.query.trim() && q.id.trim());
  if (!queries.length) return new Map();
  if (!args.catalog.length) return new Map();

  const picksPerQuery = Math.max(1, Math.min(5, args.picksPerQuery ?? 1));
  const list = formatSuggestLinkInventory(args.catalog);
  const apiKey = args.apiKey.trim();
  const usedUrls = new Set<string>();
  const out = new Map<string, string>();
  if (!apiKey) return out;

  const model = getResearchModel(args.siteId);
  const queryBlock = queries
    .map((q, i) => {
      const bucketLine = q.bucket
        ? `Allowed bucket: [${q.bucket}]. Rank only [${q.bucket}] rows.`
        : "Rank from the allowed bucket for this query.";
      return (
        `${i + 1}. id=${JSON.stringify(q.id)}\n` +
        `Highlighted text: "${q.query.trim()}"\n` +
        `${bucketLine}\n` +
        `Return 0 to 5 genuinely topically relevant inventory numbers from the allowed bucket (return [] if none genuinely match; never force an unrelated page).`
      );
    })
    .join("\n\n");

  const { content } = await callOpenRouterChatCompletion({
    apiKey,
    model,
    system: SUGGEST_LINK_SYSTEM,
    user: `Match every query below to inventory numbers in one JSON reply.\n\nQueries:\n${queryBlock}\n\nAvailable pages:\n${list}`,
    maxTokens: openRouterMaxOutputTokens(),
    temperature: 0,
    signal: args.signal,
  });

  const byId = new Map(parseBatchMatchPayload(content).map((row) => [row.id, row.numbers]));
  for (const q of queries) {
    const numbers = byId.get(q.id) ?? [];
    const urls = pickSuggestLinkUrls(numbers, args.catalog, usedUrls, picksPerQuery);
    urls.forEach((url, pickIndex) => {
      const key = pickIndex === 0 ? q.id : `${q.id}~${pickIndex + 1}`;
      out.set(key, url);
    });
  }

  return out;
}
